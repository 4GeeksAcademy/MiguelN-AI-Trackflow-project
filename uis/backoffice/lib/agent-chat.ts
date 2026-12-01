/**
 * The streamed chat with TrackFlow's first-line CX agent (Real-Time Systems Part 2).
 *
 * One WebSocket per chat session (`/agent/chat/ws?session_id=...`), both ways:
 * the agent's answer arrives token by token (`token_chunk`), and the user can
 * interrupt it mid-response and redirect it (`interrupt_requested`). Every
 * frame is `{ event, data }` with the names of the BRIEFING
 * (`real-time-communication-context.md`).
 *
 * Everything here is plain TypeScript, so it runs in Jest's node environment:
 * - `parseServerEvent` refuses any frame that is not one of the server's events;
 * - `chatReducer` turns events into the conversation the page draws. A snapshot
 *   replaces everything (that is how a reconnect gets its thread back), a token
 *   is appended only once and in order, and a finished message takes the
 *   server's text;
 * - `ChatConnection` owns the socket. It authenticates with the session token
 *   in a first frame (never in the URL, which ends up in access logs), and
 *   accepts nothing before the snapshot. When the connection drops it
 *   reconnects with progressive backoff to the same `session_id`, except when
 *   the server said the token or the session is no good.
 */

import { buildApiUrl, parseResponseJson, requestAuthenticatedApi } from "@/lib/api-client";
import { handleUnauthorized, readToken } from "@/lib/auth-storage";
import { describeError, type ErrorCopy } from "@/lib/friendly-error";

export const CHAT_SESSIONS_API = "/agent/chat/sessions";
export const CHAT_SOCKET_PATH = "/agent/chat/ws";
/** Where the page keeps its session, so a reload reattaches to the same thread. */
export const SESSION_STORAGE_KEY = "trackflow.agent_chat.session_id";

// Close codes the server uses (see `services/agent/chat/router.py`).
export const CLOSE_NORMAL = 1000;
export const CLOSE_BAD_HANDSHAKE = 1008;
export const CLOSE_UNAUTHENTICATED = 4401;
export const CLOSE_FORBIDDEN = 4403;
export const CLOSE_NOT_FOUND = 4404;

// Reconnection: 0.5 s, 1, 2, 4, 8, then 15 s at most, each with jitter.
export const RECONNECT_BASE_MS = 500;
export const RECONNECT_MAX_MS = 15_000;

export type MessageRole = "user" | "assistant";
export type MessageStatus = "streaming" | "completed" | "interrupted" | "failed";
export type SessionStatus = "active" | "interrupted" | "closed";
export type SubscriberRole = "participant" | "observer";

export type ChatMessage = {
  message_id: string;
  role: MessageRole;
  text: string;
  status: MessageStatus;
  /** Tokens received so far; a token with a sequence at or below it is a repeat. */
  sequence: number;
  run_id: string | null;
  created_at: string;
  /** Why a failed answer failed, as the server phrased it. */
  failure?: string;
};

export type SessionSnapshot = {
  session_id: string;
  agent_id: string;
  user_id: string;
  client_id: string | null;
  status: SessionStatus;
  created_at: string;
  role: SubscriberRole;
  messages: ChatMessage[];
};

export type ServerEvent =
  | { event: "session_snapshot"; data: SessionSnapshot }
  | { event: "user_message"; data: { session_id: string; message_id: string; text: string } }
  | { event: "token_chunk"; data: { session_id: string; message_id: string; token: string; sequence: number } }
  | {
      event: "generation_interrupted";
      data: { session_id: string; message_id: string; status: "interrupted"; text: string };
    }
  | { event: "generation_completed"; data: { session_id: string; message_id: string; text: string; run_id: string } }
  | {
      event: "generation_failed";
      data: { session_id: string; message_id: string; status: "failed"; message: string; run_id: string | null };
    }
  | { event: "error"; data: { code: string; message: string } };

// --- Reading server frames ---------------------------------------------------------

type Shape = Record<string, "string" | "number" | "string?" | "array">;

const MESSAGE_SHAPE: Shape = {
  message_id: "string",
  role: "string",
  text: "string",
  status: "string",
  sequence: "number",
  run_id: "string?",
  created_at: "string",
};

