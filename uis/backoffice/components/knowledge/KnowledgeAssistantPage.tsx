"use client";

import { type FormEvent, useCallback, useEffect, useId, useReducer, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/auth/AuthProvider";
import { StateMessage } from "@/components/common/StateMessage";
import { isStaff } from "@/lib/access";
import {
  type ChatMessage,
  ChatConnection,
  type ConnectionStatus,
  canWrite,
  chatReducer,
  clearStoredSessionId,
  closeChatSession,
  createChatSession,
  describeChatError,
  frameForInput,
  initialChatState,
  interruptFrame,
  isAnswering,
  readStoredSessionId,
  storeSessionId,
} from "@/lib/agent-chat";
import { EXAMPLE_QUESTIONS, MAX_QUESTION_LENGTH, normaliseQuestion } from "@/lib/knowledge";

const primaryButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[color:var(--brand-primary)] px-5 py-2.5 text-sm font-semibold text-[color:var(--on-brand)] transition hover:bg-[color:var(--brand-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60";

const secondaryButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-xl border border-[color:var(--border-soft)] bg-[color:var(--surface)] px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-[color:var(--brand-primary)] hover:text-[color:var(--brand-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60";

const chipClass =
  "rounded-full border border-[color:var(--border-soft)] bg-[color:var(--surface)] px-3 py-1.5 text-left text-xs font-semibold text-[color:var(--brand-primary)] transition hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

/**
 * The support assistant (Real-Time Systems Part 2): a live conversation with
 * TrackFlow's first-line CX agent over a WebSocket.
 *
 * The answer is drawn as it is generated. Sending a message while the agent
 * is still answering interrupts it - the partial answer stays, marked
 * interrupted - and the new message is answered as a new turn. The tab keeps
 * its session, so a reload or a dropped connection comes back to the same
 * thread instead of an empty chat.
 */
export function KnowledgeAssistantPage() {
  // The session this tab is attached to: the stored one, or a new one once created.
  const [sessionId, setSessionId] = useState<string | null>(() => readStoredSessionId());
  const [startError, setStartError] = useState<string | null>(null);
  const [startAttempt, setStartAttempt] = useState(0);

  useEffect(() => {
    if (sessionId !== null) return;
    let cancelled = false;
    createChatSession().then(
      (id) => {
        if (cancelled) return;
        storeSessionId(id);
        setSessionId(id);
      },
      (failure: unknown) => {
        if (!cancelled) setStartError(describeChatError(failure));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [sessionId, startAttempt]);

  // The server no longer knows this session for this user: start another.
  const forgetSession = useCallback(() => {
    clearStoredSessionId();
    setSessionId(null);
  }, []);

  function newConversation() {
    const previous = sessionId;
    forgetSession();
    if (previous) void closeChatSession(previous).catch(() => undefined);
  }

  function retryStart() {
    setStartError(null);
    setStartAttempt((attempt) => attempt + 1);
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col px-4 py-8 sm:px-6 md:px-10">
      <header className="mb-6 border-b border-[color:var(--border-soft)] pb-5">
        <p className="mb-2 text-sm font-medium text-slate-600">Customer Experience</p>
        <h1 className="text-2xl font-semibold leading-tight">Support assistant</h1>
        <p className="mt-2 text-sm text-slate-600">
          Ask about tracking, returns, tickets, stock or TrackFlow&apos;s policies. The answer appears as it is
          written; send a new message at any time to stop it and redirect it.
        </p>
      </header>

      {startError ? (
        <StateMessage tone="error">
          <p className="font-semibold">The conversation could not start.</p>
          <p className="mt-1">{startError}</p>
          <button
            type="button"
            onClick={retryStart}
            className="mt-3 inline-flex min-h-10 items-center rounded-xl border border-red-300 bg-[color:var(--surface)] px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-100"
          >
            Try again
          </button>
        </StateMessage>
      ) : sessionId ? (
        <SupportChat
          key={sessionId}
          sessionId={sessionId}
          onSessionLost={forgetSession}
          onNewConversation={newConversation}
        />
      ) : (
        <StateMessage tone="info">Starting a conversation…</StateMessage>
      )}
    </main>
  );
}

type Connection = { status: ConnectionStatus; retryInMs?: number };

type SupportChatProps = {
  sessionId: string;
  onSessionLost: () => void;
  onNewConversation: () => void;
};

function SupportChat({ sessionId, onSessionLost, onNewConversation }: SupportChatProps) {
  const { user } = useSession();
  const staff = isStaff(user?.role);
  const [state, dispatch] = useReducer(chatReducer, initialChatState);
  const [connection, setConnection] = useState<Connection>({ status: "connecting" });
  const [draft, setDraft] = useState("");
  const [validation, setValidation] = useState<string | null>(null);
  const socket = useRef<ChatConnection | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const followLatest = useRef(true);
  const draftId = useId();
  const hintId = useId();
  const errorId = useId();

  useEffect(() => {
    const chat = new ChatConnection({
      sessionId,
      onEvent: dispatch,
      onStatus: (status, detail) => setConnection({ status, retryInMs: detail.retryInMs }),
      onSessionLost,
    });
    socket.current = chat;
    chat.start();
    return () => {
      chat.stop();
      socket.current = null;
    };
  }, [sessionId, onSessionLost]);

  // Keep the newest text in view while it is written, unless the reader scrolled up.
  useEffect(() => {
    const element = list.current;
    if (element && followLatest.current) element.scrollTop = element.scrollHeight;
  }, [state.messages]);

  const answering = isAnswering(state);
  const writable = canWrite(state);
  const connected = connection.status === "open";
  const last = state.messages.at(-1);
  const awaitingFirstWord = answering && last?.role === "user";

  function send(frame: string): boolean {
    return socket.current?.send(frame) ?? false;
  }

  function submitText(text: string) {
    const message = normaliseQuestion(text);
    if (message === null) {
      setValidation(
        text.trim().length === 0 ? "Type a message first." : `Keep the message under ${MAX_QUESTION_LENGTH} characters.`,
      );
      return;
    }
    // While the agent answers, this interrupts it and becomes the next turn.
    if (!send(frameForInput(state, sessionId, message))) {
      setValidation("Not connected right now. Your message is kept; send it once the connection is back.");
      return;
    }
    setValidation(null);
    setDraft("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitText(draft);
  }

  function stop() {
    send(interruptFrame(sessionId));
  }

  return (
    <section aria-label="Conversation" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ConnectionPill connection={connection} />
        <button type="button" className={secondaryButtonClass} onClick={onNewConversation}>
          New conversation
        </button>
      </div>

      {state.hydrated && state.role === "observer" ? (
        <StateMessage tone="info">You are watching this conversation live. Only the person having it can write.</StateMessage>
      ) : null}
      {state.sessionStatus === "closed" ? (
        <StateMessage tone="info">This conversation is closed. Start a new one to keep asking.</StateMessage>
      ) : null}

      <ol
        ref={list}
        onScroll={(event) => {
          const element = event.currentTarget;
          followLatest.current = element.scrollHeight - element.scrollTop - element.clientHeight < 48;
        }}
        aria-busy={answering}
        aria-label="Messages"
        className="flex max-h-[60vh] min-h-48 flex-col gap-3 overflow-y-auto rounded-2xl border border-[color:var(--border-soft)] bg-slate-50/60 p-4"
      >
        {!state.hydrated ? (
          <li className="text-sm text-slate-500">Loading the conversation…</li>
        ) : state.messages.length === 0 ? (
          <li className="text-sm text-slate-500">No messages yet. Ask something below.</li>
        ) : (
          state.messages.map((message) => <MessageBubble key={message.message_id} message={message} showTrace={staff} />)
        )}
        {awaitingFirstWord ? (
          <li className="flex justify-start">
            <div className="rounded-2xl rounded-bl-md border border-[color:var(--border-soft)] bg-[color:var(--surface)] px-4 py-2.5 text-sm text-slate-500">
              Looking into it…
            </div>
          </li>
        ) : null}
      </ol>

      {/* Announced once an answer is finished, never token by token. */}
      <p className="sr-only" aria-live="polite">
        {announcement(state.messages)}
      </p>

      {state.notice ? <p className="text-sm text-slate-600">{state.notice}</p> : null}

      {writable ? (
        <form onSubmit={submit} noValidate className="flex flex-col gap-3">
          <label htmlFor={draftId} className="text-sm font-semibold">
            {answering ? "Redirect the answer" : "Your message"}
          </label>
          <textarea
            id={draftId}
            name="message"
            rows={3}
            maxLength={MAX_QUESTION_LENGTH}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              // Enter sends, Shift+Enter starts a new line.
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            aria-describedby={validation ? `${hintId} ${errorId}` : hintId}
            aria-invalid={validation ? true : undefined}
            placeholder={
              answering ? "e.g. wait, I want to make a return, not track my order" : "e.g. Where is ticket 482?"
            }
            className="w-full resize-y rounded-xl border border-[color:var(--border-soft)] bg-[color:var(--surface)] px-4 py-3 text-base text-[color:var(--foreground)] outline-none placeholder:text-slate-400 focus:border-[color:var(--brand-primary)] focus:ring-2 focus:ring-[color:var(--brand-primary)]/20"
          />
          <p id={hintId} className="text-xs text-slate-500">
            Enter to send, Shift+Enter for a new line. Sending while the assistant answers stops that answer and
            redirects it.
          </p>
          {validation ? (
            <p id={errorId} className="text-sm font-semibold text-red-700">
              {validation}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <button type="submit" className={primaryButtonClass} disabled={!connected}>
              {answering ? "Redirect" : "Send"}
            </button>
            {answering ? (
              <button type="button" className={secondaryButtonClass} onClick={stop} disabled={!connected}>
                Stop answering
              </button>
            ) : null}
          </div>
        </form>
      ) : null}

      {writable && state.messages.length === 0 ? (
        <section aria-labelledby="examples-heading">
          <h2 id="examples-heading" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Common questions
          </h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {EXAMPLE_QUESTIONS.map((example) => (
              <li key={example}>
                <button type="button" className={chipClass} disabled={!connected} onClick={() => submitText(example)}>
                  {example}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  );
}

function ConnectionPill({ connection }: { connection: Connection }) {
  const { label, dot } = describeConnection(connection);
  return (
    <p role="status" className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600">
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dot}`} />
      {label}
    </p>
  );
}

function describeConnection({ status, retryInMs }: Connection): { label: string; dot: string } {
  switch (status) {
    case "open":
      return { label: "Live", dot: "bg-emerald-500" };
    case "connecting":
      return { label: "Connecting…", dot: "bg-amber-400" };
    case "reconnecting":
      return {
        label: `Connection lost. Reconnecting in ${Math.max(1, Math.ceil((retryInMs ?? 0) / 1000))} s…`,
        dot: "bg-amber-400",
      };
    case "closed":
      return { label: "Offline", dot: "bg-slate-400" };
  }
}

/**
 * One message. For staff, a finished answer links to its run trace in Agent insights: which
 * sources the agent consulted, each routing decision and each guardrail (GET /agent/runs/{id}).
 * Customers never see the link; the API refuses them the trace anyway.
 */
function MessageBubble({ message, showTrace = false }: { message: ChatMessage; showTrace?: boolean }) {
  if (message.role === "user") {
    return (
      <li className="flex justify-end">
        <p className="max-w-[85%] whitespace-pre-line rounded-2xl rounded-br-md bg-[color:var(--brand-primary)] px-4 py-2.5 text-sm text-[color:var(--on-brand)]">
          {message.text}
        </p>
      </li>
    );
  }

  const streaming = message.status === "streaming";
  const interrupted = message.status === "interrupted";
  const failed = message.status === "failed";
  return (
    <li className="flex justify-start">
      <div
        className={`max-w-[85%] rounded-2xl rounded-bl-md border px-4 py-2.5 text-sm leading-relaxed ${
          interrupted
            ? "border-dashed border-amber-300 bg-[color:var(--surface)] text-slate-600"
            : "border-[color:var(--border-soft)] bg-[color:var(--surface)] text-[color:var(--foreground)]"
        }`}
      >
        {message.text ? (
          <p className="whitespace-pre-line">
            {message.text}
            {streaming ? (
              <span
                aria-hidden="true"
                className="ml-0.5 inline-block h-4 w-0.5 translate-y-0.5 animate-pulse bg-[color:var(--brand-primary)] motion-reduce:animate-none"
              />
            ) : null}
          </p>
        ) : streaming ? (
          <p className="text-slate-500">Looking into it…</p>
        ) : null}
        {interrupted ? (
          <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-amber-700">
            {message.text ? "Interrupted" : "Interrupted before answering"}
          </p>
        ) : null}
        {failed ? <p className="mt-2 font-semibold text-red-700">{message.failure ?? "No answer this time."}</p> : null}
        {showTrace && message.run_id && !streaming ? (
          <Link
            href={`/agent-insights/runs/${encodeURIComponent(message.run_id)}`}
            className="mt-2 inline-block text-xs font-semibold text-[color:var(--brand-primary)] hover:underline"
          >
            View trace
          </Link>
        ) : null}
      </div>
    </li>
  );
}

function announcement(messages: ChatMessage[]): string {
  const last = messages.at(-1);
  if (!last || last.role !== "assistant") return "";
  if (last.status === "completed") return `Answer: ${last.text}`;
  if (last.status === "interrupted") return "Answer interrupted.";
  if (last.status === "failed") return `No answer: ${last.failure ?? "the assistant could not answer."}`;
  return "";
}
