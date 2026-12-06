"""`/agent/chat`: the first-line CX agent over a WebSocket, token by token.

- `POST /agent/chat/sessions` opens a ChatSession for the caller. Its
  `session_id` is a new agent conversation id, so the session, its memory
  proposals and its runs' traces share one id.
- `POST /agent/chat/sessions/{session_id}/close` closes it (owner only): the
  answer being generated is stopped, and no new turn is accepted.
- `WS /agent/chat/ws?session_id=...` is the conversation itself. The socket is:
  1. bound to an existing session: no `session_id`, close 1008; unknown or
     another user's, 4404;
  2. authenticated with the **same JWT** as the API, before any chat event: in
     the URL (`?token=`), or - so the token never reaches a URL or an access
     log - in an `authenticate` first frame within 5 seconds. Failing that,
     close 4401 (4403 for a disabled account);
  3. given a `session_snapshot` first: the stored history plus the answer being
     generated so far, which is how a reconnect gets its thread back;
  4. then the session's live events, while it sends `user_message` and
     `interrupt_requested`.

  The session's owner is a participant. An admin may watch any session as an
  observer: the same events, but nothing it sends is accepted. The socket is
  closed 4401 when the token expires.

The agent's logic stays in the graph and the turn handling in the hub: this
module only does the protocol.
"""

import asyncio
import contextlib
import logging
import time
from collections.abc import Mapping
from typing import Any, Final, NoReturn

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request, WebSocket, status
from fastapi.websockets import WebSocketDisconnect
from pydantic import ValidationError

from services.agent.chat.broker import Close, Subscription
from services.agent.chat.hub import SESSION_CLOSED, ChatHubs, SessionHub
from services.agent.chat.models import (
    AuthenticateFrame,
    ChatSessionCreate,
    ChatSessionView,
    SubscriberRole,
    UserMessageFrame,
    error_event,
    parse_inbound,
)
from services.agent.chat.store import ChatSession, get_chat_store
from services.agent.guardrails.session import Session, audience_for_role
from services.agent.memory.store import get_memory_store
from services.auth.dependencies import CurrentUser, is_admin, user_from_token
from services.core import ai_switch, rate_limit
from services.core.security import decode_access_token
from services.users.models import UserInDB

logger = logging.getLogger("api.agent.chat")

router = APIRouter(prefix="/chat", tags=["agent chat"])

SESSION_NOT_FOUND: Final = "Chat session not found"
AUTH_TIMEOUT_SECONDS: Final = 5.0
# A frame is a turn of at most 1000 characters in a small envelope.
MAX_FRAME_CHARACTERS: Final = 16 * 1024

# Close codes. 1008 is the standard policy violation; the 44xx ones mirror HTTP.
CLOSE_BAD_HANDSHAKE: Final = 1008
CLOSE_UNAUTHENTICATED: Final = 4401
CLOSE_FORBIDDEN: Final = 4403
CLOSE_NOT_FOUND: Final = 4404


def chat_hubs(app: FastAPI) -> ChatHubs:
    """The application's hubs: built by the lifespan, or on first use."""
    hubs: ChatHubs | None = getattr(app.state, "chat_hubs", None)
    if hubs is None:
        hubs = ChatHubs(get_chat_store())
        app.state.chat_hubs = hubs
    return hubs


# --- REST ----------------------------------------------------------------------------


@router.post(
    "/sessions",
    response_model=ChatSessionView,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(ai_switch.require_model_calls)],
)
def create_chat_session(
    user: CurrentUser, request: Request, body: ChatSessionCreate | None = None
) -> ChatSessionView:
    rate_limit.enforce_assistant(user.id, address=rate_limit.client_address(request))
    conversation_id = get_memory_store().ensure_conversation(None, user.id)
    session = get_chat_store().create_session(
        conversation_id, user_id=user.id, client_id=None if body is None else body.client_id
    )
    return session.view()


