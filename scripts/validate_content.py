#!/usr/bin/env python3
"""Валидация учебного контента (кейсы и чек-листы).

Только stdlib. Запуск: python scripts/validate_content.py
Код выхода: 1 — есть ошибки, 0 — только предупреждения/всё ок.
"""
from __future__ import annotations

import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
CASES_DIR = ROOT / "content" / "cases"
CHECKLISTS_DIR = ROOT / "content" / "checklists"

ALLOWED_SPECIALTIES = {"nursing", "dentistry", "pharmacy", "obstetrics"}
# Поля канонического формата кейса (по schemas.py / заданию).
REQUIRED_CASE_FIELDS = {
    "case_id": str,
    "title": str,
    "specialty": str,
    "difficulty": str,
    "duration_min": int,
    "short_description": str,
    "patient_card": dict,
    "learning_goals": list,
    "fact_sheet": list,
    "red_flags": list,
    "checklist": list,
    "actions": list,
    "tutor_hints": list,
}
SKELETON_PATIENT_FIELDS = ["age", "sex", "name", "persona"]
REQUIRED_PATIENT_CARD_FIELDS = ["name", "age", "sex", "setting", "complaint"]

BANNED_NAMES = ["медии", "medai", "medsim", "клинический практикум"]
# Заглушки: отдельные токены, чтобы не ловить ложные срабатывания внутри слов.
PLACEHOLDER_RE = re.compile(
    r"(?<![A-Za-z0-9_\u0400-\u04FF])(TODO|TBD|заглушка|fake)(?![A-Za-z0-9_\u0400-\u04FF])",
    re.IGNORECASE,
)

# PII-эвристики (предупреждение, не защита).
EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
PHONE_RE = re.compile(r"(?:\+7|8)\s*[\(\- ]?\d{3}[\)\- ]?\s*\d{3}[\- ]?\d{2}[\- ]?\d{2}\b")
SNILS_RE = re.compile(r"\b\d{3}[- ]?\d{3}[- ]?\d{3}[- ]?\d{2}\b")
INN_RE = re.compile(r"\b\d{10}(?:\d{2})?\b")
PII_WORDS_RE = re.compile(
    r"(?<![A-Za-z0-9_\u0400-\u04FF])(паспорт|полис)(?![A-Za-z0-9_\u0400-\u04FF])",
    re.IGNORECASE,
)


@dataclass
class Issue:
    level: str  # "ERROR" | "WARN"
    source: str
    message: str


@dataclass
class Report:
    issues: list[Issue] = field(default_factory=list)

    def error(self, source: str, message: str) -> None:
        self.issues.append(Issue("ERROR", source, message))

    def warn(self, source: str, message: str) -> None:
        self.issues.append(Issue("WARN", source, message))

    @property
    def errors(self) -> list[Issue]:
        return [i for i in self.issues if i.level == "ERROR"]

    @property
    def warnings(self) -> list[Issue]:
        return [i for i in self.issues if i.level == "WARN"]


def load_json(path: Path, report: Report) -> Any:
    try:
        text = path.read_text(encoding="utf-8")
    except Exception as e:
        report.error(path.name, f"не удалось прочитать файл: {e}")
        return None
    try:
        return json.loads(text)
    except Exception as e:
        report.error(path.name, f"невалидный JSON: {e}")
        return None


def is_non_empty_string(value: Any) -> bool:
    return isinstance(value, str) and value.strip() != ""


def iter_strings(obj: Any, path: str = "$") -> list[tuple[str, str]]:
    """Собирает все строковые значения с путями для текстовых проверок."""
    out: list[tuple[str, str]] = []
    if isinstance(obj, str):
        out.append((path, obj))
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            out.extend(iter_strings(v, f"{path}[{i}]"))
    elif isinstance(obj, dict):
        for k, v in obj.items():
            out.extend(iter_strings(v, f"{path}.{k}"))
    return out


def check_banned_names(obj: Any, source: str, report: Report) -> None:
    for path, s in iter_strings(obj):
        low = s.lower()
        for banned in BANNED_NAMES:
            if banned in low:
                report.error(source, f"запрещённое название/упоминание {banned!r} в {path}")


