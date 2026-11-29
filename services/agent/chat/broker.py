"""In-memory pub/sub between the agent's event producer and the WebSocket connections.

One channel per chat session, `chat.<session_id>` (BRIEFING section 5). The
producer (`hub.SessionHub`) publishes each event once; every connection
subscribed to the channel receives it in its own bounded queue, and its own
task writes the queue to its socket. A connection never calls the agent, and the
agent never knows how many connections are watching.

A slow consumer cannot hold the producer back: when its queue is full it is
dropped - its queue is emptied and replaced by a close instruction (1013), so
the client reconnects and is rehydrated from the session snapshot instead of
missing events silently.

Single process, single event loop: `publish` and `subscribe` are called on the
loop thread. A deployment with several API processes would put Redis pub/sub
behind the same three calls.
"""

import asyncio
from collections import defaultdict
from dataclasses import dataclass
from typing import Any, Final

DEFAULT_QUEUE_SIZE: Final = 1024
# WebSocket close code "Try Again Later": the client reconnects and rehydrates.
SLOW_CONSUMER_CODE: Final = 1013


def channel_name(session_id: str) -> str:
    return f"chat.{session_id}"


@dataclass(frozen=True)
class Close:
    """An instruction to the connection's writer: close the socket with this code."""

    code: int
    reason: str


class Subscription:
    """One connection's place on a channel: the events waiting for its socket."""

    def __init__(self, channel: str, maxsize: int) -> None:
        self.channel = channel
        self._queue: asyncio.Queue[dict[str, Any] | Close] = asyncio.Queue(maxsize)
        self.closed = False

    def offer(self, item: dict[str, Any] | Close) -> bool:
        """Queue an event (or a close) for this connection; False once it is dropped."""
        if self.closed:
            return False
        if isinstance(item, Close):
            self._close(item)
            return True
        try:
            self._queue.put_nowait(item)
        except asyncio.QueueFull:
            self._close(Close(SLOW_CONSUMER_CODE, "too far behind; reconnect to resume"))
            return False
        return True

    def _close(self, item: Close) -> None:
        # Whatever is still queued would be stale after a reconnect's snapshot.
        while not self._queue.empty():
            self._queue.get_nowait()
        self._queue.put_nowait(item)
        self.closed = True

    async def get(self) -> dict[str, Any] | Close:
        return await self._queue.get()


class ChatBroker:
    def __init__(self, queue_size: int = DEFAULT_QUEUE_SIZE) -> None:
        self._queue_size = queue_size
        self._channels: dict[str, list[Subscription]] = defaultdict(list)

    def subscribe(self, channel: str) -> Subscription:
        subscription = Subscription(channel, self._queue_size)
        self._channels[channel].append(subscription)
        return subscription

    def unsubscribe(self, subscription: Subscription) -> None:
        subscribers = self._channels.get(subscription.channel)
        if subscribers is None:
            return
        if subscription in subscribers:
            subscribers.remove(subscription)
        if not subscribers:
            del self._channels[subscription.channel]

    def publish(self, channel: str, event: dict[str, Any]) -> int:
        """Hand `event` to every subscriber of `channel`; returns how many took it."""
        return sum(subscription.offer(event) for subscription in self._channels.get(channel, []))

    def subscriber_count(self, channel: str) -> int:
        return len(self._channels.get(channel, []))
