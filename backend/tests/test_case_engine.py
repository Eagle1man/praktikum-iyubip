from __future__ import annotations

from collections.abc import Awaitable, Callable

import pytest
from fastapi.testclient import TestClient

from app.db.models import UserRow
from app.db.session import get_session_factory
from app.models.schemas import ActionRequest, ChatMessage
from app.providers.mock import MockLLMProvider
from app.services.case_engine import CaseEngine
from app.services.case_store import get_case

CASE_ID = "nursing-chest-pain-01"


async def test_engine_start_and_message_flow(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    user = await seed_user("engine-flow@example.org")
    async with get_session_factory()() as db:
        engine = CaseEngine(db)
        state = await engine.start_session(CASE_ID, user.id)
        assert state.status == "briefing"
        assert state.case_id == CASE_ID
        assert len(state.messages) >= 2

        state = await engine.post_message(
            state.session_id,
            ChatMessage(role="student", content="Здравствуйте, что вас беспокоит?"),
            MockLLMProvider(),
        )
        assert state.status == "active"
        assert state.messages[-1].role == "patient"
        assert any(m.role == "student" for m in state.messages)
        await db.commit()


async def test_engine_action_and_red_flag_detection(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    user = await seed_user("engine-flags@example.org")
    case = get_case(CASE_ID)
    assert case is not None, "кейс должен быть в content/cases"
    # Идентификатор действия берём из контента, а не из литерала:
    # так тест не сломается при переименовании действия методистом.
    action_id = case.actions[0].action_id

    async with get_session_factory()() as db:
        engine = CaseEngine(db)
        state = await engine.start_session(CASE_ID, user.id)

        state = await engine.post_action(
            state.session_id, ActionRequest(action_id=action_id)
        )
        assert any(a.action_id == action_id for a in state.actions_taken)
        assert any(m.role == "system" for m in state.messages)

        # Признаки боли в груди должны фиксировать red flag.
        state = await engine.post_message(
            state.session_id,
            ChatMessage(
                role="student",
                content="Уточните, боль давящая за грудиной? Есть одышка?",
            ),
            MockLLMProvider(),
        )
        flag_ids = {f.flag_id for f in state.red_flags_triggered}
        assert "rf_chest_pressure" in flag_ids
        assert "rf_dyspnea" in flag_ids
        await db.commit()


async def test_engine_debrief_transitions_state(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    user = await seed_user("engine-debrief@example.org")
    async with get_session_factory()() as db:
        engine = CaseEngine(db)
        state = await engine.start_session(CASE_ID, user.id)
        state = await engine.post_message(
            state.session_id,
            ChatMessage(role="student", content="Что вас беспокоит?"),
            MockLLMProvider(),
        )

        state = await engine.debrief(state.session_id, MockLLMProvider())

        assert state.status == "debrief"
        assert state.messages[-1].role == "examiner"
        await db.commit()


def test_api_session_flow(student_client: TestClient) -> None:
    cases_resp = student_client.get("/api/cases")
    assert cases_resp.status_code == 200
    cases = cases_resp.json()
    assert len(cases) >= 1
    case_id = cases[0]["case_id"]

    start = student_client.post("/api/sessions/start", json={"case_id": case_id})
    assert start.status_code == 200
    session = start.json()
    session_id = session["session_id"]
    assert session["status"] == "briefing"

    msg = student_client.post(
        f"/api/sessions/{session_id}/message",
        json={"role": "student", "content": "Здравствуйте, опишите боль."},
    )
    assert msg.status_code == 200
    assert msg.json()["status"] == "active"

    case = get_case(case_id)
    assert case is not None
    action_id = case.actions[0].action_id
    action = student_client.post(
        f"/api/sessions/{session_id}/action",
        json={"action_id": action_id, "note": "Срочно"},
    )
    assert action.status_code == 200
    assert any(a["action_id"] == action_id for a in action.json()["actions_taken"])

    debrief = student_client.post(f"/api/sessions/{session_id}/debrief")
    assert debrief.status_code == 200
    report = debrief.json()
    assert report["draft"] is True
    assert "преподавателем" in report["draft_notice"].lower()
    assert report["max_points"] > 0


@pytest.mark.parametrize("method", ["get", "post"])
def test_sessions_require_auth(client: TestClient, method: str) -> None:
    """Без входа сессии недоступны: это и есть смысл аутентификации."""
    if method == "get":
        response = client.get("/api/sessions/whatever")
    else:
        response = client.post("/api/sessions/start", json={"case_id": CASE_ID})
    assert response.status_code == 401
