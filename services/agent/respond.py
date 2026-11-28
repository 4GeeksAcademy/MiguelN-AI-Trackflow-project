"""The agent's response: the answer the user sees and its memory self-evaluation, in one call.

MEM-092 asks for "the same agent with one extra self-evaluation step", solved
with structured output in a single model call: the response plus a
`memory_proposal` field. `generate_response()` is that call. The generation
model must call one tool, `respond` (`tool_choice="required"`, the mechanism
the planner already uses on this gateway), whose arguments are:

    answer               the reply, from the evidence only (the RAG rules)
    memory_check         propose | nothing_to_remember | already_remembered |
                         must_not_be_remembered
    memory_check_reason  why, in one sentence
    memory_proposal      for `propose`: one fact, with its scope (policy.MemoryDraft)

The model only proposes. Whether the proposal may be shown, and whether it is
ever stored, is decided outside the model: `policy.check_draft()`, the store,
and the user.

The prompt is the agent's own identity - an internal assistant for TrackFlow's
support and commercial staff, which consults the knowledge base as one of its
tools - followed by exactly the knowledge base's answer and business rules
(`rag.ANSWER_RULES`, `rag.BUSINESS_RULES`), the rules for team memory, and the
memory criterion rendered from `policy.py`. `/knowledge/query` keeps using
`rag.generate_answer` and its own prompt, unchanged.

A reply without the tool call, or with malformed arguments, still answers the
user when it carries an answer: the memory step fails closed (no proposal).
"""

import json
import logging
from dataclasses import dataclass
from datetime import UTC, date, datetime
from types import SimpleNamespace
from typing import Any, Final, Literal

import httpx
from openai import OpenAIError
from openai.types.chat import ChatCompletionMessageParam, ChatCompletionToolParam
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from data.pipelines import rag
from data.process.knowledge_base import KnowledgeBaseError
from services.agent import streaming
from services.agent.memory import policy
from services.agent.planner import _inline_refs

logger = logging.getLogger("api.agent")

RESPOND_TOOL: Final = "respond"

MemoryCheck = Literal[
    "propose", "nothing_to_remember", "already_remembered", "must_not_be_remembered"
]

AGENT_IDENTITY: Final = """\
You are TrackFlow's internal operations assistant. Support (CX) agents on Valentina \
Cruz's team in Los Angeles and Zaragoza, and account managers on Miguel Torres's \
commercial team, ask you about TrackFlow's policies, carriers, tickets and stock. You \
answer from what your tools found - TrackFlow's knowledge base, the incident manager, \
the inventory - and from TEAM MEMORY: facts TrackFlow staff confirmed in earlier \
conversations. Be courteous, precise and brief, with exact data, and never promise \
terms that do not exist in TrackFlow's standard agreements.
"""

MEMORY_RULES: Final = """\
Team memory and updates:
- TEAM MEMORY notes ([M1], [M2], ...) were approved by TrackFlow staff on the date \
shown. Use them as evidence, like CONTEXT passages, and in the "Sources:" line name \
each one you used as "team memory — <scope>, approved <date>".
- When a team memory note contradicts a CONTEXT passage, say what the documentation \
states and what the team confirmed on that date. Never merge them silently and never \
drop either.
- When the message is marked USER UPDATE, the user is telling you something, not \
only asking. Acknowledge it as what the user reports; never present it as a confirmed \
TrackFlow fact unless CONTEXT or TEAM MEMORY confirms it.
"""

OUTPUT_RULES: Final = """\
Reply only by calling the respond tool, once: the answer the user sees, and your \
memory self-evaluation. Write the answer in the language the QUESTION is written in - \
an English question gets an English answer, even when it names Spanish places, \
carriers or people.
"""

NO_MEMORY: Final = "(No team memory is relevant to this message.)"
USER_UPDATE_NOTICE: Final = (
    "USER UPDATE\nThe user is telling you an update (a correction, the cause of recurring "
    "incidents, or a client's preference), not only asking a question."
)


def system_prompt() -> str:
    """Built at call time, so a change to the shared rules reaches the agent too."""
    return "\n".join(
        (
            AGENT_IDENTITY,
            rag.ANSWER_RULES,
            rag.BUSINESS_RULES,
            MEMORY_RULES,
            policy.memory_prompt(),
            OUTPUT_RULES,
        )
    )


