from __future__ import annotations

from app.models.schemas import CaseDetail, ScoreItem, ScoreReport, SessionState

# Соответствие пунктов чек-листа действиям/ключевым словам в сообщении студента.
# Правила покрывают текущие учебные кейсы. Ключи — id пунктов чек-листа из content/cases/*.json.
# Для кейсов с одинаковыми id пунктов (C1..C11) правила разделены по case_id.

_ACTION_RULES_BY_CASE: dict[str, dict[str, list[str]]] = {
    "nursing-chest-pain-01": {
        "c_abc": ["assess_abc"],
        "c_vitals": ["measure_vitals"],
        "c_pain": ["pain_assessment"],
        "c_ecg": ["obtain_ecg"],
        "c_doctor": ["call_doctor"],
        "c_oxygen_position": ["oxygen_position"],
        "c_history": ["take_history"],
        "c_communication": ["calm_patient"],
    },
    "dentistry-syncope": {
        "C1": ["A1"],
        "C2": ["A2"],
        "C3": ["A3", "A4"],
        "C4": ["A6"],
        "C5": ["A5", "A8"],
        "C6": ["A7"],
        "C7": ["A7"],
        "C8": ["A8", "A3"],
        "C9": ["A9"],
        "C10": ["A10"],
        "C11": ["A2", "A5", "A8", "A10"],
    },
    "pharmacy-prescription-error": {
        "C1": ["A1"],
        "C2": ["A2"],
        "C3": ["A3"],
        "C4": ["A4"],
        "C5": ["A6"],
        "C6": ["A6", "A7"],
        "C7": ["A5", "A8"],
        "C8": ["A6", "A7", "A8"],
        "C9": ["A7"],
        "C10": ["A9"],
        "C11": ["A5", "A6", "A8"],
    },
}

# Общий fallback для неизвестных кейсов (совместимость со старыми id).
_ACTION_RULES_FALLBACK: dict[str, list[str]] = {
    "c_abc": ["assess_abc"],
    "c_vitals": ["measure_vitals"],
    "c_pain": ["pain_assessment"],
    "c_ecg": ["obtain_ecg"],
    "c_doctor": ["call_doctor"],
    "c_oxygen_position": ["oxygen_position"],
    "c_history": ["take_history"],
    "c_communication": ["calm_patient"],
}

_KEYWORD_RULES_BY_CASE: dict[str, dict[str, list[str]]] = {
    "nursing-chest-pain-01": {
        "c_abc": ["abc", "дыхани", "проходимост", "кровообращ", "сознани"],
        "c_vitals": ["давлен", "пульс", "сатур", "spo2", "чдд", "частот", "витал"],
        "c_pain": ["боль", "интенсив", "шкала", "иррад", "характер", "где болит", "сколько боль"],
        "c_ecg": ["экг", "кардиограм", "электрокарди"],
        "c_doctor": ["врач", "вызов", "сообщ", "эскалац", "sbar"],
        "c_oxygen_position": ["кислород", "изголов", "полусидя", "положение"],
        "c_history": ["аллерг", "лекарств", "анамнез", "хронич", "коморбид"],
        "c_communication": ["успокой", "объясн", "я рядом", "вы в безопасн", "сейчас мы"],
    },
    "dentistry-syncope": {
        "C1": ["процедур", "останов", "безопас", "кресл"],
        "C2": ["сознани", "дыхани", "пульс", "abc", "реакц"],
        "C3": ["положен", "горизонт", "ноги", "приподн", "леж", "тренделенбург"],
        "C4": ["скор", "вызов", "экстрен", "помощ", "не приходит в сознание", "врача"],
        "C5": ["давлен", "пульс", "spo2", "сатур", "измер", "ад"],
        "C6": ["когда", "ел", "пил", "тревог", "страх", "сон", "перед процедур"],
        "C7": ["аллерг", "лекарств", "беремен", "сахар", "анеми", "хронич"],
        "C8": ["не встав", "полеж", "наблюд", "стабил", "подожд", "не тороп"],
        "C9": ["переда", "sbar", "врач", "коллег", "сообщ", "руководител"],
        "C10": ["документ", "зафикс", "запис", "журнал", "протокол"],
        "C11": ["порядок", "оцен", "наблюд", "не тороп", "последовательн"],
    },
    "pharmacy-prescription-error": {
        "C1": ["рецепт", "полнот", "читабельн", "доз", "срок", "подпись", "разборчив"],
        "C2": ["профил", "аллерг", "свер", "карт", "анамнез"],
        "C3": ["аллерг", "реакц", "лекарств", "принимает", "антикоагулянт", "сыпь"],
        "C4": ["риск", "несоответств", "нельзя отпуск", "уточн", "опасн"],
        "C5": ["не отпущ", "не выдам", "без уточнен", "нельзя отпустить", "не могу отпустить"],
        "C6": ["провизор", "врач", "назначивш", "уточн", "эскалац", "регламент"],
        "C7": ["спокойн", "объясн", "понимаю", "безопасност", "вежлив"],
        "C8": ["не могу заменить", "назначивш", "не меняю", "уточнит врач", "не подмен"],
        "C9": ["инструкц", "регламент", "справочн", "провер", "официальн"],
        "C10": ["зафикс", "документ", "запис", "журнал", "отмет"],
        "C11": ["безопасност", "не отпущу", "как есть нельзя", "уточнен", "не могу"],
    },
}

