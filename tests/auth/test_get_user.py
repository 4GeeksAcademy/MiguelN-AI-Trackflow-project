"""`GET /users/{user_id}`: one account, by id.

The id comes straight from the path, so it is attacker-controlled: any shape of
id must end in a clean "not found", never a crash. Since the OWASP audit
(SEC-01) a customer reads only their own account; staff read any.
"""

import pytest

from services.auth.dependencies import get_current_user
from services.users import router as users_router
from services.users import service as users_service
from services.users.models import Role
from tests.auth.conftest import refusal


@pytest.fixture
def staff(make_user):
    return make_user(email="staff@trackflow.com", role=Role.MANAGER)


def test_an_existing_id_returns_that_account_without_its_hash(make_user, staff):
    user = make_user(email="ana@trackflow.com")

    found = users_router.get_user(user.id, staff)

    assert (found.id, found.email) == (user.id, "ana@trackflow.com")
    assert "hashed_password" not in found.model_dump()


@pytest.mark.parametrize(
    "user_id",
    ["does-not-exist", "../users", "x" * 1000, "ñandú-🦙", ""],
    ids=["unknown", "path traversal", "1000 characters", "unicode", "empty"],
)
def test_an_unknown_or_oddly_shaped_id_is_not_found(user_id, make_user, staff):
    make_user()

    assert refusal(lambda: users_router.get_user(user_id, staff)).status_code == 404


def test_an_account_deleted_after_it_was_listed_is_not_found(make_user, staff):
    user = make_user()
    listed = next(u for u in users_router.list_users() if u.id == user.id)
    users_service.delete_user(user.id)

    assert refusal(lambda: users_router.get_user(listed.id, staff)).status_code == 404


def test_a_customer_reads_only_their_own_account(make_user, access_token_for):
    """OWASP audit SEC-01: the open question (TESTING.md) is settled. A customer
    (self-registered, role `user`) reading another account is refused before the
    lookup, so the answer says nothing about whether that id exists."""
    plain = get_current_user(access_token_for(make_user(email="plain@trackflow.com")))
    boss = make_user(email="boss@trackflow.com", role=Role.ADMIN)

    assert users_router.get_user(plain.id, plain).email == "plain@trackflow.com"
    assert refusal(lambda: users_router.get_user(boss.id, plain)).status_code == 403
    assert refusal(lambda: users_router.get_user("does-not-exist", plain)).status_code == 403


@pytest.mark.parametrize("role", [Role.MANAGER, Role.ADMIN])
def test_staff_read_any_account(make_user, role):
    reader = make_user(email="reader@trackflow.com", role=role)
    other = make_user(email="other@example.com")

    assert users_router.get_user(other.id, reader).email == "other@example.com"
