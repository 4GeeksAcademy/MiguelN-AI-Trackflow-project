"""The producer side of the chat: one hub per session runs its one generation.

Producer and consumers are decoupled (BRIEFING section 5). The WebSocket
connections are only subscribers of `chat.<session_id>`; what any of them sends
(`user_message`, `interrupt_requested`) goes to the session's hub, never to a
runner of its own. So the agent is called **once per turn**, however many
connections watch the session (the user's tabs, a supervisor), and a connection
that drops does not stop the answer: it is finished, stored, and shown to the
next connection's snapshot.

Threads. `runner.run_agent` is blocking (the graph, the model, the MCP lookups),
so it runs in the hub's thread pool. Everything the hub owns - the current
generation, its partial text, the store writes, publishing - happens on the
event loop: the worker only hands tokens back with `call_soon_threadsafe`, and
its end arrives as the future's done callback, after every token it emitted.

The delivery gate. Once a generation is interrupted it is no longer the current
one, and `_on_token` drops whatever its winding-down thread still hands back.
That is the guarantee that no `token_chunk` follows `generation_interrupted`.
The thread itself stops at its next token or step boundary
(`streaming.GenerationControl`), so the abort is real, not only hidden.
"""

import asyncio
import logging
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from functools import partial
from typing import Any, Final

from pydantic import BaseModel

from services.agent import runner
from services.agent.chat.broker import ChatBroker, Subscription, channel_name
from services.agent.chat.models import (
    AGENT_ID,
    GenerationCompletedData,
    GenerationFailedData,
    GenerationInterruptedData,
    MessageStatus,
    SessionSnapshotData,
    SessionStatus,
    SubscriberRole,
    TokenChunkData,
    UserMessageEvent,
    event,
)
from services.agent.chat.store import ChatSession, ChatStore
from services.agent.errors import AgentRunError, GenerationCancelled
from services.agent.guardrails.session import Session
from services.agent.streaming import GenerationControl

logger = logging.getLogger("api.agent.chat")

GENERIC_FAILURE: Final = (
    "The agent could not complete the request. Please try again, and contact TrackFlow "
    "Tech if it keeps happening."
)
SESSION_CLOSED: Final = "session_closed"
# How long shutdown waits for running generations to wind down.
SHUTDOWN_GRACE_SECONDS: Final = 5.0
MAX_WORKERS: Final = 16


@dataclass(eq=False)
class Generation:
    """One assistant message being generated."""

    message_id: str
    question: str
    control: GenerationControl
    # The owner's agent session (SEC-114): staff or customer, by their account's role.
    agent_session: Session
    parts: list[str] = field(default_factory=list)
    sequence: int = 0
    status: MessageStatus = "streaming"
    done: asyncio.Event = field(default_factory=asyncio.Event)

    @property
    def text(self) -> str:
        return "".join(self.parts)


