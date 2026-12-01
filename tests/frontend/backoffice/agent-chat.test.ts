import {
  CHAT_SESSIONS_API,
  ChatConnection,
  type ChatState,
  type ConnectionStatus,
  RECONNECT_MAX_MS,
  type ServerEvent,
  type WebSocketLike,
  buildChatSocketUrl,
  canWrite,
  chatReducer,
  createChatSession,
  describeChatError,
  frameForInput,
  initialChatState,
  isAnswering,
  parseServerEvent,
  reconnectDelay,
} from "@/lib/agent-chat";
import { NetworkError } from "@/lib/api-client";
import { clearToken, storeToken } from "@/lib/auth-storage";
import { installBrowser, removeBrowser } from "../shared/support/browser";
import { API, jsonResponse, scriptFetch } from "../shared/support/http";

const SESSION = "6f1c2a9e-1d6b-4b4e-9a64-3f9e8c1b2d70";

function snapshot(overrides: Partial<Extract<ServerEvent, { event: "session_snapshot" }>["data"]> = {}): ServerEvent {
  return {
    event: "session_snapshot",
    data: {
      session_id: SESSION,
      agent_id: "first_line_cx",
      user_id: "u-1",
      client_id: null,
      status: "active",
      created_at: "2026-11-28T10:00:00.000+00:00",
      role: "participant",
      messages: [],
      ...overrides,
    },
  };
}

const userMessage = (id: string, text: string): ServerEvent => ({
  event: "user_message",
  data: { session_id: SESSION, message_id: id, text },
});
const token = (id: string, text: string, sequence: number): ServerEvent => ({
  event: "token_chunk",
  data: { session_id: SESSION, message_id: id, token: text, sequence },
});
const interrupted = (id: string, text: string): ServerEvent => ({
  event: "generation_interrupted",
  data: { session_id: SESSION, message_id: id, status: "interrupted", text },
});
const completed = (id: string, text: string): ServerEvent => ({
  event: "generation_completed",
  data: { session_id: SESSION, message_id: id, text, run_id: "run-1" },
});

function play(...events: ServerEvent[]): ChatState {
  return events.reduce(chatReducer, initialChatState);
}

// --- Reading server frames ------------------------------------------------------------

describe("parseServerEvent", () => {
  it("reads each of the server's events from the wire", () => {
    for (const event of [
      snapshot(),
      userMessage("msg_1", "Hi"),
      token("msg_2", "Your", 1),
      interrupted("msg_2", "Your"),
      completed("msg_3", "Done."),
      { event: "generation_failed", data: { session_id: SESSION, message_id: "m", status: "failed", message: "x", run_id: null } },
      { event: "error", data: { code: "observer_read_only", message: "x" } },
    ] as ServerEvent[]) {
      expect(parseServerEvent(JSON.stringify(event))).toEqual(event);
    }
  });

  it.each([
    "not json",
    JSON.stringify({ event: "rfp_published", data: {} }),
    JSON.stringify({ event: "token_chunk", data: { session_id: SESSION, message_id: "m", token: "x" } }),
    JSON.stringify({ event: "token_chunk", data: { session_id: SESSION, message_id: "m", token: 1, sequence: 1 } }),
    JSON.stringify({ event: "session_snapshot", data: { ...snapshot().data, messages: [{ message_id: "m" }] } }),
    JSON.stringify([snapshot()]),
  ])("refuses anything else: %s", (raw) => {
    expect(parseServerEvent(raw)).toBeNull();
  });
});

// --- The conversation -------------------------------------------------------------------

