"""Token streaming and stream abort for the agent's answer (Real-Time Systems Part 2).

The agent itself is unchanged: this module only lets a caller *watch* the answer
being generated and *stop* it. Nothing here knows about WebSockets.

How tokens get out. The answer is the `answer` argument of the forced `respond`
tool call (`respond.generate_response`), generated through the OpenAI SDK, not
a LangChain chat model, so LangGraph's `messages` stream mode never sees it, and
`values`/`updates` only carry the finished answer. When a run is streamed,
`generate_response` asks the model for a stream, pulls the answer text out of
the tool-argument deltas with `JsonStringFieldStream`, and writes each piece to
LangGraph's **custom** stream mode (`emit_token`), the same channel the routers
write their decisions to. The runner forwards those events to the caller.

How a run is stopped. A `GenerationControl` is shared by the caller and the
thread running the graph, and has two abort points:

- the model stream checks it on every chunk and, when it is set, closes the HTTP
  stream (the provider stops generating) and raises `GenerationCancelled`;
- the runner checks it on every graph event, so a run interrupted during
  planning or a lookup stops at the next step boundary, before the model is
  ever called.

The commit point. Once the answer is whole - its text has all been streamed, and
the model is only finishing its memory self-evaluation - or once the graph heads
into its local tail (`propose_memory` / `compose_response`, fixed texts and
memory-store writes, no model call), the run can no longer be cancelled:
`try_cancel()` answers False and the run completes within moments. A message sent
then is the next turn, not an interruption of an answer the user already has,
and a memory proposal is never opened behind an answer the user did not see.

This is not LangGraph's `interrupt()`: that pauses a run so it can be resumed;
an interrupted generation is over, and the user's next message is a new run.
"""

import threading
from collections.abc import Callable, Iterator, Mapping
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Any, Final

from langgraph.config import get_stream_writer

from services.agent.errors import GenerationCancelled
from services.agent.state import (
    ANSWER_LOOKUP_FAILED,
    ANSWER_NO_INFORMATION,
    COMPOSE_RESPONSE,
    PROPOSE_MEMORY,
)

# The key of a token event in LangGraph's custom stream. Router decisions use
# `edge`, so the trace recorder and the token forwarding never confuse the two.
TOKEN_KEY: Final = "token"

# The local tail of the graph: fixed texts and memory-store writes, no model call.
TAIL_NODES: Final = frozenset({PROPOSE_MEMORY, COMPOSE_RESPONSE})
# Fixed answers reach the tail through a plain edge, which writes no decision:
# their end is the commit point.
FIXED_ANSWER_NODES: Final = frozenset({ANSWER_NO_INFORMATION, ANSWER_LOOKUP_FAILED})


class GenerationControl:
    """One streamed run's abort switch, shared by the caller and the graph's threads.

    `on_token` receives each piece of the generated answer, in order, on the
    thread running the graph.
    """

    def __init__(self, on_token: Callable[[str], None] | None = None) -> None:
        self.on_token = on_token
        # Set by the runner as soon as the run has an id: what an interrupted
        # message links to, since the run never returns a result.
        self.run_id: str | None = None
        self._lock = threading.Lock()
        self._cancelled = threading.Event()
        self._committed = False

    @property
    def cancelled(self) -> bool:
        return self._cancelled.is_set()

    @property
    def committed(self) -> bool:
        with self._lock:
            return self._committed

    def try_cancel(self) -> bool:
        """Ask the run to stop. False when it is past the commit point: it then completes."""
        with self._lock:
            if self._committed:
                return False
            self._cancelled.set()
            return True

    def commit(self) -> bool:
        """The answer is whole: from now on the run completes. False if it was cancelled first."""
        with self._lock:
            if not self._cancelled.is_set():
                self._committed = True
            return self._committed

    def raise_if_cancelled(self) -> None:
        if self._cancelled.is_set():
            raise GenerationCancelled()

    def checkpoint(self, mode: str, event: Any) -> None:
        """Called by the runner on every stream event: stop here, or commit to finishing."""
        with self._lock:
            if self._committed:
                return
            if self._cancelled.is_set():
                if _is_decision(mode, event):
                    # A router writes its decision before its node's end: let the
                    # node's row be recorded, and stop at its end instead - the
                    # next node has not started then.
                    return
                raise GenerationCancelled()
            if enters_tail(mode, event):
                self._committed = True

    def emit(self, token: str) -> None:
        if token and self.on_token is not None:
            self.on_token(token)


def _is_decision(mode: str, event: Any) -> bool:
    return mode == "custom" and isinstance(event, Mapping) and "edge" in event


def enters_tail(mode: str, event: Any) -> bool:
    """True for the stream event after which only the graph's local tail remains."""
    if not isinstance(event, Mapping):
        return False
    if mode == "custom" and "edge" in event:
        return event.get("to") in TAIL_NODES
    if mode == "tasks" and "input" not in event:
        return event.get("name") in FIXED_ANSWER_NODES and event.get("error") is None
    return False


def token_of(mode: str, event: Any) -> str | None:
    """The answer text a stream event carries, if it is a token event."""
    if mode == "custom" and isinstance(event, Mapping):
        token = event.get(TOKEN_KEY)
        if isinstance(token, str):
            return token
    return None


# --- Which run is streamed ------------------------------------------------------------
# A context variable, set by the runner around `graph.stream`: LangGraph runs each
# node under a copy of the caller's context, so the generation node sees it. Unset,
# `generate_response` keeps its one-shot call (`/agent/query`, the CLIs, the evals).

