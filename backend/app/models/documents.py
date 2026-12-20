from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

# Строки очищаем по краям; пустые значения разрешаем только там, где это явно нужно.
NonEmptyStr = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
TrimmedStr = Annotated[str, StringConstraints(strip_whitespace=True)]

SourceKind = Literal["manual", "upload"]
DocumentStatus = Literal["draft", "reviewed", "approved"]
FieldStatus = Literal["filled", "requires_verification"]
EventType = Literal["Профилактическая прививка", "Осмотр/наблюдение"]
SexValue = Literal["", "женский", "мужской"]

ALLOWED_EVENT_TYPES: set[str] = {"Профилактическая прививка", "Осмотр/наблюдение"}
ALLOWED_SEX: set[str] = {"", "женский", "мужской"}
REQUIRED_RECORD_KEYS = {"event_date", "patient_label", "vaccine_name", "specialist", "event_type"}
RECORD_KEYS_ORDER = [
    "event_date",
    "patient_label",
    "age",
    "sex",
    "event_type",
    "vaccine_name",
    "series",
    "dose",
    "specialist",
]


def _is_valid_iso_date(value: str) -> bool:
    """Проверяет календарную дату в формате YYYY-MM-DD."""
    if len(value) != 10:
        return False
    try:
        datetime.strptime(value, "%Y-%m-%d")
    except ValueError:
        return False
    return True


def normalize_event_date(value: str) -> str:
    """Нормализует дату в ISO YYYY-MM-DD.

    Поддерживаемые входные форматы: YYYY-MM-DD, DD.MM.YYYY, D.M.YYYY, DD/MM/YYYY.
    Возвращает ISO-строку или исходное очищенное значение при неуспехе (для сообщений об ошибке).
    """
    raw = value.strip()
    for fmt in ("%Y-%m-%d", "%d.%m.%Y", "%d/%m/%Y"):
        try:
            parsed = datetime.strptime(raw, fmt)
        except ValueError:
            continue
        return parsed.date().isoformat()
    # Поддержка D.M.YYYY без ведущих нулей уже покрыта %d.%m.%Y в Python? нет, %d требует 01-31.
    # Разбираем вручную варианты с одной цифрой.
    for sep in (".", "/"):
        parts = raw.split(sep)
        if len(parts) == 3 and all(part.isdigit() for part in parts):
            day_s, month_s, year_s = parts
            if len(year_s) == 4:
                try:
                    parsed = datetime(int(year_s), int(month_s), int(day_s))
                except ValueError:
                    return raw
                return parsed.date().isoformat()
    return raw


class _StrictModel(BaseModel):
    """Базовая модель с запретом лишних полей."""

    model_config = ConfigDict(extra="forbid")


class DocumentRecordInput(_StrictModel):
    """Учебная запись, из которой строится комплект черновиков."""

    event_date: TrimmedStr = Field(max_length=32)
    patient_label: TrimmedStr = Field(max_length=200)
    age: TrimmedStr = Field(default="", max_length=120)
    sex: SexValue = ""
    event_type: TrimmedStr = Field(max_length=64)
    vaccine_name: TrimmedStr = Field(max_length=300)
    series: TrimmedStr = Field(default="", max_length=120)
    dose: TrimmedStr = Field(default="", max_length=120)
    specialist: TrimmedStr = Field(max_length=200)

    @field_validator("event_date")
    @classmethod
    def validate_event_date(cls, value: str) -> str:
        normalized = normalize_event_date(value)
        if not _is_valid_iso_date(normalized):
            raise ValueError(
                "Дата события должна быть реальной датой в формате ГГГГ-ММ-ДД или ДД.ММ.ГГГГ"
            )
        return normalized

    @field_validator("event_type")
    @classmethod
    def validate_event_type(cls, value: str) -> str:
        if value not in ALLOWED_EVENT_TYPES:
            raise ValueError(
                "Событие должно быть одним из: Профилактическая прививка, Осмотр/наблюдение"
            )
        return value

    @field_validator("sex")
    @classmethod
    def validate_sex(cls, value: str) -> str:
        if value not in ALLOWED_SEX:
            raise ValueError("Пол должен быть пустым, «женский» или «мужской»")
        return value

    @field_validator("patient_label", "vaccine_name", "specialist")
    @classmethod
    def validate_required_text(cls, value: str, info: object) -> str:
        # Pydantic v2 передаёт ValidationInfo; берём имя поля безопасно.
        field_name = getattr(info, "field_name", "поле")
        labels = {
            "patient_label": "Пациент (учебный идентификатор)",
            "vaccine_name": "Препарат / вид прививки (учебно)",
            "specialist": "Специалист / исполнитель (учебно)",
        }
        label = labels.get(str(field_name), str(field_name))
        if not value.strip():
            raise ValueError(f"Поле «{label}» обязательно для заполнения")
        return value

    @model_validator(mode="after")
    def validate_required_present(self) -> DocumentRecordInput:
        # Явная проверка на случай пустых строк после strip.
        missing: list[str] = []
        labels = {
            "event_date": "Дата события",
            "patient_label": "Пациент (учебный идентификатор)",
            "event_type": "Событие",
            "vaccine_name": "Препарат / вид прививки (учебно)",
            "specialist": "Специалист / исполнитель (учебно)",
        }
        for key, label in labels.items():
            if not str(getattr(self, key)).strip():
                missing.append(label)
        if missing:
            raise ValueError("Не заполнены обязательные поля: " + ", ".join(missing))
        return self

    def as_record_dict(self) -> dict[str, str]:
        """Возвращает все ключи записи (включая пустые необязательные)."""
        return {key: str(getattr(self, key)) for key in RECORD_KEYS_ORDER}


