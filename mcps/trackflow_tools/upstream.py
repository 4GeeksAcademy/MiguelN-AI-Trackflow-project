"""HTTP clients for the services this server exposes: the Incidents Manager and the inventory.

The MCP server relies on those services; it does not replace them. Every tool
call becomes one or two requests to the service's real routes, and the
service's answer - including its refusals - is what the client gets back:

- the lifecycle rules stay in the Incidents Manager: a status change goes
  through `PATCH /api/incidents/{id}/status`, and a forbidden move comes back
  as `invalid_status_transition` with the service's own explanation;
- stock is computed by the inventory, never here.

Each request has a numeric timeout and no retries or redirects. Every failure
becomes a `ToolFailure` with a code (`errors.ErrorCode`); nothing is made up.

**The inventory client can only GET.** `ReadOnlyInventoryApi._send` refuses
any other method with `ReadOnlyViolation` before a request is built. The one
POST this module makes for the inventory is the service account's sign-in
(`POST /auth/login`), which changes no data and goes through its own client.

The MCP client's OAuth token is never forwarded to the services: the
incident routes need no credentials, and the inventory routes get the
server's own service-account token.
"""

import threading
import time
from collections.abc import Iterator, Mapping
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from typing import Any, ClassVar, Final
from urllib.parse import quote

import httpx
from jose import JWTError, jwt

from mcps.trackflow_tools.config import McpServerSettings
from mcps.trackflow_tools.errors import ErrorCode, ToolFailure

INCIDENTS_PATH: Final = "/api/incidents"
PRODUCTS_PATH: Final = "/inventory/products"
ORDERS_PATH: Final = "/inventory/orders"
LOGIN_PATH: Final = "/auth/login"

# Sign in again this long before the service account token's `exp`.
EXPIRY_MARGIN_SECONDS: Final = 60
FALLBACK_LIFETIME_SECONDS: Final = 300

# The requests made for the tool call in progress, for the audit log.
_upstream_calls: ContextVar[list[dict[str, Any]] | None] = ContextVar(
    "mcp_upstream_calls", default=None
)


@contextmanager
def recording_upstream_calls() -> Iterator[list[dict[str, Any]]]:
    """Collect the upstream requests made inside the block (method, path, status)."""
    calls: list[dict[str, Any]] = []
    token = _upstream_calls.set(calls)
    try:
        yield calls
    finally:
        _upstream_calls.reset(token)


def _record(method: str, path: str, status: int | None, failure: str | None = None) -> None:
    calls = _upstream_calls.get()
    if calls is not None:
        entry: dict[str, Any] = {"method": method, "path": path, "status": status}
        if failure is not None:
            entry["failure"] = failure
        calls.append(entry)


class ReadOnlyViolation(RuntimeError):
    """A non-GET request was about to be sent to the inventory."""


def _problem(response: httpx.Response) -> tuple[str | None, str]:
    """The service's `{detail: {field, message}}`, or a plain fallback."""
    try:
        detail = response.json().get("detail")
    except (ValueError, AttributeError):
        detail = None
    if isinstance(detail, dict) and isinstance(detail.get("message"), str):
        field = detail.get("field")
        return (field if isinstance(field, str) else None), detail["message"]
    if isinstance(detail, str):
        return None, detail
    return None, f"The service answered HTTP {response.status_code}."


