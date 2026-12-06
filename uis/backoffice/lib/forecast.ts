/**
 * The sales forecast page (`/forecast`): the trained model's saved results, read through
 * `GET /forecasting/sales`. Nothing is trained or predicted per request; the page shows
 * what `scripts/train_sales_forecast.py` and `scripts/evaluate_sales_forecast.py` wrote.
 */

import { ApiError, parseResponseJson, requestAuthenticatedApi } from "@/lib/api-client";
import { describeError, type ErrorCopy } from "@/lib/friendly-error";

export const SALES_FORECAST_API = "/forecasting/sales";

export type ForecastErrorMetrics = {
  rmse_eur: number;
  rmse_pct_of_mean: number;
  mae_eur: number;
  mape_pct: number;
  r2: number;
  gini: number;
};

export type ForecastMonth = {
  month: string;
  forecast_eur: number;
  lower_eur: number;
  upper_eur: number;
  actual_eur: number | null;
  baseline_eur: number | null;
};

export type SalesForecast = {
  algorithm: string;
  params: Record<string, number | string>;
  train_years: number[];
  test_years: number[];
  forecast_mode: string;
  mean_monthly_revenue_eur: number;
  model: ForecastErrorMetrics;
  baseline: ForecastErrorMetrics;
  band_method: string;
  band_coverage_pct: number | null;
  months: ForecastMonth[];
  top_features: { feature: string; gain: number }[];
  diagnosis: { label: string; corrective_action: string | null; corrective_action_applied: boolean } | null;
};

class ForecastResponseError extends Error {}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isString = (value: unknown): value is string => typeof value === "string";
const isNullableNumber = (value: unknown) => value === null || isNumber(value);

function isMetrics(value: unknown): value is ForecastErrorMetrics {
  return (
    isRecord(value) &&
    ["rmse_eur", "rmse_pct_of_mean", "mae_eur", "mape_pct", "r2", "gini"].every((key) => isNumber(value[key]))
  );
}

export function isSalesForecast(value: unknown): value is SalesForecast {
  if (!isRecord(value)) return false;
  const diagnosis = value.diagnosis;
  return (
    isString(value.algorithm) &&
    isRecord(value.params) &&
    Array.isArray(value.train_years) &&
    value.train_years.every(isNumber) &&
    Array.isArray(value.test_years) &&
    value.test_years.every(isNumber) &&
    isString(value.forecast_mode) &&
    isNumber(value.mean_monthly_revenue_eur) &&
    isMetrics(value.model) &&
    isMetrics(value.baseline) &&
    isString(value.band_method) &&
    isNullableNumber(value.band_coverage_pct) &&
    Array.isArray(value.months) &&
    value.months.length > 0 &&
    value.months.every(
      (month) =>
        isRecord(month) &&
        isString(month.month) &&
        isNumber(month.forecast_eur) &&
        isNumber(month.lower_eur) &&
        isNumber(month.upper_eur) &&
        isNullableNumber(month.actual_eur) &&
        isNullableNumber(month.baseline_eur),
    ) &&
    Array.isArray(value.top_features) &&
    value.top_features.every((item) => isRecord(item) && isString(item.feature) && isNumber(item.gain)) &&
    (diagnosis === null ||
      (isRecord(diagnosis) &&
        isString(diagnosis.label) &&
        (diagnosis.corrective_action === null || isString(diagnosis.corrective_action)) &&
        typeof diagnosis.corrective_action_applied === "boolean"))
  );
}

export async function getSalesForecast(): Promise<SalesForecast> {
  const response = await requestAuthenticatedApi(SALES_FORECAST_API, { cache: "no-store" });
  const value = await parseResponseJson(response);
  if (!isSalesForecast(value)) {
    throw new ForecastResponseError(
      "The forecast service returned results this page cannot read. Please try again, and contact TrackFlow Tech if it keeps happening.",
    );
  }
  return value;
}

const FORECAST_ERROR_COPY: ErrorCopy = {
  offline: "Could not reach the forecast service. Check your connection and try again.",
  server:
    "The forecast service is having trouble right now. Please try again in a moment, and contact TrackFlow Tech if it keeps happening.",
};

export function describeForecastError(error: unknown): string {
  if (error instanceof ForecastResponseError) return error.message;
  if (error instanceof ApiError && error.status === 503) {
    return "The forecast results are not available yet. TrackFlow Tech can produce them with scripts/train_sales_forecast.py.";
  }
  return describeError(error, FORECAST_ERROR_COPY.server, FORECAST_ERROR_COPY).message;
}

const EUR = new Intl.NumberFormat("en-GB", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const EUR_MILLIONS = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2, minimumFractionDigits: 2 });

export function formatEur(value: number): string {
  return EUR.format(value);
}

/** "€1.19M": the chart axis and dense tables. */
export function formatEurMillions(value: number): string {
  return `€${EUR_MILLIONS.format(value / 1_000_000)}M`;
}

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });

/** "2024-01" -> "Jan 2024". */
export function formatMonth(month: string): string {
  const [year, number] = month.split("-").map(Number);
  if (!year || !number) return month;
  return MONTH.format(new Date(Date.UTC(year, number - 1, 1)));
}

/** "lag_12_ratio" -> "Lag 12 ratio": the model's feature names, readable. */
export function featureLabel(feature: string): string {
  const words = feature.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
