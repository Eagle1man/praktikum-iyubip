from __future__ import annotations

import json
import re
import subprocess
import sys
from datetime import UTC, datetime

import pytest

from app.config import PROJECT_ROOT, Settings
from app.db.session import get_session_factory
from app.models.schemas import ActionRequest, ChatMessage, SessionActionLog, SessionState
from app.providers.factory import get_llm_provider
from app.providers.mock import MockLLMProvider
from app.providers.vision_factory import get_vision_provider
from app.providers.vision_mock import MockVisionProvider
from app.services.case_engine import CaseEngine
from app.services.case_store import get_case, list_cases, load_cases
from app.services.scoring import score_session

CASES_DIR = PROJECT_ROOT / "content" / "cases"
EXPECTED_CASE_IDS = {
    "dentistry-syncope",
    "nursing-chest-pain-01",
    "pharmacy-prescription-error",
}


def _state(case_id: str, action_ids: list[str], messages: list[str] | None = None) -> SessionState:
    case = get_case(case_id)
    assert case is not None
    now = datetime.now(UTC)
    labels = {action.action_id: action.label for action in case.actions}
    return SessionState(
        session_id="test-session",
        case_id=case_id,
        status="active",
        started_at=now,
        updated_at=now,
        messages=[ChatMessage(role="student", content=m) for m in (messages or [])],
        actions_taken=[
            SessionActionLog(action_id=aid, label=labels.get(aid, aid), performed_at=now)
            for aid in action_ids
        ],
        red_flags_triggered=[],
        available_actions=list(case.actions),
        vitals={},
    )


def test_case_store_loads_three_canonical_cases() -> None:
    cases = list_cases()
    ids = {case.case_id for case in cases}
    assert ids == EXPECTED_CASE_IDS
    assert len(cases) == 3


def test_case_content_has_required_safety_markers() -> None:
    for case in load_cases():
        assert case.requires_verification is True
        # Учебный/синтетический маркер должен быть в тексте кейса.
        blob = json.dumps(case.model_dump(), ensure_ascii=False).lower()
        assert "учебн" in blob or "синтетическ" in blob


def test_case_content_has_no_obvious_pii_patterns() -> None:
    email_re = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
    phone_re = re.compile(r"(?:\+7|8)\s*[\(\-]?\d{3}[\)\-\s]?\s*\d{3}[\-\s]?\d{2}[\-\s]?\d{2}")
    for path in sorted(CASES_DIR.glob("*.json")):
        text = path.read_text(encoding="utf-8")
        assert not email_re.search(text), f"email-like pattern in {path.name}"
        assert not phone_re.search(text), f"phone-like pattern in {path.name}"


def test_case_ids_and_nested_ids_are_unique() -> None:
    raw_cases = []
    for path in sorted(CASES_DIR.glob("*.json")):
        raw_cases.append(json.loads(path.read_text(encoding="utf-8")))

    case_ids = [c["case_id"] for c in raw_cases]
    assert len(case_ids) == len(set(case_ids))

    for case in raw_cases:
        action_ids = [a["action_id"] for a in case["actions"]]
        checklist_ids = [c["id"] for c in case["checklist"]]
        red_flag_ids = [r["id"] for r in case["red_flags"]]
        assert len(action_ids) == len(set(action_ids)), case["case_id"]
        assert len(checklist_ids) == len(set(checklist_ids)), case["case_id"]
        assert len(red_flag_ids) == len(set(red_flag_ids)), case["case_id"]


def test_case_store_unknown_case_and_path_like_id() -> None:
    assert get_case("missing-case") is None
    # Путь/траверсал не должен приводить к чтению произвольного файла.
    assert get_case("../rubric") is None
    assert get_case("..\\..\\secrets") is None
    assert get_case("dentistry-syncope.json") is None


def test_scoring_dentistry_not_zero_when_key_actions_done() -> None:
    case = get_case("dentistry-syncope")
    assert case is not None
    # Набор безопасных ключевых действий (без unsafe A11/A12).
    state = _state(
        "dentistry-syncope",
        ["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9", "A10"],
        ["Провожу ABC, измеряю давление пульс SpO2, фиксирую в журнале."],
    )
    report = score_session(state, case)
    assert report.max_points == sum(item.max_points for item in case.checklist)
    assert report.total_points > 0
    assert report.total_points >= report.max_points - 6
    assert report.draft is True
    assert "преподавател" in report.draft_notice.lower()


def test_scoring_pharmacy_not_zero_when_key_actions_done() -> None:
    case = get_case("pharmacy-prescription-error")
    assert case is not None
    state = _state(
        "pharmacy-prescription-error",
        ["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9"],
        [
            "Проверяю рецепт и профиль на аллергию, уточняю реакцию и антикоагулянт. "
            "Не отпущу без уточнения, свяжусь с провизором и зафиксирую."
        ],
    )
    report = score_session(state, case)
    assert report.total_points > 0
    assert report.max_points == sum(item.max_points for item in case.checklist)
    # Критические пункты не должны быть отмечены как пропущенные при корректных действиях.
    missed_critical = [
        item for item, crit in zip(report.items, case.checklist, strict=True)
        if crit.critical and not item.passed
    ]
    assert missed_critical == []


