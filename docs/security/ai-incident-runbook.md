# AI incident runbook: respond and recover

_NIST audit, 2026-11-30: the Respond and Recover functions. Briefing: [AI-integration-secure-practices.md](../../AI-integration-secure-practices.md) §2 (GDPR and CCPA/CPRA). The components and their owners are in the [AI systems inventory](ai-inventory.md)._

Use this runbook when an AI component may have:
- shown data to someone who must not see it;
- followed an instruction it should have ignored;
- run up unexpected cost;
- had a credential exposed.

**Roles.**
- **Incident lead:** Andrés Kim (CTO). He runs the steps below and keeps the timeline.
- **The affected component's business owner:** judges the impact on their data (see the inventory).
- **Miguel Torres:** handles any brand (B2B) client contact.
- **The DPO:** not named yet (a Govern action in the NIST report). Until one is, the incident lead also owns the regulator notifications.

**Start a timeline at once.** UTC times: when the incident was detected, by whom, and every step taken. The GDPR clock starts when TrackFlow becomes aware of a personal-data breach, not when the investigation ends.

## 1. Signals that start it

| Signal | Where to see it |
| --- | --- |
| A burst of guardrail events (injection blocked, output withheld, content quarantined) | `npm run agent -- guardrails --since <ISO time> --recent 50`; `GET /agent/guardrails/summary` (staff); the `api.agent.guardrails` log |
| Refused or throttled requests (401/403/429) from one account or address | The `api.security` log (one sanitized line per event) |
| MCP calls refused (`human_confirmation_required`, `insufficient_scope`, `inventory_read_only`) or `auth_rejected` bursts | `logs/mcp_tool_calls.jsonl` (`MCP_AUDIT_LOG_PATH`) |
| An RFP discarded with the flag `prompt_injection`, or a convert event with `guard` findings | `npm run rfp -- show <id>`, `npm run rfp -- trace <id>` |
| A person reports an answer showing someone else's data | Support, sales or the client |
| The gateway bill or request volume jumps | The 4Geeks gateway's dashboard; `api.security` `rate_limited` lines |

## 2. Contain (first hour)

1. **Pause the AI features: the kill switch.**
   - Set `AI_MODEL_CALLS_ENABLED=false` in the API's environment: the root `.env` locally, `/etc/trackflow` on a server.
   - Restart the API and the worker (settings are read once at start-up).
   - From then on:
     - the assistant, the agent, new chat sessions, RFP uploads and RFP change requests answer 503 "TrackFlow's AI features are paused";
     - a chat message gets an `ai_paused` event;
     - nothing in the background can reach a model, because the check sits where every model call gets its key.
   - Approving and rejecting RFP sections keep working: they need no model.
   - Check it worked: `POST /knowledge/query` with any signed-in account returns 503 with that message.
2. **If a credential may be exposed, rotate it now** (table below). Rotation cuts off whoever copied it. The pause only stops TrackFlow's own calls.
3. **If an MCP client misbehaved:** disable it in Auth0 (Applications), so its tokens stop being issued. The MCP server rejects an expired token on the next call.
4. **Don't delete anything yet.** The evidence in section 3 is what sizes the breach.

### Credentials: where each lives and how to rotate it

| Secret | Where it lives | How to rotate | Side effect |
| --- | --- | --- | --- |
| `LLM_API_KEY` (and `EMBEDDING_API_KEY` if separate) | API environment | New key from the 4Geeks gateway; revoke the old one there; restart | None for users |
| `QDRANT_API_KEY` | API environment and the `qdrant` service | `python -c "import secrets; print(secrets.token_urlsafe(32))"`; set it in `.env`; `docker compose up -d --force-recreate qdrant api` | None |
| `JWT_SECRET_KEY` | API environment | A new random value of at least 32 characters; restart | **Signs everyone out**; unused reset links stop working |
| `DATABASE_URL` password | API environment | Supabase dashboard → Database → reset password; update `.env`; restart | None |
| `SUPABASE_SECRET_KEY` | API environment | Supabase dashboard → API keys; it bypasses RLS, so rotate it first if the server was compromised | None |
| `RESEND_API_KEY` | API environment | Resend dashboard | None |
| `AGENT_OAUTH_CLIENT_SECRET`, `MCP_TESTER_CLIENT_SECRET` | API environment / MCP tester | Auth0 → Application → rotate secret | The agent's MCP lookups fail until updated |
| `MCP_INVENTORY_PASSWORD` | MCP server environment | Change the service account's password (`MCP_INVENTORY_EMAIL`, a `manager` account) through `POST /auth/change-password`, then set the new value | The MCP tools answer `upstream_auth_failed` until updated |