describe("chatReducer", () => {
  it("draws nothing before the snapshot", () => {
    expect(play(userMessage("msg_1", "Hi"), token("msg_2", "Your", 1))).toEqual(initialChatState);
  });

  it("grows the answer token by token, then takes the server's final text", () => {
    const state = play(
      snapshot(),
      userMessage("msg_1", "Where is my order?"),
      token("msg_2", "Your ", 1),
      token("msg_2", "order", 2),
    );
    expect(state.messages.map((m) => [m.role, m.status, m.text])).toEqual([
      ["user", "completed", "Where is my order?"],
      ["assistant", "streaming", "Your order"],
    ]);
    expect(isAnswering(state)).toBe(true);

    const done = chatReducer(state, completed("msg_2", "Your order is in transit."));
    expect(done.messages[1]).toMatchObject({ status: "completed", text: "Your order is in transit.", run_id: "run-1" });
    expect(isAnswering(done)).toBe(false);
  });

  it("appends a repeated or late token only once", () => {
    const state = play(snapshot(), token("msg_2", "Your ", 1), token("msg_2", "Your ", 1), token("msg_2", "order", 2));
    expect(state.messages[0].text).toBe("Your order");
  });

  it("keeps an interrupted answer as it was shown and takes no token after it", () => {
    const state = play(
      snapshot(),
      userMessage("msg_1", "Where is my order?"),
      token("msg_2", "Your order", 1),
      interrupted("msg_2", "Your order"),
      token("msg_2", " is late", 2),
      userMessage("msg_3", "wait, I want to make a return"),
      token("msg_4", "Returns", 1),
    );
    expect(state.messages.map((m) => [m.message_id, m.status, m.text])).toEqual([
      ["msg_1", "completed", "Where is my order?"],
      ["msg_2", "interrupted", "Your order"],
      ["msg_3", "completed", "wait, I want to make a return"],
      ["msg_4", "streaming", "Returns"],
    ]);
    expect(state.sessionStatus).toBe("active");
  });

  it("rehydrates from a snapshot and continues the answer where it left off", () => {
    const before = play(snapshot(), userMessage("msg_1", "Hi"), token("msg_2", "Hel", 1));
    const after = [
      snapshot({
        messages: [
          { message_id: "msg_1", role: "user", text: "Hi", status: "completed", sequence: 0, run_id: null, created_at: "t" },
          { message_id: "msg_2", role: "assistant", text: "Hello th", status: "streaming", sequence: 3, run_id: null, created_at: "t" },
        ],
      }),
      token("msg_2", "e", 3), // already in the snapshot
      token("msg_2", "ere", 4),
    ].reduce(chatReducer, before);

    expect(after.messages[1]).toMatchObject({ text: "Hello there", sequence: 4, status: "streaming" });
  });

  it("keeps the partial text of a failed answer and says why it failed", () => {
    const state = play(snapshot(), token("msg_2", "Your", 1), {
      event: "generation_failed",
      data: { session_id: SESSION, message_id: "msg_2", status: "failed", message: "The step failed.", run_id: "r" },
    });
    expect(state.messages[0]).toMatchObject({ status: "failed", text: "Your", failure: "The step failed." });
  });

  it("decides what sending means: a new turn, or redirecting the answer in progress", () => {
    const idle = play(snapshot());
    expect(JSON.parse(frameForInput(idle, SESSION, "Hi"))).toEqual({
      event: "user_message",
      data: { session_id: SESSION, text: "Hi" },
    });
    const answering = chatReducer(idle, userMessage("msg_1", "Where is my order?"));
    expect(JSON.parse(frameForInput(answering, SESSION, "wait, a return"))).toEqual({
      event: "interrupt_requested",
      data: { session_id: SESSION, new_input: "wait, a return" },
    });
  });

  it("lets only the participant of an open session write", () => {
    expect(canWrite(play(snapshot()))).toBe(true);
    expect(canWrite(play(snapshot({ role: "observer" })))).toBe(false);
    expect(canWrite(play(snapshot({ status: "closed" })))).toBe(false);
    expect(canWrite(initialChatState)).toBe(false);
  });
});

// --- Where to connect ----------------------------------------------------------------

