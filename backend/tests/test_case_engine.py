from fastapi.testclient import TestClient

from app.models.schemas import ActionRequest, ChatMessage
from app.providers.mock import MockLLMProvider
from app.services.case_engine import CaseEngine


def test_engine_start_and_message_flow() -> None:
    engine = CaseEngine()
    provider = MockLLMProvider()

    state = engine.start_session("nursing-chest-pain-01")
    assert state.status == "briefing"
    assert state.case_id == "nursing-chest-pain-01"
    assert len(state.messages) >= 2

    state = engine.post_message(
        state.session_id,
        ChatMessage(role="student", content="Здравствуйте, что вас беспокоит?"),
        provider,
    )
    assert state.status == "active"
    assert state.messages[-1].role == "patient"
    assert any(m.role == "student" for m in state.messages)


def test_engine_action_and_red_flag_detection() -> None:
    engine = CaseEngine()
    provider = MockLLMProvider()
    state = engine.start_session("nursing-chest-pain-01")

    state = engine.post_action(state.session_id, ActionRequest(action_id="measure_vitals"))
    assert any(a.action_id == "measure_vitals" for a in state.actions_taken)
    assert any(m.role == "system" for m in state.messages)

    # Сообщение с признаками боли в груди должно фиксировать red flag.
    state = engine.post_message(
        state.session_id,
        ChatMessage(role="student", content="Уточните, боль давящая за грудиной? Есть одышка?"),
        provider,
    )
    flag_ids = {f.flag_id for f in state.red_flags_triggered}
    assert "rf_chest_pressure" in flag_ids
    assert "rf_dyspnea" in flag_ids


def test_engine_debrief_transitions_state() -> None:
    engine = CaseEngine()
    provider = MockLLMProvider()
    state = engine.start_session("nursing-chest-pain-01")
    state = engine.post_message(
        state.session_id,
        ChatMessage(role="student", content="Что вас беспокоит?"),
        provider,
    )

    state = engine.debrief(state.session_id, provider)

    assert state.status == "debrief"
    assert state.messages[-1].role == "examiner"


def test_api_session_flow(client: TestClient) -> None:
    cases_resp = client.get("/api/cases")
    assert cases_resp.status_code == 200
    cases = cases_resp.json()
    assert len(cases) >= 1
    case_id = cases[0]["case_id"]

    start = client.post("/api/sessions/start", json={"case_id": case_id})
    assert start.status_code == 200
    session = start.json()
    session_id = session["session_id"]
    assert session["status"] == "briefing"

    msg = client.post(
        f"/api/sessions/{session_id}/message",
        json={"role": "student", "content": "Здравствуйте, опишите боль."},
    )
    assert msg.status_code == 200
    assert msg.json()["status"] == "active"

    action = client.post(
        f"/api/sessions/{session_id}/action",
        json={"action_id": "obtain_ecg", "note": "Срочно"},
    )
    assert action.status_code == 200
    assert any(a["action_id"] == "obtain_ecg" for a in action.json()["actions_taken"])

    debrief = client.post(f"/api/sessions/{session_id}/debrief")
    assert debrief.status_code == 200
    report = debrief.json()
    assert report["draft"] is True
    assert "преподавателем" in report["draft_notice"].lower()
    assert report["max_points"] > 0
