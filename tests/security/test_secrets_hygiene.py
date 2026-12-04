"""Credentials live only in the environment, and never show up in code, logs or errors.

NIST audit, stages-todo "no API key or secret hardcoded; everything from
environment variables or a vault". Four checks:
1. no tracked file holds a credential (only documented local-development
   placeholders are allowed);
2. no real env file is tracked, and the committed examples carry no values for secrets;
3. every secret setting, in every settings class, is a `SecretStr`, so a repr
   or a log line prints `**********`;
4. a configuration error names the setting, never its value.
"""

import importlib
import re
import subprocess
import typing
from pathlib import Path

import pytest
from pydantic import SecretStr
from pydantic_settings import BaseSettings

from data.process import knowledge_base

ROOT = Path(__file__).resolve().parents[2]

CREDENTIAL = re.compile(
    r"sk-[A-Za-z0-9_-]{20,}"  # OpenAI-style / LiteLLM keys
    r"|AKIA[0-9A-Z]{16}"  # AWS access keys
    r"|\bre_[A-Za-z0-9]{16,}"  # Resend
    r"|sb_secret_[A-Za-z0-9_-]{8,}"  # Supabase secret keys
    r"|gh[pousr]_[A-Za-z0-9]{20,}"  # GitHub tokens
    r"|xox[baprs]-[A-Za-z0-9-]{10,}"  # Slack tokens
    r"|-----BEGIN [A-Z ]*PRIVATE KEY-----"
    r"|postgres(?:ql)?(?:\+\w+)?://[^:@/\s]+:[^@\s<>{}$]{6,}@[^/\s:'\"]+"  # URL with a password
)
# What a placeholder looks like: the examples, docs and test fixtures use these,
# and none of them works anywhere. A credential-shaped string matching this, or a
# database URL pointing at a local or placeholder host, is not a credential.
PLACEHOLDER = re.compile(
    r"your[-_]|change[-_]?me|example|placeholder|dummy|fake|test|project_ref|pooler_host|encoded",
    re.IGNORECASE,
)
LOCAL_HOSTS = {"localhost", "127.0.0.1", "db", "host", "postgres"}
SKIPPED_SUFFIXES = {".png", ".jpg", ".jpeg", ".gif", ".ico", ".pdf", ".woff", ".woff2", ".lock"}
SKIPPED_NAMES = {"package-lock.json", "uv.lock"}

# Module paths whose import registers every settings class in the codebase.
SETTINGS_MODULES = (
    "services.core.config",
    "services.agent.config",
    "data.process.knowledge_base",
    "data.pipelines.rfp_intake.config",
    "services.operations.config",
    "services.notifications.config",
    "mcps.trackflow_tools.config",
    "mcps.trackflow_tools.__main__",
)
SECRET_NAME = re.compile(r"secret|password|api_key$|(?:database|redis)_url$")
NOT_SECRETS = ("_minutes", "_seconds", "_hours", "_days", "_path")


def is_secret_name(name: str) -> bool:
    return bool(SECRET_NAME.search(name)) and not name.endswith(NOT_SECRETS)


def tracked_files() -> list[str]:
    listed = subprocess.run(
        ["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True
    ).stdout
    return [name for name in listed.decode().split("\0") if name]


def test_no_tracked_file_holds_a_credential() -> None:
    found: list[str] = []
    for name in tracked_files():
        path = ROOT / name
        if path.suffix in SKIPPED_SUFFIXES or path.name in SKIPPED_NAMES or not path.is_file():
            continue
        text = path.read_text(encoding="utf-8", errors="ignore")
        for match in CREDENTIAL.finditer(text):
            value = match.group(0)
            host = value.rsplit("@", 1)[-1] if "://" in value else ""
            if PLACEHOLDER.search(value) or host.lower() in LOCAL_HOSTS:
                continue
            # Only the first characters, so the report itself leaks nothing.
            found.append(f"{name}: {value[:6]}…")
    assert not found, f"credential-shaped strings in tracked files: {found}"


def test_only_env_examples_are_tracked_and_they_hold_no_secret_values() -> None:
    env_files = [n for n in tracked_files() if re.search(r"(^|/)\.env($|\.)", n)]
    assert env_files, "the .env.example files should be tracked"
    assert all(n.endswith(".env.example") for n in env_files), env_files
    for name in env_files:
        for line in (ROOT / name).read_text(encoding="utf-8").splitlines():
            key, sep, value = line.partition("=")
            if line.startswith("#") or not sep:
                continue
            secret = value.strip()
            if is_secret_name(key.strip().lower()) and secret and not PLACEHOLDER.search(secret):
                host = secret.rsplit("@", 1)[-1].split("/")[0].split(":")[0]
                assert host.lower() in LOCAL_HOSTS, (
                    f"{name}: {key.strip()} holds a real-looking value"
                )


def settings_classes() -> list[type[BaseSettings]]:
    for module in SETTINGS_MODULES:
        importlib.import_module(module)
    found: list[type[BaseSettings]] = []
    pending = list(BaseSettings.__subclasses__())
    while pending:
        cls = pending.pop()
        found.append(cls)
        pending.extend(cls.__subclasses__())
    return [cls for cls in found if cls.__module__.split(".")[0] in {"services", "data", "mcps"}]


def is_secret_type(annotation: object) -> bool:
    if annotation is SecretStr:
        return True
    return SecretStr in typing.get_args(annotation)


def test_every_secret_setting_is_a_secret_str() -> None:
    classes = settings_classes()
    assert len(classes) >= 6, [cls.__name__ for cls in classes]
    plain = [
        f"{cls.__module__}.{cls.__name__}.{name}"
        for cls in classes
        for name, info in cls.model_fields.items()
        if is_secret_name(name) and not is_secret_type(info.annotation)
    ]
    assert not plain, f"secrets typed as plain strings (they print in reprs and logs): {plain}"


def test_the_signing_key_never_prints() -> None:
    from services.core.config import get_settings

    settings = get_settings()
    secret = settings.jwt_secret_key.get_secret_value()
    assert secret not in repr(settings) and secret not in str(settings.model_dump())


@pytest.mark.parametrize(
    "broken",
    [
        {"EMBEDDING_MODEL": "same-model", "GENERATION_MODEL": "same-model"},  # whole-model check
        {"LLM_TIMEOUT_SECONDS": "not-a-number"},  # field check
    ],
)
def test_a_rag_configuration_error_names_settings_never_values(monkeypatch, broken) -> None:
    key = "fake-llm-key-that-must-never-print-0123456789"
    monkeypatch.setenv("LLM_API_KEY", key)
    for name, value in broken.items():
        monkeypatch.setenv(name, value)
    knowledge_base.get_rag_settings.cache_clear()

    with pytest.raises(knowledge_base.RagConfigurationError) as raised:
        knowledge_base.get_rag_settings()

    error = raised.value
    assert key not in str(error)
    assert "input_value" not in str(error)
    assert error.__cause__ is None and error.__suppress_context__
    knowledge_base.get_rag_settings.cache_clear()