def check_placeholders(obj: Any, source: str, report: Report) -> None:
    for path, s in iter_strings(obj):
        if path.endswith(".content_status") and s.strip().lower() == "skeleton":
            continue
        m = PLACEHOLDER_RE.search(s)
        if m:
            report.warn(source, f"возможная заглушка {m.group(0)!r} в {path}")


def check_pii(obj: Any, source: str, report: Report) -> None:
    for path, s in iter_strings(obj):
        key = path.rsplit(".", 1)[-1]
        if key in {"case_id", "id", "action_id", "flag_id", "source_url", "version"}:
            continue
        if EMAIL_RE.search(s):
            report.warn(source, f"PII-эвристика: похоже на email в {path}")
        if PHONE_RE.search(s):
            report.warn(source, f"PII-эвристика: похоже на телефон в {path}")
        if SNILS_RE.search(s):
            report.warn(source, f"PII-эвристика: похоже на СНИЛС/длинный номер в {path}")
        # ИНН: только строковые значения, чтобы не ловить числа вроде duration_min.
        if INN_RE.search(s) and not re.fullmatch(r"20\d{2}", s.strip()):
            report.warn(source, f"PII-эвристика: похоже на ИНН/длинный цифровой идентификатор в {path}")
        if PII_WORDS_RE.search(s):
            report.warn(source, f"PII-эвристика: упоминание 'паспорт/полис' в {path}")

    # Мягкое предупреждение: ФИО в неожиданных полях (имя персонажа в patient — допустимо).
    for path, s in iter_strings(obj):
        key = path.rsplit(".", 1)[-1].lower()
        if key in {"author", "doctor_name", "teacher_name"}:
            if re.fullmatch(r"[А-ЯЁ][а-яё]+(?:\s+[А-ЯЁ][а-яё]+){1,2}", s.strip()):
                report.warn(source, f"PII-эвристика: похоже на персональное ФИО в {path}")


def get_case_id(data: dict[str, Any]) -> str | None:
    cid = data.get("case_id")
    if is_non_empty_string(cid):
        return cid  # type: ignore[return-value]
    cid = data.get("id")
    if is_non_empty_string(cid):
        return cid  # type: ignore[return-value]
    return None


