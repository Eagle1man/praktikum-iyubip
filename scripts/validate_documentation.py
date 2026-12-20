#!/usr/bin/env python3
r"""Проверка учебного контента модуля «Автоматизация документации» (Слой 5).

Контракт: content/documentation/SCHEMA.md.
Также проверяет backend-схемы и инварианты, чтобы документация совпадала с тем,
что реально отдаёт GET /api/documentation, и с pipeline_rules.json.

Запуск из корня репозитория:
  backend\.venv\Scripts\python.exe scripts\validate_documentation.py
"""
from __future__ import annotations

import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = ROOT / "backend"
DOC_DIR = ROOT / "content" / "documentation"

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

try:
    from app.services.documentation_store import DocumentationContentError, load_documentation
except Exception as exc:  # pragma: no cover - ловит запуск не из backend-окружения
    print(f"[FAIL] Не удалось импортировать backend-загрузчик: {exc}")
    print("       Запускайте через backend\\.venv\\Scripts\\python.exe")
    sys.exit(2)

try:
    from app.services.document_rules import (
        DocumentRulesError,
        clear_document_rules_cache,
        load_document_rules,
    )
except Exception as exc:  # pragma: no cover - ловит незавершённую параллельную работу
    print(f"[FAIL] Не удалось импортировать backend-валидатор правил: {exc}")
    print("       Запускайте через backend\\.venv\\Scripts\\python.exe")
    sys.exit(2)

EXPECTED_PIPELINE_CODES = ("112/у", "156/у-93", "064/у")
ALLOWED_FIELD_TYPES = {"text", "date", "select"}
ALLOWED_TRANSFORMS = {None, "date_ru", "year_ru", "join_series_dose"}
ALLOWED_FIXED_STATUS = {None, "requires_verification"}
KEY_RE = re.compile(r"^[a-z0-9_]+$")


def check_utf8_without_bom(path: Path) -> str | None:
    raw = path.read_bytes()
    if raw.startswith(b"\xef\xbb\xbf"):
        return f"{path.name}: файл сохранён с BOM (нужен UTF-8 без BOM)"
    try:
        raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        return f"{path.name}: не UTF-8 ({exc})"
    return None


def _format_bytes(value: int) -> str:
    mib = 1024 * 1024
    if value % mib == 0:
        return f"{value // mib} МиБ"
    kib = 1024
    if value % kib == 0:
        return f"{value // kib} КиБ"
    return f"{value} Б"


def _normalize_code(value: str) -> str:
    return " ".join(value.strip().lower().split())


