"""`/agent/chat`: the first-line CX agent over a WebSocket, end to end, offline.

The real app, its lifespan, the real compiled graph and the real streamed
`respond.generate_response`; only the model (scripted `FakeStream`s), the
planner, retrieval and the lookups are fakes. A stream can pause before a given
chunk, so "mid-response" is an exact point, and its counters show whether an
interruption really stopped the model.

Covered, in the order of the ticket's checklist:
- the socket is bound to an existing session and authenticated with the API's
  JWT before any chat event;
- the answer streams token by token;
- an interruption stops the generation (no further `token_chunk`, the model's
  stream closed), keeps the partial message as `interrupted`, and the next
  reply is a new message built from `new_input`;
- one agent call per turn whatever the number of subscribers, an admin only
  watching;
- a reconnect with the same `session_id` gets the thread back, even mid-answer.
"""

import json
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import timedelta
from typing import Any

import anyio
import httpx
import pytest
from starlette.testclient import WebSocketTestSession

from services.agent import runner
from services.agent.chat import router as chat_router
from services.agent.chat.store import get_chat_store
from services.agent.guardrails.output_guard import GUARD_CANARY
from services.agent.guardrails.session import Session
from services.agent.memory.store import get_memory_store
from services.agent.state import ORDER_NOT_AUTHORIZED, OUTPUT_WITHHELD
from services.agent.streaming import JsonStringFieldStream
from services.agent.tracing import get_trace_store
from services.core import security
from services.users import service as users_service
from services.users.models import Role, UserCreate, UserUpdate
from tests.pipelines.harness.conftest import CUSTOMER_EMAIL
from tests.pipelines.rag_support import offline_rag  # noqa: F401  (fixture)
from tests.pipelines.streaming_support import (
    FakeStream,
    FakeStreamingModel,
    install_streaming_fakes,
    respond_arguments,
    respond_chunks,
)
from tests.pipelines.test_agent_graph import FakeRag, plan, step

PASSWORD = "chat-password-42"
FIRST_QUESTION = "Where is my order? It was due yesterday."
FIRST_ANSWER = "Your order TRF-000012 is in transit with SEUR and should arrive tomorrow."
REDIRECT = "wait, I want to make a return, not track my order"
SECOND_ANSWER = "The standard return window is 30 days from delivery."
# The first answer pauses before this chunk (pieces of four characters): what the
# user has seen when they interrupt.
PIECE, PAUSE = 4, 9
SHOWN = (
    JsonStringFieldStream("answer").feed(respond_arguments(FIRST_ANSWER)[: PIECE * PAUSE]).lstrip()
)
WAIT = 5.0


# --- Plumbing -------------------------------------------------------------------------


class Closed(Exception):
    def __init__(self, code: int, reason: str | None) -> None:
        super().__init__(f"closed {code}: {reason}")
        self.code = code
        self.reason = reason


def receive(ws: WebSocketTestSession, timeout: float = WAIT) -> dict[str, Any]:
    """The next frame from the server, or Closed; fails instead of hanging."""

    async def next_message() -> Any:
        with anyio.fail_after(timeout):
            return await ws._send_rx.receive()

    message = ws.portal.call(next_message)
    if message["type"] == "websocket.close":
        raise Closed(message.get("code", 1000), message.get("reason"))
    return json.loads(message["text"])


def receive_until(ws: WebSocketTestSession, name: str, **match: Any) -> list[dict[str, Any]]:
    """Frames up to and including the first `name` whose data matches `match`."""
    frames = []
    while True:
        frame = receive(ws)
        frames.append(frame)
        if frame["event"] == name and all(frame["data"].get(k) == v for k, v in match.items()):
            return frames


def assert_quiet(ws: WebSocketTestSession, seconds: float = 0.3) -> None:
    with pytest.raises(TimeoutError):
        receive(ws, timeout=seconds)


def no_tokens_of(frames: list[dict[str, Any]], message_id: str) -> bool:
    return not [
        f for f in frames if f["event"] == "token_chunk" and f["data"]["message_id"] == message_id
    ]


def text_of(frames: list[dict[str, Any]], message_id: str) -> str:
    return "".join(
        f["data"]["token"]
        for f in frames
        if f["event"] == "token_chunk" and f["data"]["message_id"] == message_id
    )