@router.post("/sessions/{session_id}/close", response_model=ChatSessionView)
async def close_chat_session(
    session_id: str, user: CurrentUser, request: Request
) -> ChatSessionView:
    store = get_chat_store()
    session = store.get_session(session_id)
    if session is None or session.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, SESSION_NOT_FOUND)
    hub = chat_hubs(request.app).existing(session_id)
    if hub is not None:
        await hub.close()
    else:
        store.set_status(session_id, "closed")
    closed = store.get_session(session_id)
    assert closed is not None
    return closed.view()


# --- The socket ----------------------------------------------------------------------


class _Reject(Exception):
    def __init__(self, code: int, reason: str) -> None:
        super().__init__(reason)
        self.code = code
        self.reason = reason


def _reject(code: int, reason: str) -> NoReturn:
    raise _Reject(code, reason)


def _frame_text(message: Mapping[str, Any]) -> str:
    if message["type"] == "websocket.disconnect":
        raise WebSocketDisconnect(message.get("code", 1000))
    text = message.get("text")
    if text is None and message.get("bytes") is not None:
        text = message["bytes"].decode("utf-8", errors="replace")
    return text or ""


async def _authenticate(websocket: WebSocket, token: str | None) -> tuple[UserInDB, float | None]:
    """The user the socket acts as, and when their token expires. Nothing is sent before."""
    if token is None:
        try:
            message = await asyncio.wait_for(websocket.receive(), AUTH_TIMEOUT_SECONDS)
        except TimeoutError:
            _reject(CLOSE_UNAUTHENTICATED, "authenticate first")
        try:
            frame = parse_inbound(_frame_text(message))
        except ValidationError:
            _reject(CLOSE_UNAUTHENTICATED, "the first frame must be authenticate")
        if not isinstance(frame, AuthenticateFrame):
            _reject(CLOSE_UNAUTHENTICATED, "the first frame must be authenticate")
        token = frame.data.token
    claims = decode_access_token(token)
    if claims is None:
        _reject(CLOSE_UNAUTHENTICATED, "invalid or expired token")
    try:
        user = user_from_token(token)
    except HTTPException as error:
        code = (
            CLOSE_FORBIDDEN
            if error.status_code == status.HTTP_403_FORBIDDEN
            else CLOSE_UNAUTHENTICATED
        )
        _reject(code, str(error.detail))
    expires = claims.get("exp")
    return user, float(expires) if isinstance(expires, (int, float)) else None


def _agent_session(user: UserInDB) -> Session:
    """The agent session a participant's messages run in: staff for admin and manager
    accounts, customer for every other role (SEC-114). Built exactly as
    `services.agent.router.session_of` builds it for `POST /agent/query`; that module
    includes this router, so it cannot be imported here."""
    return Session(audience=audience_for_role(user.role), email=user.email)


def _authorize(session_id: str, user: UserInDB) -> tuple[ChatSession, SubscriberRole]:
    session = get_chat_store().get_session(session_id)
    if session is not None:
        if session.user_id == user.id:
            return session, "participant"
        if is_admin(user):
            return session, "observer"
    # Another user's session is reported as missing: whether it exists is not revealed.
    _reject(CLOSE_NOT_FOUND, SESSION_NOT_FOUND)


