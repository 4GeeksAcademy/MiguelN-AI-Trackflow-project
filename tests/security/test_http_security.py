"""Security headers and security events (OWASP Top 10:2025 A02 and A09; audit SEC-08, SEC-09)."""

import logging

from services.core import security_events
from tests.auth_support import customer_headers, sign_in

EXPECTED_HEADERS = {
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
}


def test_api_responses_carry_the_security_headers(client):
    for response in (
        client.get("/openapi.json"),
        client.get("/no-such-route"),
        client.post("/auth/login", json={"email": "x@example.com", "password": "wrong-one"}),
    ):
        for name, value in EXPECTED_HEADERS.items():
            assert response.headers.get(name) == value, (response.request.url, name)
        assert "permissions-policy" in response.headers


def test_the_swagger_page_keeps_its_assets(client):
    """/docs loads Swagger UI from a CDN: the headers, but not the deny-all CSP."""
    response = client.get("/docs")

    assert response.status_code == 200
    assert response.headers["x-frame-options"] == "DENY"
    assert "content-security-policy" not in response.headers


def test_a_failed_sign_in_is_a_security_event_without_the_email(client, caplog):
    sign_in(client, "ana@example.com")
    with caplog.at_level(logging.WARNING, logger="api.security"):
        client.post("/auth/login", json={"email": "ana@example.com", "password": "wrong-pass"})
        client.post("/auth/login", json={"email": "ghost@example.com", "password": "whatever"})

    lines = [r.getMessage() for r in caplog.records if r.name == "api.security"]
    assert any("security_event=login_failed reason=wrong_password" in line for line in lines)
    assert any("security_event=login_failed reason=unknown_account" in line for line in lines)
    assert security_events.account_ref("ana@example.com") in caplog.text
    assert "ana@example.com" not in caplog.text and "ghost@" not in caplog.text
    assert "wrong-pass" not in caplog.text


def test_a_refusal_is_logged_with_the_route_template_not_the_raw_path(client, caplog):
    headers = customer_headers(client)
    with caplog.at_level(logging.WARNING, logger="api.security"):
        client.get("/api/incidents/secret-id-123", headers=headers)
        client.get("/suppliers")

    text = caplog.text
    assert (
        "security_event=forbidden status=403 method=GET route=/api/incidents/{incident_id}" in text
    )
    assert "security_event=unauthenticated status=401 method=GET route=/suppliers" in text
    assert "secret-id-123" not in text
    assert "Bearer" not in text


def test_a_crafted_value_cannot_forge_a_second_log_line(caplog):
    with caplog.at_level(logging.WARNING, logger="api.security"):
        security_events.record("test", note="ok\nsecurity_event=login_succeeded user=admin")

    [record] = [r for r in caplog.records if r.name == "api.security"]
    assert "\n" not in record.getMessage()
    assert record.getMessage().count("security_event=") == 1
