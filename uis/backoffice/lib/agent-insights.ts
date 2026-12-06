/**
 * Agent insights (`/agent-insights`): how the first-line CX agent behaves, for staff.
 *
 * - `GET /agent/guardrails/summary`: how often each guardrail fired (SEC-114 harness);
 * - `GET /agent/memory`: the team memories the agent may recall (MEM-092);
 * - `GET /agent/runs/{run_id}`: one run's trace, for the staff member who ran it.
 *
 * Every reply is validated before a component renders it.
 */

import { ApiError, parseResponseJson, requestAuthenticatedApi } from "@/lib/api-client";
import { describeError, type ErrorCopy } from "@/lib/friendly-error";

export const AGENT_INSIGHTS_PATH = "/agent-insights";

export type GuardrailCount = { guardrail: string; action: string; failure_type: string; count: number; runs: number };

export type GuardrailSummary = {
  since: string | null;
  until: string | null;
  runs: number;
  total: number;
  by_failure_type: Record<string, number>;
  by_guardrail: Record<string, number>;
  counts: GuardrailCount[];
};

export type AgentMemory = {
  memory_id: string;
  category: string;
  scope: string;
  content: string;
  approved_by: string;
  approved_at: string;
  valid_until: string;
};

export type AgentTraceEvent = {
  seq: number;
  attempt: number;
  kind: string;
  name: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  duration_ms: number | null;
  input: unknown;
  output: unknown;
  error_type: string | null;
  error_message: string | null;
};

export type AgentRunTrace = {
  run_id: string;
  conversation_id: string | null;
  graph_version: string;
  question: string;
  status: string;
  outcome: string | null;
  answer: string | null;
  attempts: number;
  started_at: string;
  finished_at: string | null;
  error_node: string | null;
  error_type: string | null;
  sources: string[];
  events: AgentTraceEvent[];
};

class InsightsResponseError extends Error {}

const UNREADABLE =
  "The agent service returned something this page cannot read. Please try again, and contact TrackFlow Tech if it keeps happening.";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === "string";
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isNullableString = (value: unknown) => value === null || isString(value);
const isCountMap = (value: unknown) => isRecord(value) && Object.values(value).every(isNumber);

export function isGuardrailSummary(value: unknown): value is GuardrailSummary {
  return (
    isRecord(value) &&
    isNullableString(value.since) &&
    isNullableString(value.until) &&
    isNumber(value.runs) &&
    isNumber(value.total) &&
    isCountMap(value.by_failure_type) &&
    isCountMap(value.by_guardrail) &&
    Array.isArray(value.counts) &&
    value.counts.every(
      (row) =>
        isRecord(row) &&
        isString(row.guardrail) &&
        isString(row.action) &&
        isString(row.failure_type) &&
        isNumber(row.count) &&
        isNumber(row.runs),
    )
  );
}

export function isMemoryList(value: unknown): value is { memories: AgentMemory[] } {
  return (
    isRecord(value) &&
    Array.isArray(value.memories) &&
    value.memories.every(
      (memory) =>
        isRecord(memory) &&
        ["memory_id", "category", "scope", "content", "approved_by", "approved_at", "valid_until"].every((key) =>
          isString(memory[key]),
        ),
    )
  );
}

export function isAgentRunTrace(value: unknown): value is AgentRunTrace {
  return (
    isRecord(value) &&
    isString(value.run_id) &&
    isNullableString(value.conversation_id) &&
    isString(value.graph_version) &&
    isString(value.question) &&
    isString(value.status) &&
    isNullableString(value.outcome) &&
    isNullableString(value.answer) &&
    isNumber(value.attempts) &&
    isString(value.started_at) &&
    isNullableString(value.finished_at) &&
    Array.isArray(value.sources) &&
    value.sources.every(isString) &&
    Array.isArray(value.events) &&
    value.events.every(
      (event) =>
        isRecord(event) &&
        isNumber(event.seq) &&
        isString(event.kind) &&
        isString(event.name) &&
        isString(event.status) &&
        isString(event.started_at) &&
        (event.duration_ms === null || isNumber(event.duration_ms)),
    )
  );
}

async function insightsRequest<T>(path: string, check: (value: unknown) => value is T): Promise<T> {
  const response = await requestAuthenticatedApi(path, { cache: "no-store" });
  const value = await parseResponseJson(response);
  if (!check(value)) throw new InsightsResponseError(UNREADABLE);
  return value;
}

/** Guardrail triggers since `since` (ISO), or ever. */
export function getGuardrailSummary(since?: string): Promise<GuardrailSummary> {
  const query = since ? `?since=${encodeURIComponent(since)}` : "";
  return insightsRequest(`/agent/guardrails/summary${query}`, isGuardrailSummary);
}

export async function getAgentMemories(): Promise<AgentMemory[]> {
  return (await insightsRequest("/agent/memory", isMemoryList)).memories;
}

export function getAgentRun(runId: string): Promise<AgentRunTrace> {
  return insightsRequest(`/agent/runs/${encodeURIComponent(runId)}`, isAgentRunTrace);
}

const INSIGHTS_ERROR_COPY: ErrorCopy = {
  offline: "Could not reach the agent service. Check your connection and try again.",
  server:
    "The agent service is having trouble right now. Please try again in a moment, and contact TrackFlow Tech if it keeps happening.",
};

export function describeInsightsError(error: unknown): string {
  if (error instanceof InsightsResponseError) return error.message;
  if (error instanceof ApiError) {
    if (error.status === 404) {
      return "That run was not found. A trace is shown only to the staff member who asked the question.";
    }
    if (error.status === 403) return "Agent insights are available to TrackFlow staff only.";
  }
  return describeError(error, INSIGHTS_ERROR_COPY.server, INSIGHTS_ERROR_COPY).message;
}

/** "knowledge_base" -> "Knowledge base". */
export function humanize(value: string): string {
  const words = value.replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isRunId(value: string): boolean {
  return UUID_PATTERN.test(value.trim());
}
