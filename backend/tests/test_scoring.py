from datetime import UTC, datetime

from app.models.schemas import ChatMessage, SessionActionLog, SessionState
from app.services.case_store import get_case
from app.services.scoring import score_session

CASE_ID = "nursing-chest-pain-01"


def _state(actions: list[str], messages: list[ChatMessage]) -> SessionState:
    """Собирает состояние сессии без БД: scoring работает только с DTO.

    Раньше тест поднимал движок целиком, но движку теперь нужна сессия БД,
    а проверяется здесь именно расчёт баллов.
    """
    case = get_case(CASE_ID)
    assert case is not None
    now = datetime.now(UTC)
    labels = {action.action_id: action.label for action in case.actions}
    return SessionState(
        session_id="test-session",
        case_id=CASE_ID,
        status="active",
        started_at=now,
        updated_at=now,
        messages=messages,
        actions_taken=[
            SessionActionLog(
                action_id=action_id,
                label=labels.get(action_id, action_id),
                performed_at=now,
            )
            for action_id in actions
        ],
        red_flags_triggered=[],
        available_actions=list(case.actions),
        vitals={},
    )


def test_scoring_reports_missing_critical_actions() -> None:
    case = get_case(CASE_ID)
    assert case is not None

    # Студент только поговорил, но не выполнил критические действия.
    state = _state(
        [],
        [ChatMessage(role="student", content="Здравствуйте, как вы себя чувствуете?")],
    )
    report = score_session(state, case)

    assert report.draft is True
    assert report.max_points == sum(item.max_points for item in case.checklist)
    assert report.total_points < report.max_points
    assert any(not item.passed for item in report.items)
    assert "чернов" in report.summary.lower()


def test_scoring_rewards_actions_and_keywords() -> None:
    case = get_case(CASE_ID)
    assert case is not None

    # Все действия кейса и развёрнутая коммуникация — максимум по чек-листу.
    all_actions = [action.action_id for action in case.actions]
    state = _state(
        all_actions,
        [
            ChatMessage(
                role="student",
                content=(
                    "Я оцениваю ABC: дыхание, проходимость, кровообращение, сознание. "
                    "Измерю давление, пульс, сатурацию, ЧДД. "
                    "Уточню боль: где болит, характер, интенсивность в баллах, иррадиацию. "
                    "Снимем ЭКГ и сообщу врачу по SBAR. "
                    "Приподниму изголовье, оценю потребность в кислороде. "
                    "Уточню аллергии, лекарства и хронические заболевания. "
                    "Я рядом, объясню каждый шаг, вы в безопасности."
                ),
            )
        ],
    )
    report = score_session(state, case)

    assert report.total_points >= report.max_points - 2
    assert all(item.passed for item in report.items)
    assert "преподавателем" in report.draft_notice.lower()
