#!/usr/bin/env python3
"""Воспроизводимая миграция контента кейсов из skeleton-формата в канонический.

Назначение: документирует преобразование старого формата (id/level/briefing/
patient/script_hints + отдельный checklist) в канонический CaseDetail.

Запуск из корня репозитория:
  python scripts/migrate_content.py --check
  python scripts/migrate_content.py --write [--out-dir DIR]

По умолчанию читает:
  - content/cases/*.json
  - content/checklists/*.json (если каталог есть)
Пишет (в --write) в --out-dir (по умолчанию: content/cases).

Ничего не выдумывает: отсутствующие обязательные поля заполняются строкой
"ТРЕБУЕТ ПРОВЕРКИ", а кейс помечается requires_verification: true.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CASES_DIR = ROOT / "content" / "cases"
DEFAULT_CHECKLISTS_DIR = ROOT / "content" / "checklists"
PLACEHOLDER = "ТРЕБУЕТ ПРОВЕРКИ"


def load_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def dump_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


def is_non_empty_str(value: Any) -> bool:
    return isinstance(value, str) and value.strip() != ""


def detect_format(data: dict[str, Any]) -> str:
    if "case_id" in data and "patient_card" in data and "difficulty" in data:
        return "canonical"
    if "id" in data and ("level" in data or "patient" in data or "briefing" in data):
        return "skeleton"
    return "unknown"


def find_checklist(case_id: str, checklists_dir: Path) -> dict[str, Any] | None:
    if not checklists_dir.exists():
        return None
    candidate = checklists_dir / f"{case_id}.checklist.json"
    if candidate.exists():
        data = load_json(candidate)
        return data if isinstance(data, dict) else None
    for p in sorted(checklists_dir.glob("*.json")):
        try:
            data = load_json(p)
        except Exception:
            continue
        if isinstance(data, dict) and data.get("case_id") == case_id:
            return data
    return None


def migrate_skeleton(case: dict[str, Any], checklist_doc: dict[str, Any] | None) -> tuple[dict[str, Any], list[str]]:
    """Преобразует skeleton-кейс в канонический CaseDetail. Возвращает (data, notes)."""
    notes: list[str] = []
    out: dict[str, Any] = {}

    case_id = case.get("id") or case.get("case_id") or PLACEHOLDER
    out["case_id"] = case_id
    if out["case_id"] == PLACEHOLDER:
        notes.append("case_id отсутствовал — поставлен placeholder")

    out["title"] = case.get("title") or PLACEHOLDER
    out["specialty"] = case.get("specialty") or PLACEHOLDER
    out["difficulty"] = case.get("difficulty") or case.get("level") or PLACEHOLDER
    out["duration_min"] = case.get("duration_min") if isinstance(case.get("duration_min"), int) else 0
    if out["duration_min"] <= 0:
        out["duration_min"] = 1
        notes.append("duration_min отсутствовал/некорректен — поставлен 1 (ТРЕБУЕТ ПРОВЕРКИ)")
        out["requires_verification"] = True

    out["short_description"] = case.get("short_description") or case.get("briefing") or PLACEHOLDER

    src_patient = case.get("patient_card") if isinstance(case.get("patient_card"), dict) else case.get("patient")
    patient: dict[str, Any] = dict(src_patient) if isinstance(src_patient, dict) else {}
    sex = patient.get("sex")
    if sex == "female":
        patient["sex"] = "Женский"
    elif sex == "male":
        patient["sex"] = "Мужской"
    if not is_non_empty_str(patient.get("name")):
        patient["name"] = PLACEHOLDER
        notes.append("patient_card.name отсутствовал")
    if patient.get("age") is None or patient.get("age") == "":
        patient["age"] = PLACEHOLDER
        notes.append("patient_card.age отсутствовал")
    if not is_non_empty_str(patient.get("sex")):
        patient["sex"] = PLACEHOLDER
        notes.append("patient_card.sex отсутствовал")
    if not is_non_empty_str(patient.get("setting")):
        patient["setting"] = PLACEHOLDER
        notes.append("patient_card.setting отсутствовал — placeholder")
    if not is_non_empty_str(patient.get("complaint")):
        patient["complaint"] = PLACEHOLDER
        notes.append("patient_card.complaint отсутствовал — placeholder")
    if "vitals_on_arrival" not in patient or not isinstance(patient.get("vitals_on_arrival"), dict):
        vitals_src = case.get("vitals")
        vitals_out: dict[str, str] = {}
        if isinstance(vitals_src, dict):
            initial = vitals_src.get("initial_before_episode") or vitals_src.get("initial")
            if isinstance(initial, dict):
                for k, v in initial.items():
                    vitals_out[str(k)] = str(v)
        patient["vitals_on_arrival"] = vitals_out
        if vitals_out:
            notes.append("vitals_on_arrival собран из vitals (механический перенос)")
        else:
            notes.append("vitals_on_arrival пуст")
    for k in ("persona",):
        if isinstance(src_patient, dict) and k in src_patient and k not in patient:
            patient[k] = src_patient[k]
    out["patient_card"] = patient

    goals = case.get("learning_goals")
    if isinstance(goals, list) and goals:
        out["learning_goals"] = goals
    else:
        out["learning_goals"] = [PLACEHOLDER]
        notes.append("learning_goals отсутствовали — placeholder")

    fs = case.get("fact_sheet")
    if isinstance(fs, dict):
        out["fact_sheet"] = fs
    elif isinstance(fs, list):
        out["fact_sheet"] = {"facts": fs}
        notes.append("fact_sheet был списком — обёрнут в dict.facts (без потери данных)")
    else:
        out["fact_sheet"] = {"note": PLACEHOLDER}
        notes.append("fact_sheet отсутствовал — placeholder")
    for k in ("student_role", "disclaimer", "vitals"):
        if k in case and k not in out["fact_sheet"]:
            out["fact_sheet"][k] = case[k]

    raw_flags = case.get("red_flags")
    flags: list[dict[str, Any]] = []
    if isinstance(raw_flags, list):
        for i, rf in enumerate(raw_flags, start=1):
            if isinstance(rf, dict):
                flags.append(rf)
            elif isinstance(rf, str):
                flags.append({"id": f"rf_{i}", "trigger": rf, "description": rf})
            else:
                flags.append({"id": f"rf_{i}", "trigger": PLACEHOLDER, "description": PLACEHOLDER})
                notes.append(f"red_flags[{i-1}] непонятного типа — placeholder")
        if flags and raw_flags and isinstance(raw_flags[0], str):
            notes.append("red_flags: строки преобразованы в объекты {id, trigger, description}")
    else:
        notes.append("red_flags отсутствовали")
    out["red_flags"] = flags

    raw_cl = case.get("checklist")
    cl_items: list[Any] = []
    if isinstance(raw_cl, list) and raw_cl:
        cl_items = raw_cl
    elif checklist_doc and isinstance(checklist_doc.get("items"), list):
        cl_items = checklist_doc["items"]
        notes.append("checklist взят из отдельного файла чек-листа")
    checklist: list[dict[str, Any]] = []
    for i, item in enumerate(cl_items, start=1):
        if not isinstance(item, dict):
            continue
        cid = item.get("id") or f"c_{i}"
        criterion = item.get("criterion") or item.get("text") or PLACEHOLDER
        mp = item.get("max_points")
        if not isinstance(mp, int) or isinstance(mp, bool):
            w = item.get("weight")
            if isinstance(w, int) and not isinstance(w, bool):
                mp = w  # коэффициент 1:1 по заданию
            else:
                mp = 1
                notes.append(f"checklist[{cid}]: max_points не задан — поставлен 1")
        entry: dict[str, Any] = {
            "id": cid,
            "criterion": criterion,
            "max_points": mp,
            "critical": bool(item.get("critical", False)),
        }
        for k, v in item.items():
            if k not in entry and k not in ("text", "weight"):
                entry[k] = v
        checklist.append(entry)
    out["checklist"] = checklist
    if not checklist:
        notes.append("checklist пуст — ТРЕБУЕТ ПРОВЕРКИ")

    raw_actions = case.get("actions")
    actions: list[dict[str, Any]] = []
    if isinstance(raw_actions, list):
        for i, a in enumerate(raw_actions, start=1):
            if not isinstance(a, dict):
                continue
            aid = a.get("action_id") or a.get("id") or f"action_{i}"
            label = a.get("label") or PLACEHOLDER
            desc = a.get("description") or PLACEHOLDER
            entry = {"action_id": aid, "label": label, "description": desc}
            for k, v in a.items():
                if k not in entry and k != "id":
                    entry[k] = v
            actions.append(entry)
    out["actions"] = actions

    th = case.get("tutor_hints")
    if isinstance(th, list) and th:
        out["tutor_hints"] = th
    else:
        sh = case.get("script_hints")
        hints: list[str] = []
        if isinstance(sh, dict):
            for k, v in sh.items():
                if isinstance(v, str) and v.strip():
                    hints.append(f"{k}: {v}")
            notes.append("script_hints (dict) преобразованы в tutor_hints (list[str])")
        elif isinstance(sh, list):
            hints = [str(x) for x in sh]
        if not hints:
            hints = [PLACEHOLDER]
            notes.append("tutor_hints отсутствовали — placeholder")
        out["tutor_hints"] = hints

    needs_review = bool(notes) or any(PLACEHOLDER in json.dumps(v, ensure_ascii=False) for v in out.values())
    out["requires_verification"] = True if needs_review else bool(case.get("requires_verification", True))
    if not out["requires_verification"]:
        out["requires_verification"] = True
        notes.append("requires_verification принудительно true (мигрированный кейс требует проверки)")

    return out, notes


def main(argv: list[str]) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")

    parser = argparse.ArgumentParser(description="Миграция skeleton-кейсов в канонический CaseDetail.")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true", help="Только отчёт, без записи")
    mode.add_argument("--write", action="store_true", help="Записать результат")
    parser.add_argument("--cases-dir", type=Path, default=DEFAULT_CASES_DIR)
    parser.add_argument("--checklists-dir", type=Path, default=DEFAULT_CHECKLISTS_DIR)
    parser.add_argument("--out-dir", type=Path, default=None, help="Каталог для записи (по умолчанию: cases-dir)")
    parser.add_argument("--force", action="store_true", help="Перезаписывать даже канонические файлы")
    args = parser.parse_args(argv)

    cases_dir: Path = args.cases_dir
    checklists_dir: Path = args.checklists_dir
    out_dir: Path = args.out_dir or cases_dir

    if not cases_dir.exists():
        print(f"[FAIL] Каталог кейсов не найден: {cases_dir}")
        return 1

    files = sorted(p for p in cases_dir.iterdir() if p.is_file() and p.suffix == ".json")
    if not files:
        print(f"[FAIL] В {cases_dir} нет JSON-кейсов")
        return 1

    print("=== Миграция контента (skeleton -> canonical) ===")
    print(f"Режим: {'check' if args.check else 'write'}")
    print(f"Кейсы: {cases_dir}")
    print(f"Чек-листы: {checklists_dir} ({'есть' if checklists_dir.exists() else 'нет'})")
    print(f"Выход: {out_dir}")
    print()

    changed = 0
    skipped = 0
    errors = 0

    for path in files:
        rel = path.name
        try:
            data = load_json(path)
        except Exception as exc:
            print(f"[FAIL] {rel}: ошибка чтения/JSON: {exc}")
            errors += 1
            continue
        if not isinstance(data, dict):
            print(f"[FAIL] {rel}: корень не объект")
            errors += 1
            continue

        fmt = detect_format(data)
        if fmt == "canonical" and not args.force:
            print(f"[OK]   {rel}: уже канонический формат (case_id={data.get('case_id')})")
            skipped += 1
            continue

        case_id = data.get("id") or data.get("case_id") or path.stem
        cl = find_checklist(str(case_id), checklists_dir)
        migrated, notes = migrate_skeleton(data, cl)

        print(f"[{'WOULD' if args.check else 'WRITE'}] {rel}: {fmt} -> canonical (case_id={migrated.get('case_id')})")
        for n in notes:
            print(f"  - {n}")

        if args.write:
            dump_json(out_dir / rel, migrated)
        changed += 1

    print()
    print("=== Сводка ===")
    print(f"Файлов: {len(files)}")
    print(f"Канонических (пропущено): {skipped}")
    print(f"Мигрировано/к миграции: {changed}")
    print(f"Ошибок: {errors}")
    if errors:
        print("Статус: FAIL")
        return 1
    print("Статус: PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