@router.websocket("/ws")
async def chat_socket(websocket: WebSocket) -> None:
    await websocket.accept()
    session_id = websocket.query_params.get("session_id")
    try:
        if not session_id:
            _reject(CLOSE_BAD_HANDSHAKE, "session_id is required")
        user, expires_at = await _authenticate(websocket, websocket.query_params.get("token"))
        session, role = _authorize(session_id, user)
    except _Reject as reject:
        await websocket.close(code=reject.code, reason=reject.reason)
        return
    except WebSocketDisconnect:
        return

    hub = chat_hubs(websocket.app).hub(session)
    subscription, snapshot = hub.attach(role)
    tasks: list[asyncio.Task[None]] = []
    try:
        await websocket.send_json(snapshot)
        writer = asyncio.create_task(_write(websocket, subscription))
        reader = asyncio.create_task(
            _read(
                websocket,
                hub,
                subscription,
                session_id,
                role,
                expires_at,
                _agent_session(user),
                user.id,
            )
        )
        tasks = [writer, reader, asyncio.create_task(_expire(subscription, expires_at))]
        # The connection ends when either side does: the client left, or the
        # writer closed the socket (slow consumer, expired token).
        await asyncio.wait([writer, reader], return_when=asyncio.FIRST_COMPLETED)
    except WebSocketDisconnect:
        pass
    finally:
        for task in tasks:
            task.cancel()
        for task in tasks:
            with contextlib.suppress(asyncio.CancelledError, WebSocketDisconnect, RuntimeError):
                await task
        hub.detach(subscription)


async def _write(websocket: WebSocket, subscription: Subscription) -> None:
    """The connection's only writer: its queued events, then a close if one is queued."""
    while True:
        item = await subscription.get()
        if isinstance(item, Close):
            await websocket.close(code=item.code, reason=item.reason)
            return
        await websocket.send_json(item)


async def _expire(subscription: Subscription, expires_at: float | None) -> None:
    if expires_at is None:
        return
    await asyncio.sleep(max(0.0, expires_at - time.time()))
    subscription.offer(Close(CLOSE_UNAUTHENTICATED, "the session token expired"))


async def _read(
    websocket: WebSocket,
    hub: SessionHub,
    subscription: Subscription,
    session_id: str,
    role: SubscriberRole,
    expires_at: float | None,
    agent_session: Session,
    user_id: str,
) -> None:
    """What the client sends. Errors go back to this connection only."""
    address = websocket.client.host if websocket.client else "unknown"
    while True:
        raw = _frame_text(await websocket.receive())
        if expires_at is not None and time.time() >= expires_at:
            subscription.offer(Close(CLOSE_UNAUTHENTICATED, "the session token expired"))
            return
        if len(raw) > MAX_FRAME_CHARACTERS:
            subscription.offer(error_event("frame_too_large", "The message is too long."))
            continue
        try:
            frame = parse_inbound(raw)
        except ValidationError:
            subscription.offer(
                error_event(
                    "invalid_event",
                    "Expected user_message {session_id, text} or interrupt_requested "
                    "{session_id, new_input}, with a text of 1 to 1000 characters.",
                )
            )
            continue
        if isinstance(frame, AuthenticateFrame):
            subscription.offer(error_event("invalid_event", "This connection is authenticated."))
            continue
        if frame.data.session_id != session_id:
            subscription.offer(
                error_event("wrong_session", "This connection belongs to another session.")
            )
            continue
        if role == "observer":
            subscription.offer(
                error_event(
                    "observer_read_only", "You are watching this session; you cannot write to it."
                )
            )
            continue
        # A new message while the agent answers interrupts it, like an explicit
        # interrupt_requested; an interrupt without new_input only stops it.
        text = frame.data.text if isinstance(frame, UserMessageFrame) else frame.data.new_input
        # Each message is a model call: the same per-account limit as
        # POST /agent/query (OWASP audit SEC-05). A bare interrupt costs nothing.
        if text and rate_limit.check_assistant(user_id, address=address):
            subscription.offer(error_event("rate_limited", rate_limit.TOO_MANY_REQUESTS))
            continue
        # The AI kill switch (NIST audit): no new answer while it is on.
        if text and not ai_switch.model_calls_enabled():
            subscription.offer(error_event("ai_paused", ai_switch.AI_PAUSED))
            continue
        if await hub.send(text, agent_session) == SESSION_CLOSED:
            subscription.offer(
                error_event(SESSION_CLOSED, "This conversation is closed. Start a new one.")
            )
