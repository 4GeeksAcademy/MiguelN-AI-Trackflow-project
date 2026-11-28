"""The chat's WebSocket event contract (Real-Time Systems Part 2).

Every frame is `{"event": ..., "data": {...}}` with the BRIEFING's names and
fields (`real-time-communication-context.md` section 4). These tests pin the
exact shape of each event the server sends - `token_chunk`,
`generation_interrupted`, `generation_completed` first among them - and what
the server accepts from a client.
"""

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from services.agent.chat import models
from services.agent.chat.models import (
    AGENT_ID,
    AuthenticateFrame,
    ChatMessageView,
    ErrorData,
    GenerationCompletedData,
    GenerationFailedData,
    GenerationInterruptedData,
    InterruptRequestedFrame,
    SessionSnapshotData,
    TokenChunkData,
    UserMessageEvent,
    UserMessageFrame,
    event,
    parse_inbound,
)
from services.knowledge.models import MAX_QUESTION_LENGTH

BRIEFING = Path(__file__).resolve().parents[1] / "real-time-communication-context.md"
SESSION = "6f1c2a9e-1d6b-4b4e-9a64-3f9e8c1b2d70"


def frame(name, data) -> dict:
    # Through JSON, as the socket sends it.
    return json.loads(json.dumps(event(name, data)))


def test_token_chunk_carries_the_session_the_message_the_token_and_its_sequence():
    assert frame(
        "token_chunk",
        TokenChunkData(session_id=SESSION, message_id="msg_1", token="Your", sequence=7),
    ) == {
        "event": "token_chunk",
        "data": {"session_id": SESSION, "message_id": "msg_1", "token": "Your", "sequence": 7},
    }


def test_generation_interrupted_marks_the_message_and_keeps_its_partial_text():
    assert frame(
        "generation_interrupted",
        GenerationInterruptedData(session_id=SESSION, message_id="msg_1", text="Your parcel"),
    ) == {
        "event": "generation_interrupted",
        "data": {
            "session_id": SESSION,
            "message_id": "msg_1",
            "status": "interrupted",
            "text": "Your parcel",
        },
    }


def test_generation_completed_carries_the_final_text_and_its_run():
    assert frame(
        "generation_completed",
        GenerationCompletedData(
            session_id=SESSION, message_id="msg_2", text="Returns: 30 days.", run_id="run-1"
        ),
    ) == {
        "event": "generation_completed",
        "data": {
            "session_id": SESSION,
            "message_id": "msg_2",
            "text": "Returns: 30 days.",
            "run_id": "run-1",
        },
    }


def test_the_other_server_events():
    assert frame(
        "user_message", UserMessageEvent(session_id=SESSION, message_id="msg_0", text="Hi")
    ) == {
        "event": "user_message",
        "data": {"session_id": SESSION, "message_id": "msg_0", "text": "Hi"},
    }
    assert frame(
        "generation_failed",
        GenerationFailedData(session_id=SESSION, message_id="msg_3", message="m", run_id=None),
    )["data"] == {
        "session_id": SESSION,
        "message_id": "msg_3",
        "status": "failed",
        "message": "m",
        "run_id": None,
    }
    assert frame("error", ErrorData(code="observer_read_only", message="m")) == {
        "event": "error",
        "data": {"code": "observer_read_only", "message": "m"},
    }


def test_session_snapshot_is_the_briefing_chat_session_plus_its_messages():
    message = ChatMessageView(
        message_id="msg_1",
        role="assistant",
        text="Your parcel",
        status="streaming",
        sequence=2,
        run_id=None,
        created_at="2026-11-28T10:00:00.000+00:00",
    )
    data = frame(
        "session_snapshot",
        SessionSnapshotData(
            session_id=SESSION,
            agent_id=AGENT_ID,
            user_id="u-1",
            client_id="stride-athletics",
            status="active",
            created_at="2026-11-28T09:59:00.000+00:00",
            role="participant",
            messages=[message],
        ),
    )["data"]

    # The BRIEFING's ChatSession fields, with the agent it names.
    assert {"session_id", "agent_id", "user_id", "client_id", "status", "created_at"} <= set(data)
    assert data["agent_id"] == "first_line_cx"
    assert data["messages"] == [
        {
            "message_id": "msg_1",
            "role": "assistant",
            "text": "Your parcel",
            "status": "streaming",
            "sequence": 2,
            "run_id": None,
            "created_at": "2026-11-28T10:00:00.000+00:00",
        }
    ]