describe("buildChatSocketUrl", () => {
  it("uses the API's origin over ws:// and never carries the token", () => {
    storeToken("secret-session-token");
    expect(buildChatSocketUrl(SESSION)).toBe(`ws://api.test/agent/chat/ws?session_id=${SESSION}`);
    expect(buildChatSocketUrl(SESSION)).not.toContain("secret");
  });

  it("uses wss:// for an https API", () => {
    jest.isolateModules(() => {
      const previous = process.env.NEXT_PUBLIC_API_URL;
      process.env.NEXT_PUBLIC_API_URL = "https://api.trackflow.example";
      try {
        const { buildChatSocketUrl: build } = jest.requireActual("@/lib/agent-chat");
        expect(build(SESSION)).toBe(`wss://api.trackflow.example/agent/chat/ws?session_id=${SESSION}`);
      } finally {
        process.env.NEXT_PUBLIC_API_URL = previous;
      }
    });
  });
});

describe("reconnectDelay", () => {
  it("doubles from half a second up to fifteen seconds", () => {
    const ceilings = [0, 1, 2, 3, 4, 5, 6].map((attempt) => reconnectDelay(attempt, () => 1));
    expect(ceilings).toEqual([500, 1000, 2000, 4000, 8000, RECONNECT_MAX_MS, RECONNECT_MAX_MS]);
  });

  it("spreads clients out with jitter, never below half the step", () => {
    expect(reconnectDelay(3, () => 0)).toBe(2000);
    expect(reconnectDelay(3, () => 0.5)).toBe(3000);
  });
});

// --- Starting a conversation -----------------------------------------------------------

describe("createChatSession", () => {
  beforeEach(() => {
    installBrowser();
    storeToken("test-session");
  });
  afterEach(() => {
    clearToken();
    removeBrowser();
  });

  it("opens a session with the API's token and returns its id", async () => {
    const requests = scriptFetch(jsonResponse(201, { session_id: SESSION, status: "active" }));
    expect(await createChatSession()).toBe(SESSION);
    expect(requests[0]).toMatchObject({ url: `${API}${CHAT_SESSIONS_API}`, method: "POST" });
    expect(requests[0].headers.Authorization).toBe("Bearer test-session");
  });

  it("treats a reply without a session as a failure", async () => {
    scriptFetch(jsonResponse(201, { status: "active" }));
    await expect(createChatSession()).rejects.toThrow("cannot read");
  });

  it("explains a network failure in plain words", () => {
    expect(describeChatError(new NetworkError(new TypeError("Failed to fetch")))).toMatch(/Could not reach/);
  });
});

// --- The connection ---------------------------------------------------------------------

class FakeSocket implements WebSocketLike {
  readyState = 0;
  sent: string[] = [];
  closedWith: [number?, string?] | null = null;
  onopen: WebSocketLike["onopen"] = null;
  onmessage: WebSocketLike["onmessage"] = null;
  onclose: WebSocketLike["onclose"] = null;
  onerror: WebSocketLike["onerror"] = null;

  constructor(readonly url: string) {}

  send(data: string): void {
    this.sent.push(data);
  }

  close(code?: number, reason?: string): void {
    this.closedWith = [code, reason];
    this.readyState = 3;
  }

  // What the server does:
  open(): void {
    this.readyState = 1;
    this.onopen?.({});
  }

  deliver(event: ServerEvent): void {
    this.onmessage?.({ data: JSON.stringify(event) });
  }

