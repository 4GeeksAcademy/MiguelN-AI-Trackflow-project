"""`POST /knowledge/query`: a question in natural language, a generated answer out.

HTTP only: validate the body, call `service.answer()`, map failures to a status
code. The service runs the agent's guards around the RAG pipeline
(`data/pipelines/rag.py`): the input guard, isolation of the retrieved chunks,
enveloped prompts and the output guard (NIST audit, SEC-24). The response is
`{"answer": "..."}`: the model's text, or a fixed refusal, and nothing else.
Retrieved chunks and similarity scores are logged server-side, never returned.

Requires a bearer token: the assistant is for TrackFlow's commercial team and
for customers' policy questions, and every question costs two model calls.
"""

import logging

from fastapi import APIRouter, Depends, HTTPException, Request, status

from data.process.knowledge_base import KnowledgeBaseError
from services.auth.dependencies import CurrentUser
from services.core import ai_switch, rate_limit
from services.knowledge import service
from services.knowledge.models import KnowledgeAnswer, KnowledgeQuestion

logger = logging.getLogger("api.knowledge")

router = APIRouter(prefix="/knowledge", tags=["knowledge"])

UNAVAILABLE = "The knowledge assistant is unavailable right now. Please try again in a moment."


@router.post(
    "/query",
    response_model=KnowledgeAnswer,
    dependencies=[Depends(ai_switch.require_model_calls)],
)
def query_knowledge_base(
    body: KnowledgeQuestion, user: CurrentUser, request: Request
) -> KnowledgeAnswer:
    # Every question is a model call (OWASP audit SEC-05).
    rate_limit.enforce_assistant(user.id, address=rate_limit.client_address(request))
    # A sync route: FastAPI runs it in its thread pool, so the blocking Qdrant
    # and model calls never stall the event loop.
    try:
        reply = service.answer(body.question, user=user)
    except KnowledgeBaseError as error:
        # The message names the failing piece (Qdrant, a model, a setting) and
        # never a URL or key; the client gets a generic sentence.
        logger.error("Knowledge query failed for user %s: %s", user.id, error)
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, UNAVAILABLE) from error
    return KnowledgeAnswer(answer=reply.answer)
