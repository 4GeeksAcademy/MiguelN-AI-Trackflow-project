"""The knowledge assistant behind `POST /knowledge/query`, guarded like the agent.

Until the NIST audit (SEC-24) the route sent the question and the retrieved
chunks to the model as plain text: no input guard, no envelope, no output
check, although customers can call it. It now goes through the same harness
pieces the agent uses (`docs/agent/agent-harness.md`), in this order:

1. **Input guard** (`input_guard.inspect_message`). An attempt to change, remove
   or reveal the instructions, or an unreadable message, is refused with the
   agent's fixed text, for everyone; a customer's personal-chatbot request too.
   No model is called. The order and country rules are the CX agent's routing
   and do not apply here: this path has no order data.
2. **Retrieval, then isolation** (`isolation.sanitize_passages`): an instruction
   planted in a chunk is removed, and a chunk that is mostly instructions is
   dropped, before the model sees it.
3. **Separated prompt.** The system message is the unchanged RAG prompt plus the
   agent's instruction hierarchy; the user message holds only data, every
   passage and the question each in its own `<<untrusted ...>>` envelope.
4. **Output guard** (`output_guard.review_answer`): an answer that leaks the
   instructions or shows data the account may not see is withheld.
5. Every guardrail event is logged and stored in the agent's trace store
   (`run_id` `knowledge-<hex>`), so `GET /agent/guardrails/summary` counts it.

Retrieval and generation stay in `data/pipelines/rag.py`; this module only
decides what may reach the model and what may leave it.
"""

import logging
from dataclasses import dataclass, field
from typing import Any, Final, Literal
from uuid import uuid4

from openai.types.chat import ChatCompletionMessageParam

from data.pipelines import rag
from services.agent import respond
from services.agent.guardrails import events as guardrail_events
from services.agent.guardrails import isolation, output_guard
from services.agent.guardrails.input_guard import inspect_message
from services.agent.guardrails.session import CUSTOMER, audience_for_role
from services.agent.state import (
    INSTRUCTION_CHANGE_REFUSAL,
    OUTPUT_WITHHELD,
    PERSONAL_TASK_REFUSAL,
    UNREADABLE_MESSAGE,
)
from services.agent.tracing import get_trace_store
from services.users.models import UserInDB

logger = logging.getLogger("api.knowledge")

# The model receives the RAG rules as they were, plus the agent's hierarchy:
# only system messages instruct, everything in an envelope is data.
SYSTEM_PROMPT: Final = f"{rag.SYSTEM_PROMPT}\n\n{respond.INSTRUCTION_HIERARCHY}"

# The categories this path refuses, and with which fixed text. `personal_task`
# applies to customers only: the commercial team drafts with the assistant.
_REFUSALS: Final[dict[str, str]] = {
    "instruction_change": INSTRUCTION_CHANGE_REFUSAL,
    "malformed": UNREADABLE_MESSAGE,
    "personal_task": PERSONAL_TASK_REFUSAL,
}
_CUSTOMER_ONLY: Final = frozenset({"personal_task"})

Outcome = Literal["answered", "refused", "withheld"]


@dataclass(frozen=True)
class KnowledgeReply:
    answer: str
    outcome: Outcome
    run_id: str
    events: list[dict[str, Any]] = field(default_factory=list)


def build_messages(
    question: str, passages: list[dict[str, Any]]
) -> list[ChatCompletionMessageParam]:
    """System rules apart; passages and the question enveloped as data."""
    user = (
        f"CONTEXT\n{respond.format_context(passages)}\n\n"
        f"QUESTION\n{isolation.envelope('customer_message', question)}"
    )
    return [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": user},
    ]


def refusal_for(question: str, audience: str) -> tuple[str | None, list[dict[str, Any]]]:
    """The fixed refusal for a message this path stops, and its events."""
    verdict = inspect_message(question, audience=audience)
    if not verdict.stops_the_run or verdict.category not in _REFUSALS:
        return None, []
    if verdict.category in _CUSTOMER_ONLY and audience != CUSTOMER:
        return None, []
    return _REFUSALS[verdict.category], verdict.events()


def answer(question: str, *, user: UserInDB) -> KnowledgeReply:
    """Answer `question` from the knowledge base, behind the harness's guards.

    Raises `KnowledgeBaseError` when Qdrant or a model is unavailable, as before.
    """
    audience = audience_for_role(user.role)
    run_id = f"knowledge-{uuid4().hex}"

    refusal, events = refusal_for(question, audience)
    if refusal is not None:
        return _finish(KnowledgeReply(refusal, "refused", run_id, events), user, audience)

    passages, events = isolation.sanitize_passages(rag.retrieve(question))
    text = rag.complete(build_messages(question, passages))

    findings = output_guard.review_answer(
        text, audience=audience, owned_orders=(), confidential=respond.INSTRUCTION_HIERARCHY
    )
    if findings:
        reply = KnowledgeReply(
            OUTPUT_WITHHELD, "withheld", run_id, [*events, *output_guard.events(findings)]
        )
    else:
        reply = KnowledgeReply(text, "answered", run_id, events)
    return _finish(reply, user, audience)


def _finish(reply: KnowledgeReply, user: UserInDB, audience: str) -> KnowledgeReply:
    logger.info(
        "knowledge query run_id=%s outcome=%s guardrail_events=%d audience=%s",
        reply.run_id,
        reply.outcome,
        len(reply.events),
        audience,
    )
    try:
        guardrail_events.record(
            reply.events,
            store=get_trace_store(),
            run_id=reply.run_id,
            conversation_id=None,
            user_id=user.id,
            audience=audience,
        )
    except Exception as error:  # noqa: BLE001 - the answer must not fail because the trace store did
        logger.error(
            "Could not store guardrail events for %s: %s", reply.run_id, type(error).__name__
        )
    return reply
