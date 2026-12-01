# Support agent chat: streamed, interruptible, over WebSocket

Real-Time Systems, Part 2. Ticket: `lead-instr.png`, checklist in `stages-todo.png`, names and entities in the BRIEFING [`real-time-communication-context.md`](../../real-time-communication-context.md).

Valentina Cruz's Customer Experience team asked why the chat with the first-line CX agent does not feel like a conversation. A client sent a message, waited, and got the whole answer at once. If the agent was answering the wrong intent (tracking when they meant a return), the client could not redirect it until it finished.

Now the answer arrives **token by token**, and the user can **interrupt it mid-response and redirect it**. The interruption really stops the model; it does not just hide what comes back.

The agent is unchanged: the same graph ([`agent-graph.md`](agent-graph.md)), tools ([`docs/mcp/mcp-server.md`](../mcp/mcp-server.md)) and memory ([`agent-memory.md`](agent-memory.md)). Only the channel it talks to the user through is new.

## Which agent, and which path was extended

The agent behind the chat is `services/agent`, the only support agent in this repository. Its identity names Valentina Cruz's CX team, and it resolves ticket status, stock and policy questions. Its `agent_id` is `first_line_cx`.

The existing request/response path is `POST /agent/query` → `runner.run_agent()`. That path was extended rather than duplicated:
- `run_agent()` takes an optional `streaming.GenerationControl`;
- the new routes live under the same `/agent` router (`/agent/chat/...`);
- `POST /agent/query`, the CLI and the evals keep their exact one-shot behaviour.

## Design decisions

### 1. Why a WebSocket, not Part 1's SSE

SSE is a one-way feed from server to client. The client could still send an interrupt as a separate `POST`, but that request has no ordering relationship with the stream it wants to stop:
- it may reach another worker;
- it needs its own lookup to find the generation;
- the client cannot tell whether tokens arriving after its `POST` came before or after the abort.

The interrupt is a control message that must be ordered with the token stream of the same session.

On one full-duplex socket, the server:
1. reads `interrupt_requested` on the session's own channel;
2. stops the generation;
3. publishes `generation_interrupted`;
4. can then guarantee that no `token_chunk` of that message follows.

The conversation is also two-way by nature: turns, redirects, and a reconnect that restores the thread. One authenticated connection carries all of it.

