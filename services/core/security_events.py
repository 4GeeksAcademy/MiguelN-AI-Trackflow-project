"""Security events, on the `api.security` logger (OWASP Top 10:2025 A09; audit SEC-08).

Before the audit, a failed sign-in, a rejected token or a staff-only refusal left
no trace beyond the generic access line. Each is now one WARNING line:

    security_event=login_failed reason=wrong_password account=3f9c2a1b7e0d ip=203.0.113.7

Fields are a fixed vocabulary plus ids and addresses. An email address is
logged only as a short hash (`account_ref`), never in clear, and every value is
reduced to safe characters, so a crafted value cannot forge a second log line
(CWE-117).
"""

import hashlib
import logging
import re
from typing import Final

logger = logging.getLogger("api.security")

_UNSAFE: Final = re.compile(r"[^A-Za-z0-9_.:/\-{}@]")
MAX_VALUE: Final = 120


def _clean(value: object) -> str:
    text = _UNSAFE.sub("_", str(value))
    return text[:MAX_VALUE] or "-"


def account_ref(email: str) -> str:
    """A stable, non-reversible reference to an email address for the logs."""
    return hashlib.sha256(email.strip().lower().encode()).hexdigest()[:12]


def record(event: str, **fields: object) -> None:
    parts = [f"security_event={_clean(event)}"]
    parts += [f"{_clean(name)}={_clean(value)}" for name, value in fields.items()]
    logger.warning(" ".join(parts))
