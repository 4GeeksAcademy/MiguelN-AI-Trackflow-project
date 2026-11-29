"""Streaming and stream abort for the agent (Real-Time Systems Part 2), offline.

- `JsonStringFieldStream` decodes the answer out of the `respond` call's
  arguments, however they are split;
- `generate_response` streams the same request when a run is streamed, and an
  interruption closes the model's stream instead of ignoring what comes back;
- the runner forwards the tokens, stops at the next token or step boundary when
  interrupted, records the run as `interrupted`, and never resumes it; past the
  commit point the run completes;
- the trace store's older tables are rebuilt with their rows;
- the broker hands each event to every subscriber, and drops a slow one.
"""

import asyncio
import json
import sqlite3
import threading
from typing import Any

import httpx
import pytest
from langgraph.checkpoint.memory import InMemorySaver

from data.process.knowledge_base import KnowledgeBaseError
from services.agent import respond, runner, streaming
from services.agent.chat.broker import SLOW_CONSUMER_CODE, ChatBroker, Close
from services.agent.errors import AgentRunNotResumable, GenerationCancelled
from services.agent.graph import build_agent_graph
from services.agent.state import (
    ANSWER_NO_INFORMATION,
    COMPOSE_RESPONSE,
    GENERATE_ANSWER,
    PLAN_SOURCES,
    PROPOSE_MEMORY,
    RETRIEVE,
)
from services.agent.streaming import GenerationControl, JsonStringFieldStream
from services.agent.tracing import TraceStore
from tests.pipelines.rag_support import offline_rag  # noqa: F401  (fixture)
from tests.pipelines.streaming_support import (
    FakeStream,
    FakeStreamingModel,
    chunk,
    install_streaming_fakes,
    respond_arguments,
    respond_chunks,
)
from tests.pipelines.test_agent_graph import ANSWER, FakeRag
from tests.pipelines.test_agent_respond import CHUNK, tool_reply

# Escapes, an accent, a two-surrogate emoji, a backslash and quotes.
TRICKY = 'Línea 1\nLine "2" \\ tab\there — 🚚 done'


# --- JsonStringFieldStream -------------------------------------------------------------


@pytest.mark.parametrize("ensure_ascii", [True, False])
def test_the_answer_decodes_the_same_whatever_the_split(ensure_ascii):
    raw = json.dumps({"answer": TRICKY, "memory_check": "x"}, ensure_ascii=ensure_ascii)

    for cut in range(len(raw) + 1):
        decoder = JsonStringFieldStream("answer")
        assert decoder.feed(raw[:cut]) + decoder.feed(raw[cut:]) == TRICKY, cut
        assert decoder.done

    decoder = JsonStringFieldStream("answer")
    assert "".join(decoder.feed(char) for char in raw) == TRICKY


def test_the_answer_is_found_in_any_position_and_only_at_the_top_level():
    raw = json.dumps(
        {
            "memory_proposal": {"answer": "nested, not this"},
            "list": ["answer", {"answer": "nor this"}],
            "note": '"answer": "nor this"',
            "count": 3,
            "answer": "this one",
            "memory_check": "nothing_to_remember",
        }
    )
    assert JsonStringFieldStream("answer").feed(raw) == "this one"


def test_an_answer_that_is_not_a_string_yields_nothing():
    decoder = JsonStringFieldStream("answer")
    assert decoder.feed('{"answer": 42, "other": "text"}') == ""
    assert not decoder.done


def test_a_broken_surrogate_becomes_a_replacement_character():
    decoder = JsonStringFieldStream("answer")
    assert decoder.feed('{"answer": "a\\ud83d b \\ude9a c"}') == "a� b � c"


def test_text_after_the_answer_is_ignored():
    decoder = JsonStringFieldStream("answer")
    assert decoder.feed('{"answer": "first", "answer": "second"}') == "first"


# --- GenerationControl -----------------------------------------------------------------