class DocumentParseMatch(_StrictModel):
    key: str
    label: str
    value: str
    evidence: str


class DocumentParseResult(_StrictModel):
    filename: str
    extension: str
    text_length: int
    extracted_text: str
    truncated: bool
    suggested: dict[str, str]
    matches: list[DocumentParseMatch]
    missing_required: list[str]
    warnings: list[str]


class DocumentFieldUpdate(_StrictModel):
    key: NonEmptyStr = Field(max_length=120)
    value: str = Field(default="", max_length=2000)
    human_checked: bool = False
    comment: str = Field(default="", max_length=2000)


class DocumentFormUpdate(_StrictModel):
    id: NonEmptyStr = Field(max_length=120)
    reviewed: bool = False
    fields: list[DocumentFieldUpdate]


class DocumentSetUpdate(_StrictModel):
    title: str | None = Field(default=None, max_length=200)
    forms: list[DocumentFormUpdate] | None = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("Название комплекта не может быть пустым")
        return stripped


class DocumentSetCreate(_StrictModel):
    title: TrimmedStr = Field(default="", max_length=200)
    record: DocumentRecordInput
    source_kind: SourceKind
    source_filename: str | None = Field(default=None, max_length=255)
    source_text: str | None = Field(default=None, max_length=20000)

    @model_validator(mode="after")
    def normalize_source_fields(self) -> DocumentSetCreate:
        if self.source_kind == "manual":
            self.source_filename = None
            self.source_text = None
        else:
            if self.source_filename is not None:
                # Basename очищается в API/сервисе; здесь только обрезаем мусор.
                cleaned = self.source_filename.replace("\\", "/").split("/")[-1].strip()
                self.source_filename = cleaned[:255] if cleaned else None
            if self.source_text is not None:
                self.source_text = self.source_text[:20000]
        title = self.title.strip()
        self.title = title
        return self


class DocumentSetApprove(_StrictModel):
    confirm: bool
    signer_name: NonEmptyStr = Field(min_length=2, max_length=200)
    signer_role: NonEmptyStr = Field(min_length=2, max_length=100)
    comment: str = Field(default="", max_length=2000)

    @field_validator("signer_name", "signer_role")
    @classmethod
    def validate_signer(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 2:
            raise ValueError("Значение слишком короткое (минимум 2 символа)")
        return stripped


class DocumentDraftField(_StrictModel):
    key: str
    label: str
    value: str
    status: FieldStatus
    source_note: str
    required: bool
    human_checked: bool
    comment: str


class DocumentDraftForm(_StrictModel):
    id: str
    code: str
    title: str
    note: str
    reviewed: bool
    fields: list[DocumentDraftField]


class DocumentSet(_StrictModel):
    id: str
    title: str
    status: DocumentStatus
    source_kind: SourceKind
    source_filename: str | None
    source_text: str | None
    record: dict[str, str]
    forms: list[DocumentDraftForm]
    created_at: datetime
    updated_at: datetime
    approved_at: datetime | None
    approved_by_name: str | None
    approved_by_role: str | None
    sign_comment: str | None
    version: int


class DocumentSetSummary(_StrictModel):
    id: str
    title: str
    status: DocumentStatus
    source_kind: SourceKind
    source_filename: str | None
    created_at: datetime
    updated_at: datetime
    approved_at: datetime | None
    approved_by_name: str | None
    forms_count: int
    patient_label: str
    event_date: str


class DocumentSetList(_StrictModel):
    items: list[DocumentSetSummary]
