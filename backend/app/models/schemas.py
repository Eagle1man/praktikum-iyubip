from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, Field


Role = Literal["student", "patient", "tutor", "system", "examiner"]
SessionStatus = Literal["briefing", "active", "debrief"]


class ChatMessage(BaseModel):
    """Сообщение в диалоге сессии."""

    role: Role = Field(description="Роль отправителя сообщения")
    content: str = Field(min_length=1, description="Текст сообщения")


class CaseSummary(BaseModel):
    """Краткая карточка кейса для списка."""

    case_id: str
    title: str
    specialty: str
    difficulty: str
    duration_min: int
    short_description: str


class CaseAction(BaseModel):
    """Действие, доступное студенту в сценарии."""

    action_id: str
    label: str
    description: str


class CaseChecklistItem(BaseModel):
    """Пункт чек-листа оценки."""

    id: str
    criterion: str
    max_points: int = Field(ge=1)
    critical: bool = False


class CaseRedFlag(BaseModel):
    """Триггер тревожного признака."""

    id: str
    trigger: str
    description: str


class CaseDetail(CaseSummary):
    """Полная карточка кейса."""

    patient_card: dict[str, object]
    learning_goals: list[str]
    fact_sheet: dict[str, object]
    red_flags: list[CaseRedFlag]
    checklist: list[CaseChecklistItem]
    actions: list[CaseAction]
    tutor_hints: list[str]


class SessionStartRequest(BaseModel):
    """Запрос на запуск сессии по кейсу."""

    case_id: str = Field(description="Идентификатор кейса")


class ActionRequest(BaseModel):
    """Действие студента в рамках активной сессии."""

    action_id: str = Field(description="Идентификатор действия из кейса")
    note: str | None = Field(default=None, description="Необязательный комментарий студента")


class SessionActionLog(BaseModel):
    """Журнал выполненного действия."""

    action_id: str
    label: str
    performed_at: datetime
    note: str | None = None


class RedFlagEvent(BaseModel):
    """Зафиксированный тревожный признак."""

    flag_id: str
    description: str
    detected_at: datetime
    source: str


class SessionState(BaseModel):
    """Текущее состояние сессии."""

    session_id: str
    case_id: str
    status: SessionStatus
    started_at: datetime
    updated_at: datetime
    messages: list[ChatMessage]
    actions_taken: list[SessionActionLog]
    red_flags_triggered: list[RedFlagEvent]


class ScoreItem(BaseModel):
    """Результат по одному критерию."""

    criterion: str
    max_points: int
    points: int
    passed: bool
    comment: str


class ScoreReport(BaseModel):
    """Черновой отчёт по сессии."""

    session_id: str
    case_id: str
    total_points: int
    max_points: int
    items: list[ScoreItem]
    summary: str
    draft: bool = True
    draft_notice: str = "Черновик: требует проверки преподавателем."
    generated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
