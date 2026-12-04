"use client";

import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { StateMessage } from "@/components/common/StateMessage";
import { IncidentStatusControl } from "@/components/incidents/IncidentStatusControl";
import { describeError, GENERAL_ERROR_COPY } from "@/lib/friendly-error";
import {
  describeOrigin,
  formatBranchLabel,
  formatCategoryLabel,
  formatOriginLabel,
  formatStatusLabel,
  formatTimestamp,
  isFinalStatus,
} from "@/lib/incident";
import { fetchIncidentById } from "@/services/incidents-service";
import type { AsyncStatus } from "@/types/async-state";
import type { Incident, IncidentStatus } from "@/types/incident";

type IncidentDetailPageProps = {
  incidentId: string;
};

function DetailField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{label}</dt>
      <dd className="mt-1 text-sm text-[color:var(--foreground)]">{children}</dd>
    </div>
  );
}

/**
 * One incident: everything the list row holds, plus room for the full description, the
 * helpdesk reference and the lifecycle control. Reached from a row of `/incidents` and from
 * the confirmation after filing one.
 */
export default function IncidentDetailPage({ incidentId }: IncidentDetailPageProps) {
  const [incident, setIncident] = useState<Incident | null>(null);
  const [status, setStatus] = useState<AsyncStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => setAttempt((current) => current + 1), []);

  useEffect(() => {
    let active = true;

    async function load() {
      setStatus("loading");
      setError(null);
      try {
        const data = await fetchIncidentById(incidentId);
        if (active) {
          setIncident(data);
          setStatus("success");
        }
      } catch (loadError) {
        if (active) {
          setError(
            describeError(
              loadError,
              "Could not load this incident. It may have been removed; go back to the list.",
              GENERAL_ERROR_COPY,
            ).message,
          );
          setStatus("error");
        }
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [incidentId, attempt]);

  const applyStatus = useCallback((id: string, next: IncidentStatus) => {
    setIncident((current) => (current && current.id === id ? { ...current, status: next } : current));
  }, []);

  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10 md:px-10">
      <Link
        href="/incidents"
        className="text-sm font-semibold text-[color:var(--brand-primary)] underline-offset-4 transition hover:underline"
      >
        &larr; Back to incidents
      </Link>

      <div className="mt-5 space-y-6">
        {status === "loading" ? <StateMessage tone="info">Loading incident...</StateMessage> : null}

        {status === "error" && error ? (
          <StateMessage tone="error">
            <p>{error}</p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={retry}
                className="inline-flex min-h-10 items-center rounded-xl border border-red-300 bg-[color:var(--surface)] px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-100"
              >
                Try again
              </button>
              <Link href="/incidents" className="text-sm font-semibold text-red-700 underline-offset-4 hover:underline">
                Back to incidents
              </Link>
            </div>
          </StateMessage>
        ) : null}

        {status === "success" && incident ? (
          <>
            <section className="rounded-3xl border border-[color:var(--border-soft)] bg-[color:var(--surface)] p-6 shadow-[0_16px_38px_-28px_rgba(37,99,235,0.35)] md:p-8">
              <p className="font-mono text-xs uppercase tracking-[0.22em] text-[color:var(--brand-primary)]">
                {incident.reference ? `Incident ${incident.reference}` : "Incident"}
              </p>
              <h1 className="mt-2 text-2xl font-semibold leading-tight text-[color:var(--foreground)] md:text-3xl">
                {incident.title}
              </h1>
              {incident.description && incident.description !== incident.title ? (
                <p className="mt-3 max-w-3xl whitespace-pre-line text-sm leading-relaxed text-slate-600">
                  {incident.description}
                </p>
              ) : null}

              <div className="mt-6 flex flex-col gap-2 border-t border-[color:var(--border-soft)] pt-5 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-slate-600">
                  Status: <strong className="text-[color:var(--foreground)]">{formatStatusLabel(incident.status)}</strong>
                  {isFinalStatus(incident.status) ? " (final)" : null}
                </p>
                <IncidentStatusControl
                  incident={incident}
                  onStatusChange={applyStatus}
                  onConfirmed={setIncident}
                  onRefresh={retry}
                />
              </div>
            </section>

            <section className="rounded-3xl border border-[color:var(--border-soft)] bg-[color:var(--surface)] p-6 md:p-8">
              <h2 className="text-lg font-semibold text-[color:var(--foreground)]">Details</h2>
              <dl className="mt-5 grid gap-5 sm:grid-cols-2">
                <DetailField label="Category">{formatCategoryLabel(incident.category)}</DetailField>
                <DetailField label="Branch">{formatBranchLabel(incident.branch)}</DetailField>
                <DetailField label="Origin">
                  {formatOriginLabel(incident.origin)}
                  <span className="mt-0.5 block text-xs text-slate-500">{describeOrigin(incident.origin)}</span>
                </DetailField>
                <DetailField label="Helpdesk reference">{incident.reference ?? "None (created in the backoffice)"}</DetailField>
                <DetailField label="Reported">{formatTimestamp(incident.created_at)}</DetailField>
                <DetailField label="Last updated">{formatTimestamp(incident.updated_at)}</DetailField>
                <DetailField label="Internal id">
                  <span className="font-mono text-xs break-all">{incident.id}</span>
                </DetailField>
              </dl>
            </section>
          </>
        ) : null}
      </div>
    </main>
  );
}
