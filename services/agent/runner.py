"""Run or resume the agent graph, writing its trace as it goes.

`run_agent()` is the one entry point callers use (the API, the CLIs). It gives
the run an id, which is also its LangGraph `thread_id`, so the trace and the
checkpoints of a run share one key. It streams the graph with two modes:

- `tasks`: a start and an end event per node, with its input and its result or
  error, which become the trace's `node` rows;
- `custom`: the routers' decisions (`graph._decide`), which become `edge` rows;

plus `values`, whose last event is the final state.

A failure at any node marks the run `failed` with the node's name and raises
`AgentRunError`; the checkpoints keep the state up to that node, so
`resume_run()` continues from it without repeating the steps that succeeded.

Conversations (MEM-092): every run belongs to one. `run_agent()` opens a new
conversation, or continues one of the caller's own, and loads its pending
memory proposal (if any) into the graph's input, so the message is evaluated
against it before anything else. The LangGraph thread stays the run: a
conversation shares only its memory proposals, kept in the memory store.

Sessions (SEC-114): every run is a staff or a customer run
(`guardrails.session.Session`). For a customer, the runner looks up the
tracking numbers they own (by their email, in the order records) and puts only
those in the graph's input: the email never reaches the state, the
checkpoints or the trace. When the run ends - completed, failed or
interrupted - its guardrail events are logged and recorded with it
(`guardrails.events.record`).

Streamed runs (Real-Time Systems Part 2): with a `streaming.GenerationControl`,
`run_agent()` forwards the answer's tokens - the generation node writes them to
the `custom` stream mode - to `control.on_token` as they are generated, and
checks the control at every event. A run the user interrupts stops at its next
token or step boundary, is recorded as `interrupted` (never resumed), and raises
`GenerationCancelled`. Without a control, a run is exactly what it was.
"""

import logging
import time
import uuid
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any, Final, cast

from langchain_core.runnables import RunnableConfig
from langgraph.graph.state import CompiledStateGraph
from langgraph.types import StreamMode

from data.process.knowledge_base import KnowledgeBaseError
from services.agent import streaming
from services.agent.errors import (
    AgentContractError,
    AgentRunError,
    AgentRunNotFound,
    AgentRunNotResumable,
    GenerationCancelled,
)
from services.agent.graph import NODE_READS, get_agent_graph, graph_fingerprint
from services.agent.guardrails import events as guardrail_events
from services.agent.guardrails import orders
from services.agent.guardrails.session import Session, session_state
from services.agent.memory import store as memory_store
from services.agent.state import Outcome, derive_outcome
from services.agent.tracing import TraceStore, get_trace_store, utc_now

logger = logging.getLogger("api.agent")

STREAM_MODES: Final[list[StreamMode]] = ["tasks", "custom", "values"]


@dataclass(frozen=True)
class AgentResult:
    run_id: str
    outcome: Outcome
    answer: str | None
    # Why the question was refused, for a `rejected` run.
    error: str | None = None
    conversation_id: str | None = None
    # What happened to memory in this run (`memory_summary`), or None.
    memory: dict[str, Any] | None = None


def memory_summary(state: Mapping[str, Any]) -> dict[str, Any] | None:
    """The memory side of a finished run, for the caller: the decision on the proposal
    that was pending, and the proposal now waiting for the user's answer."""
    resolution = state.get("memory_resolution")
    proposal_state = state.get("memory_proposal") or {}
    pending: dict[str, Any] | None = None
    if resolution and resolution.get("revised"):
        pending = resolution["revised"]
    elif proposal_state.get("status") == "pending":
        pending = proposal_state.get("proposal")
    decision = (
        None
        if not resolution
        else {
            "proposal_id": resolution.get("proposal_id"),
            "outcome": resolution.get("outcome"),
            "reason": resolution.get("reason"),
            "memory_id": resolution.get("memory_id"),
        }
    )
    if decision is None and pending is None:
        return None
    return {
        "decision": decision,
        "pending_proposal": None
        if pending is None
        else {
            key: pending.get(key)
            for key in ("proposal_id", "category", "content", "replaces_content")
        },
    }


def safe_error_message(error: BaseException) -> str | None:
    """The exception text, only for errors whose messages are written to be logged.

    KnowledgeBaseError messages name the failing piece, never a URL or key;
    AgentContractError messages name a node and a field. Anything else keeps
    only its class in the trace.
    """
    return str(error) if isinstance(error, (KnowledgeBaseError, AgentContractError)) else None


