"""Test fixtures shared by every suite.

Every test runs against its own TinyDB file in a temporary directory. The
handle is cached with `lru_cache`, so redirecting `DB_PATH` is not enough on its
own - the cache has to be cleared as well, before and after, or one test's
incidents leak into the next and into `data/suppliers.json`.
"""

import json

import pytest
from fastapi.testclient import TestClient

from data.pipelines.rfp_intake import config as rfp_config
from data.pipelines.rfp_intake import llm as rfp_llm
from data.pipelines.rfp_intake.approval import checkpoint as rfp_checkpoint
from data.pipelines.rfp_intake.approval import graph as rfp_approval_graph
from data.pipelines.rfp_intake.proposal import knowledge as rfp_knowledge
from data.process.knowledge_base import KnowledgeBaseError
from services.agent import config as agent_config
from services.agent import graph as agent_graph
from services.agent import planner as agent_planner
from services.agent import tracing as agent_tracing
from services.agent.chat import store as agent_chat_store
from services.agent.guardrails import orders as agent_orders
from services.agent.memory import classifier as agent_memory_classifier
from services.agent.memory import store as agent_memory_store
from services.agent.tools import mcp_client as agent_mcp_client
from services.agent.tools import oauth as agent_oauth
from services.core import config, rate_limit, supabase_client
from services.core import db as core_db
from services.incidents.read_cache import clear_read_cache
from services.inventory import database as inventory_database
from services.main import app
from services.notifications import config as live_stream_config
from services.notifications import stream as live_stream
from services.operations import config as operations_config
from services.operations import lifecycle as operations_lifecycle
from services.operations import rules as operations_rules
from services.rfp import lifecycle as rfp_lifecycle
from services.tasks.celery_app import celery_app
from services.telemetry import database as telemetry_database

# Settings every test reads, whatever the developer's `.env` holds. Environment
# variables outrank `.env` in pydantic-settings, so these win.
TEST_SETTINGS = {
    "JWT_SECRET_KEY": "test-only-secret-key-that-is-at-least-32-chars",
    "APP_ENV": "production",
    "DATABASE_URL": "postgresql://test:test@127.0.0.1:1/trackflow_test",
    "JWT_ALGORITHM": "HS256",
    "ACCESS_TOKEN_EXPIRE_MINUTES": "60",
    "PASSWORD_RESET_TOKEN_EXPIRE_MINUTES": "30",
    # Empty selects the console backend: no test can send a real email, even on
    # a machine whose `.env` carries a live Resend key.
    "RESEND_API_KEY": "",
    "EMAIL_FROM": "TrackFlow <onboarding@resend.dev>",
    "FRONTEND_BASE_URL": "http://localhost:3000",
    "SUPABASE_URL": "https://test-project.supabase.co",
    "SUPABASE_SECRET_KEY": "sb_secret_test_only",
    # A closed port, like DATABASE_URL: the tests use Celery's memory transport.
    "REDIS_URL": "redis://127.0.0.1:1/0",
    # Off for the suite, which signs in many accounts from one test client;
    # tests/security/test_rate_limit.py turns it on and tests it (SEC-05).
    "RATE_LIMIT_ENABLED": "false",
}


def _configure_celery_for_tests() -> None:
    """Celery's in-memory transport and result store instead of Redis, for every test.

    Set before the app's configuration is first read, these win over the
    lazily read REDIS_URL, and nothing connects anywhere. The app is then
    finalized here, under the test settings: left to happen on first use, it
    could happen during collection - pytest inspects a test module's imported
    task proxies - before `pinned_settings` runs, and a failure to read
    settings there would leave the tasks half bound.
    """
    celery_app.conf.update(broker_url="memory://", result_backend="cache+memory://")
    with pytest.MonkeyPatch.context() as patch:
        for name, value in TEST_SETTINGS.items():
            patch.setenv(name, value)
        patch.delenv("CELERY_BROKER_URL", raising=False)
        patch.delenv("CELERY_RESULT_BACKEND", raising=False)
        config.get_settings.cache_clear()
        celery_app.finalize(auto=True)
    config.get_settings.cache_clear()


_configure_celery_for_tests()


@pytest.fixture(autouse=True)
def pinned_settings(monkeypatch):
    """Pin the settings, so the suite needs no `.env` and runs the same everywhere.

    `get_settings` is cached, so the cache is cleared on the way in and out;
    a test that overrides one variable clears it again itself.
    """
    for name, value in TEST_SETTINGS.items():
        monkeypatch.setenv(name, value)
    config.get_settings.cache_clear()
    rate_limit.get_limiter().reset()
    yield
    config.get_settings.cache_clear()
    rate_limit.get_limiter().reset()


