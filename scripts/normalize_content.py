#!/usr/bin/env python3
"""Нормализация content-кейсов и чек-листов к канонической схеме.

Режимы:
  --check            только отчёт, exit 1 при расхождениях (ничего не пишет)
  --write --out-dir  запись нормализованных копий в указанный каталог

По умолчанию исходники НЕ перезаписываются: для записи обязателен --out-dir.
Используются только stdlib-зависимости.
"""

from __future__ import annotations

import argparse
import json
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

# Коэффициент пересчёта weight -> max_points.
# Почему 1: в content/checklists weight уже используется как вес/балл пункта
# (значения 1-3), что совпадает со шкалой max_points в backend/app/data и
# demo (значения 1-2). Прямой перенос сохраняет исходные числа без изменения
# балльной логики. Любое иное масштабирование (например x2) меняет вклад
# критичных пунктов и требует подтверждения методиста.
WEIGHT_TO_MAX_POINTS: int = 1

PLACEHOLDER = "ТРЕБУЕТ ПРОВЕРКИ"
REQUIRED_CASE_FIELDS = [
    "case_id",
    "title",
    "specialty",
    "difficulty",
    "duration_min",
    "short_description",
    "patient_card",
    "learning_goals",
    "fact_sheet",
    "red_flags",
    "checklist",
    "actions",
    "tutor_hints",
]
REQUIRED_PATIENT_CARD_FIELDS = ["name", "age", "sex", "setting", "complaint"]


@dataclass
class ItemReport:
    """Результат нормализации одного файла."""

    source: str
    kind: str  # case | checklist
    changed: bool = False
    skipped: bool = False
    warnings: list[str] = field(default_factory=list)
    changes: list[str] = field(default_factory=list)


def load_json(path: Path) -> Any:
    """Прочитать JSON-файл как UTF-8."""
    return json.loads(path.read_text(encoding="utf-8"))


def dump_json(path: Path, data: Any) -> None:
    """Записать JSON в UTF-8 с переводами строк LF и завершающей новой строкой."""
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    path.write_text(text, encoding="utf-8", newline="\n")


def as_non_empty_str(value: Any) -> str | None:
    """Вернуть строку, если это непустая строка, иначе None."""
    if isinstance(value, str) and value.strip():
        return value
    return None


def normalize_checklist_item(raw: Any, index: int, report: ItemReport) -> dict[str, Any] | None:
    """Привести пункт чек-листа к канонической форме backend (CaseChecklistItem).

    Каноническая форма: id, criterion, max_points, critical.
    Дополнительные поля (expected_evidence, action_ids, keywords и т.п.)
    сохраняются, чтобы не терять данные.
    """
    if not isinstance(raw, dict):
        report.warnings.append(f"checklist[{index}]: не объект, пропущен")
        return None

    item = dict(raw)  # сохраняем исходные поля

    # id обязателен
    item_id = as_non_empty_str(item.get("id"))
    if item_id is None:
        report.warnings.append(f"checklist[{index}]: нет id, подставлен placeholder")
        item["id"] = f"ITEM_{index + 1}_{PLACEHOLDER}"
        item["requires_verification"] = True
        report.changed = True
        item_id = item["id"]

    # criterion: каноническое имя; в content/checklists используется text
    if not as_non_empty_str(item.get("criterion")):
        text_val = as_non_empty_str(item.get("text"))
        if text_val is not None:
            item["criterion"] = text_val
            report.changes.append(f"{item_id}: text -> criterion")
            report.changed = True
        else:
            item["criterion"] = PLACEHOLDER
            item["requires_verification"] = True
            report.warnings.append(f"{item_id}: criterion отсутствует, подставлен placeholder")
            report.changed = True

    # max_points: каноническое имя; в content/checklists используется weight
    if "max_points" not in item:
        weight = item.get("weight")
        if isinstance(weight, int) and not isinstance(weight, bool):
            item["max_points"] = weight * WEIGHT_TO_MAX_POINTS
            report.changes.append(
                f"{item_id}: weight {weight} -> max_points {item['max_points']} (коэф. {WEIGHT_TO_MAX_POINTS})"
            )
            report.changed = True
        elif weight is None:
            item["max_points"] = 1
            item["requires_verification"] = True
            report.warnings.append(
                f"{item_id}: нет weight/max_points, подставлен max_points=1 (ТРЕБУЕТ ПРОВЕРКИ)"
            )
            report.changed = True
        else:
            report.warnings.append(
                f"{item_id}: weight имеет нецелый тип {type(weight).__name__}, маппинг неоднозначен"
            )
            item["max_points"] = 1
            item["requires_verification"] = True
            report.changed = True
    else:
        mp = item.get("max_points")
        if not isinstance(mp, int) or isinstance(mp, bool) or mp < 1:
            report.warnings.append(f"{item_id}: max_points некорректен ({mp!r}), подставлен 1")
            item["max_points"] = 1
            item["requires_verification"] = True
            report.changed = True

    # critical: по умолчанию False, но отсутствие — сигнал для проверки
    if "critical" not in item:
        item["critical"] = False
        item["requires_verification"] = True
        report.warnings.append(f"{item_id}: critical отсутствует, подставлен False (ТРЕБУЕТ ПРОВЕРКИ)")
        report.changed = True
    elif not isinstance(item.get("critical"), bool):
        report.warnings.append(f"{item_id}: critical не bool, подставлен False (ТРЕБУЕТ ПРОВЕРКИ)")
        item["critical"] = False
        item["requires_verification"] = True
        report.changed = True

    return item


