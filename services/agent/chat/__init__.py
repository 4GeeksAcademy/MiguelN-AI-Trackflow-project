"""The streamed chat with the first-line CX agent (Real-Time Systems Part 2).

The same agent as `POST /agent/query` - `runner.run_agent()` - reached over a
WebSocket instead of one request and one response: the answer arrives token by
token, and the user can interrupt it mid-response and redirect it. Names and
entities follow `real-time-communication-context.md` (the BRIEFING); the design
is in `docs/agent/agent-chat.md`.

- `models.py`  the event contract: `{"event": ..., "data": {...}}`, both ways;
- `store.py`   ChatSession and its messages (SQLite), what a reconnect rehydrates;
- `broker.py`  in-memory pub/sub, one channel per session (`chat.<session_id>`);
- `hub.py`     the producer: one hub per session runs its single generation and
               publishes its events, whoever is subscribed;
- `router.py`  `POST /agent/chat/sessions`, `.../close`, and `WS /agent/chat/ws`.
"""
