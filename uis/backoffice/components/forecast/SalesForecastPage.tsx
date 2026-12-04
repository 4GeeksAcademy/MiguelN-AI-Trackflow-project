"use client";

import { useCallback, useEffect, useState } from "react";
import { BarTable } from "@/components/common/BarTable";
import { PageHeader } from "@/components/common/PageHeader";
import { StateMessage } from "@/components/common/StateMessage";
import { ForecastChart } from "@/components/forecast/ForecastChart";
import {
  describeForecastError,
  featureLabel,
  type ForecastErrorMetrics,
  formatEur,
  formatMonth,
  getSalesForecast,
  type SalesForecast,
} from "@/lib/forecast";

const METRIC_ROWS: { key: keyof ForecastErrorMetrics; label: string; hint: string; format: (v: number) => string }[] = [
  { key: "rmse_eur", label: "RMSE", hint: "typical error, large misses weigh more", format: formatEur },
  { key: "rmse_pct_of_mean", label: "RMSE, % of mean month", hint: "the same, relative", format: (v) => `${v.toFixed(1)}%` },
  { key: "mae_eur", label: "MAE", hint: "average absolute error", format: formatEur },
  { key: "mape_pct", label: "MAPE", hint: "average error in percent", format: (v) => `${v.toFixed(1)}%` },
  { key: "r2", label: "R² (K2 score)", hint: "share of the variation explained; 1 is perfect", format: (v) => v.toFixed(3) },
  { key: "gini", label: "Normalized Gini", hint: "how well months are ranked; 1 is perfect", format: (v) => v.toFixed(3) },
];

const DIAGNOSIS_COPY: Record<string, string> = {
  overfitting: "The model fits its training months much better than unseen ones.",
  underfitting: "The model misses patterns even in its training months.",
  good_fit: "Training and validation errors are close.",
};

/**
 * The monthly revenue forecast: how the XGBoost model did on the two test years it never
 * saw, against the seasonal naive baseline, with its 80% band, its strongest features and
 * the formal fit diagnosis. Read-only: the figures are the saved results of the trained
 * model (docs/SALES_FORECAST.md).
 */