def normalize_action(raw: Any, index: int, report: ItemReport) -> dict[str, Any] | None:
    """Привести действие к канонической форме backend (CaseAction)."""
    if not isinstance(raw, dict):
        report.warnings.append(f"actions[{index}]: не объект, пропущен")
        return None
    action = dict(raw)
    # action_id: каноническое имя; в content/cases используется id
    if not as_non_empty_str(action.get("action_id")):
        legacy = as_non_empty_str(action.get("id"))
        if legacy is not None:
            action["action_id"] = legacy
            report.changes.append(f"actions[{index}]: id -> action_id ({legacy})")
            report.changed = True
        else:
            action["action_id"] = f"action_{index + 1}_{PLACEHOLDER}"
            action["requires_verification"] = True
            report.warnings.append(f"actions[{index}]: нет id/action_id, подставлен placeholder")
            report.changed = True

    if not as_non_empty_str(action.get("label")):
        action["label"] = PLACEHOLDER
        action["requires_verification"] = True
        report.warnings.append(f"actions[{index}]: label отсутствует, подставлен placeholder")
        report.changed = True

    # description обязателен в backend CaseAction, в content/cases его нет
    if not as_non_empty_str(action.get("description")):
        action["description"] = PLACEHOLDER
        action["requires_verification"] = True
        report.warnings.append(
            f"actions[{index}] ({action.get('action_id')}): description отсутствует, подставлен placeholder"
        )
        report.changed = True
    return action


def normalize_red_flag(raw: Any, index: int, report: ItemReport) -> dict[str, Any] | None:
    """Привести red flag к канонической форме backend (CaseRedFlag).

    В content/cases red_flags — строки. В backend — объект {id, trigger, description}.
    Строка переносится в trigger/description дословно (без угадывания смысла),
    id генерируется детерминированно, ставится requires_verification.
    """
    if isinstance(raw, dict):
        flag = dict(raw)
        changed_local = False
        for key in ("id", "trigger", "description"):
            if not as_non_empty_str(flag.get(key)):
                if key == "id":
                    flag[key] = f"rf_{index + 1}"
                else:
                    flag[key] = PLACEHOLDER
                flag["requires_verification"] = True
                report.warnings.append(f"red_flags[{index}]: поле {key} отсутствует, подставлен placeholder")
                changed_local = True
        if changed_local:
            report.changed = True
        return flag

    if isinstance(raw, str):
        text = raw.strip()
        flag = {
            "id": f"rf_{index + 1}",
            "trigger": text if text else PLACEHOLDER,
            "description": text if text else PLACEHOLDER,
            "requires_verification": True,
            "_source_text": raw,
        }
        report.changes.append(
            f"red_flags[{index}]: строка -> объект (id=rf_{index + 1}, requires_verification=true)"
        )
        report.warnings.append(
            f"red_flags[{index}]: строка преобразована в объект автоматически; trigger/description требуют проверки методиста"
        )
        report.changed = True
        return flag

    report.warnings.append(f"red_flags[{index}]: неподдерживаемый тип {type(raw).__name__}, пропущен")
    return None


