from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from app.config import PROJECT_ROOT
from app.models.schemas import (
    CaseDetail,
    CasePublic,
    CaseSummary,
    PatientCardPublic,
)

# Единственный источник правды по контенту: каталог репозитория, а не копия в backend.
DATA_DIR = PROJECT_ROOT / "content" / "cases"


def _is_safe_case_file(path: Path) -> bool:
    """Защита от path traversal: читаем только реальные .json внутри каталога кейсов."""
    root = DATA_DIR.resolve()
    resolved = path.resolve()
    return resolved.suffix.lower() == ".json" and root in resolved.parents


@lru_cache(maxsize=1)
def load_cases() -> list[CaseDetail]:
    """Загрузить все кейсы из JSON-файлов каталога data."""
    cases: list[CaseDetail] = []
    if not DATA_DIR.exists():
        return cases
    for path in sorted(DATA_DIR.glob("*.json")):
        if not _is_safe_case_file(path):
            continue
        raw = json.loads(path.read_text(encoding="utf-8"))
        cases.append(CaseDetail.model_validate(raw))
    return cases


def list_cases() -> list[CaseSummary]:
    """Вернуть краткий список кейсов."""
    return [CaseSummary(**case.model_dump()) for case in load_cases()]


def get_case(case_id: str) -> CaseDetail | None:
    """Найти кейс по идентификатору (полная внутренняя карточка)."""
    for case in load_cases():
        if case.case_id == case_id:
            return case
    return None


def to_public(case: CaseDetail) -> CasePublic:
    """Спроецировать кейс в публичный DTO без скрытых полей.

    fact_sheet, checklist, tutor_hints и red_flags остаются только внутри
    сервисов (движок, scoring) и никогда не попадают в ответ студенту.
    """
    return CasePublic(
        case_id=case.case_id,
        title=case.title,
        specialty=case.specialty,
        difficulty=case.difficulty,
        duration_min=case.duration_min,
        short_description=case.short_description,
        patient_card=PatientCardPublic.model_validate(case.patient_card),
        learning_goals=list(case.learning_goals),
        actions=list(case.actions),
    )


def get_public_case(case_id: str) -> CasePublic | None:
    """Найти кейс и вернуть его публичную проекцию."""
    case = get_case(case_id)
    if case is None:
        return None
    return to_public(case)


def clear_case_cache() -> None:
    """Сбросить кэш кейсов (используется в тестах)."""
    load_cases.cache_clear()