def validate_case(path: Path, data: Any, report: Report) -> dict[str, Any] | None:
    src = f"cases/{path.name}"
    if not isinstance(data, dict):
        report.error(src, "корень JSON кейса должен быть объектом")
        return None

    has_case_id = "case_id" in data
    has_id = "id" in data
    is_skeleton = has_id and not has_case_id and ("level" in data or "patient" in data or "briefing" in data)

    for field_name, expected_type in REQUIRED_CASE_FIELDS.items():
        if field_name not in data:
            if field_name == "case_id" and has_id:
                report.error(src, "отсутствует обязательное поле 'case_id' (найдено 'id' — несоответствие каноническому формату)")
            elif is_skeleton and field_name in {"difficulty", "short_description", "patient_card", "learning_goals", "checklist", "tutor_hints"}:
                alt = {
                    "difficulty": "level",
                    "short_description": "briefing",
                    "patient_card": "patient",
                    "learning_goals": "(нет; есть script_hints/disclaimer)",
                    "checklist": "(нет встроенного checklist; есть отдельный файл чек-листа)",
                    "tutor_hints": "script_hints",
                }.get(field_name)
                hint = f" (в skeleton-формате используется '{alt}')" if alt else ""
                report.error(src, f"отсутствует обязательное поле '{field_name}'{hint}")
            else:
                report.error(src, f"отсутствует обязательное поле '{field_name}'")
            continue
        value = data[field_name]
        if expected_type is int:
            if not isinstance(value, int) or isinstance(value, bool):
                report.error(src, f"поле '{field_name}' должно быть int, получено {type(value).__name__}")
        elif expected_type is str:
            if not isinstance(value, str):
                report.error(src, f"поле '{field_name}' должно быть str, получено {type(value).__name__}")
        elif expected_type is list:
            if not isinstance(value, list):
                report.error(src, f"поле '{field_name}' должно быть list, получено {type(value).__name__}")
        elif expected_type is dict:
            if not isinstance(value, dict):
                report.error(src, f"поле '{field_name}' должно быть dict, получено {type(value).__name__}")

    duration = data.get("duration_min")
    if isinstance(duration, int) and not isinstance(duration, bool):
        if duration <= 0:
            report.error(src, f"duration_min должен быть > 0, получено {duration}")

    learning_goals = data.get("learning_goals")
    if isinstance(learning_goals, list):
        if len(learning_goals) == 0:
            report.error(src, "learning_goals не должен быть пустым")
        else:
            for i, g in enumerate(learning_goals):
                if not is_non_empty_string(g):
                    report.error(src, f"learning_goals[{i}] должен быть непустой строкой")

    specialty = data.get("specialty")
    if isinstance(specialty, str):
        if specialty not in ALLOWED_SPECIALTIES:
            report.error(src, f"specialty={specialty!r} вне допустимого набора {sorted(ALLOWED_SPECIALTIES)}")
    difficulty = data.get("difficulty")
    if isinstance(difficulty, str):
        if not difficulty.strip():
            report.error(src, "difficulty не должен быть пустым")
    elif "difficulty" not in data and is_skeleton:
        level = data.get("level")
        if isinstance(level, str) and not level.strip():
            report.error(src, "level (аналог difficulty в skeleton) не должен быть пустым")

    patient_card = data.get("patient_card")
    if isinstance(patient_card, dict):
        for f in REQUIRED_PATIENT_CARD_FIELDS:
            if f not in patient_card:
                report.error(src, f"patient_card: отсутствует обязательное поле '{f}'")
            elif not is_non_empty_string(patient_card[f]) and not isinstance(patient_card[f], (int, float)):
                report.error(src, f"patient_card.{f} не должен быть пустым")
        age = patient_card.get("age")
        if age is not None and (not isinstance(age, (int, str)) or isinstance(age, bool)):
            report.error(src, f"patient_card.age должен быть int или str, получено {type(age).__name__}")
        if isinstance(age, str) and not age.strip():
            report.error(src, "patient_card.age не должен быть пустой строкой")
        vitals = patient_card.get("vitals_on_arrival")
        if vitals is not None:
            if not isinstance(vitals, dict):
                report.error(src, f"patient_card.vitals_on_arrival должен быть dict, получено {type(vitals).__name__}")
            else:
                for k, v in vitals.items():
                    if not isinstance(k, str):
                        report.error(src, f"patient_card.vitals_on_arrival: ключ {k!r} должен быть строкой")
                    if not isinstance(v, str):
                        report.error(src, f"patient_card.vitals_on_arrival.{k} должен быть строкой, получено {type(v).__name__}")
    elif is_skeleton and isinstance(data.get("patient"), dict):
        patient = data["patient"]
        for f in SKELETON_PATIENT_FIELDS:
            if f not in patient:
                report.warn(src, f"patient (skeleton): отсутствует поле '{f}'")

    actions = data.get("actions")
    if isinstance(actions, list):
        seen_action_ids: set[str] = set()
        for i, a in enumerate(actions):
            if not isinstance(a, dict):
                report.error(src, f"actions[{i}] должен быть объектом")
                continue
            aid = a.get("action_id")
            if aid is None and "id" in a:
                report.error(src, f"actions[{i}]: отсутствует 'action_id' (найдено 'id' — несоответствие каноническому формату)")
                aid = a.get("id")
            if not is_non_empty_string(aid):
                report.error(src, f"actions[{i}].action_id должен быть непустой строкой")
            else:
                if aid in seen_action_ids:
                    report.error(src, f"дублирующийся actions[].action_id {aid!r}")
                seen_action_ids.add(aid)
            if "label" not in a or not is_non_empty_string(a.get("label")):
                report.error(src, f"actions[{i}] отсутствует/пустой label")

    checklist = data.get("checklist")
    if isinstance(checklist, list):
        seen_cl_ids: set[str] = set()
        for i, item in enumerate(checklist):
            if not isinstance(item, dict):
                report.error(src, f"checklist[{i}] должен быть объектом")
                continue
            cid = item.get("id")
            if not is_non_empty_string(cid):
                report.error(src, f"checklist[{i}].id должен быть непустой строкой")
            else:
                if cid in seen_cl_ids:
                    report.error(src, f"дублирующийся checklist[].id {cid!r}")
                seen_cl_ids.add(cid)
            mp = item.get("max_points")
            if not isinstance(mp, int) or isinstance(mp, bool):
                report.error(src, f"checklist[{i}].max_points должен быть int, получено {type(mp).__name__}")
            elif mp < 1:
                report.error(src, f"checklist[{i}].max_points должен быть >= 1, получено {mp}")

    red_flags = data.get("red_flags")
    if isinstance(red_flags, list):
        seen_rf_ids: set[str] = set()
        for i, rf in enumerate(red_flags):
            if isinstance(rf, str):
                report.error(src, f"red_flags[{i}] должен быть объектом с полями id/trigger/description (в skeleton — строка)")
                if not rf.strip():
                    report.error(src, f"red_flags[{i}] пустая строка")
                continue
            if not isinstance(rf, dict):
                report.error(src, f"red_flags[{i}] должен быть объектом")
                continue
            rid = rf.get("id")
            if not is_non_empty_string(rid):
                report.error(src, f"red_flags[{i}].id должен быть непустой строкой")
            else:
                if rid in seen_rf_ids:
                    report.error(src, f"дублирующийся red_flags[].id {rid!r}")
                seen_rf_ids.add(rid)
            trigger = rf.get("trigger")
            if not is_non_empty_string(trigger):
                report.error(src, f"red_flags[{i}].trigger должен быть непустой строкой")

    check_banned_names(data, src, report)
    check_placeholders(data, src, report)
    check_pii(data, src, report)
    return data