def test_the_control_cancels_until_the_run_enters_its_tail():
    control = GenerationControl()
    control.checkpoint("tasks", {"name": RETRIEVE, "id": "1", "input": {}})
    assert not control.committed
    assert control.try_cancel()
    with pytest.raises(GenerationCancelled):
        control.checkpoint("custom", {"token": "x"})


@pytest.mark.parametrize(
    "mode,event",
    [
        ("custom", {"edge": "route_after_answer", "decision": "respond", "to": COMPOSE_RESPONSE}),
        ("custom", {"edge": "route_after_answer", "decision": "propose", "to": PROPOSE_MEMORY}),
        ("tasks", {"name": ANSWER_NO_INFORMATION, "id": "1", "result": {}, "error": None}),
    ],
)
def test_past_the_commit_point_the_run_can_no_longer_be_cancelled(mode, event):
    control = GenerationControl()
    control.checkpoint(mode, event)

    assert control.committed
    assert control.try_cancel() is False
    assert not control.cancelled
    control.checkpoint("custom", {"token": "late"})  # does not raise


def test_a_failed_fixed_answer_or_a_route_elsewhere_is_not_the_commit_point():
    control = GenerationControl()
    control.checkpoint("tasks", {"name": ANSWER_NO_INFORMATION, "id": "1", "error": ValueError()})
    control.checkpoint("custom", {"edge": "route_after_plan", "to": RETRIEVE})
    assert not control.committed


def test_only_token_events_carry_tokens():
    assert streaming.token_of("custom", {"token": "Hi"}) == "Hi"
    assert streaming.token_of("custom", {"edge": "x", "to": "y"}) is None
    assert streaming.token_of("values", {"token": "Hi"}) is None


# --- generate_response, streamed ---------------------------------------------------------


@pytest.fixture
def emitted(monkeypatch) -> list[str]:
    tokens: list[str] = []
    monkeypatch.setattr(streaming, "emit_token", tokens.append)
    return tokens


@pytest.fixture
def streaming_model(monkeypatch, offline_rag):  # noqa: F811
    def install(*streams: FakeStream) -> FakeStreamingModel:
        model = FakeStreamingModel(*streams)
        monkeypatch.setattr(respond.rag, "_generation_client", lambda: model)
        return model

    return install


def generate_streamed(control: GenerationControl | None = None) -> respond.Response:
    with streaming.activate(control or GenerationControl()):
        return respond.generate_response("What's the return window?", [CHUNK])


def test_without_a_stream_the_call_is_the_one_shot_call(monkeypatch, offline_rag):  # noqa: F811
    requests: list[dict[str, Any]] = []

    class OneShot:
        def __init__(self) -> None:
            self.chat = type("C", (), {"completions": self})()

        def create(self, **request: Any) -> Any:
            requests.append(request)
            message = tool_reply(json.loads(respond_arguments(ANSWER)))
            return type("R", (), {"choices": [type("Ch", (), {"message": message})()]})()

    monkeypatch.setattr(respond.rag, "_generation_client", OneShot)
    response = respond.generate_response("What's the return window?", [CHUNK])

    assert response.answer == ANSWER
    assert "stream" not in requests[0]


def test_a_streamed_call_emits_the_answer_as_it_arrives_and_parses_the_same(
    streaming_model, emitted
):
    stream = FakeStream(respond_chunks(TRICKY, piece=5))
    model = streaming_model(stream)

    response = generate_streamed()

    (request,) = model.requests
    assert request["stream"] is True
    assert {key: value for key, value in request.items() if key != "stream"}.keys() == {
        "model",
        "messages",
        "tools",
        "tool_choice",
        "temperature",
    }
    assert len(emitted) > 3, "the answer went out in pieces, not at the end"
    assert "".join(emitted) == TRICKY
    expected = respond._parse(tool_reply(json.loads(respond_arguments(TRICKY))))
    assert response == expected
    assert stream.closed


def test_leading_blank_text_is_not_emitted(streaming_model, emitted):
    streaming_model(FakeStream(respond_chunks("   Hello there", piece=3)))

    response = generate_streamed()

    assert "".join(emitted) == "Hello there"
    assert response.answer == "Hello there"


