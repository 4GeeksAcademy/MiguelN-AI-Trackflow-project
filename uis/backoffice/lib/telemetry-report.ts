/**
 * The telemetry technical report (`/telemetry-report`), through the async task queue (DEV-55).
 *
 * `POST /telemetry/report` queues the report for a period and answers with a task id at
 * once; `GET /tasks/{task_id}` says `pending`, `started`, `success` (with the report) or
 * `failure`. The worker (Celery over Redis) computes it from the stored telemetry events.
 */

import { ApiError, parseResponseJson, requestAuthenticatedApi } from "@/lib/api-client";
import { describeError, type ErrorCopy } from "@/lib/friendly-error";

export const TELEMETRY_REPORT_API = "/telemetry/report";
export const TASKS_API = "/tasks";

export type TaskState = "pending" | "started" | "success" | "failure";

export type DailyEvents = { date: string; events: number; sessions: number; event_types: number; partial_day: boolean };
export type ErrorRateByType = { date: string; error_class: string; errors: number; requests: number; error_rate: number | null };
export type RouteLatency = {
  date: string;
  method: string;
  route_template: string;
  samples: number;
  requests: number;
  p50_ms: number;
  p95_ms: number;
  mean_ms: number;
  max_ms: number;
  error_rate: number;
};
export type EventTypeShare = { date: string; event_type: string; events: number; share: number };

export type TelemetryReport = {
  period: { from: string; to: string };
  metrics: {
    events_per_day: DailyEvents[];
    error_rate_by_type: ErrorRateByType[];
    latency_by_route: RouteLatency[];
    event_type_share: EventTypeShare[];
  };
};

class TelemetryReportResponseError extends Error {}

const UNREADABLE =
  "The report service returned something this page cannot read. Please try again, and contact TrackFlow Tech if it keeps happening.";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === "string";
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

function allRecords(value: unknown, check: (item: Record<string, unknown>) => boolean): boolean {
  return Array.isArray(value) && value.every((item) => isRecord(item) && check(item));
}

export function isTelemetryReport(value: unknown): value is TelemetryReport {
  if (!isRecord(value) || !isRecord(value.period) || !isRecord(value.metrics)) return false;
  const metrics = value.metrics;
  return (
    isString(value.period.from) &&
    isString(value.period.to) &&
    allRecords(
      metrics.events_per_day,
      (d) => isString(d.date) && isNumber(d.events) && isNumber(d.sessions) && isNumber(d.event_types),
    ) &&
    allRecords(
      metrics.error_rate_by_type,
      (e) => isString(e.date) && isString(e.error_class) && isNumber(e.errors) && isNumber(e.requests),
    ) &&
    allRecords(
      metrics.latency_by_route,
      (r) =>
        isString(r.method) &&
        isString(r.route_template) &&
        isNumber(r.requests) &&
        isNumber(r.p50_ms) &&
        isNumber(r.p95_ms) &&
        isNumber(r.error_rate),
    ) &&
    allRecords(metrics.event_type_share, (s) => isString(s.event_type) && isNumber(s.events))
  );
}

/** Queues the report for `[start, end)` (ISO dates or datetimes, read as UTC). Returns the task id. */
export async function requestTelemetryReport(start?: string, end?: string): Promise<string> {
  const params = new URLSearchParams();
  if (start) params.set("start_date", start);
  if (end) params.set("end_date", end);
  const query = params.toString();
  const response = await requestAuthenticatedApi(`${TELEMETRY_REPORT_API}${query ? `?${query}` : ""}`, {
    method: "POST",
    cache: "no-store",
  });
  const value = await parseResponseJson(response);
  if (!isRecord(value) || !isString(value.task_id)) {
    throw new TelemetryReportResponseError(UNREADABLE);
  }
  return value.task_id;
}

export type TaskStatus = { status: TaskState; report: TelemetryReport | null };

export async function getReportTask(taskId: string): Promise<TaskStatus> {
  const response = await requestAuthenticatedApi(`${TASKS_API}/${encodeURIComponent(taskId)}`, { cache: "no-store" });
  const value = await parseResponseJson(response);
  if (!isRecord(value) || !["pending", "started", "success", "failure"].includes(value.status as string)) {
    throw new TelemetryReportResponseError(UNREADABLE);
  }
  const status = value.status as TaskState;
  if (status === "success") {
    if (!isTelemetryReport(value.result)) throw new TelemetryReportResponseError(UNREADABLE);
    return { status, report: value.result };
  }
  return { status, report: null };
}

const REPORT_ERROR_COPY: ErrorCopy = {
  offline: "Could not reach TrackFlow. Check your connection and try again.",
  server:
    "The report service is having trouble right now. Please try again in a moment, and contact TrackFlow Tech if it keeps happening.",
};

export function describeTelemetryReportError(error: unknown): string {
  if (error instanceof TelemetryReportResponseError) return error.message;
  if (error instanceof ApiError) {
    if (error.status === 503) {
      return "The task queue is not running, so the report cannot be prepared. Ask TrackFlow Tech to start Redis and the worker (npm run worker).";
    }
    if (error.status === 404) return "The report expired or was never queued. Generate it again.";
    if (error.status === 422) return "That period is not valid: the first day must come before the last one.";
  }
  return describeError(error, REPORT_ERROR_COPY.server, REPORT_ERROR_COPY).message;
}

/** Each event type's events summed over the period, largest first. */
export function eventTypeTotals(report: TelemetryReport): { eventType: string; events: number }[] {
  const totals = new Map<string, number>();
  for (const row of report.metrics.event_type_share) {
    totals.set(row.event_type, (totals.get(row.event_type) ?? 0) + row.events);
  }
  return [...totals.entries()]
    .map(([eventType, events]) => ({ eventType, events }))
    .sort((a, b) => b.events - a.events);
}

/** Each route's requests summed and its worst daily p95, slowest first. */
export function routeTotals(report: TelemetryReport): { route: string; requests: number; p95: number; errorRate: number }[] {
  const byRoute = new Map<string, { requests: number; p95: number; errors: number }>();
  for (const row of report.metrics.latency_by_route) {
    const key = `${row.method} ${row.route_template}`;
    const entry = byRoute.get(key) ?? { requests: 0, p95: 0, errors: 0 };
    entry.requests += row.requests;
    entry.p95 = Math.max(entry.p95, row.p95_ms);
    entry.errors += row.error_rate * row.requests;
    byRoute.set(key, entry);
  }
  return [...byRoute.entries()]
    .map(([route, entry]) => ({
      route,
      requests: entry.requests,
      p95: entry.p95,
      errorRate: entry.requests ? entry.errors / entry.requests : 0,
    }))
    .sort((a, b) => b.p95 - a.p95);
}
