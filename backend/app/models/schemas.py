from __future__ import annotations

from datetime import UTC, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

Role = Literal["student", "patient", "tutor", "system", "examiner"]
SessionStatus = Literal["briefing", "active", "debrief"]

# Роли учётных записей. Не путать с Role выше: там роль автора сообщения в диалоге.
UserRole = Literal["student", "teacher", "methodist", "admin"]


class UserPublic(BaseModel):
    """Публичные данные учётной записи. Никогда не содержит хеш пароля."""

    id: str
    email: str
    display_name: str
    role: UserRole
    is_active: bool


class LoginRequest(BaseModel):
    """Вход по локальной учётной записи."""

    model_config = ConfigDict(extra="forbid")

    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=1, max_length=256)


class ChatMessage(BaseModel):
    """Сообщение в диалоге сессии."""

    model_config = ConfigDict(extra="forbid")

    role: Role = Field(description="Роль отправителя сообщения")
    content: str = Field(min_length=1, max_length=4000, description="Текст сообщения")

    @field_validator("content")
    @classmethod
    def _content_not_blank(cls, value: str) -> str:
        # Пробелы не считаются содержанием: иначе пустое сообщение проходит min_length
        # и сохраняется в историю/уходит в провайдер.
        stripped = value.strip()
        if not stripped:
            raise ValueError("Сообщение не должно быть пустым")
        return stripped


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
    """Полная карточка кейса для внутренних сервисов (движок, scoring)."""

    patient_card: dict[str, object]
    learning_goals: list[str]
    fact_sheet: dict[str, object]
    red_flags: list[CaseRedFlag]
    checklist: list[CaseChecklistItem]
    actions: list[CaseAction]
    tutor_hints: list[str]
    # Признак того, что материал не подтверждён методистом. Публично не отдаётся.
    requires_verification: bool = True


class PatientCardPublic(BaseModel):
    """Публичная часть карты пациента для студенческого API.

    Лишние поля исходной карты отбрасываются при валидации.
    """

    name: str
    age: int | str
    sex: str
    setting: str
    complaint: str
    vitals_on_arrival: dict[str, str] = Field(default_factory=dict)


class CasePublic(BaseModel):
    """Публичная проекция кейса для студента.

    Намеренно не содержит fact_sheet, checklist, tutor_hints и red_flags.
    """

    case_id: str
    title: str
    specialty: str
    difficulty: str
    duration_min: int
    short_description: str
    patient_card: PatientCardPublic
    learning_goals: list[str]
    actions: list[CaseAction]


class SessionStartRequest(BaseModel):
    """Запрос на запуск сессии по кейсу."""

    model_config = ConfigDict(extra="forbid")

    case_id: str = Field(min_length=1, max_length=100, description="Идентификатор кейса")

    @field_validator("case_id")
    @classmethod
    def _case_id_not_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Идентификатор кейса не должен быть пустым")
        return stripped


class ActionRequest(BaseModel):
    """Действие студента в рамках активной сессии."""

    model_config = ConfigDict(extra="forbid")

    action_id: str = Field(
        min_length=1, max_length=100, description="Идентификатор действия из кейса"
    )
    note: str | None = Field(
        default=None,
        max_length=500,
        description="Необязательный комментарий студента",
    )

    @field_validator("action_id")
    @classmethod
    def _action_id_not_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Идентификатор действия не должен быть пустым")
        return stripped

    @field_validator("note")
    @classmethod
    def _note_normalized(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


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
    # Публичная проекция сценария: что студент может сделать и что видит на мониторе.
    available_actions: list[CaseAction] = Field(default_factory=list)
    vitals: dict[str, str] = Field(default_factory=dict)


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
    generated_at: datetime = Field(default_factory=lambda: datetime.now(UTC))


ModelModality = Literal["text", "vision", "embedding", "asr", "tts"]
ModelDeployment = Literal["server", "edge", "cpu", "device"]
ModelStatus = Literal["integrated_mock", "candidate", "planned"]


class ModelInfo(BaseModel):
    """Запись реестра моделей: назначение, размещение и ограничения."""

    id: str
    name: str
    vendor: str
    modality: ModelModality
    role: str
    deployment: ModelDeployment
    local: bool
    status: ModelStatus
    description_ru: str
    limitations_ru: str
    license_note: str
    source_url: str | None = None


class VisionResult(BaseModel):
    """Предварительный ответ VQA по учебному изображению.

    Никогда не является диагнозом: требует проверки специалистом.
    """

    provider: str
    model: str
    answer: str
    provisional: bool = True
    requires_verification: bool = True
    disclaimer: str = "Предварительный ответ ИИ. Требует проверки специалистом."
    limitations: list[str] = Field(default_factory=list)
