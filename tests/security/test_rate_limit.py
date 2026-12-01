"""Rate limits (OWASP Top 10:2025 A07 brute force, A10 resource limits; audit SEC-05).

Before the audit, `POST /auth/login` accepted unlimited guesses, registration and
password recovery could be scripted, and every assistant question (a paid model
call) could be repeated without end. The suite runs with the limits off
(tests/conftest.py); these tests turn them on.
"""

import logging

import pytest

from data.pipelines import rag
from services.core import config, rate_limit
from services.core.rate_limit import Limit, RateLimiter
from tests.auth_support import PASSWORD, sign_in


@pytest.fixture
def limits_on(monkeypatch):
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    config.get_settings.cache_clear()
    rate_limit.get_limiter().reset()


def login(client, email, password):
    return client.post("/auth/login", json={"email": email, "password": password})


def test_password_guessing_is_stopped_after_five_attempts(client, limits_on, caplog):
    sign_in(client, "victim@example.com")
    rate_limit.get_limiter().reset()  # the sign-in above counted as one attempt

    guesses = [login(client, "victim@example.com", f"guess-{n}").status_code for n in range(5)]
    with caplog.at_level(logging.WARNING, logger="api.security"):
        blocked = login(client, "victim@example.com", PASSWORD)  # even the right one

    assert guesses == [401] * 5
    assert blocked.status_code == 429
    assert int(blocked.headers["retry-after"]) >= 1
    assert "access_token" not in blocked.text
    assert "security_event=rate_limited scope=login:account" in caplog.text


def test_the_account_limit_does_not_lock_out_other_accounts(client, limits_on):
    sign_in(client, "victim@example.com")
    sign_in(client, "colleague@example.com")
    rate_limit.get_limiter().reset()
    for n in range(5):
        login(client, "victim@example.com", f"guess-{n}")

    assert login(client, "colleague@example.com", PASSWORD).status_code == 200


def test_one_address_trying_many_accounts_is_stopped(client, limits_on):
    statuses = [login(client, f"user{n}@example.com", "guess").status_code for n in range(21)]

    assert statuses[:20] == [401] * 20
    assert statuses[20] == 429


def test_registration_is_limited_per_address(client, limits_on):
    statuses = [
        client.post(
            "/users", json={"email": f"bot{n}@example.com", "password": PASSWORD}
        ).status_code
        for n in range(11)
    ]

    assert statuses[:10] == [201] * 10
    assert statuses[10] == 429


def test_password_recovery_is_limited_per_address(client, limits_on):
    statuses = [
        client.post("/auth/forgot-password", json={"email": "x@example.com"}).status_code
        for _ in range(6)
    ]

    assert statuses == [200] * 5 + [429]


def test_assistant_questions_are_limited_per_account(client, limits_on, monkeypatch):
    monkeypatch.setattr(rag, "query", lambda question: "An answer.")
    headers, _ = sign_in(client, "curious@example.com")
    ask = {"question": "What is the returns window in Spain?"}

    statuses = [
        client.post("/knowledge/query", json=ask, headers=headers).status_code for _ in range(31)
    ]

    assert statuses[:30] == [200] * 30
    assert statuses[30] == 429


def test_without_the_setting_nothing_is_limited(client):
    """The suite's default: the limiter is off and counts nothing."""
    assert [login(client, "nobody@example.com", "x").status_code for _ in range(25)] == [401] * 25


# --- The limiter itself ---------------------------------------------------------


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def test_the_window_slides_and_refused_requests_are_not_counted():
    clock = Clock()
    limiter = RateLimiter(clock=clock)
    limit = Limit("t", 2, 60)

    assert limiter.hit(limit, "k") is None
    clock.now += 30
    assert limiter.hit(limit, "k") is None
    assert limiter.hit(limit, "k") == pytest.approx(30)  # refused: wait for the first to expire
    clock.now += 30
    assert limiter.hit(limit, "k") is None  # the first left the window; the refusal never counted
    assert limiter.hit(limit, "other") is None  # keys are independent


def test_memory_stays_bounded_under_a_flood_of_keys():
    limiter = RateLimiter(max_keys=100, clock=Clock())
    for n in range(1000):
        limiter.hit(Limit("t", 5, 60), f"address-{n}")

    assert len(limiter._hits) <= 100


def test_an_email_is_never_kept_as_a_key():
    key = rate_limit.account_key("Victim@Example.com ")

    assert "victim" not in key and "@" not in key
    assert key == rate_limit.account_key("victim@example.com")