export function SalesForecastPage() {
  const [forecast, setForecast] = useState<SalesForecast | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [showTable, setShowTable] = useState(false);

  const retry = useCallback(() => {
    setError(null);
    setAttempt((current) => current + 1);
  }, []);

  useEffect(() => {
    let active = true;
    getSalesForecast()
      .then((data) => {
        if (active) setForecast(data);
      })
      .catch((failure: unknown) => {
        if (active) setError(describeForecastError(failure));
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  const totalGain = forecast ? forecast.top_features.reduce((sum, item) => sum + item.gain, 0) : 0;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 md:px-10">
      <PageHeader section="Commercial" title="Sales forecast">
        Monthly revenue predicted by the forecasting model. It learned from{" "}
        {forecast ? `${forecast.train_years[0]}–${forecast.train_years[forecast.train_years.length - 1]}` : "the training years"} and
        forecast{" "}
        {forecast ? `${forecast.test_years[0]}–${forecast.test_years[forecast.test_years.length - 1]}` : "the test years"} month by
        month without seeing any of those months, so the comparison with the actual revenue is a fair test.
      </PageHeader>

      {error ? (
        <StateMessage tone="error">
          <p>{error}</p>
          <button
            type="button"
            onClick={retry}
            className="mt-3 inline-flex min-h-10 items-center rounded-xl border border-red-300 bg-[color:var(--surface)] px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-100"
          >
            Try again
          </button>
        </StateMessage>
      ) : null}
      {!forecast && !error ? <StateMessage tone="info">Loading the forecast…</StateMessage> : null}

      {forecast ? (
        <div className="space-y-6">
          <section className="rounded-2xl border border-[color:var(--border-soft)] bg-[color:var(--surface)] p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold text-[color:var(--foreground)]">Forecast against actual revenue</h2>
              <button
                type="button"
                onClick={() => setShowTable((current) => !current)}
                aria-expanded={showTable}
                aria-controls="forecast-table"
                className="text-sm font-semibold text-[color:var(--brand-primary)] hover:underline"
              >
                {showTable ? "Hide table" : "Show table"}
              </button>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              {forecast.band_coverage_pct !== null
                ? `${forecast.band_coverage_pct.toFixed(1)}% of the test months fell inside the 80% band. `
                : null}
              Mean month: {formatEur(forecast.mean_monthly_revenue_eur)}.
            </p>
            <div className="mt-4">
              <ForecastChart months={forecast.months} />
            </div>
            {showTable ? (
              <div id="forecast-table" className="mt-4 overflow-x-auto">
                <table className="min-w-full text-left text-sm tabular-nums">
                  <caption className="sr-only">Monthly forecast, band, actual revenue and baseline</caption>
                  <thead className="border-b border-[color:var(--border-soft)] text-xs uppercase tracking-[0.12em] text-slate-500">
                    <tr>
                      {["Month", "Forecast", "Band low", "Band high", "Actual", "Seasonal naive"].map((label) => (
                        <th key={label} scope="col" className="py-2 pr-4 font-semibold">
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {forecast.months.map((month) => (
                      <tr key={month.month} className="border-b border-[color:var(--border-soft)]/60">
                        <th scope="row" className="py-1.5 pr-4 font-medium">
                          {formatMonth(month.month)}
                        </th>
                        <td className="py-1.5 pr-4">{formatEur(month.forecast_eur)}</td>
                        <td className="py-1.5 pr-4">{formatEur(month.lower_eur)}</td>
                        <td className="py-1.5 pr-4">{formatEur(month.upper_eur)}</td>
                        <td className="py-1.5 pr-4">{month.actual_eur === null ? "—" : formatEur(month.actual_eur)}</td>
                        <td className="py-1.5 pr-4">{month.baseline_eur === null ? "—" : formatEur(month.baseline_eur)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-[color:var(--border-soft)] bg-[color:var(--surface)] p-5">
              <h2 className="text-lg font-semibold text-[color:var(--foreground)]">Accuracy on the test years</h2>
              <p className="mt-1 text-sm text-slate-600">
                Against a seasonal naive baseline that repeats last year&apos;s month.
              </p>
              <table className="mt-4 w-full text-left text-sm tabular-nums">
                <thead className="border-b border-[color:var(--border-soft)] text-xs uppercase tracking-[0.12em] text-slate-500">
                  <tr>
                    <th scope="col" className="py-2 pr-3 font-semibold">
                      Measure
                    </th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">
                      Model
                    </th>
                    <th scope="col" className="py-2 text-right font-semibold">
                      Baseline
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {METRIC_ROWS.map((row) => (
                    <tr key={row.key} className="border-b border-[color:var(--border-soft)]/60 align-top">
                      <th scope="row" className="py-2 pr-3 font-medium">
                        {row.label}
                        <span className="block text-xs font-normal text-slate-500">{row.hint}</span>
                      </th>
                      <td className="py-2 pr-3 text-right font-semibold text-[color:var(--foreground)]">
                        {row.format(forecast.model[row.key])}
                      </td>
                      <td className="py-2 text-right text-slate-600">{row.format(forecast.baseline[row.key])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="space-y-6 rounded-2xl border border-[color:var(--border-soft)] bg-[color:var(--surface)] p-5">
              <BarTable
                title="What drives the forecast (share of model gain)"
                rows={forecast.top_features.map((item) => ({
                  key: item.feature,
                  label: featureLabel(item.feature),
                  value: Math.round((item.gain / (totalGain || 1)) * 1000) / 10,
                }))}
                unit="%"
              />
              {forecast.diagnosis ? (
                <div className="flex items-start gap-3 rounded-xl border border-[color:var(--border-soft)] p-4 text-sm">
                  <span
                    aria-hidden="true"
                    className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[color:var(--status-warning)] text-xs font-bold text-[color:var(--foreground)]"
                  >
                    !
                  </span>
                  <p className="text-slate-700">
                    <span className="font-semibold text-[color:var(--foreground)]">
                      Fit diagnosis: {forecast.diagnosis.label.replace(/_/g, " ")}.
                    </span>{" "}
                    {DIAGNOSIS_COPY[forecast.diagnosis.label] ?? null}
                    {forecast.diagnosis.corrective_action
                      ? ` Proposed correction: ${forecast.diagnosis.corrective_action.replace(/_/g, " ")} (${
                          forecast.diagnosis.corrective_action_applied ? "applied" : "not applied yet"
                        }).`
                      : null}
                  </p>
                </div>
              ) : null}
              <p className="text-xs text-slate-500">
                {forecast.algorithm}; {forecast.forecast_mode}.
              </p>
            </section>
          </div>
        </div>
      ) : null}
    </main>
  );
}
