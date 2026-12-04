/**
 * The helpdesk export analyser behind "Analyze helpdesk CSV" (`/incidents/analysis`).
 *
 * The API runs the same analysis as `python analyze.py` (trackflow_shared.incidents_analysis),
 * so the screen and the console report agree on every figure. Nothing is stored: each call
 * uploads the file again. Every reply is validated before a component renders it.
 */

import { ApiError, parseResponseJson, requestAuthenticatedApi } from "@/lib/api-client";
import { describeError, type ErrorCopy } from "@/lib/friendly-error";

export const ANALYSIS_API = "/api/incidents/analysis";
export const ANALYSIS_EXPORT_API = "/api/incidents/analysis/export";
export const MAX_ANALYSIS_UPLOAD_MB = 5;

export type RuleCount = { rule: string; label: string; count: number };
export type ShareCount = { key: string; count: number; share_pct: number };
export type ScoreCount = { score: number; label: string; count: number };

export type IncidentAnalysis = {
  filename: string;
  total_records: number;
  valid_records: number;
  invalid_records: number;
  invalid_by_rule: RuleCount[];
  by_category: ShareCount[];
  by_status: ShareCount[];
  by_country: ShareCount[];
  satisfaction: {
    closed_records: number;
    scored_records: number;
    average: number | null;
    distribution: ScoreCount[];
  };
  invalid_rows: { line: number; incident_id: string; rules: string[] }[];
};

class AnalysisResponseError extends Error {}

const UNREADABLE =
  "The incident service returned an analysis this page cannot read. Please try again, and contact TrackFlow Tech if it keeps happening.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isInt = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isString = (value: unknown): value is string => typeof value === "string";

function isShares(value: unknown): value is ShareCount[] {
  return (
    Array.isArray(value) &&
    value.every((item) => isRecord(item) && isString(item.key) && isInt(item.count) && isNumber(item.share_pct))
  );
}

export function isIncidentAnalysis(value: unknown): value is IncidentAnalysis {
  if (!isRecord(value) || !isRecord(value.satisfaction)) return false;
  const satisfaction = value.satisfaction;
  return (
    isString(value.filename) &&
    isInt(value.total_records) &&
    isInt(value.valid_records) &&
    isInt(value.invalid_records) &&
    Array.isArray(value.invalid_by_rule) &&
    value.invalid_by_rule.every(
      (item) => isRecord(item) && isString(item.rule) && isString(item.label) && isInt(item.count),
    ) &&
    isShares(value.by_category) &&
    isShares(value.by_status) &&
    isShares(value.by_country) &&
    isInt(satisfaction.closed_records) &&
    isInt(satisfaction.scored_records) &&
    (satisfaction.average === null || isNumber(satisfaction.average)) &&
    Array.isArray(satisfaction.distribution) &&
    satisfaction.distribution.every(
      (item) => isRecord(item) && isInt(item.score) && isString(item.label) && isInt(item.count),
    ) &&
    Array.isArray(value.invalid_rows) &&
    value.invalid_rows.every(
      (row) =>
        isRecord(row) &&
        isInt(row.line) &&
        isString(row.incident_id) &&
        Array.isArray(row.rules) &&
        row.rules.every(isString),
    )
  );
}

function asForm(file: File): FormData {
  const form = new FormData();
  form.append("file", file, file.name);
  return form;
}

export async function analyzeIncidentExport(file: File): Promise<IncidentAnalysis> {
  // No Content-Type: the browser sets multipart/form-data with its boundary.
  const response = await requestAuthenticatedApi(ANALYSIS_API, { method: "POST", body: asForm(file), cache: "no-store" });
  const value = await parseResponseJson(response);
  if (!isIncidentAnalysis(value)) {
    throw new AnalysisResponseError(UNREADABLE);
  }
  return value;
}

/** The metrics CSV (one row per metric) and the file name the API chose for it. */
export async function downloadAnalysisExport(file: File): Promise<{ filename: string; content: string }> {
  const response = await requestAuthenticatedApi(ANALYSIS_EXPORT_API, {
    method: "POST",
    body: asForm(file),
    cache: "no-store",
  });
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? "incidents_metrics.csv";
  return { filename, content: await response.text() };
}

/** The rule labels the API sent, keyed by rule, for the invalid-rows table. */
export function ruleLabels(analysis: IncidentAnalysis): Record<string, string> {
  return Object.fromEntries(analysis.invalid_by_rule.map((rule) => [rule.rule, rule.label]));
}

export const ANALYSIS_ERROR_COPY: ErrorCopy = {
  offline: "Could not reach the incident service. Check your connection and try again.",
  server:
    "The incident service is having trouble right now. Please try again in a moment, and contact TrackFlow Tech if it keeps happening.",
};

const STATUS_COPY: Record<number, string> = {
  403: "Helpdesk analysis is available to TrackFlow staff (admin or manager accounts) only.",
  413: `That file is larger than ${MAX_ANALYSIS_UPLOAD_MB} MB.`,
  415: "That file is not a CSV. Export the helpdesk incidents as .csv and try again.",
};

/** The API's own sentence for a 422 (empty, not UTF-8, missing columns); our copy otherwise. */
export function describeAnalysisError(error: unknown): string {
  if (error instanceof AnalysisResponseError) return error.message;
  if (error instanceof ApiError) {
    if (STATUS_COPY[error.status]) return STATUS_COPY[error.status];
    if (error.status === 422 && isRecord(error.payload) && isRecord(error.payload.detail)) {
      const message = error.payload.detail.message;
      if (isString(message) && message.trim()) return message;
    }
  }
  return describeError(error, ANALYSIS_ERROR_COPY.server, ANALYSIS_ERROR_COPY).message;
}
