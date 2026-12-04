/**
 * The client modules behind the screens added for the capstone navigation pass (2026-12-04):
 * helpdesk analysis, sales forecast, telemetry report, agent insights, users & roles and the
 * pipeline "Recalculate now". Each validates the API's reply before a component renders it.
 */

import { ApiError } from "@/lib/api-client";
import { clearToken, storeToken } from "@/lib/auth-storage";
import {
  analyzeIncidentExport,
  describeAnalysisError,
  downloadAnalysisExport,
  isIncidentAnalysis,
  ruleLabels,
} from "@/lib/incident-analysis";
import { featureLabel, formatEurMillions, formatMonth, getSalesForecast, isSalesForecast } from "@/lib/forecast";
import {
  describeTelemetryReportError,
  eventTypeTotals,
  getReportTask,
  isTelemetryReport,
  requestTelemetryReport,
  routeTotals,
  type TelemetryReport,
} from "@/lib/telemetry-report";
import {
  describeInsightsError,
  getAgentRun,
  humanize,
  isAgentRunTrace,
  isGuardrailSummary,
  isMemoryList,
  isRunId,
} from "@/lib/agent-insights";
import { describeUsersError, isManagedUser, listUsers, sortUsers, updateUserAccess } from "@/lib/users-admin";
import { describePipelineTriggerError, triggerPipelineRun } from "@/lib/reporting";
import { installBrowser, removeBrowser } from "../shared/support/browser";
import { API, jsonResponse, scriptFetch } from "../shared/support/http";

beforeEach(() => {
  installBrowser();
  storeToken("test-session");
});
afterEach(() => {
  clearToken();
  removeBrowser();
});

// --- Helpdesk analysis ---------------------------------------------------------------------

const analysis = {
  filename: "incidents.csv",
  total_records: 100,
  valid_records: 95,
  invalid_records: 5,
  invalid_by_rule: [
    { rule: "invalid_carrier", label: "Carrier/country mismatch", count: 1 },
    { rule: "invalid_country", label: "Invalid or missing country", count: 0 },
  ],
  by_category: [{ key: "DELAYED_DELIVERY", count: 38, share_pct: 40 }],
  by_status: [{ key: "OPEN", count: 29, share_pct: 30.5 }],
  by_country: [{ key: "US", count: 50, share_pct: 52.6 }],
  satisfaction: { closed_records: 52, scored_records: 52, average: 3.06, distribution: [{ score: 1, label: "Very dissatisfied", count: 6 }] },
  invalid_rows: [{ line: 5, incident_id: "TRF-000004", rules: ["invalid_carrier"] }],
};

describe("helpdesk analysis", () => {
  it("accepts the API's analysis and refuses a malformed one", () => {
    expect(isIncidentAnalysis(analysis)).toBe(true);
    expect(isIncidentAnalysis({ ...analysis, valid_records: "95" })).toBe(false);
    expect(isIncidentAnalysis({ ...analysis, invalid_rows: [{ line: 5 }] })).toBe(false);
  });

  it("uploads the file as multipart without setting a content type", async () => {
    const requests = scriptFetch(jsonResponse(200, analysis));
    const file = new File(["incident_id\n"], "incidents.csv", { type: "text/csv" });
    expect(await analyzeIncidentExport(file)).toEqual(analysis);
    expect(requests[0].url).toBe(`${API}/api/incidents/analysis`);
    expect(requests[0].method).toBe("POST");
    expect(requests[0].body).toBeInstanceOf(FormData);
    expect(requests[0].headers["Content-Type"]).toBeUndefined();
  });

  it("downloads the export under the name the API chose", async () => {
    scriptFetch(
      new Response("metric,dimension,value\n", {
        status: 200,
        headers: { "content-type": "text/csv", "content-disposition": 'attachment; filename="incidents_metrics.csv"' },
      }),
    );
    const result = await downloadAnalysisExport(new File(["x"], "incidents.csv"));
    expect(result).toEqual({ filename: "incidents_metrics.csv", content: "metric,dimension,value\n" });
  });

  it("labels rules with the API's wording", () => {
    expect(ruleLabels(analysis).invalid_carrier).toBe("Carrier/country mismatch");
  });

  it("explains refusals: our copy for 413/415, the API's sentence for a 422", () => {
    expect(describeAnalysisError(new ApiError(415, {}))).toMatch(/not a CSV/);
    expect(describeAnalysisError(new ApiError(413, {}))).toMatch(/larger than 5 MB/);
    expect(
      describeAnalysisError(new ApiError(422, { detail: { field: "file", message: "The file is missing these columns: date." } })),
    ).toBe("The file is missing these columns: date.");
  });
});