def validate_pipeline_rules(rules: dict[str, object], *, overview_codes: list[str]) -> list[str]:
    errors: list[str] = []

    schema_version = rules.get("schema_version")
    if schema_version != 1:
        errors.append(f"pipeline_rules.json: schema_version должен быть 1, получено: {schema_version!r}")

    disclaimer = rules.get("disclaimer")
    if not isinstance(disclaimer, str) or not disclaimer.strip():
        errors.append("pipeline_rules.json: disclaimer должен быть непустой строкой")
    else:
        if "Не медицинское изделие" not in disclaimer:
            errors.append("pipeline_rules.json: disclaimer должен содержать «Не медицинское изделие»")
        if "ТРЕБУЕТ ПРОВЕРКИ" not in disclaimer:
            errors.append("pipeline_rules.json: disclaimer должен содержать «ТРЕБУЕТ ПРОВЕРКИ»")

    limits = rules.get("limits")
    if not isinstance(limits, dict):
        errors.append("pipeline_rules.json: limits должен быть объектом")
    else:
        for name in ("max_source_chars", "max_upload_bytes"):
            value = limits.get(name)
            if not isinstance(value, int) or isinstance(value, bool) or value <= 0 or value > 10_000_000:
                errors.append(
                    f"pipeline_rules.json: limits.{name} должен быть целым > 0 и ≤ 10000000, получено: {value!r}"
                )

    record_fields = rules.get("record_fields")
    record_keys: list[str] = []
    if not isinstance(record_fields, list) or not record_fields:
        errors.append("pipeline_rules.json: record_fields должен быть непустым массивом")
        record_fields = []
    else:
        if len(record_fields) < 5:
            errors.append(f"pipeline_rules.json: record_fields должен содержать не меньше 5 полей, получено: {len(record_fields)}")
        seen_keys: set[str] = set()
        required_keys: set[str] = set()
        for index, item in enumerate(record_fields):
            ctx = f"record_fields[{index}]"
            if not isinstance(item, dict):
                errors.append(f"pipeline_rules.json: {ctx} должен быть объектом")
                continue
            key = item.get("key")
            if not isinstance(key, str) or not key.strip():
                errors.append(f"pipeline_rules.json: {ctx}.key должен быть непустой строкой")
                continue
            if not KEY_RE.fullmatch(key):
                errors.append(f"pipeline_rules.json: {ctx}.key должен соответствовать ^[a-z0-9_]+$: {key!r}")
            if key in seen_keys:
                errors.append(f"pipeline_rules.json: дублирующийся ключ record_fields: {key}")
            seen_keys.add(key)
            record_keys.append(key)

            label = item.get("label")
            if not isinstance(label, str) or not label.strip():
                errors.append(f"pipeline_rules.json: {ctx}.label должен быть непустой строкой")

            field_type = item.get("type")
            if field_type not in ALLOWED_FIELD_TYPES:
                errors.append(f"pipeline_rules.json: {ctx}.type недопустим: {field_type!r}")

            if item.get("required") is True:
                required_keys.add(key)

            if field_type == "select":
                options = item.get("options")
                if not isinstance(options, list) or not options or not all(isinstance(opt, str) for opt in options):
                    errors.append(f"pipeline_rules.json: {ctx}.options для select должен быть непустым списком строк")
                elif not any(opt.strip() for opt in options):
                    errors.append(f"pipeline_rules.json: {ctx}.options для select должен содержать хотя бы одно непустое значение")

        for required_key in ("event_date", "patient_label", "event_type", "vaccine_name", "specialist"):
            if required_key not in required_keys:
                errors.append(
                    f"pipeline_rules.json: обязательное поле записи (required=true) отсутствует или не required: {required_key}"
                )

    record_key_set = set(record_keys)

    templates = rules.get("templates")
    template_codes: list[str] = []
    if not isinstance(templates, list) or not templates:
        errors.append("pipeline_rules.json: templates должен быть непустым массивом")
        templates = []
    else:
        if len(templates) != 5:
            errors.append(f"pipeline_rules.json: templates должен содержать ровно 5 шаблонов, получено: {len(templates)}")
        seen_template_ids: set[str] = set()
        seen_template_codes: set[str] = set()
        for t_index, template in enumerate(templates):
            ctx = f"templates[{t_index}]"
            if not isinstance(template, dict):
                errors.append(f"pipeline_rules.json: {ctx} должен быть объектом")
                continue
            t_id = template.get("id")
            if not isinstance(t_id, str) or not t_id.strip():
                errors.append(f"pipeline_rules.json: {ctx}.id должен быть непустой строкой")
            elif t_id in seen_template_ids:
                errors.append(f"pipeline_rules.json: дублирующийся id шаблона: {t_id}")
            else:
                seen_template_ids.add(t_id)

            code = template.get("code")
            if not isinstance(code, str) or not code.strip():
                errors.append(f"pipeline_rules.json: {ctx}.code должен быть непустой строкой")
            elif code in seen_template_codes:
                errors.append(f"pipeline_rules.json: дублирующийся code шаблона: {code}")
            else:
                seen_template_codes.add(code)
                template_codes.append(code)

            for name in ("title", "note"):
                value = template.get(name)
                if not isinstance(value, str) or not value.strip():
                    errors.append(f"pipeline_rules.json: {ctx}.{name} должен быть непустой строкой")

            fields = template.get("fields")
            if not isinstance(fields, list) or not fields:
                errors.append(f"pipeline_rules.json: {ctx}.fields должен быть непустым массивом")
                continue

            seen_field_keys: set[str] = set()
            for f_index, field in enumerate(fields):
                fctx = f"{ctx}.fields[{f_index}]"
                if not isinstance(field, dict):
                    errors.append(f"pipeline_rules.json: {fctx} должен быть объектом")
                    continue
                f_key = field.get("key")
                if not isinstance(f_key, str) or not f_key.strip():
                    errors.append(f"pipeline_rules.json: {fctx}.key должен быть непустой строкой")
                elif f_key in seen_field_keys:
                    errors.append(f"pipeline_rules.json: дублирующийся ключ поля {f_key!r} в шаблоне {t_id!r}")
                else:
                    seen_field_keys.add(f_key)

                label = field.get("label")
                if not isinstance(label, str) or not label.strip():
                    errors.append(f"pipeline_rules.json: {fctx}.label должен быть непустой строкой")

                has_fixed = "fixed_value" in field
                source = field.get("source")
                transform = field.get("transform")
                fixed_status = field.get("fixed_status")

                if transform not in ALLOWED_TRANSFORMS:
                    errors.append(f"pipeline_rules.json: {fctx}.transform недопустим: {transform!r}")
                if fixed_status not in ALLOWED_FIXED_STATUS:
                    errors.append(f"pipeline_rules.json: {fctx}.fixed_status недопустим: {fixed_status!r}")
                if "source_note" in field:
                    errors.append(f"pipeline_rules.json: {fctx}.source_note не должен задаваться в правилах (генерируется кодом)")

                if has_fixed:
                    fixed_value = field.get("fixed_value")
                    if not isinstance(fixed_value, str) or not fixed_value.strip():
                        errors.append(f"pipeline_rules.json: {fctx}.fixed_value должен быть непустой строкой")
                    if "source" in field and source not in (None, ""):
                        errors.append(f"pipeline_rules.json: {fctx} не должен одновременно задавать source и fixed_value")
                    if transform not in (None, ""):
                        errors.append(f"pipeline_rules.json: {fctx} с fixed_value не должен задавать transform")
                else:
                    if source is None:
                        errors.append(f"pipeline_rules.json: {fctx} должен задавать source или fixed_value")
                    elif not isinstance(source, str):
                        errors.append(f"pipeline_rules.json: {fctx}.source должен быть строкой")
                    else:
                        if source == "":
                            # Пустой source допустим: поле заполняет специалист.
                            pass
                        elif source == "series+dose":
                            if transform != "join_series_dose":
                                errors.append(
                                    f"pipeline_rules.json: {fctx}.source='series+dose' требует transform='join_series_dose'"
                                )
                        elif source not in record_key_set:
                            errors.append(
                                f"pipeline_rules.json: {fctx}.source ссылается на неизвестное поле записи: {source!r}"
                            )

                        if transform == "join_series_dose" and source != "series+dose":
                            errors.append(
                                f"pipeline_rules.json: {fctx}.transform='join_series_dose' допустим только для source='series+dose'"
                            )

    # Соответствие кодов конвейера в principles.json кодам шаблонов pipeline_rules.json.
    overview_norm = [_normalize_code(code) for code in overview_codes]
    template_norm = [_normalize_code(code) for code in template_codes]
    if overview_codes and template_codes and overview_norm != template_norm:
        errors.append(
            "pipeline_rules.json: коды шаблонов не совпадают с principles.pipeline.forms: "
            f"principles={overview_codes!r}, pipeline_rules={template_codes!r}"
        )

    # Блок чат-ассистента: подсказки и границы каталога форм.
    chat = rules.get("chat")
    if not isinstance(chat, dict):
        errors.append("pipeline_rules.json: chat должен быть объектом (ассистент рабочего стола)")
    else:
        for name in ("assistant_title", "intro", "rules_note", "input_placeholder", "catalog_note"):
            value = chat.get(name)
            if not isinstance(value, str) or not value.strip():
                errors.append(f"pipeline_rules.json: chat.{name} должен быть непустой строкой")
        catalog_note = chat.get("catalog_note")
        if isinstance(catalog_note, str) and "ТРЕБУЕТ ПРОВЕРКИ" not in catalog_note:
            errors.append("pipeline_rules.json: chat.catalog_note должен содержать маркер <ТРЕБУЕТ ПРОВЕРКИ>")
        quick_prompts = chat.get("quick_prompts")
        if not isinstance(quick_prompts, list) or len(quick_prompts) < 2:
            errors.append("pipeline_rules.json: chat.quick_prompts должен содержать минимум 2 быстрых запроса")
        else:
            for index, item in enumerate(quick_prompts):
                if not isinstance(item, dict):
                    errors.append(f"pipeline_rules.json: chat.quick_prompts[{index}] должен быть объектом")
                    continue
                for name in ("label", "text"):
                    value = item.get(name)
                    if not isinstance(value, str) or not value.strip():
                        errors.append(
                            f"pipeline_rules.json: chat.quick_prompts[{index}].{name} должен быть непустой строкой"
                        )
        unsupported_codes = chat.get("unsupported_form_codes")
        if not isinstance(unsupported_codes, list) or not unsupported_codes or not all(
            isinstance(code, str) and code.strip() for code in unsupported_codes
        ):
            errors.append("pipeline_rules.json: chat.unsupported_form_codes должен быть непустым списком строк")

    return errors


