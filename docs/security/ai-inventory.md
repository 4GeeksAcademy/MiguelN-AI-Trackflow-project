# AI systems inventory

_Taken on 2026-11-30 for the NIST AI-security audit. Ticket: `lead-instr.png` and `stages-todo.png`. Briefing: [AI-integration-secure-practices.md](../../AI-integration-secure-practices.md) §3._

This is the register of every TrackFlow component that uses a model, or that controls what reaches one. Each row names two owners:
- the **business owner** is accountable for what the component does and for the data it handles;
- the **technical owner** runs the controls.

[`tests/security/test_ai_inventory.py`](../../tests/security/test_ai_inventory.py) keeps this register honest. It finds every place in the code that calls a model and fails if one is missing from §2, or if a row in §1 has no owner. Adding a model call therefore means adding it here first.

Where each component receives external text, and what protects it, is mapped in the README section [AI security: where a language model receives external input](../../README.md#ai-security-where-a-language-model-receives-external-input) (inputs LLM-01 to LLM-13).

## 1. AI systems

"Generation" and "embeddings" are the two model endpoints configured in `.env` (`GENERATION_MODEL`, `EMBEDDING_MODEL`). Both are reached through the third-party gateway in §4.

| ID | Component | Code and entry points | Model or tool it uses | Business owner | Technical owner | Third party, and who owns that control | Data it sends out |
| --- | --- | --- | --- | --- | --- | --- | --- |
| AI-01 | First-line CX support agent (LangGraph graph) | `services/agent/` (`graph.py`, `nodes.py`, `runner.py`); `POST /agent/query`; CLI `npm run agent` | Generation: the planner and the answer. Embeddings: KB retrieval and memory recall. Tools: three MCP read tools through AI-08. | Valentina Cruz (Customer Experience) | Andrés Kim (CTO), TrackFlow Tech | LLM gateway: Andrés Kim (key, contract). What the agent may say (scope, refusal texts): Valentina Cruz | The person's message; KB passages; the customer's own order records; for staff only, incident and stock data; recalled team memories |
| AI-02 | Agent chat, streamed and interruptible | `services/agent/chat/`; `WS /agent/chat/ws`; backoffice "Support assistant" page | The same calls as AI-01, one run per message | Valentina Cruz (Customer Experience) | Andrés Kim (CTO), TrackFlow Tech | As AI-01 | As AI-01 |
| AI-03 | Agent protection harness (input guard, isolation, output guard) | `packages/shared/trackflow_shared/guardrails/` (input guard, isolation, normalisation; shared with AI-05 and the RFP pipeline since the NIST audit) and `services/agent/guardrails/` (output guard, session, scope, events); graph nodes `guard_input`, `refuse_request`, `validate_output` | None: deterministic code, a control in front of and behind the models (the agent, AI-05, AI-09, AI-10) | Valentina Cruz (Customer Experience), for scope and wording | Andrés Kim (CTO), TrackFlow Tech | None | Nothing |
| AI-04 | Agent memory (proposals, approvals, recall) | `services/agent/memory/` (`store.py`, `policy.py`, `classifier.py`); SQLite at `AGENT_MEMORY_PATH`; `GET /agent/memory` | Generation: the memory reply classifier. Embeddings: memory recall. | Valentina Cruz (Customer Experience), for what the team remembers | Andrés Kim (CTO), TrackFlow Tech | LLM gateway: Andrés Kim | A staff member's reply to a memory proposal and the proposal's text; memory text to embed |
| AI-05 | Knowledge assistant (RAG over return policies and per-country SLAs) | `data/pipelines/rag.py`; `services/knowledge/` (`service.py` runs AI-03's guards around it since SEC-24); `POST /knowledge/query` | Generation: the answer. Embeddings: the question. | Sofía Ramos (Reverse Logistics), for the policy content | Andrés Kim (CTO), TrackFlow Tech | LLM gateway: Andrés Kim. Qdrant (self-hosted): Andrés Kim | The question; KB passages |
| AI-06 | Knowledge base and its vector index | `docs/company-knowledge-base/`; `data/process/knowledge_base.py` (`npm run rag:setup`); Qdrant collection `trackflow_knowledge` | Embeddings: the documents, when indexed | Sofía Ramos (Reverse Logistics), for the documents | Andrés Kim (CTO), TrackFlow Tech | LLM gateway: Andrés Kim. Qdrant: Andrés Kim | The four policy documents (company-internal, no personal data) |
| AI-07 | TrackFlow MCP server (company tools for MCP clients) | `mcps/trackflow_tools/`; `POST /mcp` on :8100 | None itself. It runs tool calls that MCP clients send, outside LLM apps included: `create_incident`, `update_incident_status`, `get_incident`, `search_incidents`, `query_inventory` | Carlos Vega (Last Mile), for incidents; Ana Whitfield (Warehouse Operations), for inventory | Andrés Kim (CTO), TrackFlow Tech | Auth0 (token issuer): Andrés Kim. FastMCP and mcpauth (pre-release): Andrés Kim | Incident and stock data, to authorized MCP clients |
| AI-08 | The agent's MCP client | `services/agent/tools/` (`mcp_client.py`, `oauth.py`, `mcp_lookups.py`, `passages.py`) | None itself. It runs the planner's lookups through AI-07, limited to the three read tools | Valentina Cruz (Customer Experience) | Andrés Kim (CTO), TrackFlow Tech | Auth0 (client credentials): Andrés Kim | Lookup arguments, to TrackFlow's own MCP server only |
| AI-09 | RFP intake and routing (5 agents) | `data/pipelines/rfp_intake/` (`agents/`, `llm.py`, `graph.py`); `services/rfp/`; `POST /rfp/tickets` | Generation: classifier, metadata, orchestrator, department workers, synthesizer. Tool: MarkItDown (PDF to Markdown). | Miguel Torres (Commercial and Client Relations) | Andrés Kim (CTO), TrackFlow Tech | LLM gateway: Andrés Kim. MarkItDown (open source): Andrés Kim | The prospect's RFP as Markdown: company names, contact details, volumes, budget |
| AI-10 | Proposal drafting and self-evaluation | `data/pipelines/rfp_intake/proposal/` (`agents/generators.py`, `agents/relevance.py`, `agents/compliance.py`, `knowledge.py`) | Generation: one generator per department, the relevance judge, the compliance reviewer. Embeddings: KB retrieval. | Miguel Torres (Commercial and Client Relations); section owners Ana Whitfield (warehouse), Carlos Vega (last mile), Sofía Ramos (returns) | Andrés Kim (CTO), TrackFlow Tech | LLM gateway: Andrés Kim | The RFP analysis and the client facts quoted from it; the rate card; KB passages; earlier drafts |
| AI-11 | Human approval and document completion | `data/pipelines/rfp_intake/approval/`; `POST /rfp/tickets/{id}/sections/{department}/decision` | Generation: only for a requested revision, through AI-10's generators. Arbitration and the final document are deterministic code. | Miguel Torres (Commercial and Client Relations), the arbiter; each department's approver (`RFP_APPROVERS`) | Andrés Kim (CTO), TrackFlow Tech | LLM gateway: Andrés Kim | As AI-10, plus the approver's comment |
| AI-12 | Sales forecast (monthly revenue) | `scripts/sales_forecast.py`, `scripts/train_sales_forecast.py` | XGBoost, trained locally on TrackFlow's own sales history. A machine-learning model, not a language model; it takes no external text | Thomas (CEO), Executive Direction | Andrés Kim (CTO), TrackFlow Tech | None: the model runs locally | Nothing |

## 2. Model call sites

Six places in the code call a model. Every other component reaches a model through one of them.

| Code | Function | Model | Used by |
| --- | --- | --- | --- |
| `services/agent/planner.py` | `choose_sources` | Generation | AI-01, AI-02 |
| `services/agent/respond.py` | `generate_response` (one-shot and streamed) | Generation | AI-01, AI-02 |
| `services/agent/memory/classifier.py` | `call_classifier` | Generation | AI-04 |
| `data/pipelines/rag.py` | `generate_answer` | Generation | AI-05 |
| `data/pipelines/rfp_intake/llm.py` | `call_tool`, used by every RFP agent, generator and evaluator | Generation | AI-09, AI-10, AI-11 |
| `data/process/knowledge_base.py` | `embed` | Embeddings | AI-01, AI-04, AI-05, AI-06, AI-10 |

## 3. The briefing's §3 inventory, mapped

| Briefing component (§3) | Here | Owner (§3 risk) |
| --- | --- | --- |
| 24/7 support agent (CX) | AI-01 to AI-04, with AI-08 | Valentina Cruz: prompt injection to reach another order's or customer's data |
| RAG over return policies and per-country SLAs | AI-05, AI-06 | Sofía Ramos: one B2B client's confidential rules leaking to another |
| Carrier selection engine | **Not built**. No code assigns, confirms or changes a carrier. | Carlos Vega: excessive agency |
| Automatic returns approval engine | **Not built**. No code approves or rejects a return. | Sofía Ramos: approving returns outside the rules |

Two more components from the briefing's audit scope (§7) are also not built: the B2B client portals (Miguel Torres) and a dedicated tracking API. Order tracking exists only inside the agent (AI-01).

## 4. Third parties: who controls what

Shared responsibility means the provider runs its part, but the control over what TrackFlow sends, keeps and lets through stays with TrackFlow. The last column names the person accountable for that control.

| Third party | What it provides, and to which components | The provider controls | TrackFlow controls | TrackFlow owner of the control |
| --- | --- | --- | --- | --- |
| 4Geeks LiteLLM gateway (`LLM_BASE_URL`) | Access to every generation and embeddings model: AI-01, 02, 04, 05, 06, 09, 10, 11 | Availability, routing to the upstream providers, request logging and retention, its own rate limits, issuing the key | Custody of `LLM_API_KEY` (environment only, `SecretStr`). What goes into a prompt: guards, envelopes, only the data needed. Timeouts and retries. Which model is used. | Andrés Kim (contract, data processing agreement, key). Each component's business owner, for what their component sends. |
| Upstream model providers, via OpenRouter: OpenAI `gpt-6-luna` (generation), Perplexity `pplx-embed-v1-0.6b` (embeddings) | The models themselves | Model behaviour and safety training; upstream retention | Choosing and evaluating the model (agent evals, RAG retrieval eval). Temperature 0. Forced tool calls. Every output checked by code before it is used. | Andrés Kim, through the eval suites |
| Auth0 | OAuth tokens for MCP clients: AI-07, AI-08 | Token issuance, signing keys (JWKS), stored client secrets | Which clients exist and the scopes each gets. Audience and issuer validation. Rotating `AGENT_OAUTH_CLIENT_SECRET`. Not configured in this checkout's `.env` yet. | Andrés Kim |
| Qdrant (open source, self-hosted, `qdrant/qdrant:v1.20.0`) | The vector store: AI-05, AI-06, AI-10 | The software and its security fixes | Everything else: the port bound to 127.0.0.1, the API key (none today, SEC-28), backups, re-indexing from the repository | Andrés Kim; Sofía Ramos for the content |
| Supabase (hosted PostgreSQL) | RFP tickets, drafts, approvals and graph checkpoints (AI-09 to AI-11); the inventory that AI-07 reads | Hosting, encryption at rest, backups | `DATABASE_URL` (`SecretStr`), row-level security on every table, SSL | Andrés Kim |
| Open-source AI libraries, pinned in `uv.lock`: openai SDK, LangGraph and its checkpointers, FastMCP, mcpauth (pre-release), langchain-mcp-adapters, MarkItDown, qdrant-client | The code every component runs on | Their code and their fixes | Version pins, dependency audits (`pip-audit`, OWASP SEC-10), upgrades | Andrés Kim |

Resend, the email provider, is not in any AI path: only the password-reset flow sends email (`services/core/email.py`).

## 5. Governance gaps this inventory shows

They feed the Govern actions of the NIST report:
1. **No data processing agreement or transfer basis is on file for the LLM gateway.** Every prompt goes to a third party. The model IDs route through `downtown-miami/openrouter/...`, which means outside the EU. Under GDPR Chapter V that needs a transfer basis, and the gateway is a processor. Owner: Andrés Kim, with legal.
2. **No data protection officer is named.** Check whether GDPR Art. 37 requires one at TrackFlow's scale of processing B2C contact data, and name a contact for the AEPD in any case.
3. **One `LLM_API_KEY` serves every component**, so no component can be cut off on its own and costs can't be told apart.
4. **The MCP audit log names the machine client, not the person** behind an outside LLM app.
5. **Auth0 is not configured in this checkout's `.env`.** The MCP server's auth is proven in the test suite, against a local RSA key standing in for Auth0, but not yet against the real tenant.
