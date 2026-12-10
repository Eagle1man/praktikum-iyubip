#!/usr/bin/env python3
r"""Валидация канонического контента кейсов.

Читает content/cases/*.json, валидирует через Pydantic CaseDetail.
Запуск из корня репозитория:
  backend\.venv\Scripts\python.exe scripts\validate_content.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
CASES_DIR = ROOT / "content" / "cases"

# Делаем доступным пакет backend/app (CaseDetail).
BACKEND_DIR = ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

try:
    from app.models.schemas import CaseDetail
except Exception as exc:  # pragma: no cover - диагностический путь
    print(f"[FAIL] Не удалось импортировать CaseDetail: {exc}")
    print("       Запускайте скрипт интерпретатором backend\\.venv\\Scripts\\python.exe")
    sys.exit(2)


def load_json(path: Path) -> tuple[Any | None, str | None]:
    try:
        text = path.read_text(encoding="utf-8")
    except Exception as exc:
        return None, f"не удалось прочитать файл: {exc}"
    try:
        return json.loads(text), None
    except Exception as exc:
        return None, f"невалидный JSON: {exc}"


def is_non_empty_string(value: Any) -> bool:
    return isinstance(value, str) and value.strip() != ""


def validate_case(path: Path, data: Any) -> list[str]:
    errors: list[str] = []
    if not isinstance(data, dict):
        return ["корень JSON должен быть объектом"]

    # Pydantic-схема (канон).
    try:
        CaseDetail.model_validate(data)
    except Exception as exc:
        errors.append(f"схема CaseDetail: {exc}")

    case_id = data.get("case_id")
    if not is_non_empty_string(case_id):
        errors.append("case_id: отсутствует или пустой")

    for key in ("case_id", "title", "specialty", "difficulty", "short_description"):
        val = data.get(key)
        if key in data and not is_non_empty_string(val):
            errors.append(f"{key}: пустая строка")

    goals = data.get("learning_goals")
    if isinstance(goals, list):
        if not goals:
            errors.append("learning_goals: пустой список")
        for i, g in enumerate(goals):
            if not is_non_empty_string(g):
                errors.append(f"learning_goals[{i}]: пустая строка")

    actions = data.get("actions")
    if isinstance(actions, list):
        seen_actions: set[str] = set()
        for i, a in enumerate(actions):
            if not isinstance(a, dict):
                errors.append(f"actions[{i}]: должен быть объектом")
                continue
            aid = a.get("action_id")
            if not is_non_empty_string(aid):
                errors.append(f"actions[{i}].action_id: отсутствует или пустой")
            else:
                if aid in seen_actions:
                    errors.append(f"actions[].action_id: дубликат {aid!r}")
                seen_actions.add(aid)
            for field in ("label", "description"):
                if not is_non_empty_string(a.get(field)):
                    errors.append(f"actions[{i}].{field}: отсутствует или пустой")

    checklist = data.get("checklist")
    if isinstance(checklist, list):
        seen_cl: set[str] = set()
        for i, item in enumerate(checklist):
            if not isinstance(item, dict):
                errors.append(f"checklist[{i}]: должен быть объектом")
                continue
            cid = item.get("id")
            if not is_non_empty_string(cid):
                errors.append(f"checklist[{i}].id: отсутствует или пустой")
            else:
                if cid in seen_cl:
                    errors.append(f"checklist[].id: дубликат {cid!r}")
                seen_cl.add(cid)
            if not is_non_empty_string(item.get("criterion")):
                errors.append(f"checklist[{i}].criterion: отсутствует или пустой")
            mp = item.get("max_points")
            if not isinstance(mp, int) or isinstance(mp, bool) or mp < 1:
                errors.append(
                    f"checklist[{i}].max_points: должно быть целым >= 1, получено {mp!r}"
                )

    red_flags = data.get("red_flags")
    if isinstance(red_flags, list):
        seen_rf: set[str] = set()
        for i, rf in enumerate(red_flags):
            if not isinstance(rf, dict):
                errors.append(f"red_flags[{i}]: должен быть объектом")
                continue
            rid = rf.get("id")
            if not is_non_empty_string(rid):
                errors.append(f"red_flags[{i}].id: отсутствует или пустой")
            else:
                if rid in seen_rf:
                    errors.append(f"red_flags[].id: дубликат {rid!r}")
                seen_rf.add(rid)
            for field in ("trigger", "description"):
                if not is_non_empty_string(rf.get(field)):
                    errors.append(f"red_flags[{i}].{field}: отсутствует или пустой")

    patient = data.get("patient_card")
    if isinstance(patient, dict):
        for field in ("name", "age", "sex", "setting", "complaint"):
            val = patient.get(field)
            if val is None or (isinstance(val, str) and not val.strip()):
                errors.append(f"patient_card.{field}: отсутствует или пустой")
        vitals = patient.get("vitals_on_arrival")
        if vitals is not None and not isinstance(vitals, dict):
            errors.append("patient_card.vitals_on_arrival: должен быть объектом")
        elif isinstance(vitals, dict):
            for k, v in vitals.items():
                if not is_non_empty_string(k) or not isinstance(v, str) or not v.strip():
                    errors.append(
                        f"patient_card.vitals_on_arrival[{k!r}]: ключ/значение должны быть непустыми строками"
                    )

    hints = data.get("tutor_hints")
    if isinstance(hints, list):
        for i, h in enumerate(hints):
            if not is_non_empty_string(h):
                errors.append(f"tutor_hints[{i}]: пустая строка")

    return errors


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")

    if not CASES_DIR.exists():
        print(f"[FAIL] Каталог не найден: {CASES_DIR}")
        return 1

    case_files = sorted(p for p in CASES_DIR.iterdir() if p.is_file() and p.suffix == ".json")
    if not case_files:
        print(f"[FAIL] В {CASES_DIR} нет JSON-файлов кейсов")
        return 1

    print("=== Валидация контента кейсов ===")
    print(f"Корень: {ROOT}")
    print(f"Файлов кейсов: {len(case_files)}")
    print()

    total_errors = 0
    seen_case_ids: dict[str, str] = {}
    ok_count = 0

    for path in case_files:
        rel = f"content/cases/{path.name}"
        data, load_error = load_json(path)
        errors: list[str] = []
        if load_error:
            errors.append(load_error)
        else:
            errors.extend(validate_case(path, data))
            if isinstance(data, dict):
                cid = data.get("case_id")
                if is_non_empty_string(cid):
                    other = seen_case_ids.get(cid)
                    if other:
                        errors.append(f"case_id {cid!r} дублируется (уже есть в {other})")
                    else:
                        seen_case_ids[cid] = rel

        if errors:
            print(f"[FAIL] {rel}")
            for err in errors:
                print(f"  - {err}")
            total_errors += len(errors)
        else:
            cid = data.get("case_id") if isinstance(data, dict) else "?"
            title = data.get("title") if isinstance(data, dict) else "?"
            rv = data.get("requires_verification") if isinstance(data, dict) else None
            print(f"[OK]   {rel}  (case_id={cid}, requires_verification={rv}, title={title})")
            ok_count += 1

    print()
    print("=== Сводка ===")
    print(f"Кейсов проверено: {len(case_files)}")
    print(f"OK: {ok_count}")
    print(f"Ошибок: {total_errors}")
    if total_errors:
        print("Статус: FAIL")
        return 1
    print("Статус: PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