def normalize_checklist_items(data: Any, source: str, report: Report) -> list[dict[str, Any]] | None:
    """Возвращает список пунктов чек-листа из поддерживаемых форматов."""
    if isinstance(data, list):
        items = data
    elif isinstance(data, dict):
        for key in ("items", "checklist", "criteria"):
            if key in data:
                val = data[key]
                if isinstance(val, list):
                    items = val
                    break
        else:
            report.error(source, "чек-лист-объект не содержит список пунктов (ожидались ключи items/checklist/criteria)")
            return None
        if "case_id" in data and not is_non_empty_string(data.get("case_id")):
            report.error(source, "checklist.case_id пустой")
        if "title" in data and not is_non_empty_string(data.get("title")):
            report.warn(source, "checklist.title пустой")
    else:
        report.error(source, f"корень чек-листа должен быть объектом или списком, получено {type(data).__name__}")
        return None

    normalized: list[dict[str, Any]] = []
    seen: set[str] = set()
    for i, item in enumerate(items):
        if not isinstance(item, dict):
            report.error(source, f"пункт[{i}] должен быть объектом")
            continue
        normalized.append(item)
        cid = item.get("id")
        if not is_non_empty_string(cid):
            report.error(source, f"пункт[{i}].id должен быть непустой строкой")
        else:
            if cid in seen:
                report.error(source, f"дублирующийся id пункта чек-листа {cid!r}")
            seen.add(cid)
        has_criterion = is_non_empty_string(item.get("criterion"))
        has_text = is_non_empty_string(item.get("text"))
        if not has_criterion and not has_text:
            report.error(source, f"пункт[{i}] ({cid!r}): нет непустого поля criterion/text")
        if "max_points" in item:
            mp = item.get("max_points")
            if not isinstance(mp, int) or isinstance(mp, bool):
                report.error(source, f"пункт[{i}] ({cid!r}): max_points должен быть int, получено {type(mp).__name__}")
            elif mp < 1:
                report.error(source, f"пункт[{i}] ({cid!r}): max_points должен быть >= 1, получено {mp}")
        else:
            report.warn(source, f"пункт[{i}] ({cid!r}): отсутствует max_points (канонический формат ожидает int >= 1)")
        if "critical" in item and not isinstance(item.get("critical"), bool):
            report.error(source, f"пункт[{i}] ({cid!r}): critical должен быть bool")
    return normalized


