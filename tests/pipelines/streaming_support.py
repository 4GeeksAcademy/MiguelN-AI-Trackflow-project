"""Fakes for streamed generation (Real-Time Systems Part 2), shared by the unit and
WebSocket tests.

`FakeStreamingModel` stands in for `rag._generation_client()` when a run is
streamed: each request gets the next scripted `FakeStream`, which yields OpenAI
chat-completion chunks carrying the `respond` call's arguments in pieces, and
records how many chunks it handed out and whether it was closed - the evidence
that an interruption stops the model, not only what the user sees.

A stream can pause before a given chunk until the test resumes it, so a test
can interrupt "mid-response" at an exact point.
"""

import json
import threading
from collections.abc import Iterator
from types import SimpleNamespace
from typing import Any

from data.pipelines import rag
from services.agent import planner
from services.agent.guardrails import isolation
from services.agent.tools import mcp_lookups

WAIT_SECONDS = 10.0


def chunk(
    *,
    name: str | None = None,
    arguments: str | None = None,
    content: str | None = None,
    index: int = 0,
) -> Any:
    calls = None
    if name is not None or arguments is not None:
        calls = [
            SimpleNamespace(index=index, function=SimpleNamespace(name=name, arguments=arguments))
        ]
    delta = SimpleNamespace(content=content, tool_calls=calls)
    return SimpleNamespace(choices=[SimpleNamespace(delta=delta)])


def respond_arguments(
    answer: str,
    *,
    memory_check: str = "nothing_to_remember",
    reason: str = "fake self-evaluation",
    proposal: dict[str, Any] | None = None,
) -> str:
    arguments: dict[str, Any] = {
        "answer": answer,
        "memory_check": memory_check,
        "memory_check_reason": reason,
    }
    if proposal is not None:
        arguments["memory_proposal"] = proposal
    return json.dumps(arguments)


def respond_chunks(answer: str, *, piece: int = 6, **arguments: Any) -> list[Any]:
    """The `respond` call for `answer`, split into argument pieces of `piece` characters."""
    text = respond_arguments(answer, **arguments)
    pieces = [text[i : i + piece] for i in range(0, len(text), piece)]
    return [chunk(name="respond", arguments=pieces[0])] + [
        chunk(arguments=part) for part in pieces[1:]
    ]


class FakeStream:
    """One streamed reply: yields its chunks, can pause, records reads and closing."""

    def __init__(self, chunks: list[Any], *, pause_before: int | None = None) -> None:
        self.chunks = list(chunks)
        self.pause_before = pause_before
        self.paused = threading.Event()
        self.resume = threading.Event()
        self.closed_event = threading.Event()
        self.yielded = 0

    @property
    def closed(self) -> bool:
        return self.closed_event.is_set()

    def __iter__(self) -> Iterator[Any]:
        for position, item in enumerate(self.chunks):
            if self.closed:
                return
            if position == self.pause_before:
                self.paused.set()
                if not self.resume.wait(WAIT_SECONDS):
                    raise TimeoutError("the test never resumed the stream")
            self.yielded += 1
            yield item

    def close(self) -> None:
        self.closed_event.set()


class FakeStreamingModel:
    """`rag._generation_client()` for streamed runs: scripted streams, in order."""

    def __init__(self, *streams: FakeStream) -> None:
        self._streams = list(streams)
        self._lock = threading.Lock()
        self.requests: list[dict[str, Any]] = []
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._create))

    def add(self, stream: FakeStream) -> FakeStream:
        with self._lock:
            self._streams.append(stream)
        return stream

    def _create(self, **request: Any) -> Any:
        with self._lock:
            self.requests.append(request)
            if not request.get("stream"):
                raise AssertionError("a streamed run must ask the model for a stream")
            if not self._streams:
                raise AssertionError("no scripted stream left for this request")
            return self._streams.pop(0)

    def questions(self) -> list[str]:
        """The QUESTION block of each request, in order, without the harness's
        `<<untrusted kind=customer_message>>` envelope around it (SEC-114)."""
        with self._lock:
            requests = list(self.requests)
        return [
            _unwrap(request["messages"][-1]["content"].rsplit("QUESTION\n", 1)[-1])
            for request in requests
        ]


def _unwrap(block: str) -> str:
    """The text inside an `isolation.envelope`, or `block` itself if it has none."""
    lines = block.strip().split("\n")
    if len(lines) >= 2 and lines[0].startswith(isolation.OPEN) and lines[-1] == isolation.CLOSE:
        return "\n".join(lines[1:-1])
    return block


def install_streaming_fakes(monkeypatch, fake: Any, model: FakeStreamingModel) -> None:
    """Route the graph's sources to `fake` (a test_agent_graph.FakeRag), and its
    generation to the real `respond.generate_response` over `model`."""
    monkeypatch.setattr(rag, "retrieve", fake.retrieve)
    monkeypatch.setattr(rag, "_generation_client", lambda: model)
    monkeypatch.setattr(planner, "choose_sources", fake.choose_sources)
    monkeypatch.setattr(mcp_lookups, "lookup_ticket", fake.lookup_ticket)
    monkeypatch.setattr(mcp_lookups, "lookup_stock", fake.lookup_stock)

    def forbidden(*_: Any, **__: Any) -> Any:
        raise AssertionError("The agent answers through respond.generate_response")

    monkeypatch.setattr(rag, "generate_answer", forbidden)
    monkeypatch.setattr(rag, "query", forbidden)
