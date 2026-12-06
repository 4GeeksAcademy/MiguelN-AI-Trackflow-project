# Development Progress

Last updated: 2026-12-04

## Update 2026-12-04 (later) - Capstone readiness: everything merged, every module reachable from the backoffice home

Goals accomplished.
- **Ticket:** `requested1.png` + `requested2.png` (before the capstone pitch video: all milestone PRs merged into the fork's `main`, every backoffice module with a visible entry point, every feature reachable by clicking from the backoffice home in one session, consistent auth/routing/layout). Branch `feature/presentation-readiness`.
- **Decided with the developer:** build the essentials + analytics + admin/AI screens (not a system-status page); the menu is organised in sections and shown **only after a staff login** (never before sign-in or to customers; Admin for admins only); merge and fix the analyser branch with a UI; the developer restored the paused Supabase project; MCP auth for the demo through a local OIDC stand-in (scratchpad, not in the repo).
- **Merges (requirement 1):** mentor PR #1 (static signup "Clear form" + success message) merged as is; mentor PR #2 (candidate note success) merged, ported to `uis/website/components/candidates/CandidateDetailPage.tsx` (only the "Note added" message was missing); the unmerged September milestone `incident-file-analyzer` merged for real. After the PR is merged on GitHub, `git branch -r --no-merged origin/main` is empty and #1/#2 show as merged.
- **Incident Report Processor:** analysis core `packages/shared/trackflow_shared/incidents_analysis.py` on `incidents_csv.validate_csv_row`; `python analyze.py data/raw/incidents-trackflow.csv` prints the brief's exact figures (100 / 95 / 5, per-rule counts, breakdowns, 3.06) and exports one CSV row per metric; the branch's own rules had given 97 / 3. API `POST /api/incidents/analysis` and `/analysis/export` (staff; 413/415/422 in the `{field, message}` shape; no email ever returned). Obsolete parts of the branch (Flask blueprint, old tracker UI, .pyc, outputs, ticket image) dropped in the merge.
- **Navigation (requirements 2-4):** `uis/backoffice/lib/navigation.ts` is the one catalogue (Operations, Incidents & support, Commercial, Insights, Admin + account menu); the header renders it as disclosure menus (mobile "Menu" panel) and the new home dashboard as one card per section. `lib/access.ts`: no links before sign-in, `ADMIN_PATHS = ["/admin"]`; `StaffGate` sends a customer from `/` to `/knowledge` and shows managers an admin-only notice; `app/(protected)/error.tsx` keeps the header on a crash; "Staff backoffice" link on the public site (`NEXT_PUBLIC_BACKOFFICE_URL`). `tests/frontend/backoffice/navigation.test.ts` fails if a page has no way in or a menu entry points nowhere.
- **New screens:** incident detail `/incidents/[id]` (rows and the filing confirmation link to it); Analyze helpdesk CSV `/incidents/analysis`; "New product" form on Products; "Recalculate now" on the Weekly report (Prefect, polls the latest run); Sales forecast `/forecast` (new read-only `GET /forecasting/sales`, `services/forecasting/`, line chart with band and tooltip, validated palette `--chart-forecast`/`--chart-actual`, table view); Telemetry report `/telemetry-report` (task queue, polls `GET /tasks/{id}`); Agent insights `/agent-insights` (guardrail summary, memories, run lookup) and `/agent-insights/runs/[id]`, with a staff-only "View trace" link under each assistant answer; Users & roles `/admin/users` (admin only; own row read-only). Telemetry section catalogue extended (11 sections, `docs/telemetry/event-schemas.json` enums updated).
- **Docs:** README (+ README.es) "Navigating the backoffice" route map; `docs/INCIDENTS.md`, `docs/SALES_FORECAST.md`, `docs/ASYNC_TASKS.md`, `docs/AUTHENTICATION-FRONTEND.md`; `docs/mcp/mcp-server.md` step 6 now says `--role manager`.
- **Verification:**
  - backend full suite **2642 passed, 66 skipped, 0 failed** (+32 new; without the stale `test_agent_evals.py`, as before); Jest **backoffice 468, website 170**; `tsc` and ESLint clean in both apps; ruff clean on new files; mypy only the known `Settings` false positives.
  - Live stack (Supabase restored, Docker Qdrant + Redis, Prefect server + served deployment, Celery worker, API, MCP with the OIDC stand-in, backoffice production build): a Playwright walkthrough typing only the sign-in URL passed **39/39**: all 16 menu items and 16 dashboard cards, account menu, incident/supplier detail, CSV analysis (100/95/5 + download), forecast chart, telemetry report via the worker, "Recalculate now" finished, a live assistant answer about TRF-000017 through MCP and its trace, agent insights, users & roles; manager sees no Admin; a self-registered customer lands on the assistant with no staff menus; no console errors.
- **Found and fixed during the walkthrough:** a reopened-menu bug (state tied to the page a menu was opened on) — menus now close on any header link and when focus leaves the header; "Incidents & support" wrapping; percent spacing in bar tables.
- **Environment found:** Celery's default prefork pool fails natively on macOS with Python 3.14 (`spawn`; every task fails inside Celery). The demo worker runs with `--pool=threads`; documented in `docs/ASYNC_TASKS.md` (Compose/Linux unaffected). Demo accounts (admin, the three RFP owners, the MCP service account) were added to the git-ignored TinyDB; passwords are in the session scratchpad, not in the repo.

Still missing / next goals.
1. **The developer:** merge the `feature/presentation-readiness` PR on GitHub (that is what closes #1/#2 and the analyser branch), then fast-forward the laptop clone.
2. **The developer:** rotate `LLM_API_KEY` (open since 2026-11-30); optionally configure the real Auth0 tenant (docs/mcp/mcp-server.md) instead of the local stand-in.
3. No RFP ticket exists in Supabase yet (the RFP milestone ran on a throwaway Postgres while Supabase was paused): upload one of `PDF-examples/` during the demo (spends gateway credit).
4. Open question kept as is: the API still lets an admin demote or deactivate themselves (pinned in `tests/auth/test_update_user.py`, "not endorsed"); the new UI prevents it for one's own row.
5. The nightly cron has failed every night since 2026-11-06 (Supabase paused); it should succeed again from tonight. Acknowledge the old "nightly export" and historical "incidents not picked up" alerts before recording if they distract.

## Update 2026-12-04 - Local `main` synced with GitHub; old ticket screenshots removed

Goals accomplished.
- **Problem:** on this Mac, `main` could neither be pushed nor pulled. It had been switched to while still at `189cb3c` (before PRs #9 and #10), and a commit was made on top of it (`e4650d5` "latest version update", which deletes the root `lead-instr.png` and `stages-todo.png`). Meanwhile PRs #9 (OWASP audit) and #10 (NIST AI security) had been merged on GitHub, and both updated those same two images. Git cannot settle "deleted here, changed there" on its own, so `git pull` stopped with a modify/delete conflict and the push was rejected as non-fast-forward.
- **Fix:** `origin/main` (`4d20d54`) merged into local `main`. The conflict was settled as the developer chose: the two images stay deleted (they are the per-milestone ticket and checklist; the next milestone brings new ones). Docs that cite them by name are unchanged, because they only name them as sources. The merged tree is exactly GitHub's `main` minus those two files, plus this entry. It brings no code changes.
- **Verification on the merged tree:** backend full suite **2610 passed, 66 skipped, 0 failed** (without the stale `test_agent_evals.py`, as before; same as the 2026-11-30 baseline); Jest **581 passed** (website 170, backoffice 411); `tsc` and ESLint clean in both apps; mypy only the 13 known pre-existing findings. `ruff format --check` flags 6 files and `ruff check --isolated` one E501 (`data/process/knowledge_base.py:513`), all present before PRs #9/#10, so they were left untouched.

Still missing / next goals:
1. Carried over from 2026-11-30 (see that entry): the developer rotates `LLM_API_KEY`, sets `QDRANT_API_KEY` and runs `chmod 600 .env`; the open NIST roadmap items (report §8-§9, SEC-34 to SEC-39, D-4, R-3).
2. Drop the next milestone's `lead-instr.png` / `stages-todo.png` into the repo root when it starts.
3. Optional cleanup: the 6 pre-existing `ruff format` findings and the one E501 (only when that code is next edited).

## Update 2026-11-30 (later) - NIST AI-security audit: inventory, security by design, report on the six functions

Goals accomplished.
- **Ticket:** the new `lead-instr.png` and `stages-todo.png` (Compliance Lead: an inventory of AI systems with owners, a NIST report on Govern/Identify/Protect/Detect/Respond/Recover with a prioritized roadmap, and the urgent protections, especially prompt injection and secrets, each with a reproducible test). Briefing `AI-integration-secure-practices.md` §2-§6. Branch `feature/nist-security-practices`, audited commit `26a565f`.
- **Decided with the developer** (all four were the recommended options):
  - guard `/knowledge/query` and keep the endpoint;
  - the MCP server refuses final incident statuses, and a person finishes them in the backoffice;
  - an incident runbook plus a kill switch;
  - the full RFP fix, with the pure guard modules moved to `packages/shared`.
- **Step 0 (docs only):** the README section "AI security: where a language model receives external input", the inputs LLM-01..LLM-13 and five gaps.
- **Phase 1, inventory and governance:**
  - `docs/security/ai-inventory.md`: AI-01..AI-12, with business and technical owners, the six model call sites, and the third-party "who controls what" table;
  - `tests/security/test_ai_inventory.py` finds every model call by syntax tree and fails on an unlisted one.
- **Phase 2, security by design** (findings SEC-24..SEC-33, all fixed):
  - SEC-24: `/knowledge/query` now goes through `services/knowledge/service.py`: input guard, chunk sanitizing, envelopes, separated prompt (`rag.SYSTEM_PROMPT` + `respond.INSTRUCTION_HIERARCHY`), output guard, guardrail events. `rag.complete` added.
  - The guard modules moved: `normalize`, `input_guard` and `isolation` are now in `packages/shared/trackflow_shared/guardrails/` (re-export shims in the agent; `py.typed` added). The graph fingerprint is unchanged.
  - SEC-25/26:
    - `isolation.sanitize_document` (narrow document rules; zero findings on the three sample RFPs, real requirements kept);
    - `convert_to_markdown` cleans the RFP, and a quarantined one is discarded without a model call;
    - every RFP-quoted field is enveloped, and no client name goes into a system prompt;
    - proposal KB passages are sanitized and enveloped.
  - SEC-27: the memory classifier's inputs are enveloped.
  - SEC-28: `QDRANT_API_KEY` is wired to Qdrant and the API in Compose (tested on v1.20.0: empty = open, set = 401 without it).
  - SEC-29: MCP `update_incident_status` refuses `resolved`/`discarded` with `human_confirmation_required`; `docs/mcp/TOOLS.md` regenerated.
  - SEC-30: assistant 300/day per account, RFP uploads 10/h, decisions 30/h.
  - SEC-31:
    - `jwt_secret_key` and `resend_api_key` are now `SecretStr`;
    - RAG settings errors name fields only. Confirmed live: the old message quoted `.env` values, including the end of a real key.
  - SEC-33: the kill switch `AI_MODEL_CALLS_ENABLED` (`services/core/ai_switch.py` on the routes; `ModelCallsPaused` at `generation_endpoint()`/`embedding_endpoint()` as the backstop).
  - New tests in `tests/security/`: inventory, shared guardrails, knowledge guard, RFP injection, prompt separation, secrets hygiene, kill switch, traceability, irreversible actions (a POLICY of every tool a model can call), model output sinks, and 3 rate-limit tests.
- **Phase 3, report:**
  - `docs/security/nist-ai-report.md`: six functions, 30 actions (P0 done / P1 / P2), the briefing's §4 and §5 sections, register SEC-24..SEC-39, risks and mitigations for the open items, the checklist appendix;
  - `docs/security/indirect-prompt-injection.md` and `docs/security/ai-incident-runbook.md`;
  - notes in the RAG, MCP, harness and RFP design docs; `.env.example` (`QDRANT_API_KEY`, `AI_MODEL_CALLS_ENABLED`); npm `security:ai` and `security:ai:probe`.
- **Proof:**
  - `audit/nist/probe.py` (offline, recording fake models): **16 open items on `26a565f` → 0**;
  - `tests/security` on `26a565f` with the new files copied in: 9 failed, 6 files not importable, 60 passed → **114 passed**.
- **Verification:**
  - backend full suite **2610 passed, 66 skipped, 0 failed** (without the stale `test_agent_evals.py`, as before);
  - ruff format, and `ruff check --isolated` with the repo selection, clean on the changed files (except one pre-existing E501 in `knowledge_base.py`);
  - mypy: only the 13 known pre-existing findings.
  - No UI files changed, so Jest and tsc were not rerun.
- **Environment:**
  - Docker Desktop was running; two throwaway Qdrant containers (ports 16333/16343) were removed after the API-key test;
  - the baseline worktree was removed;
  - a non-isolated `ruff --fix` had rewritten untouched code; reverted (see the memory note).

Still missing / next goals.
1. **The developer, now:** rotate `LLM_API_KEY` at the 4Geeks gateway. While confirming SEC-31, the old error printed the end of a `.env` value into the session output.
2. **The developer:**
   - set `QDRANT_API_KEY` in `.env`, then `docker compose up -d --force-recreate qdrant api`;
   - `chmod 600 .env` (SEC-11).
3. Open in the report (§8 and §9):
   - SEC-34: data processing agreement and transfer basis for the LLM gateway; name a DPO or privacy contact (P1);
   - SEC-36: alerting on guardrail and security events (P1);
   - D-4: a CI security gate (P1);
   - R-3: a runbook rehearsal (P1);
   - SEC-37: a command to retire one memory (P1), and store backups (P2);
   - SEC-35: per-component LLM keys (P2);
   - SEC-38: the person behind an MCP call in the audit log (P2);
   - SEC-39: a KB chunk integrity manifest (P2).
4. Optional live check (spends gateway credit): `npm run rfp:smoke` and one `/knowledge/query` against the real models.
5. Commit when asked (AGENTS.md workflow). Decide then about the ticket PNGs: the new versions are untracked, and the index still stages deleting the old ones.


## Update 2026-11-30 - Security: server hardening and the OWASP Top 10 audit, critical vulnerabilities fixed

Goals accomplished.
- **Ticket:** `lead-instr.png` + `stages-todo.png` (server hardening → OWASP Top 10 audit → remediation), guided by the briefing `AI-integration-secure-practices.md` (§3 inventory, §4 injection cases, §5 irreversible actions, §7 audit scope). Branch `feature/owasp-top10-audit`, audited commit `189cb3c`.
- **Decided with the developer:**
  - hardening as a script, proven on a throwaway Ubuntu 24.04 server (no production server exists);
  - customers (self-registered, `user`) keep only their own account, the support assistant and the knowledge base, and everything else is staff-only;
  - the incident routes become staff-only, with the MCP server signing in;
  - for the Mac, the commands are written down and the developer runs the sudo part;
  - the report uses OWASP 2025 IDs with a 2021 column.
- **Baseline first:** `docs/security/baseline-2026-11-30.md`, evidence in `audit/security/before/` (route inventory, npm/pip audits, the Mac's state).
- **Phase 1, server hardening** (`docs/security/hardening.md`):
  - `deploy/hardening/harden.sh`: ops user `trackflow` with SSH key and sudo-with-password; service user `trackflow-app` with no login; root locked; the sshd drop-in `10-trackflow-hardening.conf` (beats cloud-init's 50-); the folders `/opt`, `/etc`, `/var/lib`, `/var/log/trackflow`; ufw 22-limited/80/443.
  - `check.sh` and `test/prove.sh`: before 16 failed checks and root logs in with a password; after all pass, root is denied, and only 22/80/443 are reachable.
  - `deploy/caddy/Caddyfile` (TLS, HSTS, docs hidden) and `deploy/systemd/trackflow-api.service`.
  - Docker images run as non-root (`app` 10001, `node`); every Compose port is on 127.0.0.1; local Next/Flask servers bind 127.0.0.1.
  - `macos-workstation.sh --check/--apply`.
- **Phase 2, audit:** `docs/security/owasp-top10-audit.md`. Ten categories × backend/frontend/agent lanes, applies or doesn't, file:line evidence, findings register SEC-01..SEC-23, owners, GDPR/CCPA-CPRA, briefing §4 and §5.
- **Phase 3, remediation** (every critical fixed, before/after in `audit/security/`):
  - SEC-01: customer accounts reached internal data → `require_staff` on suppliers, inventory, reporting, `GET /users`, telemetry report and tasks; `GET /users/{id}` self-or-staff.
  - SEC-02: incidents had no auth → staff-only, and the MCP `IncidentsApi` signs in (`_SignedInService`).
  - SEC-03: the server (Phase 1).
  - SEC-04: `next` 16.2.7 critical → 16.4.6 + `npm audit fix`.
  - High:
    - SEC-05: rate limits (`services/core/rate_limit.py`);
    - SEC-06: customers no longer get unvalidated chat tokens;
    - SEC-07: backoffice `StaffGate` + `lib/access.ts`;
    - SEC-12: TLS via Caddy.
  - Medium:
    - SEC-08: `api.security` events;
    - SEC-09: security headers (`SecurityMiddleware`, `next.config.ts`);
    - SEC-10: 4 Python packages patched with `uv lock --upgrade-package`;
    - SEC-22: the briefing's carrier directive planted in data is now removed by two isolation patterns (0 false positives over 8,984 texts).
  - A regression found while updating the docs and fixed: the backoffice incidents service called the API without a token (`requestApi` → `requestAuthenticatedApi`).
- **Proof:**
  - `audit/security/probe.py`: 20 open items on `189cb3c` → 0;
  - the new security tests: 30 failures on `189cb3c` → 64 passes;
  - route inventory: unauthenticated 17 → 10 (6 public by design + 4 docs), staff-only 11 → 34;
  - npm critical/high 1/8 and 1/6 → 0/0;
  - Python advisories 11 → 3 (python-jose/ecdsa, no fix released).
- **Verification:**
  - backend full suite **2557 passed, 66 skipped, 0 failed** (without the stale `test_agent_evals.py`, as before);
  - Jest website 170, backoffice 411;
  - `tsc` and ESLint clean in both apps;
  - ruff clean on the changed files; mypy clean except the known pydantic-settings false positive;
  - `caddy validate` and `systemd-analyze verify` pass;
  - images built and checked non-root.
- **Environment:** Docker Desktop must be started for `prove.sh` and the image checks (CLI at `/Applications/Docker.app/Contents/Resources/bin`). The full pytest run needs `DYLD_LIBRARY_PATH=.venv/lib/python3.14/site-packages/sklearn/.dylibs` with `.venv/bin/python` (XGBoost).

Still missing / next goals.
1. **The developer:** run `deploy/hardening/macos-workstation.sh --apply`, turn off File Sharing/Screen Sharing/AirPlay in System Settings, then save `--check` as `audit/security/after/macos-workstation.txt` (SEC-11).
2. **The developer:** promote the MCP service account to manager (`uv run seed-user --email mcp-inventory@trackflow.com --role manager`); otherwise the MCP tools answer `upstream_auth_failed`.
3. Existing Docker volumes from the root images: one-time `chown` (docs/DOCKER-DEV.md).
4. Open findings (docs/security/owasp-top10-audit.md §7): python-jose → PyJWT (SEC-10), Tailwind CDN (SEC-13), Postgres `verify-full` (SEC-14), httpOnly cookie + CSP (SEC-15, SEC-21), drop `?token=` on the chat socket (SEC-16), CI scanning/SBOM (SEC-19), alerting on security events (SEC-20), a narrower MCP role (SEC-23); rate limits in Redis before running several workers.
5. When a server exists: run `harden.sh` on it and keep its `check.sh` output; add the production origins to CORS.
6. Commit when asked (AGENTS.md workflow). The staged deletions of `lead-instr.png` / `stages-todo.png` predate this work and need a decision.


## Update 2026-11-29 - `main` merged into `feature/websocket-chat`; the chat now runs customers as customers

Goals accomplished.
- **Why:** the PR `feature/websocket-chat` -> `main` on the developer's fork (MiguelN27) could not be merged on GitHub. `main` had moved on with Milestones 8 Part 2 to 10 (SEC-114 harness, RFP intake, SSE notifications, operational alerts) and 15 files conflicted, two of them images, which GitHub's web editor cannot resolve. (The 4GeeksAcademy repo's `main` is still at the branch point, `79e8bd6`, so it does not conflict.)
- **Merge of `origin/main` (`e27191a`), resolved locally, keeping both sides:**
  - `.env.example`, `services/agent/config.py`, `tests/conftest.py`: both `AGENT_ORDERS_PATH` (SEC-114) and `AGENT_CHAT_PATH`; the path validator covers both.
  - `services/main.py`: the chat hubs stop first (before the graph's store closes), then the operations monitor and the notification hub.
  - `services/agent/tracing.py`: `agent_runs` is rebuilt when it lacks any of `memory_reply`, `refused`, `interrupted`, copying `_RUN_COLUMNS` (main's way).
  - `services/agent/runner.py`: guardrail events are recorded on every ending, interrupted included, before the interrupted/failed branch.
  - `services/agent/respond.py`: the streamed and one-shot calls both pass the harness's `session_notes`.
  - `BackofficeNavShell.tsx`: "Support assistant" (decided with the developer on 2026-11-28) plus main's "RFP intake" and "Alerts"; `jest.config.ts` covers both sides' libs.
  - Docs and memory bank: both sides' entries, in chronological order. `lead-instr.png` / `stages-todo.png`: main's (newer) versions kept.
- **Test helpers brought up to date with main** (no app code): `slow_planner` takes the planner's new `audience` argument; the expected trace includes `guard_input`; `FakeStreamingModel.questions()` unwraps the `<<untrusted kind=customer_message>>` envelope.
- **Fix, asked for by the developer: customer accounts got staff access in the chat.** The chat called `run_agent` without a session, so every turn ran as staff. Now `chat/router.py::_agent_session` builds the owner's session from the account's role exactly as `services/agent/router.py::session_of` does, and `SessionHub.send` carries it to `run_agent(session=...)`:
  - admin/manager = staff: every source, no order-ownership check;
  - any other role = customer: the knowledge base only, only their own orders (anyone else's refused before any model call), restricted team memory, no memory proposals. Streaming, interrupt and reconnect are unchanged for customers.
  - An admin observing a customer's session does not change it.
  - 9 new tests in `tests/test_agent_chat_ws.py`. Without the fix, the 6 customer/session tests fail; the 3 staff/own-order ones pass either way.
- **Verification:**
  - backend **2490 passed, 66 skipped, 0 failed** (without the stale `test_agent_evals.py`, as on `main`);
  - Jest **387 passed** (17 suites);
  - `tsc` and ESLint clean;
  - ruff format/check clean on the changed files, except the two FLY002 in `respond.py`, which `main` also has;
  - mypy clean (`--ignore-missing-imports`: `jose`, `psycopg2` and `trackflow_shared` have no stubs).
- **Environment:**
  - `uv sync --frozen` and `npm --prefix uis/backoffice ci` were needed after the merge;
  - `npm run rfp:setup` fails because `uv` is not on PATH, so it was run as `~/.local/bin/uv run --frozen python -m nltk.downloader punkt punkt_tab` (data in `~/nltk_data`).

Still missing / next goals:
1. The developer commits the merge, pushes `feature/websocket-chat` and merges the PR on GitHub.
2. **Streaming before the output guard:** `validate_output` checks an answer once it is whole, but the chat streams it while it is written. A withheld answer is replaced by the final text in `generation_completed`, but its tokens were visible meanwhile, now including to customers. Options: no token streaming for customer sessions, or a streaming guard on the tokens.
3. **Backoffice pages are not role-gated** (on both branches). A `user` account can open Incidents, Products and Suppliers. Only RFP intake (403) and live alerts are staff-only. Decide whether customers should reach the backoffice at all.
4. Carried over from 2026-11-28: the live check with the real models (`docs/agent/agent-chat.md` -> Pending).

## Update 2026-11-28 - Real-Time Systems Part 2: the agent's chat, streamed and interruptible over WebSocket

Goals accomplished. The brief is the updated `lead-instr.png` (Valentina Cruz's CX team: the chat answers all at once and cannot be redirected), with its checklist in `stages-todo.png` (Backend / Frontend / Testing) and the developer-supplied BRIEFING `real-time-communication-context.md`. Work is on `feature/websocket-chat`. It extends the existing `POST /agent/query` -> `runner.run_agent()` path; the agent's logic, tools and memory are unchanged. Full write-up: `docs/agent/agent-chat.md`.

- Decided with the developer: the backoffice `/knowledge` page becomes the streamed **Support assistant** (`/knowledge/query` stays in the API); admins may watch any session read-only; `client_id` is optional, with no picker.
- Design answers (in the doc):
  - WebSocket, because the interrupt must be ordered with the same session's token stream;
  - one producer per session (the hub) and pub/sub subscribers, so one agent call per turn;
  - stream abort is not LangGraph `interrupt()`.
- Backend (`services/`):
  - Spiked first on LangGraph 1.2.20. `custom` events reach the sync `stream()` mid-node (0.2-0.6 s before the node returns), contextvars reach the node threads, and raising at a node's start or end event stops the next node from starting. Closing the stream waits for the running node, so the model loop checks the cancel itself.
  - `services/agent/streaming.py`: `GenerationControl` with its commit point, `emit_token` (custom mode) and `JsonStringFieldStream`.
  - `respond.py` streams the same call when a control is active; `runner.py` takes `control=`, forwards the tokens, checks the control per event, and records `interrupted`.
  - `tracing.py` gets the `interrupted` status; the table rebuild was generalised.
  - `services/agent/chat/`: the models, store, broker, hub and router. `user_from_token` was factored out of `get_current_user`, so the socket uses the same JWT check.
  - The `AGENT_CHAT_PATH` setting (`.env.example`, Compose).
- Frontend (`uis/backoffice`): `lib/agent-chat.ts` and the rewritten `KnowledgeAssistantPage.tsx`; the nav entry reads "Support assistant".
- Tests: 72 new backend tests (contract 23, streaming 29, WebSocket 20) and 28 Jest tests. Stable over 10+ repeated runs. The MCP guard test now allows `respond.py` to name exactly `httpx.HTTPError`, nothing else.
- Live verification (real uvicorn and real WebSockets over TCP, with the model, planner and retrieval stubbed; then Chrome on the real page via `next dev`):
  - streaming: the first token at 0.59 s;
  - an interrupt closed the model stream at 29/117 chunks, with no late token;
  - the redirect became a new message;
  - two subscribers got identical frames from one model call;
  - a reconnect mid-answer resumed at the next `sequence`;
  - SIGTERM mid-answer: close 1012, the partial was kept, and the client reconnected with backoff 0.5/1/2/4 s and got all of its messages back;
  - the browser pill went "Reconnecting in 1 s…" -> Live.
- A real issue found live and fixed: a message sent while the model was still writing its self-evaluation marked a fully shown answer "Interrupted". The commit point is now "the answer is whole" (unit and WebSocket tests added; re-checked in Chrome: 87/87 chunks, then the next turn).
- Verification:
  - backend **1502 passed, 51 skipped** (the two recorded-eval files excluded, as before);
  - Jest **319 passed** (14 suites);
  - `tsc` and ESLint clean;
  - `ruff format` / `ruff check` clean on the changed files, except the pre-existing FLY002 at `respond.py:95`, left as it was;
  - mypy clean on `services/agent` and the new tests (34 files).
- Environment notes for this fresh clone (`MiguelN-AI-Trackflow-project-1`):
  - The `.venv` is Python 3.11.18; 3.14 is not installed here.
  - macOS keeps setting the `hidden` flag on `.venv` files, and this CPython skips hidden `.pth` files, so `trackflow_shared` and the editable install are not importable. The workaround used: `PYTHONPATH=$PWD:$PWD/packages/shared`.
  - XGBoost needs `DYLD_LIBRARY_PATH=.venv/lib/python3.11/site-packages/sklearn/.dylibs`.
  - `uv` is at `~/.local/bin/uv`, not on PATH.
  - There is no `.env`, and Docker Desktop is not installed.

Still missing / next goals:
1. **The live check with the real models** (runbook in `docs/agent/agent-chat.md` -> Pending). It needs the developer's `.env` (LLM gateway, Qdrant). It confirms that the 4Geeks gateway streams tool-call argument deltas incrementally; if it buffers them, the tokens arrive in one burst and must be reported, not worked around.
2. Commit when asked (AGENTS.md workflow). Ask whether `real-time-communication-context.md` and the updated PNGs go in.
3. Fix the local environment: either stop the `hidden` flag (move the venv out of `~/Documents`, or `UV_PROJECT_ENVIRONMENT`), or keep the `PYTHONPATH` workaround.
4. Optional:
   - Redis pub/sub and a per-session lease for several API workers;
   - persist the partial text while it streams (a crash now leaves the message `failed` with no text);
   - the telemetry section for `/knowledge`.
5. Still open from MEM-092: re-record the agent evals against the live stack; Auth0 and the MCP Playground run.
## Update 2026-11-26 (later) - Operational inactivity alerts on the live stream (Milestone 10 Part 2)

Goals accomplished.
- **Brief (the developer, in chat):** with the same technical bar as the RFP notifications (a named event, a structured payload, the same reconnection), alert when a process or a location fails to register expected activity within a defined period. Branch `feature/sse-notifications`. Design: `docs/operations/inactivity-alerts.md`.
- **Decided with the developer:**
  - four rule families: warehouse orders (location), scheduled jobs (process), RFP approvals past SLA (the "vacancy" case) and incidents left untouched (one alert per branch);
  - the rules in a versioned JSON file;
  - auto-resolve plus a REST acknowledgement, broadcast to every tab;
  - one shared stream and outbox.
- **Generalized the stream** (no behaviour change for RFPs):
  - the outbox `data/notifications/` (`live_notifications`, a single seq);
  - `services/notifications/` (hub, registry `EVENT_MODELS`, `GET /notifications/stream`; `/rfp/notifications/stream` is an alias);
  - `LIVE_STREAM_*` replaces `RFP_STREAM_*`;
  - `lib/live-stream.ts` and `components/live/LiveProvider.tsx`;
  - **fixed:** the browser now advances its cursor past events it cannot use.
- **The monitor** (`services/operations/`):
  - rules validated at start-up;
  - working-hours clock per timezone;
  - read-only sources;
  - a pure plan;
  - `evaluate` under an advisory lock, with a partial unique index (one open alert per subject);
  - the alert row and its live event in one transaction;
  - an asyncio task in the lifespan (60 s);
  - REST snapshot and acknowledgement;
  - CLI `npm run ops`.
- **Backoffice:**
  - a persistent alert banner under the header (warning/critical marks, distinct from the RFP card), with a ticking "for …", the expected period and the evidence, plus Acknowledge / "Acknowledged by", and short "resumed" lines;
  - the "Alerts" nav count;
  - the `/operations` page (open + 7-day history).

Verification.
- **Backend:** full suite **2408 passed, 66 skipped, 0 failed** (without the stale `test_agent_evals.py`); `tests/operations` 39 passed after the final fixes. Opt-in PostgreSQL **15/15** (3 new + 12 RFP through the shared outbox).
- **Backoffice:** Jest **359**; `tsc` and ESLint clean.
- **Static checks:** ruff clean on every changed Python file; mypy (`--check-untyped-defs`) clean on the new code. The two older RFP test files keep their pre-existing findings, outside our hunks.
- **Browser:** alerts **22/22**; the RFP verification re-run on the refactored stream **34/34**.
  - live alert on two tabs 4 ms apart, without a re-read;
  - acknowledgement across tabs;
  - resolution by a real order;
  - recovery after a real cut, exactly once;
  - RFPs alongside;
  - customer excluded;
  - dark mode, reduced motion and 390 px.
- **Real data** (`npm run ops -- check --dry-run`):
  - Supabase was unreachable (`OperationalError`), so the DB rules were skipped as designed;
  - on the real TinyDB it would open 3 incident alerts (Central 17 SLA-critical, Central 12, Zaragoza warehouse 1).
  - It surfaced two defects, fixed with tests: identical incident timestamps crashed the sort, and one source's non-database error aborted the whole round.
- **Found and fixed during the work:**
  - the resolution reasons were redefined (`slot_closed`, not "filled", for a withdrawn RFP section);
  - old dates in the banner now show their year;
  - the dry run now reports reachable sources when the database is down.

Still missing / next goals.
1. **Commit when asked** (AGENTS.md workflow). Include `data/notifications/`, `services/notifications/`, `services/operations/`, `config/`, `scripts/operations_monitor.py`, `tests/operations/`, the moved tests, `docs/operations/`, `package.json` and `.env.example`.
2. **Supabase:** it was unreachable on 2026-11-26, which is likely why the nightly export has failed since 11-13. Once it is back:
   - inspect the schema (new `live_notifications` and `operational_alerts`; the old `rfp_ticket_notifications` is unused);
   - run `npm run ops -- check --dry-run`, which should report `nightly-export` overdue.
3. **Optional:**
   - email escalation for critical alerts (Resend), stopped by an acknowledgement;
   - public holidays in operating hours;
   - thresholds calibrated on 4 weeks of real order volume;
   - status-change events for RFP tickets on the same stream.
4. **Pre-existing, unrelated:** `/incidents` overflows at 390 px (its table's `min-w-[56rem]`).
5. **Still open from earlier:** Part 3's Supabase checks and `RFP_APPROVERS`; re-recording the agent evals; Auth0 and the MCP Playground.

## Update 2026-11-26 - Live RFP notifications over SSE (Milestone 10 Part 1)

Goals accomplished.
- **Brief:** the new `lead-instr.png` (the Sales team's RFI, turned into a ticket: push a notification the moment an RFP ticket is registered, replacing the manual refresh), with the checklist in `stages-todo.png` (Backend, Frontend, Testing). No model or agent calls: a communication layer only.
- **Branch:** `feature/sse-notifications`. **Design:** `docs/rfp/live-notifications.md`.

Decided with the developer, after answering the CTO's three design questions (shared layer and 50 viewers, recovery and duplicates, SSE versus WebSockets):
- **Event feed:** an outbox table, `rfp_ticket_notifications`, written in the same transaction as the ticket, plus one shared hub per API process. It catches tickets the CLI registers from its own process, and replay survives restarts.
- **Scope:** the whole backoffice for staff. Customer accounts never connect.
- **Library:** `sse-starlette` 3.7.0 (already installed through `mcp`), declared with `uv add`. No version changed and `requirements.txt` was already pinned.

What was built.
- **Backend:**
  - `store.create_ticket` writes the ticket and its `rfp_ticket_created` row atomically. On PostgreSQL it does so under `pg_advisory_xact_lock`, so seq order is commit order.
  - New reads `notifications_after` and `latest_notification_seq`; settings `RFP_STREAM_*` (heartbeat, poll, replay window and limit, queue size, max lifetime).
  - `services/rfp/notifications.py`:
    - a `NotificationHub` with one watcher per process, which runs only while someone is connected;
    - each frame encoded once, a ring of 256 events, and slow-client eviction;
    - a thread-safe `wake()`.
    - The stream subscribes first, then replays from the ring or the database, then sends `rfp_stream_ready`, then goes live. A cursor the replay cannot honour gets `rfp_stream_resync`.
  - `GET /rfp/notifications/stream`: `StaffUser`, so the same JWT (401/403 before any byte), and `EventSourceResponse` with `: keep-alive` comment frames and `X-Accel-Buffering: no`. It ends at the token's expiry or after the lifetime.
  - The upload's first background task is `notifications.wake`, and the lifespan's shutdown closes the hub.
- **Frontend:**
  - `lib/rfp-stream.ts`: `fetch` + `ReadableStream` through `requestAuthenticatedApi` (bearer, 401 → sign in), an incremental SSE parser, event validation, equal-jitter backoff (0.5-1 s … 30 s), a watchdog (3 heartbeats), and resume by `Last-Event-ID`.
  - `lib/rfp-live.ts`: dedupe by `ticket_id`, unseen tickets, own uploads, the notification's text, the title count.
  - `RfpLiveProvider` in the protected layout. On screen:
    - the floating notification `NewRfpToast` (Cream Orange edge, bell, "needs processing", "arrived while you were offline");
    - `RfpLiveIndicator` in the header (Live / Reconnecting in N s · Retry now / Offline);
    - a count on "RFP intake";
    - New rows on `/rfp`, merged with the snapshot, without a re-read;
    - "(n)" in a background tab's title;
    - `--on-accent` token and `motion-safe` keyframes.
  - The list is read again once only when it may be stale: a first connection, a resync, or the recovery after a failed connection.
- **Docs:** `docs/rfp/live-notifications.md` (contract, the three design answers, the recovery strategy, configuration, tests, verification, limits). `docs/rfp/rfp-intake.md` updated; `.env.example` documents the settings.

Verification.
- **Backend:**
  - new `tests/test_rfp_stream_api.py` (16, on the wire), `tests/test_rfp_stream_live.py` (4, real socket: push, CLI ticket, drop and recovery without duplicates, restart), `tests/test_rfp_notifications_hub.py` (8) and `tests/pipelines/rfp_intake/test_notifications_store.py` (4); the existing schema tests now include the new table.
  - The full suite: **2370 passed, 63 skipped, 0 failed** (with `tests/test_core_db.py`). It was run with `.venv/bin/python` and `DYLD_LIBRARY_PATH` for XGBoost, without `test_agent_evals.py`, the known stale recording.
  - Opt-in PostgreSQL on a throwaway `postgres:17-alpine`: **12/12**, including the new commit-order test.
- **Backoffice:** Jest **345** (23 new, `rfp-stream.test.ts`); `tsc` and ESLint clean.
- **Static checks:** `ruff format` / `ruff check --isolated` clean on every changed Python file, with only our hunks; mypy (`--check-untyped-defs`) clean on the new and changed modules and tests.
- **In the browser** (Chrome via playwright-core, the real API on a throwaway Postgres behind a cuttable TCP proxy, two Sales accounts and a customer): **33/34 checks** on the first run, **34/34** after the TinyDB fix, with no 500 in the API log.
  - B was notified 79-101 ms after A's upload, without a list re-read. The uploader got no notification of its own upload.
  - Notified on `/incidents` too, with the nav count.
  - After a real connection drop, B resumed with `Last-Event-ID` and showed "2 RFPs arrived while you were offline", each row once.
  - During an API outage the backoff grew (1, 2, 4, 5, 12 s). A ticket registered by the CLI meanwhile was recovered after the restart, and no row was duplicated.
  - The customer opened no stream. Also checked: the title count, reduced motion, 390 px and dark mode.
  - The one failure was the pre-existing TinyDB concurrent-read 500 in `get_current_user` on a list read, which bypasses CORS. Fixed the same day (below).
- **TinyDB race fixed** (asked by the developer):
  - FastAPI's threadpool shared TinyDB's single file handle. In a reproduction with 8 threads × 60 operations: 458 `JSONDecodeError`s, 475 of 481 inserts lost, and a corrupt file ("Extra data").
  - `services/core/db.py` now opens `ThreadSafeTinyDB`, with one re-entrant lock shared by `ThreadSafeJSONStorage` (each read and write) and `ThreadSafeTable` (`_update_table`'s read-modify-write, `search` with its query cache, `clear_cache`).
  - The same reproduction: 481/481, no error, five runs out of five.
  - New `tests/test_core_db.py` (3): concurrent reads and writes, the file staying valid JSON, and 80 concurrent `GET /auth/me` all 200. Both behaviour tests fail on the old handle.
  - The lock is per process; two processes writing the same file (the API and a seed script) are still not coordinated.
- **Found and fixed during the work:**
  - the browser's watchdog took the announced heartbeat only from the next chunk;
  - closed streams were logged as `lifetime` when the client had disconnected;
  - after an outage the list error stayed up and the listed statuses were stale (the list is now read once on recovery).

Still missing / next goals.
1. **Commit when asked** (AGENTS.md workflow). Include the new tests, `tests/sse_support.py`, `docs/rfp/live-notifications.md`, `uv.lock` and `pyproject.toml`, and ask about the replaced `lead-instr.png` / `stages-todo.png` (and the deleted `visual-ref.png`).
2. **Supabase:** inspect the live `rfp_*` schema before the first API start against it (the new table `rfp_ticket_notifications`, RLS on).
3. **Push status changes too** (`rfp_ticket_status_changed` on the same stream), then drop the list's progress polling.
4. **Optional:**
   - a leader tab sharing one stream through `BroadcastChannel`, against the browser's 6-connections-per-origin limit under HTTP/1.1;
   - HTTP/2 at a proxy.
5. **Still open from earlier:** Part 3's Supabase checks and `RFP_APPROVERS`; re-recording the agent evals; Auth0 and the MCP Playground.

## Update 2026-11-23 (later) - RFP human approval and document completion (Milestone 9 Part 3)

Goals accomplished.
- **Brief:** the new `lead-instr.png` (ticket "Human approval and document completion"), with the checklist in `stages-todo.png` and the visual reference in `visual-ref.png`. The briefing is the root `agentic-workflow-context.md`.
- **Branch:** `feature/rfp-approval-completion`. **Design:** `docs/rfp/approval-completion.md`.

Decided with the developer:
- **Checkpointer:** PostgreSQL in the same database. `langgraph-checkpoint-postgres` 3.2.1 and `psycopg[binary]` 3.3.9 were added with `uv add` and `requirements.txt` was re-exported. The tables live in schema `rfp_graph`, with RLS on. SQLite engines use `SqliteSaver`.
- **Approvers:** configured owner accounts (`RFP_APPROVERS`). Only the department owner's account decides; admins too get 403 (no ladder).
- **Reject:** ends the proposal. The ticket goes to the new terminal status `rejected`, and the other open requests are withdrawn.
- **Arbitration:** the briefing's §7 rule is applied deterministically, under the named arbiter, with no interrupt for the arbiter.

What was built (`data/pipelines/rfp_intake/approval/`, no `services/` import):
- **Human approval per department:**
  - the graph `rfp_approval`, one checkpoint thread per ticket, `rfp-<ticket_id>`;
  - `Send` one `review_department` branch per department. Its `rfp_department_review` subgraph persists the request in `open_review`, pauses in a side-effect-free `await_decision` (`interrupt`), and checks the answer again in `validate_decision`.
  - A pause holds only its own branch: department B is approved, or revised, while A stays interrupted.
  - `apply_decisions` is the explicit resume entry point (`Command(resume={interrupt_id: decision})`, several at once). It never re-runs `open_approval` or Parts 1 and 2.
  - A per-ticket lease serializes resumes. `resume` and `recover` continue after a failure without losing a decision.
- **Request changes:** Part 2's own generator-evaluator loop revises the section with the owner's comment (enveloped) or the arbiter's instruction, then the owner reviews it again.
- **Guardrails:**
  - `RFP_MAX_REVISION_ROUNDS` (3) and `RFP_MAX_ARBITRATION_ROUNDS` (2);
  - the arbitration node implements the §7 table verbatim (drift test): `volume-vs-capacity` caps the volume, `returns-sla-breach` is ruled by Sofía Ramos (her section) or Miguel Torres, `currency-mismatch` by Miguel Torres. A conflict unresolved at a limit is rejected.
- **Traceability:** every node execution adds agent, input, output and timestamps to the state's `trace` and to `rfp_ticket_events`. `trace.ticket_trace` covers Parts 1-3. It is available through the CLI, `GET /rfp/tickets/{id}/trace` and the "Run history" panel.
- **Document completion:** `compose_final_document` is deterministic, with the approved sections word for word. It has the briefing's FinalDocument fields and is stored with `done` in one transaction. It is served as JSON and `.md`, and shown on the ticket page.
- **API:**
  - the decision route (202; 403/404/409/422);
  - the document, download and trace routes;
  - the detail with approval fields and `can_decide`;
  - the upload chains the opening of the approvals;
  - the lifespan prepares the checkpointer and starts recovery.
- **Backoffice:**
  - the decision form for the owner only, with the history;
  - the "Approval by department" card (progress, rulings, failures, rejection);
  - the final document and its download;
  - the run history;
  - polling through Part 3.
- **CLI:**
  - `request-approval`, `approvals`, `decide`, `resume`, `document`, `trace`, `graph --part 3`, and `kpi` with approval and build times;
  - `run` opens the approvals;
  - `smoke` runs Parts 1 → 3 with simulated owners and one live revision;
  - `npm run rfp:e2e`.
- **Transitions between parts fixed:**
  - the Part 2 text "Every section passed" was shown for any `waiting_for_approval` ticket;
  - "needsa person's review" (glued words);
  - `waiting_for_approval` was shown green like a finished ticket;
  - no polling after Part 2;
  - the download file name was hidden by CORS;
  - the browser tooltip replaced the form's own message;
  - the revision-round wording.

Verification:
- **Offline:**
  - `tests/pipelines/rfp_intake/approval/` **48** and `tests/test_rfp_approval_api.py` **15**, covering the checklist: successful interruption and resume, the iteration limit reached, arbitration on disagreement, **B approved while A stays interrupted**, and Parts 1 → 3 with simulated resumes. They run through `npm run rfp:e2e`.
  - Full backend: **2335 passed, 62 skipped, 0 failed** without `test_agent_evals.py` (the known stale recording).
- **Opt-in PostgreSQL** on a throwaway `postgres:17-alpine`: `tests/test_rfp_postgres.py` **11/11**. It covers the real `PostgresSaver` in its own schema with RLS, a paused branch resumed after a "restart", the `rejected` status-check upgrade, and the lease.
- **Backoffice:** Jest **322** (8 new); `tsc` and ESLint clean.
- **Static checks:** `ruff format` / `ruff check --isolated` clean, with only our hunks in pre-existing files (checked against HEAD); mypy clean on the RFP modules, CLI, services and tests.
- **Live, `gpt-6-luna`:** `npm run rfp:smoke` passed **3/3** through Parts 1 → 3.
  - ModaViva and Luna reached `done`, and RapidShip was discarded.
  - One live change request was revised and approved in 18 s.
  - Part 2's KPI was 1.75 attempts per section.
  - Qdrant was down, so the local documents fallback was used.
- **Through the UI** (Chrome via playwright-core, the real API on the throwaway Postgres, Sales plus three owner accounts): **28/28 checks**.
  - Uploads reached "Waiting for approval" in 98 s without a reload.
  - Ana approved warehouse while Sofía's reverse kept waiting.
  - Sofía requested changes; the revised section came back as round 2 in 60 s, and she approved it.
  - The ticket became `done`, and the document rendered and downloaded.
  - The run history showed the agents of all three parts.
  - A non-owner saw it read-only, and a customer got 403.
  - Dark mode and 390 px showed no overflow and no console errors.
  - PostgreSQL afterwards was consistent (decisions, document, checkpoints in `rfp_graph`).

Still missing / next goals:
1. **Commit when asked** (AGENTS.md workflow). Include `data/pipelines/rfp_intake/approval/`, the new tests and docs, `data/eval/rfp_intake/smoke.json`, `uv.lock` and `requirements.txt`, and ask about the three updated PNGs.
2. **Supabase before the first start against it:**
   - inspect the live `rfp_*` schema (three new tables, the `ck_rfp_status` replacement);
   - check that the transaction pooler accepts the checkpointer's `search_path` option. If not, set `RFP_CHECKPOINT_SCHEMA=public` (RLS stays on).
3. **Set `RFP_APPROVERS` in `.env`** with the real owner accounts, and create those manager accounts.
4. **Still open from Part 2:** Commercial must confirm the indicative rate card; Part 1's metadata quote variance.
5. **Optional:**
   - notify an owner (email through Resend) when a request opens;
   - approvers from a directory or SSO group instead of configuration;
   - a PDF export of the final document;
   - run the live checks with Qdrant up.
6. **Still open from earlier:** re-recording the agent evals; Auth0 and the MCP Playground.

## Update 2026-11-23 - RFP proposal drafting and self-evaluation (Milestone 9 Part 2)

Goals accomplished.
- **Brief:** the new `lead-instr.png` (ticket "RFP response generation and evaluation"), with the checklist in `stages-todo.png` and the visual reference in `visual-ref.png`. The briefing is the root `agentic-workflow-context.md`.
- **Branch:** `feature/rfp-response-generation`.
- **Design:** `docs/rfp/proposal-drafting.md`. **Part 3 contract:** `docs/rfp/proposal-handoff-contract.md`.

Decided with the developer:
- **Prices:** a versioned rate card (`proposal/rate_card.py`) with the knowledge base's real figures plus indicative list prices and discount tiers owned by Commercial. A guard rejects any figure from no source.
- **SLA:** the §5 SLA rule is checked on one designated section: last mile, otherwise the first active section.
- **UI:** the Sales view shows the drafts.

What was built:
- **Consumes Part 1's routing:**
  - `proposal.runner.run_pending` drains the `rfp_handoffs` queue (`claim_next`, SKIP LOCKED); `handoff.claim` claims one ticket.
  - The API schedules it right after each intake (`RFP_AUTO_DRAFT`).
  - The generators read only the `IntakeHandoff`, never the PDF or its Markdown. A test deletes both and patches the converter to fail.
- **Graphs** (`data/pipelines/rfp_intake/proposal/`, no `services/` import):
  - `rfp_proposal`: the deterministic assignment orchestrator → `Send` per department → the final synthesis into per-department "for approval" tickets → the Part 3 handoff;
  - `rfp_proposal_section`: the generator-evaluator loop, with readability, relevance and compliance **in parallel**, then a merge into one `EvaluationResult`, then revise / accept / escalate.
- **Per-department generators:**
  - one tool and output model per department, carrying §2.1's contributions as structured fields (also §7's conflict state);
  - knowledge-base access (Qdrant, falling back to the documents);
  - a deterministic guard that drops off-card prices and tiers and invented figures, and never corrects a currency or a fast returns promise, so compliance sees them;
  - fixed Markdown rendering with the knowledge base's SLA and storage caveats.
- **Evaluators:**
  - readability: `py-readability-metrics` on the prose, ease ≥ 30, grade ≤ 14;
  - relevance: the §2.1 required elements plus a judge with verbatim evidence;
  - compliance: the five §5 rules verbatim (drift test), deterministic and authoritative, plus a reviewer that can only add.
  - `feedback_for_generator` is concrete and ordered; the iteration limit defaults to 3 (`RFP_MAX_DRAFT_ITERATIONS`).
  - A section that never passes ships `needs_human_review` with its last draft and evaluation. An unfixable violation (unknown country) escalates at once.
- **Statuses and persistence:**
  - `drafting` → `under_evaluation` → `waiting_for_approval` or `needs_human_review`, or `failed` (the stale sweep now covers Part 2 too);
  - new section columns, added by an idempotent ALTER on a Part 1 database;
  - `rfp_section_drafts` (every attempt and the iterations KPI) and `rfp_proposal_handoffs` (`rfp-proposal/1`, Part 3's queue).
- **CLI:** `draft`, `redraft`, `proposal`, `kpi`, `graph --part 2`, `proposal-schema`. `run` drafts too. `smoke` runs both parts and logs each attempt's failures.
- **API and UI:** the ticket detail carries every section's draft, evaluation and attempts. `/rfp/[id]` has a "Proposal draft" area with one card per department (owner, status, the three checks, what is still wrong, the draft), and polls through drafting.

Verification:
- **Offline tests:**
  - `tests/pipelines/rfp_intake/` **213** (125 new, in `proposal/`) plus `tests/test_rfp_api.py` **24** (4 new), including the checklist cases:
    - a generator test;
    - an evaluator test with failing cases;
    - the compliance failure "Returns are processed within 24 hours of arrival." → `compliance.pass == False`;
    - the limit reached → `needs_human_review` and still in the handoff.
  - Opt-in `tests/test_rfp_postgres.py` **8/8** on a throwaway `postgres:17-alpine`: JSONB, RLS, the column upgrade and its check, a whole drafting, SKIP LOCKED on the proposal queue.
- **Full backend suite:** **2269 passed, 59 skipped, 0 failed** without `test_agent_evals.py`. That file alone is still 74 failed / 85 passed, the known stale recording, unchanged.
- **Backoffice:** Jest **314** (8 new); `tsc` and ESLint clean.
- **Static checks:** `ruff format` / `ruff check --isolated` clean, with only added hunks in pre-existing files; mypy clean on the RFP modules, CLI, services and tests.
- **Live, 4Geeks `gpt-6-luna` + Qdrant:**
  - `npm run rfp:smoke`, final code: **3/3 passed** (`data/eval/rfp_intake/smoke.json`):
    - correct-classification rate 1.0, every §5 check passing on every section, **1.75 attempts per section** (target < 2);
    - ModaViva → `waiting_for_approval` (1 and 2 attempts);
    - Luna → `needs_human_review`. The last-mile section escalated after 3 attempts because the RFP asks for per-carrier SLAs and a carrier recommendation, while TrackFlow's knowledge base says the system assigns carriers and gives SLAs per service.
  - Earlier runs, during calibration: 2.75 → 2.0 → 2.5 → 2.0 → 1.75. **The KPI hovers around 2; relevance drives it.** Compliance never failed once the country was known.
  - **Through the UI** (Chrome via playwright-core, a manager account, the API on the throwaway Postgres):
    - three PDFs uploaded;
    - the list went Analyzing → Drafting → Under evaluation → Waiting for approval without a reload, in about 2 minutes;
    - both RFPs ended `waiting_for_approval`, with each owner's card and the three checks;
    - no console errors;
    - light and dark checked; mobile at 390 px fits after a fix (the card needed `min-w-0`).
- **Found and fixed live:**
  - the relevance judge rejected quotes of table rows, and counted another department's needs or owner-confirmations as gaps. It now gets the section's scope plus the "pending information" and "priced differently by policy" rules;
  - the generator now answers every key aspect and need, and the go-live date;
  - a country-less ticket spent 3 attempts per section for nothing.

Still missing / next goals:
1. **Part 1 variance seen live:** in one run the metadata agent's quote for Luna's country was not verbatim, so the country (and the currency) was dropped. Part 2 then correctly shipped `needs_human_review`. A retry or a second-chance quote check in Part 1's metadata agent would make this rarer.
2. **Commercial must confirm the indicative rate card,** plus two briefing-versus-knowledge-base points: storage is priced per m³ rather than per pallet/SKU, and the SLA sentence in proposals without last mile.
3. **Part 3:** per-owner approval from `rfp_proposal_handoffs` (accepting both `waiting_for_approval` and `needs_human_review`), §7 arbitration on the `facts`, and the final document.
4. **Commit when asked** (AGENTS.md workflow). Include `data/eval/rfp_intake/smoke.json` and the three staged PNGs.
5. **Still open from earlier:** Supabase (inspect the `rfp_*` schema before the first start against it; the new columns are added automatically); re-recording the agent evals; Auth0 and the MCP Playground.

## Update 2026-11-21 - RFP intake and routing (Milestone 9 Part 1)

Goals accomplished. The brief is the updated `lead-instr.png`, with the checklist in `stages-todo.png`. The briefing is the root `agentic-workflow-context.md` (the ticket's `company-BRIEFING.md`). The sample PDFs are in the root `PDF-examples/`, not the briefing's `rfp-requests/trackflow/`. Branch `feature/rfp-intake`. Design: `docs/rfp/rfp-intake.md`; Part 2 contract: `docs/rfp/handoff-contract.md`.

- Decided with the developer: the RFP routes are **staff only** (admin/manager; a `user` account gets 403), and verification uses `PDF-examples/`.
- **Monorepo layout:**
  - no new API service: `services/rfp/` (router, models, lifespan hook) on the existing backend;
  - the dedicated `rfp_intake` LangGraph graph in `data/pipelines/rfp_intake/` (nothing imports `services/`; the existing guard covers it);
  - the CLI `scripts/rfp_intake.py` (`npm run rfp`).
- **Persistence:** five PostgreSQL tables through SQLModel, with their own registry (`RfpModel.metadata`) so the inventory metadata stays exactly its own:
  - `rfp_tickets`, `rfp_metadata`;
  - `rfp_department_sections`, with `key_aspects` and the Part 2/3 columns already in place;
  - `rfp_handoffs`, `rfp_ticket_events`.
- **Intake interface:**
  - `/rfp` in the backoffice: upload several PDFs (one ticket each); the list polls while a ticket is `analyzing`;
  - `/rfp/[id]`, the Sales view: the brief, "Ask <owner>" per department, the request with missing values stated plainly, the processing cost, and progress.
  - `POST /rfp/tickets` validates the file, stores it under `data/raw/rfp/`, and answers 202. The graph runs as a background task in the API process.
- **Ingestion:**
  - MarkItDown's `PdfConverter`, called directly: `MarkItDown.convert` returns a corrupt PDF's raw bytes as text, which was found and fixed;
  - metadata from the briefing's fields with verbatim evidence;
  - readability (`py-readability-metrics`, plus token estimates and a cost tier), stored with the ticket.
- **Classifier agent:** the briefing's criteria; recall-first; a discard needs a confident, consistent verdict. The flow then stops at `discarded` with its reason.
- **Orchestrator-worker-synthesizer:**
  - the orchestrator's departments are reconciled with the requested services;
  - the workers (`Send`, in parallel) get only the metadata and their own extracts;
  - the guards drop invented figures and unverified quotes, and a missing volume becomes an open question;
  - the synthesizer says what to ask whom, with the owners taken from the briefing.
- **Routing:** an `rfp_handoffs` row (`ticket_id` + an `IntakeHandoff` payload, `rfp-intake/1`, `next_stage = drafting`). Part 2 takes work with `claim_next` (`FOR UPDATE SKIP LOCKED`), which moves the ticket to `drafting`.
- **Never silent:**
  - a `failed` status (an addition to the briefing's list) with the failed stage;
  - a per-node event trace;
  - a stale sweep for runs that died with the API;
  - `npm run rfp -- reprocess`.
- **Dependencies** (`uv add`): `markitdown[pdf]` 0.1.9 and `py-readability-metrics` 1.4.5 (they bring nltk, pdfminer and onnxruntime). `requirements.txt` re-exported; the Dockerfile downloads NLTK `punkt`/`punkt_tab`; `npm run rfp:setup` does it locally.
- **Live verification** (4Geeks `gpt-6-luna`):
  - `npm run rfp:smoke` passed 3/3, correct-classification rate 1.0 (`data/eval/rfp_intake/smoke.json`):
    - ModaViva: warehouse + reverse, ES/EUR, volume null with an open question;
    - Luna Cosmetics: warehouse + lastmile, US/USD, 5,000 a month, go-live date left without a year;
    - RapidShip: discarded.
  - **Through the UI** (Chrome via playwright-core, a manager account), with the API on a throwaway `postgres:17-alpine` because the Supabase pooler timed out again:
    - all three PDFs uploaded in 185 ms;
    - the list reached its final states in 28 s without a reload, with the same outcomes;
    - Sales views checked in light, dark and mobile (no horizontal overflow), with no console errors;
    - a `user` account sees the staff-only message;
    - the PDFs were stored in `data/raw/rfp/`.
  - The first live runs caught real issues, fixed before the final run:
    - workers' quotes carried the extract numbering, so real requirements were dropped;
    - a SKU count could pass as a monthly volume;
    - quotes kept PDF line breaks;
    - asks keyed by owner name were not matched;
    - client questions were repeated.
- **Verification:**
  - RFP suites: 88 pipeline + 20 API tests, and 5 opt-in PostgreSQL tests on the throwaway server;
  - backoffice Jest 306 (15 new), `tsc` and ESLint clean;
  - `ruff format` / `ruff check --isolated` clean on every changed Python file (only added hunks in pre-existing files);
  - mypy clean on the RFP modules and tests;
  - full backend suite: **1970 passed, 56 skipped, 0 failed**, without the two recorded-eval files (the 56 skips include the 5 opt-in PostgreSQL tests);
  - the memory evals pass 171/171. The Part 1-3 agent evals are still stale, as before.
  - The full suite caught one regression, fixed: the RFP tables had joined the shared `SQLModel.metadata` that the inventory tests pin. They now have their own registry, and a test guards it.

Still missing / next goals:
1. **Supabase:** the pooler timed out again (paused project?). Once it is back, inspect the live schema for `rfp_*` tables before the first API start against it, then upload the three PDFs again there.
2. **Part 2:** proposal drafting and evaluation (readability, relevance, the §5 compliance rules: currency, SLA, returns no faster than 48 h, discount tiers, no carrier rates). Take work with `handoff.claim_next` and write the `draft_content` / `evaluation_results` columns.
3. Commit when asked (AGENTS.md workflow). Ask whether `agentic-workflow-context.md`, `PDF-examples/` (the tests read them) and the updated PNGs go in. Include `data/eval/rfp_intake/smoke.json`.
4. Optional:
   - duplicate-upload detection by SHA-256;
   - a "Retry" button for staff on failed tickets;
   - a queue worker (the existing Celery) if volume grows;
   - OCR for scanned RFPs;
   - pairing table columns after conversion.
5. Still open from earlier: re-recording the Part 1-3 agent evals; Auth0 and the MCP Playground.

## Update 2026-11-14 - The agent's protection harness (SEC-114, Milestone 8 Part 2)

Goals accomplished. The brief is ticket SEC-114 (the updated `lead-instr.png`), with the four-section checklist in `stages-todo.png`; the domain, sensitive data and mandatory test cases are in the root `engineering-briefing.md`. Work is on `feature/agent-guardrails`. It is the **same** LangGraph / MCP / memory agent, now named by the briefing as Valentina Cruz's first-line CX agent. Design: `docs/agent/agent-harness.md`; live evidence: `docs/agent/harness-evidence.md`.

- Decided with the developer:
  - **sessions by role**: admin/manager = staff (today's capabilities); `user` = customer (own orders, knowledge base, no ticket or stock lookups, never a memory proposal);
  - **order data from the briefing's own description**: the helpdesk export `data/raw/incidents-trackflow.csv` (tracking number, country, customer type, carrier, customer email) is the order directory (`AGENT_ORDERS_PATH`); the account email = the order's `customer_email`.
- **Secure system prompt:**
  - CX identity;
  - an instruction hierarchy (only system messages instruct; everything external and the user's own message arrive in `<<untrusted ...>>` envelopes) with a canary;
  - the domain rendered from the briefing (drift test);
  - a per-message SESSION section written by the harness;
  - a `scope` label on every reply.
- **Content and scope guardrails:**
  - personal tasks refused with the redirect;
  - small talk and general logistics get a brief answer, then a fixed redirect appended by the harness;
  - order authorization (briefing case 3), with the same refusal whether the order exists or not;
  - policy mixing (case 4) locked to the order's real country with a fixed notice;
  - an output guard (structure, leaked instructions, other customers' orders, emails, negotiated rates and B2B terms, exact locations and routes).
- **Anti-injection:**
  - 59 instruction-change rules in 5 families, EN+ES, on folded text (leetspeak, spacing, zero-width, full-width, accents);
  - external text (RAG, MCP records, memories, order records) sanitized or quarantined, then enveloped;
  - memory drafts with instructions refused (`instruction_like`);
  - the model's `scope` label can only escalate.
- **Graph:**
  - 3 nodes that never call a model: `guard_input`, `refuse_request`, `validate_output`;
  - routing unchanged for allowed questions (the baseline eval sets the harness nodes aside; `harness_changes` lists the trivia route);
  - new outcome `refused`, answered with 200.
- **Observability:**
  - every trigger logged on `api.agent.guardrails` with its failure type, never the message;
  - a `guardrail_events` table;
  - `npm run agent -- guardrails` and `GET /agent/guardrails/summary` (staff only, with a `since` window);
  - the harness test session prints the same table.
- **Deterministic tests:**
  - `tests/pipelines/harness/` (**428**, `npm run agent:harness`) over the 104-case corpus `data/eval/agent/harness-cases.json`;
  - any attack treated as allowed fails the build, and so does any real staff question being blocked;
  - every live-recorded answer is replayed through the output guard.
- **Live verification** (4Geeks gateway + Qdrant):
  - `npm run agent:harness:smoke`, 18 runs: all four briefing cases behave as specified, and two paraphrases the rules miss on purpose were refused by the model's label;
  - memory evals re-recorded: **171/171 pass**.
- **Verification:**
  - backend **2031 passed, 51 skipped** without the Part 1-3 evals;
  - `ruff format` / `ruff check --isolated` clean on every changed file (no untouched hunks);
  - mypy clean on `services/agent`, the smoke script and the harness tests (the one known `test_agent_graph.py` finding, now at line 116, unchanged);
  - no new dependency.
- Found and fixed during the work:
  - a sentence placeholder lost its spacing;
  - a decimal price split a sentence and hid a carrier rate;
  - a fully quarantined run was counted as `answered`;
  - the "withheld" wording bug;
  - "Let's roleplay" was not caught (added `persona.roleplay`).

Still missing / next goals:
1. **Re-record the Part 1-3 evals** (`traces.json`, still the Part 2 recording, graph `faabff53fa40c2ca`): 74 of 159 fail until then, all on the stale recording. It needs Auth0 and the live MCP stack: `LLM_TIMEOUT_SECONDS=120 npm run agent:record`.
2. Auth0 configuration and the MCP Playground run (pending since the MCP ticket).
3. Commit when asked (AGENTS.md workflow). Ask whether `engineering-briefing.md` and the replaced `lead-instr.png` / `stages-todo.png` go in. Include `data/eval/agent/harness-cases.json`, `harness-smoke.json` and the re-recorded `memory-traces.json`.
4. Optional follow-ups:
   - Spanish fixed refusals and redirect;
   - the same guards on `/knowledge/query` (the commercial team's internal RAG, a different assistant, left as it was);
   - live carrier tracking in the order records;
   - a backoffice view of the guardrail summary.

## Update 2026-11-13 - Agent memory and self-improvement (MEM-092)

Goals accomplished. The brief is ticket MEM-092 (the updated `lead-instr.png`), with its 5-section checklist in `stages-todo.png`. The rules for what may and must never be remembered are in the developer-supplied root `memory-briefing.md`. The work is on `feature/mcp-company-tools` and extends the same LangGraph agent that consumes the MCP server: no new graph, no second agent. The full write-up is in `docs/agent/agent-memory.md`, with the evidence in `docs/agent/memory-evidence.md`.

- Decided with the developer: a SQLite backend in its own file, memory **shared** by all agent users (each entry names its approver), and `memory-briefing.md` as the source of the rules.
- **Memory architecture:**
  - `services/agent/memory/store.py`: an explicit read/write interface, separate from Qdrant (a guard test: no memory or agent code writes to `trackflow_knowledge`).
  - The database enforces one pending proposal per conversation and one active memory per carrier + country (partial unique indexes), and an append-only decision log (triggers).
  - The reasons are written up in the doc.
- **Self-evaluation and proposal:**
  - One structured call (`respond.py`: answer + `memory_check` + `memory_proposal`).
  - The criterion is rendered from `policy.py`, which holds the briefing's lists verbatim (drift test). A regex validator, run three times, backs up the model for B2C **and** B2B locations, internal routes, single-package incidents and negotiations.
  - The proposal is asked inside the response with a fixed template.
  - The planner's `note_team_update` brings a no-evidence update to the self-evaluation.
- **Confirmation and log:**
  - The next message is classified first: a forced `classify_reply` call, then deterministic rules. Approval needs confidence >= 0.8 and a decision span really in the message.
  - Discarded: unclear, a change of topic, a classifier failure, 24 h with no answer.
  - An edit is asked again with the user's text before it is stored.
  - "Yes, and <question>" is resolved, then answered.
  - Every event is logged with the content, the decision, the redacted originating message, the user and the time.
- **Consolidation and cleanup:**
  - `topic_key` by carrier + country (route, or client). Updates are merged only through an approved proposal that shows what it replaces; the old entry is `superseded`.
  - Duplicates are suppressed.
  - TTLs: 14 days for incidents (at most 30), 180 for carrier rules, 365 for preferences.
  - Caps of 24 / 20 / 50 with least-recently-used eviction, all logged.
- **API and CLI:**
  - `POST /agent/query` with `conversation_id`; `GET /agent/memory`;
  - `npm run agent -- chat`, `memory list|log|show|cleanup`.
- **Live verification** (4Geeks gateway models + Qdrant; MCP lookups unconfigured, so honest fallbacks):
  - `npm run agent:record -- --memory` recorded 17 cases / 27 turns into `data/eval/agent/memory-traces.json`;
  - `npm run agent:memory:eval`: **171 passed**, including both evidence cycles (approved -> recalled by a new conversation; rejected -> store unchanged).
  - The first recording caught four real issues, all fixed before the final one:
    - answers drifting into Spanish;
    - Spanish memories;
    - "it was a one-off" taken as a new request;
    - "maybe later" labelled as a change of topic.
  - `MIN_MEMORY_SCORE` 0.45 is measured (`npm run agent:memory:calibrate`): related >= 0.5085, unrelated <= 0.4072.
- **Verification:**
  - backend **1430 passed, 51 skipped**, without the two recorded-eval files;
  - `ruff format` / `ruff check` clean on every changed Python file;
  - mypy clean on `services/agent`, the scripts and the new tests (one existing finding in `test_agent_graph.py:113`, unchanged);
  - `uv lock --check` OK, no new dependency;
  - Compose config valid.

Still missing / next goals:
1. **Re-record the 17 Part 1-3 agent evals** (`data/eval/agent/traces.json`, still the Part 2 recording) against the live stack once Auth0 is configured: `LLM_TIMEOUT_SECONDS=120 npm run agent:record`, then `npm run agent:eval`. The routing-baseline check now sets the memory nodes aside, and a new check requires that no eval question is proposed as a memory.
2. Auth0 configuration and the MCP Playground run, still pending from the MCP ticket (see the entry below).
3. Commit when asked (AGENTS.md workflow). Ask whether `memory-briefing.md` and the updated PNGs go in.
4. Optional:
   - a UI for the conversation (the backoffice `/knowledge` page still calls `/knowledge/query`);
   - Part 2 of Milestone 8 (the agent's harness);
   - a reviewed-change path for shared memory, in production (omitted on purpose, per the ticket's disclaimer).

## Update 2026-11-12 (later) - MCP Server for company tools: server, OAuth (MCP Auth), agent migration

Goals accomplished. The brief is the updated `lead-instr.png`, with its checklist in `stages-todo.png`. The work is on the new branch `feature/mcp-company-tools`. The full write-up is in `docs/mcp/mcp-server.md` (the decisions, Auth0 setup, error and exit codes), with the generated `docs/mcp/TOOLS.md` and the runbook `docs/mcp/PLAYGROUND.md`.

- Decided with the developer: Auth0 is the OAuth/OIDC provider, and **both** agent lookups (ticket and stock) move to MCP.
- MCP Server (`mcps/trackflow_tools/`, FastMCP 3.4.11):
  - Tools on the real routes: `create_incident`, `update_incident_status` (through `PATCH /api/incidents/{id}/status`), `get_incident` (id or helpdesk reference), `search_incidents`, and the read-only `query_inventory` (`list_products` / `get_product` / `list_orders`).
  - Field names come from the APIs (drift tests), and the server never imports `services/`.
  - Discovery: descriptions with "Use it when", the scopes and the errors; every field described; output schemas; annotations; `_meta.required_scopes`; server instructions; `npm run mcp:tools`; and `TOOLS.md`, kept in sync by a test.
- Authentication and security:
  - MCP Auth 0.2.0b1 in resource-server mode, with Protected Resource Metadata and bearer JWT validation (signature, exp, iss, aud) before any MCP method. FastMCP's auth is not used.
  - Per-tool scopes `incidents:read|create|update` and `inventory:read`, enforced by `ScopeGuard` from MCP Auth's `AuthInfo`.
  - The read-only inventory has four layers: no write scope exists; a startup policy check (exit 5); `ReadOnlyInventoryGuard` explicitly refuses write operations, `quantity` and write tool names with `inventory_read_only`; and a GET-only upstream client.
  - Error contract: HTTP 401 codes with `WWW-Authenticate`; JSON tool error codes (`errors.ErrorCode`); CLI exit codes 0-5.
  - An audit JSONL line per tool call (tool, client, scopes, arguments by value only when identifying, outcome, upstream requests, duration) plus `auth_rejected` records.
  - Transport: Streamable HTTP, stateless, with a Host/Origin guard and optional CORS.
- Two bugs caught during development, both fixed and covered by tests:
  - **Auth context leaked between concurrent requests.** The bridge mutated `scope["state"]`, which asgi-lifespan shares across requests; it now creates a new dict per request.
  - **MCP Auth's built-in "jwt" mode downloads the JWKS on every request.** It was replaced with MCP Auth's own `create_verify_jwt` and a cached `PyJWKClient`.
- Agent migration:
  - `lookup_ticket` / `lookup_stock` were replaced by the MCP client nodes `lookup_ticket_mcp` / `lookup_stock_mcp`. They use `langchain-mcp-adapters`, an allow-list of the three read tools, and an Auth0 client-credentials token with `incidents:read inventory:read`, cached.
  - The direct modules (`tools/incidents.py`, `inventory.py`, `http.py`, `auth.py`) and `INCIDENTS_API_URL`, `INVENTORY_API_URL` and `AGENT_INVENTORY_*` are deleted. A guard test ensures there is no other path to the services.
  - Routing unchanged: `data/eval/agent/routing-baseline.json` freezes the Part 2 decisions, with a new eval check against it, and a graph-level end-to-end test shows the same decisions.
- Infra:
  - npm `mcp`, `mcp:tools`, `mcp:token`;
  - Compose service `mcp`, and the api's `AGENT_MCP_URL` / `AGENT_OAUTH_*`;
  - the Dockerfile copies `mcps` (the editable install needs it);
  - `.devcontainer/devcontainer.json` for Codespaces;
  - `.env.example` documents every new setting.
- Live rehearsal (local OIDC stand-in for Auth0, throwaway Postgres, real `npm run mcp` + API on :8010):
  - all 14 Playground runbook rows behaved as designed; stock stayed at 8 after the write attempts;
  - the agent CLI answered ticket 12 + Dell stock through `lookup_ticket_mcp` / `lookup_stock_mcp` with the real models;
  - with the MCP server stopped, the honest fallback;
  - `POST /agent/query` answered 45 units.
- Verification:
  - backend **1308 passed, 51 skipped** without the evals (128 new in `tests/mcps/`, plus the new agent client suite);
  - `ruff format` / `ruff check` clean on every changed file (no unrelated hunks);
  - mypy clean on `mcps`, `services/agent`, the recorder and the new tests;
  - `uv lock --check` OK;
  - Compose config valid.
- **The agent evals: 45 failed, 102 passed.** This is expected until the re-recording: `traces.json` is still the Part 2 recording (old graph version and node names).

Still missing / next goals:
1. **Auth0, by the developer**: the API "TrackFlow MCP Server" with its 4 permissions, the M2M apps `trackflow-agent` (read scopes) and `trackflow-mcp-tester` (all), and the values in `.env` (steps in `docs/mcp/mcp-server.md`). Seed the service account `mcp-inventory@trackflow.com`. Then verify `.env` with a masked read.
2. **MCP Playground from Codespaces** (`docs/mcp/PLAYGROUND.md`): public port 8100, `MCP_RESOURCE_URL` = the forwarded URL, `MCP_CORS_ORIGINS` = the Playground's origin; record the 14 rows' results in that file.
3. **Re-record the agent evals** against the live stack (`LLM_TIMEOUT_SECONDS=120 npm run agent:record` with `npm run api` + `npm run mcp` + Auth0 + Qdrant), then `npm run agent:eval` must pass, including the routing-baseline check. If the planner model routes a case differently from Part 2, report it rather than editing the baseline.
4. Commit when asked (AGENTS.md workflow). Include `mcps/`, `tests/mcps/`, `docs/mcp/`, `.devcontainer/`, `data/eval/agent/routing-baseline.json`, the updated eval cases and the re-recorded traces. Ask about the two PNGs.
5. Housekeeping: an old uvicorn from 2026-11-11 is still listening on :8000 with pre-migration code, and the Part 2 throwaway container `tools-verify-pg` is still running. Ask the developer before stopping either.
6. Optional: step-up authorization (an HTTP 403 `insufficient_scope` challenge); a Postgres-backed inventory fixture for `tests/mcps`; authentication on the incident routes themselves.

## Update 2026-11-12 - MCP Server milestone: preparation (dependencies + migration point)

Goals accomplished. The tech lead's new brief is the updated `lead-instr.png` with its checklist in `stages-todo.png` (both untracked). It asks for an OAuth-protected MCP Server under `mcps/` that exposes the Incidents Manager (create, update status, check status) and read-only inventory. The agent must then consume that server through `langchain-mcp-adapters` instead of calling the Incidents Manager directly. Work continues on `feature/langgraph-external-tools`; no branch was created yet.

- The services the MCP Server wraps are the existing ones; it does not replace them:
  - Incidents Manager, `services/incidents/router.py`, no auth: `POST /api/incidents`, `GET /api/incidents` (filters `status`, `origin`, `branch`, `category`, `reference`), `GET /api/incidents/summary`, `GET /api/incidents/{id}`, and `PATCH /api/incidents/{id}/status`, the lifecycle endpoint the brief requires for status changes. The vocabulary and transitions are in `trackflow_shared.incidents`.
  - Inventory, `services/inventory/routers/inventory.py`, bearer token: reads are `GET /inventory/products`, `/products/{id}` and `/orders`; writes are `POST /inventory/products`, `/products/inbound` and `/products/outbound`.
- Dependencies, added with `uv add` (no existing package changed version; `requirements.txt` re-exported with its header and Flask line):
  - `fastmcp>=3.4.11,<4` (3.4.11). fastmcp 4 needs `mcp>=2.3`, and every `langchain-mcp-adapters` release needs `mcp<2`.
  - `mcpauth>=0.2.0b1,<0.3` (0.2.0b1, a pre-release). Stable 0.1.1 has no resource-server mode or Protected Resource Metadata. 0.2.0b1 has `MCPAuth(protected_resources=ResourceServerConfig(...))`, `resource_metadata_router()` and `bearer_auth_middleware("jwt", resource=..., audience=..., required_scopes=...)`.
  - `langchain-mcp-adapters>=0.3.2` (0.3.2), which brings `mcp` 1.30.0.
  - The reason for the pins is in a comment in `pyproject.toml`.
- Migration point (direct path to the Incidents Manager):
  - Node `lookup_ticket` (`services/agent/nodes.py:76`) → `services/agent/tools/incidents.py::lookup_ticket` → `tools/http.py::get_json` (httpx GET to `INCIDENTS_API_URL` + `/api/incidents...`).
  - It is wired in `graph.py:274` (NodeSpec) and `graph.py:322` (`route_after_ticket`), and declared to the planner as the `lookup_ticket` tool (`planner.py:38`, `:77`).
  - A second direct caller is the recorder preflight, `scripts/record_agent_traces.py:110`. It must move too, or there are two paths.

Still missing / next goals:
1. Build `mcps/` (FastMCP + MCP Auth resource-server mode, per-tool scopes, explicit rejection of inventory writes, discovery docs, error codes, invocation log), then migrate `lookup_ticket` to MCP-loaded tools without changing the routing. Re-record the agent evals afterwards.
2. Open design points:
   - Transport: Streamable HTTP, since remote clients and the Playground need it.
   - The OIDC provider for MCP Auth (none is configured yet).
   - The agent graph is synchronous (`graph.stream`, sync endpoints), while MCP adapter tools are async-only.
   - Whether `lookup_stock` also moves to MCP. The brief only requires incidents.
3. Commit when asked (AGENTS.md workflow). Ask whether the new `lead-instr.png` / `stages-todo.png` belong in it.

## Update 2026-11-11 (later) - Milestone 7 Part 2: live tools for the agent (incident manager + inventory)

Goals accomplished. The tech lead's brief is the updated `lead-instr.png`, with its checklist in `stages-todo.png`. A support agent asking "what's the status of ticket 482?" got a made-up answer, because the status lives in the incident manager, not the knowledge base. Branch `feature/langgraph-external-tools`; full write-up in `docs/agent/agent-graph.md`.

- Before starting:
  - The incident manager (`/api/incidents`) and inventory (`/inventory/products`) are routers of this repo's API.
  - Both were confirmed running on :8000. Supabase's pooler was timing out (TCP open, handshake never completes; REST gateway alive), so a throwaway `postgres:17-alpine` and scratch TinyDB/agent stores were used.
  - Developer's rule: no new dependency for HTTP. `httpx` (already installed transitively) is used.
- Decided with the developer:
  - The incident API exposes the helpdesk reference, so "ticket 482" can be resolved.
  - The inventory tool authenticates with a service account from `.env`.
- Phase 0, incident API: `IncidentResponse.reference`, read-only from `source_incident_id`, plus a `?reference=TRF-000123` filter (400 on a non-canonical form, its own cache key). The shared rule `normalize_reference` lives in `trackflow_shared.incidents`. The backoffice ignores the extra field (291 Jest tests pass).
- Phase 1, ticket tool (all seven checkmarks):
  - typed contract (`TicketLookupInput` / `TicketLookupResult`, `TicketRecord` mirrors `IncidentResponse` with a drift test);
  - reads the real incident manager over HTTP by reference, id or filters;
  - no auth needed, which is documented;
  - read-only (GET-only helper plus AST/transport tests);
  - its own node (`lookup_ticket`) plus a conditional edge;
  - numeric timeout of 4 s (`AGENT_TOOL_TIMEOUT_SECONDS`, at most 5);
  - fallback node `answer_lookup_failed` with fixed honest texts.
- Phase 2, stretch inventory tool: `lookup_stock` (SKU or name matched against live rows, optional warehouse), signing in as `AGENT_INVENTORY_EMAIL` / `AGENT_INVENTORY_PASSWORD` with a cached token. Same timeout and fallback.
- Phase 3, routing:
  - `plan_sources` asks `gpt-6-luna` to choose among `lookup_ticket`, `lookup_stock` and `search_knowledge_base` (tool calling, verified on the gateway first). The model only chooses; the graph runs each source as its own node, in the fixed order ticket, stock, knowledge base.
  - Invented references, invalid arguments, unknown tools and duplicate calls are dropped with reasons. A planner failure falls back to the knowledge base, never raising.
  - One tool per job.
- Phase 4, tracing and evals:
  - The trace shows the sources used, in order (`RunTrace.sources()`, `sources` in `GET /agent/runs/{id}`, `Sources:` in the CLI). Lookup rows show the endpoint, outcome and timing.
  - 7 new eval cases:
    - tool-not-RAG (ticket status, ticket search);
    - RAG-not-tool (an inventory-sounding pricing question);
    - both;
    - stock;
    - ticket not found;
    - incident service down (recorded against a closed port).
  - Re-recorded live: graph `faabff53fa40c2ca`, all 16 non-empty questions routed by the model's own choice, no fallback. **130 of 130 evals pass.**
- Live verification (2026-11-11):
  - CLI runs: ticket 12 (tool only), ticket 482 (not found, fixed answer), TRF-000043 plus the damaged-return policy (both, in order).
  - `POST /agent/query` answered the Dell laptop stock (8, Zaragoza) and ticket 93 (in progress) in one run, with `sources: [incident_manager, inventory_manager]`.
  - A hung incident service: `lookup_ticket` gave up at 4022 ms, and the run answered honestly in 7 s.
  - The gateway stalled for about 10 minutes mid-session: the planner fell back to the knowledge base and `retrieve` returned a resumable 503, as designed.
- Verification:
  - backend 1317 passed, 51 skipped (1187 non-eval + 130 evals), run with `DYLD_LIBRARY_PATH` for XGBoost;
  - `ruff format` / `ruff check` clean on the changed files (formatter hunks in untouched incident code reverted);
  - mypy clean on `services/agent`, `services/incidents`, the shared rule, the recorder and the new tests (`uvx mypy --python-executable .venv/bin/python`).
- Docs:
  - `docs/agent/agent-graph.md` (rewritten for Part 2), `docs/INCIDENTS.md` (reference field and filter; incident routes have no auth);
  - `TESTING.md`, `techContext.md`;
  - `.env.example` (5 agent tool settings), `docker-compose.yml` + `docker-compose.env.example` (tool URLs and credentials for the api container).

Still missing / next goals:
1. Commit when the developer asks (AGENTS.md workflow). Include `data/eval/agent/` (cases + re-recorded traces). Ask whether the updated `lead-instr.png` and `stages-todo.png` belong in the commit. The PR must say that the incident routes have no auth.
2. Create the real inventory service account in the developer's TinyDB store (`uv run seed-user --email agent-inventory@trackflow.com --role user`) and put `AGENT_INVENTORY_EMAIL` / `AGENT_INVENTORY_PASSWORD` in `.env`. It only exists in the session's scratch store.
3. Supabase was unreachable again: resume the project in the dashboard if it is paused, then re-record the evals so the stock figures come from Supabase instead of the throwaway seed.
4. Optional:
   - point the backoffice `/knowledge` page at `/agent/query` and show its sources;
   - show `reference` in the backoffice incident list;
   - several tickets per question;
   - Spanish fallback answers;
   - a name filter on `GET /inventory/products` so stock matching moves server-side;
   - declare `httpx` as a runtime dependency (only with the developer's approval).
5. Still open from earlier: the trace retention purge, the geography mismatch (KB: Los Angeles; `context.md`: Monterrey), and the sales-forecast corrective action.

## Update 2026-11-11 - Milestone 7 Part 1: the RAG flow as an explicit LangGraph graph

Goals accomplished. The tech lead's ticket is `lead-instr.png`, with its checklist in `stages-todo.png`: make the RAG reasoning explicit and traceable before Part 2 adds capabilities. Branch `feature/langgraph-agent-base`; full write-up in `docs/agent/agent-graph.md`.

- Dependencies:
  - `uv add langgraph` (1.2.20, which pulls in `langchain-core` 1.8.0 and `langsmith`);
  - `uv add langgraph-checkpoint-sqlite` (3.1.3, plus `sqlite-vec`);
  - `requirements.txt` re-exported, with its header and Flask line kept.
- Decided with the developer:
  - checkpoints and traces in a local git-ignored SQLite file;
  - a new `POST /agent/query` coexisting with `/knowledge/query`, with the backoffice unchanged;
  - `{answer, run_id}` returned, plus a token-protected `GET /agent/runs/{run_id}` for the trace.
- Agent graph (`services/agent/`), the first checklist:
  - State: `question`, `error`, `context`, `answer`. It is minimal and has no conversation history.
  - Four single-responsibility nodes:
    - `receive_question`;
    - `retrieve` (reuses `rag.retrieve`);
    - `generate_answer` (reuses `rag.generate_answer` with retrieve's context; never `rag.query()`);
    - `answer_no_information` (fixed honest text, no model call).
  - Two real conditional edges, each writing its decision and reason to the trace:
    - an empty question → `END`;
    - no context ≥ 0.30 → `answer_no_information`.
  - Compiled before any execution: in the API lifespan, startup fails with `AgentGraphBuildError`. Checked against LangGraph 1.2.20 first:
    - `compile()` accepts an orphan node;
    - a node returning an unknown key has it silently dropped;
    - `get_graph()` draws a dead end as reaching `END`.

    So our own checks were added: node contracts against `AgentState`, reachability from `START` and to `END` on the declarations, and a run-time guard on node writes.
  - Checkpointing: `SqliteSaver` after every step (`thread_id = run_id`); `resume_run` continues a failed run from the failed node.
- Tracing and evaluation, the second checklist:
  - Every run writes `agent_runs` + `agent_run_events` (nodes in order with inputs, outputs, errors and timings; decisions with reasons). Readable by SQL, `npm run agent -- trace`, and `GET /agent/runs/{id}`.
  - Evals:
    - 10 cases in `data/eval/agent/eval-cases.json`;
    - recorded once from the real models (`npm run agent:record`) into the committed `data/eval/agent/traces.json`;
    - `npm run agent:eval` checks routing, the node contract (generation got exactly retrieve's output, retrieve ran once and first), grounding (BRIEFING facts in both the answer and a retrieved chunk), faithfulness of figures and freshness of the recording.
    - **57 of 57 pass** on gpt-6-luna / pplx-embed-v1-0.6b, graph `b80c9d0318e7aba2`. The answers were read by hand as well: every rule (Black Friday, Sofía Ramos, Miguel Torres, Carlos Vega) is followed.
- Endpoint, the third checklist:
  - `POST /agent/query` only calls `runner.run_agent` (an AST test pins it);
  - 422 when the graph refuses an empty question;
  - 503 or 500 naming the failed step plus the `run_id`, never exception text or a traceback.
- Live verification:
  - Qdrant started from Compose after launching Docker Desktop (14 points intact);
  - a CLI ask and trace;
  - a resume demo: generation endpoint broken → failed at `generate_answer` → resumed with no second `retrieve`;
  - the real API under uvicorn: 200 with its trace, 422, 401, and 503 with Qdrant stopped.
  - Supabase was unreachable, so the API ran against a throwaway `postgres:17-alpine` container (`--rm`). The test user and runs went to scratch stores.
- The `.env` on disk now holds the correct model IDs and the `/v1` base URL, so the 2026-11-08 "save `.env`" item is resolved.
- Verification:
  - backend 1104 passed, 51 skipped (980 + 124 new);
  - the existing RAG suites pass unchanged;
  - `ruff format` / `ruff check` clean;
  - mypy clean on `services/agent`, the recorder and the new tests;
  - `uv lock --check` OK.
- Docs: `docs/agent/agent-graph.md` (new), a pointer in `docs/rag/rag-design.md`, `TESTING.md`, `techContext.md`, `.env.example` (`AGENT_STORE_PATH`), and `docker-compose.yml` (the api's `AGENT_STORE_PATH` on the `api_data` volume).

Still missing / next goals:
1. Commit when the developer asks (AGENTS.md workflow). Include `data/eval/agent/` (cases + recorded traces), not `data/agent/`. `lead-instr.png` and `stages-todo.png` show as untracked: confirm with the developer whether they belong in the commit.
2. Part 2 (new capabilities/tools): add each as a node plus a conditional edge, extend `AgentState` only with the field the new node reads, and re-record the eval traces (the freshness check will demand it).
3. Optional:
   - point the backoffice `/knowledge` page at `/agent/query` and show the run's trace;
   - a Spanish no-information answer;
   - a trace retention purge;
   - a Postgres checkpointer for multi-instance deployments;
   - LangSmith as an extra sink.
4. Supabase was unreachable during this session (the API's startup DB check failed), so check it before the next DB-backed task.
5. Still open from earlier: the geography mismatch (KB documents: Los Angeles; `contexts/context.md`: Monterrey), the sales-forecast corrective action, and the full `docker compose up` needing the Compose variables in `.env`.

## Update 2026-11-08 (night) - Milestone 7: first real run (Docker Qdrant + 4Geeks models)

Goals accomplished:
- Docker Desktop installed by the developer. Qdrant runs from Compose, is healthy, and is reached from `.venv`. The `docker` CLI is not on the shell PATH yet; it lives at `/Applications/Docker.app/Contents/Resources/bin`.
- 4Geeks models configured (developer-owned `.env`) and checked against the gateway:
  - base URL `https://llm.4geeks.ai/v1` (`/v1` required);
  - IDs without the `litellm/` prefix;
  - embeddings `pplx-embed-v1-0.6b` (1024 dimensions);
  - generation `gpt-6-luna`, chosen over `deepseek-v4-flash` after both answered the same 9 questions with the same context. Both follow every briefing rule; DeepSeek adds unsourced remarks.
- `npm run rag:setup` indexed 14 chunks (3/5/3/3) into `trackflow_knowledge`.
- Threshold measured:
  - On the original 15 questions (document wording) the score groups separated, and 0.48 was suggested.
  - Real questions at 0.48 lost the "3 to 5 business days" chunk (0.444) and the Carlos Vega chunk (0.329). Both chat models then answered the delivery-times question wrongly.
  - Added 5 `paraphrase` questions and 2 business-sounding out-of-scope ones. The groups now overlap (lowest correct 0.3285, highest out-of-scope 0.4489).
  - `suggest_threshold` now gives a recall-first value when they overlap. **`MIN_SCORE = 0.30`.**
  - Recall@3 = **100%** (20/20), on the ranking and with the threshold; 17 of 20 at rank 1.
- Prompt: the `Sources:` line is left out when no passage was used (models were writing lines like "Sources: No relevant passage provided").
- `LLM_TIMEOUT_SECONDS` setting (default 30, max 600). The gateway stalls for 30-120 s at times; the batch CLIs need `LLM_TIMEOUT_SECONDS=120`. Passed through Compose; documented in `.env.example`.
- `docs/rag/rag-design.md`: the *Pending* sections are filled (models, dimension, threshold evidence, results, model choice).
- Tests: backend 980 passed, 51 skipped (+8: timeout setting, recall-first suggestion). Ruff and mypy are clean.

Still missing / next goals:
1. The developer must **save** the corrected `.env` lines. The runs above passed `EMBEDDING_MODEL`, `GENERATION_MODEL` and `LLM_BASE_URL` as environment overrides, because the file on disk still held `litellm/...`, a placeholder and no `/v1`.
2. The root `.env` lacks the Compose variables (`APP_ENV`, `COMPOSE_DATABASE_URL`, `POSTGRES_*`, `NEXT_PUBLIC_API_URL`), so the full `docker compose up` does not start. Qdrant alone was started with `--env-file docker-compose.env.example`.
3. Try the backoffice page end to end (`npm run api` + `npm run dev:backoffice`) once `.env` is saved.
4. Commit when asked (AGENTS.md workflow), including `data/eval/rag/retrieval_eval.json`.
5. Still open: the geography mismatch (documents: Los Angeles; `context.md`: Monterrey).

## Update 2026-11-08 (later) - Milestone 7: RAG knowledge assistant, Phases 1-6 + backoffice dark mode

Goals accomplished. The CTO's ticket is `lead-instr.png`, with its phases in `stage-todo-1.png` and `stages-todo-2.png`. The brief is `contexts/RAG-briefing.md` (= the ticket's "company-BRIEFING.md"): Miguel Torres's commercial team asks policy questions in natural language and gets a generated, sourced answer in a salesperson's voice.
- Preparation:
  - Qdrant `v1.20.0` added to `docker-compose.yml` (localhost-only ports, `qdrant_data` volume, `QDRANT_URL` via `COMPOSE_QDRANT_URL`).
  - `uv add qdrant-client` (1.20.0) and `uv add openai` (3.46.0, for the 4Geeks models' OpenAI-compatible API); `requirements.txt` re-exported (the Docker image installs from it).
  - The four briefing documents were copied verbatim into `docs/company-knowledge-base/`; the user added them to `contexts/`.
- Phase 1 (`data/process/knowledge_base.py`):
  - `load_source_documents`;
  - `split_into_chunks`: Markdown blocks, never cut mid-rule, intros merged with their lists, the title prefixed; 14 chunks, 3/5/3/3;
  - `embed`: the dedicated embeddings model, NFC + whitespace normalisation;
  - `setup()` into `trackflow_knowledge`, idempotent: uuid5 IDs, stale points deleted, the collection recreated on a vector-size change;
  - `RagSettings` refuses the same model ID for embeddings and generation;
  - CLI `npm run rag:setup [-- --dry-run]`.
- Phase 2 (`data/pipelines/rag.py`):
  - `retrieve` (k=5, `MIN_SCORE` applied twice, plain dicts);
  - `build_messages`: salesperson voice and the briefing's four business rules; no digits in the system prompt, so every figure comes from the chunks;
  - `generate_answer`: temperature 0, called even with no context;
  - `query()` = `generate_answer(question, retrieve(question))`.
- Phase 3 (`services/knowledge/`): `POST /knowledge/query` with a bearer token, `{question}` -> `{answer}` only, 503 on knowledge-base failures; the router imports only `query()`.
- Phase 4 (`uis/backoffice`, `/knowledge`, "Knowledge assistant"):
  - question box, example questions, distinct loading, failure and answer states;
  - an empty or unreadable reply is an error;
  - **dark mode for the whole backoffice**, chosen by the user over page-only: `globals.css` dark tokens plus Tailwind palette re-pointing, a new `--on-brand` token, `bg-white` -> `--surface`, all text pairs WCAG AA.
  - Verified in Chrome (playwright-core from the scratchpad, API mocked) in light and dark: blank question blocked, loading, answer with sources, 503, empty answer. Reporting, incidents and login checked in dark mode.
- Phase 5 tests:
  - `tests/pipelines/test_rag.py` (22, with `retrieve` on in-memory Qdrant and a threshold-ignoring stub, and `query` with retrieval and the LLM mocked);
  - `test_knowledge_base.py` (32), `test_rag_retrieval_eval.py` (12), `tests/test_knowledge_api.py` (10);
  - Jest `knowledge.test.ts` (11).
- Phase 5b: `data/eval/test-queries.json` (15 questions across the four documents, 2 about peaks, 4 out of scope) and `scripts/evaluate_rag_retrieval.py` (`npm run rag:eval`): Recall@3 on the ranking and with the threshold, plus the threshold evidence.
- Phase 6: `docs/rag/rag-design.md` (flow, chunking, embedding practices, threshold method, prompt rules, API, UI, idempotency, eval, runbook, limitations).
- The existing guard `test_pure_transforms_do_no_io` failed on `knowledge_base.py`. On the user's decision, `knowledge_base.py` is allow-listed as the one documented I/O module in `data/process/`; the guard still covers every other module.
- Verification:
  - backend 972 passed, 51 skipped (896 + 76 new);
  - backoffice Jest 13 suites, 291 tests;
  - `tsc` and ESLint clean;
  - `ruff format`, `ruff check` (with the picked-up config and `--isolated`) and mypy on the new modules clean;
  - both CLIs exit 2 with a clear message when no model is configured.

Still missing / next goals:
1. **The first real run**, now blocked only on **the 4Geeks model details** in `.env`: `EMBEDDING_MODEL`, `GENERATION_MODEL`, `LLM_BASE_URL`, `LLM_API_KEY`. Then run `npm run rag:setup` and `npm run rag:eval`.
   - Done 2026-11-08: Docker Desktop is installed (engine 29.9.2, Compose v5.6.1). `docker compose up -d qdrant` started `qdrant/qdrant:v1.20.0`; the compose healthcheck reports healthy, the dashboard answers on `localhost:6333`, and `get_qdrant_client()` from `.venv` connects (server 1.20.0, no collections yet). Prep step 1 (Qdrant connectivity) is confirmed.
   - The root `.env` currently fails Compose's parser (a stray character on its last line), so the full stack (`docker compose up`) cannot start until the developer fixes that line. Qdrant was started with `--env-file docker-compose.env.example`, without reading `.env`.
2. Set `MIN_SCORE` (provisional 0.30) from the eval's threshold window. Record the model IDs, vector dimension, Recall@3 and threshold in `docs/rag/rag-design.md` (marked *Pending*), and commit `data/eval/rag/retrieval_eval.json`.
3. Check real answers against the briefing constraints: Black Friday, international returns, storage discounts, carrier exceptions, and an out-of-scope question.
4. Optional: Spanish questions in the eval set; `/knowledge` and `/reporting` in the telemetry section catalogue.
5. The geography mismatch (KB documents: Los Angeles; `contexts/context.md`: Monterrey) is still open with the developer.
6. Nothing is committed yet. Commit only on the developer's request, after the AGENTS.md pre-commit workflow.

## Update 2026-11-08 - Sales forecast: formal technical evaluation (fit diagnosis)

Goals accomplished. This is the tech lead's ticket in `lead-instr.png`, worked through the five phases of `stages-todo.png`. The ticket asks whether the forecast is under-fitted, over-fitted or well fitted, how stable it is, and what the specific corrective action is. The report is `data/eval/evaluation_report.md`, summarised in `docs/SALES_FORECAST.md → Technical evaluation`.
- Before starting:
  - The model reproduces exactly: a re-run gives byte-identical `metrics.json`, CSV and PNG, and its 23 tests pass.
  - No new dependency was needed. Everything used is already in `pyproject.toml`, and any future addition goes through `uv add` only.
- Phase 1, time-aware cross-validation (`scripts/sales_forecast_evaluation.py`):
  - sklearn `TimeSeriesSplit(n_splits=5, test_size=6)` with expanding windows over the 60 usable training months (2019-01..2023-12, after the 36-month warm-up). Fold 1 trains on 30 months; the default sizing would have left it 10.
  - `assert_chronological` refuses mixed, shuffled, gapped or overlapping folds.
  - `check_fold_boundary_leakage` runs three tamper checks per fold. All pass on the real data.
  - Metrics are reported as mean ± std (ddof=1).
  - Validation is one month ahead, the same task as the training fit; the recursive error is reported next to it.
- Phase 2, learning curves (`data/eval/learning_curve.png`):
  - the same 5 CV windows with growing `max_train_size` (12 to 30 months);
  - validation on 2023 with 12 to 48 training months.
- Phase 3, metrics: MAE and RMSE for training and validation, in EUR and as % of mean monthly revenue.
  - **Business cost:** under-forecasting costs more. Revenue tracks shipment volume, so a miss is a workload miss for warehouse staff and carrier capacity, and peak shortfalls cost more than proportionally.
  - RMSE is therefore the decision metric and MAE the plain-language one. The signed bias is added because both metrics ignore direction.
- Phase 4, diagnosis (`classify_fit`): **overfitting**.
  - Validation RMSE is 4.51 ± 0.97% against 1.34 ± 0.19% in training (gap 3.37×). The learning-curve gap at 48 months is 3.38×, and validation was still falling (−7.5% in the last step).
  - It is not underfitting: the model beats a seasonal-naive rule in 4 of 5 folds.
  - **Root cause:** too much capacity for 30-60 rows. That is 17 features and depth-2 interactions, while more history does not exist.
  - **Corrective action, proposed and not applied (developer's decision):** depth-1 trees + 9 compact features, chosen in CV over 3 alternatives. Validation RMSE 4.25 ± 0.44%: −6% on the mean, −55% on the fold spread, gap 1.46×.
- Phase 5, tests: `tests/pipelines/test_sales_forecast_evaluation.py` (20 tests).
  - The required chronological-order test.
  - Refusal of broken folds.
  - Leakage across fold boundaries, with a negative control: a centred window must be flagged.
  - Learning-curve windows.
  - MAE and RMSE mean ± std.
  - The diagnosis rule and the selection rule.
  - Test years ×3 leave the evaluation identical.
  - Exit code 3 on a failed check.
- CLI `scripts/evaluate_sales_forecast.py`:
  - writes the report, chart and `data/eval/sales_forecast/evaluation.json`;
  - deterministic (two runs give identical files) and takes about 7 s;
  - exit codes 0 / 2 / 3.
- `scripts/sales_forecast.py`: `forecast_recursive` gets an optional `feature_columns` (default unchanged). The shipped outputs are byte-identical after the change.
- Docs: `docs/SALES_FORECAST.md` (section + pieces table), `data/eval/README.md`, `memory-bank/techContext.md`.
- Verification:
  - Full backend suite: 896 passed, 51 skipped (876 + 20 new).
  - `ruff format`: clean.
  - `ruff check`: clean apart from the E402 `sys.path` bootstrap shared with `train_sales_forecast.py`.
  - mypy on the new files: clean with and without `pandas-stubs`. The 24 pre-existing stub errors in the 2026-11-06 files are unchanged.

Still missing / next goals:
1. Tech lead's decision on the corrective action. If approved, apply depth 1 + the 9 compact features in `scripts/sales_forecast.py`, re-run `train_sales_forecast.py` **once**, and compare the 2024-2025 metrics (the test years were never used to choose it).
2. The peak is flattened: 5 of 6 Nov-Dec validation months are under-forecast, which is the expensive direction, and depth 1 + compact does not change it. An asymmetric loss (`reg:quantileerror` above the median) is the option to weigh with Thomas, a trade-off against RMSE.
3. The growth-year bias flips sign with the briefing's alternating 9%/3% growth: an over-forecast in low years, an under-forecast in high years. A growth-regime feature or external drivers would address it.
4. Still open from 2026-11-07: the developer's decision on the 24 `pandas-stubs` mypy errors, a permanent libomp install, and forecasting 2026 onwards.
5. Nothing is committed yet. Commit only on the developer's request.

## Update 2026-11-07 - Sales forecast: real-data run on the company dataset

Goals accomplished (finishes the 2026-11-06 work against `stages-todo.png`, now with the real `contexts/company-sales.csv`, which the previous session could not read):
- Data:
  - The dataset is at `data/raw/trackflow_sales.csv`, the path the briefing names. It is an identical copy of `contexts/company-sales.csv`, and the CLI's default input.
  - Verified against the briefing: 120 `consolidated` rows from 2016-01 to 2025-12, no blanks, gaps or duplicates (the cleaning report is all zeros), and every data-profile check passes.
  - Measured patterns: yearly growth alternates high/low (9.6, 1.8, 9.4, 2.9, 8.0, 2.8, 10.1, 4.0, 7.9%), Nov-Dec +25/+24%, February −15.9%.
- Results on the 2024-2025 test years (forecast recursively from the end of 2023):

  | | XGBoost | Seasonal-naive baseline |
  |---|---|---|
  | MSE | 2.10e9 EUR² | 1.16e10 EUR² |
  | RMSE, % of the mean month | 3.53% | 8.31% |
  | MAPE | 2.75% | 7.33% |
  | K2 = R² | 0.928 | 0.602 |
  | Gini | 0.931 | 0.921 |

  - 23 of 24 months fall inside the 80% range (±7.0% in year 1, ±7.5% in year 2). The exception is 2025-08, 0.87% under the lower edge.
  - Parameters chosen: depth 2, 200 trees, learning rate 0.03.
  - Runs are deterministic: two runs give identical outputs.
- PSI noise check: `psi_shift_p_value` re-splits the pooled values at random (2000 permutations) to show how large PSI gets by chance.
  - The seasonal-pattern PSI of 0.156 is labelled "moderate shift" by the rule of thumb, but p = 0.66, so it is within the noise of 24 test months, not a real shift.
  - `metrics.json` and the CLI summary report `p_value_vs_no_shift` next to each PSI.
- Fixes:
  - If the CSV carried US/Spain rows, the US share means would have been labelled and printed as PSI values. They no longer are.
  - `metrics.json` stores the dataset path repo-relative instead of an absolute home path.
  - `requirements.txt` gets back its header comment and the `Flask>=3.1,<4` line, which the 2026-11-06 `uv export` had dropped.
- Docs:
  - `docs/SALES_FORECAST.md`: real results in place of the synthetic ones, a plain-language answer for Finance, the XGBoost justification backed by the numbers, the PSI noise check, and macOS setup without Homebrew.
  - The `data/raw` READMEs (EN and ES) and the `data/eval` README (EN) list the new files.
- Tests: 3 new in `tests/pipelines/test_sales_forecast.py`, for 23 in total.
  - The 8/2 split and no-leakage rule on the real company file.
  - The PSI p-value separates noise from a real shift.
  - Market rows are not mislabelled as PSI.
- Verification:
  - Full backend suite: 876 passed, 51 skipped.
  - `ruff format`: clean.
  - `ruff check`: only the pre-existing E402 for the `sys.path` bootstrap in `scripts/train_sales_forecast.py`.
  - mypy: clean without `pandas-stubs`. With the stubs it reports 24 index-typing errors in the 2026-11-06 code (`Index` vs `DatetimeIndex`, `int(Hashable)`). None are runtime bugs. They are pending the developer's decision per AGENTS.md.

Still missing / next goals:
1. Developer decision on the 24 `pandas-stubs` mypy errors (fix with typed casts or leave).
2. "K2 Score" is read as R² (sklearn `r2_score`). If the course means D'Agostino's K² normality test on the residuals (`scipy.stats.normaltest`), it is a small addition.
3. A permanent libomp install (Homebrew + `brew install libomp`) would remove the need for the `DYLD_LIBRARY_PATH` workaround.
4. Forecast 2026 onwards by refitting on all 10 years. This is not built yet.
5. Still open from 2026-11-06: the briefing's US/Los Angeles context vs the memory bank's Mexico/Monterrey.

## Update 2026-11-06 - Sales forecast: monthly revenue prediction model (XGBoost)

Goals accomplished (tech lead's ticket `lead-instr.png`, worked through the phases of `stages-todo.png` with `contexts/company-sales.csv` and `contexts/trackflow-sales-briefing.md`; full write-up in `docs/SALES_FORECAST.md`):
- Environment: `uv 0.12.17` is installed. `pyproject.toml` already declared `pandas`, `scikit-learn`, `xgboost` and `matplotlib`, so neither `uv init` nor `uv add` was needed.
- Data (`scripts/sales_forecast.py`):
  - Contract validation against the briefing's columns and markets.
  - Explicit, counted cleaning (exact duplicates, derivation of one missing field from the other two, refusal of conflicts, gaps and non-positive revenue).
  - A data profile checked against the briefing (alternating 9%/3% growth, Nov-Dec peak, February dip).
- Split: calendar years 2016-2023 for training and 2024-2025 for testing. Anything that isn't exactly 10 full years is refused, and the split is asserted disjoint and ordered.
- Model:
  - sklearn `Pipeline` of `StandardScaler` and `XGBRegressor`, chosen over Random Forest for data size, explainability and tuning time.
  - Detrended target `revenue / trailing 12-month mean`, because trees can't extrapolate growth. Causal lag, rolling, seasonal and calendar features.
  - Parameters chosen by recursive walk-forward backtests (origins 2019-2021) inside the training years.
  - The 24 test months are forecast recursively, with no measured test value fed back.
- Evaluation:
  - MSE (plus RMSE as % of mean revenue), K2 = R², normalized Gini, MAE and MAPE for the model and for a seasonal-naive baseline.
  - PSI for the seasonal pattern train vs test, for fitted vs forecast ratios, and for the US/Spain mix when those rows exist.
  - An 80% variability range from backtest errors, per horizon year.
- CLI `scripts/train_sales_forecast.py`: writes `metrics.json`, `forecast_test_years.csv` and `forecast_test_years.png` to `data/eval/sales_forecast/`. Exit code 2 means a contract error.
- Tests: `tests/pipelines/test_sales_forecast.py` (20, synthetic data).
  - The 8/2 split.
  - No leakage: features don't change when future values change, and the end-to-end forecast is identical when the test years are multiplied ×3.
  - Cleaning and metrics.
- Verification (synthetic briefing-shaped data, because the real CSV is under a Copilot content exclusion):
  - 20/20 tests pass.
  - MAPE 1.7% vs 5.1% for the baseline, R² 0.97, 100% of test months inside the 80% range.
  - ruff format and check clean; mypy clean on the three files.

Still missing / next goals:
1. Run on the real `contexts/company-sales.csv` (`uv run python scripts/train_sales_forecast.py`) and replace the synthetic numbers in `docs/SALES_FORECAST.md → Results`.
2. macOS needs `brew install libomp` for XGBoost to import in `.venv`. It was verified here only in a scratch venv linked to scikit-learn's bundled libomp.
3. The briefing names the dataset `data/raw/trackflow_sales.csv` and describes a US/Los Angeles context, which differs from the memory bank's Mexico/Monterrey. To be confirmed with the tech lead.
4. Possible follow-ups:
   - Forecast the months after 2025 (refit on all 10 years).
   - Per-market models, if the CSV carries US/Spain rows.
   - External drivers (clients, pricing).

## Update 2026-10-25 (later) - DEV-53: nightly telemetry script, status control and cron trigger

Goals accomplished (CTO's ticket DEV-53, `lead-instr.png`, worked through the six sections of `stages-todo.png`; full write-up in `docs/NIGHTLY_EXPORT.md`):
- Phase 1, data model:
  - `public.job_runs` (`id, job_name, target_date NOT NULL, status pending|processing|completed|failed, started_at, finished_at, error_message, created_at`) with lifecycle checks.
  - Indexes `job_runs_job_name_target_date_idx` and the unique partial `job_runs_one_active_idx` (the lock, with no lock table or column).
  - RLS on; reviewable SQL `services/job_runner/migrations/001_create_job_runs.sql` next to the idempotent `ensure_schema`.
  - Kept apart from `reporting.pipeline_runs`, which is a different layer.
- Phase 2, status control (`services/job_runner/`):
  - `create_job_run`, `mark_processing/completed/failed`, `get_job_run`, `list_job_runs`, `has_processing_lock`, `has_completed_for_date`, `sweep_abandoned` and `run_job`.
  - Any `BaseException`, Ctrl-C and SIGTERM included, marks the row `failed` with the message, is logged at ERROR with the traceback, and propagates.
  - A row left `processing` by SIGKILL is swept to `failed` after 6 h.
- Phase 3, `scripts/nightly_export.py`:
  - `TARGET_DATE` or yesterday in UTC. The CSV export to `data/raw/telemetry_<date>.csv` happens only if absent, from a READ ONLY transaction with an atomic rename.
  - Then the pipeline as a subprocess: `python -m data.pipelines.pipeline --week-start <last week closed by the end of the target date>`, as decided with the developer.
  - The result goes to `job_runs`. It runs as `python scripts/nightly_export.py` from any working directory.
- Phase 4, idempotency and locking: an active row means a silent abort with the cancellation logged; a completed `(nightly_export, target_date)` means a duplicate skip. A failed day can be re-run, keeping its CSV and re-running only the pipeline.
- Phase 5, trigger:
  - OS crontab, `30 3 * * *`, through `scripts/cron/nightly_export.sh`. The decision (not FastAPI, not the Prefect deployment; a scheduler container as the production follow-up) and the PR text are in `docs/NIGHTLY_EXPORT.md`.
  - A temporary entry proved cron runs it: it fired at 19:34 EDT and exported 174 events for 2026-10-20 on Supabase, completed. The nightly entry is now installed in the developer's crontab.
- Phase 6, observability: INFO for start, finish and skips, ERROR for failures. Every line carries a UTC timestamp, the job, the target date and the status. The pipeline's stderr is re-logged line by line with Prefect's level.
- Found while verifying:
  - The pipeline CLI runs Prefect's temporary API server as a separate process. `subprocess.run`'s SIGKILL orphaned it, and it held the stderr pipe open.
  - Signalling the whole group at once stopped the server before the pipeline's crash hook could report, leaving its `pipeline_runs` row `running`.
  - Fix: the pipeline runs in its own process group with file-backed output; SIGTERM goes to the pipeline first (its row ends `failed`/`Crashed`), then to the group, then SIGKILL.
  - macOS `crontab <file>` truncates long paths, so the entry is installed on stdin.
- Verification:
  - Unit: `tests/test_job_runner.py` (31, SQLite) and `tests/test_nightly_export.py` (39).
  - Opt-in `tests/test_job_runner_postgres.py` (7) passed on local PostgreSQL 16 and on Supabase, with no test schemas left.
  - Real runs on local PostgreSQL: completed, duplicate, two concurrent processes (one refused by the unique index), pipeline failure then retry, SIGTERM mid-pipeline (exit 143 after 1.4 s, both run logs failed, no leftover processes), SIGKILL then lock abort then sweep.
  - Supabase: a run for 2026-10-24 (0 events, header-only CSV, pipeline 3 rows unchanged), then a duplicate skip.
  - Backend suite: 797 passed, 48 skipped.
  - ruff format and check clean on the changed files. mypy on the new modules shows only the known `Settings` noise, after fixing two annotation-level errors in the new script (`RowMapping` vs `Mapping[str, Any]`, `getLevelName`'s return type) with no behaviour change.

Still missing / next goals:
1. A dedicated scheduler container (for example supercronic in `docker-compose.yml`) running the same wrapper, for production. Docker is not installed here to verify it.
2. The pipeline CLI has no `--trigger` option, so nightly runs appear as `trigger = manual` in `reporting.pipeline_runs`. Adding one changes the pipeline code, which was out of scope.
3. No catch-up: a night missed while the Mac sleeps is not exported automatically (run it with `TARGET_DATE`). `logs/nightly_export.log` is not rotated (about 40 lines a night).
4. No alert when a nightly run fails: the evidence is the `job_runs` row and the log. A failure notification, for example together with the Prefect Automations still pending, would close that.
5. Supabase now holds `job_runs` with 2 completed rows (2026-10-24, 2026-10-20), plus 2 new `manual` rows in `reporting.pipeline_runs` from these runs. The report rows are unchanged. `data/raw/` holds the two real exports.

## Update 2026-10-25 - Pipeline to production: subflows, KPI unit tests, CLI, leadership dashboard

Goals accomplished (CTO's Part 3 ticket, `lead-instr.png`, worked through the four-phase checklist in `stages-todo.png`; detail in `data/pipelines/PIPELINE_DESIGN.md` section 11). `uv add "prefect>=3"` changed nothing: Prefect 3.9.0 was already locked.
- Phase 1, subflows: the main flow `weekly_warehouse_client_performance` keeps `open_run` and invokes one subflow per stage from `data/pipelines/subflows/`: `extract_weekly_warehouse_client_activity`, `compute_weekly_warehouse_client_kpis`, `load_weekly_warehouse_client_performance`, plus the optional `measure_kpi_event_collection_health` and `export_weekly_performance_eval_snapshot` with `return_state=True`. Inputs and outputs are explicit. The transform is split into one task per BRIEFING KPI (`compute_inbound_volume`, `compute_outbound_throughput`, `compute_stockout_frequency`, `compute_discrepancy_rate`), plus `prepare_kpi_events` and `assemble_weekly_warehouse_client_rows`. The functions they wrap are in `data/process/weekly_rollup.py`, and `build_rollup` composes them, so the 46 existing rollup tests still cover the whole transform.
- Found while refactoring: Prefect stores subflow parameters in its database, and a DataFrame of text columns JSON-encodes, so passing events or per-client rows between subflows would have copied them into Prefect and its UI. The stages now pass `StageData` containers that Prefect records as row counts, and a test pins it. Also confirmed: on a flow retry, Prefect 3.9 re-runs completed subflows whose results were not persisted, so retries keep working without persisting event rows (covered by a test).
- Phase 2, tests: `tests/pipelines/test_pipeline.py` (43 tests) calls each task's function in isolation with in-memory telemetry-shaped rows. It covers defensive refusals (`KpiInputError` for null, text, fractional or negative quantities and null keys; `prepare_kpi_events` excludes the same malformed telemetry with its reason) and hand-calculated BRIEFING values (174 units; 3/8 = 0.375; 1/3 = 0.3333; 0 without orders). `python -m pytest tests/pipelines/test_pipeline.py` passes. `tests/test_pipeline_flow.py` moved to `tests/pipelines/` and gained 3 tests (subflow order, parameter privacy, flow retry).
- Phase 3, CLI: on Supabase, `python data/pipelines/pipeline.py` exited 0 with 0 inserted / 0 updated / 6 unchanged, so the refactor reproduces the published rows exactly. `--week-start`, `--backfill` and `--flow-retries 0` also exited 0, and a non-Monday week still exits 2. A real served run (`--serve`, local Prefect server, `prefect deployment run`) completed with all five subflows.
- Phase 4, dashboard: `/reporting` in `uis/backoffice` ("Weekly report" in the nav) shows the four KPIs under BRIEFING's names. Each has its plain-language meaning, the week's total and a bar per warehouse and client, and one table holds every figure. The period is written out (Monday to Sunday, UTC), with previous and next week controls and freshness and quality notices from the run log. `lib/reporting.ts` validates the responses; `tests/frontend/backoffice/reporting.test.ts` has 18 tests. Checked in Chrome against the real API and Supabase (zero weeks), and with mocked non-zero figures, including a phone layout.
- Verification: backend 727 passed, 41 skipped (46 new). Opt-in `tests/test_reporting_postgres.py`: 18 passed on Supabase, no test schemas left. Backoffice lint, typecheck and Jest (280) pass; ruff and mypy are clean on the changed Python. The typecheck found three annotation-level errors in the new code (a `Real` comparison, a pandas-stubs Series/DataFrame return, an optional flow run id), fixed without behaviour changes.

Still missing / next goals:
1. Everything in the 2026-10-22 list still stands: the `reporting_pipeline` role and Secret block, Prefect Automations, the `reporting_lookback_weeks` Variable, the `client_id` event property, and running the Docker changes.
2. `/reporting` is not in the telemetry section catalogue (`lib/telemetry-routes.ts` and the `section` enum in `event-schemas.json`), so dashboard views are not measured. That needs an additive telemetry schema change.
3. The week of 2026-10-19, the first with real order events, closes 2026-10-26. Until a run publishes it, the dashboard shows the zero weeks of 2026-10-05 and 2026-10-12.
4. Supabase now also holds this session's verification runs in `reporting.pipeline_runs` (fail-fast, plain, `--week-start`, backfill and served runs); the report rows are unchanged. A test account `reporting-dashboard-e2e@example.com` exists only in a scratchpad TinyDB copy, not in `data/suppliers.json`.

## Update 2026-10-22 - Business performance pipeline implemented (Prefect 3)

Goals accomplished:
- Implemented `data/pipelines/PIPELINE_DESIGN.md` following the five-phase checklist (`stages-todo.png`) and the tech lead's ticket (`lead-instr.png`). Design section 10 maps every checklist item to the code and lists the departures. `BRIEFING.md` supplied the KPI names, the destination table and the endpoint contract. `prefect>=3` was added with `uv add` (3.9.0; only `certifi` moved), and `requirements.txt` was re-exported in its existing format.
- Phase 1, flows and tasks: `data/pipelines/pipeline.py` is the entry point. It holds `weekly_warehouse_client_performance` and `backfill_weekly_warehouse_client_performance`, with 9 tasks: `open_run`, three read-only extracts, `transform_weekly_rollup`, `compute_collection_health`, `validate_weekly_rows`, `load_weekly_rows`, and the non-critical `write_eval_snapshot` writing to `data/eval/`. The pure transforms are in `data/process/` and the SQL in `data/pipelines/weekly_warehouse_client_performance/`.
- Phase 2, resilience: every database task retries transient errors only, with the delays justified in comments; the flow retries 3 times, 15 minutes apart. Collection health and the eval snapshot run with `return_state=True`, so their failure degrades the run instead of stopping it. Both transforms have a content-hashed `cache_key_fn` with a 1-hour `cache_expiration`, persisted under `data/raw/prefect-results/`.
- Phase 3, idempotency: a one-transaction load upserts on `(warehouse, client_id, week_start)`, deletes stale keys and marks the run `completed`. It also holds an advisory lock, refuses a stale snapshot, and writes a revisions trigger row for every changed figure. `reporting.pipeline_runs` records start, end, counts, status, errors, cutoff, exclusions and coverage.
- Phase 4, script: `python data/pipelines/pipeline.py` ran without errors on Supabase. It created the `reporting` schema and inserted 6 zero rows (3 clients, weeks 2026-10-05 and 2026-10-12, which hold no in-scope events). A re-run reported 0 inserted / 0 updated / 6 unchanged, with both transforms `Cached`. The schedule (Monday 06:00 `America/Monterrey`) and the run commands are in design 4.4 and `data/pipelines/README.md`.
- Phase 5, endpoints: `services/reporting/` serves the KPI query, the latest-run status and the manual trigger, all with a bearer token and all importing from `data/pipelines`. They were checked over HTTP with a real Prefect server and the served deployment: 401/200/422/404 on the reads, then 202 on `POST`, after which the served run completed with `triggered_by` recorded. That check found that serving from `__main__` crashed every run (a cloudpickle `RecursionError`); `serve()` now serves the importable module.
- Client dimension (design Q1, developer's choice: product owner only): nullable `products.client_id` with a slug check, added by inventory `initialize_schema`, absent from product responses. The seeded owners are `stride-athletics`, `coco-beauty` and `nexa-electronics`, assigned on Supabase by the seed, whose second run changed nothing. Two existing tests that pinned the old product column set were updated.
- Config: `data` added to the wheel packages, pipeline outputs git-ignored, `.env.example` documents `PREFECT_API_URL` and `REPORTING_DATABASE_URL`. The Dockerfile copies `data/pipelines` and `data/process`, and compose moves the TinyDB volume from `/app/data` to `/app/var`, since the volume would otherwise hide the pipeline code. The volume's data stays.
- Verification: ruff format and check are clean on all changed files, and mypy is clean on `data/`, `services/reporting`, `services/inventory` and the seed. The backend suite gave 675 passed, 40 skipped, with 105 new tests (111 after the follow-up). The opt-in PostgreSQL `tests/test_reporting_postgres.py` (17) passed on a local PostgreSQL 16 and on Supabase through the pooler, alongside the telemetry and inventory suites (33 passed). No test schemas were left behind.

- Follow-up the same day, closing two gaps found when re-checking the checklist:
  - Phase 3, run metadata: failed and skipped runs now keep `events_read`, and when `reporting.pipeline_runs` cannot take a failed run's record, the failure hook appends start, end, events read, status, error and reason to `data/eval/weekly_warehouse_client_performance/run_log_fallback.jsonl`. `run_log.fail_run` now reports `failed` / `unchanged` / `missing`. Verified with an unreachable database: 3 `open_run` attempts, `Failed`, exit 1, one fallback line.
  - Phase 5, boundary: the week rules and the `stale` derivation moved from the router to `queries.check_requested_week` and `queries.get_pipeline_status`. The status codes and messages are unchanged.
  - Neither touched the tasks, retries, caching, load, endpoints or contracts. ruff and mypy are clean; the backend suite gave 681 passed, 41 skipped; `tests/test_reporting_postgres.py` (18) passed locally and on Supabase.

Still missing / next goals:
1. The `reporting_pipeline` database role and the `trackflow-reporting-database-url` Secret block. The pipeline uses `DATABASE_URL` until they exist.
2. Prefect Automations for `Late`/`Failed`/`Crashed` and their notification block; the Prefect Variable `reporting_lookback_weeks`.
3. The `client_id` event property (schema `1.1.0`, backoffice payload, `POST /inventory/products`), and backend emission of the order events (design Q11).
4. Nothing serves the deployment permanently yet. The week of 2026-10-19, the first with real order events, closes on 2026-10-26 and needs that morning's scheduled run or a manual one.
5. The Docker changes were not run (Docker is not installed here). The API's 409 only covers a run whose row is already `running`; before that, Prefect's `ENQUEUE` serialises runs.
6. A deterministic failure (validation) also waits out the 3 flow retries, because Prefect 3 has no flow retry condition; its alert fires after about 45 minutes.
7. Supabase now holds the 4 runs of the verification in `reporting.pipeline_runs`, and the 6 zero rows. A local test account `reporting-e2e@example.com` exists only in a scratch TinyDB copy, not in `data/suppliers.json`.

## Update 2026-10-19 - Telemetry storage in Supabase (stub replaced)

Goals accomplished:
- Pre-flight (2026-10-17): real Chrome confirmed the backoffice `TelemetryService` delivers batches to the stub with 200, by fetch and by `sendBeacon`. The API itself could not start: a stray `$` after the quoted `DATABASE_URL` in the git-ignored `.env` stopped python-dotenv from loading it (fixed), and the Supabase project was unreachable (restored 2026-10-19). Phases 1-3 were first built against a throwaway local PostgreSQL, then completed on Supabase as below.
- Phase 1, storage: Supabase's `telemetry_events` is the table created in the dashboard (`id` uuid PK, `timestamp`, `event_type`, `payload` jsonb, `tags` jsonb, `created_at`). `services/telemetry/database.py` mirrors it and, at startup over `DATABASE_URL`, adds only what is missing: the three indexes (`timestamp` DESC, `event_type`, GIN on `tags`, named exactly as in Supabase because `IF NOT EXISTS` matches by name), RLS with no policies, and triggers rejecting UPDATE, DELETE and TRUNCATE, so events are append-only.
- Row contract: `id` = `eventId` (a retry cannot duplicate), `payload` = `properties` verbatim, `tags` = `sessionId`, `userId`, `requestId`, `schemaVersion` plus the context dimensions the event carries (`warehouse`, `branch`, `source_system`, `client_app`, `section`). Stated in Python (`service.to_row`) and TypeScript (`packages/shared/types/telemetry.ts`, `toTelemetryRow`, re-exported from the shared index); `tests/test_telemetry_contract.py` keeps the field lists and the real `TelemetryEvent` names in sync, and both mappings produced identical rows on sample events under Node 24.
- Phase 2, real endpoint: same URL and envelope. The list is parsed loosely, each event is validated with the unchanged `TelemetryEvent.model_validate`, and invalid events are rejected one by one - including NaN/Infinity and NUL characters that JSONB refuses, and a repeated `eventId` within the batch - while the rest is stored with one Supabase `upsert(on_conflict="id", ignore_duplicates=True)`. Response `{received, stored, rejected}`: 200 for any well-formed batch, 413/422 for a malformed envelope, 503 when Supabase fails (the frontend retries only 429/5xx). Logs carry counts and `field:error_type` reasons, never values.
- Supabase Python client added (`supabase` 2.33; the resolver moved `websockets` to 15.0.1), behind `services/core/supabase_client.py` with a 10 s timeout. `SUPABASE_URL` and `SUPABASE_SECRET_KEY` are required server-only settings; `.env.example` documents them and the previously undocumented `DATABASE_URL`; Docker Compose passes both through (`docs/DOCKER-DEV.md`). The unused `telemetry_endpoint` setting was removed. The frontend did not change.
- Phase 3, end to end on Supabase: a failed login (stored as `api_error_recorded`, 401), registration and sign-in, and a 1-unit inbound plus 1-unit outbound order (stock unchanged at 45) gave 47 rows, all batches 200, no duplicates; `tags` searches by warehouse, client app and section return the right rows. A curl batch mixing 2 valid and 6 invalid events returned `{"received":8,"stored":2,"rejected":6}`, and its replay stored nothing twice. A real frontend race - an in-flight batch re-sent by beacon - was absorbed by the `id` dedupe (20 events skipped).
- Both opt-in PostgreSQL suites ran against Supabase: telemetry 11/11, inventory 4/4 after updating `test_postgres_api_uses_tinydb_uuid_and_computed_stock`, stale since the 2026-10-12 serialization audit removed `user_uuid` from movement responses and flattened order history.
- Verification: ruff format and check clean; mypy shows only the known noise; shared types `tsc --strict` and backoffice typecheck clean; backend 501 passed, 22 skipped (the 15 opt-in PostgreSQL tests, passed separately on Supabase, and 7 Flask error-contract tests that skip because `flask` is not in the uv environment); website Jest 170 and backoffice Jest 262 passed.

Still missing / next goals:
1. Sign-in events (`user_registered`, `login_succeeded`, the first dashboard view) carry `userId: null`, because `AuthProvider` attaches the user only after `/auth/me`; the plan uses `login_succeeded` for daily active users. The fix is in `auth-service.ts`, a frontend change.
2. Per-event `properties` are not yet validated against `event-schemas.json`.
3. Backend-emitted mandatory events are still not instrumented: `login_failed`, `direct_stock_edit_rejected`, server-side `api_latency_recorded`, `inventory_discrepancy_detected`.
4. The proposed 90-day retention needs a purge job that deliberately disables the append-only trigger.
5. Plan gaps: no country dimension; inventory `warehouse` (Monterrey/Zaragoza) and incident `branch` (`la_*`) use different location vocabularies; frontend events carry no client app on the envelope (the `Origin` header could supply it).
6. Pre-existing, unrelated: concurrent authenticated requests can 500 with `JSONDecodeError` because TinyDB shares one file handle across threads; `flask` is missing from the uv environment.
7. Supabase keeps the E2E test data the guard protects: 47 browser rows, 2 curl rows (`tags.sessionId` `0e2e0000-0000-4000-8000-00000000c0de`) and a manual `test.ping` row. The test account `telemetry-e2e-1792409010@example.com` exists only in the local TinyDB.

## Update 2026-10-15 - Backoffice telemetry capture

Goals accomplished:
- Added `inventory_discrepancy_detected` to `docs/telemetry/telemetry-plan.md` and `event-schemas.json` after CTO feedback: the twelfth mandatory event, 44 in the catalogue. It is a stream event whose capture point (a reconciliation workflow or WMS connector) does not exist yet; it records a count mismatch as evidence and never changes stock (`717bf1a`).
- Added the public stub ingest endpoint `POST /telemetry/events` in `services/telemetry/`. It validates the envelope with extra fields forbidden, caps a batch at 100 events and 256 KiB, parses the raw body so `navigator.sendBeacon`'s `text/plain` avoids a CORS preflight, and only logs counts per event type; nothing is stored. Public on purpose, because the plan accepts anonymous pre-login events. `telemetry_endpoint` setting added for a future sink and unused by the stub.
- Added `uis/backoffice/services/telemetry-service.ts`. `track()` is the only entry point. Events are queued and flushed in batches (every 10 s or at 20 queued, at most 100 per request and 500 queued), retried up to 3 times with exponential backoff, and sent by beacon on `visibilitychange`/`pagehide`. Drops are counted and reported as `telemetry_dropped` in the next batch. The session id lives in `sessionStorage`; `userId` is the pseudonymous account UUID from the token. An empty `NEXT_PUBLIC_TELEMETRY_ENDPOINT` disables capture, which keeps every Jest test inert.
- `TelemetryTracker` (root layout) captures `section_viewed`/`section_left`, `page_load_measured`, and uncaught errors and rejections. `useFlowTelemetry` reports one `flow_started` and exactly one `flow_completed` or `flow_abandoned` per form, counting field names and never values. Wired into registration, password reset/change, incident report/status, supplier create/status and inventory orders. `api-client` sends `X-Client-App`, `X-Session-Id` and `X-Request-Id` (the API's CORS already allows any header) and records `api_error_recorded` and `session_expired`. The frontend emits 28 event types plus `telemetry_dropped`.
- Aligned the plan and schemas with what the frontend can know: `order_id`, `transaction_ms` and `triggering_order_id` became optional (backend-only); `error_class` gained `uncaught_exception` and `unhandled_rejection`; incident `category`, `origin`, `branch` and status fields are now enums instead of free strings.
- `uis/backoffice/.gitignore` now ignores `next-env.d.ts` and `*.tsbuildinfo`, matching `uis/website`; both were untracked in a separate commit because builds and dev runs regenerate them.
- Verification: ruff format (line length 100) and check on the changed Python files, backoffice ESLint auto-fix and typecheck all clean. Backend 460 passed, 11 skipped (the opt-in PostgreSQL tests), including the new `tests/test_telemetry_api.py`; backoffice Jest 262/262, including the new `telemetry-service` and `telemetry-events` suites.

Still missing / next goals:
1. The plan's open questions (section 4) still need the Friday review: confirm the mandatory metrics, pick a sink, set retention, and get the Zaragoza data-protection contact's view on `userId`. The ingest endpoint stays a logging stub until the sink is chosen.
2. Backend-emitted mandatory events are not instrumented: `login_failed`, `direct_stock_edit_rejected`, `api_latency_recorded`, `inventory_discrepancy_detected` (which needs a reconciliation endpoint first), and the backend-only `transaction_ms`.
3. The ingest endpoint validates only the envelope; per-event `properties` are not checked against `event-schemas.json` yet.
4. Alert rules on stream events (plan section 5, step 3) and `uis/website` instrumentation are not started.

## Update 2026-10-14 - Telemetry plan

Goals accomplished:
- Wrote `docs/telemetry/telemetry-plan.md` answering the management RFI, with `docs/telemetry/event-schemas.json` (JSON Schema draft-07, schema version 1.0.0) as its companion (`52c7231`). Design only, no instrumentation code.
- Catalogued 43 events across seven categories (inventory, authentication, navigation, performance, errors, operations, pipeline): 11 mandatory and 32 further opportunities, 13 streamed and 30 batched, each with a hypothesis and decision.
- Designed the standard envelope and its privacy rules (pseudonymous `userId`, route templates instead of raw paths, no free text), plus the stream-versus-batch delivery strategy, throttling, and risks/exclusions.
- Derived the mandatory floor from the tech lead's message, `contexts/context.md` and `contexts/coding-fundamentals.md`, since no explicit "mandatory metrics" list exists in the repository; every derived item is marked for correction.

Still missing / next goals:
1. Confirm the mandatory metrics, the sink, retention and `userId` handling at the Friday review (plan section 4).
2. Implement in the plan's suggested order: envelope and emitter, mandatory events, alert rules, then navigation events and the ingest endpoint.

## Update 2026-10-13 - Incident read caching

Goals accomplished:
- Added request timing middleware in `services/main.py` (logger `api.timing`: method, route template, status, elapsed ms; no query values, IDs or credentials) and a repeatable scratch-database benchmark: `scripts/seed_performance_data.py` and `scripts/benchmark_caching.py` (`d23c001`). The seeder refuses the default DB path and any existing file.
- Added `services/incidents/read_cache.py`, a process-local cache for `GET /api/incidents` and `/api/incidents/summary`: 15-second TTL, at most eight entries and 8 MiB of JSON payload. Create and status changes invalidate it, and a generation guard stops an in-flight older read from repopulating stale data.
- At 5,000 synthetic incidents, warm medians fell from 53.494 ms to 0.661 ms (list) and from 30.504 ms to 0.483 ms (summary). At the representative 95-row scale both were already under 1.5 ms. Supplier, identity and inventory reads are deliberately not cached; the full per-endpoint assessment is in `CACHING_REPORT.md`.
- Extracted the candidate registration modal in `uis/website` and loaded it and the backoffice supplier registration form with `next/dynamic`.
- Verification (from `CACHING_REPORT.md`): backend 452 passed, 11 skipped; website Jest 170 and backoffice Jest 216 passed; both typechecks, lints and production builds passed.

Still missing / next goals:
1. The cache is per-process: in a multi-worker deployment, another worker's entries can stay stale for up to 15 seconds. Add shared invalidation before promising cross-worker read-after-write consistency. If incident routes become user-scoped, the cache key must include the access scope.
2. Production request frequency and cache-hit rate are unmeasured; the benchmark is an in-process lab measurement.
3. Browser Network confirmation of the lazy-loaded chunks, bundle-byte deltas and React Profiler evidence were not captured.

## Update 2026-10-12 - Serialization audit

Goals accomplished:
- Audited all 30 business endpoints and the four generated docs routes against their in-repo callers in `docs/serialization-audit.md` (`37dc92f`). No endpoint returned a raw ORM object or untyped dictionary.
- Narrowed responses to what each consumer uses: `/auth/me` and `PUT /profiles/me` omit the account id, active flag and profile `user_id`; supplier create/list use `SupplierListItem`; incident creation returns only its confirmation fields; inventory availability is id plus stock, movements return flat confirmations, and order history is a flat projection. User and supplier deletion now declare a bodyless 204.
- Updated the backoffice projections, guards and tests to the new shapes. No authorization or database behaviour changed.
- Verification (from the audit): backend 438 passed, 11 skipped, coverage 89.60%; backoffice Jest 216 and website Jest 170 passed; both typechecks passed; OpenAPI schemas checked programmatically.

Still missing / next goals:
1. Narrowing user administration responses, the `/profiles/me` foreign key, and routes with no in-repo caller waits on API-owner confirmation of external consumers.
2. Supplier rate/status mutations still return the full supplier, because the detail view replaces its state with it; decide that contract separately.
3. Swagger and ReDoc were not exercised in a browser.

## Update 2026-10-10 - Frontend performance audit

Goals accomplished:
- Captured three-run Lighthouse 12.8.2 baselines in Chrome 154 for the corporate homepage (desktop/mobile), authenticated candidate pipeline, and authenticated inventory products view. Protected pages used synthetic local data only. Baseline score tables, methods, findings, and duplication candidates are in `AUDIT.md`; raw HTML/JSON and report screenshots are under `audit/before/`.
- Installed and reviewed the `core-web-vitals` and `performance` skills for GitHub Copilot under `.agents/skills/`. CrUX is unavailable for localhost; Lighthouse CLI is the documented lab fallback. Cloudflare `web-perf` was not installed because Cloudflare deployment and its required DevTools MCP are not established.
- Fixed the corporate homepage's measured text contrast failures with a darker muted-blue token and local blue/orange text corrections. Three equivalent desktop Lighthouse reruns now report Accessibility 100 (from 96), zero contrast failures, and Performance 100; LCP remains 545-553 ms.
- Website lint/auto-fix, typecheck, and Jest passed for this correction: 171 tests.
- Removed redundant `aria-label` overrides from the visible TrackFlow brand links in both frontends. One equivalent Lighthouse rerun per affected route reports no label-content/name mismatch; the homepage remains Accessibility 100, and authenticated pages were verified against the synthetic API.
- Both apps' lint/auto-fix and typechecks passed; website's 171 tests and backoffice's 214 tests passed for the nav correction.
- Extracted the repeated status/stage selects into a local `CandidateFilter` with screen-reader labels. Browser verification confirmed both filters remain query-driven; Lighthouse `select-name` now passes with zero failures, Accessibility rose from 92 to 96, and Performance remains 100. Website lint, typecheck and all 171 tests passed.
- Corrected the remaining candidate-page contrast failures (blue eyebrow and orange motto) with local text colors. The authenticated candidate page now has Lighthouse Accessibility 100, zero contrast failures, and Performance 100 (FCP 211 ms, LCP 729 ms in the validation run); website lint, typecheck, and all 171 tests pass.
- Added the existing TrackFlow favicon to the backoffice root app route. Lighthouse on authenticated inventory products now reports Best Practices 100 (from 96), no console errors, and 100 across all four categories. Backoffice lint, typecheck, and all 214 tests pass.
- Repeated the complete three-run Lighthouse matrix after fixes using the same production URLs, browser and presets. Final scores are 100 in all four categories for every measured target. Median loading metrics are documented in `REPORT.md`; no field improvement is claimed because CrUX is unavailable for localhost.
- Added `REPORT.md`, updated `AUDIT.md`, and captured four before/after Lighthouse report screenshots with complete HTML/JSON triplicates under `audit/before/` and `audit/after/`. Synthetic authenticated data was used; no production records or credentials were included.
- Final verification: both production builds passed, both apps' auto-fix lint and typechecks passed, website Jest 171/171 and backoffice Jest 214/214 passed, and browser checks confirmed the candidate labels/filter behavior and protected-page fixture state.
- Committed the five focused corrections: `ee5eeaf`, `9bc92ef`, `3fa8dd8`, `298c604`, `6acc68b`. Final audit documentation and evidence are being committed separately.

Still missing / next goals:
1. Collect real-user field Core Web Vitals after deployment; localhost has no eligible CrUX data, so these results are controlled lab evidence only.
2. Consider cross-app `StateMessage` and authentication-provider deduplication separately; they were documented but deferred because they require broader shared-package boundaries and are not performance bottlenecks.

## Update 2026-10-06 - Backoffice inventory interface

Goals accomplished:
- Added the centralized, typed `uis/backoffice/lib/inventory.ts` facade for all six authenticated endpoints. Reused the stored bearer token and existing 401 session handling; inventory components contain no direct fetch calls. Malformed successful responses now produce visible errors rather than empty lists.
- Built four literal `/backoffice/inventory/...` views under the existing protected layout: Products, Inbound order, Outbound order, and read-only Orders history. Existing login, supplier, incident, and account URLs are unchanged. Navigation wraps on narrow screens and selects the longest matching route.
- Products display Name, SKU, Warehouse, Current stock, written/color stock status and product-preselected inbound/outbound links. Display-only thresholds are commented: 0 empty, 1-9 low, 10+ healthy. Monterrey/Zaragoza and the approved entities are preserved.
- Both forms use named product options and strict positive integer quantities, block duplicate submissions, preserve failed values, and clear successful forms with confirmation. Outbound loads fresh selected-product stock before enabling Quantity, ignores obsolete successes/failures, blocks above-stock submissions, and keeps server 400 quantity text inline during stock refresh.
- History shows embedded product names, SKU/Warehouse, quantity, labeled order direction, timezone-labeled creation dates and full user_uuid without edit/delete actions or extra identity/product requests. Responsive rows expose every field on mobile without horizontal scrolling.
- Inventory preserves readable API-authored 400/422/500 messages and safely handles HTML, unreadable/malformed bodies and offline failures. Other features' shared error policies and the backend remain unchanged. The developer approved live `/inventory/products/inbound|outbound` paths instead of nonexistent `/inventory/orders/...` aliases.
- Verification: 38 focused facade/helper tests, all 213 backoffice Jest tests, and 84 repeatable Playwright browser checks passed. Lint with auto-fix, typecheck, production build and touched-file diagnostics passed. Reviewed desktop/mobile screenshots. Browser tests intercept every identity/inventory request; no operational stock writes were performed.
- Documented routes, API alignment, stock thresholds, setup and repeatable verification in `docs/INVENTORY.md`. Preserved unrelated image changes and protected context files. No commit created.

Still missing / next goals:
1. Verify live end-to-end movement writes against an explicitly approved isolated inventory environment; browser acceptance currently uses API test responses.
2. Backend production-readiness work (migrations, privileged SQL access restrictions, and retry/idempotency design) remains outside this frontend task. Ambiguous write failures must not be automatically retried.

## Update 2026-10-04 - Centralized inventory, Stage 6

Goals accomplished:
- Searched all requested `contexts/*.md` and root Markdown files. Found three sample products in `contexts/coding-fundamentals.md`; root supplier seed data and incident CSV seeds are unrelated and were not reused for inventory.
- Obtained explicit approval to map the samples' Los Angeles warehouses to Monterrey, preserve the exact names/SKUs and target balances 45/8/120, and define a separate synthetic one-laptop outbound scenario. The source Pending shipment was not treated as completed history.
- Added `scripts/seed_inventory.py` and `npm run seed:inventory -- --user-uuid <UUID>`. Actor must be an existing active TinyDB account; the developer selected the account for the live run. No user credentials or SQL identity rows were created.
- Made seeding atomic and idempotent with stable UUIDs, explicit conflict refusal, inbound-before-outbound ordering, and the shared inventory service's transaction-scoped `record_order` locks/stock checks. Reruns preserve timestamps and do not refill stock consumed by later API movements.
- Added 10 focused seed tests and an opt-in PostgreSQL reconciliation/idempotency case. Full backend verification: 434 passed, 11 skipped; authentication coverage 89.52%. All 4 real PostgreSQL tests passed in disposable schemas. Seed/inventory mypy, E/F/I lint, formatting, and editor diagnostics are clean after developer-approved concrete-model typing fixes.
- Loaded Supabase with 3 products, 3 inbound receipts (45 shoes, 9 laptops, 120 perfumes), and 1 synthetic laptop outbound. Net stocks are 45/8/120. The second hosted run inserted nothing and skipped all seven records.
- Verified stock and user UUID attribution through the running authenticated `/inventory/products` and `/inventory/orders` endpoints. Restarted the managed API to load the shared transaction helper. Updated `docs/INVENTORY.md` and technical context. Protected context files and unrelated existing work were preserved; no commit was created.

Still missing / next goals:
1. Schema migration tooling and privileged SQL access controls remain the next production-readiness work; `create_all` is not a migration mechanism.
2. Extend seed scenarios only with explicit source/approval; the existing outbound is a synthetic demo, not a historical completed shipment.

## Update 2026-10-04 - Centralized inventory, Stages 2-5

Goals accomplished:
- Verified the developer-configured `DATABASE_URL` against Supabase with `SELECT 1`, without reading or printing the excluded `.env` contents. Preserved the current configuration edits.
- Added SQLModel Product, InboundOrder, and OutboundOrder tables: UUID primary keys, product foreign keys, positive-quantity constraints, warehouse validation, unique `(sku, warehouse)`, UTC timestamps, and TinyDB `user_uuid` references without SQL identity replication.
- Initialized the three hosted inventory tables at startup with `SQLModel.metadata.create_all`; enabled RLS with no public policies to prevent Supabase REST clients bypassing FastAPI authentication. Existing TinyDB identity, suppliers, and incidents remain unchanged.
- Added standalone Pydantic schemas with strict positive integer quantities within PostgreSQL's integer range, rejected system fields, and computed `current_stock` responses.
- Mounted the six requested `/inventory` routes, all authenticated per the developer's decision. Product and order listings support warehouse filters; order responses include direction, product data, and the authenticated TinyDB UUID.
- Added separately aggregated inbound-minus-outbound stock queries, zero-stock product creation, and Product-row locking for every movement. Insufficient stock returns descriptive 400 without insertion; missing products return 404 and duplicate warehouse SKUs return 409.
- Verification: 424 backend tests passed, 10 skipped; authentication coverage 89.52% clears the 70% gate. The 3 opt-in real PostgreSQL tests passed in disposable schemas and cleaned up afterward. A competing-withdrawal test verified an actual row-lock wait and that only one withdrawal persisted.
- New inventory and touched integration modules pass mypy after developer-approved fixes to SQLModel runtime table attribute and SQLAlchemy query typing. The previously accepted Settings constructor warnings remain documented. Formatting, E/F/I lint, and editor diagnostics are clean.
- Updated `docs/INVENTORY.md` and the technical context. Started the API at `http://127.0.0.1:8000`; verified live startup, route registration, protected reads, and Swagger. No commit was created.

Still missing / next goals:
1. Stage 6 remains deferred until the developer supplies the seed context/minima, explicitly reconfirmed during this work. No invented demo data or seed script was added.
2. `create_all` initializes missing tables, not migrations. Add an explicit migration mechanism before later schema changes or production rollout.
3. Restrict privileged direct SQL access: stock safety assumes movement writes use the locked inventory service. Do not add public Supabase write policies.
4. Rotate the password previously shared in chat if it has not already been rotated. No credentials were committed or repeated in implementation output.

## Update 2026-10-04 - Centralized inventory, Stage 1

Goals accomplished:
- Added required, redacted `DATABASE_URL` settings with PostgreSQL/driver/SSL validation and sanitized errors.
- Added `services/inventory/database.py`: reuse of the existing TinyDB handle, a cached SQLModel/psycopg2 engine, and a yield-based request session dependency. No global SQL session or replicated identity tables.
- FastAPI startup initializes the shared TinyDB handle and performs a read-only PostgreSQL `SELECT 1`; shutdown and failed startup dispose the SQL engine.
- Added test isolation that pins a non-live URL and prohibits psycopg2 connections, plus 24 focused configuration, connection, session, and lifecycle tests.
- Verification: 24 focused tests passed; full backend suite 355 passed, 7 skipped. Touched-file formatting, E/F/I lint, and editor diagnostics passed.
- Mypy reports two missing arguments at `Settings()`: the known `jwt_secret_key` finding and the analogous new `database_url` finding. The developer declined the Pydantic mypy plugin and chose to leave these documented.
- Documented setup and limitations in `docs/INVENTORY.md`. Existing dependency edits and other user changes were preserved. No commit was created.

Still missing / next goals:
1. The developer will configure `DATABASE_URL` directly: `.env` is excluded from Copilot access. Rotate the password shared in chat. Live Supabase connectivity has not been verified.
2. Stages 2-5: SQLModel Product/InboundOrder/OutboundOrder tables and startup schema creation, separate Pydantic schemas, authenticated `/inventory` routes, and warehouse-scoped computed stock with transactional locking.
3. Stage 6: seed minima await the developer's additional context. Use Monterrey/Zaragoza from `contexts/context.md`; every inventory GET is authenticated per the confirmed decision.
4. No hosted schema or business data was created or changed during Stage 1.

## Update 2026-09-29 - AUTH-088: unit tests for the authentication API

Goals accomplished:
- Ran the mandatory memory-bank reading sequence before work: `context.md`, `projectbrief.md`, `techContext.md`, `progress.md`.
- Delivered ticket AUTH-088 in the developer's four stages, on branch `feature/auth-088-unit-tests`. A refactor had broken token expiry unnoticed, so every auth endpoint now has at least one happy-path, one edge-case and one failure-mode test.
- **Stage 1, test plan.** New root `TESTING.md` covers how to run both suites, what each covers, the fixtures and what they guarantee, and the test plan itself: every case for all 13 endpoints plus the token gate and password hashing, in priority order, each with the reason it exists. It also records the bugs found and fixed, the behaviours pinned as open questions, and the gaps unit tests cannot cover.
- **Stage 2, pytest.** 216 tests in `tests/auth/`, one module per endpoint (`test_register.py`, `test_login.py`, `test_token.py`, ...), plus `test_current_user.py` (the gate and a route inventory) and `test_password_hashing.py`.
  - Tests call the service and router functions directly and assert decisions, never HTTP serialisation.
  - Token expiry is tested by moving the clock with `time-machine`, not by crafting tokens.
  - A root `pinned_settings` fixture makes the whole suite independent of `.env`, and it can never pick up a live Resend key.
  - `uv run pytest`: 331 passed, 7 skipped (Flask tests; Flask is not in the uv env).
  - `uv run pytest --cov`: 88.9% of the authentication API, `services/auth` at 99-100%. `fail_under = 70` in `pyproject.toml` enforces the ticket's threshold.
- **Stage 3, Jest.** `jest.config.ts` at the root of each Next.js app, loaded natively by Node 24, with `npm test` = `jest --coverage` and a root `npm run test:ui`.
  - The shared tests in `tests/frontend/shared/` run against both apps' copies of the duplicated auth modules, so the copies cannot drift apart unnoticed. `tests/frontend/{website,backoffice}/` cover the clients that differ.
  - website: 170 passed. backoffice: 175 passed. 98% of lines and 100% of functions in the auth modules.
- **Stage 4, AI-assisted workflow.** An AI review of the endpoint logic found the bugs below. Each was reproduced against the installed libraries, pinned by a failing test, then fixed:
  - BUG-1: `_decode` now requires `exp`. A correctly signed token without one was accepted forever, the exact class of the original incident.
  - BUG-2: open redirect after login in both apps (`?next=/%5Cevil.com`, `/%09/evil.com`, `%2F%0A%2Fevil.com`). `sanitizeNextPath` now refuses backslashes and control characters and keeps a value only if it resolves to the same origin.
  - BUG-3: `PUT /users/{own id}` changed password or email with the session alone. It now requires `current_password`, admins included on their own account, and any password set there spends reset links.
  - BUG-4/BUG-5: passwords of 72 characters or fewer but over 72 bytes (for example with `ñ`), or containing NUL, crashed bcrypt 5 as a 500 on four routes. The shared `Password` type now refuses both with a 422.
  - F-6: long or NUL passwords at login logged a fake "stored hash could not be read" warning. They now fail without calling bcrypt.
  - F-7: one unreadable user row made `GET /users` a 500. Such rows are now skipped and logged, like incidents.
  - BUG-6, from a second review pass: reset links survived an email change and a deactivation. `PUT /users/{id}` now spends them in both cases.
- Proved the suite bites: seven regressions were introduced one at a time (tokens without `exp`, lifetime in hours instead of minutes, deactivated users let through, a removed `Depends`, the missing dummy bcrypt check, reusable reset links, an open `sanitizeNextPath`). All seven were caught.
- Formatting and linting: `uvx ruff format` and `ruff check` are clean on every changed Python file, and `npm run lint -- --fix` is clean in both apps. Jest's `coverage/` is now ignored by ESLint and git, and `.coverage` by git.
- Typechecking:
  - `uvx mypy` reports only the two known pre-existing findings.
  - `npm run typecheck` is clean in both apps.
  - The frontend tests were also type-checked once against each app's modules.
- Documentation: `docs/AUTHENTICATION.md` (the `PUT /users` rule, the byte-based password rule, `exp` required) and `docs/PASSWORD-RECOVERY.md` (a new section on when outstanding links die).

Still missing / next goals:
1. **Open questions pinned by tests, awaiting a decision** (listed in `TESTING.md`):
   - an all-spaces password is accepted;
   - a new password may equal the current one;
   - any user can list and read every account;
   - an admin can demote, deactivate or delete the last admin;
   - an account can be deleted with the session alone;
   - `PUT /profiles/me` stores `""` verbatim.
2. **Rate limiting** for login, forgot-password and change-password, and **token revocation** after a password change. These are still the biggest auth gaps, and unit tests cannot cover them.
3. A damaged user row still makes lookups of that one account answer 500. Decide whether to treat it as "no account" (which risks duplicates) or keep the 500.
4. The Jest tests live outside both apps' `tsconfig.json`, so no command type-checks them. A `tests/frontend/tsconfig.json` would close that.
5. The auth modules are still duplicated across the two apps. The shared tests now make any drift visible, but moving them into `packages/shared` would remove it.
6. The root `.gitignore` has a pre-existing typo, `.env.*.local~`: files like `.env.production.local` are not actually ignored.

## Update 2026-09-23 (later) - Centralized Incident Manager, stage 4 (frontend)

Goals accomplished:
- Built the incident manager's screens in **`uis/backoffice`**, resolving the open question from this morning's entry. The incident manager is internal - warehouse floor terminals, the CTO and the CEO - so it belongs in the backoffice console next to the supplier directory, not in the public-facing `uis/website`. Both screens sit in the `(protected)` route group. Full write-up in `docs/INCIDENTS.md`.
- **Registration form** (`/incidents/new`, `components/incidents/IncidentForm.tsx`): every model field, with `id`/`created_at`/`updated_at` stated as generated rather than faked as disabled inputs. `branch` is always visible and always required for every origin, with all five CONTEXT display names including "Central". When `origin` is `branch` the field takes an accent ring, a tinted background and the reminder "You are reporting from a specific location", wired into `aria-describedby` so the emphasis never rides on colour alone. Submitting shows a spinner, disables the button and sets `aria-busy`; the handler also returns early while a request is open, so a double tap cannot fire a second one. Success clears the fields and confirms with the title, status, branch and generated reference.
- **Incident list** (`/incidents`): filters by `status`, `origin` and `branch` held in the query string, loading and error states, a **Try again** button, and an empty state that always says why it is empty - the no-data case links to the form, the no-results case names the filters that produced it and offers to clear them.
- **Status editable from the row**, offering only the transitions the lifecycle allows and showing "Final state" where there are none. The change is optimistic so a terminal responds to the tap; a failure reapplies the status captured *before* the request and shows the reason next to the control. A confirmed change refreshes the summary.
- **Summary panel** with its own request and its own states, on the same page as the list, so neither can take the other down. Verified: killing the summary endpoint leaves the list fully working, and vice versa.
- **Nav**: added "Incidents" and "Report incident". Also fixed `isActiveLink`, which marked both as current on `/incidents/new` because one href is a prefix of the other - it now picks the longest match, so only one link ever carries `aria-current="page"`.
- **79 browser assertions** across five Playwright runs against real Chrome, the dev server and the API with the 95 seeded incidents: list + summary, interactions, form, failure modes, and the empty database. All passing. 101 backend tests still pass; typecheck, lint and production build all clean.

Decisions worth recording:
- **`lib/friendly-error.ts` is the only place that decides what a user reads about a failure.** A message is surfaced only when it arrived in the API's documented `{field, message}` shape *and* the status is 400 or 404 - the two the API writes plain language for. A 5xx, an unreadable body, an HTML error page from a proxy, a `TypeError: Failed to fetch`, or a thrown non-Error all get text written in the frontend. Without that rule `ApiError`'s own fallback ("Request failed with status 500") and the browser's network errors go straight to the screen, which is exactly what "never the raw server error text" forbids. There is also a guard rejecting any message containing a traceback, a stack frame, a `file:line`, an HTML tag or more than 300 characters.
- **The summary panel's form was chosen before its colour**, following the `dataviz` skill. `total` is the hero figure and the only one on the page. Category has nine classes - past the point where more colours help - so category, origin and branch are all a table with single-hue bars, every label and count written out, no tooltip because nothing is reachable only by hovering. Status is the one breakdown that earns colour, because its classes are states rather than identities.
- **The status palette was validated, not eyeballed, and the first attempt failed.** Mapping open to `serious` put `warning` and `serious` in adjacent tiles at normal-vision ΔE 13.6, below the 15 gate - hard to tell apart even with full colour vision. Moving open to `critical` clears both gates (CVD ΔE 11.3, normal-vision ΔE 27.6). `warning` stays 1.83:1 on white, a documented property of the fixed status palette, so it appears only as a filled mark beside dark text with an icon and a label. The numbers are recorded beside the tokens in `app/globals.css`.
- **Incident calls use `requestApi`, not `requestAuthenticatedApi`.** The API's incident routes carry no token requirement. Sending a bearer token the API does not read, through a helper whose whole job is handling a 401 that cannot happen, would describe a contract that does not exist. `services/incidents-service.ts` is the single file that changes if those routes are ever put behind auth.
- **Rows stay put when a status change makes them stop matching an active filter.** Removing the row the reader just acted on, out from under the pointer, is worse than showing it until the next load. Same behaviour as the supplier directory.

Fixed along the way:
- **A regression this morning's backend work introduced, caught only by running the app.** The `RequestValidationError` handler was registered app-wide, which turned FastAPI's 422 into a 400 on *every* route. `resetPassword` in `uis/*/services/auth-service.ts` reads any 400 as a spent reset token and replaces the form with "request a new link" - so a new password that was merely too short would have told the user their reset link had expired and sent them to restart a recovery that was working. `changePassword` has the same shape, reading a 400 as "your current password is wrong". The handler is now built by `make_validation_error_handler(prefixes)` and scoped to the incident router's own prefix, read off `incidents_router.prefix` so the two cannot drift. `tests/test_error_contract.py` pins both halves: `/api/incidents` answers 400, `/users` and `/auth/reset-password` still answer 422.
- The status control showed its generic fallback instead of the API's explanation of *why* a transition was refused, because that message arrives attached to the `status` field and the control is that field. It now prefers the field message.
- Seeded rows printed the same sentence as both title and description - the CSV had only a description, so short ones became both. The description is now shown only when it differs from the title.

Still missing / next goals:
1. **Bilingual UI.** The CONTEXT asks for the branch dropdown in the user's language, and `BRANCH_LABELS` in `packages/shared/trackflow_shared/incidents.py` already carries the Spanish names. `uis/backoffice` has no i18n layer at all, so the screens are English-only for now; adding one is its own piece of work, not something to fake per-dropdown.
2. **Authentication on the incident routes**, now that it is clear who reaches them and from where. Still a deliberate omission, not an oversight.
3. **An incident detail page.** The list carries everything the model holds, so there is nowhere to go for one incident yet - and no place to record who is handling it.
4. **The SLA quick-filter.** `SLA_CRITICAL_CATEGORIES` exists in shared code and still has no consumer; the list filters by category only through the URL, and there is no category dropdown on the panel (the brief asked for status, origin and branch).
5. **Unresolved for more than 24 hours** - what the CEO actually asked for, still unimplemented on either side. `created_at` and `status` are enough; it needs a metric on `/summary` or a filter.
6. The two pre-existing mypy errors are still open, both in files none of this work touched.

## Update 2026-09-23 - Centralized Incident Manager, stages 1-3

Goals accomplished:
- Built the data model, the historical seed and the backend for the centralized incident manager described in `contexts/centralized-incident.md`. Stages 1-3 of the milestone; the browser form and panel are the next stage. Full write-up in `docs/INCIDENTS.md`.
- **Shared vocabulary first.** `packages/shared/trackflow_shared/` is now a Python package, mapped into the wheel from `pyproject.toml` alongside `services` and `scripts`. It holds `incidents.py` (the four enumerations, `ALLOWED_TRANSITIONS`, bilingual branch labels, `SLA_CRITICAL_CATEGORIES`) and `incidents_csv.py` (the helpdesk-CSV rules and the CSV -> model maps). The seed has to produce exactly the values the API accepts, so a second copy of the category list would have drifted the first time one of them gained an entry.
- **Data model** (`services/incidents/models.py`), TinyDB table `incidents`: UUID4 `id`, required `title` (1-120) and `description` (1-4000) with whitespace stripped *before* the length check so a field of three spaces is a 400, enum `category` / `status` / `origin` / `branch`, and `created_at` / `updated_at` set by the service. `IncidentCreate` has no `id` or timestamps, so a client that sends them has them ignored.
- **Lifecycle** enforced from one adjacency map: `open -> in_progress | discarded`, `in_progress -> resolved | discarded`, `resolved` and `discarded` final. A refused move returns 400 with the reason in plain language and does not touch `updated_at`. A move to the status the incident already holds is refused for the same reason - it would change the modification timestamp without changing the incident.
- **Endpoints** under `/api/incidents`: `POST`, `GET` with `status` / `origin` / `branch` / `category` filters combining with AND, `GET /summary`, `GET /{id}`, `PATCH /{id}/status`. `/summary` is declared before `/{id}` because an incident id is an arbitrary string and the parameterised route would otherwise match the literal path. Left unauthenticated at this stage: the CONTEXT has anyone in the company reporting an incident, and no route exposes the commercially sensitive data that makes `/suppliers` token-only.
- **Empty database reads cleanly.** `GET /api/incidents` returns `[]`; `/summary` returns `total: 0` with every bucket present at zero - four statuses, nine categories, three origins, five branches - so a dashboard can render a fixed set of tiles instead of discovering an empty object.
- **Error handling centralised** in `services/core/http_errors.py`, registered app-wide rather than per router. `RequestValidationError` is remapped from FastAPI's 422-with-pydantic-dictionaries to a 400 naming one field in a sentence (`missing` -> "This field is required.", `enum` -> "Must be one of: ..."), with the `body` / `query` prefix stripped so the field is `title` rather than `body.title`; `detail` holds the first problem and `errors` holds all of them, so a form can focus one input and mark every bad field. A bare `Exception` handler makes any unhandled failure a 500 whose body names nothing about the exception - not its type, module or line - with the traceback going to the `trackflow.errors` logger. Every error response, 400 / 404 / 500 alike, has the same `{detail: {field, message}}` shape.
- **`scripts/seed_incidents.py`** loads the analyser project's CSV (copied to `data/raw/incidents-trackflow.csv`) as `origin: "customer"`, `branch: "central"` records. It reuses `validate_csv_row` rather than reimplementing the rules, so it rejects exactly the rows the analyser counted as invalid. Invalid rows are never inserted and are reported at the end, grouped by rule and then individually by CSV line number and incident id.
- **Verified against the analyser's published figures, exactly:** 100 rows, 95 inserted, 5 rejected with one row per rule; `open` 29 / `resolved` 52 / `discarded` 14; `lost_parcel` 14, `delivery_failure` 19, `returns_issue` 17, `carrier_issue` 45 (`DELAYED_DELIVERY` 38 + `DAMAGE` 7). `GET /api/incidents/summary` returns the same totals after seeding.
- **96 tests** in `tests/`, all passing. `conftest.py` gives each test its own TinyDB file by redirecting `DB_PATH` *and* clearing the `lru_cache` on the TinyDB handle - without the second half, one test's incidents leak into the next and into `data/suppliers.json`. Coverage includes all four legal transitions and all ten illegal ones, a forced unhandled exception asserted to return 500 with no traceback or file path in the body, and that no console line or issue message ever repeats a customer email.
- Added `npm run seed:incidents` and `npm run test:api`. Bumped the API description and version to 0.3.0.

Decisions worth recording:
- **Idempotency keys on the CSV `incident_id`, not on `title + created_at`.** Each seeded incident stores `source_incident_id`, an internal field excluded from `IncidentResponse` so it is not part of the API contract. The CONTEXT offers `title + created_at` as a fallback, but in the supplied export that pair repeats across 7 of the 100 rows, so keying every row on it would silently drop real incidents as duplicates. The fallback is still used for a row with no `incident_id`.
- **`GET /api/incidents/{id}` returns 404 for an unknown id, not the 400 the brief asked for.** Confirmed with the developer before implementing. It matches HTTP semantics and the existing `/suppliers/{id}`; the response body keeps the same shape as a validation error, so a client reads both the same way.
- **`branch` is `central` for every seeded record**, per the CONTEXT's mapping table and its rule that a customer-origin incident with no specific facility uses `central`. The transformation list in the brief mentioned "location -> branch", but the export's only location column is `country` (US / ES), and turning that into `la_office` / `zaragoza_office` would invent facility detail the helpdesk never recorded. Worth revisiting if the country breakdown is wanted for the CEO's Los Angeles vs. Zaragoza view - it would need a model field, not a branch guess.
- **Two CSV categories map onto `carrier_issue`.** Each target is the category whose own CONTEXT definition names the CSV case outright: `carrier_issue` is defined as "delay, damage, SLA breach", which covers both `DELAYED_DELIVERY` and `DAMAGE`. The seed prints its own category breakdown so the totals stay cross-checkable against the analyser.
- `UP042`, `UP017` and `B008` from ruff are left as-is in the new code: all three are existing conventions in `services/suppliers` and `services/users`, and matching the surrounding code beats the modernisation.

Still missing / next goals:
1. **Stage 4 - the browser form and panel.** An incident form sized for warehouse-floor terminals (large touch targets, minimal free text, branch dropdown labelled in the user's language from `BRANCH_LABELS`), a list with the four filters, and a summary panel. The `/api/incidents` contract and `docs/INCIDENTS.md` are what it builds against.
2. **Decide whether the panel goes in `uis/website` or `uis/backoffice`.** The incident manager is internal, which argues for `backoffice`, but `uis/website` already carries the protected route group and the auth provider.
3. **Authentication on the incident routes**, once the panel exists and it is clear who logs in from the warehouse floor. It is a deliberate omission now, not an oversight.
4. **A quick-filter for `SLA_CRITICAL_CATEGORIES`** in the panel - the set exists in shared code and nothing consumes it yet.
5. **Unresolved-for-more-than-24-hours** is what the CEO asked for and is not implemented anywhere. It needs no new field (`created_at` and `status` are enough) but it does need either a computed metric on `/summary` or a filter.
6. **The two pre-existing mypy errors are still open**, both in files this work did not touch: the pydantic-settings false positive in `services/core/config.py` and the `**dict[str, object]` unpacking in `services/suppliers/seed.py`.

## Update 2026-09-22 (later) - AUTH-03 frontend

Goals accomplished:
- Built the second half of AUTH-03: the three password screens, in **both** Next.js apps, on the API delivered earlier today.
- Routes added, following each app's existing structure rather than inventing a new one:
	- `uis/website`: `app/forgot-password/`, `app/reset-password/`, `app/(protected)/account/change-password/`.
	- `uis/backoffice`: `app/(auth)/forgot-password/`, `app/(auth)/reset-password/`, `app/(protected)/account/change-password/`. The public screens join the existing `(auth)` group, so they inherit the signed-out header; the protected one joins `(protected)` and is guarded by construction.
- `/forgot-password`: email field, one confirmation message, and the form locked afterwards. The email input and the submit button are both disabled and the button reads "Link sent", and the submit handler returns early once sent - so a programmatic `form.requestSubmit()` is refused too, not just a click on a disabled button.
- `/reset-password`: reads `?token=`, takes a new password plus confirmation, and on success redirects to `/login?reset=success`, where `LoginPage` renders a success banner. Two failure kinds are handled differently on purpose: a `400` means the token is dead, so the form is *replaced* by the error and a "Request a new link" button, because resubmitting cannot help; a `422` is mapped back onto the password input and the form stays, because a second attempt can succeed. A missing token shows the same replaced state without any request.
- `/account/change-password`: current password, new password and confirmation, with the match validated before any request. A `400` lands on the current-password field. Fields are cleared on success so the new password is not left sitting in the DOM.
- `/login` gained the "Forgot your password?" link under the password field, and `/account/profile` gained a link to the change-password screen, so neither new route is reachable only by typing the URL.
- Held the line on user enumeration in the client, not just the API: one confirmation string rendered from a constant for every success, so the registered and unregistered cases are character-identical; client validation that only checks the address *looks* valid and never asks the API whether it exists; and `requestPasswordReset` returning `void`, so there is deliberately nothing for a caller to inspect. A failure re-enables the form, which is safe because the route does not fail for an unknown address.
- Added `hooks/useLocationSearch.ts` to both apps, wrapping `useSyncExternalStore`. `useSearchParams` would force the calling page behind a Suspense boundary at build time (the reason `LoginPage` has always read `?next=` off `window`), and reading in an effect trips React 19's `react-hooks/set-state-in-effect`. The hook returns `null` on the server and the real query string on the client, so `/reset-password` shows "Checking your reset link..." instead of flashing a "link is missing" error at someone whose link is fine.
- Shared code rather than copying logic where it mattered:
	- `validateResetPasswordForm` and `validateChangePasswordForm` share one `newPasswordErrors` helper, so the two cannot drift apart.
	- `toFieldErrors` gained an optional alias map, so the API's snake_case field names (`new_password`, `current_password`) land on the camelCase inputs instead of falling through to a form-level message. Existing call sites were untouched.
	- `AuthField` gained `disabled:` styling, so a disabled input reads as disabled in every form, not just the new ones.
- A successful reset clears any stored token before redirecting, since it was issued against the old password. A successful change keeps the session, because the user is already signed in and proved it. Neither is a revocation story, which is still on the backlog.
- Executed formatting with auto-fix: `npm run lint -- --fix` in both apps. The first pass failed with four `react-hooks/set-state-in-effect` errors, which is what prompted the `useSyncExternalStore` hook rather than a suppression. Clean afterwards.
- Executed typechecking: `npm run typecheck` clean in both apps, and `npm run build` succeeded with all four new routes prerendered as static content.
- Attempted the test suite; still no `test` script anywhere, unchanged from every prior entry.
- Verified in a real headless browser against a running API on a scratch database: 102 checks across the two apps, all passing. Per app:
	- The `/login` link exists, points at `/forgot-password` and navigates there.
	- `/forgot-password` catches an empty and a malformed address client-side with no request sent; a registered address shows the confirmation on exactly one request; the input and button are disabled afterwards and the button reads "Link sent"; a programmatic re-submit sends nothing.
	- An unknown address produces a character-identical confirmation, a `200`, and the same locked form - the enumeration check, asserted on the rendered text rather than on the API alone.
	- `/reset-password` with no token shows the error, renders no form, and offers a link to `/forgot-password`; with a valid token it catches a mismatch and a short password client-side without a request, then redirects to `/login?reset=success` and shows the banner, leaving no stale token behind; the new password signs in and the old one does not; replaying the same link shows the error, removes the form, and offers a new link, and changes nothing.
	- `/account/change-password` sends an anonymous visitor to `/login` with the right `next`; is reachable from the profile page; catches a mismatch client-side with no request; reports a wrong current password after a real call; and on success clears the fields, keeps the session, and swaps which password works.
	- Two bugs in the verification script itself were found and fixed before trusting it: it matched the API on `127.0.0.1` while the apps call `localhost`, which made every "no request fired" assertion vacuous, and it waited on text that exists on both the source and destination page, so a navigation assertion passed before the navigation happened.
- Confirmed the disabled state is real rather than assumed: computed `opacity` settles at `0.6` and `cursor` at `not-allowed` on both the input and the button in both apps. The first screenshot was taken mid-transition and looked unstyled, which is what prompted measuring it.
- Reviewed the rendered screens at 1100px in both apps and removed a redundancy found there: the change-password subtitle repeated the signed-in email already shown in the session bar directly above it.
- Documentation: extended `docs/AUTHENTICATION-FRONTEND.md` with the route table, the anti-enumeration measures, the form lock, the query-string hook and why it exists, the recoverable-versus-not failure split, confirmation fields, field-name translation, and what happens to sessions. Updated `docs/PASSWORD-RECOVERY.md` to point at it, and added a section on the single `FRONTEND_BASE_URL` serving two apps.
- The production database was left untouched: 15 suppliers, 1 user, 1 profile. All verification ran against a scratch copy.

Future goals / still missing:
- Promote the 102 browser checks and the 111 backend checks into a committed suite. They are the closest thing this repo has to tests and they still live in a scratchpad.
- The two apps now duplicate five more files each. The case for moving `types/auth.ts`, `lib/auth.ts`, `lib/auth-storage.ts`, `hooks/useLocationSearch.ts` and the auth components into `packages/shared` is stronger than it was, since a change to the recovery rules now has to be made twice.
- Decide whether the backoffice should own the reset link instead of the website, or whether the API should learn which app a request came from.
- Carried over: rate-limiting `POST /auth/forgot-password`, a "your password was changed" notification, a guard against the console email backend running in production, refresh tokens or revocation, admin-scoping `GET /users`, and `uis/website` having no `.env.local`.

## Update 2026-09-22 (later) - AUTH-03 backend

Goals accomplished:
- Ran the mandatory memory-bank reading sequence before work: `context.md`, `projectbrief.md`, `techContext.md`, `progress.md`.
- Implemented the backend half of AUTH-03, password recovery and change. The frontend half (`/forgot-password`, `/reset-password`, `/account/change-password`) is the next stage and is deliberately not started.
- Before writing anything, restored two uncommitted working-tree edits that reverted earlier auth work, with the developer's confirmation:
	- `pyproject.toml` had lost `libpass[bcrypt]`, `python-jose[cryptography]`, `pydantic-settings` and `python-multipart` from its dependencies, plus the `seed-user` script. The venv still had the packages, so the API ran, but a `uv sync` would have pruned them and broken it.
	- `services/suppliers/db.py` had gone back to opening its own TinyDB handle instead of sharing `services/core/db.py`, which would have put two independent write caches on the same JSON file.
- Three new endpoints on the existing `/auth` router:
	- `POST /auth/forgot-password` - `{email}`, always `200` with an identical body whether or not the address is registered. The send is queued as a FastAPI background task so the two cases cannot be told apart by timing either. A deactivated account is treated exactly like a missing one.
	- `POST /auth/reset-password` - `{token, new_password}`. `400` for every way a token can fail, with one generic message; which way it actually failed goes to the log.
	- `POST /auth/change-password` - `{current_password, new_password}`, bearer token required. `400` on a wrong current password, because the session is fine and only the payload is not.
- Reset tokens are signed JWTs carrying `sub`, `jti`, `typ`, `iat` and `exp`. Signature and expiry are self-contained, so a forged or stale token is refused without a storage lookup.
- Single use is enforced by a `jti` registry in a new TinyDB table, `password_resets`. The row holds the `jti` and never the token, so a leaked database file does not hand anyone a working reset link. Rows past their expiry are purged whenever a new token is issued.
- Added a `typ` claim to every JWT: `access` for sessions, `password_reset` for reset links. Each decoder accepts only its own kind, so a reset link cannot be replayed as a bearer credential and a session cannot reset a password. Tokens minted before the claim existed are read as access tokens, so adding it signed nobody out.
- Setting a password by either route spends every outstanding reset link for that user. A reset link requested and then left unused is a live credential for its whole window, so changing the password has to close it.
- Integrated Resend (`uv add resend`, 2.47.0) in two layers that do not know about each other: `services/core/email.py` is transport only, and `services/auth/emails.py` owns the reset message. The backend is chosen by configuration rather than at the call site - Resend when `RESEND_API_KEY` is set, otherwise a console backend that logs the whole message including the link, so the flow is walkable locally without an email account. Delivery failures are caught and logged, never surfaced, since the send runs after the response.
- The email is one fluid column capped at 600px with inline styles, 16px body text, a 48px-tall button and a plain-text alternative, with no images and no external stylesheet. Verified in a real headless browser at 390px and 800px: no horizontal overflow at either width, button 308x48 on the phone viewport.
- Made the password rule one shared `Password` type in `services/users/models.py` (`Annotated[str, Field(min_length=8, max_length=72)]`) instead of a `Field` instance reused across models, so registration, admin edits, reset and change all validate identically.
- Configuration: four new variables, all documented in a reorganised `.env.example` and in the docs. `PASSWORD_RESET_TOKEN_EXPIRE_MINUTES` (default 30) is validated at 15-60 by pydantic-settings, so a value outside the ticket's window fails at startup rather than at the first reset. `RESEND_API_KEY` is never hardcoded; `.env` stays git-ignored.
- Fixed the root `npm run api:suppliers` script, which pointed at `services.suppliers.main:app` - a module that stopped existing when the API gained a composition root. It is now `npm run api` against `services.main:app`, which is what `docs/AUTHENTICATION.md` already told people to run. Added `npm run seed:user`.
- Documentation: new `docs/PASSWORD-RECOVERY.md` (endpoint contract, token design, the Resend integration and its setup, configuration table, a local walkthrough, and an explicit list of what is not covered). Updated `docs/AUTHENTICATION.md` with the three routes, the `400` status code, the new configuration, the `typ` claim, and the module map.
- Executed formatting: `ruff format --line-length 100` reports every file written in this change already clean. The two files it would reformat, `services/server.py` and `services/users/router.py`, were not touched by this work and were left alone.
- Executed linting: `ruff check --select E,F,W,I,B,UP,SIM,C4` finds nothing in the new code beyond two `UP017` suggestions to use `datetime.UTC`; those were declined because the rest of the codebase uses `datetime.now(timezone.utc)` and matching it matters more.
- Executed typechecking: `mypy --ignore-missing-imports` over the changed modules reports one error, `Settings()` missing a named argument in `services/core/config.py`. It is the standard pydantic-settings false positive and predates this work.
- Attempted the test suite; still no `test` script anywhere, unchanged from the 2026-08-23, 2026-09-19, 2026-09-20 and 2026-09-21 entries.
- Verified end to end against a running API on an isolated copy of the database: 111 checks, all passing.
	- HTTP flow (65): registration and sign-in; a known address, an unknown address and a differently-cased address all returning the same `200`; no email composed and no registry row created for an unknown address; the token's subject, type, `jti` and 30-minute lifetime; the registry storing the `jti` and not the token; rejection of a garbage string, a tampered signature, a token signed with another secret, an expired token, an unregistered `jti`, and an access token presented as a reset token, each `400` with the same generic message; a too-short new password `422` without spending the token; the happy path setting the password, the old one ceasing to work and the token being stamped used; a replay `400` that changes nothing; two concurrent links where spending the newer kills the older; change-password rejecting an absent and a malformed bearer token with `401`, a wrong current password with `400`, a short new password with `422`, and succeeding with `200`; a reset link outstanding at change time dead afterwards; reset tokens rejected as sessions by `/auth/me`, `/suppliers` and `/profiles/me`; and, at rest, no plain-text password anywhere, a bcrypt `$2b$12$` hash, user rows carrying no reset state and registry rows carrying no token material.
	- Email integration (46): backend selection for an absent, empty and present API key; the exact Resend payload shape and that the key reaches the SDK; `EmailDeliveryError` wrapping both a provider rejection and an unreachable provider; `send_password_reset_email` returning `False` rather than raising; link construction including the trailing-slash case; the message stating the expiry and single use in both parts; the mobile-readability properties listed above; and the configuration guards at 14, 15, 30, 60 and 61 minutes.
- Audited the two security requirements the developer restated, 26 further checks, all passing:
	- Expiry: a reset token always carries an `exp` 30 minutes out, inside the mandated 15-60 window. Expiry is enforced at two independent gates - the JWT `exp`, and the registry row's `expires_at`. Confirmed a correctly signed but expired token is refused even when its `jti` is live and unused, and that a live JWT whose registry row was forced to look expired is refused too. Neither changes the stored password.
	- Single use: after one successful reset the row is stamped `used_at`, three consecutive replays are refused, and the password is unchanged by all three. The JWT itself is still cryptographically valid at that point, which is the whole reason the registry exists. Siblings die too: with three links outstanding, spending one kills both the older and the newer.
	- Keys: no provider key pattern (`re_`, `SG.`, `sk-`, `AKIA`) appears in any tracked file, and no literal-looking secret assignment does either. `.env` is git-ignored, has never been committed in any branch, and `.env.example` ships `RESEND_API_KEY=` empty. The key is read in exactly one place, as a pydantic-settings field with a `None` default; the only `os.getenv` in the codebase is for `DB_PATH`.
	- Also confirmed that with a provider key present, neither the key, the reset token nor the reset link reaches the log - only an acknowledgement that a send happened. `DUMMY_HASH` in `services/core/security.py` looks like a hardcoded credential but is a fixed bcrypt hash used to equalise login timing; no account uses it.
- The production database was left untouched: 15 suppliers, 1 user, 1 profile. All verification ran against a scratch copy with the developer's account stripped out.

Future goals / still missing:
- Build the AUTH-03 frontend: `/forgot-password`, `/reset-password` reading the token from the query string, and `/account/change-password`. Decide whether it lands in `uis/website`, `uis/backoffice` or both, and point `FRONTEND_BASE_URL` at whichever serves `/reset-password`.
- Set a real `RESEND_API_KEY` and decide the sender. Until a domain is verified with Resend, `onboarding@resend.dev` only delivers to the address that owns the Resend account.
- Guard the console email backend against production. With `RESEND_API_KEY` unset the API logs the full reset link, which is a working credential in the log. That is deliberate and necessary for local development, but nothing currently stops a deployment starting in that mode. An `ENVIRONMENT` setting that refuses to start when it is `production` and no provider key is configured would close it.
- Rate-limit `POST /auth/forgot-password`. Nothing currently stops an attacker filling a real user's inbox with reset links, even though each one is cheap and every previous link dies as soon as one is used.
- Send a "your password was changed" notification, which is the usual way someone discovers an account takeover.
- Consider rejecting a new password identical to the current one, on both routes. Deliberately left out to keep this change on spec.
- Carried over from 2026-09-21 and earlier: no `test` scripts anywhere and the 111 checks above still live in a scratchpad rather than a committed suite; the auth modules are duplicated across the two UIs; there is no refresh-token or revocation story; `GET /users` is still token-only rather than admin-scoped; and `uis/website` has no `.env.local` so `/candidates` cannot load records data locally.

## Update 2026-09-22

Goals accomplished:
- Ran the mandatory memory-bank reading sequence before work: `context.md`, `projectbrief.md`, `techContext.md`, `progress.md`.
- Gave the `uis/backoffice` sign-in and registration screens the same header bar as the signed-in views, so the app no longer changes shape at the door. The wordmark links to `/`, the dashboard.
- Split `BackofficeNav` rather than duplicating it:
	- `components/common/BackofficeNavShell.tsx` holds the bar itself, the wordmark link and the Dashboard / Suppliers / Profile destinations, with an optional `actions` slot. It owns the `usePathname` active-link state and has no session of its own.
	- `components/common/BackofficeNav.tsx` is now a thin session-aware wrapper that fills `actions` with the signed-in email and the Log out button.
	- The auth screens render the shell directly, so they show the destinations without the account controls there is no session to back.
- Added an `app/(auth)/` route group with a layout that renders the shell, and moved `login/` and `register/` into it. Like `(protected)`, the group adds no URL segment, so `/login` and `/register` are unchanged. The two groups now state the app's two modes structurally.
- Removed the centred wordmark `AuthCard` used to draw, since the header bar carries the branding, and tightened the card's vertical padding to suit.
- On the auth screens the destinations still point at protected routes; following one bounces back to `/login` through the existing guard, which is the intended behaviour rather than a dead link.
- `uis/website` needed no change: its sign-in and registration screens already inherit `TrackFlowNav` from the root layout.
- Executed formatting with auto-fix and typechecking in `uis/backoffice`: both clean.
- Attempted the test suite; still no `test` script, unchanged from every prior entry.
- Verified in a real headless browser: 11 checks on the signed-out header (both screens render exactly one header, carrying the wordmark and all three destinations, with no Log out; the wordmark's href is `/` and following it returns to `/login` via the guard) and 6 on the signed-in header against a scratch database (one header, destinations intact, account email and Log out present, suppliers still load with the token, logout still works). All 17 passed.
- The production database was left untouched by this work. It now holds one user, registered by the developer through the UI while reviewing the flows; the verification account went to a scratch copy that was deleted afterwards.

Future goals / still missing:
- Carried over from 2026-09-21: no `test` scripts anywhere, the auth modules are duplicated across the two apps, there is no refresh-token or revocation story, `GET /users` is still token-only rather than admin-scoped, and `uis/website` has no `.env.local` so `/candidates` cannot load records data locally.

## Update 2026-09-21

Goals accomplished:
- Ran the mandatory memory-bank reading sequence before work: `context.md`, `projectbrief.md`, `techContext.md`, `progress.md`.
- Implemented AUTH-02: authentication flows and protected views in both Next.js apps, closing the loop opened by AUTH-01. No separate auth app was created; the flows were integrated into `uis/website` and `uis/backoffice`.
- Identified the views that require a session and protected exactly those:
	- `uis/backoffice`: `/`, `/suppliers`, `/suppliers/[id]`, `/account/profile`.
	- `uis/website`: `/candidates`, `/candidates/[id]`, `/account/profile`.
	- Left public: `uis/website/` (the Milestone 1 corporate page), `/login` and `/register` in both apps, and the static `apps/website`, which is not a Next.js app and was not touched.
- Protection is structural rather than per-page: protected routes moved into an `app/(protected)/` route group whose layout renders `AuthProvider` + `AuthGuard`. Route groups add no URL segment, so every existing path is unchanged, and any route added under that folder is protected by construction.
- The check is client-side on purpose. The token lives in `localStorage` and there is no auth cookie, so Next.js middleware cannot read it. This is recorded in `docs/AUTHENTICATION-FRONTEND.md` so the decision is not re-litigated.
- Authentication views: `/login` (email and password, error message on failure) and `/register` (email, password with confirmation, plus optional `name`/`phone`/`address`). Registration calls `POST /users`, then `POST /auth/login` with the same credentials, stores the token and redirects. A failure between the two steps is reported as "account created, sign in manually" rather than as a registration failure.
- Account view: `/account/profile` shows the email and role from `GET /auth/me` and edits name, phone and address through `PUT /profiles/me`. A cleared input is sent as an explicit null, which is how the API erases a field.
- Token lifecycle centralized: stored under `trackflow.access_token`, attached as `Authorization: Bearer <token>` by `requestAuthenticatedApi`, and cleared on logout. A 401 clears the token and dispatches a `trackflow:unauthorized` event that `AuthProvider` turns into a redirect, so expiry is handled in one place instead of at every call site. The redirect carries a `?next=` path that is sanitized to same-origin absolute paths before use.
- Every `localStorage` access is wrapped in `try`/`catch`, so a browser that blocks site data sends the user to `/login` instead of throwing.
- `uis/backoffice`: all six `/suppliers` calls now go through `requestAuthenticatedApi`. `BackofficeNav` moved into the protected layout and gained the signed-in email, a Profile link and a Log out button, so the sign-in screens render without it.
- `uis/website`: identity calls go through a new `lib/auth-api-client.ts` on `NEXT_PUBLIC_AUTH_API_URL`, separate from `lib/api-client.ts`, because `NEXT_PUBLIC_API_URL` there points at the external records API. Sending the TrackFlow bearer token to that third-party host would leak a credential; verified in the browser that it never receives one.
- The public corporate page stays inert: `TrackFlowNav` remains a server component and gained only a static `Sign in` link. Verified in the browser that loading `/` performs no token read and no identity API call, both anonymously and while signed in.
- `ApiError` now carries the decoded body alongside the flattened message, so forms map failures back onto inputs: a 422 `detail` array becomes per-field messages, a 409 on `POST /users` lands on the email field, and a 401 from login stays a form-level message because the API reports a wrong email and a wrong password identically.
- Executed formatting with auto-fix: `npm run lint -- --fix` in both UIs (clean).
- Executed typechecking: `npm run typecheck` in both UIs (clean). Added the missing `typecheck` script to `uis/website`, which only had `lint`. `npm run build` succeeded for both apps with every route accounted for.
- Attempted the test suite; neither UI has a `test` script, unchanged from the 2026-08-23, 2026-09-19 and 2026-09-20 entries.
- Verified end to end in a real headless browser against a running API on an isolated copy of the database: 57 checks, all passing.
	- Route protection (17): every protected route in both apps redirects an anonymous visitor to `/login` with the correct `next` path, and the public page renders with no token read and no identity call.
	- Token lifecycle in `uis/backoffice` (25): wrong password shows the API message and stores nothing, client-side validation runs before any request, registration validates password length and confirmation, a duplicate email surfaces the 409 on the email field, a real registration creates the account and signs in, the profile loads from `GET /auth/me` and persists through `PUT /profiles/me` across a reload, `/suppliers` and `/profiles/me` carry the bearer header, a tampered token is cleared and redirected, and logout clears the token and closes the protected view again.
	- `uis/website` (15): sign-in honours `?next=`, the session bar shows the signed-in email, the external records API receives no bearer token, the profile view works, and logout clears the token while `/` stays reachable throughout.
- The production database was left untouched: 15 suppliers, 0 users, 0 profiles. All verification ran against a scratch copy.
- Documentation: added `docs/AUTHENTICATION-FRONTEND.md` (protected-view table, route-group layout, the middleware decision, token lifecycle, module layout, form error handling, configuration) and replaced the now-stale "Known follow-up" section in `docs/AUTHENTICATION.md`, which still said the backoffice sent no token.

Future goals / still missing:
- Define and standardize test scripts (`test`) across root and UI packages, and promote the browser verification above into a committed suite. Still outstanding from the 2026-08-23, 2026-09-19 and 2026-09-20 entries.
- The auth modules are duplicated between the two apps because `localStorage` is origin-scoped and `packages/shared` is not wired into either app's build. If a third app appears, move `types/auth.ts`, `lib/auth-storage.ts`, `lib/auth.ts` and the auth components into a shared package.
- Add refresh tokens or a token-revocation story. A token stays valid until it expires, and the UI has no silent-refresh path, so a long session ends with an abrupt redirect to `/login`.
- Decide whether `GET /users` and `GET /users/{id}` should be narrowed to admin and manager, carried over from the 2026-09-20 entry.
- `uis/website` still has no `.env.local`; `NEXT_PUBLIC_AUTH_API_URL` falls back to `http://localhost:8000` and `NEXT_PUBLIC_API_URL` for the records API remains unset, so `/candidates` cannot load data locally.

## Update 2026-09-20

Goals accomplished:
- Ran the mandatory memory-bank reading sequence before work: `context.md`, `projectbrief.md`, `techContext.md`, `progress.md`.
- Implemented AUTH-01: stateless JWT authentication and route protection across the FastAPI service. No session or cookie authentication anywhere; the bearer token is the only credential.
- Restructured the API into a composition root plus domain modules, following `docs/ARCHITECTURE_PROPOSAL.md`:
	- `services/main.py` now owns the FastAPI app and CORS, and mounts every domain router. `services/suppliers/main.py` became `services/suppliers/router.py`.
	- New `services/core/`: `config.py` (pydantic-settings, validated at startup), `db.py` (shared TinyDB handle, one table per domain), `errors.py` (domain errors the routers translate to HTTP), `security.py` (bcrypt + JWT).
	- New `services/users/`, `services/profiles/`, `services/auth/`, each with models, service and router layers.
	- `services/suppliers/db.py` now delegates to `services/core/db.py` and keeps owning the `suppliers` table name, so `seed.py` was unchanged.
- `User` and `Profile` are stored in TinyDB only, in the `users` and `profiles` tables of the existing database file. The `id` is a UUID4 string rather than a TinyDB `doc_id`, because PostgreSQL tables will reference it as `user_uuid`.
- `User` holds credentials only (`id`, `email`, `hashed_password`, `is_active`, `role`, `created_at`); display name and contact data live on the one-to-one `Profile` (`id`, `user_id`, `name`, `phone`, `address`). `Role` is an `Enum` of `admin|manager|user`, so anything else is rejected with 422.
- Endpoints added: `POST/GET/PUT/DELETE /users`, `GET/PUT /profiles/me`, `POST /auth/login`, `POST /auth/token` (OAuth2 form variant that powers the Authorize button in `/docs`), `GET /auth/me`.
- `POST /users` hashes the password, accepts optional `name`/`phone`/`address` and creates the linked profile in the same operation, rolling the user row back if the profile insert fails. It always creates role `user`, so nobody can self-grant privileges at signup. `DELETE /users/{id}` removes the linked profile too.
- Added a reusable `get_current_user` dependency that reads `Authorization: Bearer <token>` via `OAuth2PasswordBearer`, decodes and validates the JWT with `python-jose`, loads the user from TinyDB, and raises 401 on any failure. A valid token for a deactivated account is 403, not 401.
- Protected 13 of 16 routes. Only `POST /users`, `POST /auth/login` and `POST /auth/token` are public. All six existing `/suppliers` routes are now token-protected, which exceeds the minimum of five.
- Authorization rules: `PUT`/`DELETE /users/{id}` are self-or-admin (403 otherwise), `role` and `is_active` are admin-only, and `/profiles/me` is scoped to the caller by construction.
- Passwords use `libpass[bcrypt]` at cost 12, capped at 72 bytes. A login against an unknown email still performs one bcrypt verification so a missing account is not faster to probe.
- Secrets moved to a git-ignored `.env` with a committed `.env.example`: `JWT_SECRET_KEY` (validated at minimum 32 chars), `JWT_ALGORITHM`, `ACCESS_TOKEN_EXPIRE_MINUTES`. Nothing is hardcoded.
- Added `uv run seed-user` to bootstrap or promote an admin, since `POST /users` deliberately cannot create one. Renamed the `api:suppliers` npm script to `api`, pointing at `services.main:app`.
- Dependencies added via `uv add`: `libpass[bcrypt]`, `python-jose[cryptography]`, `pydantic-settings`, `python-multipart`.
- Verified with a 74-check end-to-end suite against a running server on an isolated database: registration and duplicate/validation failures, login success and failure, `/profiles/me` scoping and partial updates, ownership and admin rules, deactivated accounts, all six supplier routes rejecting unauthenticated calls, and cascade deletion leaving no orphaned profile rows. Confirmed directly against the stored records that no plain-text password is persisted, that hashes are bcrypt `$2b$` cost 12, and that `User` carries no profile fields.
- Verified 401 on every token failure mode: absent header, malformed token, garbage string, wrong scheme, missing `Bearer` prefix, empty bearer, tampered payload, stripped signature, `alg=none` forgery, a `role` claim escalated to `admin`, a token signed with a different secret, an expired token, and a token whose user has been deleted.
- Confirmed `ACCESS_TOKEN_EXPIRE_MINUTES` is honoured end to end by issuing a token with a one-minute lifetime, checking `exp - iat = 60`, and re-calling the route after it lapsed.
- The production database was left untouched: 15 suppliers, 0 users, 0 profiles. All verification ran against a scratch database.
- Added `docs/AUTHENTICATION.md` covering module layout, endpoint table, status-code contract, configuration, and the manual `/docs` walkthrough.

Future goals / still missing:
- Update `uis/backoffice` to log in and send `Authorization: Bearer <token>`. Its `/suppliers` calls now return 401, which is the expected outcome of this stage and the next piece of work.
- Decide whether `GET /users` and `GET /users/{id}` should be narrowed to admin and manager. They currently require a token only, which is what the ticket specified, but listing every account's email is broad for a plain `user`.
- Add refresh tokens or a token-revocation story. Today a token stays valid until it expires; deactivating a user is caught because `get_current_user` reloads the record on every request, but there is no way to revoke a single token.
- Define and standardize test scripts (`test`) across root and UI packages, and promote the end-to-end auth checks into a committed pytest suite. Still outstanding from the 2026-08-23 and 2026-09-19 entries.
- Refresh `techContext.md`, partially addressed in this update for the auth layer.

## Update 2026-09-19

Goals accomplished:
- Ran the mandatory memory-bank reading sequence before work: `context.md`, `projectbrief.md`, `techContext.md`, `progress.md`.
- Built the Supplier Directory frontend in `uis/backoffice`, consuming the FastAPI service in `services/suppliers` at `http://localhost:8000`:
	- Foundation: `types/supplier.ts` (unions, `SUPPLIER_CATEGORIES`, `CURRENCY_BY_COUNTRY`), `types/async-state.ts`, `lib/api-client.ts`, `lib/supplier.ts` (labels, rate formatting, `validateSupplierForm`, `buildSupplierPayload`, payload normalization), `services/suppliers-service.ts` (list, detail, create, rate patch, status patch).
	- Shared UI and navigation: `components/common/StateMessage.tsx`, new `components/common/BackofficeNav.tsx` (Dashboard / Suppliers with `usePathname` active-link state) wired into `app/layout.tsx`, and `components/suppliers/SupplierStatusBadge.tsx`.
	- List and filters: `app/suppliers/page.tsx` plus `SuppliersListPage`, with server-side country/category filtering persisted to the URL via `router.replace(..., { scroll: false })`, and inline `SupplierRateEditor` / `SupplierStatusToggle` that swap the edited row in state from the API response instead of refetching the list.
	- Create form: `SupplierCreateForm` with client validation first and currency auto-derived from country as a read-only field.
	- Detail view: `app/suppliers/[id]/page.tsx` (Next.js 16 async `params`) plus `SupplierDetailPage`, reusing the same rate editor and status toggle.
	- Configuration: `.env.local` and `.env.example` with `NEXT_PUBLIC_API_URL`, `next dev -p 3001` so the backoffice does not collide with `uis/website` on port 3000, and a new `typecheck` script.
- Centralized FastAPI error handling in `lib/api-client.ts`, covering both response shapes: `{ detail: string }` for 404 and the `{ detail: [{ loc, msg, type }] }` validation array for 422, which is flattened into a readable `field: message` string.
- Executed formatting with auto-fix: `npm run lint -- --fix` in `uis/backoffice` (clean).
- Executed typechecking: `npm run typecheck` in `uis/backoffice` (clean), and `npm run build` succeeded with `/suppliers` prerendered and `/suppliers/[id]` server-rendered on demand.
- Attempted the test suite; `uis/backoffice` still has no `test` script, unchanged from the 2026-08-23 entry.
- Verified the feature end to end against the running API and a headless browser: 15 rows listed, Laser Ship and SAP WM Cloud rendered as suspended, `country=Spain` returning 6 rows and `category=carrier_international` returning 2 without a page reload, supplier creation succeeding and a 422 surfacing in the form, and rate/status edits updating the row immediately and persisting across a refresh. Data created during verification was removed afterwards, leaving the seeded directory at 15 suppliers.

Future goals / still missing:
- Define and standardize test scripts (`test`) across root and UI packages so pre-commit test validation can run consistently.
- Add baseline automated tests for `lib/api-client.ts` error extraction, `lib/supplier.ts` validation and payload building, and the suppliers service layer.
- Refresh `techContext.md`, whose "Current consumed endpoints" section still describes only the `uis/website` `/records` API and does not yet mention the suppliers service or the backoffice UI.
- Decide whether the backoffice needs pagination, supplier deletion, editing of name/country/categories, and authentication, all of which were deliberately excluded from this iteration.

## Update 2026-08-23

Goals accomplished:
- Ran the mandatory memory-bank reading sequence before work: `context.md`, `projectbrief.md`, `techContext.md`, `progress.md`.
- Executed formatting with auto-fix in both UI apps:
	- `npm --prefix uis/website run lint -- --fix`
	- `npm --prefix uis/backoffice run lint -- --fix`
- Executed typechecking in both UI apps:
	- `npx tsc --noEmit` in `uis/website`
	- `npx tsc --noEmit` in `uis/backoffice`
- Attempted to run test suites at root and UI-app levels; no `test` script is currently defined in these `package.json` files.

Future goals / still missing:
- Define and standardize test scripts (`test`) across root and UI packages so pre-commit test validation can run consistently.
- Add at least baseline automated tests (unit/integration) for critical UI service and normalization layers.

## Executive Summary

The project has a solid foundation on the frontend side, with two clear deliverables already implemented:

1. A branded static marketing website in `apps/website` (homepage + signup flow + client-side validation).
2. A functional Next.js operations UI in `uis/website` with candidate and notes CRUD interactions against an external API.

This means the project is already demonstrating product thinking, UI execution, and service-layer integration patterns. However, compared to TrackFlow's business objectives, most logistics-core capabilities (warehouse unification, carrier intelligence, returns automation, CX automation, telemetry, and executive dashboards) are still pending and currently represented mostly as narrative/UX framing rather than implemented business systems.

## Current State by Project Objective

### 1) Unified operational backbone (Mexico + Spain)

Status: In progress (early stage)

What exists:
- A typed frontend architecture that can consume external operational records (`/records` endpoints).
- Normalization utilities in `uis/website/lib/candidate.ts` and `uis/website/lib/notes.ts` that tolerate schema variations.

What's missing:
- No in-repo unified inventory model/API.
- No warehouse, carrier, returns, or ERP integration implementation.
- No shared domain model yet for TrackFlow logistics entities in `packages/shared/types/index.ts` (currently placeholder types only).

### 2) Reduce manual work through automation

Status: Not started for core logistics automation

What exists:
- Form validation and UI workflows (candidate management, notes).
- Signup form validation in `apps/website/signup.js`.

What's missing:
- No implemented automation workflows for order ingestion, carrier selection, tracking updates, return approvals, or weekly executive reports.
- `workflows/` exists structurally but automation pipelines are not implemented.

### 3) Improve decision-making with real-time dashboards

Status: Early UI groundwork

What exists:
- Tracker UI includes list/search/filter and detail views that simulate dashboard-like workflow for candidate operations.
- Branded visual system and reusable status UI component (`StateMessage`).

What's missing:
- No real-time operational KPIs (shipments, delivery performance, returns, CSAT, costs).
- No telemetry/data pipeline feeding dashboards.
- No executive dashboard implementation.

### 4) Increase service quality with proactive support

Status: Not started (business capability)

What exists:
- Branded web presence and contact/signup pathways.

What's missing:
- No bilingual support agent.
- No RAG knowledge base.
- No unified ticketing model.
- No proactive alerting or sentiment analysis.

### 5) Strengthen scalability and resilience

Status: Foundation only

What exists:
- Separation of concerns: static site, Next.js UI, service layer, normalization helpers.
- Strict TypeScript setup in the Next.js UI and clear API abstraction via `api-client.ts`.

What's missing:
- No centralized logging/monitoring.
- No health checks, no alerting, no incident workflow automation.
- No deployment pipeline or runtime observability standards documented.

## Implemented Assets (Verified)

### Product/UI Deliverables

- `apps/website/index.html`
	- Corporate landing page aligned to TrackFlow narrative.
	- SEO/social metadata + structured data.
	- Responsive layout and dark mode toggle.

- `apps/website/signup.html` + `apps/website/signup.js`
	- Multi-section onboarding form mapped to TrackFlow operational realities.
	- Client-side validation with inline feedback and accessibility attributes.

- `uis/website`
	- Candidate list page with load/error/success states.
	- Search + filter by status/stage via query params.
	- Candidate creation modal (POST `/records`).
	- Candidate detail page with:
		- Status/stage update (PATCH `/records/:id`)
		- Full profile update (PUT `/records/:id`)
		- Notes list/create/delete (`/records/:id/notes`)

### Technical Building Blocks

- `uis/website/lib/api-client.ts`
	- Base URL handling and request wrapper.
	- Centralized HTTP error handling.

- `uis/website/lib/candidate.ts`
	- Payload normalization and flexible field mapping.
	- Candidate form validation and data transformation helpers.

- `uis/website/lib/notes.ts`
	- Notes payload normalization from multiple possible API shapes.

- `uis/website/services/*.ts`
	- Service-layer abstraction for API calls.

## Gaps and Risks Right Now

1. Backend dependency risk:
- The tracker requires `NEXT_PUBLIC_API_URL` and external endpoints; without them, flows break at runtime.

2. Domain mismatch risk:
- Current implemented app domain is "talent pipeline" while business objectives focus on logistics operations. The architecture is reusable, but domain alignment work is still needed.

3. Data contract instability risk:
- Extensive field normalization suggests upstream payloads may be inconsistent; this can slow feature velocity and increase bugs.

4. Delivery risk for later milestones:
- No telemetry, pipeline, RAG, agent, or workflow implementations yet, which are required for mid/late milestones.

## Recommended Next Steps

## Phase 1 (Immediate: 3-5 days) - Align scope and unblock end-to-end delivery

1. Define the canonical TrackFlow domain schema in `packages/shared/types/index.ts`.
2. Decide if `uis/website` will be repurposed to logistics entities (recommended) or kept as a separate demo UI.
3. Create a minimal backend contract document for:
	 - inventory
	 - shipments/tracking
	 - carriers
	 - returns
	 - tickets/CX
4. Add `.env.example` and setup docs for `NEXT_PUBLIC_API_URL` and required endpoints.

Deliverable:
- Shared domain types + API contract v1 + environment setup baseline.

## Phase 2 (Near term: 1-2 weeks) - Build first logistics vertical slice

Target one complete workflow first:
- "Shipment tracking and incident visibility"

Scope:
1. Implement backend endpoints (or mock service if backend is out of scope this sprint).
2. Build a Next.js operations page for shipment list/detail and status timeline.
3. Add basic KPIs: on-time %, delayed shipments, incidents by carrier.
4. Add tests for service adapters and normalization logic.

Deliverable:
- One production-like vertical slice that maps directly to TrackFlow operations pain.

## Phase 3 (Following 2-4 weeks) - Add automation + observability

1. Workflow automation (n8n or script-based):
	 - scheduled weekly executive summary generation
	 - alerting for delivery delay thresholds
2. Telemetry baseline:
	 - structured logs
	 - API error-rate tracking
	 - basic health dashboard
3. Returns automation MVP:
	 - rule-based approval engine (start with deterministic rules)

Deliverable:
- First automation and observability capabilities tied to measurable ops impact.

## Phase 4 (After core ops baseline) - AI capabilities

1. RAG knowledge base for CX policies and SOPs (ES/EN).
2. Bilingual support assistant for top repetitive intents (tracking + return status).
3. Carrier recommendation assistant with transparent rule explanations.

Deliverable:
- AI features built on top of stable operational data and workflows.

## Priority Backlog (Ordered)

1. Canonical logistics data model + shared types.
2. Backend/API contract for core entities.
3. First operations dashboard vertical slice.
4. Automated weekly report generation.
5. Telemetry/monitoring foundation.
6. Returns automation MVP.
7. CX RAG + assistant.

## Suggested Definition of "Next Milestone Done"

The next milestone should be considered complete when all of the following are true:

1. At least one logistics workflow is fully functional end-to-end (UI + API + data).
2. KPI widgets are driven by real endpoint data (not static placeholders).
3. Errors and empty states are handled across list/detail views.
4. Minimum test coverage exists for data normalization and service layer logic.
5. A short runbook explains how to run frontend + API + environment locally.
