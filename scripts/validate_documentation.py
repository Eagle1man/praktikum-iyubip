#!/usr/bin/env python3
r"""Проверка учебного контента модуля «Автоматизация медицинской документации» (Слой 5).

Контракт: content/documentation/SCHEMA.md.
Скрипт использует backend-схемы и загрузчик, чтобы проверка совпадала с тем,
что реально отдаёт GET /api/documentation.

Запуск из корня репозитория:
  backend\.venv\Scripts\python.exe scripts\validate_documentation.py
"""
from __future__ import annotations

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
except Exception as exc:  # pragma: no cover - защита от запуска не тем интерпретатором
    print(f"[FAIL] Не удалось импортировать backend-загрузчик: {exc}")
    print("       Запускайте через backend\\.venv\\Scripts\\python.exe")
    sys.exit(2)

EXPECTED_PIPELINE_CODES = ("112/у", "156/у-93", "064/у")


def check_utf8_without_bom(path: Path) -> str | None:
    raw = path.read_bytes()
    if raw.startswith(b"\xef\xbb\xbf"):
        return f"{path.name}: файл сохранён с BOM (нужен UTF-8 без BOM)"
    try:
        raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        return f"{path.name}: не UTF-8 ({exc})"
    return None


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

    by_setting = Counter(form.setting for form in payload.forms)
    by_class = Counter(form.document_class for form in payload.forms)
    print(f"Принципы: schema_version={payload.overview.schema_version}, "
          f"классов={len(payload.overview.classes)}, слоёв={len(payload.overview.layers)}, "
          f"стек={len(payload.overview.stack)} кандидатов (все не подключены)")
    print(f"Форм: {len(payload.forms)} (уникальных id: {len({f.id for f in payload.forms})})")
    print(f"По классам: {dict(sorted(by_class.items()))}")
    print(f"По типам: {dict(sorted(by_setting.items()))}")

    if errors:
        for item in errors:
            print(f"[FAIL] {item}")
        print(f"Ошибок: {len(errors)}")
        return 1
    print("Статус: PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