const EVENT_SHAPES: Record<ServerEvent["event"], Shape> = {
  session_snapshot: {
    session_id: "string",
    agent_id: "string",
    user_id: "string",
    client_id: "string?",
    status: "string",
    created_at: "string",
    role: "string",
    messages: "array",
  },
  user_message: { session_id: "string", message_id: "string", text: "string" },
  token_chunk: { session_id: "string", message_id: "string", token: "string", sequence: "number" },
  generation_interrupted: { session_id: "string", message_id: "string", status: "string", text: "string" },
  generation_completed: { session_id: "string", message_id: "string", text: "string", run_id: "string" },
  generation_failed: { session_id: "string", message_id: "string", status: "string", message: "string", run_id: "string?" },
  error: { code: "string", message: "string" },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fits(value: unknown, shape: Shape): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  return Object.entries(shape).every(([key, kind]) => {
    const field = value[key];
    if (kind === "string?") return field === null || typeof field === "string";
    if (kind === "array") return Array.isArray(field);
    return typeof field === kind;
  });
}

/** One frame from the server, or null when it is not one of the chat's events. */
export function parseServerEvent(raw: unknown): ServerEvent | null {
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!isRecord(value) || typeof value.event !== "string" || !(value.event in EVENT_SHAPES)) return null;
  const name = value.event as ServerEvent["event"];
  if (!fits(value.data, EVENT_SHAPES[name])) return null;
  if (name === "session_snapshot") {
    const messages = (value.data as { messages: unknown[] }).messages;
    if (!messages.every((message) => fits(message, MESSAGE_SHAPE))) return null;
  }
  return { event: name, data: value.data } as ServerEvent;
}

// --- The conversation ------------------------------------------------------------------

export type ChatState = {
  sessionStatus: SessionStatus;
  role: SubscriberRole;
  messages: ChatMessage[];
  /** False until this connection's snapshot arrives: nothing is drawn from before it. */
  hydrated: boolean;
  /** The last protocol error the server sent this connection, if any. */
  notice: string | null;
};

export const initialChatState: ChatState = {
  sessionStatus: "active",
  role: "participant",
  messages: [],
  hydrated: false,
  notice: null,
};

function assistantPlaceholder(messageId: string): ChatMessage {
  return {
    message_id: messageId,
    role: "assistant",
    text: "",
    status: "streaming",
    sequence: 0,
    run_id: null,
    created_at: new Date().toISOString(),
  };
}

/** `messages` with the message `id` replaced by `update(it)`, appended if new. */
function upsert(messages: ChatMessage[], id: string, update: (message: ChatMessage) => ChatMessage): ChatMessage[] {
  const index = messages.findIndex((message) => message.message_id === id);
  if (index === -1) return [...messages, update(assistantPlaceholder(id))];
  const next = messages.slice();
  next[index] = update(messages[index]);
  return next;
}

export function chatReducer(state: ChatState, event: ServerEvent): ChatState {
  if (event.event === "session_snapshot") {
    return {
      sessionStatus: event.data.status,
      role: event.data.role,
      messages: event.data.messages.map((message) => ({ ...message })),
      hydrated: true,
      notice: null,
    };
  }
  if (!state.hydrated) return state;

  switch (event.event) {
    case "user_message": {
      if (state.messages.some((message) => message.message_id === event.data.message_id)) return state;
      const message: ChatMessage = {
        message_id: event.data.message_id,
        role: "user",
        text: event.data.text,
        status: "completed",
        sequence: 0,
        run_id: null,
        created_at: new Date().toISOString(),
      };
      return { ...state, sessionStatus: "active", notice: null, messages: [...state.messages, message] };
    }
    case "token_chunk": {
      const existing = state.messages.find((message) => message.message_id === event.data.message_id);
      // A finished message takes no more tokens, and a repeated token is not appended twice.
      if (existing && (existing.status !== "streaming" || event.data.sequence <= existing.sequence)) return state;
      return {
        ...state,
        messages: upsert(state.messages, event.data.message_id, (message) => ({
          ...message,
          text: message.text + event.data.token,
          sequence: event.data.sequence,
        })),
      };
    }
    case "generation_interrupted":
      return {
        ...state,
        sessionStatus: "interrupted",
        messages: upsert(state.messages, event.data.message_id, (message) => ({
          ...message,
          // The partial answer, kept exactly as it was streamed.
          text: event.data.text,
          status: "interrupted",
        })),
      };
    case "generation_completed":
      return {
        ...state,
        messages: upsert(state.messages, event.data.message_id, (message) => ({
          ...message,
          // The server's final text: the streamed answer plus any fixed notice around it.
          text: event.data.text,
          status: "completed",
          run_id: event.data.run_id,
        })),
      };
    case "generation_failed":
      return {
        ...state,
        messages: upsert(state.messages, event.data.message_id, (message) => ({
          ...message,
          status: "failed",
          run_id: event.data.run_id,
          failure: event.data.message,
        })),
      };
    case "error":
      return { ...state, notice: event.data.message };
  }
}

