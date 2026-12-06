"""The AI kill switch: one setting that stops every language-model call (NIST audit, Respond).

`AI_MODEL_CALLS_ENABLED=false` (and a restart: settings are cached) pauses the
whole AI surface while an incident is investigated:
- the routes that start model calls answer 503 with `AI_PAUSED`, here: the
  knowledge assistant, the agent, a new chat session, an RFP upload and an RFP
  request for changes (approving or rejecting needs no model and still works);
- a chat message gets an `ai_paused` error event;
- underneath, `RagSettings.generation_endpoint()` / `embedding_endpoint()` raise
  `ModelCallsPaused` (`data/process/knowledge_base.py`), the point every model
  call goes through, so a background RFP task, the start-up recovery or a CLI
  cannot reach a model either.
The runbook is `docs/security/ai-incident-runbook.md`.
"""

from typing import Final

from fastapi import HTTPException, status

from services.core.config import get_settings

AI_PAUSED: Final = (
    "TrackFlow's AI features are paused right now. Please try again later, or contact "
    "the TrackFlow team."
)


def model_calls_enabled() -> bool:
    return get_settings().ai_model_calls_enabled


def require_model_calls() -> None:
    """A route dependency: 503 while the kill switch is on."""
    if not model_calls_enabled():
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, AI_PAUSED)