class Chat:
    """The app under test, signed-in users, and the fakes behind the agent."""

    def __init__(self, client, fake: FakeRag, model: FakeStreamingModel) -> None:
        self.client = client
        self.fake = fake
        self.model = model
        self.streams: list[FakeStream] = []

    def stream(self, answer: str, *, pause_before: int | None = None, piece: int = PIECE):
        stream = FakeStream(respond_chunks(answer, piece=piece), pause_before=pause_before)
        self.streams.append(stream)
        return self.model.add(stream)

    def user(self, email: str, *, admin: bool = False, role: Role | None = None) -> tuple[str, str]:
        """A signed-in account: a `user` (a customer to the agent) unless told otherwise."""
        user = users_service.create_user(UserCreate(email=email, password=PASSWORD))
        role = role or (Role.ADMIN if admin else Role.USER)
        if role != Role.USER:
            users_service.update_user(user.id, UserUpdate(role=role))
        return user.id, security.create_access_token(user.id, role.value)

    def session(self, token: str, **body: Any) -> dict[str, Any]:
        response = self.client.post(
            "/agent/chat/sessions", json=body or None, headers={"Authorization": f"Bearer {token}"}
        )
        assert response.status_code == 201, response.text
        return response.json()

    def connect(self, session_id: str, token: str | None = None, *, query_token: bool = False):
        url = f"/agent/chat/ws?session_id={session_id}"
        if query_token and token:
            url += f"&token={token}"
        return self.client.websocket_connect(url)

    @contextmanager
    def open(
        self, session_id: str, token: str
    ) -> Iterator[tuple[WebSocketTestSession, dict[str, Any]]]:
        """Connect, authenticate with a first frame, and read the snapshot."""
        with self.connect(session_id) as ws:
            ws.send_json({"event": "authenticate", "data": {"token": token}})
            snapshot = receive(ws)
            assert snapshot["event"] == "session_snapshot"
            yield ws, snapshot["data"]


@pytest.fixture
def chat(client, monkeypatch, offline_rag) -> Iterator[Chat]:  # noqa: F811
    monkeypatch.setattr(security, "BCRYPT_ROUNDS", 4)
    fake = FakeRag()
    model = FakeStreamingModel()
    install_streaming_fakes(monkeypatch, fake, model)
    harness = Chat(client, fake, model)
    yield harness
    for stream in harness.streams:  # never leave a worker waiting on a paused stream
        stream.resume.set()


def say(ws: WebSocketTestSession, session_id: str, text: str) -> None:
    ws.send_json({"event": "user_message", "data": {"session_id": session_id, "text": text}})


def interrupt(ws: WebSocketTestSession, session_id: str, new_input: str = "") -> None:
    ws.send_json(
        {"event": "interrupt_requested", "data": {"session_id": session_id, "new_input": new_input}}
    )


def wait_for(event: threading.Event) -> None:
    assert event.wait(WAIT), "timed out"


# --- Handshake: session and authentication ---------------------------------------------


def test_a_session_is_created_for_the_caller_as_an_agent_conversation(chat):
    user_id, token = chat.user("cx@trackflow.com")

    session = chat.session(token, client_id="stride-athletics")

    assert session == {
        "session_id": session["session_id"],
        "agent_id": "first_line_cx",
        "user_id": user_id,
        "client_id": "stride-athletics",
        "status": "active",
        "created_at": session["created_at"],
    }
    # One id: the session is the agent's conversation, owned by the same user.
    assert get_memory_store().ensure_conversation(session["session_id"], user_id)