class AgentReply(BaseModel):
    """Your reply to the user, and your memory self-evaluation of this interaction."""

    model_config = ConfigDict(extra="ignore")

    answer: str = Field(description="The answer the user sees, following every rule above.")
    memory_check: MemoryCheck = Field(
        description="Is there something new or corrected worth remembering? See the criterion."
    )
    memory_check_reason: str = Field(
        default="", max_length=300, description="Why, in one short sentence."
    )
    memory_proposal: policy.MemoryDraft | None = Field(
        default=None, description='Only when memory_check is "propose": the fact to remember.'
    )


def tool_definitions() -> list[ChatCompletionToolParam]:
    return [
        {
            "type": "function",
            "function": {
                "name": RESPOND_TOOL,
                "description": AgentReply.__doc__ or RESPOND_TOOL,
                "parameters": _inline_refs(AgentReply.model_json_schema()),
            },
        }
    ]


def format_memory(number: int, item: dict[str, Any]) -> str:
    approved = str(item.get("approved_at", ""))[:10]
    category = str(item.get("category", "")).replace("_", " ")
    scope = item.get("scope", "")
    header = f"[M{number}] team memory — {category} ({scope}), approved {approved}"
    return f"{header}\n{item.get('content', '').strip()}"


def build_messages(
    question: str,
    passages: list[dict[str, Any]],
    *,
    memories: list[dict[str, Any]],
    user_update: bool,
    today: date | None = None,
) -> list[ChatCompletionMessageParam]:
    team_memory = (
        "\n\n".join(format_memory(number, item) for number, item in enumerate(memories, 1))
        if memories
        else NO_MEMORY
    )
    blocks = [
        f"TODAY\n{(today or datetime.now(UTC).date()).isoformat()}",
        f"CONTEXT\n{rag.format_context(passages)}",
        f"TEAM MEMORY\n{team_memory}",
    ]
    if user_update:
        blocks.append(USER_UPDATE_NOTICE)
    blocks.append(f"QUESTION\n{question.strip()}")
    return [
        {"role": "system", "content": system_prompt()},
        {"role": "user", "content": "\n\n".join(blocks)},
    ]


@dataclass(frozen=True)
class Response:
    """What `generate_response` returns: the answer, and the self-evaluation for the state."""

    answer: str
    memory_check: str
    memory_check_reason: str
    proposal: policy.MemoryDraft | None
    # False when the model answered without a usable `respond` call.
    structured: bool

    def candidate(self) -> dict[str, Any]:
        """The `memory_candidate` state field."""
        return {
            "memory_check": self.memory_check,
            "reason": self.memory_check_reason,
            "proposal": None if self.proposal is None else self.proposal.model_dump(mode="json"),
            "structured": self.structured,
        }


def _parse(message: Any) -> Response:
    content = (getattr(message, "content", None) or "").strip()
    for call in getattr(message, "tool_calls", None) or []:
        function = getattr(call, "function", None)
        if getattr(function, "name", None) != RESPOND_TOOL:
            continue
        raw = getattr(function, "arguments", None) or "{}"
        try:
            reply = AgentReply.model_validate(json.loads(raw))
        except (ValueError, ValidationError) as error:
            logger.warning("The respond call was malformed: %s", type(error).__name__)
            answer = _salvage_answer(raw) or content
            return Response(answer, "invalid", "the respond call was malformed", None, False)
        proposal = reply.memory_proposal if reply.memory_check == "propose" else None
        check: str = reply.memory_check
        reason = reply.memory_check_reason
        if check == "propose" and proposal is None:
            check, reason = "invalid", "memory_check was propose without a proposal"
        return Response(reply.answer.strip(), check, reason, proposal, True)
    return Response(content, "invalid", "the model answered without the respond tool", None, False)


def _salvage_answer(raw: str) -> str:
    try:
        data = json.loads(raw)
    except ValueError:
        return ""
    answer = data.get("answer") if isinstance(data, dict) else None
    return answer.strip() if isinstance(answer, str) else ""


