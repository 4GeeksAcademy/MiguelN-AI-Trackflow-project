"""ChatSession and its messages: what a client is rehydrated from when it reconnects.

One SQLite file (`AGENT_CHAT_PATH`, git-ignored), apart from the run traces and
the agent's memory:

- `chat_sessions`: the BRIEFING's ChatSession (`session_id`, `agent_id`,
  `user_id`, `client_id`, `status`, `created_at`). `session_id` is the agent's
  conversation id.
- `chat_messages`: every turn in order. An assistant message is `streaming`
  while it is generated, then `completed`, `interrupted` (its partial text kept
  as it was streamed) or `failed`.

The database enforces two rules the chat depends on:
- a session has at most one `streaming` message (a partial unique index);
- a finished message is never changed or deleted (triggers): an interrupted
  answer stays as the user saw it, and the redirected reply is a new message.

Each call opens its own short connection, like the trace store.
"""

import sqlite3
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Final, cast

from services.agent.chat.models import (
    AGENT_ID,
    ChatMessageView,
    ChatSessionView,
    MessageRole,
    MessageStatus,
    SessionStatus,
)
from services.agent.config import get_agent_settings
from services.agent.tracing import utc_now

SCHEMA: Final = """
CREATE TABLE IF NOT EXISTS chat_sessions (
    session_id  TEXT PRIMARY KEY,
    agent_id    TEXT NOT NULL,
    user_id     TEXT NOT NULL,
    client_id   TEXT,
    status      TEXT NOT NULL CHECK (status IN ('active', 'interrupted', 'closed')),
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS chat_messages (
    message_id   TEXT PRIMARY KEY,
    session_id   TEXT NOT NULL REFERENCES chat_sessions (session_id),
    position     INTEGER NOT NULL,
    role         TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    text         TEXT NOT NULL,
    status       TEXT NOT NULL
                 CHECK (status IN ('streaming', 'completed', 'interrupted', 'failed')),
    sequence     INTEGER NOT NULL DEFAULT 0,
    run_id       TEXT,
    in_reply_to  TEXT,
    created_at   TEXT NOT NULL,
    finished_at  TEXT,
    UNIQUE (session_id, position)
);
CREATE UNIQUE INDEX IF NOT EXISTS chat_messages_one_streaming_idx
    ON chat_messages (session_id) WHERE status = 'streaming';
CREATE INDEX IF NOT EXISTS chat_sessions_user_idx ON chat_sessions (user_id, created_at);
CREATE TRIGGER IF NOT EXISTS chat_messages_finished_are_final
    BEFORE UPDATE ON chat_messages WHEN OLD.status != 'streaming'
BEGIN
    SELECT RAISE(ABORT, 'a finished chat message is never changed');
END;
CREATE TRIGGER IF NOT EXISTS chat_messages_are_kept
    BEFORE DELETE ON chat_messages
BEGIN
    SELECT RAISE(ABORT, 'chat messages are never deleted');
END;
"""


class ChatMessageNotStreaming(RuntimeError):
    """The message was already finished: its text and status are final."""


@dataclass(frozen=True)
class ChatSession:
    session_id: str
    agent_id: str
    user_id: str
    client_id: str | None
    status: SessionStatus
    created_at: str

    def view(self) -> ChatSessionView:
        return ChatSessionView(
            session_id=self.session_id,
            agent_id=self.agent_id,
            user_id=self.user_id,
            client_id=self.client_id,
            status=self.status,
            created_at=self.created_at,
        )


@dataclass(frozen=True)
class ChatMessage:
    message_id: str
    session_id: str
    role: MessageRole
    text: str
    status: MessageStatus
    sequence: int
    run_id: str | None
    in_reply_to: str | None
    created_at: str

    def view(self) -> ChatMessageView:
        return ChatMessageView(
            message_id=self.message_id,
            role=self.role,
            text=self.text,
            status=self.status,
            sequence=self.sequence,
            run_id=self.run_id,
            created_at=self.created_at,
        )


def new_message_id() -> str:
    return f"msg_{uuid.uuid4().hex}"


def _session(row: sqlite3.Row) -> ChatSession:
    return ChatSession(
        session_id=row["session_id"],
        agent_id=row["agent_id"],
        user_id=row["user_id"],
        client_id=row["client_id"],
        status=cast(SessionStatus, row["status"]),
        created_at=row["created_at"],
    )


