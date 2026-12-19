from __future__ import annotations

import re
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

# Общий тип для строковых полей: пробелы по краям убираем, пустые строки запрещаем.
# Это закрывает требование контракта "все строки непустые (после strip)".
NonEmptyStr = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]

DocumentationSetting = Literal[
    "inpatient",
    "outpatient",
    "preventive",
    "children",
    "emergency",
    "primary_care",
    "statistics",
]
DocumentationClass = Literal["A", "B", "C"]
CodeModelDecision = Literal["code", "model", "hybrid"]
StackTier = Literal["минимум", "стандарт", "расширенный"]
ProfileId = Literal["minimum", "standard", "extended"]
StackCategory = Literal["ASR", "VAD", "embeddings", "LLM", "OCR", "прочее"]
DecisionLabel = Literal["Код", "Модель", "Гибрид"]

_FORM_ID_RE = re.compile(r"^[a-z0-9-]+$")


class _StrictModel(BaseModel):
    """Базовая модель с запретом лишних полей, чтобы контракт не расползался молча."""

    model_config = ConfigDict(extra="forbid")


class DocumentationField(_StrictModel):
    field: NonEmptyStr
    source: NonEmptyStr
    technique: NonEmptyStr
    human_role: NonEmptyStr


class DocumentationSection(_StrictModel):
    title: NonEmptyStr
    fields: list[DocumentationField] = Field(min_length=1)


class DocumentationForm(_StrictModel):
    id: NonEmptyStr
    code: NonEmptyStr
    title: NonEmptyStr
    setting: DocumentationSetting
    document_class: DocumentationClass
    summary: NonEmptyStr
    automation: list[NonEmptyStr] = Field(min_length=1, max_length=6)
    residual_human_work: list[NonEmptyStr] = Field(min_length=1, max_length=6)
    sections: list[DocumentationSection] = Field(default_factory=list)
    requires_verification: bool
    source_note: NonEmptyStr

    @field_validator("id")
    @classmethod
    def validate_id(cls, value: str) -> str:
        if not _FORM_ID_RE.fullmatch(value):
            raise ValueError("id формы должен соответствовать ^[a-z0-9-]+$")
        return value

    @field_validator("requires_verification")
    @classmethod
    def validate_requires_verification(cls, value: bool) -> bool:
        # Флаг фиксирован в true, чтобы учебный контент нельзя было пометить как проверенный.
        if value is not True:
            raise ValueError("requires_verification должен быть строго true")
        return value


class DocumentationMeta(_StrictModel):
    title: NonEmptyStr
    subtitle: NonEmptyStr
    disclaimer: NonEmptyStr
    source_note: NonEmptyStr
    requires_verification: bool

    @field_validator("disclaimer")
    @classmethod
    def validate_disclaimer(cls, value: str) -> str:
        if "ТРЕБУЕТ ПРОВЕРКИ" not in value:
            raise ValueError("meta.disclaimer должен содержать «ТРЕБУЕТ ПРОВЕРКИ»")
        if "Не медицинское изделие" not in value:
            raise ValueError("meta.disclaimer должен содержать «Не медицинское изделие»")
        return value

    @field_validator("requires_verification")
    @classmethod
    def validate_requires_verification(cls, value: bool) -> bool:
        if value is not True:
            raise ValueError("meta.requires_verification должен быть строго true")
        return value


class DocumentationClassInfo(_StrictModel):
    id: DocumentationClass
    title: NonEmptyStr
    summary: NonEmptyStr
    automation: NonEmptyStr
    examples: list[NonEmptyStr] = Field(min_length=1)


class DocumentationLayer(_StrictModel):
    n: int
    title: NonEmptyStr
    summary: NonEmptyStr
    points: list[NonEmptyStr] = Field(min_length=1)
    requires_verification: bool

    @field_validator("requires_verification")
    @classmethod
    def validate_requires_verification(cls, value: bool) -> bool:
        if value is not True:
            raise ValueError("requires_verification слоя должен быть строго true")
        return value


_DECISION_LABELS: dict[CodeModelDecision, DecisionLabel] = {
    "code": "Код",
    "model": "Модель",
    "hybrid": "Гибрид",
}


class CodeVsModelItem(_StrictModel):
    task: NonEmptyStr
    decision: CodeModelDecision
    decision_label: DecisionLabel
    reason: NonEmptyStr
    detail: NonEmptyStr

    @model_validator(mode="after")
    def validate_decision_label_matches(self) -> CodeVsModelItem:
        # Два поля задают одно решение в машинном и человекочитаемом виде: расхождение
        # сделало бы фильтр/бейдж в UI ложным.
        expected = _DECISION_LABELS[self.decision]
        if self.decision_label != expected:
            raise ValueError(
                "decision_label должен соответствовать decision: "
                f"для {self.decision!r} ожидается {expected!r}"
            )
        return self


class StackCandidate(_StrictModel):
    name: NonEmptyStr
    category: StackCategory
    size: NonEmptyStr
    role: NonEmptyStr
    note: NonEmptyStr
    license_status: NonEmptyStr
    tier: StackTier
    connected: bool

    @field_validator("connected")
    @classmethod
    def validate_connected(cls, value: bool) -> bool:
        # Каталог показывает только кандидатов; подключённый компонент означал бы ложную готовность.
        if value is not False:
            raise ValueError("stack.connected должен быть строго false")
        return value

    @field_validator("license_status")
    @classmethod
    def validate_license_status(cls, value: str) -> bool | str:
        if value != "ТРЕБУЕТ ПРОВЕРКИ":
            raise ValueError("stack.license_status должен быть «ТРЕБУЕТ ПРОВЕРКИ»")
        return value