class _Service:
    """One service reached over HTTP with a numeric timeout."""

    label: ClassVar[str] = "service"

    def __init__(
        self, base_url: str, *, timeout: float, client: httpx.Client | None = None
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._timeout = timeout
        # An injected client (tests) is reused and never closed here.
        self._client = client

    def _new_client(self) -> httpx.Client:
        return httpx.Client(timeout=httpx.Timeout(self._timeout), follow_redirects=False)

    def _send(
        self,
        method: str,
        path: str,
        *,
        params: Mapping[str, str] | None = None,
        json: Any = None,
        headers: Mapping[str, str] | None = None,
    ) -> httpx.Response:
        http = self._client or self._new_client()
        try:
            response = http.request(
                method, f"{self._base_url}{path}", params=params, json=json, headers=headers
            )
        except httpx.TimeoutException as error:
            _record(method, path, None, "timeout")
            raise ToolFailure(
                ErrorCode.UPSTREAM_UNAVAILABLE,
                f"The {self.label} did not answer within {self._timeout:g} s.",
                service=self.label,
                failure="timeout",
            ) from error
        except httpx.TransportError as error:
            _record(method, path, None, "unreachable")
            raise ToolFailure(
                ErrorCode.UPSTREAM_UNAVAILABLE,
                f"The {self.label} could not be reached.",
                service=self.label,
                failure="unreachable",
            ) from error
        finally:
            if self._client is None:
                http.close()
        _record(method, path, response.status_code)
        return response

    def _body(self, response: httpx.Response) -> Any:
        try:
            return response.json()
        except ValueError as error:
            raise ToolFailure(
                ErrorCode.UPSTREAM_UNAVAILABLE,
                f"The {self.label} sent an unreadable answer.",
                service=self.label,
                failure="invalid_response",
            ) from error

    def _expect(
        self,
        response: httpx.Response,
        expected: int,
        *,
        not_found: ErrorCode | None = None,
        transition_field: str | None = None,
    ) -> Any:
        """The JSON body of an `expected` answer; any other status becomes its error code."""
        status = response.status_code
        if status == expected:
            return self._body(response)
        field, message = _problem(response)
        if status == 404 and not_found is not None:
            raise ToolFailure(not_found, message, http_status=404)
        if status == 400 and transition_field is not None and field == transition_field:
            raise ToolFailure(
                ErrorCode.INVALID_STATUS_TRANSITION, message, field=field, http_status=400
            )
        if status in {400, 404, 409, 422}:
            raise ToolFailure(ErrorCode.UPSTREAM_REJECTED, message, field=field, http_status=status)
        if status in {401, 403}:
            raise ToolFailure(
                ErrorCode.UPSTREAM_AUTH_FAILED,
                f"The {self.label} refused this server's credentials.",
                http_status=status,
            )
        raise ToolFailure(
            ErrorCode.UPSTREAM_UNAVAILABLE,
            f"The {self.label} failed (HTTP {status}).",
            service=self.label,
            failure=f"http_{status}",
            http_status=status,
        )


class _SignedInService(_Service):
    """A service whose routes need a TrackFlow staff login: the service account's token.

    The MCP client's own OAuth token is never forwarded. A refused token (401:
    expired, or the API's secret changed) is dropped and the call made once more
    with a fresh sign-in, then the refusal is reported.
    """

    def __init__(
        self,
        base_url: str,
        *,
        timeout: float,
        account: "ServiceAccount | None" = None,
        client: httpx.Client | None = None,
    ) -> None:
        super().__init__(base_url, timeout=timeout, client=client)
        self._account = account

    def _authorized(
        self,
        method: str,
        path: str,
        *,
        params: Mapping[str, str] | None = None,
        json: Any = None,
    ) -> httpx.Response:
        if self._account is None:
            raise ToolFailure(
                ErrorCode.UPSTREAM_AUTH_FAILED,
                f"This server has no service account configured for the {self.label} "
                "(MCP_INVENTORY_EMAIL / MCP_INVENTORY_PASSWORD).",
                failure="not_configured",
            )
        response = self._send(method, path, params=params, json=json, headers=self._bearer())
        if response.status_code == 401:
            self._account.invalidate()
            response = self._send(method, path, params=params, json=json, headers=self._bearer())
        return response

    def _bearer(self) -> dict[str, str]:
        assert self._account is not None
        return {"Authorization": f"Bearer {self._account.token()}"}


class IncidentsApi(_SignedInService):
    """The Incidents Manager (`/api/incidents`). Its routes need a staff login
    (OWASP audit SEC-02), so this server signs in with its service account; the
    tool scopes (`permissions.py`) still decide what each MCP client may call."""

    label = "Incidents Manager"

    def get(self, incident_id: str) -> dict[str, Any]:
        response = self._authorized("GET", f"{INCIDENTS_PATH}/{quote(incident_id, safe='')}")
        body: dict[str, Any] = self._expect(response, 200, not_found=ErrorCode.INCIDENT_NOT_FOUND)
        return body

    def find_by_reference(self, reference: str) -> dict[str, Any]:
        """The incident with this canonical helpdesk reference ('TRF-000482')."""
        response = self._authorized("GET", INCIDENTS_PATH, params={"reference": reference})
        rows = self._expect(response, 200)
        if not rows:
            raise ToolFailure(
                ErrorCode.INCIDENT_NOT_FOUND,
                f"No incident has the helpdesk reference '{reference}'.",
                reference=reference,
            )
        first: dict[str, Any] = rows[0]
        return first

    def search(self, filters: Mapping[str, str]) -> list[dict[str, Any]]:
        response = self._authorized("GET", INCIDENTS_PATH, params=dict(filters) or None)
        rows: list[dict[str, Any]] = self._expect(response, 200)
        return rows

    def create(self, payload: Mapping[str, Any]) -> dict[str, Any]:
        response = self._authorized("POST", INCIDENTS_PATH, json=dict(payload))
        body: dict[str, Any] = self._expect(response, 201)
        return body

    def update_status(self, incident_id: str, status: str) -> dict[str, Any]:
        """The lifecycle endpoint; the Incidents Manager decides whether the move is allowed."""
        response = self._authorized(
            "PATCH",
            f"{INCIDENTS_PATH}/{quote(incident_id, safe='')}/status",
            json={"status": status},
        )
        body: dict[str, Any] = self._expect(
            response, 200, not_found=ErrorCode.INCIDENT_NOT_FOUND, transition_field="status"
        )
        return body


class ServiceAccount:
    """The server's TrackFlow service account (a staff login, `manager` is enough):
    its token, cached until shortly before it expires. One account signs in for
    the Incidents Manager and the inventory (both staff-only)."""

    def __init__(
        self,
        base_url: str,
        email: str,
        password: str,
        *,
        timeout: float,
        client: httpx.Client | None = None,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._email = email
        self._password = password
        self._timeout = timeout
        self._client = client
        self._token: str | None = None
        self._expires_at = 0.0
        self._lock = threading.Lock()

    def token(self) -> str:
        with self._lock:
            if self._token is None or time.time() >= self._expires_at:
                self._token, self._expires_at = self._sign_in()
            return self._token

    def invalidate(self) -> None:
        with self._lock:
            self._token = None
            self._expires_at = 0.0

    def _sign_in(self) -> tuple[str, float]:
        http = self._client or httpx.Client(
            timeout=httpx.Timeout(self._timeout), follow_redirects=False
        )
        try:
            response = http.post(
                f"{self._base_url}{LOGIN_PATH}",
                json={"email": self._email, "password": self._password},
            )
        except httpx.HTTPError as error:
            _record("POST", LOGIN_PATH, None, "unreachable")
            raise ToolFailure(
                ErrorCode.UPSTREAM_UNAVAILABLE,
                "The TrackFlow API's sign-in did not answer.",
                service="sign-in",
                failure="unreachable",
            ) from error
        finally:
            if self._client is None:
                http.close()
        _record("POST", LOGIN_PATH, response.status_code)
        if response.status_code != 200:
            raise ToolFailure(
                ErrorCode.UPSTREAM_AUTH_FAILED,
                "The TrackFlow API refused this server's service account.",
                http_status=response.status_code,
            )
        try:
            token = response.json()["access_token"]
        except (ValueError, KeyError, TypeError) as error:
            raise ToolFailure(
                ErrorCode.UPSTREAM_AUTH_FAILED, "The TrackFlow API's sign-in answer was unreadable."
            ) from error
        return token, _expiry(token) - EXPIRY_MARGIN_SECONDS


def _expiry(token: str) -> float:
    try:
        expires = jwt.get_unverified_claims(token).get("exp")
    except JWTError:
        expires = None
    if isinstance(expires, int | float):
        return float(expires)
    return time.time() + FALLBACK_LIFETIME_SECONDS


class ReadOnlyInventoryApi(_SignedInService):
    """The inventory (`/inventory/...`), for reading only."""

    label = "inventory"
    ALLOWED_METHOD: ClassVar[str] = "GET"

    def _send(
        self,
        method: str,
        path: str,
        *,
        params: Mapping[str, str] | None = None,
        json: Any = None,
        headers: Mapping[str, str] | None = None,
    ) -> httpx.Response:
        if method.upper() != self.ALLOWED_METHOD or json is not None:
            raise ReadOnlyViolation(
                f"refused {method.upper()} {path}: the inventory client is read-only"
            )
        return super()._send(method, path, params=params, headers=headers)

    def _get(self, path: str, params: Mapping[str, str] | None = None) -> httpx.Response:
        return self._authorized("GET", path, params=params)

    def list_products(
        self, *, warehouse: str | None = None, sku: str | None = None
    ) -> list[dict[str, Any]]:
        params = {name: value for name, value in (("warehouse", warehouse), ("sku", sku)) if value}
        rows: list[dict[str, Any]] = self._expect(self._get(PRODUCTS_PATH, params or None), 200)
        return rows

    def get_product(self, product_id: str) -> dict[str, Any]:
        response = self._get(f"{PRODUCTS_PATH}/{quote(product_id, safe='')}")
        body: dict[str, Any] = self._expect(response, 200, not_found=ErrorCode.PRODUCT_NOT_FOUND)
        return body

    def list_orders(
        self, *, warehouse: str | None = None, product_id: str | None = None
    ) -> list[dict[str, Any]]:
        params = {
            name: value
            for name, value in (("warehouse", warehouse), ("product_id", product_id))
            if value
        }
        rows: list[dict[str, Any]] = self._expect(self._get(ORDERS_PATH, params or None), 200)
        return rows


@dataclass(frozen=True)
class Upstream:
    incidents: IncidentsApi
    inventory: ReadOnlyInventoryApi

    @classmethod
    def from_settings(cls, settings: McpServerSettings) -> "Upstream":
        timeout = settings.upstream_timeout_seconds
        credentials = settings.inventory_credentials()
        accounts: dict[str, ServiceAccount] = {}

        def account_for(base_url: str) -> ServiceAccount | None:
            # One sign-in (and one cached token) per API, shared when both
            # services are the same API, as in docker-compose.yml.
            if credentials is None:
                return None
            if base_url not in accounts:
                accounts[base_url] = ServiceAccount(base_url, *credentials, timeout=timeout)
            return accounts[base_url]

        return cls(
            incidents=IncidentsApi(
                settings.incidents_api_url,
                timeout=timeout,
                account=account_for(settings.incidents_api_url),
            ),
            inventory=ReadOnlyInventoryApi(
                settings.inventory_api_url,
                timeout=timeout,
                account=account_for(settings.inventory_api_url),
            ),
        )
