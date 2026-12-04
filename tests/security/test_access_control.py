"""Access control across the whole API (OWASP Top 10:2025 A01; audit SEC-01, SEC-02).

The policy, decided with the developer on 2026-11-30:
- a self-registered account is a customer (`user` role): it reaches its own
  account and profile, the support assistant (agent + chat) and the knowledge base;
- everything else is TrackFlow staff only (admin, manager): incidents, inventory,
  suppliers, reporting, the user list, operations metrics, RFP intake, alerts.

`POLICY` names the gate of every route. The first test compares it with the gates
the running app really has, so a new route cannot ship without a decision, and a
gate cannot be dropped without this file changing in the same diff.
"""

from uuid import uuid4

import pytest
from fastapi.routing import APIRoute, APIWebSocketRoute

from services.auth import dependencies as auth_deps
from services.main import app
from tests.auth_support import customer_headers, sign_in, staff_headers

PUBLIC = "public"  # no token at all
ACCOUNT = "account"  # any signed-in account, customers included
STAFF = "staff"  # admin/manager, enforced by the `require_staff` dependency
IN_HANDLER = "account+handler"  # token dependency; the handler narrows it further
WEBSOCKET = "websocket"  # authenticates its first frame (tests/test_agent_chat_ws.py)

POLICY: dict[tuple[str, str], str] = {
    # Sign-in, registration, password recovery, anonymous telemetry, API docs.
    ("POST", "/auth/login"): PUBLIC,
    ("POST", "/auth/token"): PUBLIC,
    ("POST", "/auth/forgot-password"): PUBLIC,
    ("POST", "/auth/reset-password"): PUBLIC,
    ("POST", "/users"): PUBLIC,
    ("POST", "/telemetry/events"): PUBLIC,
    ("GET", "/docs"): PUBLIC,
    ("GET", "/docs/oauth2-redirect"): PUBLIC,
    ("GET", "/redoc"): PUBLIC,
    ("GET", "/openapi.json"): PUBLIC,
    # Your own account and the customer-facing assistant.
    ("GET", "/auth/me"): ACCOUNT,
    ("POST", "/auth/change-password"): ACCOUNT,
    ("GET", "/profiles/me"): ACCOUNT,
    ("PUT", "/profiles/me"): ACCOUNT,
    ("GET", "/users/{user_id}"): IN_HANDLER,  # self or staff
    ("PUT", "/users/{user_id}"): IN_HANDLER,  # self or admin
    ("DELETE", "/users/{user_id}"): IN_HANDLER,  # self or admin
    ("POST", "/knowledge/query"): ACCOUNT,
    ("POST", "/agent/query"): ACCOUNT,  # customer session: own orders only
    ("POST", "/agent/chat/sessions"): ACCOUNT,
    ("POST", "/agent/chat/sessions/{session_id}/close"): IN_HANDLER,  # owner only
    ("WS", "/agent/chat/ws"): WEBSOCKET,
    ("GET", "/agent/memory"): IN_HANDLER,  # staff
    ("GET", "/agent/guardrails/summary"): IN_HANDLER,  # staff
    ("GET", "/agent/runs/{run_id}"): IN_HANDLER,  # staff, own runs
    # Internal: staff only.
    ("GET", "/users"): STAFF,
    ("POST", "/api/incidents"): STAFF,
    ("GET", "/api/incidents"): STAFF,
    ("GET", "/api/incidents/summary"): STAFF,
    ("POST", "/api/incidents/analysis"): STAFF,
    ("POST", "/api/incidents/analysis/export"): STAFF,
    ("GET", "/api/incidents/{incident_id}"): STAFF,
    ("PATCH", "/api/incidents/{incident_id}/status"): STAFF,
    ("GET", "/inventory/products"): STAFF,
    ("POST", "/inventory/products"): STAFF,
    ("GET", "/inventory/products/{id}"): STAFF,
    ("POST", "/inventory/products/inbound"): STAFF,
    ("POST", "/inventory/products/outbound"): STAFF,
    ("GET", "/inventory/orders"): STAFF,
    ("POST", "/suppliers"): STAFF,
    ("GET", "/suppliers"): STAFF,
    ("GET", "/suppliers/{supplier_id}"): STAFF,
    ("DELETE", "/suppliers/{supplier_id}"): STAFF,
    ("PATCH", "/suppliers/{supplier_id}/rate"): STAFF,
    ("PATCH", "/suppliers/{supplier_id}/status"): STAFF,
    ("GET", "/reporting/weekly-warehouse-client-performance"): STAFF,
    ("GET", "/reporting/pipeline-runs/latest"): STAFF,
    ("POST", "/reporting/pipeline-runs"): STAFF,
    ("GET", "/forecasting/sales"): STAFF,
    ("POST", "/telemetry/report"): STAFF,
    ("GET", "/tasks/{task_id}"): STAFF,
    ("POST", "/rfp/tickets"): STAFF,
    ("GET", "/rfp/tickets"): STAFF,
    ("GET", "/rfp/tickets/{ticket_id}"): STAFF,
    ("GET", "/rfp/tickets/{ticket_id}/document"): STAFF,
    ("GET", "/rfp/tickets/{ticket_id}/document.md"): STAFF,
    ("POST", "/rfp/tickets/{ticket_id}/sections/{department_id}/decision"): STAFF,
    ("GET", "/rfp/tickets/{ticket_id}/trace"): STAFF,
    ("GET", "/rfp/notifications/stream"): STAFF,
    ("GET", "/notifications/stream"): STAFF,
    ("GET", "/operations/alerts"): STAFF,
    ("POST", "/operations/alerts/{alert_id}/acknowledge"): STAFF,
}


