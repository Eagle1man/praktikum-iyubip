from fastapi.testclient import TestClient

from app.services.case_store import get_case, to_public

HIDDEN_KEYS = ("fact_sheet", "checklist", "tutor_hints", "red_flags")
CASE_ID = "nursing-chest-pain-01"


def test_case_detail_is_public_projection(student_client: TestClient) -> None:
    response = student_client.get(f"/api/cases/{CASE_ID}")

    assert response.status_code == 200
    payload = response.json()
    for key in HIDDEN_KEYS:
        assert key not in payload
        assert key not in response.text

    assert payload["case_id"] == CASE_ID
    assert payload["actions"]
    assert payload["learning_goals"]
    assert payload["patient_card"]["vitals_on_arrival"]["bp"]
    # Публичная проекция не должна разрастаться: лишние поля карты пациента отбрасываются.
    assert set(payload["patient_card"]) == {
        "name",
        "age",
        "sex",
        "setting",
        "complaint",
        "vitals_on_arrival",
    }


def test_case_list_does_not_leak_hidden_fields(student_client: TestClient) -> None:
    response = student_client.get("/api/cases")

    assert response.status_code == 200
    cases = response.json()
    assert len(cases) >= 1
    for case in cases:
        for key in HIDDEN_KEYS:
            assert key not in case


def test_unknown_case_returns_404(student_client: TestClient) -> None:
    response = student_client.get("/api/cases/does-not-exist")

    assert response.status_code == 404


def test_cases_require_authentication(client: TestClient) -> None:
    """Каталог кейсов не публичен: без входа отдаётся 401."""
    response = client.get("/api/cases")

    assert response.status_code == 401


def test_internal_case_detail_keeps_hidden_fields() -> None:
    case = get_case(CASE_ID)

    assert case is not None
    assert case.fact_sheet
    assert case.checklist
    assert case.tutor_hints
    assert case.red_flags

    public = to_public(case)
    assert public.case_id == case.case_id
    assert public.actions == case.actions
    assert not hasattr(public, "fact_sheet")


def test_session_state_exposes_actions_and_vitals(student_client: TestClient) -> None:
    start = student_client.post(
        "/api/sessions/start",
        json={"case_id": CASE_ID},
    )

    assert start.status_code == 200
    session = start.json()
    session_id = session["session_id"]
    action_ids = {action["action_id"] for action in session["available_actions"]}
    assert "measure_vitals" in action_ids
    assert session["vitals"]["bp"] == "160/95 мм рт. ст."
    assert session["vitals"]["spo2"] == "94% на воздухе"

    message = student_client.post(
        f"/api/sessions/{session_id}/message",
        json={"role": "student", "content": "Здравствуйте, что вас беспокоит?"},
    )
    assert message.status_code == 200
    assert message.json()["available_actions"]
    assert message.json()["vitals"]

    action = student_client.post(
        f"/api/sessions/{session_id}/action",
        json={"action_id": "obtain_ecg"},
    )
    assert action.status_code == 200
    assert action.json()["available_actions"]
    assert action.json()["vitals"]

    fetched = student_client.get(f"/api/sessions/{session_id}")
    assert fetched.status_code == 200
    assert fetched.json()["available_actions"]
    assert fetched.json()["vitals"]
