"""Request rate limits (OWASP Top 10:2025 A07 and A10; audit SEC-05).

Without them, sign-in accepted unlimited password guesses, registration and
password recovery could be scripted, and every question to the assistant is a
paid model call anyone could repeat without end.

A sliding window of request times per key, in memory. A refused request is not
counted, so a client that keeps hammering is let in again as soon as its oldest
counted request leaves the window. Keys are client addresses or account ids;
an email address is only ever kept as a hash (`account_key`).

The counts live in the API process. The deployment runs one process
(deploy/systemd/trackflow-api.service); with several workers each would count on
its own, so move the store to Redis before scaling out.
"""

import hashlib
import math
import threading
import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
from typing import Final

from fastapi import HTTPException, Request, status

from services.core import security_events
from services.core.config import get_settings


@dataclass(frozen=True)
class Limit:
    scope: str
    max_requests: int
    window_seconds: float


# Sign-in: a few guesses per account and address, more per address overall
# (several people behind one office NAT). Only the address-and-account pair is
# limited per account, so nobody can lock someone else out from elsewhere.
LOGIN_PER_ACCOUNT: Final = Limit("login:account", 5, 60)
LOGIN_PER_ADDRESS: Final = Limit("login:address", 20, 60)
REGISTER_PER_ADDRESS: Final = Limit("register", 10, 60 * 60)
FORGOT_PASSWORD_PER_ADDRESS: Final = Limit("forgot-password", 5, 15 * 60)
RESET_PASSWORD_PER_ADDRESS: Final = Limit("reset-password", 10, 15 * 60)
# Each question is a model call (cost, and the gateway's capacity).
ASSISTANT_PER_ACCOUNT: Final = Limit("assistant", 30, 60)
# A daily cap on top of the per-minute one, so a script that stays just under
# 30 a minute cannot run up the model bill all day (NIST audit, SEC-30).
ASSISTANT_DAILY_PER_ACCOUNT: Final = Limit("assistant:day", 300, 24 * 60 * 60)
# An RFP upload runs intake, drafting and the approval opening: a dozen model
# calls or more. A decision asking for changes runs a revision loop.
RFP_UPLOAD_PER_ACCOUNT: Final = Limit("rfp:upload", 10, 60 * 60)
RFP_DECISION_PER_ACCOUNT: Final = Limit("rfp:decision", 30, 60 * 60)

TOO_MANY_REQUESTS: Final = "Too many requests. Please wait a moment and try again."
MAX_KEYS: Final = 10_000


class RateLimiter:
    def __init__(self, *, max_keys: int = MAX_KEYS, clock: Callable[[], float] = time.monotonic):
        self._max_keys = max_keys
        self._clock = clock
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def hit(self, limit: Limit, key: str) -> float | None:
        """Count one request. None if allowed; else the seconds until one is."""
        now = self._clock()
        slot = f"{limit.scope}|{key}"
        with self._lock:
            hits = self._hits.get(slot)
            if hits is None:
                if len(self._hits) >= self._max_keys:
                    self._forget_oldest(now, limit.window_seconds)
                hits = self._hits[slot] = deque()
            while hits and now - hits[0] >= limit.window_seconds:
                hits.popleft()
            if len(hits) >= limit.max_requests:
                return limit.window_seconds - (now - hits[0])
            hits.append(now)
            return None

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()

    def _forget_oldest(self, now: float, window: float) -> None:
        # Bounded memory under a flood of distinct keys: drop the empty or
        # expired windows, then the oldest keys (dicts keep insertion order).
        for slot in [s for s, hits in self._hits.items() if not hits or now - hits[-1] >= window]:
            del self._hits[slot]
        while len(self._hits) >= self._max_keys:
            del self._hits[next(iter(self._hits))]


_limiter = RateLimiter()


def get_limiter() -> RateLimiter:
    return _limiter


def client_address(request: Request) -> str:
    """The caller's address. Behind the reverse proxy, uvicorn (`--proxy-headers`,
    trusting 127.0.0.1 only) has already replaced it with the real client's."""
    return request.client.host if request.client else "unknown"


def account_key(email: str) -> str:
    """An email address as a limiter key, without keeping the address."""
    return hashlib.sha256(email.strip().lower().encode()).hexdigest()[:20]


def check(limit: Limit, key: str, *, address: str) -> float | None:
    """Count the request under `key`. None if allowed; else the seconds to wait
    (and a `rate_limited` security event). For callers that cannot raise a 429,
    such as a WebSocket message."""
    if not get_settings().rate_limit_enabled:
        return None
    wait = _limiter.hit(limit, key)
    if wait is not None:
        security_events.record("rate_limited", scope=limit.scope, ip=address)
    return wait


def enforce(limit: Limit, key: str, *, address: str) -> None:
    """Count the request under `key`; 429 with Retry-After when over `limit`."""
    _refuse_if_waiting(check(limit, key, address=address))


def check_assistant(user_id: str, *, address: str) -> float | None:
    """The assistant's two limits for one account: per minute, then per day."""
    wait = check(ASSISTANT_PER_ACCOUNT, user_id, address=address)
    if wait is not None:
        return wait
    return check(ASSISTANT_DAILY_PER_ACCOUNT, user_id, address=address)


def enforce_assistant(user_id: str, *, address: str) -> None:
    """`check_assistant` for an HTTP route: 429 with Retry-After when over either."""
    _refuse_if_waiting(check_assistant(user_id, address=address))


def _refuse_if_waiting(wait: float | None) -> None:
    if wait is None:
        return
    raise HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail=TOO_MANY_REQUESTS,
        headers={"Retry-After": str(max(1, math.ceil(wait)))},
    )


def per_address(limit: Limit) -> Callable[[Request], None]:
    """A route dependency that limits each client address."""

    def dependency(request: Request) -> None:
        address = client_address(request)
        enforce(limit, address, address=address)

    return dependency