def test_scoring_empty_session_is_zero_and_deterministic() -> None:
    case = get_case("nursing-chest-pain-01")
    assert case is not None
    state = _state("nursing-chest-pain-01", [], [])
    first = score_session(state, case)
    second = score_session(state, case)
    # generated_at различается по времени, поэтому сравниваем детерминированные поля.
    assert first.model_dump(exclude={"generated_at"}) == second.model_dump(exclude={"generated_at"})
    assert first.total_points == 0
    assert all(not item.passed for item in first.items)


def test_scoring_unsafe_action_blocks_related_criterion() -> None:
    case = get_case("pharmacy-prescription-error")
    assert case is not None
    # A10 (отпустить препарат несмотря на риски) противоречит критерию C5/C11.
    state = _state("pharmacy-prescription-error", ["A1", "A2", "A3", "A4", "A10"], [])
    report = score_session(state, case)
    by_id = {crit.id: item for crit, item in zip(case.checklist, report.items, strict=True)}
    assert by_id["C5"].passed is False
    assert by_id["C5"].points == 0
    assert by_id["C11"].passed is False


def test_providers_mock_and_factory_are_deterministic_and_safe() -> None:
    llm = MockLLMProvider()
    messages = [ChatMessage(role="student", content="Здравствуйте, как вы себя чувствуете?")]
    context = {"role": "patient", "case_title": "Тест"}
    assert llm.generate(messages, context) == llm.generate(messages, context)

    vision = MockVisionProvider()
    a = vision.answer_about_image(b"png", "image/png", "Что на изображении?", {})
    b = vision.answer_about_image(b"png", "image/png", "Что на изображении?", {})
    assert a == b
    assert a.model == "vision-mock"
    assert a.limitations  # есть явные ограничения/дисклеймеры
    assert "не выполня" in a.answer.lower() or "mock" in a.answer.lower()

    assert get_llm_provider(Settings(llm_provider="mock")).name == "mock"
    assert get_vision_provider(Settings(vision_provider="mock")).name == "mock"

    with pytest.raises(ValueError, match="LLM_PROVIDER"):
        get_llm_provider(Settings(llm_provider="openai"))
    with pytest.raises(ValueError, match="VISION_PROVIDER"):
        get_vision_provider(Settings(vision_provider="qvac"))


async def test_engine_rejects_empty_message_and_unknown_action() -> None:
    from app.core.security import hash_password
    from app.repositories.users import UserRepository

    async with get_session_factory()() as db:
        user = await UserRepository(db).create(
            email="engine-empty@example.org",
            display_name="Test",
            role="student",
            password_hash=hash_password("Test-passw0rd!"),
        )
        await db.commit()
        engine = CaseEngine(db)
        state = await engine.start_session("nursing-chest-pain-01", user.id)

        with pytest.raises(ValueError, match="пуст"):
            await engine.post_message(
                state.session_id,
                ChatMessage(role="student", content="   "),
                MockLLMProvider(),
            )

        with pytest.raises(ValueError, match="не найдено"):
            await engine.post_action(state.session_id, ActionRequest(action_id="NOPE"))


async def test_engine_detects_red_flags_for_dentistry_and_pharmacy() -> None:
    from app.core.security import hash_password
    from app.repositories.users import UserRepository

    async with get_session_factory()() as db:
        user = await UserRepository(db).create(
            email="engine-redflags@example.org",
            display_name="Test",
            role="student",
            password_hash=hash_password("Test-passw0rd!"),
        )
        await db.commit()
        engine = CaseEngine(db)

        # Dentistry: сообщение о потере сознания должно триггерить rf_dent_1.
        dent = await engine.start_session("dentistry-syncope", user.id)
        dent = await engine.post_message(
            dent.session_id,
            ChatMessage(role="student", content="Пациент потерял сознание в кресле."),
            MockLLMProvider(),
        )
        dent_flag_ids = {f.flag_id for f in dent.red_flags_triggered}
        assert "rf_dent_1" in dent_flag_ids

        # Pharmacy: действие A2 (проверка профиля на аллергии) должно триггерить rf_pharm_1.
        pharm = await engine.start_session("pharmacy-prescription-error", user.id)
        pharm = await engine.post_action(pharm.session_id, ActionRequest(action_id="A2"))
        pharm_flag_ids = {f.flag_id for f in pharm.red_flags_triggered}
        assert "rf_pharm_1" in pharm_flag_ids


def test_validate_content_script_passes() -> None:
    result = subprocess.run(
        [sys.executable, "scripts/validate_content.py"],
        cwd=PROJECT_ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    assert result.returncode == 0, result.stdout + "\n" + result.stderr
    assert "PASS" in result.stdout