  drop(code: number, reason = ""): void {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
}

function harness(overrides: { token?: string | null } = {}) {
  const sockets: FakeSocket[] = [];
  const events: ServerEvent[] = [];
  const statuses: Array<[ConnectionStatus, number | undefined]> = [];
  const timers: Array<{ callback: () => void; ms: number }> = [];
  const onUnauthorized = jest.fn();
  const onSessionLost = jest.fn();
  const connection = new ChatConnection({
    sessionId: SESSION,
    onEvent: (event) => events.push(event),
    onStatus: (status, detail) => statuses.push([status, detail.retryInMs]),
    onSessionLost,
    onUnauthorized,
    createSocket: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
    readToken: () => (overrides.token === undefined ? "jwt-1" : overrides.token),
    setTimer: (callback, ms) => timers.push({ callback, ms }),
    clearTimer: () => undefined,
    random: () => 1,
  });
  const fireTimer = () => timers.shift()?.callback();
  return { connection, sockets, events, statuses, timers, fireTimer, onUnauthorized, onSessionLost };
}

describe("ChatConnection", () => {
  it("authenticates in a first frame, then accepts events once the snapshot is in", () => {
    const { connection, sockets, events, statuses } = harness();
    connection.start();
    const [socket] = sockets;

    expect(socket.url).toBe(`ws://api.test/agent/chat/ws?session_id=${SESSION}`);
    socket.open();
    expect(socket.sent.map((frame) => JSON.parse(frame))).toEqual([{ event: "authenticate", data: { token: "jwt-1" } }]);
    expect(connection.send("{}")).toBe(false);

    socket.deliver(token("msg_0", "stale", 1)); // nothing before the snapshot
    socket.deliver(snapshot());
    socket.deliver(token("msg_2", "Your", 1));

    expect(events.map((event) => event.event)).toEqual(["session_snapshot", "token_chunk"]);
    expect(statuses.at(-1)).toEqual(["open", undefined]);
    expect(connection.send("frame")).toBe(true);
    expect(socket.sent.at(-1)).toBe("frame");
  });

  it("reconnects to the same session with progressive backoff, and rehydrates first", () => {
    const { connection, sockets, statuses, timers, fireTimer } = harness();
    connection.start();
    sockets[0].open();
    sockets[0].deliver(snapshot());

    sockets[0].drop(1006);
    expect(statuses.at(-1)).toEqual(["reconnecting", 500]);
    fireTimer();
    sockets[1].drop(1006); // the server is still down
    expect(statuses.at(-1)).toEqual(["reconnecting", 1000]);
    fireTimer();
    sockets[2].drop(1012);
    expect(statuses.at(-1)).toEqual(["reconnecting", 2000]);
    fireTimer();

    const socket = sockets[3];
    expect(socket.url).toBe(sockets[0].url);
    socket.open();
    expect(JSON.parse(socket.sent[0])).toEqual({ event: "authenticate", data: { token: "jwt-1" } });
    expect(connection.ready).toBe(false); // not before the thread is back
    socket.deliver(snapshot());
    expect(connection.ready).toBe(true);

    // A later drop starts from the first step again.
    socket.drop(1006);
    expect(statuses.at(-1)).toEqual(["reconnecting", 500]);
    expect(timers).toHaveLength(1);
  });

  it("does not retry a refused token: back to sign-in", () => {
    const { connection, sockets, timers, onUnauthorized } = harness();
    connection.start();
    sockets[0].open();
    sockets[0].drop(4401, "invalid or expired token");

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(timers).toHaveLength(0);
    expect(sockets).toHaveLength(1);
  });

  it("does not retry a session the server does not know: a new one is needed", () => {
    const { connection, sockets, timers, onSessionLost } = harness();
    connection.start();
    sockets[0].open();
    sockets[0].drop(4404, "Chat session not found");

    expect(onSessionLost).toHaveBeenCalledTimes(1);
    expect(timers).toHaveLength(0);
  });

  it("does not connect without a token", () => {
    const { connection, sockets, onUnauthorized } = harness({ token: null });
    connection.start();
    expect(sockets).toHaveLength(0);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("closes for good when the page stops it", () => {
    const { connection, sockets, timers, events } = harness();
    connection.start();
    sockets[0].open();
    sockets[0].deliver(snapshot());
    connection.stop();

    expect(sockets[0].closedWith).toEqual([1000, "page closed"]);
    sockets[0].drop(1000);
    sockets[0].deliver(token("msg_2", "late", 1));
    expect(timers).toHaveLength(0);
    expect(events.map((event) => event.event)).toEqual(["session_snapshot"]);
  });
});