@pytest.fixture(autouse=True)
def isolated_task_queue(monkeypatch):
    """Celery reads these two variables ahead of its configuration: a shell that
    exports them must not send a test's tasks to a real Redis."""
    monkeypatch.delenv("CELERY_BROKER_URL", raising=False)
    monkeypatch.delenv("CELERY_RESULT_BACKEND", raising=False)


@pytest.fixture(autouse=True)
def isolated_postgres(monkeypatch):
    import psycopg2

    engine_factory = inventory_database.get_engine
    dispose = inventory_database.dispose_engine

    def forbid_connection(*args, **kwargs):
        raise AssertionError("Unit tests must not connect to PostgreSQL")

    dispose()
    monkeypatch.setattr(psycopg2, "connect", forbid_connection)
    monkeypatch.setattr(inventory_database, "check_connection", lambda: None)
    monkeypatch.setattr(inventory_database, "initialize_schema", lambda: None)
    monkeypatch.setattr(telemetry_database, "initialize_schema", lambda: None)
    monkeypatch.setattr(rfp_lifecycle, "initialize", lambda: None)
    monkeypatch.setattr(operations_lifecycle, "initialize", lambda: None)
    yield
    monkeypatch.setattr(inventory_database, "get_engine", engine_factory)
    dispose()


@pytest.fixture(autouse=True)
def isolated_supabase(monkeypatch):
    """Telemetry rows are append-only, so a test that reached Supabase would leave them forever."""

    def forbid_supabase():
        raise AssertionError("Unit tests must not call Supabase")

    monkeypatch.setattr(supabase_client, "get_supabase", forbid_supabase)


# Held here because `isolated_agent_tools` replaces the module attributes.
_PLANNER_CLIENT_CACHE = agent_planner._planner_client
_CLASSIFIER_CLIENT_CACHE = agent_memory_classifier._classifier_client


def _reset_agent_store() -> None:
    agent_graph.close_agent_graph()
    agent_config.get_agent_settings.cache_clear()
    agent_orders.get_order_directory.cache_clear()
    agent_tracing.get_trace_store.cache_clear()
    agent_memory_store.get_memory_store.cache_clear()
    agent_chat_store.get_chat_store.cache_clear()
    _PLANNER_CLIENT_CACHE.cache_clear()
    _CLASSIFIER_CLIENT_CACHE.cache_clear()
    agent_oauth.reset_credentials()


# The agent's MCP settings, whatever the developer's `.env` holds: an
# unreachable MCP server, the default timeout, and no OAuth client.
AGENT_TOOL_SETTINGS = {
    "AGENT_MCP_URL": "http://mcp.invalid/mcp",
    "AGENT_TOOL_TIMEOUT_SECONDS": "5",
    "AGENT_OAUTH_TOKEN_URL": "",
    "AGENT_OAUTH_CLIENT_ID": "",
    "AGENT_OAUTH_CLIENT_SECRET": "",
    "AGENT_OAUTH_AUDIENCE": "",
    "AGENT_OAUTH_SCOPES": "incidents:read inventory:read",
}


@pytest.fixture(autouse=True)
def isolated_agent_store(tmp_path, monkeypatch):
    """The agent's checkpoints, traces and memory go to per-test files, never to `data/agent/`.

    The compiled graph, its SQLite checkpointer, the trace store and the memory
    store are cached, so the caches are dropped on the way in and out, as for
    `get_settings`.
    """
    monkeypatch.setenv("AGENT_STORE_PATH", str(tmp_path / "agent_runs.sqlite"))
    monkeypatch.setenv("AGENT_MEMORY_PATH", str(tmp_path / "agent_memory.sqlite"))
    # The order records the harness checks (SEC-114): the committed helpdesk
    # export, read-only, whatever the developer's `.env` points at.
    monkeypatch.setenv("AGENT_ORDERS_PATH", str(agent_config.DEFAULT_ORDERS_PATH))
    monkeypatch.setenv("AGENT_CHAT_PATH", str(tmp_path / "agent_chat.sqlite"))
    for name, value in AGENT_TOOL_SETTINGS.items():
        monkeypatch.setenv(name, value)
    _reset_agent_store()
    yield
    _reset_agent_store()


