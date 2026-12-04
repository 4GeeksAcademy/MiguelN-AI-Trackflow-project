"use client";

import { useEffect, useRef, useState } from "react";
import { describePipelineTriggerError, getPipelineStatus, triggerPipelineRun } from "@/lib/reporting";
import type { PipelineRunStatus } from "@/types/reporting";

const POLL_MS = 5000;
const GIVE_UP_MS = 10 * 60 * 1000;

type Phase =
  | { kind: "idle" }
  | { kind: "starting" }
  | { kind: "waiting"; since: number }
  | { kind: "done"; outcome: PipelineRunStatus["status"] }
  | { kind: "error"; message: string }
  | { kind: "timeout" };

/**
 * "Recalculate now": asks the scheduler for a pipeline run (`POST /reporting/pipeline-runs`)
 * instead of waiting for Monday 06:00, then follows the latest run until one that finished
 * after the request is reported, and hands it to the dashboard so the figures reload.
 */
export function PipelineRunControl({ onFinished }: { onFinished: (run: PipelineRunStatus) => void }) {
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const finished = useRef(onFinished);

  useEffect(() => {
    finished.current = onFinished;
  }, [onFinished]);

  useEffect(() => {
    if (phase.kind !== "waiting") return;
    let active = true;
    const timer = window.setInterval(() => {
      if (Date.now() - phase.since > GIVE_UP_MS) {
        setPhase({ kind: "timeout" });
        return;
      }
      getPipelineStatus()
        .then((run) => {
          if (!active || !run || run.status === "running" || !run.finished_at) return;
          if (Date.parse(run.finished_at) >= phase.since) {
            setPhase({ kind: "done", outcome: run.status });
            finished.current(run);
          }
        })
        .catch(() => undefined);
    }, POLL_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [phase]);

  async function start() {
    setPhase({ kind: "starting" });
    const since = Date.now() - 1000;
    try {
      await triggerPipelineRun();
      setPhase({ kind: "waiting", since });
    } catch (error) {
      setPhase({ kind: "error", message: describePipelineTriggerError(error) });
    }
  }

  const busy = phase.kind === "starting" || phase.kind === "waiting";
  const message =
    phase.kind === "starting"
      ? "Scheduling the recalculation…"
      : phase.kind === "waiting"
        ? "Recalculating the figures. This page updates when the run finishes."
        : phase.kind === "done"
          ? phase.outcome === "completed"
            ? "Recalculation finished. The figures below are up to date."
            : `The recalculation ended as ${phase.outcome}. The figures below are the last good ones.`
          : phase.kind === "timeout"
            ? "The run is taking longer than usual. Refresh the page later to see it."
            : phase.kind === "error"
              ? phase.message
              : null;

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <button
        type="button"
        onClick={start}
        disabled={busy}
        aria-busy={busy}
        className="inline-flex min-h-10 items-center rounded-xl bg-[color:var(--brand-primary)] px-4 py-2 text-sm font-semibold text-[color:var(--on-brand)] transition hover:bg-[color:var(--brand-secondary)] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? "Recalculating…" : "Recalculate now"}
      </button>
      {message ? (
        <p
          role={phase.kind === "error" ? "alert" : "status"}
          className={`max-w-xs text-xs sm:text-right ${phase.kind === "error" ? "text-red-700" : "text-slate-600"}`}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
