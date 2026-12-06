"use client";

import { FlapText } from "@/components/common/FlapText";
import { Icon } from "@/components/common/Icon";
import { StateMessage } from "@/components/common/StateMessage";
import { RECORDS_ERROR_COPY, describeError } from "@/lib/friendly-error";
import {
  candidateId,
  emptyCandidateFormValues,
  getCandidateFullName,
  toDisplayText,
  validateCandidateForm,
} from "@/lib/candidate";
import { createCandidate, fetchCandidates } from "@/services/candidates-service";
import type { AsyncStatus } from "@/types/async-state";
import type { CandidateFormValues, CandidateRecord } from "@/types/candidate";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useCallback, useEffect, useMemo, useState } from "react";

const CandidateCreateModal = dynamic(
  () => import("@/components/candidates/CandidateCreateModal").then((module) => module.CandidateCreateModal),
  {
    loading: () => (
      <div role="status" className="fixed inset-0 z-50 grid place-items-center bg-[rgb(12_28_63/0.35)]">
        <span className="panel px-4 py-3 text-sm shadow-[var(--shadow-overlay)]">Loading candidate form...</span>
      </div>
    ),
  },
);

type CandidateListItem = {
  id: string;
  fullName: string;
  email: string;
  position: string;
  status: string;
  stage: string;
};

type CandidateFilterProps = {
  label: string;
  placeholder: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
};

