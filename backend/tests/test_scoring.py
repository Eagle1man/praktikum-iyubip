from app.models.schemas import ActionRequest, ChatMessage
from app.providers.mock import MockLLMProvider
from app.services.case_engine import CaseEngine
from app.services.case_store import get_case
from app.services.scoring import score_session


def test_scoring_reports_missing_critical_actions() -> None:
    engine = CaseEngine()
    provider = MockLLMProvider()
    state = engine.start_session("nursing-chest-pain-01")
    # Студент только поговорил, но не выполнил критические действия.
    state = engine.post_message(
        state.session_id,
        ChatMessage(role="student", content="Здравствуйте, как вы себя чувствуете?"),
        provider,
    )

    case = get_case("nursing-chest-pain-01")
    assert case is not None
    report = score_session(state, case)

    assert report.draft is True
    assert report.max_points == sum(item.max_points for item in case.checklist)
    assert report.total_points < report.max_points
    assert any(not item.passed for item in report.items)
    assert "чернов" in report.summary.lower()


def test_scoring_rewards_actions_and_keywords() -> None:
    engine = CaseEngine()
    provider = MockLLMProvider()
    state = engine.start_session("nursing-chest-pain-01")

    # Выполняем ключевые действия.
    for action_id in [
        "assess_abc",
        "measure_vitals",
        "pain_assessment",
        "obtain_ecg",
        "call_doctor",
        "oxygen_position",
        "take_history",
        "calm_patient",
    ]:
        state = engine.post_action(state.session_id, ActionRequest(action_id=action_id))

    # И коммуникативное/клиническое сообщение.
    state = engine.post_message(
        state.session_id,
        ChatMessage(
            role="student",
            content=(
                "Я оцениваю ABC, измерю давление, пульс, сатурацию. "
                "Уточню где болит и сколько баллов по шкале. Снимем ЭКГ и сообщу врачу. "
                "Уточню аллергии и лекарства. Я рядом, объясню каждый шаг."
            ),
        ),
        provider,
    )

    case = get_case("nursing-chest-pain-01")
    assert case is not None
    report = score_session(state, case)

    assert report.total_points >= report.max_points - 2
    assert all(item.passed for item in report.items)
    assert "преподавателем" in report.draft_notice.lower()
