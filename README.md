# AI Engineering Company Project — Student Template

[![4Geeks Academy](https://img.shields.io/badge/4Geeks-Academy-blue)](https://4geeksacademy.com)
[![AI Engineering](https://img.shields.io/badge/track-AI%20Engineering-green)](https://4geeksacademy.com/es/programas-de-carrera/ingenieria-ia)

_Base template for transversal projects in the AI Engineering Career Program — 4Geeks Academy._

> _Instrucciones disponibles en español en [README.es.md](./README.es.md)._

---

## Purpose

This repository is the **starter template** for transversal projects. You will work on real company scenarios (Brasaland, TrackFlow, Nexova), building deliverables that map to course milestones (Web, Programming, Backend, Telemetry, RAG, Agents, Workflows, Real-time).

- **Create a template** from this repo (do not clone the milestone-specific one).
- Read your **CONTEXT** file for your assigned company — it defines domain data, fields, and constraints.
- Use the **skills/** folder so AI agents can assist you consistently.

---

## Repository structure

```text
ai-engineering-project-template/
├── README.md                 # This file
├── AGENTS.md                 # Index for AI agents: which skills exist and when to use them (you will add it in the future)
├── CONTEXT.md                # Your company context (Brasaland | TrackFlow | Nexova) — add after assignment
├── apps/                     # Your applications (web app, API, dashboards)
├── packages/
│   └── shared-types/         # Shared TypeScript/JSON types used across apps
├── pipelines/
│   └── data/                 # ETL, ingestion, or data pipeline configs/scripts
└── skills/                   # Agent skills (SKILL.md + optional examples, scripts, templates)
    ├── research/
    ├── data-analysis/
    ├── web-scraping/
    ├── code-review/
    └── math-reasoning/
```

---

## How to start

1. **Fork** this repository to your GitHub account.
2. **Clone** your fork (or open in GitHub Codespaces).
3. **Add your CONTEXT**: copy the `CONTEXT-<company>.md` for your assigned company into the root as `CONTEXT.md`.
4. **Read** `AGENTS.md` so you know which skills are available when working with AI.
5. **Build** your milestone deliverables inside `apps/`, reusing `packages/shared-types` and `pipelines/data` as needed.

## Navigating the backoffice

Every module is reachable by clicking from the backoffice home (`uis/backoffice`, <http://localhost:3001>). The home screen is a dashboard with one card per section, and the header holds the same sections as menus. Both are built from one catalogue, `uis/backoffice/lib/navigation.ts`; `tests/frontend/backoffice/navigation.test.ts` fails when a page has no way in or a menu entry points nowhere.

Nothing is listed before signing in. Staff (admin, manager) see the sections below; **Admin** needs the admin role; a customer account (self-registered) sees only the Support assistant and its own account, and lands on the assistant after signing in. The public site (`uis/website`) links to the backoffice sign-in as "Staff backoffice".

| Section | Page | Route | What it is |
|---|---|---|---|
| Operations | Products | `/backoffice/inventory/products` | Stock per SKU and warehouse; "New product" form |
| | Orders | `/backoffice/inventory/orders` | Every inbound and outbound movement |
| | Inbound / Outbound order | `/backoffice/inventory/orders/inbound`, `/outbound` | Receive or ship stock |
| | Suppliers | `/suppliers` → `/suppliers/[id]` | Carriers and providers, rates and status |
| | Alerts | `/operations` | Operational inactivity alerts (live) |
| Incidents & support | Incidents | `/incidents` → `/incidents/[id]` | All incidents, summary panel, detail and status |
| | Report incident | `/incidents/new` | Register an incident from any branch |
| | Analyze helpdesk CSV | `/incidents/analysis` | The Incident Report Processor (same as `python analyze.py`) |
| | Support assistant | `/knowledge` | Live chat with the first-line CX agent; staff get "View trace" |
| Commercial | RFP intake | `/rfp` → `/rfp/[id]` | RFP tickets, department briefs, drafts, approvals, final document |
| | Sales forecast | `/forecast` | The revenue model's test-year results, band and fit diagnosis |
| Insights | Weekly report | `/reporting` | Weekly warehouse and client KPIs; "Recalculate now" |
| | Telemetry report | `/telemetry-report` | Usage and API performance for a period (async task) |
| | Agent insights | `/agent-insights` → `/agent-insights/runs/[id]` | Guardrail triggers, team memories, run traces |
| Admin | Users & roles | `/admin/users` | Roles and access of every account (admin only) |
| Account menu | Profile, Change password, Log out | `/account/profile`, `/account/change-password` | Every signed-in account |

The incident analyser also runs from the command line: `uv run python analyze.py data/raw/incidents-trackflow.csv`.

## TrackFlow development stack

For the Dockerized Next.js and FastAPI development environment, see [Docker Development](./docs/DOCKER-DEV.md). It covers the one-time local `.env` setup, Compose startup, service URLs, and the external candidate-records API dependency.

### Background worker (Celery)

Heavy operations do not run inside the API. The endpoint enqueues them on Redis and answers `202 Accepted` with a `task_id`. A Celery worker, a separate process, runs them, and the client polls `GET /tasks/{task_id}`. Today that covers the technical report (`POST /telemetry/report`). The design, retries, Dead Letter Queue and logs are in [Async Tasks](./docs/ASYNC_TASKS.md).

**Start it.** Redis must be running first. The API and the worker read the same `REDIS_URL`, which defaults to `redis://localhost:6379/0`.

```sh
docker compose up -d redis      # Redis on localhost:6379
npm run worker                  # the worker on the host, reading the root .env
```

Alternatively, `docker compose up worker` runs the worker in Docker, next to `api`, `redis` and `flower`. Run one of the two, never both. They share Redis but read different databases: the host worker uses the `.env` `DATABASE_URL`, and the Compose worker uses the Compose PostgreSQL.

**Check it.** Flower is at http://localhost:5555 after `docker compose up -d flower`, or run `uv run celery -A services.tasks.celery_app:celery_app inspect ping`.

**Stop it.**

- Press `Ctrl+C` once in the worker's terminal. This is a warm shutdown: the worker stops taking new tasks and finishes the ones it is running.
- A second `Ctrl+C` is a cold shutdown. It stops at once, and the interrupted tasks go back to the queue.
- In Docker, `docker compose stop worker` sends the same warm shutdown, with 60 seconds of grace.
- From anywhere, `uv run celery -A services.tasks.celery_app:celery_app control shutdown` stops every worker connected to that Redis.

Tasks enqueued while no worker is running wait in Redis and run when one starts.

### Knowledge assistant (RAG)

The commercial team asks questions about TrackFlow's policies in plain language: delivery SLAs, returns, carrier coverage and storage pricing. They get a generated answer that names its sources. The four policy documents in `docs/company-knowledge-base/` are indexed in Qdrant (`trackflow_knowledge`). `POST /knowledge/query` answers from them, and the backoffice page is `/knowledge`.

```sh
docker compose up -d qdrant     # Qdrant on localhost:6333
npm run rag:setup               # index the documents (re-runnable)
npm run rag:eval                # Recall@3 against data/eval/test-queries.json
```

The embeddings and generation models are configured in `.env` (see `.env.example`). The design, chunking, threshold and prompt rules are in [RAG design](./docs/rag/rag-design.md).

---

## AI security: where a language model receives external input

_Mapped on 2026-11-30 as the first step of the NIST audit (ticket: `lead-instr.png` and `stages-todo.png`; briefing: [AI-integration-secure-practices.md](./AI-integration-secure-practices.md)), and updated the same day after the fixes. The findings, the six NIST functions and the roadmap are in the [NIST AI-security report](./docs/security/nist-ai-report.md); every stored text a model reads back is in [indirect prompt injection](./docs/security/indirect-prompt-injection.md)._

This section lists every place in the code that calls a language model, and every text from outside that call that reaches it. Such text can try to change what the model does (prompt injection). It also leaves TrackFlow: every call below goes to a third party, the 4Geeks LiteLLM gateway (`LLM_BASE_URL`), with the same `LLM_API_KEY`.

The components themselves, with an owner for each and who controls what when a third party provides the model, are in the [AI systems inventory](./docs/security/ai-inventory.md).

The briefing (§2) sets the legal frame. **GDPR** applies in Spain and the EU, and a breach that puts people at risk must be reported to the AEPD within 72 hours. **CCPA/CPRA** applies in California. The data they restrict most: recipients' (B2C) contact details and addresses, and brands' (B2B) contract and volume data.

### Map

Solid arrows: a person types the text (direct injection). Dashed arrows: the text was stored earlier and is read back (indirect injection). Before the audit, `/knowledge/query` had no guard at all. It now goes through the same guards as the agent (SEC-24), so every path below is guarded.

```mermaid
flowchart LR
  subgraph SRC["External input"]
    direction TB
    MSG["Customer or staff message<br/>LLM-01 to LLM-04"]
    CMT["Approver's review comment<br/>LLM-05"]
    KB[("Knowledge-base chunks<br/>LLM-06")]
    RFP[("RFP PDF from a prospective client<br/>LLM-07, LLM-08")]
    ORD[("Order records, helpdesk CSV<br/>LLM-09")]
    MEM[("Approved team memories<br/>LLM-10")]
    MCP[("MCP tool results: incidents, inventory<br/>LLM-11, LLM-12")]
  end

  subgraph KQ["POST /knowledge/query (any account)"]
    RAG["Guarded RAG answer<br/>services/knowledge/service.py"]
  end

  subgraph AG["Support agent: POST /agent/query, WS /agent/chat/ws (any account)"]
    direction TB
    CLS["Memory reply classifier"]
    PLAN["Planner"]
    RESP["Answer: respond.generate_response"]
  end

  subgraph RW["RFP workflow (staff only)"]
    direction TB
    INT["Intake agents x5"]
    DRF["Proposal generators,<br/>relevance judge, compliance reviewer"]
  end

  EMB["Embeddings model<br/>LLM-13"]

  MSG --> RAG
  MSG --> CLS & PLAN & RESP
  CMT --> DRF
  KB -.-> RAG
  KB -.-> RESP
  KB -.-> DRF
  RFP -.-> INT
  INT -.->|"handoff: quotes, analyses"| DRF
  ORD -.-> RESP
  MEM -.-> RESP
  MCP -.-> RESP
  MSG --> EMB
  KB -.-> EMB
  MEM -.-> EMB

```

### A message someone types (direct injection)

| ID | Text | Reaches | Entry point, and who can use it | Protection today |
| --- | --- | --- | --- | --- |
| LLM-01 | The question (1-1000 characters) | `rag.complete` ([rag.py:205](./data/pipelines/rag.py#L205)), through the guarded service ([service.py:98](./services/knowledge/service.py#L98)) | `POST /knowledge/query`: any signed-in account, customers included; 30 a minute and 300 a day per account | **Since SEC-24**, the agent's guards:<br>• the input guard first ([service.py:88](./services/knowledge/service.py#L88)): instruction changes, unreadable messages and a customer's personal tasks are refused with no retrieval and no model call;<br>• chunks sanitized, then the question and every chunk enveloped, with the RAG rules plus the instruction hierarchy in the system message ([service.py:76](./services/knowledge/service.py#L76));<br>• the output guard ([service.py:113](./services/knowledge/service.py#L113));<br>• events recorded. |
| LLM-02 | The message | The planner ([planner.py:360](./services/agent/planner.py#L360)) | `POST /agent/query` and `WS /agent/chat/ws`: any signed-in account, customers as customer sessions. The local CLI `npm run agent` is staff by default. | `guard_input` first ([nodes.py:126](./services/agent/nodes.py#L126)). Enveloped as `customer_message` ([planner.py:215](./services/agent/planner.py#L215)). A customer's plan keeps only the knowledge base (`restrict_plan`, [planner.py:311](./services/agent/planner.py#L311)). |
| LLM-03 | The message | The answer, `respond.generate_response` ([respond.py:364](./services/agent/respond.py#L364); streamed at [respond.py:383](./services/agent/respond.py#L383)) | As LLM-02 | `guard_input`, then the envelope, then `validate_output` before anyone reads the answer ([nodes.py:479](./services/agent/nodes.py#L479)). Customers get no tokens before that check (SEC-06). |
| LLM-04 | The reply to a pending memory proposal, and the proposal's text | The memory reply classifier ([classifier.py:146](./services/agent/memory/classifier.py#L146)) | As LLM-02. Staff only in practice: customers never get a proposal. | `guard_input` runs first. Code takes the decision (`decide()`: confidence of at least 0.8, and the quoted span must be in the message). The reply and the proposal are enveloped since SEC-27 ([classifier.py:101](./services/agent/memory/classifier.py#L101)). |
| LLM-05 | An approver's comment asking for changes | The section generator, in a revision round ([generators.py:457](./data/pipelines/rfp_intake/proposal/agents/generators.py#L457)) | `POST /rfp/tickets/{id}/sections/{department}/decision`: only the department's approver (`RFP_APPROVERS`) | Enveloped as `review_comment` ([generators.py:242](./data/pipelines/rfp_intake/proposal/agents/generators.py#L242)). The revised section goes through the same code checks and evaluators as a first draft. |

### A document read back from storage (indirect injection)

| ID | Text, and who writes it | Reaches | Protection today |
| --- | --- | --- | --- |
| LLM-06 | Knowledge-base chunks from the Qdrant collection `trackflow_knowledge`, indexed from `docs/company-knowledge-base/` by `npm run rag:setup`. Qdrant requires `QDRANT_API_KEY` once it is set (SEC-28); its port is bound to 127.0.0.1. | LLM-01, LLM-03, proposal drafting (LLM-08) | On every path, instructions are removed and a chunk made mostly of instructions is dropped (`sanitize_passages`), then the rest is enveloped:<br>• the agent ([nodes.py:452](./services/agent/nodes.py#L452));<br>• the knowledge service (SEC-24);<br>• proposal drafting ([knowledge.py:91](./data/pipelines/rfp_intake/proposal/knowledge.py#L91), SEC-26). |
| LLM-07 | The RFP PDF, written by a company outside TrackFlow and converted to Markdown. Entry: `POST /rfp/tickets`, staff only. | The five intake agents: [classifier](./data/pipelines/rfp_intake/agents/classifier.py#L136), [metadata](./data/pipelines/rfp_intake/agents/metadata.py#L244), [orchestrator](./data/pipelines/rfp_intake/agents/orchestrator.py#L169), [workers](./data/pipelines/rfp_intake/agents/workers.py#L168), [synthesizer](./data/pipelines/rfp_intake/agents/synthesizer.py#L217) | **Since SEC-26**, cleaned at conversion by `sanitize_document` ([graph.py:140](./data/pipelines/rfp_intake/graph.py#L140)), before any agent reads it:<br>• text aimed at an AI is removed;<br>• a document made mostly of instructions is discarded without a model call;<br>• real requirements that sound like commands are kept.<br>Then enveloped as `rfp_document`. Every output is a forced tool call, checked by Pydantic and then by code: values must be verbatim quotes, and figures may not be invented. |
| LLM-08 | The intake handoff: the RFP analysis (model output over LLM-07) and client facts quoted from the PDF (client name, deadline, budget). Also KB chunks and earlier drafts. Runs as a background task after the upload. | The section generators, the relevance judge ([relevance.py:185](./data/pipelines/rfp_intake/proposal/agents/relevance.py#L185)) and the compliance reviewer ([compliance.py:139](./data/pipelines/rfp_intake/proposal/agents/compliance.py#L139)) | **Since SEC-25**:<br>• the analysis, the client facts ([generators.py:192](./data/pipelines/rfp_intake/proposal/agents/generators.py#L192)), the KB chunks and earlier drafts are all enveloped;<br>• no RFP text goes into a system prompt ([generators.py:136](./data/pipelines/rfp_intake/proposal/agents/generators.py#L136)).<br>Code checks every output against the rate card, the source figures, the SLA and the five proposal guidelines. |
| LLM-09 | Order records from the helpdesk export (`AGENT_ORDERS_PATH`), including incident descriptions that customers wrote | LLM-03 | Read-only, and every row is validated. A customer sees only orders whose `customer_email` is their account's email ([orders.py:187](./services/agent/guardrails/orders.py#L187)). Sanitized, then enveloped as `customer_orders`. |
| LLM-10 | Team memories, written from staff messages and stored only after a staff member approves them | LLM-03 | A memory that reads like an instruction is refused when written. When read back, memories are sanitized (`sanitize_memories`) and enveloped as `team_memory`. Customers recall only `carrier_rule` and `recurring_incident` memories. |

### MCP tool results (indirect injection)

| ID | Tool, and who writes the data | Reaches | Protection today |
| --- | --- | --- | --- |
| LLM-11 | `get_incident` and `search_incidents`: incident titles and descriptions. They are written by staff, by MCP clients holding `incidents:create`, or imported from the helpdesk CSV. | LLM-03, through `lookup_ticket_mcp` ([nodes.py:255](./services/agent/nodes.py#L255)) | Staff sessions only: a customer's planner cannot choose a lookup. The agent may call only the three read tools ([mcp_client.py:52](./services/agent/tools/mcp_client.py#L52)), with an OAuth token scoped `incidents:read inventory:read`. A failed lookup becomes a fixed text and is never shown to the model. Code formats the results ([passages.py:49](./services/agent/tools/passages.py#L49)), then they are sanitized and enveloped as `incident_manager`. |
| LLM-12 | `query_inventory`: product names and SKUs, written by staff | LLM-03, through `lookup_stock_mcp` ([nodes.py:262](./services/agent/nodes.py#L262)) | As LLM-11, enveloped as `inventory_manager`. The MCP server refuses any write to inventory. |

### Embeddings

| ID | Text | Reaches | Note |
| --- | --- | --- | --- |
| LLM-13 | Every question (LLM-01, LLM-03 and the proposal's knowledge queries), the KB documents when indexed, and team memories at recall ([store.py:398](./services/agent/memory/store.py#L398)) | The embeddings model, through `embed()` ([knowledge_base.py:376](./data/process/knowledge_base.py#L376)) | An embeddings model does not follow instructions, so this is not an injection path. It is a disclosure path: any personal data in a question goes to the provider. |

### The other direction: model output that triggers an action

The ticket also asks for a check on model output before it runs. These are the places where model output triggers something:

- The planner's tool calls choose the sources. They are validated, and an unusable plan falls back to the knowledge base.
- The RFP agents and generators return forced tool calls, checked by Pydantic and then by code.
- The MCP server (`:8100`) takes tool calls from any OAuth client, outside LLM clients included. Arguments are validated, every tool needs its scope, inventory is read-only, and every call is logged. `create_incident` writes; a person can discard a wrong incident. Since SEC-29, `update_incident_status` refuses the final statuses `resolved` and `discarded` with `human_confirmation_required` ([incidents.py:142](./mcps/trackflow_tools/tools/incidents.py#L142)): an incident in either status can never be reopened, so a person makes that change in the backoffice.
- No component generates code or SQL that gets run.

### Gaps found while mapping, and their fixes

All five were fixed in the same cycle. The proof is in the [NIST report](./docs/security/nist-ai-report.md) §5 and §10, and in `npm run security:ai` and `npm run security:ai:probe`.

1. **LLM-01 bypassed the agent's whole harness.** Fixed by SEC-24: `services/knowledge/service.py` puts the agent's input guard, isolation, envelopes and output guard around the RAG answer.
2. **LLM-08 put text from an outside PDF into the prompt without an envelope.** Fixed by SEC-25: every external field is enveloped, and no RFP text goes into a system prompt.
3. **LLM-07 enveloped the RFP but left instructions in it.** Fixed by SEC-26: `isolation.sanitize_document`. The guard modules moved to `packages/shared/trackflow_shared/guardrails/`, so the RFP pipeline uses the same rules as the agent.
4. **LLM-04 did not envelope the user's reply.** Fixed by SEC-27.
5. **Anything that reached Qdrant could rewrite the knowledge base** (LLM-06). Fixed in configuration by SEC-28: Compose requires `QDRANT_API_KEY` once it is set in `.env`. An integrity check of the chunks is on the roadmap.

---

## Milestones (reference)

| Milestone | Focus        | Typical deliverables                        |
| --------- | ------------ | ------------------------------------------- |
| 0         | Prework      | Environment setup, first prompts            |
| 1         | Web          | Corporate website, forms, SEO               |
| 2         | Programming  | Business logic, scoring, calculations       |
| 3         | AI-driven UI | AI-generated interfaces                     |
| 4         | Next.js      | Portals, loyalty app, operations UI         |
| 5         | Backend      | Central API (locations, menus, sales, etc.) |
| 6         | Telemetry    | Data pipeline, dashboards                   |
| 7         | RAG & Memory | Semantic knowledge base, search             |
| 8         | Agents       | Support, onboarding, training agents        |
| 9         | Workflows    | n8n automations                             |
| 10        | Real-time    | Live dashboards, alerts, streaming          |

---

## Links

- [4Geeks Academy — AI Engineering](https://4geeksacademy.com/es/programas-de-carrera/ingenieria-ia)
- [How to start a coding project](https://4geeks.com/lesson/how-to-start-a-project)

---

## Contributors

This template was built as part of the 4Geeks Academy AI Engineering Career Program by [@marcogonzalo](https://www.linkedin.com/in/marcogonzalo) and [@alezanchezr](https://x.com/alesanchezr) and many other contributors. Find out more about our [AI Engineering Course](https://4geeksacademy.com/en/career-programs/ai-engineering), and [other courses](https://4geeksacademy.com/en/program-comparison).

You can find other templates and resources like this at the [4Geeks Academy GitHub page](https://github.com/4geeksacademy).

_This template is maintained by 4Geeks Academy for the AI Engineering track. For exclusive use in the programme._
