from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from app.models.schemas import CaseDetail, CaseSummary


DATA_DIR = Path(__file__).resolve().parents[1] / "data"


@lru_cache(maxsize=1)
def load_cases() -> list[CaseDetail]:
    """Загрузить все кейсы из JSON-файлов каталога data."""
    cases: list[CaseDetail] = []
    for path in sorted(DATA_DIR.glob("*.json")):
        raw = json.loads(path.read_text(encoding="utf-8"))
        cases.append(CaseDetail.model_validate(raw))
    return cases


def list_cases() -> list[CaseSummary]:
    """Вернуть краткий список кейсов."""
    return [CaseSummary(**case.model_dump()) for case in load_cases()]


def get_case(case_id: str) -> CaseDetail | None:
    """Найти кейс по идентификатору."""
    for case in load_cases():
        if case.case_id == case_id:
            return case
    return None


def clear_case_cache() -> None:
    """Сбросить кэш кейсов (используется в тестах)."""
    load_cases.cache_clear()
