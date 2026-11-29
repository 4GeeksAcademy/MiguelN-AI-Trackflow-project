"""The chat's contract: the ChatSession entity and the events on the WebSocket.

Every frame, both ways, is `{"event": <name>, "data": {...}}`, with the names and
fields of the BRIEFING (`real-time-communication-context.md`). Nothing here is
shared with any other notification payload.

Client -> server:
    authenticate         {token}                   first frame, when the URL has no token
    user_message         {session_id, text}        a new turn
    interrupt_requested  {session_id, new_input}   stop the answer; new_input, if any,
                                                   is the next turn

Server -> client:
    session_snapshot        {session_id, agent_id, user_id, client_id, status, created_at,
                             role, messages: [...]}  first event of every connection
    user_message            {session_id, message_id, text}
    token_chunk             {session_id, message_id, token, sequence}
    generation_interrupted  {session_id, message_id, status: "interrupted", text}
    generation_completed    {session_id, message_id, text, run_id}
    generation_failed       {session_id, message_id, status: "failed", message, run_id}
    error                   {code, message}         only to the connection that caused it

`session_id` is the agent's conversation id: one id for the session, its
memory proposals and its runs' traces.
"""

from typing import Annotated, Any, Final, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, TypeAdapter

from services.knowledge.models import MAX_QUESTION_LENGTH

# The agent this chat talks to (BRIEFING section 2): the first-line CX agent from
# Valentina Cruz's area, which is `services/agent`'s graph, unchanged.
AGENT_ID: Final = "first_line_cx"

SessionStatus = Literal["active", "interrupted", "closed"]
MessageRole = Literal["user", "assistant"]
MessageStatus = Literal["streaming", "completed", "interrupted", "failed"]
# A connection's place in the session: the owner takes part, an admin watches.
SubscriberRole = Literal["participant", "observer"]

# A brand client's slug, the rule `products.client_id` follows.
CLIENT_ID_PATTERN: Final = r"^[a-z0-9]+(-[a-z0-9]+)*$"
MAX_TOKEN_LENGTH: Final = 4096

# The text of a turn: the same transport limit as `POST /agent/query`.
ChatText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_QUESTION_LENGTH)
]
# A redirect may be empty: interrupting without a new message just stops the answer.
RedirectText = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=MAX_QUESTION_LENGTH)
]
SessionId = Annotated[str, StringConstraints(min_length=1, max_length=64)]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


# --- REST ----------------------------------------------------------------------------


class ChatSessionCreate(_Strict):
    # The brand client the conversation is about, when the caller knows it.
    client_id: (
        Annotated[str, StringConstraints(max_length=64, pattern=CLIENT_ID_PATTERN)] | None
    ) = None


class ChatSessionView(_Strict):
    """The BRIEFING's ChatSession."""

    session_id: str
    agent_id: str
    user_id: str
    client_id: str | None
    status: SessionStatus
    created_at: str


# --- Client -> server ----------------------------------------------------------------


class AuthenticateData(_Strict):
    token: Annotated[str, StringConstraints(min_length=1, max_length=MAX_TOKEN_LENGTH)]


class UserMessageData(_Strict):
    session_id: SessionId
    text: ChatText


class InterruptRequestedData(_Strict):
    session_id: SessionId
    new_input: RedirectText = ""


class AuthenticateFrame(_Strict):
    event: Literal["authenticate"]
    data: AuthenticateData


class UserMessageFrame(_Strict):
    event: Literal["user_message"]
    data: UserMessageData


class InterruptRequestedFrame(_Strict):
    event: Literal["interrupt_requested"]
    data: InterruptRequestedData


InboundFrame = Annotated[
    AuthenticateFrame | UserMessageFrame | InterruptRequestedFrame,
    Field(discriminator="event"),
]
INBOUND: Final[TypeAdapter[InboundFrame]] = TypeAdapter(InboundFrame)


def parse_inbound(raw: str | bytes) -> InboundFrame:
    """One client frame, validated. Raises pydantic.ValidationError otherwise."""
    return INBOUND.validate_json(raw)


# --- Server -> client ----------------------------------------------------------------


class ChatMessageView(_Strict):
    message_id: str
    role: MessageRole
    text: str
    status: MessageStatus
    # Tokens streamed into an assistant message so far (0 for a user message);
    # a reconnecting client appends only the `token_chunk`s after it.
    sequence: int
    run_id: str | None
    created_at: str


class SessionSnapshotData(_Strict):
    session_id: str
    agent_id: str
    user_id: str
    client_id: str | None
    status: SessionStatus
    created_at: str
    role: SubscriberRole
    messages: list[ChatMessageView]


class UserMessageEvent(_Strict):
    session_id: str
    message_id: str
    text: str


class TokenChunkData(_Strict):
    session_id: str
    message_id: str
    token: str
    sequence: int


class GenerationInterruptedData(_Strict):
    session_id: str
    message_id: str
    status: Literal["interrupted"] = "interrupted"
    # The partial text, exactly as it was streamed: kept, never overwritten.
    text: str


class GenerationCompletedData(_Strict):
    session_id: str
    message_id: str
    # The final message, as stored: the streamed answer plus any fixed texts
    # the agent puts around it (memory notices, lookup-failure notices).
    text: str
    run_id: str


class GenerationFailedData(_Strict):
    session_id: str
    message_id: str
    status: Literal["failed"] = "failed"
    # What a caller may be told: the failed step, never the exception text.
    message: str
    run_id: str | None


class ErrorData(_Strict):
    code: str
    message: str


EVENT_DATA: Final[dict[str, type[BaseModel]]] = {
    "session_snapshot": SessionSnapshotData,
    "user_message": UserMessageEvent,
    "token_chunk": TokenChunkData,
    "generation_interrupted": GenerationInterruptedData,
    "generation_completed": GenerationCompletedData,
    "generation_failed": GenerationFailedData,
    "error": ErrorData,
}


def event(name: str, data: BaseModel) -> dict[str, Any]:
    """The frame for one server event; its data must be that event's model."""
    expected = EVENT_DATA[name]
    if not isinstance(data, expected):
        raise TypeError(f"'{name}' carries {expected.__name__}, not {type(data).__name__}")
    return {"event": name, "data": data.model_dump(mode="json")}


def error_event(code: str, message: str) -> dict[str, Any]:
    return event("error", ErrorData(code=code, message=message))