class SessionHub:
    """The single producer of one chat session's events."""

    def __init__(
        self,
        session: ChatSession,
        *,
        store: ChatStore,
        broker: ChatBroker,
        executor: ThreadPoolExecutor,
        loop: asyncio.AbstractEventLoop,
        on_idle: Callable[["SessionHub"], None] | None = None,
    ) -> None:
        self.session_id = session.session_id
        self.owner_id = session.user_id
        self.channel = channel_name(session.session_id)
        self._store = store
        self._broker = broker
        self._executor = executor
        self._loop = loop
        self._on_idle = on_idle
        self._status: SessionStatus = session.status
        self._lock = asyncio.Lock()
        self.current: Generation | None = None
        # Every worker still running, the current one and any winding down.
        self._running: set[asyncio.Future[Any]] = set()
        # A new hub means no generation of this session runs in this process: a
        # message still `streaming` was left by a process that stopped.
        store.fail_orphans(self.session_id)

    @property
    def busy(self) -> bool:
        return self.current is not None or bool(self._running)

    # --- Subscribers -----------------------------------------------------------------

    def attach(self, role: SubscriberRole) -> tuple[Subscription, dict[str, Any]]:
        """Subscribe a connection and take its snapshot, in one step of the loop.

        Nothing can be published in between, so the connection gets exactly the
        events after its snapshot: no gap, no duplicate.
        """
        subscription = self._broker.subscribe(self.channel)
        return subscription, self.snapshot(role)

    def detach(self, subscription: Subscription) -> None:
        self._broker.unsubscribe(subscription)
        self._idle()

    def snapshot(self, role: SubscriberRole) -> dict[str, Any]:
        session = self._store.get_session(self.session_id)
        if session is None:  # created before the hub; never deleted
            raise LookupError(self.session_id)
        messages = []
        for message in self._store.messages(self.session_id):
            view = message.view()
            current = self.current
            if current is not None and message.message_id == current.message_id:
                # The answer being generated: what has been streamed so far.
                view = view.model_copy(update={"text": current.text, "sequence": current.sequence})
            messages.append(view)
        return event(
            "session_snapshot",
            SessionSnapshotData(
                session_id=session.session_id,
                agent_id=session.agent_id or AGENT_ID,
                user_id=session.user_id,
                client_id=session.client_id,
                status=session.status,
                created_at=session.created_at,
                role=role,
                messages=messages,
            ),
        )

    # --- Input -----------------------------------------------------------------------

    async def send(self, text: str, agent_session: Session) -> str | None:
        """A `user_message` or an `interrupt_requested`: they meet here.

        A generation still running is stopped first - a new message while the
        agent answers is an interruption - then `text`, if any, starts the next
        turn, run in `agent_session`: the owner's, staff or customer by role,
        exactly as `POST /agent/query` runs it. Returns an error code, or None.
        """
        async with self._lock:
            if self._status == "closed":
                return SESSION_CLOSED
            await self._stop_current()
            if text:
                self._start_turn(text, agent_session)
        return None

    async def close(self) -> None:
        """Close the session: stop the answer being generated, accept no new turn."""
        async with self._lock:
            await self._stop_current()
            self._set_status("closed")

    async def _stop_current(self) -> None:
        generation = self.current
        if generation is None:
            return
        if generation.control.try_cancel():
            self._interrupted(generation)
        else:
            # Past its commit point: it finishes in milliseconds and keeps its answer;
            # the new message is the next turn.
            await generation.done.wait()

    def _start_turn(self, text: str, agent_session: Session) -> None:
        user_message = self._store.add_user_message(self.session_id, text)
        self._publish(
            "user_message",
            UserMessageEvent(
                session_id=self.session_id, message_id=user_message.message_id, text=text
            ),
        )
        reply = self._store.start_assistant_message(
            self.session_id, in_reply_to=user_message.message_id
        )
        self._set_status("active")
        generation = Generation(reply.message_id, text, GenerationControl(), agent_session)
        generation.control.on_token = partial(self._token_from_worker, generation)
        self.current = generation
        future = self._loop.run_in_executor(self._executor, self._run, generation)
        self._running.add(future)
        future.add_done_callback(partial(self._finished, generation))

    # --- The worker thread ---------------------------------------------------------------

    def _run(self, generation: Generation) -> runner.AgentResult:
        # The same entry point as `POST /agent/query`, streamed. The run belongs to
        # the session's owner, whoever else is watching.
        return runner.run_agent(
            generation.question,
            user_id=self.owner_id,
            conversation_id=self.session_id,
            session=generation.agent_session,
            control=generation.control,
        )

    def _token_from_worker(self, generation: Generation, token: str) -> None:
        try:
            self._loop.call_soon_threadsafe(self._on_token, generation, token)
        except RuntimeError:  # the loop is closing: nobody is left to read it
            pass

    # --- Back on the loop ----------------------------------------------------------------

    def _on_token(self, generation: Generation, token: str) -> None:
        if self.current is not generation or generation.status != "streaming":
            return  # the delivery gate: an interrupted answer sends nothing more
        generation.sequence += 1
        generation.parts.append(token)
        self._publish(
            "token_chunk",
            TokenChunkData(
                session_id=self.session_id,
                message_id=generation.message_id,
                token=token,
                sequence=generation.sequence,
            ),
        )

    def _finished(self, generation: Generation, future: asyncio.Future[Any]) -> None:
        self._running.discard(future)
        try:
            # Read in every case, so an interrupted run's GenerationCancelled is not
            # reported by asyncio as an exception nobody retrieved.
            error: BaseException | None = (
                GenerationCancelled() if future.cancelled() else future.exception()
            )
            if generation.status != "streaming":
                return  # interrupted: the run wound down on its own, its result unseen
            if error is None:
                self._completed(generation, future.result())
            elif isinstance(error, GenerationCancelled):
                self._interrupted(generation)
            else:
                self._failed(generation, error)
        finally:
            generation.done.set()
            self._idle()

    def _completed(self, generation: Generation, result: runner.AgentResult) -> None:
        if result.outcome == "rejected" or result.answer is None:
            self._fail(
                generation,
                result.error or "The message could not be processed.",
                result.run_id,
            )
            return
        self._finish(generation, "completed", result.answer, result.run_id)
        self._publish(
            "generation_completed",
            GenerationCompletedData(
                session_id=self.session_id,
                message_id=generation.message_id,
                text=result.answer,
                run_id=result.run_id,
            ),
        )

    def _interrupted(self, generation: Generation) -> None:
        # The partial text is exactly what was streamed: kept, never overwritten.
        text = generation.text
        self._finish(generation, "interrupted", text, generation.control.run_id)
        self._set_status("interrupted")
        self._publish(
            "generation_interrupted",
            GenerationInterruptedData(
                session_id=self.session_id, message_id=generation.message_id, text=text
            ),
        )

    def _failed(self, generation: Generation, error: BaseException) -> None:
        if isinstance(error, AgentRunError):
            # The trace keeps the exception; the user gets the failed step and the run id.
            self._fail(generation, error.public_message, error.run_id)
            return
        logger.error(
            "Chat generation %s failed: %s",
            generation.message_id,
            type(error).__name__,
            exc_info=error,
        )
        self._fail(generation, GENERIC_FAILURE, generation.control.run_id)

    def _fail(self, generation: Generation, message: str, run_id: str | None) -> None:
        self._finish(generation, "failed", generation.text, run_id)
        self._publish(
            "generation_failed",
            GenerationFailedData(
                session_id=self.session_id,
                message_id=generation.message_id,
                message=message,
                run_id=run_id,
            ),
        )

    def _finish(
        self, generation: Generation, status: MessageStatus, text: str, run_id: str | None
    ) -> None:
        generation.status = status
        if self.current is generation:
            self.current = None
        self._store.finish_assistant_message(
            generation.message_id,
            status=status,
            text=text,
            sequence=generation.sequence,
            run_id=run_id,
        )

    def _set_status(self, status: SessionStatus) -> None:
        if status != self._status:
            self._store.set_status(self.session_id, status)
            self._status = status

    def _publish(self, name: str, data: BaseModel) -> None:
        self._broker.publish(self.channel, event(name, data))

    def _idle(self) -> None:
        if self._on_idle is not None and not self.busy:
            self._on_idle(self)

    async def shutdown(self) -> None:
        generation = self.current
        if generation is not None and generation.control.try_cancel():
            self._interrupted(generation)
        if self._running:
            await asyncio.wait(set(self._running), timeout=SHUTDOWN_GRACE_SECONDS)


