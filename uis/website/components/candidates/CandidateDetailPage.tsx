"use client";

import { Icon } from "@/components/common/Icon";
import { StateMessage } from "@/components/common/StateMessage";
import {
  applyCandidateFormValues,
  applyStatusAndStage,
  getCandidateFormValues,
  getCandidateFullName,
  getCandidateStage,
  getCandidateStatus,
  getStringField,
  toDisplayText,
  validateCandidateForm,
} from "@/lib/candidate";
import { RECORDS_ERROR_COPY, describeError } from "@/lib/friendly-error";
import {
  fetchCandidateById,
  replaceCandidate,
  updateCandidateStatusStage,
} from "@/services/candidates-service";
import {
  createCandidateNote,
  deleteCandidateNote,
  fetchCandidateNotes,
} from "@/services/notes-service";
import type { AsyncStatus } from "@/types/async-state";
import type { CandidateFormValues, CandidateRecord } from "@/types/candidate";
import type { CandidateNote } from "@/types/note";
import Link from "next/link";
import { useParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";

export default function CandidateDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";

  const [candidate, setCandidate] = useState<CandidateRecord | null>(null);
  const [notes, setNotes] = useState<CandidateNote[]>([]);
  const [candidateFormValues, setCandidateFormValues] = useState<CandidateFormValues>({
    fullName: "",
    email: "",
    position: "",
    status: "",
    stage: "",
  });
  const [statusValue, setStatusValue] = useState("");
  const [stageValue, setStageValue] = useState("");
  const [newNote, setNewNote] = useState("");

  const [candidateFetchStatus, setCandidateFetchStatus] = useState<AsyncStatus>("idle");
  const [candidateFetchError, setCandidateFetchError] = useState<string | null>(null);
  const [notesFetchStatus, setNotesFetchStatus] = useState<AsyncStatus>("idle");
  const [notesFetchError, setNotesFetchError] = useState<string | null>(null);

  const [isSubmittingCandidateForm, setIsSubmittingCandidateForm] = useState(false);
  const [isSavingRecord, setIsSavingRecord] = useState(false);
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);

  const [candidateFormError, setCandidateFormError] = useState<string | null>(null);
  const [candidateFormSuccess, setCandidateFormSuccess] = useState<string | null>(null);
  const [recordActionError, setRecordActionError] = useState<string | null>(null);
  const [recordActionSuccess, setRecordActionSuccess] = useState<string | null>(null);
  const [noteActionError, setNoteActionError] = useState<string | null>(null);
  const [noteActionSuccess, setNoteActionSuccess] = useState<string | null>(null);

  const [candidateAttempt, setCandidateAttempt] = useState(0);
  const [notesAttempt, setNotesAttempt] = useState(0);

  const retryCandidate = useCallback(() => setCandidateAttempt((current) => current + 1), []);
  const retryNotes = useCallback(() => setNotesAttempt((current) => current + 1), []);

  // The record and its notes load, fail and retry independently: retrying the
  // notes must not reload the record and wipe edits in progress in its form.
  useEffect(() => {
    if (!id) {
      return;
    }

    let active = true;

    async function loadCandidate() {
      setCandidateFetchStatus("loading");
      setCandidateFetchError(null);

      try {
        const loadedCandidate = await fetchCandidateById(id);
        if (!active) {
          return;
        }

        setCandidate(loadedCandidate);
        setCandidateFormValues(getCandidateFormValues(loadedCandidate));
        setStatusValue(getCandidateStatus(loadedCandidate));
        setStageValue(getCandidateStage(loadedCandidate));
        setCandidateFetchStatus("success");
      } catch (loadError) {
        if (!active) {
          return;
        }

        setCandidateFetchError(describeError(loadError, "Could not load this candidate.", RECORDS_ERROR_COPY).message);
        setCandidateFetchStatus("error");
      }
    }

    void loadCandidate();

    return () => {
      active = false;
    };
  }, [id, candidateAttempt]);

  useEffect(() => {
    if (!id) {
      return;
    }

    let active = true;

    async function loadNotes() {
      setNotesFetchStatus("loading");
      setNotesFetchError(null);

      try {
        const loadedNotes = await fetchCandidateNotes(id);
        if (!active) {
          return;
        }

        setNotes(loadedNotes);
        setNotesFetchStatus("success");
      } catch (loadError) {
        if (!active) {
          return;
        }

        setNotesFetchError(
          describeError(loadError, "Could not load the notes for this candidate.", RECORDS_ERROR_COPY).message,
        );
        setNotesFetchStatus("error");
      }
    }

    void loadNotes();

    return () => {
      active = false;
    };
  }, [id, notesAttempt]);

  async function handleRecordUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!candidate || !id) {
      return;
    }

    const payload = {
      status: statusValue.trim(),
      stage: stageValue.trim(),
    };

    setIsSavingRecord(true);
    setRecordActionError(null);
    setRecordActionSuccess(null);

    try {
      const updatedCandidate = await updateCandidateStatusStage(id, payload);
      const nextCandidate = updatedCandidate ?? applyStatusAndStage(candidate, payload);

      setCandidate(nextCandidate);
      setCandidateFormValues(getCandidateFormValues(nextCandidate));
      setStatusValue(getCandidateStatus(nextCandidate));
      setStageValue(getCandidateStage(nextCandidate));
      setRecordActionSuccess("Status and stage updated.");
    } catch (updateError) {
      setRecordActionError(
        describeError(updateError, "Could not update the status and stage. Try again.", RECORDS_ERROR_COPY).message,
      );
    } finally {
      setIsSavingRecord(false);
    }
  }

  async function handleCandidateSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!candidate || !id) {
      return;
    }

    const validationError = validateCandidateForm(candidateFormValues);
    if (validationError) {
      setCandidateFormError(validationError);
      setCandidateFormSuccess(null);
      return;
    }

    setIsSubmittingCandidateForm(true);
    setCandidateFormError(null);
    setCandidateFormSuccess(null);

    try {
      const nextCandidatePayload = applyCandidateFormValues(candidate, candidateFormValues);
      const updatedCandidate = await replaceCandidate(id, nextCandidatePayload);
      const nextCandidate = updatedCandidate ?? nextCandidatePayload;

      setCandidate(nextCandidate);
      setCandidateFormValues(getCandidateFormValues(nextCandidate));
      setStatusValue(getCandidateStatus(nextCandidate));
      setStageValue(getCandidateStage(nextCandidate));
      setCandidateFormSuccess("Candidate details updated successfully.");
    } catch (updateError) {
      setCandidateFormError(
        describeError(updateError, "Could not save the candidate details. Try again.", RECORDS_ERROR_COPY).message,
      );
    } finally {
      setIsSubmittingCandidateForm(false);
    }
  }

  async function handleAddNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!id) {
      return;
    }

    const noteContent = newNote.trim();
    if (!noteContent) {
      return;
    }

    setIsSavingNote(true);
    setNoteActionError(null);
    setNoteActionSuccess(null);

    let isSaved = false;
    let createdNote: CandidateNote | null = null;

    try {
      createdNote = await createCandidateNote(id, noteContent);
      isSaved = true;
    } catch (createError) {
      setNoteActionError(describeError(createError, "Could not add the note. Try again.", RECORDS_ERROR_COPY).message);
    } finally {
      setIsSavingNote(false);
    }

    if (!isSaved) {
      return;
    }

    // The note is saved from here on, so the draft is cleared before anything
    // else can fail - a resubmit would otherwise add it twice.
    setNewNote("");
    setNoteActionSuccess("Note added successfully.");

    if (createdNote) {
      const note = createdNote;
      setNotes((currentNotes) => [note, ...currentNotes]);
    } else {
      // Saved, but the API did not echo it back: reload the list to show it.
      // A failure there is reported as a notes-loading problem, with a retry.
      retryNotes();
    }
  }

  async function handleDeleteNote(noteId: string) {
    if (!id) {
      return;
    }

    setDeletingNoteId(noteId);
    setNoteActionError(null);
    setNoteActionSuccess(null);

    try {
      await deleteCandidateNote(id, noteId);
      setNotes((currentNotes) => currentNotes.filter((note) => note.id !== noteId));
      setNoteActionSuccess("Note deleted successfully.");
    } catch (deleteError) {
      setNoteActionError(describeError(deleteError, "Could not delete the note. Try again.", RECORDS_ERROR_COPY).message);
    } finally {
      setDeletingNoteId(null);
    }
  }

  const candidateName = getCandidateFullName(candidate);
  const candidateEmail = getStringField(candidate, ["email", "emailAddress", "contactEmail"]);
  const candidatePosition = getStringField(candidate, ["position", "appliedPosition", "role", "jobTitle"]);
  const detailEntries = Object.entries(candidate ?? {}).filter(
    ([key]) =>
      ![
        "status",
        "currentStatus",
        "stage",
        "currentStage",
        "pipelineStage",
        "fullName",
        "name",
        "full_name",
        "candidateName",
        "firstName",
        "first_name",
        "lastName",
        "last_name",
        "email",
        "emailAddress",
        "contactEmail",
        "position",
        "appliedPosition",
        "role",
        "jobTitle",
      ].includes(key),
  );

  return (
    <main>
      <header className="bg-[color:var(--board)] text-white [--focus-ring:#ffffff]">
        <div className="mx-auto w-full max-w-5xl px-4 py-7 sm:px-6 sm:py-9">
          <Link
            href="/candidates"
            className="-ml-1 mb-4 inline-flex items-center gap-1.5 rounded-[var(--radius-control)] px-1 py-0.5 text-sm font-semibold text-white underline-offset-4 hover:underline"
          >
            <Icon name="arrow-left" className="h-4 w-4" />
            Back to candidates
          </Link>
          <h1 className="font-display text-[clamp(2rem,4vw,2.75rem)]">Candidate Detail</h1>
          <p className="tabular mt-2 break-all text-sm">Candidate ID: {id || "-"}</p>
        </div>
      </header>

      <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-10">

        {!id ? (
          <StateMessage tone="error">
            This link does not name a candidate. Go back to the candidate list and open one from there.
          </StateMessage>
        ) : null}

        {candidateFetchStatus === "loading" ? <StateMessage tone="info">Loading candidate...</StateMessage> : null}

        {candidateFetchStatus === "error" && candidateFetchError ? (
          <StateMessage tone="error">
            <p>{candidateFetchError}</p>
            <button
              type="button"
              onClick={retryCandidate}
              className="btn-danger mt-3"
            >
              Try again
            </button>
          </StateMessage>
        ) : null}

        {candidateFetchStatus === "success" && candidate ? (
          <div className="space-y-6">
            <section className="panel p-5 sm:p-6">
              <div className="border-b-2 border-[color:var(--ink)] pb-4">
                <h2 className="font-display text-[1.875rem] text-[color:var(--ink)]">{candidateName}</h2>
                <p className="mt-1 break-words text-sm text-[color:var(--ink-muted)]">{candidateEmail || "No email available"}</p>
                <p className="mt-1 text-sm text-[color:var(--ink-muted)]">{candidatePosition || "No position available"}</p>
              </div>

              <form className="mt-5 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={handleRecordUpdate}>
                <label className="block text-sm text-[color:var(--ink-muted)]">
                  <span className="mb-1.5 block font-semibold text-[color:var(--ink)]">Status</span>
                  <input
                    value={statusValue}
                    onChange={(event) => setStatusValue(event.target.value)}
                    className="field w-full"
                    placeholder="Update candidate status"
                  />
                </label>

                <label className="block text-sm text-[color:var(--ink-muted)]">
                  <span className="mb-1.5 block font-semibold text-[color:var(--ink)]">Stage</span>
                  <input
                    value={stageValue}
                    onChange={(event) => setStageValue(event.target.value)}
                    className="field w-full"
                    placeholder="Update pipeline stage"
                  />
                </label>

                <button
                  type="submit"
                  disabled={isSavingRecord}
                  className="btn-primary"
                >
                  {isSavingRecord ? "Saving..." : "Save changes"}
                </button>
              </form>

              {recordActionError ? (
                <StateMessage tone="error" className="mt-4">
                  {recordActionError}
                </StateMessage>
              ) : null}

              {recordActionSuccess ? (
                <StateMessage tone="success" className="mt-4">
                  {recordActionSuccess}
                </StateMessage>
              ) : null}
            </section>

            <section className="panel p-5 sm:p-6">
              <div>
                <h2 className="font-display text-[1.5rem] text-[color:var(--ink)]">Edit candidate data</h2>
                <p className="mt-1 text-sm text-[color:var(--ink-muted)]">Update the main profile fields and save the record with PUT /records/:id.</p>
              </div>

              <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={handleCandidateSave}>
                <label className="block text-sm text-[color:var(--ink-muted)] sm:col-span-2">
                  <span className="mb-1.5 block font-semibold text-[color:var(--ink)]">Full name</span>
                  <input
                    value={candidateFormValues.fullName}
                    onChange={(event) => {
                      setCandidateFormSuccess(null);
                      setCandidateFormError(null);
                      setCandidateFormValues((currentValues) => ({ ...currentValues, fullName: event.target.value }));
                    }}
                    className="field w-full"
                    placeholder="Candidate full name"
                  />
                </label>

                <label className="block text-sm text-[color:var(--ink-muted)]">
                  <span className="mb-1.5 block font-semibold text-[color:var(--ink)]">Email</span>
                  <input
                    type="email"
                    value={candidateFormValues.email}
                    onChange={(event) => {
                      setCandidateFormSuccess(null);
                      setCandidateFormError(null);
                      setCandidateFormValues((currentValues) => ({ ...currentValues, email: event.target.value }));
                    }}
                    className="field w-full"
                    placeholder="candidate@example.com"
                  />
                </label>

                <label className="block text-sm text-[color:var(--ink-muted)]">
                  <span className="mb-1.5 block font-semibold text-[color:var(--ink)]">Position</span>
                  <input
                    value={candidateFormValues.position}
                    onChange={(event) => {
                      setCandidateFormSuccess(null);
                      setCandidateFormError(null);
                      setCandidateFormValues((currentValues) => ({ ...currentValues, position: event.target.value }));
                    }}
                    className="field w-full"
                    placeholder="Applied position"
                  />
                </label>

                <label className="block text-sm text-[color:var(--ink-muted)]">
                  <span className="mb-1.5 block font-semibold text-[color:var(--ink)]">Status</span>
                  <input
                    value={candidateFormValues.status}
                    onChange={(event) => {
                      setCandidateFormSuccess(null);
                      setCandidateFormError(null);
                      setCandidateFormValues((currentValues) => ({ ...currentValues, status: event.target.value }));
                    }}
                    className="field w-full"
                    placeholder="Current status"
                  />
                </label>

                <label className="block text-sm text-[color:var(--ink-muted)]">
                  <span className="mb-1.5 block font-semibold text-[color:var(--ink)]">Stage</span>
                  <input
                    value={candidateFormValues.stage}
                    onChange={(event) => {
                      setCandidateFormSuccess(null);
                      setCandidateFormError(null);
                      setCandidateFormValues((currentValues) => ({ ...currentValues, stage: event.target.value }));
                    }}
                    className="field w-full"
                    placeholder="Pipeline stage"
                  />
                </label>

                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={isSubmittingCandidateForm}
                    className="btn-primary"
                  >
                    {isSubmittingCandidateForm ? "Saving candidate..." : "Save candidate data"}
                  </button>
                </div>
              </form>

              {candidateFormError ? (
                <StateMessage tone="error" className="mt-4">
                  {candidateFormError}
                </StateMessage>
              ) : null}

              {candidateFormSuccess ? (
                <StateMessage tone="success" className="mt-4">
                  {candidateFormSuccess}
                </StateMessage>
              ) : null}
            </section>

            <section className="panel p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-[1.5rem] text-[color:var(--ink)]">Notes</h2>
                  <p className="mt-1 text-sm text-[color:var(--ink-muted)]">Track conversation history and recruiting context.</p>
                </div>
                {notesFetchStatus === "loading" ? <p className="text-sm text-[color:var(--ink-muted)]">Loading notes...</p> : null}
              </div>

              <form className="mt-4 space-y-3" onSubmit={handleAddNote}>
                <label className="block text-sm text-[color:var(--ink-muted)]">
                  <span className="mb-1.5 block font-semibold text-[color:var(--ink)]">Add note</span>
                  <textarea
                    value={newNote}
                    onChange={(event) => {
                      setNoteActionSuccess(null);
                      setNoteActionError(null);
                      setNewNote(event.target.value);
                    }}
                    className="min-h-28 field w-full"
                    placeholder="Write a note for this candidate"
                  />
                </label>
                <button type="submit" disabled={isSavingNote || !newNote.trim()} className="btn-primary">
                  {isSavingNote ? "Adding..." : "Add note"}
                </button>
              </form>

              {notesFetchStatus === "error" && notesFetchError ? (
                <StateMessage tone="error" className="mt-4">
                  <p>{notesFetchError}</p>
                  <button
                    type="button"
                    onClick={retryNotes}
                    className="btn-danger mt-3"
                  >
                    Try again
                  </button>
                </StateMessage>
              ) : null}

              {noteActionError ? (
                <StateMessage tone="error" className="mt-4">
                  {noteActionError}
                </StateMessage>
              ) : null}

              {noteActionSuccess ? (
                <StateMessage tone="success" className="mt-4">
                  {noteActionSuccess}
                </StateMessage>
              ) : null}

              {notesFetchStatus === "success" && notes.length === 0 ? (
                <p className="mt-5 border-t border-[color:var(--hairline)] pt-5 text-sm text-[color:var(--ink-muted)]">
                  No notes have been added for this candidate yet.
                </p>
              ) : null}

              {notesFetchStatus === "success" && notes.length > 0 ? (
                <ul className="mt-5 divide-y divide-[color:var(--hairline)] border-y border-[color:var(--hairline)]">
                  {notes.map((note) => (
                    <li key={note.id} className="py-4">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <p className="whitespace-pre-wrap break-words text-sm text-[color:var(--ink)]">{note.body}</p>
                          <p className="mt-2 text-xs text-[color:var(--ink-muted)]">
                            {[note.author, note.createdAt].filter(Boolean).join(" • ") || "No metadata available"}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteNote(note.id)}
                          disabled={deletingNoteId === note.id}
                          className="btn-secondary shrink-0"
                        >
                          {deletingNoteId === note.id ? "Deleting..." : "Delete"}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>

            <section className="panel divide-y divide-[color:var(--hairline)] overflow-hidden">
              {detailEntries.map(([key, value]) => (
                <div key={key} className="grid gap-1 px-5 py-3.5 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-6">
                  <p className="text-xs font-semibold text-[color:var(--ink-muted)] sm:pt-0.5">{key}</p>
                  <p className="whitespace-pre-wrap break-words text-sm text-[color:var(--ink)]">{toDisplayText(value)}</p>
                </div>
              ))}
            </section>
          </div>
        ) : null}
      </div>
    </main>
  );
}
