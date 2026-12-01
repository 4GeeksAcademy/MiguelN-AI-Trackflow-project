import { UnauthorizedError } from "@/lib/api-client";
import { clearToken, storeToken } from "@/lib/auth-storage";
import {
  createIncident,
  fetchIncidentSummary,
  fetchIncidents,
  updateIncidentStatus,
} from "@/services/incidents-service";
import { installBrowser, removeBrowser } from "../shared/support/browser";
import { jsonResponse, scriptFetch } from "../shared/support/http";

// OWASP Top 10 audit, SEC-02: the incident routes are staff-only, so every call the
// backoffice makes to them must carry the session token. Before the audit they were
// sent without one, which the API now refuses with 401.

const TOKEN = "header.payload.signature";
const INCIDENT = {
  id: "11111111-1111-4111-8111-111111111111",
  reference: null,
  title: "Wrong label",
  description: "d",
  category: "lost_parcel",
  origin: "branch",
  branch: "la_warehouse",
  status: "open",
  created_at: "2026-11-30T10:00:00Z",
  updated_at: "2026-11-30T10:00:00Z",
};

beforeEach(() => {
  installBrowser();
});

afterEach(() => {
  clearToken();
  removeBrowser();
});

describe("incident calls carry the session token", () => {
  it.each([
    ["the list", () => fetchIncidents(), jsonResponse(200, [INCIDENT])],
    [
      "the summary",
      () => fetchIncidentSummary(),
      jsonResponse(200, { total: 0, by_status: {}, by_category: {}, by_origin: {}, by_branch: {} }),
    ],
    [
      "a new incident",
      () =>
        createIncident({
          title: "t",
          description: "d",
          category: "lost_parcel",
          status: "open",
          origin: "branch",
          branch: "la_warehouse",
        }),
      jsonResponse(201, { id: INCIDENT.id, title: "t", status: "open", branch: "la_warehouse" }),
    ],
    ["a status change", () => updateIncidentStatus(INCIDENT.id, "in_progress"), jsonResponse(200, INCIDENT)],
  ])("%s", async (_name, call, answer) => {
    storeToken(TOKEN);
    const requests = scriptFetch(answer);

    await call().catch(() => undefined); // only the request is under test here

    expect(requests).toHaveLength(1);
    expect(requests[0].url).toContain("/api/incidents");
    expect(requests[0].headers.Authorization).toBe(`Bearer ${TOKEN}`);
  });

  it("sends nothing without a session", async () => {
    const requests = scriptFetch();

    await expect(fetchIncidents()).rejects.toBeInstanceOf(UnauthorizedError);
    expect(requests).toHaveLength(0);
  });
});
