from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.db.session import dispose_engine
from app.main import create_app

CASE_ID = "nursing-chest-pain-01"


def _start_session(student_client: TestClient) -> str:
    response = student_client.post("/api/sessions/start", json={"case_id": CASE_ID})
    assert response.status_code == 200, response.text
    return response.json()["session_id"]


def test_message_rejects_blank_content(student_client: TestClient) -> None:
    session_id = _start_session(student_client)

    response = student_client.post(
        f"/api/sessions/{session_id}/message",
        json={"role": "student", "content": "   "},
    )

    assert response.status_code == 422
    assert "пуст" in str(response.json().get("detail")).lower()


def test_message_rejects_too_long_content(student_client: TestClient) -> None:
    session_id = _start_session(student_client)

    response = student_client.post(
        f"/api/sessions/{session_id}/message",
        json={"role": "student", "content": "a" * 4001},
    )

    assert response.status_code == 422


def test_message_rejects_unknown_fields(student_client: TestClient) -> None:
    session_id = _start_session(student_client)

    response = student_client.post(
        f"/api/sessions/{session_id}/message",
        json={"role": "student", "content": "Здравствуйте", "extra": "x"},
    )

    assert response.status_code == 422


def test_start_session_rejects_blank_case_id(student_client: TestClient) -> None:
    response = student_client.post("/api/sessions/start", json={"case_id": "   "})

    assert response.status_code == 422


def test_start_session_rejects_unknown_fields(student_client: TestClient) -> None:
    response = student_client.post(
        "/api/sessions/start",
        json={"case_id": CASE_ID, "unexpected": "x"},
    )

    assert response.status_code == 422


def test_action_rejects_blank_action_id(student_client: TestClient) -> None:
    session_id = _start_session(student_client)

    response = student_client.post(
        f"/api/sessions/{session_id}/action",
        json={"action_id": "   "},
    )

    assert response.status_code == 422


def test_action_rejects_too_long_note(student_client: TestClient) -> None:
    session_id = _start_session(student_client)

    response = student_client.post(
        f"/api/sessions/{session_id}/action",
        json={"action_id": "measure_vitals", "note": "n" * 501},
    )

    assert response.status_code == 422


def test_action_rejects_unknown_fields(student_client: TestClient) -> None:
    session_id = _start_session(student_client)

    response = student_client.post(
        f"/api/sessions/{session_id}/action",
        json={"action_id": "measure_vitals", "extra": "x"},
    )

    assert response.status_code == 422


def test_session_id_too_long_returns_422(student_client: TestClient) -> None:
    response = student_client.get(f"/api/sessions/{'s' * 101}")

    assert response.status_code == 422


def test_case_not_found_has_neutral_message(student_client: TestClient) -> None:
    response = student_client.get("/api/cases/does-not-exist")

    assert response.status_code == 404
    assert response.json() == {"detail": "Кейс не найден"}


def test_case_id_too_long_returns_422(student_client: TestClient) -> None:
    response = student_client.get(f"/api/cases/{'x' * 101}")

    assert response.status_code == 422


def test_missing_linked_case_returns_controlled_404(
    student_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    session_id = _start_session(student_client)

    # Имитируем удалённый/переименованный кейс в контенте после создания сессии.
    monkeypatch.setattr("app.services.case_engine.get_case", lambda _case_id: None)

    response = student_client.get(f"/api/sessions/{session_id}")

    assert response.status_code == 404
    assert response.json() == {"detail": "Связанный кейс для сессии не найден"}


def test_missing_linked_case_on_message_returns_controlled_404(
    student_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    session_id = _start_session(student_client)
    monkeypatch.setattr("app.services.case_engine.get_case", lambda _case_id: None)

    response = student_client.post(
        f"/api/sessions/{session_id}/message",
        json={"role": "student", "content": "Здравствуйте"},
    )

    assert response.status_code == 404
    assert response.json() == {"detail": "Связанный кейс для сессии не найден"}


@pytest.mark.asyncio
async def test_health_degraded_when_llm_provider_misconfigured(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("LLM_PROVIDER", "broken-provider")
    get_settings.cache_clear()
    await dispose_engine()

    local_client = TestClient(create_app())
    try:
        response = local_client.get("/api/health")
    finally:
        await dispose_engine()
        get_settings.cache_clear()

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "degraded"
    assert data["llm_status"] == "unavailable"
    assert data["llm_provider"] == "broken-provider"
    assert data["database"] == "ok"
    assert data["vision_status"] == "ok"


def test_health_reports_provider_status_fields(client: TestClient) -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    data = response.json()
    assert data["llm_status"] == "ok"
    assert data["vision_status"] == "ok"