def main() -> int:
    errors: list[str] = []
    if not DOC_DIR.exists():
        print(f"[FAIL] Нет папки контента: {DOC_DIR}")
        return 1

    json_files = sorted(DOC_DIR.rglob("*.json"))
    if not json_files:
        print(f"[FAIL] В {DOC_DIR} нет JSON-файлов")
        return 1
    for path in json_files:
        problem = check_utf8_without_bom(path)
        if problem:
            errors.append(problem)

    try:
        payload = load_documentation()
    except DocumentationContentError as exc:
        print(f"[FAIL] Контент не прошёл проверку: {exc}")
        return 1

    clear_document_rules_cache()
    try:
        rules = load_document_rules()
    except DocumentRulesError as exc:
        print(f"[FAIL] pipeline_rules.json не прошёл проверку: {exc}")
        return 1
    except Exception as exc:
        print(f"[FAIL] Не удалось проверить pipeline_rules.json: {exc}")
        return 1

    for form in payload.forms:
        if "ТРЕБУЕТ ПРОВЕРКИ" not in form.source_note:
            errors.append(f"Форма {form.id}: source_note без пометки «ТРЕБУЕТ ПРОВЕРКИ»")

    pipeline = payload.overview.pipeline
    codes = " | ".join(item.code for item in pipeline.forms)
    for expected in EXPECTED_PIPELINE_CODES:
        if expected not in codes:
            errors.append(f"pipeline.forms: нет ожидаемой формы {expected}")
    if "МИБП" not in codes.upper():
        errors.append("pipeline.forms: нет журнала МИБП")
    if "5" not in codes:
        errors.append("pipeline.forms: нет формы № 5")

    overview_codes = [item.code for item in pipeline.forms]
    errors.extend(validate_pipeline_rules(rules, overview_codes=overview_codes))

    by_setting = Counter(form.setting for form in payload.forms)
    by_class = Counter(form.document_class for form in payload.forms)
    print(f"Принципы: schema_version={payload.overview.schema_version}, "
          f"классов={len(payload.overview.classes)}, слоёв={len(payload.overview.layers)}, "
          f"стек={len(payload.overview.stack)} кандидатов (все не подключены)")
    print(f"Форм: {len(payload.forms)} (уникальных id: {len({f.id for f in payload.forms})})")
    print(f"По классам: {dict(sorted(by_class.items()))}")
    print(f"По типам: {dict(sorted(by_setting.items()))}")

    templates = rules.get("templates", [])
    record_fields = rules.get("record_fields", [])
    limits = rules.get("limits", {}) if isinstance(rules.get("limits"), dict) else {}
    transforms: set[str] = set()
    if isinstance(templates, list):
        for template in templates:
            if not isinstance(template, dict):
                continue
            for field in template.get("fields", []):
                if isinstance(field, dict):
                    transform = field.get("transform")
                    if isinstance(transform, str) and transform:
                        transforms.add(transform)
    transforms_text = "/".join(sorted(transforms)) if transforms else "нет"
    max_source_chars = limits.get("max_source_chars")
    max_upload_bytes = limits.get("max_upload_bytes")
    limits_text = "не заданы"
    if isinstance(max_source_chars, int) and isinstance(max_upload_bytes, int):
        limits_text = f"{_format_bytes(max_upload_bytes)}/{max_source_chars} символов"
    templates_count = len(templates) if isinstance(templates, list) else 0
    record_fields_count = len(record_fields) if isinstance(record_fields, list) else 0
    print(
        f"Правила конвейера: templates={templates_count}, record_fields={record_fields_count}, "
        f"transforms={transforms_text}, лимиты={limits_text}"
    )
    print("pipeline_rules.json проверен")

    if errors:
        for item in errors:
            print(f"[FAIL] {item}")
        print(f"Ошибок: {len(errors)}")
        return 1
    print("Статус: PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