def test_an_interruption_closes_the_model_stream_and_reads_nothing_more(streaming_model):
    chunks = respond_chunks(ANSWER, piece=4)
    stream = FakeStream(chunks)
    streaming_model(stream)
    control = GenerationControl()
    tokens: list[str] = []

    def emit(text: str) -> None:
        tokens.append(text)
        if len(tokens) == 2:
            assert control.try_cancel()

    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(streaming, "emit_token", emit)
        with pytest.raises(GenerationCancelled):
            generate_streamed(control)

    assert stream.closed
    # The chunk after the interruption is the last one read; the rest never are.
    assert stream.yielded < len(chunks)
    assert len(tokens) == 2


def test_once_the_answer_is_whole_an_interruption_is_refused(streaming_model, emitted):
    # The answer string has closed; the model is still writing its self-evaluation.
    chunks = respond_chunks(ANSWER, piece=4)
    stream = FakeStream(chunks, pause_before=len(chunks) - 1)
    streaming_model(stream)
    control = GenerationControl()
    outcome: dict[str, Any] = {}

    def run() -> None:
        outcome["response"] = generate_streamed(control)

    worker = threading.Thread(target=run)
    worker.start()
    assert stream.paused.wait(5)
    assert "".join(emitted) == ANSWER
    assert control.committed
    assert control.try_cancel() is False
    stream.resume.set()
    worker.join(5)

    assert outcome["response"].answer == ANSWER
    assert outcome["response"].memory_check == "nothing_to_remember"
    assert stream.yielded == len(chunks)


def test_a_connection_dropped_mid_stream_is_a_retryable_failure(streaming_model, emitted):
    class Dropping(FakeStream):
        def __iter__(self):
            yield from self.chunks[:3]
            raise httpx.ReadError("connection reset")

    stream = Dropping(respond_chunks(ANSWER))
    streaming_model(stream)

    with pytest.raises(KnowledgeBaseError, match="could not be reached"):
        generate_streamed()
    assert stream.closed


def test_a_stream_without_any_choice_is_an_empty_answer(streaming_model, emitted):
    streaming_model(FakeStream([type("Empty", (), {"choices": []})()]))
    with pytest.raises(KnowledgeBaseError, match="empty answer"):
        generate_streamed()


def test_a_reply_without_the_tool_still_answers_from_its_text(streaming_model, emitted):
    streaming_model(FakeStream([chunk(content="Plain "), chunk(content="answer.")]))

    response = generate_streamed()

    assert response.answer == "Plain answer."
    assert response.structured is False
    assert emitted == [], "only the respond call's answer is streamed"


# --- The runner ---------------------------------------------------------------------------


@pytest.fixture
def fake(monkeypatch, offline_rag):  # noqa: F811
    return FakeRag()


@pytest.fixture
def store(tmp_path) -> TraceStore:
    return TraceStore(tmp_path / "traces.sqlite")


@pytest.fixture
def graph():
    return build_agent_graph(InMemorySaver())


def install(monkeypatch, fake: FakeRag, *streams: FakeStream) -> FakeStreamingModel:
    model = FakeStreamingModel(*streams)
    install_streaming_fakes(monkeypatch, fake, model)
    return model


def test_a_streamed_run_hands_the_tokens_on_in_order(monkeypatch, fake, graph, store):
    stream = FakeStream(respond_chunks(ANSWER, piece=4))
    install(monkeypatch, fake, stream)
    tokens: list[str] = []
    control = GenerationControl(on_token=tokens.append)

    result = runner.run_agent(
        "What's the return window?", graph=graph, store=store, control=control
    )

    assert len(tokens) > 3
    assert "".join(tokens) == ANSWER == result.answer
    assert control.run_id == result.run_id
    trace = store.get_trace(result.run_id)
    assert trace is not None and trace.status == "completed"
    assert streaming.active_control() is None, "the control does not outlive the run"