/** True while the agent is answering: a message is streaming, or the last turn awaits its reply. */
export function isAnswering(state: ChatState): boolean {
  const last = state.messages.at(-1);
  if (!last) return false;
  if (last.role === "user") return state.sessionStatus !== "closed";
  return last.status === "streaming";
}

export function canWrite(state: ChatState): boolean {
  return state.hydrated && state.role === "participant" && state.sessionStatus !== "closed";
}

// --- Client frames ---------------------------------------------------------------------

export function authenticateFrame(token: string): string {
  return JSON.stringify({ event: "authenticate", data: { token } });
}

export function userMessageFrame(sessionId: string, text: string): string {
  return JSON.stringify({ event: "user_message", data: { session_id: sessionId, text } });
}

export function interruptFrame(sessionId: string, newInput = ""): string {
  return JSON.stringify({ event: "interrupt_requested", data: { session_id: sessionId, new_input: newInput } });
}

/** What sending `text` means right now: a new turn, or redirecting the answer in progress. */
export function frameForInput(state: ChatState, sessionId: string, text: string): string {
  return isAnswering(state) ? interruptFrame(sessionId, text) : userMessageFrame(sessionId, text);
}

// --- Where to connect ------------------------------------------------------------------

/** The socket URL for a session: the API's origin with ws(s)://. The token never goes in it. */
export function buildChatSocketUrl(sessionId: string): string {
  const url = new URL(buildApiUrl(CHAT_SOCKET_PATH));
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.searchParams.set("session_id", sessionId);
  return url.toString();
}

/** Delay before reconnect attempt `attempt` (0-based): doubling, capped, with jitter. */
export function reconnectDelay(attempt: number, random: () => number = Math.random): number {
  const ceiling = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** Math.max(0, attempt));
  return Math.round(ceiling / 2 + random() * (ceiling / 2));
}

// --- The session -------------------------------------------------------------------------

export function readStoredSessionId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(SESSION_STORAGE_KEY);
    return value && value.trim() ? value : null;
  } catch {
    return null;
  }
}

export function storeSessionId(sessionId: string): void {
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, sessionId);
  } catch {
    // Storage is blocked: the conversation still works, it just won't survive a reload.
  }
}

export function clearStoredSessionId(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Nothing stored, nothing to clear.
  }
}

class ChatSessionResponseError extends Error {}

/** Opens a new conversation with the agent and returns its `session_id`. */
export async function createChatSession(): Promise<string> {
  const response = await requestAuthenticatedApi(CHAT_SESSIONS_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
    cache: "no-store",
  });
  const value = await parseResponseJson(response);
  if (!isRecord(value) || typeof value.session_id !== "string" || !value.session_id) {
    throw new ChatSessionResponseError("The chat service returned a session this page cannot read.");
  }
  return value.session_id;
}

/** Closes a conversation: the answer being generated stops and no new turn is accepted. */
export async function closeChatSession(sessionId: string): Promise<void> {
  await requestAuthenticatedApi(`${CHAT_SESSIONS_API}/${encodeURIComponent(sessionId)}/close`, {
    method: "POST",
    cache: "no-store",
  });
}

// --- The connection ----------------------------------------------------------------------

/** The part of the browser's WebSocket the connection uses, so tests can provide their own. */
export interface WebSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number; reason: string }) => void) | null;
  onerror: ((event: unknown) => void) | null;
}

const SOCKET_OPEN = 1;

export type ConnectionStatus = "connecting" | "open" | "reconnecting" | "closed";

export type ConnectionDetail = { retryInMs?: number; attempt?: number };