class _TraceRecorder:
    """Turns the graph's stream into trace rows, in the order things happened."""

    def __init__(
        self,
        store: TraceStore,
        run_id: str,
        attempt: int,
        reads: Mapping[str, frozenset[str]] = NODE_READS,
    ) -> None:
        self._store = store
        self._run_id = run_id
        self._attempt = attempt
        self._reads = reads
        self._open: dict[str, tuple[str, float, Any]] = {}
        self._pending_edges: list[tuple[str, dict[str, Any]]] = []
        self.running_node: str | None = None
        self.failed_node: str | None = None
        self.last_node: str | None = None
        self.final_state: dict[str, Any] = {}

    def handle(self, mode: str, event: Any) -> None:
        if mode == "tasks":
            if "input" in event:
                self._node_started(event)
            else:
                self._node_finished(event)
        elif mode == "custom" and isinstance(event, dict) and "edge" in event:
            # A router runs as the last part of its source node: its decision
            # is written after that node's row, in `_node_finished`.
            self._pending_edges.append((utc_now(), event))
        elif mode == "values" and isinstance(event, dict):
            self.final_state = event

    def _inputs(self, name: str, state: Any) -> Any:
        reads = self._reads.get(name)
        if reads is None or not isinstance(state, dict):
            return state
        return {key: state[key] for key in sorted(reads) if key in state}

    def _node_started(self, event: dict[str, Any]) -> None:
        self.running_node = event["name"]
        self._open[event["id"]] = (
            utc_now(),
            time.perf_counter(),
            self._inputs(event["name"], event.get("input")),
        )

    def _node_finished(self, event: dict[str, Any]) -> None:
        started_at, began, inputs = self._open.pop(
            event["id"], (utc_now(), time.perf_counter(), None)
        )
        error = event.get("error")
        common: dict[str, Any] = {
            "attempt": self._attempt,
            "kind": "node",
            "name": event["name"],
            "started_at": started_at,
            "finished_at": utc_now(),
            "duration_ms": round((time.perf_counter() - began) * 1000, 3),
            "input": inputs,
        }
        if error is None:
            self._store.add_event(self._run_id, status="ok", output=event.get("result"), **common)
        else:
            self.failed_node = event["name"]
            self._store.add_event(
                self._run_id,
                status="error",
                error_type=type(error).__name__,
                error_message=safe_error_message(error),
                **common,
            )
        self.running_node = None
        self.last_node = event["name"]
        self.flush_edges()

    def flush_edges(self) -> None:
        for at, edge in self._pending_edges:
            self._store.add_event(
                self._run_id,
                attempt=self._attempt,
                kind="edge",
                name=edge["edge"],
                status="ok",
                started_at=at,
                finished_at=at,
                output={key: edge.get(key) for key in ("decision", "to", "reason")},
            )
        self._pending_edges.clear()


def _record_guardrails(store: TraceStore, run_id: str, state: Mapping[str, Any]) -> None:
    guardrail_events.record(
        state.get("guardrail_events") or [],
        store=store,
        run_id=run_id,
        conversation_id=state.get("conversation_id"),
        user_id=state.get("user_id"),
        audience=(state.get("session") or {}).get("audience"),
    )


def _execute(
    graph: CompiledStateGraph,
    store: TraceStore,
    run_id: str,
    attempt: int,
    graph_input: dict[str, Any] | None,
    control: streaming.GenerationControl | None = None,
    forward_tokens: bool = True,
) -> AgentResult:
    config: RunnableConfig = {"configurable": {"thread_id": run_id}}
    recorder = _TraceRecorder(store, run_id, attempt)
    try:
        with streaming.activate(control):
            for mode, event in graph.stream(graph_input, config, stream_mode=STREAM_MODES):
                recorder.handle(mode, event)
                if control is not None:
                    # Stop here if the user interrupted; only then hand the token on,
                    # so nothing generated after the interruption reaches the caller.
                    control.checkpoint(mode, event)
                    token = streaming.token_of(mode, event)
                    if token is not None and forward_tokens:
                        control.emit(token)
    except Exception as error:
        recorder.flush_edges()
        _record_guardrails(store, run_id, recorder.final_state)
        if control is not None and control.cancelled:
            # Whichever side noticed first - the model stream or this loop - the
            # run was stopped on purpose: interrupted, not failed.
            node = recorder.running_node or recorder.last_node or "graph"
            store.finish_run(
                run_id,
                status="interrupted",
                error_node=node,
                error_type=GenerationCancelled.__name__,
            )
            logger.info("Agent run %s interrupted at %s", run_id, node)
            raise GenerationCancelled(run_id=run_id, node=node) from error
        node = recorder.failed_node or recorder.running_node or "graph"
        store.finish_run(
            run_id,
            status="failed",
            error_node=node,
            error_type=type(error).__name__,
            error_message=safe_error_message(error),
        )
        logger.error("Agent run %s failed at %s: %s", run_id, node, type(error).__name__)
        raise AgentRunError(
            run_id=run_id, node=node, retryable=isinstance(error, KnowledgeBaseError)
        ) from error

    state = recorder.final_state
    outcome = derive_outcome(state)
    answer = state.get("answer")
    store.finish_run(run_id, status="completed", outcome=outcome, answer=answer)
    _record_guardrails(store, run_id, state)
    logger.info("Agent run %s completed: %s", run_id, outcome)
    return AgentResult(
        run_id=run_id,
        outcome=outcome,
        answer=answer,
        error=state.get("error"),
        conversation_id=state.get("conversation_id"),
        memory=memory_summary(state),
    )