class HardwareProfile(_StrictModel):
    id: ProfileId
    title: NonEmptyStr
    hardware: NonEmptyStr
    works: list[NonEmptyStr] = Field(min_length=1)
    audience: NonEmptyStr


class PriorityItem(_StrictModel):
    rank: int = Field(ge=1, le=10)
    document: NonEmptyStr
    reason: NonEmptyStr


class RoadmapStage(_StrictModel):
    stage: NonEmptyStr
    title: NonEmptyStr
    items: list[NonEmptyStr] = Field(min_length=1)
    requires_verification: bool

    @field_validator("requires_verification")
    @classmethod
    def validate_requires_verification(cls, value: bool) -> bool:
        if value is not True:
            raise ValueError("requires_verification этапа должен быть строго true")
        return value


class RoleScenario(_StrictModel):
    id: NonEmptyStr
    role: NonEmptyStr
    points: list[NonEmptyStr] = Field(min_length=1)


class DocumentationRisk(_StrictModel):
    risk: NonEmptyStr
    essence: NonEmptyStr
    mitigation: NonEmptyStr


class SourceClaim(_StrictModel):
    label: NonEmptyStr
    value: NonEmptyStr
    note: NonEmptyStr

    @field_validator("note")
    @classmethod
    def validate_note(cls, value: str) -> str:
        if "ТРЕБУЕТ ПРОВЕРКИ" not in value:
            raise ValueError("note в source_claims должен содержать «ТРЕБУЕТ ПРОВЕРКИ»")
        return value


class DocumentationMetrics(_StrictModel):
    source_claims: list[SourceClaim] = Field(min_length=4)
    recommended: list[NonEmptyStr] = Field(min_length=5)


class DocumentationFaqItem(_StrictModel):
    question: NonEmptyStr
    answer: NonEmptyStr


class PipelineRecordField(_StrictModel):
    name: NonEmptyStr
    value: NonEmptyStr


class PipelineForm(_StrictModel):
    code: NonEmptyStr
    title: NonEmptyStr
    fields: list[NonEmptyStr] = Field(min_length=1)
    note: NonEmptyStr


class DocumentationPipeline(_StrictModel):
    label: NonEmptyStr
    note: NonEmptyStr
    record: list[PipelineRecordField] = Field(min_length=5)
    forms: list[PipelineForm] = Field(min_length=5, max_length=5)

    @field_validator("note")
    @classmethod
    def validate_note(cls, value: str) -> str:
        if "ТРЕБУЕТ ПРОВЕРКИ" not in value:
            raise ValueError("pipeline.note должен содержать «ТРЕБУЕТ ПРОВЕРКИ»")
        return value

    @model_validator(mode="after")
    def validate_forms(self) -> DocumentationPipeline:
        # Демо «одна запись → формы» фиксировано конспектом (раздел 7.1): другой набор
        # тихо сломал бы учебный сценарий, даже если структура формы валидна.
        codes = [item.code for item in self.forms]
        expected = ["112/у", "156/у-93", "064/у", "журнал МИБП", "форма № 5"]
        if codes != expected:
            raise ValueError(
                "pipeline.forms должны содержать ровно 5 форм: "
                "112/у, 156/у-93, 064/у, журнал МИБП, форма № 5"
            )
        return self


class DocumentationOverview(_StrictModel):
    schema_version: Literal[1]
    meta: DocumentationMeta
    classes: list[DocumentationClassInfo] = Field(min_length=3, max_length=3)
    layers: list[DocumentationLayer] = Field(min_length=5, max_length=5)
    code_vs_model: list[CodeVsModelItem] = Field(min_length=1)
    stack: list[StackCandidate] = Field(min_length=1)
    profiles: list[HardwareProfile] = Field(min_length=3, max_length=3)
    priorities: list[PriorityItem] = Field(min_length=10, max_length=10)
    roadmap: list[RoadmapStage] = Field(min_length=5, max_length=5)
    roles: list[RoleScenario] = Field(min_length=5, max_length=5)
    risks: list[DocumentationRisk] = Field(min_length=5)
    metrics: DocumentationMetrics
    faq: list[DocumentationFaqItem] = Field(min_length=5)
    pipeline: DocumentationPipeline

    @model_validator(mode="after")
    def validate_structure(self) -> DocumentationOverview:
        class_ids = [item.id for item in self.classes]
        if class_ids != ["A", "B", "C"]:
            raise ValueError("classes должны содержать ровно 3 элемента с id A, B, C")

        layer_numbers = [item.n for item in self.layers]
        if layer_numbers != [1, 2, 3, 4, 5]:
            raise ValueError("layers должны содержать ровно 5 элементов с n 1..5")

        profile_ids = [item.id for item in self.profiles]
        if profile_ids != ["minimum", "standard", "extended"]:
            raise ValueError(
                "profiles должны содержать ровно 3 элемента с id minimum, standard, extended"
            )

        priority_ranks = [item.rank for item in self.priorities]
        if priority_ranks != list(range(1, 11)):
            raise ValueError("priorities должны содержать ровно 10 элементов с rank 1..10")

        return self


class DocumentationPayload(_StrictModel):
    overview: DocumentationOverview
    forms: list[DocumentationForm]