def generate_response(
    question: str,
    passages: list[dict[str, Any]],
    *,
    memories: list[dict[str, Any]] | None = None,
    user_update: bool = False,
) -> Response:
    """Answer `question` from `passages` and `memories`, and self-evaluate, in one call.

    Raises KnowledgeBaseError when the model cannot be reached or gives no
    answer at all (retryable, as for `rag.generate_answer`).

    When the run is streamed (`streaming.active_control()`), the same request
    is sent as a stream: the answer is written to the run's stream as it is
    generated, and an interruption closes the stream and raises
    GenerationCancelled. The prompt, the tool, the parsing and the result are
    the same either way.
    """
    # Through `rag`, like `rag.generate_answer`: one place to point the agent at a model.
    model, _, _ = rag.get_rag_settings().generation_endpoint()
    request: dict[str, Any] = {
        "model": model,
        "messages": build_messages(
            question, passages, memories=memories or [], user_update=user_update
        ),
        "tools": tool_definitions(),
        "tool_choice": "required",
        "temperature": rag.GENERATION_TEMPERATURE,
    }
    control = streaming.active_control()
    if control is None:
        message = _complete(request)
    else:
        message = _complete_streamed(request, control)
    response = _parse(message)
    if not response.answer:
        raise KnowledgeBaseError("The generation model returned an empty answer")
    return response


def _unreachable(error: Exception) -> KnowledgeBaseError:
    logger.error("Generation request failed: %s", type(error).__name__)
    return KnowledgeBaseError("The generation model could not be reached")


def _complete(request: dict[str, Any]) -> Any:
    """The one-shot call: the whole reply at once."""
    try:
        completion = rag._generation_client().chat.completions.create(**request)
    except OpenAIError as error:
        raise _unreachable(error) from error
    if not completion.choices:
        raise KnowledgeBaseError("The generation model returned an empty answer")
    return completion.choices[0].message


def _complete_streamed(request: dict[str, Any], control: streaming.GenerationControl) -> Any:
    """The same call as a stream: the answer goes out as it is generated.

    The `respond` call's arguments arrive as JSON text in pieces; the `answer`
    field is decoded from them as they come (`JsonStringFieldStream`) and
    emitted. The control is checked on every chunk: once it is cancelled the
    HTTP stream is closed, which stops the provider generating, and
    GenerationCancelled is raised. At the end the pieces are put back together
    into the message `_parse` reads, exactly as the one-shot call returns it.
    """
    try:
        stream = rag._generation_client().chat.completions.create(**request, stream=True)
    except OpenAIError as error:
        raise _unreachable(error) from error
    content: list[str] = []
    # Tool calls by their index: name and argument pieces.
    calls: dict[int, dict[str, Any]] = {}
    answer = streaming.JsonStringFieldStream("answer")
    answered = False  # whether any non-blank answer text has gone out yet
    saw_choice = False
    try:
        for chunk in stream:
            control.raise_if_cancelled()
            choices = getattr(chunk, "choices", None) or []
            if not choices:
                continue
            saw_choice = True
            delta = getattr(choices[0], "delta", None)
            if delta is None:
                continue
            if getattr(delta, "content", None):
                content.append(delta.content)
            for call in getattr(delta, "tool_calls", None) or []:
                entry = calls.setdefault(call.index, {"name": "", "arguments": [], "fed": 0})
                function = getattr(call, "function", None)
                if function is not None and getattr(function, "name", None):
                    entry["name"] += function.name
                if function is not None and getattr(function, "arguments", None):
                    entry["arguments"].append(function.arguments)
            text = _new_answer_text(calls, answer)
            if not answered:
                text = text.lstrip()
                answered = bool(text)
            if text:
                streaming.emit_token(text)
            if answer.done:
                # The user has the whole answer; what the model still writes is its
                # memory self-evaluation. A message sent now is the next turn, not an
                # interruption, so the run is let finish.
                control.commit()
        control.raise_if_cancelled()
    except OpenAIError as error:
        raise _unreachable(error) from error
    except httpx.HTTPError as error:  # a dropped connection mid-stream is not wrapped
        raise _unreachable(error) from error
    finally:
        stream.close()
    if not saw_choice:
        raise KnowledgeBaseError("The generation model returned an empty answer")
    return SimpleNamespace(
        content="".join(content) or None,
        tool_calls=[
            SimpleNamespace(
                function=SimpleNamespace(name=entry["name"], arguments="".join(entry["arguments"]))
            )
            for _, entry in sorted(calls.items())
        ],
    )


def _new_answer_text(
    calls: dict[int, dict[str, Any]], answer: streaming.JsonStringFieldStream
) -> str:
    """Feed the first `respond` call's new argument pieces to the answer decoder.

    The first call named `respond` is the one `_parse` reads, so it is the one
    streamed; its name may arrive after its first pieces, which are fed then.
    """
    for _, entry in sorted(calls.items()):
        if entry["name"] != RESPOND_TOOL:
            continue
        pieces = entry["arguments"][entry["fed"] :]
        entry["fed"] = len(entry["arguments"])
        return answer.feed("".join(pieces))
    return ""