def owned_orders(session: Session) -> list[str]:
    """The tracking numbers a customer session owns; none for staff."""
    if not session.is_customer:
        return []
    return [order.tracking_number for order in orders.get_order_directory().owned_by(session.email)]


def run_agent(
    question: str,
    *,
    user_id: str | None = None,
    conversation_id: str | None = None,
    session: Session | None = None,
    graph: CompiledStateGraph | None = None,
    store: TraceStore | None = None,
    control: streaming.GenerationControl | None = None,
) -> AgentResult:
    """Run the graph on one message of a conversation. Raises AgentRunError if a node fails.

    With `control`, the run is streamed: the answer's tokens go to
    `control.on_token` as they are generated, and `control.try_cancel()` stops
    it (GenerationCancelled) until it reaches its commit point. In a customer
    session the tokens are withheld: only the validated answer leaves the run.

    Without `conversation_id` a new conversation starts; with one, it must be
    the caller's own (`ConversationNotFound` otherwise, before anything runs).
    Every call leaves a trace, completed or failed; `run_id` is its key. The
    memory store is the application's (`AGENT_MEMORY_PATH`): the memory nodes
    use the same one, so a conversation and its proposals are never split.
    Without `session`, the run is a staff run (the CLIs, the recorders).
    """
    session = session if session is not None else Session()
    graph = graph if graph is not None else get_agent_graph()
    store = store if store is not None else get_trace_store()
    memory = memory_store.get_memory_store()
    conversation_id = memory.ensure_conversation(conversation_id, user_id)
    pending = memory.pending_proposal(conversation_id)
    run_id = str(uuid.uuid4())
    if control is not None:
        control.run_id = run_id
    store.start_run(
        run_id,
        question=question,
        user_id=user_id,
        graph_version=graph_fingerprint(),
        conversation_id=conversation_id,
    )
    graph_input: dict[str, Any] = {
        "question": question,
        "run_id": run_id,
        "conversation_id": conversation_id,
        "user_id": user_id,
        "session": session_state(session.audience, owned_orders(session)),
    }
    if pending is not None:
        graph_input["pending_proposal"] = pending.to_state()
    # A customer never sees the answer before `validate_output` has checked it
    # (OWASP audit SEC-06): the run is still streamed, so it stays interruptible,
    # but its tokens are not handed on, and the customer gets the validated text
    # in one piece (`generation_completed`). Staff keep the live tokens.
    return _execute(
        graph,
        store,
        run_id,
        attempt=1,
        graph_input=graph_input,
        control=control,
        forward_tokens=not session.is_customer,
    )


def resume_run(
    run_id: str,
    *,
    graph: CompiledStateGraph | None = None,
    store: TraceStore | None = None,
) -> AgentResult:
    """Continue a failed run from the node that failed, using its checkpoints.

    The nodes that already succeeded are not run again: their results are in
    the last checkpoint. A completed run is returned as recorded.
    """
    graph = graph if graph is not None else get_agent_graph()
    store = store if store is not None else get_trace_store()
    run = store.get_trace(run_id)
    if run is None:
        raise AgentRunNotFound(run_id)
    if run.status == "completed":
        state = graph.get_state({"configurable": {"thread_id": run_id}}).values
        return AgentResult(
            run_id=run_id,
            outcome=cast(Outcome, run.outcome),
            answer=run.answer,
            error=state.get("error"),
            conversation_id=run.conversation_id,
            memory=memory_summary(state),
        )
    if run.status == "running":
        raise AgentRunNotResumable(f"Run {run_id} is still marked running")
    if run.status == "interrupted":
        raise AgentRunNotResumable(
            f"Run {run_id} was interrupted by its user; their next message started a new run"
        )
    if run.graph_version != graph_fingerprint():
        raise AgentRunNotResumable(
            f"Run {run_id} was recorded by graph version {run.graph_version}, "
            f"not the current {graph_fingerprint()}"
        )
    snapshot = graph.get_state({"configurable": {"thread_id": run_id}})
    if not snapshot.next:
        raise AgentRunNotResumable(f"Run {run_id} has no checkpoint to resume from")
    attempt = store.start_attempt(run_id)
    return _execute(graph, store, run_id, attempt, graph_input=None)
