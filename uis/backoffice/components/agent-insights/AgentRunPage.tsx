"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { StateMessage } from "@/components/common/StateMessage";
import {
  AGENT_INSIGHTS_PATH,
  type AgentRunTrace,
  describeInsightsError,
  getAgentRun,
  humanize,
} from "@/lib/agent-insights";

function formatJson(value: unknown): string {
  if (value === null || value === undefined) return "—";
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

/**
 * One agent run, step by step: every node it went through and every routing decision, in
 * order, with timings, inputs and outputs (`GET /agent/runs/{id}`). Opened from "View trace"
 * under an answer in the Support assistant, or from Agent insights.
 */
export function AgentRunPage({ runId }: { runId: string }) {
  const [run, setRun] = useState<AgentRunTrace | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getAgentRun(runId)
      .then((data) => {
        if (active) setRun(data);
      })
      .catch((failure: unknown) => {
        if (active) setError(describeInsightsError(failure));
      });
    return () => {
      active = false;
    };
  }, [runId]);

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 md:px-10">
      <div className="flex flex-wrap gap-4 text-sm font-semibold">
        <Link href={AGENT_INSIGHTS_PATH} className="text-[color:var(--brand-primary)] underline-offset-4 hover:underline">
          &larr; Agent insights
        </Link>
        <Link href="/knowledge" className="text-[color:var(--brand-primary)] underline-offset-4 hover:underline">
          Support assistant
        </Link>
      </div>

      {error ? (
        <StateMessage tone="error" className="mt-5">
          {error}
        </StateMessage>
      ) : null}
      {!run && !error ? (
        <StateMessage tone="info" className="mt-5">
          Loading the run…
        </StateMessage>
      ) : null}

      {run ? (
        <div className="mt-5 space-y-6">
          <header className="border-b border-[color:var(--border-soft)] pb-5">
            <p className="mb-2 text-sm font-medium text-slate-600">Agent run</p>
            <h1 className="text-2xl font-semibold leading-tight text-[color:var(--foreground)]">{run.question}</h1>
            <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-xs uppercase tracking-[0.14em] text-slate-500">Outcome</dt>
                <dd className="mt-1 font-semibold">{run.outcome ? humanize(run.outcome) : humanize(run.status)}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.14em] text-slate-500">Sources consulted</dt>
                <dd className="mt-1">{run.sources.length ? run.sources.map(humanize).join(", ") : "None"}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.14em] text-slate-500">Steps</dt>
                <dd className="mt-1">{run.events.length}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.14em] text-slate-500">Run id</dt>
                <dd className="mt-1 break-all font-mono text-xs">{run.run_id}</dd>
              </div>
            </dl>
          </header>

          {run.answer ? (
            <section className="rounded-2xl border border-[color:var(--border-soft)] bg-[color:var(--surface)] p-5">
              <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-slate-500">Answer</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">{run.answer}</p>
            </section>
          ) : null}
          {run.error_node ? (
            <StateMessage tone="error">
              Failed at {humanize(run.error_node)}
              {run.error_type ? ` (${run.error_type})` : null}.
            </StateMessage>
          ) : null}

          <section className="rounded-2xl border border-[color:var(--border-soft)] bg-[color:var(--surface)] p-5">
            <h2 className="text-lg font-semibold text-[color:var(--foreground)]">Steps, in order</h2>
            <ol className="mt-3 space-y-2">
              {run.events.map((event) => (
                <li key={`${event.attempt}-${event.seq}`} className="rounded-xl border border-[color:var(--border-soft)] p-3">
                  <details>
                    <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                      <span className="w-6 text-right font-mono text-xs text-slate-500">{event.seq}</span>
                      <span className="rounded-full border border-[color:var(--border-soft)] px-2 py-0.5 text-xs text-slate-600">
                        {event.kind === "edge" ? "Decision" : "Step"}
                      </span>
                      <span className="font-semibold">{humanize(event.name)}</span>
                      <span className={event.status === "failed" ? "text-red-700" : "text-slate-600"}>{humanize(event.status)}</span>
                      {event.duration_ms !== null ? (
                        <span className="ml-auto tabular-nums text-xs text-slate-500">{Math.round(event.duration_ms)} ms</span>
                      ) : null}
                    </summary>
                    <div className="mt-3 grid gap-3 md:grid-cols-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">Input</p>
                        <pre className="mt-1 max-h-64 overflow-auto rounded-lg bg-[color:var(--background)] p-2 text-xs">
                          {formatJson(event.input)}
                        </pre>
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">Output</p>
                        <pre className="mt-1 max-h-64 overflow-auto rounded-lg bg-[color:var(--background)] p-2 text-xs">
                          {formatJson(event.error_message ? { error: event.error_type, message: event.error_message } : event.output)}
                        </pre>
                      </div>
                    </div>
                  </details>
                </li>
              ))}
            </ol>
          </section>
        </div>
      ) : null}
    </main>
  );
}