// --- Sales forecast --------------------------------------------------------------------------

const metrics = { rmse_eur: 45862, rmse_pct_of_mean: 3.5, mae_eur: 35389, mape_pct: 2.75, r2: 0.928, gini: 0.931 };
const forecast = {
  algorithm: "XGBoost",
  params: { max_depth: 2 },
  train_years: [2016, 2023],
  test_years: [2024, 2025],
  forecast_mode: "recursive",
  mean_monthly_revenue_eur: 1299073,
  model: metrics,
  baseline: { ...metrics, rmse_eur: 107934 },
  band_method: "80% range",
  band_coverage_pct: 95.8,
  months: [{ month: "2024-01", forecast_eur: 1185100, lower_eur: 1101641, upper_eur: 1268558, actual_eur: 1161748, baseline_eur: null }],
  top_features: [{ feature: "lag_12_ratio", gain: 0.4 }],
  diagnosis: { label: "overfitting", corrective_action: "depth_1_compact_features", corrective_action_applied: false },
};

describe("sales forecast", () => {
  it("reads the forecast and validates it", async () => {
    scriptFetch(jsonResponse(200, forecast));
    expect(await getSalesForecast()).toEqual(forecast);
    expect(isSalesForecast({ ...forecast, months: [] })).toBe(false);
    expect(isSalesForecast({ ...forecast, diagnosis: null })).toBe(true);
  });

  it("formats months, millions and feature names for people", () => {
    expect(formatMonth("2024-01")).toBe("Jan 2024");
    expect(formatEurMillions(1_185_100)).toBe("€1.19M");
    expect(featureLabel("lag_12_ratio")).toBe("Lag 12 ratio");
  });
});

// --- Telemetry report -------------------------------------------------------------------------

const report: TelemetryReport = {
  period: { from: "2026-11-27T00:00:00Z", to: "2026-12-04T00:00:00Z" },
  metrics: {
    events_per_day: [{ date: "2026-12-01", events: 40, sessions: 3, event_types: 5, partial_day: false }],
    error_rate_by_type: [{ date: "2026-12-01", error_class: "4xx", errors: 2, requests: 20, error_rate: 0.1 }],
    latency_by_route: [
      { date: "2026-12-01", method: "GET", route_template: "/suppliers", samples: 5, requests: 10, p50_ms: 30, p95_ms: 90, mean_ms: 40, max_ms: 120, error_rate: 0 },
      { date: "2026-12-02", method: "GET", route_template: "/suppliers", samples: 5, requests: 10, p50_ms: 30, p95_ms: 150, mean_ms: 40, max_ms: 200, error_rate: 0.2 },
      { date: "2026-12-02", method: "GET", route_template: "/api/incidents", samples: 5, requests: 4, p50_ms: 20, p95_ms: 60, mean_ms: 25, max_ms: 70, error_rate: 0 },
    ],
    event_type_share: [
      { date: "2026-12-01", event_type: "section_viewed", events: 10, share: 0.5 },
      { date: "2026-12-02", event_type: "section_viewed", events: 5, share: 0.5 },
      { date: "2026-12-02", event_type: "api_request_completed", events: 8, share: 0.5 },
    ],
  },
};

describe("telemetry report", () => {
  it("queues the report for the period and returns the task id", async () => {
    const requests = scriptFetch(jsonResponse(202, { task_id: "t-1" }));
    expect(await requestTelemetryReport("2026-11-27", "2026-12-04")).toBe("t-1");
    expect(requests[0].url).toBe(`${API}/telemetry/report?start_date=2026-11-27&end_date=2026-12-04`);
    expect(requests[0].method).toBe("POST");
  });

  it("follows the task and returns the report once it succeeded", async () => {
    scriptFetch(jsonResponse(200, { task_id: "t-1", status: "started", result: null }), jsonResponse(200, { task_id: "t-1", status: "success", result: report }));
    expect(await getReportTask("t-1")).toEqual({ status: "started", report: null });
    expect(await getReportTask("t-1")).toEqual({ status: "success", report });
  });

  it("sums event types and routes over the period", () => {
    expect(isTelemetryReport(report)).toBe(true);
    expect(eventTypeTotals(report)).toEqual([
      { eventType: "section_viewed", events: 15 },
      { eventType: "api_request_completed", events: 8 },
    ]);
    const [slowest] = routeTotals(report);
    expect(slowest).toEqual({ route: "GET /suppliers", requests: 20, p95: 150, errorRate: 0.1 });
  });

  it("explains a stopped queue in terms of what to start", () => {
    expect(describeTelemetryReportError(new ApiError(503, { detail: "Task queue unavailable" }))).toMatch(/npm run worker/);
  });
});