On a server, the environment file is `640 root:trackflow-app` ([hardening.md](hardening.md)). On the developer Mac, `.env` should be `600`.

## 3. Collect evidence (before fixing)

Copy each item into a dated folder outside the repository and record its SHA-256 next to the timeline.

- **Agent runs:** `npm run agent -- runs`, then `npm run agent -- trace <run_id> --json` for each suspicious run. These show every node, every routing decision with its reason, and the answer. Copy the trace store file (`AGENT_STORE_PATH`), which also holds the `guardrail_events` table.
- **Guardrails:** `npm run agent -- guardrails --since <time> --json`.
- **Knowledge assistant:** its guardrail events are in the same store, with `run_id` starting `knowledge-`; the `api.knowledge` log has one outcome line per question.
- **Chat:** the chat store (`AGENT_CHAT_PATH`) has every message of the sessions involved.
- **Team memory:** `npm run agent -- memory log` (append-only) and the memory store (`AGENT_MEMORY_PATH`).
- **MCP:** `logs/mcp_tool_calls.jsonl`: tool, client, scopes, outcome, upstream call. Free text is logged as its length only.
- **RFP:** `npm run rfp -- trace <id> --json`, plus the original PDF in `data/raw/rfp/<id>.pdf`.
- **API logs:** the `api.security`, `api.agent.guardrails` and `api.knowledge` lines for the window.

## 4. Assess

Answer these in the timeline:
1. **Which data, and whose?**
   - B2C: recipients' names, emails, addresses, orders.
   - B2B: a brand's volumes, contracts or incidents.
   - The sensitive categories are in the briefing, §2.
2. **How many people, and where?** Spain or the EU means GDPR. California means CCPA/CPRA.
3. **Reached whom?** An unauthorized person is a breach. A model provider receiving personal data in a prompt is processing, covered by the data processing agreement; it is not a breach unless the provider itself reports one.
4. **Is it still happening?** The kill switch should mean no.

## 5. Notify

- **GDPR, Spain/EU (AEPD).**
  - A personal-data breach likely to put people's rights at risk is notified to the AEPD within **72 hours** of becoming aware of it. Use the AEPD's electronic office. If the 72 hours pass, explain the delay.
  - The notice gives:
    - the nature of the breach;
    - the categories and approximate number of people and records;
    - a contact point;
    - the likely consequences;
    - the measures taken.
  - If the risk to people is **high**, tell them too, without undue delay.
  - Record every breach in the internal register, notified or not.
- **CCPA/CPRA, California.**
  - Notify affected California residents in the most expedient time possible and without unreasonable delay (Civil Code §1798.82).
  - If more than 500 residents are affected, also send a sample notice to the California Attorney General.
- **Brand clients (B2B).** Many contracts require notice when the brand's confidential data is involved. Miguel Torres contacts each brand concerned.
- **The gateway provider.** If the incident started on its side, ask for its incident report under the data processing agreement.

Each notice says what happened, which data, what TrackFlow has done (paused the feature, rotated keys, fixed the cause), what the person can do, and whom to contact.

## 6. Recover

1. **Fix the cause before resuming.**
   - Add the phrasing that got through to the guard: a rule in `packages/shared/trackflow_shared/guardrails/`, a case in `data/eval/agent/harness-cases.json`, or a test in `tests/security/`.
   - Run `npm run security:ai` and `npm run security:ai:probe` (0 open items expected).
2. **If the knowledge base was tampered with:**
   - check `docs/company-knowledge-base/` against git (`git status`, `git log`);
   - re-index with `npm run rag:setup`, which uses deterministic IDs and deletes stale points, so the collection matches the repository again.
3. **If a poisoned team memory was approved:**
   - find it with `npm run agent -- memory list` and `memory show <id>`;
   - there is **no command yet to retire one memory** (roadmap R-10 in the NIST report); until there is, remove it from `AGENT_MEMORY_PATH` in a reviewed change and record it in the timeline.
4. **Interrupted work:**
   - `npm run agent -- resume <run_id>` for a failed agent run;
   - `npm run rfp -- reprocess <id>` for a failed or discarded RFP;
   - `npm run rfp -- resume <id>` for a stopped approval.
5. **Resume:**
   - set `AI_MODEL_CALLS_ENABLED=true` and restart;
   - check one staff question (`npm run agent -- ask "What is the return window in Spain?"`) and one customer question;
   - watch `npm run agent -- guardrails --since <resume time>` for the next hour.
6. **Review within five working days:**
   - the timeline;
   - the root cause;
   - which NIST function failed (detect late? contain slow?);
   - the new tests;
   - updates to the inventory, the NIST report and this runbook.
