/**
 * HTTP access to `/api/incidents`.
 *
 * Every call carries the session token (`requestAuthenticatedApi`): since the OWASP
 * Top 10 audit (SEC-02, 2026-11-30) the incident routes are staff-only, so a call
 * without a token is a 401 and a customer account gets 403. Until then the routes
 * needed no token and this file used `requestApi`; the audit's change landed here,
 * as this comment said it would.
 */

import { parseResponseJson, requestAuthenticatedApi } from "@/lib/api-client";
import { track } from "@/services/telemetry-service";
import {
  normalizeIncident,
  normalizeIncidentCreated,
  normalizeIncidents,
  normalizeIncidentSummary,
} from "@/lib/incident";
import type {
  Incident,
  IncidentCreatePayload,
  IncidentCreated,
  IncidentFilters,
  IncidentStatus,
  IncidentSummary,
} from "@/types/incident";

const JSON_HEADERS = { "Content-Type": "application/json" };

/** Only set filters are sent, so an empty selection means "no filter" not "match empty". */
function buildIncidentsQuery(filters?: Partial<IncidentFilters>): string {
  const params = new URLSearchParams();

  if (filters?.status) {
    params.set("status", filters.status);
  }
  if (filters?.origin) {
    params.set("origin", filters.origin);
  }
  if (filters?.branch) {
    params.set("branch", filters.branch);
  }

  const query = params.toString();
  return query ? `?${query}` : "";
}

export async function fetchIncidents(filters?: Partial<IncidentFilters>): Promise<Incident[]> {
  const response = await requestAuthenticatedApi(`/api/incidents${buildIncidentsQuery(filters)}`);
  const incidents = normalizeIncidents(await parseResponseJson(response));

  const filterKeys = (Object.keys(filters ?? {}) as Array<keyof IncidentFilters>).filter((key) => Boolean(filters?.[key]));
  if (filterKeys.length > 0) {
    track("list_filter_applied", { view: "incidents_list", filter_keys: filterKeys, result_count: incidents.length });
  }

  return incidents;
}

export async function fetchIncidentById(id: string): Promise<Incident> {
  const response = await requestAuthenticatedApi(`/api/incidents/${encodeURIComponent(id)}`);

  return normalizeIncident(await parseResponseJson(response));
}

export async function fetchIncidentSummary(): Promise<IncidentSummary> {
  const response = await requestAuthenticatedApi("/api/incidents/summary");

  return normalizeIncidentSummary(await parseResponseJson(response));
}

export async function createIncident(payload: IncidentCreatePayload): Promise<IncidentCreated> {
  const response = await requestAuthenticatedApi("/api/incidents", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });

  const created = normalizeIncidentCreated(await parseResponseJson(response));
  track("incident_created", {
    incident_id: created.id,
    category: payload.category,
    origin: payload.origin,
    branch: payload.branch,
  });

  return created;
}

export async function updateIncidentStatus(id: string, status: IncidentStatus): Promise<Incident> {
  const response = await requestAuthenticatedApi(`/api/incidents/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    headers: JSON_HEADERS,
    body: JSON.stringify({ status }),
  });

  return normalizeIncident(await parseResponseJson(response));
}