def run_in_thread(target) -> tuple[threading.Thread, dict[str, Any]]:
    outcome: dict[str, Any] = {}

    def run() -> None:
        try:
            outcome["result"] = target()
        except Exception as error:  # noqa: BLE001 - the test inspects it
            outcome["error"] = error

    worker = threading.Thread(target=run)
    worker.start()
    return worker, outcome


def wait_until(condition, timeout: float = 5.0) -> None:
    done = threading.Event()
    for _ in range(int(timeout / 0.01)):
        if condition():
            return
        done.wait(0.01)
    raise AssertionError("timed out waiting for the condition")


# The answer's text in the first PAUSE chunks of four characters: what was
# generated before the user interrupted.
PIECE, PAUSE = 4, 8
SHOWN = JsonStringFieldStream("answer").feed(respond_arguments(ANSWER)[: PIECE * PAUSE]).lstrip()


def test_an_interrupted_run_stops_at_the_next_token_and_is_never_resumed(
    monkeypatch, fake, graph, store
):
    chunks = respond_chunks(ANSWER, piece=PIECE)
    stream = FakeStream(chunks, pause_before=PAUSE)
    model = install(monkeypatch, fake, stream)
    tokens: list[str] = []
    control = GenerationControl(on_token=tokens.append)

    worker, outcome = run_in_thread(
        lambda: runner.run_agent(
            "What's the return window?", graph=graph, store=store, control=control
        )
    )
    assert stream.paused.wait(5)
    wait_until(lambda: "".join(tokens) == SHOWN)  # the user has seen this much
    assert control.try_cancel()
    stream.resume.set()  # the provider sends its next chunk
    worker.join(5)

    error = outcome["error"]
    assert isinstance(error, GenerationCancelled)
    assert (error.run_id, error.node) == (control.run_id, GENERATE_ANSWER)
    assert "".join(tokens) == SHOWN, "nothing generated after the interruption is handed on"
    assert stream.closed
    assert stream.yielded == PAUSE + 1 < len(chunks), "the model stream is not read further"
    assert len(model.requests) == 1
    trace = store.get_trace(control.run_id or "")
    assert trace is not None
    assert (trace.status, trace.error_node, trace.error_type) == (
        "interrupted",
        GENERATE_ANSWER,
        "GenerationCancelled",
    )
    assert PROPOSE_MEMORY not in trace.node_names()
    with pytest.raises(AgentRunNotResumable, match="interrupted"):
        runner.resume_run(control.run_id or "", graph=graph, store=store)


def test_a_run_interrupted_while_planning_never_reaches_the_model(monkeypatch, fake, graph, store):
    model = install(monkeypatch, fake)
    planning = threading.Event()
    go_on = threading.Event()
    choose = fake.choose_sources

    def slow_planner(question: str, *, audience: str = "staff") -> dict[str, Any]:
        planning.set()
        go_on.wait(5)
        return choose(question, audience=audience)

    monkeypatch.setattr("services.agent.planner.choose_sources", slow_planner)
    control = GenerationControl()

    worker, outcome = run_in_thread(
        lambda: runner.run_agent("Ticket 12?", graph=graph, store=store, control=control)
    )
    assert planning.wait(5)
    assert control.try_cancel()
    go_on.set()
    worker.join(5)

    assert outcome["error"].node == PLAN_SOURCES
    assert fake.retrieve_calls == []
    assert model.requests == [], "the model is never called"
    trace = store.get_trace(control.run_id or "")
    assert trace is not None and trace.status == "interrupted"
    # `guard_input` (SEC-114) inspects the message before anything else runs.
    assert trace.node_names() == ["receive_question", "guard_input", "recall_memory", PLAN_SOURCES]


def test_past_the_commit_point_an_interruption_is_refused_and_the_run_completes(
    monkeypatch, fake, graph, store
):
    install(monkeypatch, fake, FakeStream(respond_chunks(ANSWER)))

    class InterruptAtCommit(GenerationControl):
        refused: bool | None = None

        def checkpoint(self, mode: str, event: Any) -> None:
            super().checkpoint(mode, event)
            if self.committed and self.refused is None:
                self.refused = not self.try_cancel()

    control = InterruptAtCommit()
    result = runner.run_agent(
        "What's the return window?", graph=graph, store=store, control=control
    )

    assert control.refused is True
    assert result.answer == ANSWER
    trace = store.get_trace(result.run_id)
    assert trace is not None and trace.status == "completed"