def normalize_patient_card(case: dict[str, Any], report: ItemReport) -> dict[str, Any]:
    """Собрать канонический patient_card из patient/patient_card.

    Не угадывает недостающие обязательные поля: подставляет placeholder + requires_verification.
    """
    source = case.get("patient_card")
    if isinstance(source, dict):
        card = dict(source)
    elif isinstance(case.get("patient"), dict):
        card = dict(case["patient"])
        report.changes.append("patient -> patient_card (переименование ключа)")
        report.changed = True
    else:
        card = {}
        report.warnings.append("patient/patient_card отсутствует, создан placeholder")
        report.changed = True

    # Переносим vitals.initial в vitals_on_arrival, если канонического поля нет.
    if "vitals_on_arrival" not in card:
        vitals = case.get("vitals")
        if isinstance(vitals, dict) and isinstance(vitals.get("initial"), dict):
            # Механический перенос: значения приводим к строкам без интерпретации.
            converted: dict[str, str] = {}
            for k, v in vitals["initial"].items():
                if isinstance(k, str):
                    converted[k] = str(v)
            card["vitals_on_arrival"] = converted
            report.changes.append("vitals.initial -> patient_card.vitals_on_arrival (механический перенос)")
            report.warnings.append(
                "vitals_on_arrival собран механически из vitals.initial; проверить имена/единицы полей"
            )
            card.setdefault("requires_verification", True)
            report.changed = True
        else:
            card["vitals_on_arrival"] = {}
            report.changed = True

    for key in REQUIRED_PATIENT_CARD_FIELDS:
        if key not in card or (isinstance(card[key], str) and not card[key].strip()):
            card[key] = PLACEHOLDER
            card["requires_verification"] = True
            report.warnings.append(f"patient_card.{key} отсутствует, подставлен placeholder")
            report.changed = True

    # age может быть int или str в канонической схеме — не трогаем, если уже есть.
    return card


def normalize_fact_sheet(case: dict[str, Any], report: ItemReport) -> dict[str, Any]:
    """Привести fact_sheet к dict (канонический тип backend).

    Если исходник — список (формат content/cases), механически упаковываем в dict
    с ключами по id/индексу. Структура смыслово отличается от backend, поэтому
    ставим requires_verification и предупреждение.
    """
    fs = case.get("fact_sheet")
    if isinstance(fs, dict):
        return fs
    if isinstance(fs, list):
        wrapped: dict[str, Any] = {}
        for i, item in enumerate(fs):
            if isinstance(item, dict) and as_non_empty_str(item.get("id")):
                key = str(item["id"])
            else:
                key = f"item_{i + 1}"
            wrapped[key] = item
        report.changes.append("fact_sheet: list -> dict (механическая упаковка по id/индексу)")
        report.warnings.append(
            "fact_sheet был списком (skeleton), упакован в dict механически; "
            "структура не эквивалентна backend-формату (ожидается объект с предметными ключами) — ТРЕБУЕТ ПРОВЕРКИ"
        )
        report.changed = True
        return wrapped
    if fs is None:
        report.warnings.append("fact_sheet отсутствует, подставлен пустой dict (ТРЕБУЕТ ПРОВЕРКИ)")
        report.changed = True
        return {"_placeholder": PLACEHOLDER, "requires_verification": True}
    report.warnings.append(
        f"fact_sheet имеет тип {type(fs).__name__}, ожидался dict/list; подставлен placeholder"
    )
    report.changed = True
    return {"_placeholder": PLACEHOLDER, "requires_verification": True}