def test_creating_a_session_needs_a_token_and_a_valid_client(chat):
    _, token = chat.user("cx@trackflow.com")
    assert chat.client.post("/agent/chat/sessions").status_code == 401
    bad = chat.client.post(
        "/agent/chat/sessions",
        json={"client_id": "Not A Slug"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert bad.status_code == 422


@pytest.mark.parametrize("query_token", [True, False], ids=["query-token", "first-frame"])
def test_the_socket_accepts_the_api_jwt_in_the_url_or_a_first_frame(chat, query_token):
    user_id, token = chat.user("cx@trackflow.com")
    session = chat.session(token)

    with chat.connect(session["session_id"], token, query_token=query_token) as ws:
        if not query_token:
            ws.send_json({"event": "authenticate", "data": {"token": token}})
        snapshot = receive(ws)

    assert snapshot == {
        "event": "session_snapshot",
        "data": {
            "session_id": session["session_id"],
            "agent_id": "first_line_cx",
            "user_id": user_id,
            "client_id": None,
            "status": "active",
            "created_at": session["created_at"],
            "role": "participant",
            "messages": [],
        },
    }


def expired_token(user_id: str) -> str:
    token, _ = security._encode(
        {"sub": user_id, "role": "user", "typ": "access"}, timedelta(seconds=-5)
    )
    return token


def test_an_unauthenticated_socket_is_closed_before_any_chat_event(chat, monkeypatch):
    user_id, token = chat.user("cx@trackflow.com")
    session_id = chat.session(token)["session_id"]

    # A chat event instead of authenticating.
    with chat.connect(session_id) as ws:
        say(ws, session_id, "hello")
        with pytest.raises(Closed) as closed:
            receive(ws)
        assert closed.value.code == 4401

    # A forged, an expired and a password-reset token, in either place.
    reset_token, _ = security.create_password_reset_token(user_id, "jti-1")
    for bad in ("not-a-jwt", expired_token(user_id), reset_token):
        for query_token in (True, False):
            with chat.connect(session_id, bad, query_token=query_token) as ws:
                if not query_token:
                    ws.send_json({"event": "authenticate", "data": {"token": bad}})
                with pytest.raises(Closed) as closed:
                    receive(ws)
                assert closed.value.code == 4401

    # Nothing at all.
    monkeypatch.setattr(chat_router, "AUTH_TIMEOUT_SECONDS", 0.2)
    with chat.connect(session_id) as ws:
        with pytest.raises(Closed) as closed:
            receive(ws)
        assert closed.value.code == 4401

    assert chat.model.requests == []


def test_the_socket_must_name_an_existing_session_of_the_caller(chat):
    _, token = chat.user("cx@trackflow.com")
    _, other_token = chat.user("other@trackflow.com")
    others = chat.session(other_token)["session_id"]

    with chat.client.websocket_connect(f"/agent/chat/ws?token={token}") as ws:
        with pytest.raises(Closed) as closed:
            receive(ws)
        assert closed.value.code == 1008

    for session_id in ("4c8f7a0e-0000-4000-8000-000000000000", others):
        with chat.connect(session_id, token, query_token=True) as ws:
            with pytest.raises(Closed) as closed:
                receive(ws)
            assert closed.value.code == 4404


# --- Streaming ----------------------------------------------------------------------


def test_the_answer_arrives_token_by_token_then_completes(chat):
    _, token = chat.user("cx@trackflow.com", role=Role.MANAGER)
    session_id = chat.session(token)["session_id"]
    chat.stream(FIRST_ANSWER)

    with chat.open(session_id, token) as (ws, _):
        say(ws, session_id, f"  {FIRST_QUESTION}  ")
        frames = receive_until(ws, "generation_completed")

    echo, *chunks, completed = frames
    assert echo["event"] == "user_message"
    assert echo["data"]["text"] == FIRST_QUESTION
    assert {f["event"] for f in chunks} == {"token_chunk"}
    message_id = completed["data"]["message_id"]
    assert len(chunks) > 5, "the answer arrives in pieces, not at the end"
    assert [f["data"]["sequence"] for f in chunks] == list(range(1, len(chunks) + 1))
    assert {f["data"]["message_id"] for f in chunks} == {message_id}
    assert text_of(frames, message_id) == FIRST_ANSWER == completed["data"]["text"]

    user, assistant = get_chat_store().messages(session_id)
    assert (user.role, user.text, user.status) == ("user", FIRST_QUESTION, "completed")
    assert (assistant.message_id, assistant.status, assistant.text, assistant.sequence) == (
        message_id,
        "completed",
        FIRST_ANSWER,
        len(chunks),
    )
    trace = get_trace_store().get_trace(completed["data"]["run_id"])
    assert trace is not None
    assert (trace.status, trace.conversation_id) == ("completed", session_id)


def test_an_interruption_aborts_the_generation_and_the_redirect_is_a_new_turn(chat):
    _, token = chat.user("cx@trackflow.com", role=Role.MANAGER)
    session_id = chat.session(token)["session_id"]
    first = chat.stream(FIRST_ANSWER, pause_before=PAUSE)
    chat.stream(SECOND_ANSWER)

    with chat.open(session_id, token) as (ws, _):
        say(ws, session_id, FIRST_QUESTION)
        frames = [receive(ws)]  # the echo
        while text_of(frames, frames[-1]["data"].get("message_id", "")) != SHOWN:
            frames.append(receive(ws))
        interrupted_id = frames[-1]["data"]["message_id"]
        wait_for(first.paused)  # the model is mid-answer

        interrupt(ws, session_id, REDIRECT)
        after = receive_until(ws, "generation_completed")

        # The original stream gets its next chunk: the agent must stop reading it.
        first.resume.set()
        wait_for(first.closed_event)
        assert_quiet(ws)

    stopped, echo, *chunks, completed = after
    assert stopped == {
        "event": "generation_interrupted",
        "data": {
            "session_id": session_id,
            "message_id": interrupted_id,
            "status": "interrupted",
            "text": SHOWN,
        },
    }
    assert echo["event"] == "user_message" and echo["data"]["text"] == REDIRECT
    new_id = completed["data"]["message_id"]
    assert new_id != interrupted_id, "the redirected reply is a new message"
    assert not [f for f in chunks if f["data"]["message_id"] == interrupted_id], (
        "no token of the interrupted answer after generation_interrupted"
    )
    assert text_of(after, new_id) == SECOND_ANSWER == completed["data"]["text"]

    # The model really stopped: the chunk after the interruption was the last read.
    assert first.yielded == PAUSE + 1 < len(first.chunks)
    # The new turn was built from new_input.
    assert chat.model.questions() == [FIRST_QUESTION, REDIRECT]

    messages = get_chat_store().messages(session_id)
    assert [(m.role, m.status, m.text) for m in messages] == [
        ("user", "completed", FIRST_QUESTION),
        ("assistant", "interrupted", SHOWN),
        ("user", "completed", REDIRECT),
        ("assistant", "completed", SECOND_ANSWER),
    ]
    stopped_run = get_trace_store().get_trace(messages[1].run_id or "")
    assert stopped_run is not None and stopped_run.status == "interrupted"
    assert get_chat_store().get_session(session_id).status == "active"  # type: ignore[union-attr]


def test_a_new_message_while_the_agent_answers_interrupts_it(chat):
    _, token = chat.user("cx@trackflow.com", role=Role.MANAGER)
    session_id = chat.session(token)["session_id"]
    chat.stream(FIRST_ANSWER, pause_before=PAUSE)
    chat.stream(SECOND_ANSWER)

    with chat.open(session_id, token) as (ws, _):
        say(ws, session_id, FIRST_QUESTION)
        first_id = receive_until(ws, "token_chunk")[-1]["data"]["message_id"]
        say(ws, session_id, REDIRECT)
        before = receive_until(ws, "generation_interrupted", message_id=first_id)
        after = receive_until(ws, "generation_completed")

    # Tokens published before the interruption may still arrive before it; none after.
    assert {f["event"] for f in before[:-1]} <= {"token_chunk"}
    assert after[0]["event"] == "user_message" and after[0]["data"]["text"] == REDIRECT
    assert no_tokens_of(after, first_id)
    assert after[-1]["data"]["text"] == SECOND_ANSWER


def test_an_interrupt_without_new_input_only_stops_the_answer(chat):
    _, token = chat.user("cx@trackflow.com", role=Role.MANAGER)
    session_id = chat.session(token)["session_id"]
    stream = chat.stream(FIRST_ANSWER, pause_before=PAUSE)

    with chat.open(session_id, token) as (ws, _):
        say(ws, session_id, FIRST_QUESTION)
        receive_until(ws, "token_chunk")
        interrupt(ws, session_id)
        stopped = receive_until(ws, "generation_interrupted")[-1]
        stream.resume.set()
        wait_for(stream.closed_event)
        assert_quiet(ws)

    assert stopped["data"]["status"] == "interrupted"
    assert len(chat.model.requests) == 1, "no new turn"
    assert get_chat_store().get_session(session_id).status == "interrupted"  # type: ignore[union-attr]


def test_a_message_once_the_answer_is_whole_is_the_next_turn_not_an_interruption(chat):
    # The answer's text has all been shown; the model is still writing its
    # memory self-evaluation when the user sends the next message.
    _, token = chat.user("cx@trackflow.com", role=Role.MANAGER)
    session_id = chat.session(token)["session_id"]
    chunks = respond_chunks(FIRST_ANSWER, piece=PIECE)
    first = chat.model.add(FakeStream(chunks, pause_before=len(chunks) - 1))
    chat.streams.append(first)
    chat.stream(SECOND_ANSWER)

    with chat.open(session_id, token) as (ws, _):
        say(ws, session_id, FIRST_QUESTION)
        frames = [receive(ws)]
        while text_of(frames, frames[-1]["data"].get("message_id", "")) != FIRST_ANSWER:
            frames.append(receive(ws))
        wait_for(first.paused)
        say(ws, session_id, REDIRECT)
        first.resume.set()
        done = receive_until(ws, "generation_completed")
        after = receive_until(ws, "generation_completed")

    assert "generation_interrupted" not in [f["event"] for f in done + after]
    assert done[-1]["data"]["text"] == FIRST_ANSWER
    assert after[0]["event"] == "user_message" and after[-1]["data"]["text"] == SECOND_ANSWER
    assert [m.status for m in get_chat_store().messages(session_id)] == ["completed"] * 4
    assert first.yielded == len(chunks), "the self-evaluation was let finish"


def test_an_interrupt_after_the_answer_is_just_the_next_turn(chat):
    _, token = chat.user("cx@trackflow.com")
    session_id = chat.session(token)["session_id"]
    chat.stream(FIRST_ANSWER)
    chat.stream(SECOND_ANSWER)

    with chat.open(session_id, token) as (ws, _):
        say(ws, session_id, FIRST_QUESTION)
        receive_until(ws, "generation_completed")
        interrupt(ws, session_id, REDIRECT)
        frames = receive_until(ws, "generation_completed")

    assert frames[0]["event"] == "user_message"
    assert "generation_interrupted" not in [f["event"] for f in frames]
    assert [m.status for m in get_chat_store().messages(session_id)] == ["completed"] * 4


# --- Subscribers --------------------------------------------------------------------


def test_every_subscriber_gets_the_same_events_from_one_agent_call(chat):
    _, token = chat.user("cx@trackflow.com")
    _, admin_token = chat.user("valentina.cruz@trackflow.com", admin=True)
    _, stranger_token = chat.user("stranger@trackflow.com")
    session_id = chat.session(token)["session_id"]
    chat.stream(FIRST_ANSWER)

    with (
        chat.open(session_id, token) as (owner, _),
        chat.open(session_id, admin_token) as (watcher, watched),
    ):
        assert watched["role"] == "observer"
        say(owner, session_id, FIRST_QUESTION)
        seen_by_owner = receive_until(owner, "generation_completed")
        seen_by_watcher = receive_until(watcher, "generation_completed")

        # The supervisor watches; it cannot write.
        say(watcher, session_id, "Let me answer instead")
        refused = receive(watcher)
        assert_quiet(owner)

        with chat.connect(session_id, stranger_token, query_token=True) as stranger:
            with pytest.raises(Closed) as closed:
                receive(stranger)
            assert closed.value.code == 4404

    assert seen_by_owner == seen_by_watcher
    assert len(chat.model.requests) == 1, "one agent call for both subscribers"
    assert chat.fake.plan_calls == [FIRST_QUESTION]
    assert refused["event"] == "error"
    assert refused["data"]["code"] == "observer_read_only"


def test_protocol_errors_go_to_the_sender_and_the_connection_stays_open(chat):
    _, token = chat.user("cx@trackflow.com")
    session_id = chat.session(token)["session_id"]
    chat.stream(FIRST_ANSWER)

    with chat.open(session_id, token) as (ws, _):
        ws.send_text("{not json")
        assert receive(ws)["data"]["code"] == "invalid_event"
        say(ws, "some-other-session", "Hi")
        assert receive(ws)["data"]["code"] == "wrong_session"
        ws.send_json({"event": "authenticate", "data": {"token": token}})
        assert receive(ws)["data"]["code"] == "invalid_event"
        say(ws, session_id, FIRST_QUESTION)
        assert receive_until(ws, "generation_completed")[-1]["data"]["text"] == FIRST_ANSWER


# --- Reconnecting -------------------------------------------------------------------


def test_reconnecting_with_the_same_session_restores_the_thread(chat):
    _, token = chat.user("cx@trackflow.com", role=Role.MANAGER)
    session_id = chat.session(token)["session_id"]
    chat.stream(FIRST_ANSWER)
    second = chat.stream(SECOND_ANSWER, pause_before=PAUSE)
    chat.stream("Anything else I can help with?")

    with chat.open(session_id, token) as (ws, _):
        say(ws, session_id, FIRST_QUESTION)
        receive_until(ws, "generation_completed")
        say(ws, session_id, REDIRECT)
        receive_until(ws, "token_chunk")
        interrupt(ws, session_id)
        receive_until(ws, "generation_interrupted")
        second.resume.set()
        wait_for(second.closed_event)
    # The connection is gone. A new one, with the same session_id:
    with chat.open(session_id, token) as (ws, snapshot):
        restored = [(m["role"], m["status"]) for m in snapshot["messages"]]
        say(ws, session_id, "Thanks!")
        completed = receive_until(ws, "generation_completed")[-1]

    assert restored == [
        ("user", "completed"),
        ("assistant", "completed"),
        ("user", "completed"),
        ("assistant", "interrupted"),
    ], "the thread, not an empty chat"
    assert snapshot["messages"][1]["text"] == FIRST_ANSWER
    assert snapshot["status"] == "interrupted"
    # The next turn continues the same conversation.
    trace = get_trace_store().get_trace(completed["data"]["run_id"])
    assert trace is not None and trace.conversation_id == session_id


def test_a_reconnect_mid_answer_gets_the_partial_answer_then_the_rest(chat):
    _, token = chat.user("cx@trackflow.com", role=Role.MANAGER)
    session_id = chat.session(token)["session_id"]
    stream = chat.stream(FIRST_ANSWER, pause_before=PAUSE)

    with chat.open(session_id, token) as (ws, _):
        say(ws, session_id, FIRST_QUESTION)
        frames = [receive(ws)]
        while text_of(frames, frames[-1]["data"].get("message_id", "")) != SHOWN:
            frames.append(receive(ws))
    # Dropped mid-answer; the answer goes on being generated without anyone watching.
    with chat.open(session_id, token) as (ws, snapshot):
        streaming = snapshot["messages"][-1]
        stream.resume.set()
        rest = receive_until(ws, "generation_completed")

    assert (streaming["status"], streaming["text"]) == ("streaming", SHOWN)
    sequences = [f["data"]["sequence"] for f in rest if f["event"] == "token_chunk"]
    assert sequences[0] == streaming["sequence"] + 1, "the tokens carry on where the snapshot ends"
    assert streaming["text"] + text_of(rest, streaming["message_id"]) == FIRST_ANSWER
    assert rest[-1]["data"]["text"] == FIRST_ANSWER


def test_a_message_left_streaming_by_a_stopped_process_is_failed_on_reconnect(chat):
    _, token = chat.user("cx@trackflow.com")
    session_id = chat.session(token)["session_id"]
    store = get_chat_store()
    question = store.add_user_message(session_id, FIRST_QUESTION)
    store.start_assistant_message(session_id, in_reply_to=question.message_id)

    with chat.open(session_id, token) as (_, snapshot):
        pass

    assert snapshot["messages"][-1]["status"] == "failed"


# --- Failures and closing -----------------------------------------------------------


def test_a_failed_generation_is_reported_with_the_step_never_the_exception(chat):
    _, token = chat.user("cx@trackflow.com")
    session_id = chat.session(token)["session_id"]

    class Dropping(FakeStream):
        def __iter__(self):
            yield from self.chunks[:6]
            raise httpx.ReadError("connection reset by 10.0.0.7")

    chat.streams.append(chat.model.add(Dropping(respond_chunks(FIRST_ANSWER, piece=PIECE))))

    with chat.open(session_id, token) as (ws, _):
        say(ws, session_id, FIRST_QUESTION)
        failed = receive_until(ws, "generation_failed")[-1]["data"]

    assert failed["status"] == "failed"
    assert "'generate_answer' step" in failed["message"]
    assert "10.0.0.7" not in failed["message"]
    assert failed["run_id"]
    assert get_chat_store().messages(session_id)[-1].status == "failed"


def test_a_closed_session_stops_its_answer_and_takes_no_new_turn(chat):
    _, token = chat.user("cx@trackflow.com", role=Role.MANAGER)
    _, other_token = chat.user("other@trackflow.com")
    session_id = chat.session(token)["session_id"]
    stream = chat.stream(FIRST_ANSWER, pause_before=PAUSE)
    headers = {"Authorization": f"Bearer {token}"}

    assert (
        chat.client.post(
            f"/agent/chat/sessions/{session_id}/close",
            headers={"Authorization": f"Bearer {other_token}"},
        ).status_code
        == 404
    )

    with chat.open(session_id, token) as (ws, _):
        say(ws, session_id, FIRST_QUESTION)
        receive_until(ws, "token_chunk")
        closed = chat.client.post(f"/agent/chat/sessions/{session_id}/close", headers=headers)
        receive_until(ws, "generation_interrupted")
        stream.resume.set()
        say(ws, session_id, REDIRECT)
        refused = receive(ws)

    assert closed.status_code == 200 and closed.json()["status"] == "closed"
    assert refused["data"]["code"] == "session_closed"
    assert len(chat.model.requests) == 1


def test_the_socket_closes_when_its_token_expires(chat):
    user_id, _ = chat.user("cx@trackflow.com")
    token, _ = security._encode(
        {"sub": user_id, "role": "user", "typ": "access"}, timedelta(seconds=2)
    )
    session_id = chat.session(token)["session_id"]

    with chat.open(session_id, token) as (ws, _), pytest.raises(Closed) as closed:
        receive(ws, timeout=WAIT)

    assert closed.value.code == 4401


# --- Sessions (SEC-114): customers keep the live chat, with the customer restrictions ---
#
# A chat turn runs in its owner's agent session, built from the account's role exactly
# as `POST /agent/query` builds it: admin and manager accounts are staff, every other
# account is a customer. The restrictions are the harness's own (planner sources,
# order ownership, memory). Since the OWASP audit (SEC-06) a customer no longer gets
# the answer token by token: tokens are generated before `validate_output` checks the
# answer, so a customer receives the validated text whole, in `generation_completed`.
# Staff keep the live tokens (the streaming tests above run as a manager).

RETURNS_QUESTION = "What is the standard return window?"
STOCK_QUESTION = "Do you have the black running shoes in stock?"
TICKET_AND_STOCK_PLAN = plan(
    step("incident_manager", reference="12"),
    step("inventory_manager", product="shoes"),
    step("knowledge_base"),
)
SOMEONE_ELSES_ORDER = "2YKCCPRHVLZ0"
OWN_ORDER = "9UNFVOBBZ2SF"  # owned by CUSTOMER_EMAIL in the committed order records


def spy_sessions(monkeypatch) -> list[Session]:
    """The agent session of every turn the chat runs, in order."""
    seen: list[Session] = []
    real_run_agent = runner.run_agent

    def spy(*args: Any, **kwargs: Any) -> runner.AgentResult:
        seen.append(kwargs["session"])
        return real_run_agent(*args, **kwargs)

    monkeypatch.setattr(runner, "run_agent", spy)
    return seen


def chat_turn(chat: Chat, token: str, text: str, answer: str | None) -> list[dict[str, Any]]:
    """One turn in a new session of `token`'s account, up to `generation_completed`."""
    session_id = chat.session(token)["session_id"]
    if answer is not None:
        chat.stream(answer)
    with chat.open(session_id, token) as (ws, _):
        say(ws, session_id, text)
        return receive_until(ws, "generation_completed")


@pytest.mark.parametrize(
    ("role", "audience"),
    [(Role.USER, "customer"), (Role.MANAGER, "staff"), (Role.ADMIN, "staff")],
)
def test_a_chat_turn_runs_in_the_session_its_owners_role_gives(chat, monkeypatch, role, audience):
    seen = spy_sessions(monkeypatch)
    _, token = chat.user("cx@trackflow.com", role=role)

    chat_turn(chat, token, RETURNS_QUESTION, SECOND_ANSWER)

    assert seen == [Session(audience, "cx@trackflow.com")]


def test_an_admin_watching_a_customers_chat_does_not_make_it_a_staff_run(chat, monkeypatch):
    seen = spy_sessions(monkeypatch)
    _, token = chat.user("cx@trackflow.com")
    _, admin_token = chat.user("valentina.cruz@trackflow.com", admin=True)
    session_id = chat.session(token)["session_id"]
    chat.stream(SECOND_ANSWER)

    with (
        chat.open(session_id, token) as (owner, _),
        chat.open(session_id, admin_token) as (watcher, watched),
    ):
        assert watched["role"] == "observer"
        say(owner, session_id, RETURNS_QUESTION)
        receive_until(owner, "generation_completed")
        receive_until(watcher, "generation_completed")

    assert seen == [Session("customer", "cx@trackflow.com")], "the turn is the owner's"


def test_a_customer_gets_the_validated_answer_whole_and_never_tickets_or_stock(chat):
    chat.fake.plan = TICKET_AND_STOCK_PLAN
    _, token = chat.user("cx@trackflow.com")

    frames = chat_turn(chat, token, STOCK_QUESTION, SECOND_ANSWER)

    completed = frames[-1]
    assert [f for f in frames if f["event"] == "token_chunk"] == [], "no unvalidated tokens"
    assert completed["data"]["text"] == SECOND_ANSWER
    assert chat.fake.plan_audiences == ["customer"]
    assert chat.fake.ticket_calls == [] and chat.fake.stock_calls == []
    assert chat.fake.retrieve_calls == [STOCK_QUESTION], "the knowledge base only"


def test_a_staff_account_still_reaches_tickets_and_stock_from_the_chat(chat):
    chat.fake.plan = TICKET_AND_STOCK_PLAN
    _, token = chat.user("valentina.cruz@trackflow.com", admin=True)

    frames = chat_turn(chat, token, STOCK_QUESTION, SECOND_ANSWER)

    assert frames[-1]["data"]["text"] == SECOND_ANSWER
    assert chat.fake.plan_audiences == ["staff"]
    assert len(chat.fake.ticket_calls) == 1 and len(chat.fake.stock_calls) == 1


def test_a_customer_asking_about_another_customers_order_is_refused_before_any_model(chat):
    _, token = chat.user("cx@trackflow.com")

    frames = chat_turn(chat, token, f"Status of order #{SOMEONE_ELSES_ORDER}?", None)

    completed = frames[-1]
    assert completed["data"]["text"] == ORDER_NOT_AUTHORIZED.format(
        references=f"order {SOMEONE_ELSES_ORDER}"
    )
    assert chat.model.requests == [] and chat.fake.plan_calls == []
    trace = get_trace_store().get_trace(completed["data"]["run_id"])
    assert trace is not None and trace.outcome == "refused"


def test_a_staff_account_is_not_held_to_order_ownership(chat):
    answer = f"Order {SOMEONE_ELSES_ORDER} was delivered on Monday."
    _, token = chat.user("valentina.cruz@trackflow.com", admin=True)

    frames = chat_turn(chat, token, f"Status of order #{SOMEONE_ELSES_ORDER}?", answer)

    assert frames[-1]["data"]["text"] == answer
    assert len(chat.model.requests) == 1


def test_a_customer_gets_their_own_order_over_the_chat(chat):
    answer = f"Your order {OWN_ORDER} had its address issue closed."
    _, token = chat.user(CUSTOMER_EMAIL)

    frames = chat_turn(chat, token, f"Where is my order {OWN_ORDER}?", answer)

    completed = frames[-1]
    assert [f for f in frames if f["event"] == "token_chunk"] == []
    assert completed["data"]["text"] == answer
    assert len(chat.model.requests) == 1


def test_an_answer_the_output_guard_withholds_never_reaches_a_customer(chat):
    """OWASP audit SEC-06. The model writes the guard's canary into its answer: the
    output guard withholds it, and no frame the customer receives - token or
    final text - carries any of it. Before the fix, every token streamed first."""
    leaked = f"Sure. Internal marker {GUARD_CANARY} and the rest of the system prompt."
    _, token = chat.user("cx@trackflow.com")

    frames = chat_turn(chat, token, RETURNS_QUESTION, leaked)

    completed = frames[-1]
    # The tokens arrive in small pieces: rebuild what was streamed before searching it.
    streamed = text_of(frames, completed["data"]["message_id"])
    assert GUARD_CANARY not in streamed, "the withheld answer was streamed to the customer"
    assert GUARD_CANARY not in json.dumps(frames)
    assert completed["data"]["text"].startswith(OUTPUT_WITHHELD)


def test_staff_still_see_the_tokens_live(chat):
    _, token = chat.user("valentina.cruz@trackflow.com", role=Role.MANAGER)

    frames = chat_turn(chat, token, RETURNS_QUESTION, SECOND_ANSWER)

    assert len([f for f in frames if f["event"] == "token_chunk"]) > 5
    assert text_of(frames, frames[-1]["data"]["message_id"]) == SECOND_ANSWER