def test_an_event_must_carry_its_own_data():
    with pytest.raises(TypeError):
        event("token_chunk", ErrorData(code="x", message="y"))


@pytest.mark.parametrize("status", ["active", "interrupted", "closed"])
def test_the_session_statuses_are_the_briefings(status):
    SessionSnapshotData(
        session_id=SESSION,
        agent_id=AGENT_ID,
        user_id="u",
        client_id=None,
        status=status,
        created_at="t",
        role="observer",
        messages=[],
    )


def test_a_session_status_outside_the_briefing_is_refused():
    with pytest.raises(ValidationError):
        SessionSnapshotData(
            session_id=SESSION,
            agent_id=AGENT_ID,
            user_id="u",
            client_id=None,
            status="paused",  # type: ignore[arg-type]
            created_at="t",
            role="observer",
            messages=[],
        )


def test_the_briefing_example_frames_satisfy_the_contract():
    # The client frames the BRIEFING shows are accepted as they are written...
    interrupt = parse_inbound(
        '{"event": "interrupt_requested", "data": {"session_id": "chat_0219", '
        '"new_input": "wait, I want to make a return, not track my order"}}'
    )
    assert isinstance(interrupt, InterruptRequestedFrame)
    assert interrupt.data.new_input == "wait, I want to make a return, not track my order"
    assert isinstance(
        parse_inbound(
            '{"event": "user_message", "data": {"session_id": "chat_0219", "text": "..."}}'
        ),
        UserMessageFrame,
    )
    # ...and every field the BRIEFING shows for a server event is in ours, by name.
    text = BRIEFING.read_text(encoding="utf-8")
    checked = []
    for line in text.splitlines():
        if not line.startswith('{"event"'):
            continue
        example = json.loads(line)
        if example["event"] == "interrupt_requested":  # client -> server, parsed above
            continue
        model = models.EVENT_DATA[example["event"]]
        assert set(example["data"]) <= set(model.model_fields), example["event"]
        checked.append(example["event"])
    assert sorted(checked) == [
        "generation_completed",
        "generation_interrupted",
        "session_snapshot",
        "token_chunk",
        "user_message",
    ]


# --- What a client may send -------------------------------------------------------------


def test_a_user_message_is_stripped():
    parsed = parse_inbound(
        json.dumps({"event": "user_message", "data": {"session_id": SESSION, "text": "  Hi  "}})
    )
    assert isinstance(parsed, UserMessageFrame)
    assert parsed.data.text == "Hi"


def test_an_interrupt_may_come_without_a_new_input():
    parsed = parse_inbound(
        json.dumps({"event": "interrupt_requested", "data": {"session_id": SESSION}})
    )
    assert isinstance(parsed, InterruptRequestedFrame)
    assert parsed.data.new_input == ""


def test_the_first_frame_may_authenticate():
    parsed = parse_inbound(json.dumps({"event": "authenticate", "data": {"token": "jwt"}}))
    assert isinstance(parsed, AuthenticateFrame)


@pytest.mark.parametrize(
    "raw",
    [
        {"event": "token_chunk", "data": {"session_id": SESSION, "token": "x", "sequence": 1}},
        {"event": "user_message", "data": {"session_id": SESSION, "text": "   "}},
        {
            "event": "user_message",
            "data": {"session_id": SESSION, "text": "x" * (MAX_QUESTION_LENGTH + 1)},
        },
        {"event": "user_message", "data": {"text": "no session"}},
        {"event": "user_message", "data": {"session_id": SESSION, "text": "Hi", "extra": 1}},
        {"event": "user_message", "text": "no data envelope"},
        {"event": "authenticate", "data": {"token": ""}},
        {"data": {"session_id": SESSION, "text": "no event"}},
    ],
)
def test_anything_else_is_refused(raw):
    with pytest.raises(ValidationError):
        parse_inbound(json.dumps(raw))


def test_malformed_json_is_refused():
    with pytest.raises(ValidationError):
        parse_inbound("{not json")
