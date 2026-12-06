"use client";

import Link from "next/link";
import { type ChangeEvent, type FormEvent, useState } from "react";
import { BarTable } from "@/components/common/BarTable";
import { PageHeader } from "@/components/common/PageHeader";
import { StateMessage } from "@/components/common/StateMessage";
import {
  analyzeIncidentExport,
  describeAnalysisError,
  downloadAnalysisExport,
  type IncidentAnalysis,
  MAX_ANALYSIS_UPLOAD_MB,
  ruleLabels,
  type ShareCount,
} from "@/lib/incident-analysis";

function shareRows(items: ShareCount[]) {
  return items.map((item) => ({
    key: item.key,
    label: item.key,
    value: item.count,
    detail: `${item.share_pct.toFixed(1)}%`,
  }));
}

function saveText(filename: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

/**
 * The Incident Report Processor as a screen: upload a helpdesk export, read how many rows
 * are usable and why the others are not, the breakdowns of the valid rows and the
 * satisfaction index, then download the metrics CSV. The figures are the CLI's
 * (`python analyze.py`). Nothing is stored, and no customer email is ever shown.
 */
export function IncidentAnalysisPage() {
  const [file, setFile] = useState<File | null>(null);
  const [analysis, setAnalysis] = useState<IncidentAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"analyze" | "export" | null>(null);

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    setFile(event.target.files?.[0] ?? null);
    setAnalysis(null);
    setError(null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setError("Choose the helpdesk export (.csv) first.");
      return;
    }
    setBusy("analyze");
    setError(null);
    try {
      setAnalysis(await analyzeIncidentExport(file));
    } catch (analysisError) {
      setAnalysis(null);
      setError(describeAnalysisError(analysisError));
    } finally {
      setBusy(null);
    }
  }

  async function onExport() {
    if (!file) return;
    setBusy("export");
    setError(null);
    try {
      const { filename, content } = await downloadAnalysisExport(file);
      saveText(filename, content);
    } catch (exportError) {
      setError(describeAnalysisError(exportError));
    } finally {
      setBusy(null);
    }
  }

  const labels = analysis ? ruleLabels(analysis) : {};
  const triggered = analysis ? analysis.invalid_by_rule.filter((rule) => rule.count > 0) : [];

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 md:px-10">
      <PageHeader section="Incidents & support" title="Analyze a helpdesk export">
        Upload the legacy helpdesk&apos;s incident export (CSV) to see how many rows are usable, which rule each
        unusable row breaks, and how the valid incidents split by category, status and country, with the satisfaction
        index of the closed ones. The same analysis as <code className="font-mono text-xs">python analyze.py</code>;
        nothing is stored and no customer email is shown.
      </PageHeader>

      <form
        onSubmit={onSubmit}
        noValidate
        className="flex flex-col gap-4 rounded-2xl border border-[color:var(--border-soft)] bg-[color:var(--surface)] p-5 sm:flex-row sm:items-end"
      >
        <label className="flex-1 text-sm font-semibold text-[color:var(--foreground)]">
          Helpdesk export (.csv, up to {MAX_ANALYSIS_UPLOAD_MB} MB)
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={onFileChange}
            className="mt-2 block w-full text-sm font-normal text-slate-600 file:mr-3 file:rounded-xl file:border file:border-[color:var(--border-soft)] file:bg-[color:var(--surface)] file:px-3 file:py-2 file:text-sm file:font-semibold file:text-[color:var(--brand-primary)]"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={busy !== null}
            aria-busy={busy === "analyze"}
            className="inline-flex min-h-11 items-center rounded-xl bg-[color:var(--brand-primary)] px-5 py-2 text-sm font-semibold text-[color:var(--on-brand)] transition hover:bg-[color:var(--brand-secondary)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy === "analyze" ? "Analyzing…" : "Analyze"}
          </button>
          <button
            type="button"
            onClick={onExport}
            disabled={busy !== null || !analysis}
            aria-busy={busy === "export"}
            className="inline-flex min-h-11 items-center rounded-xl border border-[color:var(--border-soft)] px-5 py-2 text-sm font-semibold text-[color:var(--brand-primary)] transition hover:bg-[color:var(--brand-primary)]/5 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === "export" ? "Preparing…" : "Download metrics CSV"}
          </button>
        </div>
      </form>

      {error ? (
        <StateMessage tone="error" className="mt-4">
          {error}
        </StateMessage>
      ) : null}

      {analysis ? (
        <div className="mt-6 space-y-6" aria-live="polite">
          <section aria-labelledby="analysis-totals" className="grid gap-4 sm:grid-cols-3">
            <h2 id="analysis-totals" className="sr-only">
              Totals for {analysis.filename}
            </h2>
            {[
              { label: "Rows in file", value: analysis.total_records },
              { label: "Valid records", value: analysis.valid_records },
              { label: "Invalid or incomplete", value: analysis.invalid_records },
            ].map((tile) => (
              <div
                key={tile.label}
                className="rounded-2xl border border-[color:var(--border-soft)] bg-[color:var(--surface)] p-5"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{tile.label}</p>
                <p className="mt-1 text-3xl font-semibold tabular-nums text-[color:var(--foreground)]">{tile.value}</p>
              </div>
            ))}
          </section>

          <section className="grid gap-6 rounded-2xl border border-[color:var(--border-soft)] bg-[color:var(--surface)] p-5 md:grid-cols-2">
            <BarTable title="Category (valid records)" rows={shareRows(analysis.by_category)} />
            <BarTable title="Status (valid records)" rows={shareRows(analysis.by_status)} />
            <BarTable title="Country (valid records)" rows={shareRows(analysis.by_country)} />
            <div>
              <BarTable
                title="Satisfaction (closed incidents)"
                rows={analysis.satisfaction.distribution.map((score) => ({
                  key: String(score.score),
                  label: `${score.score} · ${score.label}`,
                  value: score.count,
                }))}
              />
              <p className="mt-3 text-sm text-slate-600">
                Average{" "}
                <strong className="text-[color:var(--foreground)]">
                  {analysis.satisfaction.average === null ? "n/a" : `${analysis.satisfaction.average.toFixed(2)} / 5`}
                </strong>{" "}
                over {analysis.satisfaction.scored_records} of {analysis.satisfaction.closed_records} closed incidents.
              </p>
            </div>
          </section>

          <section className="rounded-2xl border border-[color:var(--border-soft)] bg-[color:var(--surface)] p-5">
            <h2 className="text-lg font-semibold text-[color:var(--foreground)]">Invalid records</h2>
            {analysis.invalid_rows.length === 0 ? (
              <p className="mt-2 text-sm text-slate-600">Every row passed the helpdesk rules.</p>
            ) : (
              <>
                <ul className="mt-2 flex flex-wrap gap-2 text-sm">
                  {triggered.map((rule) => (
                    <li
                      key={rule.rule}
                      className="rounded-full border border-[color:var(--border-soft)] px-3 py-1 text-slate-700"
                    >
                      {rule.label}: <strong>{rule.count}</strong>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 overflow-x-auto">
                  <table className="min-w-full text-left text-sm">
                    <thead className="border-b border-[color:var(--border-soft)] text-xs uppercase tracking-[0.12em] text-slate-500">
                      <tr>
                        <th scope="col" className="py-2 pr-4 font-semibold">
                          Line
                        </th>
                        <th scope="col" className="py-2 pr-4 font-semibold">
                          Incident
                        </th>
                        <th scope="col" className="py-2 font-semibold">
                          Rules broken
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {analysis.invalid_rows.map((row) => (
                        <tr key={`${row.line}-${row.incident_id}`} className="border-b border-[color:var(--border-soft)]/60">
                          <td className="py-2 pr-4 tabular-nums">{row.line}</td>
                          <td className="py-2 pr-4 font-mono text-xs">{row.incident_id || "(no id)"}</td>
                          <td className="py-2">{row.rules.map((rule) => labels[rule] ?? rule).join(", ")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          <p className="text-sm text-slate-600">
            Valid rows can be loaded into the incident manager with{" "}
            <code className="font-mono text-xs">npm run seed:incidents</code>; see them in{" "}
            <Link href="/incidents" className="font-semibold text-[color:var(--brand-primary)] hover:underline">
              Incidents
            </Link>
            .
          </p>
        </div>
      ) : null}
    </main>
  );
}