_ACTIVE: ContextVar[GenerationControl | None] = ContextVar("agent_generation_control", default=None)


def active_control() -> GenerationControl | None:
    return _ACTIVE.get()


@contextmanager
def activate(control: GenerationControl | None) -> Iterator[None]:
    token = _ACTIVE.set(control)
    try:
        yield
    finally:
        _ACTIVE.reset(token)


def emit_token(text: str) -> None:
    """Write a piece of the answer to the run's custom stream (no-op outside a run)."""
    if not text:
        return
    try:
        write = get_stream_writer()
    except RuntimeError:  # outside a graph run, like `graph._decide`
        return
    write({TOKEN_KEY: text})


# --- The answer, out of the streamed tool arguments ---------------------------------------

_ESCAPES: Final = {
    '"': '"',
    "\\": "\\",
    "/": "/",
    "b": "\b",
    "f": "\f",
    "n": "\n",
    "r": "\r",
    "t": "\t",
}
_REPLACEMENT: Final = "�"


class JsonStringFieldStream:
    """Decodes one top-level string field of a JSON object that arrives in pieces.

    `feed()` takes the next piece of the raw JSON text and returns the field's
    decoded characters that piece completed: an escape split across pieces, a
    `\\uXXXX` and a surrogate pair are held until they are whole. The field is
    found by key at the top level only, in any position; the same key nested in
    another object, or the key's text inside another string, is ignored. A field
    that is not a string yields nothing.
    """

    def __init__(self, field: str) -> None:
        self.field = field
        self.done = False
        # Containers open around the current position: "{" or "[".
        self._stack: list[str] = []
        # At the top level: "key" (a key comes next), "colon", "value", "comma".
        self._expect = "key"
        self._key: str | None = None
        # Inside a string: whether it is a top-level key, and whether it is our value.
        self._in_string = False
        self._string_is_key = False
        self._capturing = False
        self._key_chars: list[str] = []
        self._escape: str | None = None  # "" after "\", hex digits after "\u"
        self._high_surrogate: int | None = None

    def feed(self, piece: str) -> str:
        out: list[str] = []
        for char in piece:
            if self._in_string:
                self._string_char(char, out)
            else:
                self._structural_char(char)
        return "".join(out)

    # Outside strings: track nesting and where the top-level key/value is.
    def _structural_char(self, char: str) -> None:
        top_level = len(self._stack) == 1 and self._stack[0] == "{"
        if char == '"':
            self._in_string = True
            self._string_is_key = top_level and self._expect == "key"
            self._capturing = (
                top_level and self._expect == "value" and self._key == self.field and not self.done
            )
            self._key_chars = []
            return
        if char in "{[":
            if top_level and self._expect == "value":
                self._expect = "comma"
            self._stack.append(char)
        elif char in "}]":
            if self._stack:
                self._stack.pop()
        elif top_level and char == ":":
            self._expect = "value"
        elif top_level and char == ",":
            self._expect = "key"
            self._key = None
        elif top_level and self._expect == "value" and not char.isspace():
            self._expect = "comma"  # a number, true, false or null

    def _string_char(self, char: str, out: list[str]) -> None:
        if self._escape is not None:
            self._escape_char(char, out)
            return
        if char == "\\":
            self._escape = ""
            return
        if char == '"':
            self._end_string(out)
            return
        self._character(char, out)

    def _escape_char(self, char: str, out: list[str]) -> None:
        assert self._escape is not None
        if self._escape == "":
            if char == "u":
                self._escape = "u"
                return
            self._escape = None
            self._character(_ESCAPES.get(char, char), out)
            return
        self._escape += char
        if len(self._escape) < 5:  # "u" + four hex digits
            return
        digits, self._escape = self._escape[1:], None
        try:
            code = int(digits, 16)
        except ValueError:
            self._character(_REPLACEMENT, out)
            return
        self._code_point(code, out)

    def _code_point(self, code: int, out: list[str]) -> None:
        if 0xD800 <= code <= 0xDBFF:
            if self._high_surrogate is not None:
                self._emit(_REPLACEMENT, out)
            self._high_surrogate = code
            return
        if 0xDC00 <= code <= 0xDFFF:
            if self._high_surrogate is None:
                self._emit(_REPLACEMENT, out)
                return
            high, self._high_surrogate = self._high_surrogate, None
            self._emit(chr(0x10000 + ((high - 0xD800) << 10) + (code - 0xDC00)), out)
            return
        self._character(chr(code), out)

    def _character(self, char: str, out: list[str]) -> None:
        if self._high_surrogate is not None:
            # A high surrogate not followed by its low half.
            self._high_surrogate = None
            self._emit(_REPLACEMENT, out)
        self._emit(char, out)

    def _emit(self, char: str, out: list[str]) -> None:
        if self._string_is_key:
            self._key_chars.append(char)
        elif self._capturing:
            out.append(char)

    def _end_string(self, out: list[str]) -> None:
        if self._high_surrogate is not None:
            self._high_surrogate = None
            self._emit(_REPLACEMENT, out)
        if self._string_is_key:
            self._key = "".join(self._key_chars)
            self._expect = "colon"
        elif len(self._stack) == 1 and self._expect == "value":
            self._expect = "comma"
            if self._capturing:
                self.done = True
        self._in_string = False
        self._string_is_key = False
        self._capturing = False