def _gates(dependant) -> set[str]:
    found, stack = set(), [dependant]
    while stack:
        dep = stack.pop()
        if dep.call is auth_deps.require_staff:
            found.add(STAFF)
        elif dep.call is auth_deps.get_current_user:
            found.add(ACCOUNT)
        stack.extend(dep.dependencies)
    return found


def _router_gates(depends) -> set[str]:
    from fastapi.dependencies.utils import get_dependant

    found = set()
    for dep in depends or []:
        found |= _gates(get_dependant(path="", call=dep.dependency))
    return found


def actual_gates() -> dict[tuple[str, str], str]:
    """Every route of the running app and the gate its dependencies enforce."""
    result: dict[tuple[str, str], str] = {}

    def walk(routes, prefix="", inherited=frozenset()):
        for route in routes:
            if isinstance(route, APIRoute):
                gates = set(inherited) | _gates(route.dependant)
                gate = STAFF if STAFF in gates else ACCOUNT if gates else PUBLIC
                for method in (route.methods or set()) - {"HEAD", "OPTIONS"}:
                    result[(method, prefix + route.path)] = gate
            elif isinstance(route, APIWebSocketRoute):
                result[("WS", prefix + route.path)] = WEBSOCKET
            elif hasattr(route, "original_router"):
                ctx, sub = route.include_context, route.original_router
                extra = _router_gates(ctx.dependencies) | _router_gates(sub.dependencies)
                walk(sub.routes, prefix + ctx.prefix, frozenset(set(inherited) | extra))
            elif getattr(route, "path", None):  # /docs, /redoc, /openapi.json
                result[("GET", prefix + route.path)] = PUBLIC

    walk(app.routes)
    return result


def _policy_as_gates() -> dict[tuple[str, str], str]:
    # A handler-narrowed route still has the token dependency on the wire.
    return {key: ACCOUNT if gate == IN_HANDLER else gate for key, gate in POLICY.items()}


def test_every_route_has_the_gate_the_policy_names():
    actual = actual_gates()
    expected = _policy_as_gates()
    assert sorted(set(actual) - set(expected)) == [], "a route with no decision in POLICY"
    assert sorted(set(expected) - set(actual)) == [], "POLICY names a route that is gone"
    wrong = {key: (actual[key], expected[key]) for key in expected if actual[key] != expected[key]}
    assert wrong == {}, "route: (gate in the app, gate in POLICY)"


STAFF_ROUTES = sorted(key for key, gate in POLICY.items() if gate == STAFF)


def _concrete(path: str) -> str:
    """Any value for each path parameter: the gate answers before the parameter is read."""
    return "/".join(
        str(uuid4()) if part.startswith("{") and part.endswith("}") else part
        for part in path.split("/")
    )


@pytest.mark.parametrize(("method", "path"), STAFF_ROUTES, ids=[" ".join(r) for r in STAFF_ROUTES])
def test_a_staff_route_refuses_no_token_and_a_customer(client, method, path):
    url = _concrete(path)
    assert client.request(method, url).status_code == 401
    assert client.request(method, url, headers=customer_headers(client)).status_code == 403


@pytest.mark.parametrize(
    "path", ["/agent/memory", "/agent/guardrails/summary", f"/agent/runs/{uuid4()}"]
)
def test_the_agent_trace_and_memory_routes_refuse_a_customer(client, path):
    assert client.get(path, headers=customer_headers(client)).status_code == 403


def test_a_customer_reaches_their_own_account_and_nothing_of_anyone_else(client):
    headers, own_id = sign_in(client, "own@example.com")
    _, other_id = sign_in(client, "other@example.com")

    assert client.get("/auth/me", headers=headers).status_code == 200
    assert client.get("/profiles/me", headers=headers).status_code == 200
    assert client.get(f"/users/{own_id}", headers=headers).status_code == 200
    assert client.get(f"/users/{other_id}", headers=headers).status_code == 403
    assert client.get("/users", headers=headers).status_code == 403


def test_staff_pass_the_gate(client):
    """The same routes answer staff (an empty list here, not 401/403)."""
    headers = staff_headers(client)
    assert client.get("/users", headers=headers).status_code == 200
    assert client.get("/api/incidents", headers=headers).status_code == 200
    assert client.get("/suppliers", headers=headers).status_code == 200
