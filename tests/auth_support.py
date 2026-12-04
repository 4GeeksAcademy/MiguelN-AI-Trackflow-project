"""Signing test clients in as TrackFlow staff or as a customer.

Since the OWASP Top 10 audit (SEC-01, SEC-02), every internal route is staff-only:
`/api/incidents`, `/inventory`, `/suppliers`, `/reporting`, `/users` (list),
`/telemetry/report` and `/tasks`. Self-registration creates a customer (`user`
role), so a test that exercises those routes signs in as staff first.
"""

from fastapi.testclient import TestClient

from services.users import service as users_service
from services.users.models import Role, UserUpdate

STAFF_EMAIL = "ops-staff@trackflow.com"
CUSTOMER_EMAIL = "customer@example.com"
PASSWORD = "test-password-42"


def sign_in(
    client: TestClient, email: str, *, role: Role | str | None = None, password: str = PASSWORD
) -> tuple[dict[str, str], str]:
    """Register `email` (or reuse it), give it `role`, log in.

    Returns the bearer header and the user's id. Without `role` the account
    keeps the self-registration role, `user`: a customer.
    """
    credentials = {"email": email, "password": password}
    registered = client.post("/users", json=credentials)
    if registered.status_code == 201:
        user_id = registered.json()["id"]
    else:
        existing = users_service.get_user_by_email(email)
        assert existing is not None, registered.text
        user_id = existing.id
    if role is not None:
        users_service.update_user(user_id, UserUpdate(role=Role(role)))
    response = client.post("/auth/login", json=credentials)
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}, user_id


def staff_headers(client: TestClient, email: str = STAFF_EMAIL) -> dict[str, str]:
    """The bearer header of a TrackFlow staff account (role `manager`)."""
    headers, _ = sign_in(client, email, role=Role.MANAGER)
    return headers


def customer_headers(client: TestClient, email: str = CUSTOMER_EMAIL) -> dict[str, str]:
    """The bearer header of a self-registered customer account (role `user`)."""
    headers, _ = sign_in(client, email)
    return headers


def as_staff(client: TestClient, email: str = STAFF_EMAIL) -> TestClient:
    """Make every later request of `client` carry a staff token; returns it."""
    client.headers.update(staff_headers(client, email))
    return client
