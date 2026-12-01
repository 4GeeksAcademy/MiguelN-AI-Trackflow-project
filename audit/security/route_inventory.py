"""Security baseline: every FastAPI route, the gate it passes, and the API's response headers.

Read-only. It uses the test suite's dummy settings and throwaway storage paths, never runs
the lifespan (no database, Qdrant, Redis or model call) and makes no network request.

    PYTHONPATH="$PWD:$PWD/packages/shared" .venv/bin/python audit/security/route_inventory.py \
        > audit/security/<before|after>/route_inventory.json

Auth column: NONE = no token; token = any signed-in account (customers included);
staff = admin/manager (`require_staff`); WS routes authenticate inside the handler.
"""

import json
import os
import sys
import tempfile
from pathlib import Path

scratch = (
    Path(sys.argv[1]) if len(sys.argv) > 1 else Path(tempfile.mkdtemp(prefix="route-inventory-"))
)
scratch.mkdir(parents=True, exist_ok=True)
env = {
    "JWT_SECRET_KEY": "baseline-only-secret-key-that-is-at-least-32-chars",
    "APP_ENV": "production",
    "DATABASE_URL": "postgresql://test:test@127.0.0.1:1/trackflow_test",
    "SUPABASE_URL": "https://baseline.supabase.co",
    "SUPABASE_SECRET_KEY": "baseline",
    "REDIS_URL": "redis://127.0.0.1:1/0",
    "RESEND_API_KEY": "",
    "DB_PATH": str(scratch / "db.json"),
    "AGENT_STORE_PATH": str(scratch / "agent_runs.sqlite"),
    "AGENT_MEMORY_PATH": str(scratch / "agent_memory.sqlite"),
    "AGENT_CHAT_PATH": str(scratch / "agent_chat.sqlite"),
    "RFP_UPLOAD_DIR": str(scratch / "rfp"),
    "OPS_MONITOR_ENABLED": "false",
    "LLM_BASE_URL": "",
    "LLM_API_KEY": "",
    "QDRANT_URL": "http://127.0.0.1:1",
}
os.environ.update(env)

from fastapi.routing import APIRoute, APIWebSocketRoute  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from services.auth import dependencies as auth_deps  # noqa: E402
from services.main import app  # noqa: E402

GATES = {
    auth_deps.get_current_user: "token",
    auth_deps.require_staff: "staff",
}


def gates_of(dependant) -> set[str]:
    found = set()
    stack = [dependant]
    while stack:
        dep = stack.pop()
        if dep.call in GATES:
            found.add(GATES[dep.call])
        stack.extend(dep.dependencies)
    return found


def gates_of_depends(depends_list) -> set[str]:
    # Router-level `dependencies=[Depends(...)]`: check the callable and its own sub-dependencies.
    from fastapi.dependencies.utils import get_dependant

    found = set()
    for dep in depends_list or []:
        call = getattr(dep, "dependency", None)
        if call in GATES:
            found.add(GATES[call])
        elif call is not None:
            found |= gates_of(get_dependant(path="", call=call))
    return found


rows = []


def walk(routes, prefix="", inherited=frozenset()):
    for route in routes:
        if isinstance(route, APIRoute):
            gates = (
                set(inherited) | gates_of(route.dependant) | gates_of_depends(route.dependencies)
            )
            auth = "staff" if "staff" in gates else ("token" if gates else "NONE")
            for method in sorted(route.methods - {"HEAD", "OPTIONS"}):
                rows.append({"method": method, "path": prefix + route.path, "auth": auth})
        elif isinstance(route, APIWebSocketRoute):
            rows.append(
                {
                    "method": "WS",
                    "path": prefix + route.path,
                    "auth": "in-handler (first frame or ?token=)",
                }
            )
        elif hasattr(route, "original_router") and hasattr(route, "include_context"):
            ctx = route.include_context
            sub = route.original_router
            extra = gates_of_depends(ctx.dependencies) | gates_of_depends(sub.dependencies)
            walk(sub.routes, prefix + ctx.prefix, frozenset(set(inherited) | extra))
        else:  # docs, openapi, redoc, mounts
            path = getattr(route, "path", type(route).__name__)
            rows.append({"method": "GET", "path": prefix + path, "auth": "NONE (framework)"})


walk(app.routes)

client = TestClient(app)  # no `with`: the lifespan (DB, Qdrant, monitors) never runs
probe = client.get("/openapi.json")
docs = client.get("/docs")
missing = client.get("/no-such-route")
evil = client.options(
    "/auth/login",
    headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"},
)
good = client.options(
    "/auth/login",
    headers={"Origin": "http://localhost:3001", "Access-Control-Request-Method": "POST"},
)
WATCH = [
    "strict-transport-security",
    "content-security-policy",
    "x-frame-options",
    "x-content-type-options",
    "referrer-policy",
    "permissions-policy",
    "server",
    "x-powered-by",
]
report = {
    "routes": rows,
    "counts": {
        "total": len(rows),
        "NONE": sum(r["auth"].startswith("NONE") for r in rows),
        "token": sum(r["auth"] == "token" for r in rows),
        "staff": sum(r["auth"] == "staff" for r in rows),
        "ws": sum(r["method"] == "WS" for r in rows),
    },
    "docs_status": docs.status_code,
    "openapi_status": probe.status_code,
    "security_headers_on_openapi": {h: probe.headers.get(h) for h in WATCH},
    "security_headers_on_404": {h: missing.headers.get(h) for h in WATCH},
    "cors_preflight_unknown_origin": {
        "status": evil.status_code,
        "acao": evil.headers.get("access-control-allow-origin"),
    },
    "cors_preflight_allowed_origin": {
        "status": good.status_code,
        "acao": good.headers.get("access-control-allow-origin"),
        "acac": good.headers.get("access-control-allow-credentials"),
    },
}
print(json.dumps(report, indent=1))