function CandidateFilter({ label, placeholder, options, value, onChange }: CandidateFilterProps) {
  return (
    <label className="block">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="field w-full"
      >
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

export default function CandidatesListPage() {
  return (
    <Suspense
      fallback={
        <main className="px-4 py-8 sm:px-6 sm:py-10">
          <div className="mx-auto w-full max-w-6xl">
            <StateMessage tone="info">Loading candidate pipeline...</StateMessage>
          </div>
        </main>
      }
    >
      <CandidatesListContent />
    </Suspense>
  );
}

function CandidatesListContent() {
  const [candidates, setCandidates] = useState<CandidateRecord[]>([]);
  const [totalCandidates, setTotalCandidates] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageLimit, setPageLimit] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [listStatus, setListStatus] = useState<AsyncStatus>("loading");
  const [listError, setListError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isCreatingCandidate, setIsCreatingCandidate] = useState(false);
  const [createCandidateError, setCreateCandidateError] = useState<string | null>(null);
  const [createCandidateSuccess, setCreateCandidateSuccess] = useState<string | null>(null);
  const [candidateFormValues, setCandidateFormValues] = useState<CandidateFormValues>(emptyCandidateFormValues());

  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const statusFilter = (searchParams.get("status") ?? "").trim().toLowerCase();
  const stageFilter = (searchParams.get("stage") ?? "").trim().toLowerCase();

  const retry = useCallback(() => setAttempt((current) => current + 1), []);

  /**
   * Reloads the list in place after a create. It reports its own failure on the
   * list, with a retry, and never throws: a failed refresh must not be mistaken
   * for a failed create by the caller.
   */
  async function refreshCandidates(options?: { silent?: boolean }) {
    if (!options?.silent) {
      setListStatus("loading");
    }

    setListError(null);

    try {
      const data = await fetchCandidates();
      setCandidates(data.candidates);
      setTotalCandidates(data.total);
      setCurrentPage(data.page);
      setPageLimit(data.limit);
      setListStatus("success");
    } catch (loadError) {
      setListError(describeError(loadError, "Could not refresh the candidate list.", RECORDS_ERROR_COPY).message);
      setListStatus("error");
    }
  }

  useEffect(() => {
    let active = true;

    async function loadCandidatesOnMount() {
      setListStatus("loading");
      setListError(null);

      try {
        const data = await fetchCandidates();
        if (!active) {
          return;
        }

        setCandidates(data.candidates);
        setTotalCandidates(data.total);
        setCurrentPage(data.page);
        setPageLimit(data.limit);
        setListStatus("success");
      } catch (loadError) {
        if (!active) {
          return;
        }

        setListError(describeError(loadError, "Could not load the candidate list.", RECORDS_ERROR_COPY).message);
        setListStatus("error");
      }
    }

    void loadCandidatesOnMount();

    return () => {
      active = false;
    };
  }, [attempt]);

  const totalLabel = useMemo(() => {
    if (listStatus === "loading") {
      return "Loading candidates...";
    }

    return `${totalCandidates} total candidates`;
  }, [listStatus, totalCandidates]);

  const normalizedCandidates = useMemo<CandidateListItem[]>(() => {
    return candidates.map((candidate, index) => {
      const id = candidateId(candidate, index);
      const fullName = getCandidateFullName(candidate);
      const email = toDisplayText(candidate.email ?? candidate.emailAddress ?? candidate.contactEmail);
      const position = toDisplayText(
        candidate.position ?? candidate.appliedPosition ?? candidate.role ?? candidate.jobTitle,
      );
      const status = toDisplayText(candidate.status ?? candidate.currentStatus);
      const stage = toDisplayText(candidate.stage ?? candidate.currentStage ?? candidate.pipelineStage);

      return {
        id,
        fullName,
        email,
        position,
        status,
        stage,
      };
    });
  }, [candidates]);

  const statusOptions = useMemo(() => {
    const unique = new Set<string>();
    for (const candidate of normalizedCandidates) {
      if (candidate.status !== "-") {
        unique.add(candidate.status);
      }
    }

    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [normalizedCandidates]);

  const stageOptions = useMemo(() => {
    const unique = new Set<string>();
    for (const candidate of normalizedCandidates) {
      if (candidate.stage !== "-") {
        unique.add(candidate.stage);
      }
    }

    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [normalizedCandidates]);

  const filteredCandidates = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();

    return normalizedCandidates.filter((candidate) => {
      const matchesSearch =
        !normalizedSearch ||
        candidate.fullName.toLowerCase().includes(normalizedSearch) ||
        candidate.email.toLowerCase().includes(normalizedSearch);
      const matchesStatus = !statusFilter || candidate.status.toLowerCase() === statusFilter;
      const matchesStage = !stageFilter || candidate.stage.toLowerCase() === stageFilter;

      return matchesSearch && matchesStatus && matchesStage;
    });
  }, [normalizedCandidates, searchTerm, statusFilter, stageFilter]);

  const pageLabel = useMemo(() => {
    if (listStatus === "loading") {
      return "Loading page info...";
    }

    return `Page ${currentPage} • Limit ${pageLimit} • Showing ${filteredCandidates.length}`;
  }, [currentPage, filteredCandidates.length, listStatus, pageLimit]);

  function updateQueryFilter(key: "status" | "stage", value: string): void {
    const params = new URLSearchParams(searchParams.toString());

    if (!value) {
      params.delete(key);
    } else {
      params.set(key, value);
    }

    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  async function handleCreateCandidate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const validationError = validateCandidateForm(candidateFormValues);
    if (validationError) {
      setCreateCandidateError(validationError);
      setCreateCandidateSuccess(null);
      return;
    }

    setIsCreatingCandidate(true);
    setCreateCandidateError(null);
    setCreateCandidateSuccess(null);

    let isCreated = false;

    try {
      await createCandidate(candidateFormValues);
      isCreated = true;
    } catch (createError) {
      setCreateCandidateError(
        describeError(
          createError,
          "Could not create the candidate. Check the details and try again.",
          RECORDS_ERROR_COPY,
        ).message,
      );
    } finally {
      setIsCreatingCandidate(false);
    }

    if (!isCreated) {
      return;
    }

    // The record exists from here on. The form is cleared and success is shown
    // before the list reloads, so a failed refresh cannot invite duplicate submission.
    setCandidateFormValues(emptyCandidateFormValues());
    setCreateCandidateSuccess("Candidate created successfully.");
    await refreshCandidates({ silent: true });
  }

  return (
    <main>
      {/* The page's board: its name, what it is for, and the pipeline's figures on tiles. */}
      <section className="bg-[color:var(--board)] text-white">
        <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-8 sm:px-6 sm:py-10 md:grid-cols-[minmax(0,1.6fr)_minmax(17rem,1fr)] md:items-end">
          <div>
            <h1 className="font-display text-[clamp(2.125rem,4.4vw,3.25rem)]">Candidate Pipeline Control Center</h1>
            <p className="mt-3 max-w-3xl text-[0.9375rem] leading-relaxed sm:text-base">
              Built with the same TrackFlow identity used across our operations platform. Recruit faster, keep decisions visible,
              and move talent through each stage with confidence.
            </p>
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-[var(--radius-panel)] bg-[color:var(--board-deep)] p-4 sm:p-5">
            <div>
              <dt className="text-xs font-semibold text-[#dce6fb]">Candidates</dt>
              <dd className="mt-1.5 text-[1.75rem]">
                <FlapText text={String(totalCandidates)} />
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#dce6fb]">Page</dt>
              <dd className="mt-1.5 text-[1.75rem]">
                <FlapText text={String(currentPage)} />
              </dd>
            </div>
            <div className="col-span-2 border-t border-white/20 pt-3">
              <dt className="text-xs font-semibold text-[#dce6fb]">Motto</dt>
              <dd className="font-display mt-1 text-[1.375rem]">Faster routes, smarter deliveries</dd>
            </div>
          </dl>
        </div>
      </section>

      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <header className="flex flex-col gap-4 border-b-2 border-[color:var(--ink)] pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-[1.875rem] text-[color:var(--ink)]">Candidate Pipeline</h2>
            <p className="mt-2 text-sm text-[color:var(--ink-muted)]">{totalLabel}</p>
            <p className="mt-1 text-sm text-[color:var(--ink-muted)]">{pageLabel}</p>
          </div>

          <button
            type="button"
            onClick={() => {
              setCreateCandidateError(null);
              setCreateCandidateSuccess(null);
              setIsCreateModalOpen(true);
            }}
            className="btn-primary gap-2 self-start sm:self-auto"
          >
            <Icon name="plus" className="h-4 w-4" />
            Register candidate
          </button>
        </header>

        <section className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="relative">
            <Icon
              name="search"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[color:var(--ink-muted)]"
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search by full name or email"
              aria-label="Search by full name or email"
              className="field w-full pl-9"
            />
          </div>
          <CandidateFilter
            label="Filter candidates by status"
            placeholder="All statuses"
            options={statusOptions}
            value={searchParams.get("status") ?? ""}
            onChange={(value) => updateQueryFilter("status", value)}
          />
          <CandidateFilter
            label="Filter candidates by stage"
            placeholder="All stages"
            options={stageOptions}
            value={searchParams.get("stage") ?? ""}
            onChange={(value) => updateQueryFilter("stage", value)}
          />
        </section>

        <div className="mt-5">
          {listStatus === "loading" ? <StateMessage tone="info">Loading candidates...</StateMessage> : null}

          {listStatus === "error" && listError ? (
            <StateMessage tone="error">
              <p>{listError}</p>
              <button type="button" onClick={retry} className="btn-danger mt-3">
                Try again
              </button>
            </StateMessage>
          ) : null}

          {listStatus === "success" && normalizedCandidates.length === 0 ? (
            <p className="panel px-5 py-10 text-center text-[color:var(--ink-muted)]">
              No candidates have been registered yet.
            </p>
          ) : null}

          {listStatus === "success" && normalizedCandidates.length > 0 && filteredCandidates.length === 0 ? (
            <p className="panel px-5 py-10 text-center text-[color:var(--ink-muted)]">
              No candidates match the current search and filters.
            </p>
          ) : null}

          {listStatus === "success" && filteredCandidates.length > 0 ? (
            <ul className="panel divide-y divide-[color:var(--hairline)] overflow-hidden">
              {filteredCandidates.map((candidate, index) => {
                return (
                  <li key={`${candidate.id}-${index}`}>
                    <Link
                      href={`/candidates/${encodeURIComponent(candidate.id)}`}
                      className="group grid gap-3 px-5 py-4 transition-colors hover:bg-[color:color-mix(in_srgb,var(--brand-primary)_5%,transparent)] sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:gap-6"
                    >
                      <div className="min-w-0">
                        <h3 className="font-display text-[1.375rem] text-[color:var(--ink)] group-hover:text-[color:var(--brand-primary)]">
                          {candidate.fullName}
                        </h3>
                        <p className="break-words text-sm text-[color:var(--ink-muted)]">{candidate.email}</p>
                      </div>

                      <div className="grid gap-0.5 text-sm text-[color:var(--ink)] sm:text-right">
                        <p>
                          <span className="text-[color:var(--ink-muted)]">Position:</span> {candidate.position}
                        </p>
                        <p>
                          <span className="text-[color:var(--ink-muted)]">Status:</span> {candidate.status}
                        </p>
                        <p>
                          <span className="text-[color:var(--ink-muted)]">Stage:</span> {candidate.stage}
                        </p>
                      </div>

                      <Icon
                        name="chevron-right"
                        className="hidden h-5 w-5 text-[color:var(--ink-muted)] group-hover:text-[color:var(--brand-primary)] sm:block"
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      </div>

      {isCreateModalOpen ? (
        <CandidateCreateModal
          candidateFormValues={candidateFormValues}
          isCreatingCandidate={isCreatingCandidate}
          createCandidateError={createCandidateError}
          createCandidateSuccess={createCandidateSuccess}
          onClose={() => setIsCreateModalOpen(false)}
          onSubmit={handleCreateCandidate}
          onFieldChange={(field, value) => {
            setCreateCandidateError(null);
            setCreateCandidateSuccess(null);
            setCandidateFormValues((currentValues) => ({ ...currentValues, [field]: value }));
          }}
          onReset={() => {
            setCandidateFormValues(emptyCandidateFormValues());
            setCreateCandidateError(null);
            setCreateCandidateSuccess(null);
          }}
        />
      ) : null}
    </main>
  );
}