def normalize_learning_goals(case: dict[str, Any], report: ItemReport) -> list[str]:
    """Привести learning_goals к непустому списку строк."""
    goals = case.get("learning_goals")
    if isinstance(goals, list):
        cleaned = [g for g in goals if isinstance(g, str) and g.strip()]
        if cleaned:
            if len(cleaned) != len(goals):
                report.warnings.append("learning_goals: пустые/нестроковые элементы удалены")
                report.changed = True
            return cleaned
    if goals is None:
        report.warnings.append("learning_goals отсутствует — добавлен placeholder (ТРЕБУЕТ ПРОВЕРКИ методиста)")
    else:
        report.warnings.append("learning_goals некорректен — заменён placeholder (ТРЕБУЕТ ПРОВЕРКИ методиста)")
    report.changed = True
    return [PLACEHOLDER]


def normalize_tutor_hints(case: dict[str, Any], report: ItemReport) -> list[str]:
    """Привести tutor_hints к списку строк.

    script_hints (dict) из skeleton не конвертируется автоматически: структура
    и смысл отличаются от tutor_hints (list[str]). Ставим placeholder.
    """
    hints = case.get("tutor_hints")
    if isinstance(hints, list):
        cleaned = [h for h in hints if isinstance(h, str) and h.strip()]
        if cleaned:
            return cleaned
        report.warnings.append("tutor_hints пуст — добавлен placeholder")
        report.changed = True
        return [PLACEHOLDER]

    if isinstance(case.get("script_hints"), dict):
        report.warnings.append(
            "script_hints (dict) не конвертируется в tutor_hints (list[str]) автоматически: "
            "требуется ручная переработка методистом"
        )
        report.changed = True
        return [f"{PLACEHOLDER}: перенести script_hints в tutor_hints (list[str]) вручную"]

    if hints is None:
        report.warnings.append("tutor_hints отсутствует — добавлен placeholder")
        report.changed = True
        return [PLACEHOLDER]

    report.warnings.append("tutor_hints некорректного типа — добавлен placeholder")
    report.changed = True
    return [PLACEHOLDER]