def test_a_fixed_answer_is_not_streamed_but_completes(monkeypatch, fake, graph, store):
    fake.context = []  # nothing in the knowledge base: the honest fixed answer
    model = install(monkeypatch, fake)
    tokens: list[str] = []

    result = runner.run_agent(
        "Anything?", graph=graph, store=store, control=GenerationControl(on_token=tokens.append)
    )

    assert tokens == []
    assert model.requests == []
    assert result.outcome == "no_information"


# --- The trace store's older tables -----------------------------------------------------


OLD_RUNS_TABLE = """
CREATE TABLE agent_runs (
    run_id TEXT PRIMARY KEY, user_id TEXT, graph_version TEXT NOT NULL, question TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
    outcome TEXT CHECK (outcome IN ('answered', 'no_information', 'rejected'{memory})),
    answer TEXT, attempts INTEGER NOT NULL DEFAULT 1, started_at TEXT NOT NULL,
    finished_at TEXT, error_node TEXT, error_type TEXT, error_message TEXT{conversation}
);
"""


@pytest.mark.parametrize(
    "memory,conversation,conversation_id",
    [
        (", 'memory_reply'", ", conversation_id TEXT", "conversation-1"),  # MEM-092
        ("", "", None),  # before MEM-092
    ],
)
def test_an_older_runs_table_is_rebuilt_with_its_rows(
    tmp_path, memory, conversation, conversation_id
):
    path = tmp_path / "old.sqlite"
    connection = sqlite3.connect(path)
    connection.executescript(OLD_RUNS_TABLE.format(memory=memory, conversation=conversation))
    columns = "run_id, graph_version, question, status, started_at"
    values = "'run-1', 'g1', 'q', 'completed', '2026-11-01'"
    if conversation_id:
        columns, values = f"{columns}, conversation_id", f"{values}, '{conversation_id}'"
    connection.execute(f"INSERT INTO agent_runs ({columns}) VALUES ({values})")
    connection.commit()
    connection.close()

    store = TraceStore(path)

    old = store.get_trace("run-1")
    assert old is not None
    assert (old.status, old.conversation_id) == ("completed", conversation_id)
    store.start_run("run-2", question="q", user_id=None, graph_version="g2")
    store.finish_run("run-2", status="interrupted", error_node=GENERATE_ANSWER)
    new = store.get_trace("run-2")
    assert new is not None and new.status == "interrupted"


# --- The broker ---------------------------------------------------------------------------


def test_each_event_reaches_every_subscriber_of_its_channel_only():
    async def scenario() -> None:
        broker = ChatBroker()
        first, second = broker.subscribe("chat.a"), broker.subscribe("chat.a")
        other = broker.subscribe("chat.b")

        assert broker.publish("chat.a", {"event": "x"}) == 2
        assert await first.get() == {"event": "x"}
        assert await second.get() == {"event": "x"}
        assert other._queue.empty()

        broker.unsubscribe(first)
        assert broker.publish("chat.a", {"event": "y"}) == 1
        assert broker.subscriber_count("chat.a") == 1

    asyncio.run(scenario())


def test_a_slow_subscriber_is_dropped_with_a_close_not_left_behind():
    async def scenario() -> None:
        broker = ChatBroker(queue_size=2)
        slow = broker.subscribe("chat.a")
        fast = broker.subscribe("chat.a")
        for number in range(3):
            broker.publish("chat.a", {"n": number})
            await fast.get()

        assert await slow.get() == Close(SLOW_CONSUMER_CODE, "too far behind; reconnect to resume")
        assert slow.closed
        assert broker.publish("chat.a", {"n": 3}) == 1  # only the fast one takes it

    asyncio.run(scenario())
