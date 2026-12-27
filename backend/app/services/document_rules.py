from __future__ import annotations

import json
from datetime import datetime
from functools import lru_cache
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from app.config import PROJECT_ROOT
from app.models.documents import (
    RECORD_KEYS_ORDER,
    normalize_event_date,
)

# Единый источник правил пайплайна документов (контент проекта, не код).
RULES_PATH = PROJECT_ROOT / "content" / "documentation" / "pipeline_rules.json"


class DocumentRulesError(ValueError):
    """Ошибка чтения/валидации правил документного пайплайна."""


def _format_validation_error(exc: ValidationError) -> str:
    parts: list[str] = []
    for error in exc.errors():
        location = ".".join(str(item) for item in error.get("loc", ()))
        message = error.get("msg", "ошибка валидации")
        parts.append(f"{location}: {message}" if location else message)
    return "; ".join(parts)


def _read_json(path: Path) -> object:
    try:
        # utf-8-sig принимает файлы с BOM и без него.
        return json.loads(path.read_text(encoding="utf-8-sig"))
    except FileNotFoundError as exc:
        raise DocumentRulesError(f"Не найден файл правил: {path.name}") from exc
    except UnicodeDecodeError as exc:
        raise DocumentRulesError(f"Файл правил {path.name} должен быть в UTF-8") from exc
    except OSError as exc:
        raise DocumentRulesError(f"Не удалось прочитать файл правил: {path.name}") from exc
    except json.JSONDecodeError as exc:
        raise DocumentRulesError(
            f"Некорректный JSON в файле {path.name}: строка {exc.lineno}, столбец {exc.colno}"
        ) from exc


