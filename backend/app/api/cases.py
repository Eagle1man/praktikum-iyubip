from typing import Annotated

from fastapi import APIRouter, HTTPException, Path

from app.models.schemas import CasePublic, CaseSummary
from app.services.case_store import get_public_case, list_cases

router = APIRouter()

CaseIdPath = Annotated[
    str,
    Path(min_length=1, max_length=100, description="Идентификатор кейса"),
]


@router.get("/cases", response_model=list[CaseSummary])
def get_cases() -> list[CaseSummary]:
    """Список доступных учебных кейсов (публичная краткая карточка)."""
    return list_cases()


@router.get("/cases/{case_id}", response_model=CasePublic)
def get_case_by_id(case_id: CaseIdPath) -> CasePublic:
    """Публичная карточка кейса для студента, без скрытых данных."""
    case = get_public_case(case_id)
    if case is None:
        # Сообщение нейтральное, без внутренних деталей.
        raise HTTPException(status_code=404, detail="Кейс не найден")
    return case