def normalize_case(
    case: dict[str, Any],
    source_name: str,
    checklist_items: list[dict[str, Any]] | None,
    report: ItemReport,
) -> dict[str, Any] | None:
    """Нормализовать кейс к канонической схеме backend CaseDetail.

    Возвращает нормализованный dict или None, если кейс нельзя идентифицировать.
    """
    out: dict[str, Any] = {}

    # case_id: каноническое имя; в content/cases используется id
    case_id = as_non_empty_str(case.get("case_id")) or as_non_empty_str(case.get("id"))
    if case_id is None:
        report.skipped = True
        report.warnings.append("нет case_id/id — невозможно идентифицировать кейс, запись пропущена")
        return None
    out["case_id"] = case_id
    if "case_id" not in case and "id" in case:
        report.changes.append("id -> case_id")
        report.changed = True

    # Простые строковые поля
    for key in ("title", "specialty", "short_description"):
        val = case.get(key)
        if as_non_empty_str(val):
            out[key] = val
        else:
            # short_description в skeleton может лежать в briefing
            if key == "short_description" and as_non_empty_str(case.get("briefing")):
                out[key] = case["briefing"]
                report.changes.append("briefing -> short_description")
                report.changed = True
            else:
                out[key] = PLACEHOLDER
                out["requires_verification"] = True
                report.warnings.append(f"{key} отсутствует, подставлен placeholder")
                report.changed = True

    # difficulty: каноническое имя; в content/cases используется level
    difficulty = as_non_empty_str(case.get("difficulty")) or as_non_empty_str(case.get("level"))
    if difficulty is None:
        out["difficulty"] = PLACEHOLDER
        out["requires_verification"] = True
        report.warnings.append("difficulty/level отсутствует, подставлен placeholder")
        report.changed = True
    else:
        out["difficulty"] = difficulty
        if "difficulty" not in case and "level" in case:
            report.changes.append("level -> difficulty")
            report.changed = True

    # duration_min
    duration = case.get("duration_min")
    if isinstance(duration, int) and not isinstance(duration, bool) and duration > 0:
        out["duration_min"] = duration
    else:
        out["duration_min"] = 0
        out["requires_verification"] = True
        report.warnings.append(f"duration_min некорректен ({duration!r}), подставлен 0 (ТРЕБУЕТ ПРОВЕРКИ)")
        report.changed = True

    # patient_card
    out["patient_card"] = normalize_patient_card(case, report)

    # learning_goals
    out["learning_goals"] = normalize_learning_goals(case, report)

    # fact_sheet
    out["fact_sheet"] = normalize_fact_sheet(case, report)

    # red_flags
    raw_flags = case.get("red_flags")
    flags: list[dict[str, Any]] = []
    if isinstance(raw_flags, list):
        for i, rf in enumerate(raw_flags):
            norm = normalize_red_flag(rf, i, report)
            if norm is not None:
                flags.append(norm)
    elif raw_flags is None:
        report.warnings.append("red_flags отсутствует, подставлен пустой список (ТРЕБУЕТ ПРОВЕРКИ)")
        out["requires_verification"] = True
        report.changed = True
    else:
        report.warnings.append("red_flags некорректного типа, подставлен пустой список (ТРЕБУЕТ ПРОВЕРКИ)")
        out["requires_verification"] = True
        report.changed = True
    out["red_flags"] = flags

    # checklist: встроенный или из отдельного файла
    raw_checklist = case.get("checklist")
    normalized_checklist: list[dict[str, Any]] = []
    if isinstance(raw_checklist, list):
        for i, item in enumerate(raw_checklist):
            norm = normalize_checklist_item(item, i, report)
            if norm is not None:
                normalized_checklist.append(norm)
    elif checklist_items is not None:
        # Берём из отдельного файла чек-листа (механическое объединение).
        for i, item in enumerate(checklist_items):
            norm = normalize_checklist_item(item, i, report)
            if norm is not None:
                normalized_checklist.append(norm)
        report.changes.append("checklist: встроен из отдельного файла чек-листа")
        report.warnings.append(
            "checklist встроен из отдельного файла; проверьте, что состав пунктов совпадает с методическим замыслом кейса"
        )
        report.changed = True
    else:
        report.warnings.append("checklist отсутствует и отдельный файл не найден (ТРЕБУЕТ ПРОВЕРКИ)")
        out["requires_verification"] = True
        report.changed = True
    out["checklist"] = normalized_checklist

    # actions
    raw_actions = case.get("actions")
    actions: list[dict[str, Any]] = []
    if isinstance(raw_actions, list):
        for i, action in enumerate(raw_actions):
            norm = normalize_action(action, i, report)
            if norm is not None:
                actions.append(norm)
    elif raw_actions is None:
        report.warnings.append("actions отсутствует, подставлен пустой список (ТРЕБУЕТ ПРОВЕРКИ)")
        out["requires_verification"] = True
        report.changed = True
    else:
        report.warnings.append("actions некорректного типа, подставлен пустой список")
        out["requires_verification"] = True
        report.changed = True
    out["actions"] = actions

    # tutor_hints
    out["tutor_hints"] = normalize_tutor_hints(case, report)

    # Сохраняем исходные поля, которые не имеют канонического отображения,
    # чтобы не терять данные (без угадывания смысла).
    passthrough_keys = ["student_role", "disclaimer", "vitals", "script_hints", "briefing"]
    for key in passthrough_keys:
        if key in case and key not in out:
            out[key] = case[key]

    # Маркер проверки, если были предупреждения/плейсхолдеры
    if any(PLACEHOLDER in json.dumps(v, ensure_ascii=False) for v in out.values()):
        out["requires_verification"] = True

    # Переносим явный флаг, если он уже был
    if case.get("requires_verification") is True:
        out["requires_verification"] = True

    # Явное наследование маркера из карточки пациента
    if isinstance(out.get("patient_card"), dict) and out["patient_card"].get("requires_verification"):
        out["requires_verification"] = True

    return out