def _message(row: sqlite3.Row) -> ChatMessage:
    return ChatMessage(
        message_id=row["message_id"],
        session_id=row["session_id"],
        role=cast(MessageRole, row["role"]),
        text=row["text"],
        status=cast(MessageStatus, row["status"]),
        sequence=row["sequence"],
        run_id=row["run_id"],
        in_reply_to=row["in_reply_to"],
        created_at=row["created_at"],
    )


class ChatStore:
    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        connection = sqlite3.connect(self.path, timeout=10)
        try:
            connection.execute("PRAGMA journal_mode=WAL")
            connection.executescript(SCHEMA)
        finally:
            connection.close()

    @contextmanager
    def _transaction(self) -> Iterator[sqlite3.Connection]:
        connection = sqlite3.connect(self.path, timeout=10)
        connection.row_factory = sqlite3.Row
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    # --- Sessions ------------------------------------------------------------------

    def create_session(
        self, session_id: str, *, user_id: str, client_id: str | None = None
    ) -> ChatSession:
        now = utc_now()
        with self._transaction() as connection:
            connection.execute(
                "INSERT INTO chat_sessions (session_id, agent_id, user_id, client_id, status, "
                "created_at, updated_at) VALUES (?, ?, ?, ?, 'active', ?, ?)",
                (session_id, AGENT_ID, user_id, client_id, now, now),
            )
        return ChatSession(session_id, AGENT_ID, user_id, client_id, "active", now)

    def get_session(self, session_id: str) -> ChatSession | None:
        with self._transaction() as connection:
            row = connection.execute(
                "SELECT * FROM chat_sessions WHERE session_id = ?", (session_id,)
            ).fetchone()
        return None if row is None else _session(row)

    def set_status(self, session_id: str, status: SessionStatus) -> None:
        with self._transaction() as connection:
            connection.execute(
                "UPDATE chat_sessions SET status = ?, updated_at = ? WHERE session_id = ?",
                (status, utc_now(), session_id),
            )

    # --- Messages ------------------------------------------------------------------

    def messages(self, session_id: str) -> list[ChatMessage]:
        with self._transaction() as connection:
            rows = connection.execute(
                "SELECT * FROM chat_messages WHERE session_id = ? ORDER BY position",
                (session_id,),
            ).fetchall()
        return [_message(row) for row in rows]

    def _insert(
        self,
        session_id: str,
        *,
        role: MessageRole,
        text: str,
        status: MessageStatus,
        in_reply_to: str | None = None,
    ) -> ChatMessage:
        message_id = new_message_id()
        now = utc_now()
        with self._transaction() as connection:
            position = connection.execute(
                "SELECT COALESCE(MAX(position), 0) + 1 FROM chat_messages WHERE session_id = ?",
                (session_id,),
            ).fetchone()[0]
            connection.execute(
                "INSERT INTO chat_messages (message_id, session_id, position, role, text, "
                "status, in_reply_to, created_at, finished_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    message_id,
                    session_id,
                    position,
                    role,
                    text,
                    status,
                    in_reply_to,
                    now,
                    None if status == "streaming" else now,
                ),
            )
        return ChatMessage(message_id, session_id, role, text, status, 0, None, in_reply_to, now)

    def add_user_message(self, session_id: str, text: str) -> ChatMessage:
        return self._insert(session_id, role="user", text=text, status="completed")

    def start_assistant_message(self, session_id: str, *, in_reply_to: str) -> ChatMessage:
        return self._insert(
            session_id, role="assistant", text="", status="streaming", in_reply_to=in_reply_to
        )

    def finish_assistant_message(
        self,
        message_id: str,
        *,
        status: MessageStatus,
        text: str,
        sequence: int,
        run_id: str | None,
    ) -> None:
        """Give a streaming message its final text and status, once."""
        if status == "streaming":
            raise ValueError("a message is finished as completed, interrupted or failed")
        with self._transaction() as connection:
            updated = connection.execute(
                "UPDATE chat_messages SET status = ?, text = ?, sequence = ?, run_id = ?, "
                "finished_at = ? WHERE message_id = ? AND status = 'streaming'",
                (status, text, sequence, run_id, utc_now(), message_id),
            ).rowcount
        if updated != 1:
            raise ChatMessageNotStreaming(message_id)

    def fail_orphans(self, session_id: str) -> int:
        """Mark as failed the messages left `streaming` by a process that stopped."""
        with self._transaction() as connection:
            return connection.execute(
                "UPDATE chat_messages SET status = 'failed', finished_at = ? "
                "WHERE session_id = ? AND status = 'streaming'",
                (utc_now(), session_id),
            ).rowcount


@lru_cache(maxsize=1)
def get_chat_store() -> ChatStore:
    return ChatStore(get_agent_settings().agent_chat_path)