@pytest.fixture(autouse=True)
def isolated_agent_tools(monkeypatch):
    """No test reaches a real MCP server, token endpoint or model through the agent.

    A test that needs the MCP server sets `mcp_client.http_client_factory` (an
    in-process server) or replaces `mcp_lookups`; one that needs a token injects
    `oauth.make_http_client`; one that needs the planner replaces
    `planner.choose_sources` or `planner._planner_client`; one that needs the
    memory reply classifier replaces `classifier.call_classifier` or
    `classifier._classifier_client`.
    """

    def forbid_token_endpoint(timeout: float):
        raise AssertionError("Unit tests must not call a real OAuth token endpoint")

    def forbid_mcp(headers=None, timeout=None, auth=None):
        raise AssertionError("Unit tests must not connect to a real MCP server")

    def forbid_planner():
        raise AssertionError("Unit tests must not create a real planner model client")

    def forbid_classifier():
        raise AssertionError("Unit tests must not create a real memory classifier client")

    monkeypatch.setattr(agent_oauth, "make_http_client", forbid_token_endpoint)
    monkeypatch.setattr(agent_mcp_client, "http_client_factory", forbid_mcp)
    monkeypatch.setattr(agent_planner, "_planner_client", forbid_planner)
    monkeypatch.setattr(agent_memory_classifier, "_classifier_client", forbid_classifier)


# The department owners' accounts in every test (briefing §2.1 owners; RFP_APPROVERS).
RFP_TEST_APPROVERS = {
    "warehouse": "ana.whitfield@trackflow.com",
    "lastmile": "carlos.vega@trackflow.com",
    "reverse": "sofia.ramos@trackflow.com",
}


@pytest.fixture(autouse=True)
def isolated_operations_monitor(monkeypatch):
    """The operational monitor never runs in the background of a test: tests evaluate
    explicitly (`monitor.evaluate`) with their own clock and engine."""
    monkeypatch.setenv("OPS_MONITOR_ENABLED", "false")
    operations_config.get_operations_settings.cache_clear()
    operations_rules.get_rules.cache_clear()
    yield
    operations_config.get_operations_settings.cache_clear()
    operations_rules.get_rules.cache_clear()


@pytest.fixture(autouse=True)
def isolated_rfp_intake(tmp_path, monkeypatch):
    """Uploaded PDFs go to the test's directory, and no RFP agent reaches a model or Qdrant.

    Tests fake the agents (`IntakeAgents`, `ProposalAgents`) or `llm._client`
    explicitly. Drafting and opening the approvals after an upload are off
    unless a test turns them on (`RFP_AUTO_DRAFT`, `RFP_AUTO_REQUEST_APPROVAL`),
    and a knowledge-base search always falls back to the local documents. The
    department owners' accounts are the test ones (`RFP_TEST_APPROVERS`), and
    the approval graph's checkpoint connections are closed after each test.
    Every test starts with a fresh live-notification hub (its own event loop).
    """
    monkeypatch.setenv("RFP_UPLOAD_DIR", str(tmp_path / "rfp-uploads"))
    monkeypatch.setenv("RFP_AUTO_DRAFT", "false")
    monkeypatch.setenv("RFP_AUTO_REQUEST_APPROVAL", "false")
    monkeypatch.setenv("RFP_APPROVERS", json.dumps(RFP_TEST_APPROVERS))
    rfp_config.get_rfp_settings.cache_clear()

    def forbid_model():
        raise AssertionError("Unit tests must not call the RFP intake model")

    def no_vector_search(queries, top_k):
        raise KnowledgeBaseError("unit tests never search Qdrant")

    monkeypatch.setattr(rfp_llm, "_client", forbid_model)
    monkeypatch.setattr(rfp_knowledge, "search", no_vector_search)
    live_stream.reset_hub()
    live_stream_config.get_live_stream_settings.cache_clear()
    yield
    live_stream.reset_hub()
    live_stream_config.get_live_stream_settings.cache_clear()
    rfp_config.get_rfp_settings.cache_clear()
    rfp_approval_graph.clear_graphs()
    rfp_checkpoint.close_checkpointers()


@pytest.fixture
def db_path(tmp_path, monkeypatch):
    path = tmp_path / "incidents.json"
    monkeypatch.setenv("DB_PATH", str(path))
    core_db.get_db.cache_clear()
    clear_read_cache()
    yield path
    clear_read_cache()
    core_db.get_db.cache_clear()


@pytest.fixture
def client(db_path):
    """A client whose writes land in the per-test database."""
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def raw_client(db_path):
    """A client that returns 500 responses instead of re-raising them.

    `TestClient` re-raises a server exception by default, which would make the
    "no stack trace reaches the client" test unable to see the response at all.
    """
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client


VALID_INCIDENT = {
    "title": "Parcel missing from outbound pallet",
    "description": "Pallet 42 left the dock two units short; both are unscanned.",
    "category": "lost_parcel",
    "origin": "branch",
    "branch": "la_warehouse",
}
