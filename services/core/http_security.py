"""Security headers and the refusal log, for every HTTP response of the API.

Two findings of the OWASP Top 10 audit, in one ASGI middleware (plain ASGI, so
SSE streams pass through untouched):

- SEC-09 (A02:2025 Security Misconfiguration): the API sent no security headers.
  Every response now carries `nosniff`, `DENY` framing, `no-referrer`, a
  locked-down Permissions-Policy and a deny-all Content-Security-Policy (the API
  serves JSON, never a page). The Swagger/ReDoc pages keep their CDN assets, so
  they get the headers without the CSP; in production the reverse proxy does
  not serve them at all (deploy/caddy/Caddyfile). HSTS is set by the reverse
  proxy, which terminates TLS.
- SEC-08 (A09:2025 Logging and Alerting Failures): every refusal - 401, 403,
  429 - becomes a security event with the route template (never the raw path,
  which can hold ids or tokens), the method and the client address.
"""

from typing import Final

from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from services.core import security_events

SECURITY_HEADERS: Final = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
    "Cross-Origin-Opener-Policy": "same-origin",
}
API_CSP: Final = "default-src 'none'; frame-ancestors 'none'"
DOCS_PATHS: Final = frozenset({"/docs", "/docs/oauth2-redirect", "/redoc"})
REFUSALS: Final = {401: "unauthenticated", 403: "forbidden", 429: "rate_limited_response"}


class SecurityMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                for name, value in SECURITY_HEADERS.items():
                    headers.setdefault(name, value)
                if scope["path"] not in DOCS_PATHS:
                    headers.setdefault("Content-Security-Policy", API_CSP)
                status = message["status"]
                if status in REFUSALS:
                    route = scope.get("route")
                    client = scope.get("client")
                    security_events.record(
                        REFUSALS[status],
                        status=status,
                        method=scope["method"],
                        route=getattr(route, "path", "<unmatched>"),
                        ip=client[0] if client else "unknown",
                    )
            await send(message)

        await self.app(scope, receive, send_with_headers)