def normalize_checklist_file(
    data: Any,
    source_name: str,
    report: ItemReport,
) -> dict[str, Any] | None:
    """Нормализовать файл чек-листа к канонической форме.

    Каноническая форма файла: {case_id, title, version, items:[{id, criterion, max_points, critical, ...}]}.
    """
    if not isinstance(data, dict):
        report.skipped = True
        report.warnings.append("корень чек-листа не объект — пропуск")
        return None

    out = dict(data)
    raw_items = data.get("items")
    if not isinstance(raw_items, list):
        report.skipped = True
        report.warnings.append("поле items отсутствует или не список — пропуск")
        return None

    items: list[dict[str, Any]] = []
    for i, item in enumerate(raw_items):
        norm = normalize_checklist_item(item, i, report)
        if norm is not None:
            items.append(norm)
    out["items"] = items

    # case_id в чек-листе: желательно иметь для связки
    if not as_non_empty_str(out.get("case_id")):
        out["case_id"] = PLACEHOLDER
        out["requires_verification"] = True
        report.warnings.append("case_id отсутствует в чек-листе, подставлен placeholder")
        report.changed = True

    if not as_non_empty_str(out.get("title")):
        out["title"] = PLACEHOLDER
        out["requires_verification"] = True
        report.warnings.append("title отсутствует в чек-листе, подставлен placeholder")
        report.changed = True

    # version: не каноническое поле backend, но полезный метаданный — оставляем/добавляем
    if not as_non_empty_str(out.get("version")):
        out["version"] = "normalized-draft"
        report.changes.append("version отсутствует, добавлен 'normalized-draft'")
        report.changed = True

    return out


def find_checklist_for_case(case_id: str, checklist_paths: list[Path]) -> Path | None:
    """Найти файл чек-листа для кейса по соглашению об именовании."""
    by_name = {p.name for p in checklist_paths}
    candidate = f"{case_id}.checklist.json"
    if candidate in by_name:
        for p in checklist_paths:
            if p.name == candidate:
                return p
    for p in checklist_paths:
        if p.name == f"{case_id}.json" or p.name.startswith(case_id + "."):
            return p
    for p in checklist_paths:
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except Exception:
            continue
        if isinstance(data, dict) and data.get("case_id") == case_id:
            return p
    return None


def collect_files(folder: Path) -> list[Path]:
    """Собрать JSON-файлы из каталога, отсортированные по имени."""
    if not folder.exists():
        return []
    return sorted([p for p in folder.iterdir() if p.is_file() and p.suffix == ".json"])


def build_arg_parser() -> argparse.ArgumentParser:
    """Создать парсер аргументов CLI."""
    parser = argparse.ArgumentParser(
        description="Нормализация content/cases и content/checklists к канонической схеме."
    )
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true", help="Только отчёт, ничего не писать (exit 1 при расхождениях)")
    mode.add_argument("--write", action="store_true", help="Записать нормализованные файлы (требует --out-dir)")
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=None,
        help="Каталог для записи результата. Обязателен при --write. Исходники не перезаписываются.",
    )
    parser.add_argument(
        "--root",
        type=Path,
        default=Path(__file__).resolve().parents[1],
        help="Корень репозитория (по умолчанию: родитель scripts/).",
    )
    return parser