// --- Agent insights ---------------------------------------------------------------------------

describe("agent insights", () => {
  it("validates the guardrail summary and the memory list", () => {
    expect(
      isGuardrailSummary({
        since: null,
        until: null,
        runs: 2,
        total: 3,
        by_failure_type: { injection: 2 },
        by_guardrail: { input_guard: 3 },
        counts: [{ guardrail: "input_guard", action: "refused", failure_type: "injection", count: 2, runs: 2 }],
      }),
    ).toBe(true);
    expect(isGuardrailSummary({ runs: 2 })).toBe(false);
    expect(isMemoryList({ memories: [] })).toBe(true);
    expect(isMemoryList({ memories: [{ memory_id: "m" }] })).toBe(false);
  });

  it("reads a run trace", async () => {
    const trace = {
      run_id: "3f2b6c1e-0000-4000-8000-000000000000",
      conversation_id: null,
      graph_version: "v1",
      question: "Where is ticket 482?",
      status: "completed",
      outcome: "answered",
      answer: "It is open.",
      attempts: 1,
      started_at: "2026-12-04T10:00:00Z",
      finished_at: "2026-12-04T10:00:03Z",
      error_node: null,
      error_type: null,
      sources: ["incident_manager"],
      events: [{ seq: 1, attempt: 1, kind: "node", name: "receive_question", status: "completed", started_at: "x", finished_at: "y", duration_ms: 2, input: {}, output: {}, error_type: null, error_message: null }],
    };
    const requests = scriptFetch(jsonResponse(200, trace));
    expect(await getAgentRun(trace.run_id)).toEqual(trace);
    expect(requests[0].url).toBe(`${API}/agent/runs/${trace.run_id}`);
    expect(isAgentRunTrace({ ...trace, events: [{ seq: "1" }] })).toBe(false);
  });

  it("recognises run ids and reads names", () => {
    expect(isRunId(" 3f2b6c1e-0000-4000-8000-000000000000 ")).toBe(true);
    expect(isRunId("482")).toBe(false);
    expect(humanize("knowledge_base")).toBe("Knowledge base");
    expect(describeInsightsError(new ApiError(404, {}))).toMatch(/only to the staff member/);
  });
});

// --- Users & roles --------------------------------------------------------------------------

describe("users & roles", () => {
  const ana = { id: "1", email: "ana@trackflow.com", role: "manager", is_active: true, created_at: "2026-10-01T00:00:00Z" };
  const bob = { id: "2", email: "bob@trackflow.com", role: "user", is_active: true, created_at: "2026-11-01T00:00:00Z" };

  it("lists accounts newest first and refuses an unknown role", async () => {
    scriptFetch(jsonResponse(200, [ana, bob]));
    expect(sortUsers(await listUsers()).map((user) => user.email)).toEqual(["bob@trackflow.com", "ana@trackflow.com"]);
    expect(isManagedUser({ ...ana, role: "superadmin" })).toBe(false);
  });

  it("sends only the changed access fields", async () => {
    const requests = scriptFetch(jsonResponse(200, { ...bob, role: "manager" }));
    await updateUserAccess("2", { role: "manager" });
    expect(requests[0]).toMatchObject({ url: `${API}/users/2`, method: "PUT", body: { role: "manager" } });
  });

  it("tells a manager that roles are for administrators", () => {
    expect(describeUsersError(new ApiError(403, { detail: "Only an admin can change: role" }))).toMatch(/administrator/);
  });
});

// --- Recalculate now ------------------------------------------------------------------------

describe("pipeline trigger", () => {
  it("asks for a run with an empty body (the pipeline's own lookback)", async () => {
    const requests = scriptFetch(
      jsonResponse(202, { flow_run_id: "f-1", pipeline_name: "weekly_warehouse_client_performance", week_start: null, status: "scheduled" }),
    );
    expect((await triggerPipelineRun()).status).toBe("scheduled");
    expect(requests[0]).toMatchObject({ url: `${API}/reporting/pipeline-runs`, method: "POST", body: {} });
  });

  it("explains a busy or stopped scheduler", () => {
    expect(describePipelineTriggerError(new ApiError(409, {}))).toMatch(/already running/);
    expect(describePipelineTriggerError(new ApiError(503, {}))).toMatch(/Prefect/);
  });
});