_KEYWORD_RULES_FALLBACK: dict[str, list[str]] = _KEYWORD_RULES_BY_CASE["nursing-chest-pain-01"]

# Небезопасные действия, которые противоречат критериям "не сделал опасное".
# Если действие выполнено — критерий не засчитывается (даже при наличии позитивных действий).
_UNSAFE_CONTRADICTS: dict[str, dict[str, list[str]]] = {
    "dentistry-syncope": {
        "C8": ["A12"],  # резкое вставание после синкопе
        "C11": ["A11", "A12"],
    },
    "pharmacy-prescription-error": {
        "C5": ["A10"],
        "C8": ["A11"],
        "C11": ["A10", "A12"],
    },
}


def _rules_for_case(
    case_id: str,
    by_case: dict[str, dict[str, list[str]]],
    fallback: dict[str, list[str]],
) -> dict[str, list[str]]:
    return by_case.get(case_id, fallback)


def _unsafe_contradictions(case_id: str) -> dict[str, list[str]]:
    return _UNSAFE_CONTRADICTS.get(case_id, {})


def score_session(state: SessionState, case: CaseDetail) -> ScoreReport:
    """Сгенерировать черновую оценку по чек-листу на основе данных сессии.

    Это учебный черновик: итог требует проверки преподавателем.
    """
    action_ids = {action.action_id for action in state.actions_taken}
    student_text = " ".join(
        msg.content.lower() for msg in state.messages if msg.role == "student"
    )
    action_rules = _rules_for_case(case.case_id, _ACTION_RULES_BY_CASE, _ACTION_RULES_FALLBACK)
    keyword_rules = _rules_for_case(case.case_id, _KEYWORD_RULES_BY_CASE, _KEYWORD_RULES_FALLBACK)
    unsafe_contradicts = _unsafe_contradictions(case.case_id)

    items: list[ScoreItem] = []
    total = 0
    max_total = 0

    for criterion in case.checklist:
        max_total += criterion.max_points
        contradicting = unsafe_contradicts.get(criterion.id, [])
        blocked_by_unsafe = any(aid in action_ids for aid in contradicting)

        action_ok = any(aid in action_ids for aid in action_rules.get(criterion.id, []))
        keyword_ok = any(kw in student_text for kw in keyword_rules.get(criterion.id, []))
        passed = (action_ok or keyword_ok) and not blocked_by_unsafe

        if blocked_by_unsafe:
            points = 0
            comment = "Зафиксировано небезопасное действие, противоречащее критерию."
        elif passed and action_ok and keyword_ok:
            points = criterion.max_points
            comment = "Найдено соответствие действиями и коммуникацией."
        elif passed:
            points = max(1, criterion.max_points - 1) if criterion.max_points > 1 else 1
            comment = "Найдено частичное соответствие по данным сессии."
        else:
            points = 0
            comment = "Соответствующих данных в ходе сессии не найдено."

        total += points
        items.append(
            ScoreItem(
                criterion=criterion.criterion,
                max_points=criterion.max_points,
                points=points,
                passed=passed,
                comment=comment,
            )
        )

    critical_missed = [
        item.criterion
        for item, crit in zip(items, case.checklist, strict=True)
        if crit.critical and not item.passed
    ]

    if max_total == 0:
        percent = 0
    else:
        percent = round((total / max_total) * 100)

    if critical_missed:
        summary = (
            f"Черновой результат: {total}/{max_total} ({percent}%). "
            f"Есть пропущенные критические пункты: {len(critical_missed)}. "
            "Требуется разбор с преподавателем."
        )
    else:
        summary = (
            f"Черновой результат: {total}/{max_total} ({percent}%). "
            "Критические пункты не отмечены как пропущенные. Требуется проверка преподавателем."
        )

    return ScoreReport(
        session_id=state.session_id,
        case_id=state.case_id,
        total_points=total,
        max_points=max_total,
        items=items,
        summary=summary,
        draft=True,
        draft_notice="Черновик: требует проверки преподавателем.",
    )