def main(argv: list[str]) -> int:
    """Точка входа CLI."""
    # Корректный вывод кириллицы в Windows-консолях.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")

    parser = build_arg_parser()
    args = parser.parse_args(argv)

    if args.write and args.out_dir is None:
        print("ERROR: --write требует явный --out-dir (исходники не перезаписываются по умолчанию).")
        return 2
    if args.check and args.out_dir is not None:
        print("ERROR: --check не пишет файлы; уберите --out-dir или используйте --write.")
        return 2

    root: Path = args.root
    cases_dir = root / "content" / "cases"
    checklists_dir = root / "content" / "checklists"

    case_files = collect_files(cases_dir)
    checklist_files = collect_files(checklists_dir)

    reports: list[ItemReport] = []
    normalized_cases: list[tuple[Path, dict[str, Any], ItemReport]] = []
    normalized_checklists: list[tuple[Path, dict[str, Any], ItemReport]] = []

    # Индекс чек-листов по case_id для объединения.
    checklist_by_case_id: dict[str, list[dict[str, Any]]] = {}
    for p in checklist_files:
        try:
            data = load_json(p)
        except Exception:
            continue
        if isinstance(data, dict):
            cid = as_non_empty_str(data.get("case_id"))
            items = data.get("items")
            if cid and isinstance(items, list):
                checklist_by_case_id[cid] = items

    # Нормализация кейсов
    for p in case_files:
        rep = ItemReport(source=str(p.relative_to(root)).replace("\\", "/"), kind="case")
        reports.append(rep)
        try:
            data = load_json(p)
        except Exception as e:
            rep.skipped = True
            rep.warnings.append(f"ошибка чтения/JSON: {e}")
            continue
        if not isinstance(data, dict):
            rep.skipped = True
            rep.warnings.append("корень кейса не объект")
            continue

        case_id = as_non_empty_str(data.get("case_id")) or as_non_empty_str(data.get("id"))
        checklist_items = checklist_by_case_id.get(case_id) if case_id else None

        # Если нет встроенного checklist и нет отдельного — warning уже будет внутри.
        # Но также проверим по имени файла.
        if checklist_items is None and case_id:
            cl_path = find_checklist_for_case(case_id, checklist_files)
            if cl_path is not None:
                try:
                    cl_data = load_json(cl_path)
                    if isinstance(cl_data, dict) and isinstance(cl_data.get("items"), list):
                        checklist_items = cl_data["items"]
                except Exception:
                    pass

        normalized = normalize_case(data, p.name, checklist_items, rep)
        if normalized is None:
            continue

        # Определяем, есть ли расхождения (changed или warnings означают, что исходник не канонический)
        if not rep.changed and not rep.warnings:
            # даже если changed False, но формат уже совпал — считаем ok
            pass

        normalized_cases.append((p, normalized, rep))

    # Нормализация чек-листов
    for p in checklist_files:
        rep = ItemReport(source=str(p.relative_to(root)).replace("\\", "/"), kind="checklist")
        reports.append(rep)
        try:
            data = load_json(p)
        except Exception as e:
            rep.skipped = True
            rep.warnings.append(f"ошибка чтения/JSON: {e}")
            continue
        normalized = normalize_checklist_file(data, p.name, rep)
        if normalized is None:
            continue
        normalized_checklists.append((p, normalized, rep))

    # Отчёт
    changed_count = sum(1 for r in reports if r.changed)
    skipped_count = sum(1 for r in reports if r.skipped)
    warning_count = sum(len(r.warnings) for r in reports)
    processed_count = len(reports)

    print("=== normalize_content ===")
    print(f"Режим: {'check' if args.check else 'write'}")
    print(f"Корень: {root}")
    print(f"Обработано: {processed_count} (кейсы: {len(case_files)}, чек-листы: {len(checklist_files)})")
    print(f"Изменено:   {changed_count}")
    print(f"Пропущено:  {skipped_count}")
    print(f"Предупреждений: {warning_count}")
    print()

    for rep in reports:
        status = "SKIP" if rep.skipped else ("CHANGED" if rep.changed else "OK")
        print(f"[{status}] {rep.source}")
        for c in rep.changes:
            print(f"  change: {c}")
        for w in rep.warnings:
            print(f"  warn:   {w}")

    # Запись
    if args.write:
        out_dir: Path = args.out_dir
        # Пишем в out_dir, сохраняя относительную структуру content/cases и content/checklists.
        for src_path, data, rep in normalized_cases:
            rel = src_path.relative_to(root)
            dest = out_dir / rel
            if rep.skipped:
                continue
            dump_json(dest, data)
        for src_path, data, rep in normalized_checklists:
            rel = src_path.relative_to(root)
            dest = out_dir / rel
            if rep.skipped:
                continue
            dump_json(dest, data)
        print()
        print(f"Записано в: {out_dir}")
        print("Исходники не изменялись.")

    # Код выхода
    # check: exit 1 если есть расхождения (изменения/предупреждения/пропуски)
    has_discrepancies = any(r.changed or r.skipped or r.warnings for r in reports)
    if args.check:
        if has_discrepancies:
            print()
            print("Итог: FAIL (есть расхождения).")
            return 1
        print()
        print("Итог: PASS (расхождений нет).")
        return 0

    # write: exit 1 если были пропуски (не удалось записать корректно)
    if skipped_count > 0:
        print()
        print("Итог: FAIL (есть пропуски).")
        return 1
    print()
    print("Итог: OK (записано).")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