export type ChatConnectionOptions = {
  sessionId: string;
  onEvent: (event: ServerEvent) => void;
  onStatus?: (status: ConnectionStatus, detail: ConnectionDetail) => void;
  /** The server does not know this session for this user (4404, 1008): start another. */
  onSessionLost?: () => void;
  /** The token is missing, expired or refused (4401, 4403). Default: back to sign-in. */
  onUnauthorized?: () => void;
  createSocket?: (url: string) => WebSocketLike;
  readToken?: () => string | null;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  random?: () => number;
};

/**
 * One chat session's socket, kept open: authenticate, read the snapshot, stream
 * events, and on a drop reconnect to the same session with progressive backoff.
 */
export class ChatConnection {
  private readonly options: Required<Omit<ChatConnectionOptions, "onStatus" | "onSessionLost">> &
    Pick<ChatConnectionOptions, "onStatus" | "onSessionLost">;
  private socket: WebSocketLike | null = null;
  private timer: unknown = null;
  private attempt = 0;
  private hydrated = false;
  private stopped = true;

  constructor(options: ChatConnectionOptions) {
    this.options = {
      onUnauthorized: handleUnauthorized,
      createSocket: (url) => new WebSocket(url) as unknown as WebSocketLike,
      readToken,
      setTimer: (callback, ms) => setTimeout(callback, ms),
      clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
      random: Math.random,
      ...options,
    };
  }

  get sessionId(): string {
    return this.options.sessionId;
  }

  /** Whether a frame sent now reaches the server: open, and rehydrated. */
  get ready(): boolean {
    return this.hydrated && this.socket?.readyState === SOCKET_OPEN;
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.attempt = 0;
    this.open();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer !== null) {
      this.options.clearTimer(this.timer);
      this.timer = null;
    }
    const socket = this.socket;
    this.socket = null;
    this.hydrated = false;
    socket?.close(CLOSE_NORMAL, "page closed");
    this.status("closed");
  }

  /** Sends a frame; false when the connection is not ready (it is never queued). */
  send(frame: string): boolean {
    if (!this.ready || !this.socket) return false;
    this.socket.send(frame);
    return true;
  }

  private status(status: ConnectionStatus, detail: ConnectionDetail = {}): void {
    this.options.onStatus?.(status, detail);
  }

  private open(): void {
    const token = this.options.readToken();
    if (!token) {
      this.stopped = true;
      this.status("closed");
      this.options.onUnauthorized();
      return;
    }
    this.status("connecting", { attempt: this.attempt });
    const socket = this.options.createSocket(buildChatSocketUrl(this.options.sessionId));
    this.socket = socket;
    this.hydrated = false;

    socket.onopen = () => {
      if (this.socket === socket) socket.send(authenticateFrame(token));
    };
    socket.onmessage = (message) => {
      if (this.socket !== socket) return;
      const event = parseServerEvent(message.data);
      if (!event) return;
      if (event.event === "session_snapshot") {
        // Rehydrated: the thread is back, so new tokens can be drawn on it.
        this.hydrated = true;
        this.attempt = 0;
        this.status("open");
      } else if (!this.hydrated) {
        return;
      }
      this.options.onEvent(event);
    };
    socket.onerror = () => {
      // A close event always follows; the decision is made there.
    };
    socket.onclose = (close) => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.hydrated = false;
      if (this.stopped) return;
      if (close.code === CLOSE_UNAUTHENTICATED || close.code === CLOSE_FORBIDDEN) {
        this.stopped = true;
        this.status("closed");
        this.options.onUnauthorized();
        return;
      }
      if (close.code === CLOSE_NOT_FOUND || close.code === CLOSE_BAD_HANDSHAKE) {
        this.stopped = true;
        this.status("closed");
        this.options.onSessionLost?.();
        return;
      }
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    const delay = reconnectDelay(this.attempt, this.options.random);
    this.attempt += 1;
    this.status("reconnecting", { retryInMs: delay, attempt: this.attempt });
    this.timer = this.options.setTimer(() => {
      this.timer = null;
      if (!this.stopped) this.open();
    }, delay);
  }
}

export const CHAT_ERROR_COPY: ErrorCopy = {
  offline: "Could not reach the support assistant. Check your connection and try again.",
  server:
    "The support assistant is unavailable right now. Please try again in a moment, and contact TrackFlow Tech if it keeps happening.",
};

export function describeChatError(error: unknown): string {
  if (error instanceof ChatSessionResponseError) return error.message;
  return describeError(error, "Could not start a conversation. Please try again.", CHAT_ERROR_COPY).message;
}
