"use client";

import { StateMessage } from "@/components/common/StateMessage";
import type { CandidateFormValues } from "@/types/candidate";
import type { FormEvent } from "react";

type CandidateCreateModalProps = {
  candidateFormValues: CandidateFormValues;
  isCreatingCandidate: boolean;
  createCandidateError: string | null;
  createCandidateSuccess: string | null;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onFieldChange: (field: keyof CandidateFormValues, value: string) => void;
  onReset: () => void;
};

export function CandidateCreateModal({
  candidateFormValues,
  isCreatingCandidate,
  createCandidateError,
  createCandidateSuccess,
  onClose,
  onSubmit,
  onFieldChange,
  onReset,
}: CandidateCreateModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgb(12_28_63/0.45)] px-4 py-6">
      <div className="panel max-h-full w-full max-w-2xl overflow-y-auto shadow-[var(--shadow-overlay)]">
        <div className="flex items-start justify-between gap-4 bg-[color:var(--board)] px-6 py-5 text-white [--focus-ring:#ffffff]">
          <div>
            <h2 className="font-display text-[1.75rem]">
              Register new candidate
            </h2>
            <p className="mt-1 text-sm">
              Create a candidate record with the required profile and pipeline fields.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="btn shrink-0 border-white/60 bg-transparent text-white hover:border-white hover:bg-white/10"
          >
            Close
          </button>
        </div>

        <div className="p-6">
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={onSubmit}>
          <label className="block text-sm text-[color:var(--ink-muted)] sm:col-span-2">
            <span className="mb-1.5 block font-semibold text-[color:var(--ink)]">Full name</span>
            <input
              value={candidateFormValues.fullName}
              onChange={(event) => onFieldChange("fullName", event.target.value)}
              className="field w-full"
              placeholder="Candidate full name"
            />
          </label>

          <label className="block text-sm text-[color:var(--ink-muted)]">
            <span className="mb-1.5 block font-semibold text-[color:var(--ink)]">Email</span>
            <input
              type="email"
              value={candidateFormValues.email}
              onChange={(event) => onFieldChange("email", event.target.value)}
              className="field w-full"
              placeholder="candidate@example.com"
            />
          </label>

          <label className="block text-sm text-[color:var(--ink-muted)]">
            <span className="mb-1.5 block font-semibold text-[color:var(--ink)]">Position</span>
            <input
              value={candidateFormValues.position}
              onChange={(event) => onFieldChange("position", event.target.value)}
              className="field w-full"
              placeholder="Applied position"
            />
          </label>

          <label className="block text-sm text-[color:var(--ink-muted)]">
            <span className="mb-1.5 block font-semibold text-[color:var(--ink)]">Status</span>
            <input
              value={candidateFormValues.status}
              onChange={(event) => onFieldChange("status", event.target.value)}
              className="field w-full"
              placeholder="Current status"
            />
          </label>

          <label className="block text-sm text-[color:var(--ink-muted)]">
            <span className="mb-1.5 block font-semibold text-[color:var(--ink)]">Stage</span>
            <input
              value={candidateFormValues.stage}
              onChange={(event) => onFieldChange("stage", event.target.value)}
              className="field w-full"
              placeholder="Pipeline stage"
            />
          </label>

          <div className="flex items-center gap-3 sm:col-span-2">
            <button
              type="submit"
              disabled={isCreatingCandidate}
              className="btn-primary"
            >
              {isCreatingCandidate ? "Creating..." : "Create candidate"}
            </button>

            <button
              type="button"
              onClick={onReset}
              className="btn-secondary"
            >
              Reset
            </button>
          </div>
        </form>

        {createCandidateError ? (
          <StateMessage tone="error" className="mt-4">
            {createCandidateError}
          </StateMessage>
        ) : null}

        {createCandidateSuccess ? (
          <StateMessage tone="success" className="mt-4">
            {createCandidateSuccess}
          </StateMessage>
        ) : null}
        </div>
      </div>
    </div>
  );
}