(Part 1's SSE code is not in this repository; the comparison is with SSE as a technique.)

### 2. Several subscribers, one agent call

The **producer** (`chat/hub.py`, one `SessionHub` per session) and the **consumers** (the WebSocket connections) are decoupled through an in-memory pub/sub with one channel per session, `chat.<session_id>` (`chat/broker.py`).

- **Producer.** A connection never runs the agent. What any connection sends goes to the session's hub, which runs **at most one generation per session** (an asyncio lock plus a current-generation pointer). The agent is therefore called **once per turn**, however many tabs or supervisors watch.
- **Fan-out.** The hub publishes each event once, and the broker hands it to every subscriber's bounded queue. Each connection's single writer task drains its own queue to its socket.
- **Late joiners.** A late joiner (a supervisor, a reconnecting tab) subscribes and gets its `session_snapshot` in the **same event-loop step**, with no `await` in between. Nothing can be published between the two, so it receives exactly the events after its snapshot: no gap, no duplicate.
- **Slow consumers.** A slow consumer whose queue fills up is closed with 1013. It reconnects and rehydrates from a snapshot instead of slowing the producer or the others.
- **Disconnected clients.** A connection that drops does not stop the answer: it is finished, stored, and shown to the next snapshot.
- **Supervisors.** An admin (`Role.ADMIN`) may attach to any session as a read-only **observer**: same events, and anything it sends is refused with `observer_read_only`. Anyone else gets 4404.

Several API processes would need Redis pub/sub behind the broker's three calls (`subscribe`, `publish`, `unsubscribe`), plus a distributed per-session lease for the one-generation rule. Neither is built: the deliverable runs in a single process, as the BRIEFING allows.

### 3. Stream abort is not LangGraph's `interrupt()`

`interrupt()` is **not used**. It *pauses* a run at a node and waits for `Command(resume=...)` to continue the same run; it is a graph-level human decision. An interrupted answer is the opposite: the user wants it gone, and their next message is a **new turn**. The agent's only human-in-the-loop decision, approving a memory, already works across turns through the memory store's pending proposal.

The abort (`services/agent/streaming.py`) works as follows:

- **One switch per generation.** A `GenerationControl` holds a `threading.Event` and a lock, shared by the hub and the thread running the graph.
- **Abort point (a): inside the model stream.** The streamed `respond.generate_response` checks the switch on **every chunk**. Once it is set, it closes the HTTP stream (`stream.close()`), so the provider stops generating, and raises `GenerationCancelled`.
- **Abort point (b): between steps.** The runner checks the switch at every graph event. A run interrupted while planning or looking up a ticket stops at the next step boundary, before the model is ever called.
- **The delivery gate.** All hub state lives on the event loop; the worker thread only hands tokens back with `call_soon_threadsafe`. Once `generation_interrupted` is published, that generation is no longer current, and `_on_token` drops anything its winding-down thread still delivers. No `token_chunk` follows `generation_interrupted`, by construction.
- **The commit point.** Once the answer's text is whole (the model is only finishing its memory self-evaluation), or once the graph heads into its local tail (`propose_memory` / `compose_response`, with no model call), `try_cancel()` answers False. The run completes within moments, and the new message becomes the next turn. A memory proposal is never opened behind an answer the user did not see, and a fully shown answer is never labelled "interrupted".
- **The partial message.** It is stored as `interrupted` with exactly the text that was streamed. A database trigger forbids changing or deleting a finished message, so it is never overwritten in place.
- **The run's trace.** The run is recorded with the new status `interrupted` (`agent_runs.status`; older tables are rebuilt with their rows). `resume_run` refuses it.
- **The next turn.** `new_input` becomes a new `user_message`, a new run (a new `run_id` and LangGraph thread) in the same conversation, and a **new** assistant `message_id`. An empty `new_input` only stops the answer.

## How tokens are streamed (which LangGraph mode)

Generation is the forced `respond` tool call through the OpenAI SDK, not a LangChain chat model, so each LangGraph stream mode either fits or doesn't:

| Mode | What it would give |
|---|---|
| `messages` | Nothing: it only hooks LangChain chat models. |
| `values` / `updates` | The finished answer only, which is today's behaviour. |
| **`custom`** | Used. When a run is streamed, `generate_response` asks the model for a stream, decodes the `answer` argument from the tool-call deltas as they arrive (`JsonStringFieldStream`: escapes, `\uXXXX` and surrogate pairs split across chunks, any key order, nested decoys ignored), and writes each piece with `get_stream_writer()`. That is the same channel the routers already write their decisions to. |

With `custom` among the stream modes, LangGraph's sync `stream()` delivers events while the node is still running. This was measured: tokens arrived 0.2–0.6 s before the node returned.

`token_chunk` carries **generated** text only. The agent sometimes puts fixed texts around the answer: a lookup-failure notice in front, a memory notice or a memory question around it. Those are not generated, so `generation_completed.text` carries the final message, which is what is stored and rehydrated.

## Contract

Every frame is `{"event": ..., "data": {...}}` with the BRIEFING's names. It is pinned by `tests/test_agent_chat_contract.py`, including a check that every field the BRIEFING shows is present.

| Direction | Event | Data |
|---|---|---|
| client → server | `authenticate` | `{token}`: the first frame, when the URL carries no token |
| client → server | `user_message` | `{session_id, text}` (1–1000 characters) |
| client → server | `interrupt_requested` | `{session_id, new_input}` (`new_input` may be empty) |
| server → client | `session_snapshot` | `{session_id, agent_id, user_id, client_id, status, created_at, role, messages[]}`; the first event of every connection |
| server → client | `user_message` | `{session_id, message_id, text}`: the turn, echoed to every subscriber |
| server → client | `token_chunk` | `{session_id, message_id, token, sequence}`; `sequence` is 1..n per message |
| server → client | `generation_interrupted` | `{session_id, message_id, status: "interrupted", text}` |
| server → client | `generation_completed` | `{session_id, message_id, text, run_id}` |
| server → client | `generation_failed` | `{session_id, message_id, status: "failed", message, run_id}`: the failed step, never the exception |
| server → client | `error` | `{code, message}`, to the sender only: `invalid_event`, `wrong_session`, `observer_read_only`, `session_closed`, `frame_too_large`, `rate_limited` (more than 30 messages a minute from one account, OWASP audit SEC-05) |

- Message fields: `message_id` (`msg_<hex>`), `role`, `text`, `status` (`streaming | completed | interrupted | failed`), `sequence`, `run_id`, `created_at`.
- `ChatSession.status` is `active | interrupted | closed`.
- A `user_message` that arrives while the agent answers is an implicit interrupt.
- An `interrupt_requested` that arrives after the answer is complete is simply the next turn.

### Session and authentication

- `POST /agent/chat/sessions` `{client_id?}` (bearer token) creates the BRIEFING's ChatSession.
  - Its `session_id` is a new **agent conversation id**, so the session, its memory proposals and its runs' traces share one id; there are no parallel ids.
  - `client_id` is an optional brand slug, validated like `products.client_id`.
- `POST /agent/chat/sessions/{session_id}/close` (owner only) stops the answer in progress and refuses new turns.
- `WS /agent/chat/ws?session_id=...`:
  1. **No `session_id`**: close 1008.
  2. **Authentication.** The socket is authenticated with **the same JWT and the same check as the REST API** (`services/auth/dependencies.py::user_from_token`, the body of `get_current_user`). The token comes in an `authenticate` first frame within 5 s, or as `?token=`. The UI always uses the first frame, because a URL ends up in access logs (uvicorn logs WebSocket paths with their query string). Failure closes the socket 4401 (4403 for a disabled account) **before any chat event**.
  3. **Session check.** An unknown session, or another user's to a non-admin, closes the socket 4404.
  4. **Token expiry.** When the token's `exp` passes, the socket is closed 4401.
- **Agent session (SEC-114, since 2026-11-29).** Every turn runs in its owner's agent session, built from the account's role exactly as `POST /agent/query` builds it (`services/agent/chat/router.py::_agent_session`, mirroring `services/agent/router.py::session_of`):
  - admin and manager accounts are **staff**: every source (knowledge base, incident manager, inventory), no order-ownership check;
  - every other account is a **customer**: the knowledge base only (ticket and stock lookups are dropped from the plan), only the orders linked to their email (anyone else's is refused before any model call), carrier and incident team memories only, and no memory proposals.
  - The restrictions are the harness's own, applied inside the graph; the chat only passes the session. A customer can interrupt and reconnect, but since the OWASP audit (SEC-06, 2026-11-30) gets **no `token_chunk`**: the tokens are generated before `validate_output` checks the answer, so a withheld answer used to be visible while it streamed. The customer now receives the validated text whole, in `generation_completed`; staff keep the live tokens.
  - An admin observing a customer's session does not change it: the turn is the owner's.

## Reconnecting without losing the thread

- **Server side.** The hub sends a `session_snapshot` on every connection. It holds the stored history and, when an answer is being generated, its text so far and its `sequence`. A process that stops leaves no message `streaming`:
  - a graceful shutdown interrupts the running answer and stores the partial;
  - after a crash, the first attach marks the orphan `failed`.
- **Client side** (`uis/backoffice/lib/agent-chat.ts`, `ChatConnection`):
  - after a drop, it reconnects to the **same `session_id`** with progressive backoff and jitter: 0.5 s, 1, 2, 4, 8, then at most 15 s, reset after a snapshot;
  - it authenticates again, and accepts **no event before the snapshot**, which replaces the conversation;
  - it then appends only the tokens whose `sequence` is past the snapshot's;
  - it does not retry on 4401/4403 (back to sign-in) or 4404/1008 (a new session is started);
  - the page keeps the `session_id` in `localStorage` (`trackflow.agent_chat.session_id`), so a reload reattaches too.
- **The agent's context.** Reconnecting restores more than the transcript: the conversation's pending memory proposal is keyed by the same id, so the next message is still evaluated against it.

The agent's LangGraph thread stays one per run (`thread_id = run_id`, which `resume_run` relies on). The chat's message history is the conversation record, which the checklist allows ("checkpoint and/or message history").

## UI

The backoffice `/knowledge` page is now the **Support assistant** (decided with the developer; `POST /knowledge/query` stays in the API, unchanged):
- the answer grows in its bubble as tokens arrive;
- the composer stays enabled while the agent answers: Enter **redirects** (it sends `interrupt_requested` with `new_input`), and **Stop answering** interrupts without a new message;
- an interrupted answer keeps its text under an **Interrupted** badge, and the redirected reply appears as a new message;
- a status pill shows Live / Connecting / "Connection lost. Reconnecting in N s…";
- **New conversation** closes the session and opens another;
- observers see a read-only notice;
- screen readers hear each answer once it is finished, never token by token, and the caret animation respects reduced motion.

## Files

| File | Role |
|---|---|
| `services/agent/streaming.py` | `GenerationControl` (cancel, commit point), `emit_token` (custom mode), `JsonStringFieldStream` |
| `services/agent/respond.py` | the same call, streamed when a control is active; same prompt, tool and `_parse` |
| `services/agent/runner.py` | `run_agent(control=...)`: forwards tokens, checks the control per event, records `interrupted` |
| `services/agent/tracing.py` | the `interrupted` run status and the generalised table rebuild |
| `services/agent/chat/models.py` | the event contract and ChatSession |
| `services/agent/chat/store.py` | `chat_sessions`, `chat_messages` (`AGENT_CHAT_PATH`, default `data/agent/agent_chat.sqlite`) |
| `services/agent/chat/broker.py` | in-memory pub/sub, `chat.<session_id>` |
| `services/agent/chat/hub.py` | the producer: one generation per session, the delivery gate, snapshots |
| `services/agent/chat/router.py` | the REST routes and the WebSocket protocol |
| `services/auth/dependencies.py` | `user_from_token`: the API's own check, for a token not in a header |
| `uis/backoffice/lib/agent-chat.ts` | parsing, `chatReducer`, frames, socket URL, backoff, `ChatConnection` |
| `uis/backoffice/components/knowledge/KnowledgeAssistantPage.tsx` | the chat screen |

## Verification

### Automated (offline)

- `tests/test_agent_chat_contract.py` (23): the exact shape of every event, `token_chunk`, `generation_interrupted` and `generation_completed` first, the BRIEFING's examples, and what a client may send.
- `tests/pipelines/test_agent_streaming.py` (29):
  - the answer decoder at every split point;
  - the streamed call emits in order and parses exactly like the one-shot call;
  - an interruption closes the model stream and reads nothing more;
  - once the answer is whole, an interruption is refused;
  - runner abort during tokens and during planning (the model is never called), the commit point, the `interrupted` trace that cannot be resumed;
  - the table rebuild, and broker fan-out and overflow.
- `tests/test_agent_chat_ws.py` (20): the real app and graph over `TestClient` WebSockets, with the model scripted chunk by chunk:
  - authentication before any event (missing, forged, expired, reset-type token; timeout);
  - session binding;
  - streaming;
  - **interrupt mid-response**: no token of the old message after `generation_interrupted`, the model's stream closed after the next chunk, the partial stored as `interrupted`, and the next reply a new message whose run got `new_input`;
  - a message after a whole answer is the next turn;
  - **one agent call for owner + admin observer**, with identical events;
  - **reconnect** restores the thread, also mid-answer;
  - orphan recovery, failures, closing, and token expiry.
- `tests/frontend/backoffice/agent-chat.test.ts` (28): the reducer (dedupe, no token after an interruption, rehydrate-and-continue), frames, URL (no token, ws/wss), the backoff schedule, and `ChatConnection` against a fake socket (auth frame first, nothing before the snapshot, reconnect and reset, no retry on 4401/4404, stop).

### Live, real network stack (2026-11-28)

Real `uvicorn` and the real app on `127.0.0.1:8765`, with the model, planner and retrieval stubbed. The stub model streams the `respond` arguments in 4-character pieces every 40 ms and logs when its stream is closed. The client used the `websockets` library over TCP, then Chrome drove the real backoffice page (`next dev`). Results:

- **Streaming.** The first token arrived 0.59 s after the message, and the bubble grew 12 → 44 → 72 → 104 characters across samples.
- **Interrupt.** The model log reads `stream for 'Where is my order TRF-000012?' closed after 29/117 chunks (STOPPED EARLY)`. No token of the old message arrived after `generation_interrupted`. The partial (100 characters) was kept, and the redirect was answered as a new message from `new_input`.
- **Second subscriber.** It received the identical 95 frames, with one model call per turn.
- **Reconnect mid-answer.** The answer went on with nobody connected. The snapshot had the partial (sequence 37), tokens resumed at 38, and snapshot text + new tokens = final text.
- **API restarted mid-answer (SIGTERM).**
  - The socket closed with 1012.
  - The shutdown interrupted the answer: the stream closed after 20/117 chunks, and the partial was stored.
  - The client backed off 0.5 → 1 → 2 → 4 s and reconnected to the restarted server on attempt 5, with all 8 messages restored.
  - In the browser, the pill read "Connection lost. Reconnecting in 1 s…", then Live, with the thread intact.
- **Reload.** The page reattached to the same 4 messages.
- **A finding, fixed.** A message sent while the model was still writing its self-evaluation (answer text complete) used to mark a fully shown answer "Interrupted". The commit point moved to "the answer is whole", and the re-run shows that stream completing (87/87) before the next turn starts.
- **The URL.** The WebSocket access log shows `session_id` only; the token never appears.

### Pending: the same check with the real models

This checkout has no `.env`, so the gateway models could not be used. With the developer's `.env` (LLM, Qdrant):

1. `npm run api` and `npm run dev:backoffice`, then sign in and open **Support assistant**.
2. Ask a question with a long answer; confirm the text grows, not that it appears at once. **This also confirms that the 4Geeks gateway streams tool-call argument deltas incrementally.** If it buffers them, tokens arrive in one burst at the end; report that rather than working around it.
3. Interrupt mid-answer with "wait, I want to make a return, not track my order". Confirm the **Interrupted** badge and that the reply answers the return question. Then `npm run agent -- trace <run_id of the interrupted message>` shows `Interrupted by the user at: generate_answer`.
4. Open a second tab on the same page (same session), then stop and restart `npm run api` mid-answer and watch both tabs reconnect.

## Known limitations

- **Single process.** The broker and the one-generation rule live in memory. Several API workers need Redis pub/sub and a per-session lease.
- **Interrupting before generation.** An interrupt during a blocking pre-generation step (the planner, an MCP lookup, each bounded by its timeout) stops the run at the next step boundary. That call itself finishes in the background, and its result is discarded.
- **Before the answer's closing quote.** A message that arrives in the instant between the last character of the answer and the closing quote of the `answer` field is an interruption: the server cannot know the answer is complete before the quote arrives.
- **Interrupting after a memory decision.** An interrupt after `resolve_memory_proposal` keeps the user's explicit memory decision; its notice is in that run's trace, not in the partial message.
- **Partial text across a crash.** The partial text is held in memory while it streams. A crash (not a graceful shutdown) leaves the message `failed` with no text.
- **SQLite on the event loop.** The chat store's writes run on the event loop: short local SQLite transactions, fine for one process.