def validate_checklist_file(path: Path, report: Report) -> tuple[dict[str, Any] | list[Any] | None, list[dict[str, Any]] | None]:
    src = f"checklists/{path.name}"
    data = load_json(path, report)
    if data is None:
        return None, None
    check_banned_names(data, src, report)
    check_placeholders(data, src, report)
    check_pii(data, src, report)
    items = normalize_checklist_items(data, src, report)
    return data, items


def compare_case_and_checklist(case_data: dict[str, Any], checklist_items: list[dict[str, Any]], src_case: str, src_cl: str, report: Report) -> None:
    """Сравнивает checklist в кейсе и отдельный файл чек-листа."""
    case_cl = case_data.get("checklist")
    if not isinstance(case_cl, list):
        report.warn(src_case, f"не могу сравнить с {src_cl}: в кейсе checklist отсутствует или не список")
        return

    case_ids = [it.get("id") for it in case_cl if isinstance(it, dict)]
    cl_ids = [it.get("id") for it in checklist_items]
    case_id_set = {x for x in case_ids if isinstance(x, str)}
    cl_id_set = {x for x in cl_ids if isinstance(x, str)}

    for mid in sorted(case_id_set - cl_id_set):
        report.warn(src_case, f"пункт {mid!r} есть в case.checklist, но отсутствует в {src_cl}")
    for mid in sorted(cl_id_set - case_id_set):
        report.warn(src_case, f"пункт {mid!r} есть в {src_cl}, но отсутствует в case.checklist")

    cl_by_id: dict[str, dict[str, Any]] = {it["id"]: it for it in checklist_items if isinstance(it.get("id"), str)}
    for it in case_cl:
        if not isinstance(it, dict):
            continue
        cid = it.get("id")
        if not isinstance(cid, str) or cid not in cl_by_id:
            continue
        case_mp = it.get("max_points")
        cl_mp = cl_by_id[cid].get("max_points")
        if isinstance(case_mp, int) and isinstance(cl_mp, int) and case_mp != cl_mp:
            report.warn(src_case, f"max_points для {cid!r} расходится: case={case_mp} vs {src_cl}={cl_mp}")
        elif isinstance(case_mp, int) and cl_mp is None:
            report.warn(src_case, f"max_points для {cid!r} задан в кейсе ({case_mp}), но отсутствует в {src_cl}")
        elif case_mp is None and isinstance(cl_mp, int):
            report.warn(src_case, f"max_points для {cid!r} задан в {src_cl} ({cl_mp}), но отсутствует в кейсе")

    if case_id_set == cl_id_set and case_ids != cl_ids and case_ids and cl_ids:
        report.warn(src_case, f"порядок пунктов checklist в кейсе и {src_cl} различается (набор id совпадает)")


def collect_case_files() -> list[Path]:
    if not CASES_DIR.exists():
        return []
    return sorted([p for p in CASES_DIR.iterdir() if p.is_file() and p.suffix == ".json"])


def collect_checklist_files() -> list[Path]:
    if not CHECKLISTS_DIR.exists():
        return []
    return sorted([p for p in CHECKLISTS_DIR.iterdir() if p.is_file() and p.suffix == ".json"])


def find_checklist_for_case(case_id: str, checklist_paths: list[Path]) -> Path | None:
    # Основной шаблон в репозитории: <case_id>.checklist.json
    candidate = CHECKLISTS_DIR / f"{case_id}.checklist.json"
    if candidate.exists():
        return candidate
    for p in checklist_paths:
        name = p.name
        if name == f"{case_id}.json" or name == f"{case_id}-checklist.json" or name.startswith(case_id + "."):
            return p
    for p in checklist_paths:
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except Exception:
            continue
        if isinstance(data, dict) and data.get("case_id") == case_id:
            return p
    return None


