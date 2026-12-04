"""The AI kill switch stops every model call (NIST audit, Respond).

`AI_MODEL_CALLS_ENABLED=false` must stop the AI surface at both layers: the
routes answer 503 before any work, and underneath, the point every model call
goes through (`RagSettings.generation_endpoint()` / `embedding_endpoint()`)
refuses, so a background task or a CLI cannot reach a model either.
"""

from typing import Any

import pytest
from openai import OpenAI

from data.pipelines import rag
from data.pipelines.rfp_intake import llm
from data.pipelines.rfp_intake.llm import IntakeModelError
from data.process import knowledge_base
from data.process.knowledge_base import ModelCallsPaused
from services.agent import planner
from services.core import ai_switch, config, security
from services.knowledge import service as knowledge_service
from tests.auth_support import customer_headers, sign_in
from tests.pipelines.rag_support import offline_rag  # noqa: F401  (fixture used by `chat`)
from tests.test_agent_chat_ws import chat, receive, say  # noqa: F401  (fixture and helpers)


class NoModel(OpenAI):
    """A client that fails the test if anything reaches it."""

    def __init__(self) -> None:
        pass

    def __getattribute__(self, name: str) -> Any:
        pytest.fail(f"a model client was used ({name}) while the kill switch was on")


def clear_settings() -> None:
    config.get_settings.cache_clear()
    # Some fixtures replace the RAG settings with a plain function: no cache there.
    getattr(knowledge_base.get_rag_settings, "cache_clear", lambda: None)()


def pause(monkeypatch) -> None:
    monkeypatch.setenv("AI_MODEL_CALLS_ENABLED", "false")
    clear_settings()


@pytest.fixture
def paused(monkeypatch):
    monkeypatch.setattr(security, "BCRYPT_ROUNDS", 4)
    # Anything that does reach for a client gets one that fails the test.
    monkeypatch.setattr(rag, "_generation_client", lambda: NoModel())
    monkeypatch.setattr(planner, "_planner_client", lambda: NoModel())
    monkeypatch.setattr(llm, "_client", lambda: NoModel())
    monkeypatch.setattr(knowledge_base, "_embedding_client", lambda: NoModel())
    pause(monkeypatch)
    yield
    clear_settings()


def test_the_switch_is_on_by_default():
    assert config.get_settings().ai_model_calls_enabled is True
    assert ai_switch.model_calls_enabled()


@pytest.mark.parametrize(
    "path, body",
    [
        ("/knowledge/query", {"question": "What is the return window in Spain?"}),
        ("/agent/query", {"question": "What is the return window in Spain?"}),
        ("/agent/chat/sessions", None),
    ],
)
def test_the_assistant_routes_answer_503_while_paused(client, paused, path, body):
    response = client.post(path, json=body, headers=customer_headers(client))

    assert response.status_code == 503
    assert response.json() == {"detail": ai_switch.AI_PAUSED}


def test_rfp_uploads_and_change_requests_stop_but_human_decisions_do_not(client, paused):
    headers, _ = sign_in(client, "owner@trackflow.com", role="manager")
    pdf = {"file": ("rfp.pdf", b"%PDF-1.4 test", "application/pdf")}
    decision = f"/rfp/tickets/{'0' * 32}/sections/warehouse/decision"

    upload = client.post("/rfp/tickets", files=pdf, headers=headers)
    changes = client.post(
        decision,
        json={"action": "request_changes", "comment": "Lower it", "review_round": 1},
        headers=headers,
    )

    assert upload.status_code == changes.status_code == 503
    assert changes.json() == {"detail": ai_switch.AI_PAUSED}


def test_an_approval_needs_no_model_so_the_switch_does_not_block_it(client, paused, monkeypatch):
    from services.rfp import router as rfp_router

    def no_database() -> Any:
        raise RuntimeError("past the switch")  # reached only if the switch let it through

    monkeypatch.setattr(rfp_router, "get_engine", no_database)
    headers, _ = sign_in(client, "approver@trackflow.com", role="manager")

    with pytest.raises(RuntimeError, match="past the switch"):
        client.post(
            f"/rfp/tickets/{'0' * 32}/sections/warehouse/decision",
            json={"action": "approve", "review_round": 1},
            headers=headers,
        )


def test_a_chat_message_gets_an_ai_paused_event(chat, monkeypatch):  # noqa: F811
    _, token = chat.user("cx-paused@trackflow.com")
    session_id = chat.session(token)["session_id"]
    pause(monkeypatch)

    with chat.open(session_id, token) as (ws, _):
        say(ws, session_id, "Where is my parcel?")
        event = receive(ws)

    assert event["event"] == "error"
    assert event["data"]["code"] == "ai_paused"
    clear_settings()


def test_the_backstop_stops_every_model_call_site(paused):
    settings = knowledge_base.get_rag_settings()
    with pytest.raises(ModelCallsPaused):
        settings.generation_endpoint()
    with pytest.raises(ModelCallsPaused):
        settings.embedding_endpoint()
    with pytest.raises(ModelCallsPaused):
        rag.complete([{"role": "user", "content": "hi"}])
    with pytest.raises(ModelCallsPaused):
        knowledge_base.embed("a question")
    with pytest.raises(IntakeModelError, match="paused"):
        llm.call_tool(system="s", user="u", tool_name="t", output=knowledge_service.KnowledgeReply)  # type: ignore[arg-type]
    # The planner falls back to the knowledge base on any model failure, without a call.
    plan = planner.choose_sources("Where is ticket 482?")
    assert any("ModelCallsPaused" in reason for reason in plan.get("ignored", []))