class ChatHubs:
    """The hubs of the sessions that are connected or still generating, in one process."""

    def __init__(
        self,
        store: ChatStore,
        broker: ChatBroker | None = None,
        *,
        max_workers: int = MAX_WORKERS,
    ) -> None:
        self.store = store
        self.broker = broker or ChatBroker()
        self._executor = ThreadPoolExecutor(
            max_workers=max_workers, thread_name_prefix="agent-chat"
        )
        self._hubs: dict[str, SessionHub] = {}

    def hub(self, session: ChatSession) -> SessionHub:
        hub = self._hubs.get(session.session_id)
        if hub is None:
            hub = SessionHub(
                session,
                store=self.store,
                broker=self.broker,
                executor=self._executor,
                loop=asyncio.get_running_loop(),
                on_idle=self._release,
            )
            self._hubs[session.session_id] = hub
        return hub

    def existing(self, session_id: str) -> SessionHub | None:
        return self._hubs.get(session_id)

    def _release(self, hub: SessionHub) -> None:
        # Kept while anyone watches or a generation runs; rebuilt on the next attach.
        if (
            self._hubs.get(hub.session_id) is hub
            and not hub.busy
            and self.broker.subscriber_count(hub.channel) == 0
        ):
            del self._hubs[hub.session_id]

    async def shutdown(self) -> None:
        for hub in list(self._hubs.values()):
            await hub.shutdown()
        self._hubs.clear()
        self._executor.shutdown(wait=False, cancel_futures=True)