def main(argv: list[str]) -> int:
    # Корректный вывод кириллицы в Windows-консоли.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    report = Report()

    if not CASES_DIR.exists():
        report.error("content/cases", f"каталог не найден: {CASES_DIR}")
    if not CHECKLISTS_DIR.exists():
        report.error("content/checklists", f"каталог не найден: {CHECKLISTS_DIR}")

    case_files = collect_case_files()
    checklist_files = collect_checklist_files()

    if not case_files and CASES_DIR.exists():
        report.warn("content/cases", "нет JSON-файлов кейсов")

    checklist_items_by_path: dict[Path, list[dict[str, Any]]] = {}
    checklist_data_by_path: dict[Path, Any] = {}
    for p in checklist_files:
        data, items = validate_checklist_file(p, report)
        if data is not None:
            checklist_data_by_path[p] = data
        if items is not None:
            checklist_items_by_path[p] = items

    seen_case_ids: dict[str, str] = {}
    case_data_by_path: dict[Path, dict[str, Any]] = {}
    for p in case_files:
        data = load_json(p, report)
        if data is None:
            continue
        validated = validate_case(p, data, report)
        if validated is None:
            continue
        case_data_by_path[p] = validated
        cid = get_case_id(validated)
        if cid is None:
            report.error(f"cases/{p.name}", "не удалось определить case_id/id кейса")
        else:
            if cid in seen_case_ids:
                report.error(f"cases/{p.name}", f"дублирующийся case_id {cid!r} (уже встречен в {seen_case_ids[cid]})")
            else:
                seen_case_ids[cid] = f"cases/{p.name}"

    for p, case_data in case_data_by_path.items():
        src_case = f"cases/{p.name}"
        cid = get_case_id(case_data)
        if cid is None:
            continue
        cl_path = find_checklist_for_case(cid, checklist_files)
        if cl_path is None:
            report.error(src_case, f"не найден чек-лист для case_id={cid!r} (ожидался content/checklists/{cid}.checklist.json)")
            continue
        cl_data = checklist_data_by_path.get(cl_path)
        if isinstance(cl_data, dict):
            cl_case_id = cl_data.get("case_id")
            if isinstance(cl_case_id, str) and cl_case_id != cid:
                report.error(f"checklists/{cl_path.name}", f"case_id в чек-листе ({cl_case_id!r}) не совпадает с кейсом ({cid!r})")
        cl_items = checklist_items_by_path.get(cl_path)
        if cl_items is None:
            report.warn(src_case, f"чек-лист {cl_path.name} не удалось разобрать для сравнения")
            continue
        compare_case_and_checklist(case_data, cl_items, src_case, f"checklists/{cl_path.name}", report)

    case_ids = set(seen_case_ids.keys())
    for p in checklist_files:
        cl_data = checklist_data_by_path.get(p)
        cl_case_id = None
        if isinstance(cl_data, dict) and isinstance(cl_data.get("case_id"), str):
            cl_case_id = cl_data["case_id"]
        else:
            name = p.name
            if name.endswith(".checklist.json"):
                cl_case_id = name[: -len(".checklist.json")]
        if cl_case_id and cl_case_id not in case_ids:
            report.warn(f"checklists/{p.name}", f"чек-лист ссылается на case_id={cl_case_id!r}, но кейс не найден")

    print("=== Валидация контента ===")
    print(f"Корень: {ROOT}")
    print(f"Файлов кейсов: {len(case_files)}")
    print(f"Файлов чек-листов: {len(checklist_files)}")
    print()

    by_source: dict[str, list[Issue]] = {}
    for issue in report.issues:
        by_source.setdefault(issue.source, []).append(issue)

    sources = sorted(by_source.keys())
    if not sources:
        print("Проблем не найдено.")
    else:
        for src in sources:
            issues = by_source[src]
            errs = [i for i in issues if i.level == "ERROR"]
            warns = [i for i in issues if i.level == "WARN"]
            print(f"[{src}]")
            for i in errs:
                print(f"  ERROR: {i.message}")
            for i in warns:
                print(f"  WARN:  {i.message}")
            print()

    print("=== Итог ===")
    print(f"OK: {len(case_files) + len(checklist_files)} файлов, ошибок {len(report.errors)}, предупреждений {len(report.warnings)}")
    if report.errors:
        print("Статус: FAIL (есть ошибки)")
    else:
        print("Статус: PASS (ошибок нет)")

    return 1 if report.errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