def _require_str(value: object, *, ctx: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise DocumentRulesError(f"Некорректное строковое поле: {ctx}")
    return value


def _validate_rules_shape(data: object) -> dict[str, Any]:
    """Проверяет минимально достаточную структуру правил.

    Полная схема правил живёт в content/documentation; здесь ловим только те
    расхождения, которые сломают детерминированную генерацию/парсинг.
    """
    if not isinstance(data, dict):
        raise DocumentRulesError("Файл правил должен содержать JSON-объект")

    for name in ("schema_version", "disclaimer", "limits", "record_fields", "templates"):
        if name not in data:
            raise DocumentRulesError(f"В правилах отсутствует поле: {name}")

    if data["schema_version"] != 1:
        raise DocumentRulesError("schema_version правил должен быть 1")

    disclaimer = _require_str(data["disclaimer"], ctx="disclaimer")
    if "ТРЕБУЕТ ПРОВЕРКИ" not in disclaimer:
        raise DocumentRulesError("disclaimer должен содержать «ТРЕБУЕТ ПРОВЕРКИ»")
    if "Не медицинское изделие" not in disclaimer:
        raise DocumentRulesError("disclaimer должен содержать «Не медицинское изделие»")

    limits = data["limits"]
    if not isinstance(limits, dict):
        raise DocumentRulesError("limits должен быть объектом")
    max_source_chars = limits.get("max_source_chars")
    max_upload_bytes = limits.get("max_upload_bytes")
    if not isinstance(max_source_chars, int) or max_source_chars <= 0:
        raise DocumentRulesError("limits.max_source_chars должен быть положительным целым")
    if not isinstance(max_upload_bytes, int) or max_upload_bytes <= 0:
        raise DocumentRulesError("limits.max_upload_bytes должен быть положительным целым")

    record_fields = data["record_fields"]
    if not isinstance(record_fields, list) or not record_fields:
        raise DocumentRulesError("record_fields должен быть непустым массивом")
    seen_keys: set[str] = set()
    for index, item in enumerate(record_fields):
        if not isinstance(item, dict):
            raise DocumentRulesError(f"record_fields[{index}] должен быть объектом")
        key = _require_str(item.get("key"), ctx=f"record_fields[{index}].key")
        _require_str(item.get("label"), ctx=f"record_fields[{index}].label")
        _require_str(item.get("type"), ctx=f"record_fields[{index}].type")
        if key in seen_keys:
            raise DocumentRulesError(f"Дублирующийся ключ record_fields: {key}")
        seen_keys.add(key)
        if item.get("required") is True and not isinstance(item.get("label"), str):
            raise DocumentRulesError(f"record_fields[{index}] некорректен")
        # Для select-полей options должен быть массивом строк.
        if item.get("type") == "select":
            options = item.get("options")
            if not isinstance(options, list) or not all(isinstance(opt, str) for opt in options):
                raise DocumentRulesError(
                    f"record_fields[{index}].options должен быть массивом строк"
                )

    if (
        seen_keys != set(RECORD_KEYS_ORDER)
        or [str(item["key"]) for item in record_fields] != RECORD_KEYS_ORDER
    ):
        raise DocumentRulesError(
            "record_fields не совпадает с ожидаемым контрактом записи (ключи/порядок)"
        )

    templates = data["templates"]
    if not isinstance(templates, list) or not templates:
        raise DocumentRulesError("templates должен быть непустым массивом")
    if len(templates) != 5:
        raise DocumentRulesError("templates должен содержать ровно 5 форм")
    seen_template_ids: set[str] = set()
    for t_index, template in enumerate(templates):
        if not isinstance(template, dict):
            raise DocumentRulesError(f"templates[{t_index}] должен быть объектом")
        t_id = _require_str(template.get("id"), ctx=f"templates[{t_index}].id")
        if t_id in seen_template_ids:
            raise DocumentRulesError(f"Дублирующийся id шаблона: {t_id}")
        seen_template_ids.add(t_id)
        _require_str(template.get("code"), ctx=f"templates[{t_index}].code")
        _require_str(template.get("title"), ctx=f"templates[{t_index}].title")
        _require_str(template.get("note"), ctx=f"templates[{t_index}].note")
        fields = template.get("fields")
        if not isinstance(fields, list) or not fields:
            raise DocumentRulesError(f"templates[{t_index}].fields должен быть непустым массивом")
        seen_field_keys: set[str] = set()
        for f_index, field in enumerate(fields):
            if not isinstance(field, dict):
                raise DocumentRulesError(
                    f"templates[{t_index}].fields[{f_index}] должен быть объектом"
                )
            f_key = _require_str(
                field.get("key"), ctx=f"templates[{t_index}].fields[{f_index}].key"
            )
            if f_key in seen_field_keys:
                raise DocumentRulesError(f"Дублирующийся ключ поля {f_key} в шаблоне {t_id}")
            seen_field_keys.add(f_key)
            _require_str(field.get("label"), ctx=f"templates[{t_index}].fields[{f_index}].label")
            source = field.get("source")
            if source is not None and not isinstance(source, str):
                raise DocumentRulesError(
                    f"templates[{t_index}].fields[{f_index}].source должен быть строкой"
                )
            transform = field.get("transform")
            if transform is not None and not isinstance(transform, str):
                raise DocumentRulesError(
                    f"templates[{t_index}].fields[{f_index}].transform должен быть строкой"
                )
            if transform not in (None, "", "date_ru", "year_ru", "join_series_dose"):
                raise DocumentRulesError(
                    f"templates[{t_index}].fields[{f_index}].transform неизвестен"
                )
            if "fixed_status" in field:
                fixed_status = field.get("fixed_status")
                if fixed_status not in (None, "requires_verification", "filled"):
                    raise DocumentRulesError(
                        f"templates[{t_index}].fields[{f_index}].fixed_status некорректен"
                    )

    return data


@lru_cache(maxsize=1)
def load_document_rules(*, rules_path: str | None = None) -> dict[str, Any]:
    """Загружает и валидирует правила документного пайплайна."""
    path = Path(rules_path) if rules_path is not None else RULES_PATH
    raw = _read_json(path)
    return _validate_rules_shape(raw)


def clear_document_rules_cache() -> None:
    """Сбрасывает кэш правил (для тестов)."""
    load_document_rules.cache_clear()


def get_record_field_labels(rules: dict[str, Any]) -> dict[str, str]:
    """Возвращает отображение key -> label для полей записи."""
    labels: dict[str, str] = {}
    for item in rules["record_fields"]:
        if isinstance(item, dict):
            key = item.get("key")
            label = item.get("label")
            if isinstance(key, str) and isinstance(label, str):
                labels[key] = label
    return labels


def get_required_record_labels(rules: dict[str, Any]) -> list[str]:
    """Список label обязательных полей записи в порядке правил."""
    result: list[str] = []
    for item in rules["record_fields"]:
        if isinstance(item, dict) and item.get("required") is True:
            label = item.get("label")
            if isinstance(label, str):
                result.append(label)
    return result


def get_limits(rules: dict[str, Any]) -> tuple[int, int]:
    """Возвращает (max_source_chars, max_upload_bytes)."""
    limits = rules["limits"]
    assert isinstance(limits, dict)
    return int(limits["max_source_chars"]), int(limits["max_upload_bytes"])


def datetime_from_iso(value: str) -> datetime:
    return datetime.strptime(value, "%Y-%m-%d")


def _iso_to_ru(value: str) -> str | None:
    """Преобразует ISO YYYY-MM-DD в DD.MM.YYYY."""
    normalized = normalize_event_date(value)
    if len(normalized) != 10:
        return None
    try:
        parsed = datetime_from_iso(normalized)
    except ValueError:
        return None
    return parsed.strftime("%d.%m.%Y")


def _iso_to_year_ru(value: str) -> str | None:
    normalized = normalize_event_date(value)
    if len(normalized) != 10:
        return None
    try:
        parsed = datetime_from_iso(normalized)
    except ValueError:
        return None
    return f"{parsed.year} г."


def _join_series_dose(record: dict[str, str]) -> str:
    raw_series = record.get("series", "")
    raw_dose = record.get("dose", "")
    series = (
        raw_series.strip()
        if isinstance(raw_series, str)
        else ("" if raw_series is None else str(raw_series).strip())
    )
    dose = (
        raw_dose.strip()
        if isinstance(raw_dose, str)
        else ("" if raw_dose is None else str(raw_dose).strip())
    )
    parts = [part for part in (series, dose) if part]
    return " / ".join(parts)


def build_draft_forms(
    record: dict[str, str], *, rules: dict[str, Any] | None = None
) -> list[dict[str, Any]]:
    """Детерминированно строит черновики 5 форм из нормализованной записи.

    Возвращает список dict-ов, готовых для сохранения в JSON и валидации схемами ответа.
    Никаких автоподписей/автоподтверждений: reviewed=False, human_checked=False.
    """
    active_rules = rules or load_document_rules()
    labels = get_record_field_labels(active_rules)
    forms: list[dict[str, Any]] = []

    for template in active_rules["templates"]:
        if not isinstance(template, dict):
            continue
        template_fields = template.get("fields")
        if not isinstance(template_fields, list):
            continue
        built_fields: list[dict[str, Any]] = []
        for field in template_fields:
            if not isinstance(field, dict):
                continue
            field_key = str(field.get("key", ""))
            field_label = str(field.get("label", ""))
            required = bool(field.get("required", False))
            fixed_value = field.get("fixed_value")
            has_fixed = "fixed_value" in field
            source = field.get("source")
            transform = field.get("transform")

            value = ""
            status = "requires_verification"
            source_note = "Не указано в записи — заполняет и проверяет специалист"

            if has_fixed:
                value = str(fixed_value) if fixed_value is not None else ""
                fixed_status = field.get("fixed_status")
                if fixed_status == "requires_verification" or not value.strip():
                    status = "requires_verification"
                    source_note = "Фиксированная учебная отметка; ТРЕБУЕТ ПРОВЕРКИ"
                else:
                    status = "filled"
                    source_note = "Фиксированное учебное значение"
            elif transform == "join_series_dose":
                joined = _join_series_dose(record)
                if not joined:
                    value = ""
                    status = "requires_verification"
                    source_note = "Не указано в записи — заполняет и проверяет специалист"
                else:
                    value = joined
                    status = "filled"
                    source_note = (
                        "Заполнено из записи: «Серия / партия (учебно)» + "
                        "«Доза / количество (условно, без клинической рекомендации)»"
                    )
            else:
                source_key = source if isinstance(source, str) else ""
                raw_source_value = record.get(source_key, "") if source_key else ""
                if raw_source_value is None:
                    raw_source_value = ""
                raw_value = (
                    raw_source_value.strip()
                    if isinstance(raw_source_value, str)
                    else str(raw_source_value).strip()
                )
                if not source_key or not raw_value:
                    value = ""
                    status = "requires_verification"
                    source_note = "Не указано в записи — заполняет и проверяет специалист"
                else:
                    source_label = labels.get(source_key, source_key)
                    if transform == "date_ru":
                        converted = _iso_to_ru(raw_value)
                        if converted is None:
                            value = raw_value
                            status = "requires_verification"
                            source_note = "Не удалось преобразовать поле — ТРЕБУЕТ ПРОВЕРКИ"
                        else:
                            value = converted
                            status = "filled"
                            source_note = (
                                f"Заполнено из записи: «{source_label}»; "
                                "преобразование автоматическое"
                            )
                    elif transform == "year_ru":
                        converted_year = _iso_to_year_ru(raw_value)
                        if converted_year is None:
                            value = raw_value
                            status = "requires_verification"
                            source_note = "Не удалось преобразовать поле — ТРЕБУЕТ ПРОВЕРКИ"
                        else:
                            value = converted_year
                            status = "filled"
                            source_note = (
                                f"Заполнено из записи: «{source_label}»; "
                                "преобразование автоматическое"
                            )
                    elif transform is None or transform == "":
                        value = raw_value
                        status = "filled"
                        source_note = f"Заполнено из записи: «{source_label}»"
                    else:
                        # Неизвестная трансформация — не угадываем.
                        value = raw_value
                        status = "requires_verification"
                        source_note = "Не удалось преобразовать поле — ТРЕБУЕТ ПРОВЕРКИ"

            built_fields.append(
                {
                    "key": field_key,
                    "label": field_label,
                    "value": value,
                    "status": status,
                    "source_note": source_note,
                    "required": required,
                    "human_checked": False,
                    "comment": "",
                }
            )

        forms.append(
            {
                "id": str(template.get("id", "")),
                "code": str(template.get("code", "")),
                "title": str(template.get("title", "")),
                "note": str(template.get("note", "")),
                "reviewed": False,
                "fields": built_fields,
            }
        )

    return forms
