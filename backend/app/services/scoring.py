from __future__ import annotations

from app.models.schemas import CaseDetail, ScoreItem, ScoreReport, SessionState


# Соответствие пунктов чек-листа действиям/ключевым словам в сообщениях студента.
_ACTION_RULES: dict[str, list[str]] = {
    "c_abc": ["assess_abc"],
    "c_vitals": ["measure_vitals"],
    "c_pain": ["pain_assessment"],
    "c_ecg": ["obtain_ecg"],
    "c_doctor": ["call_doctor"],
    "c_oxygen_position": ["oxygen_position"],
    "c_history": ["take_history"],
    "c_communication": ["calm_patient"],
}

_KEYWORD_RULES: dict[str, list[str]] = {
    "c_abc": ["abc", "дыхани", "проходимост", "кровообращ", "сознани"],
    "c_vitals": ["давлен", "пульс", "сатурац", "spo2", "чдд", "частот", "витальн"],
    "c_pain": ["боль", "интенсив", "шкал", "иррадиа", "характер", "где болит", "сколько балл"],
    "c_ecg": ["экг", "кардиограмм", "электрокардио"],
    "c_doctor": ["врач", "вызов", "сообщ", "эскалац", "sbar"],
    "c_oxygen_position": ["кислород", "изголов", "полусидя", "положение"],
    "c_history": ["аллерг", "анамнез", "лекарств", "хронич", "заболеван"],
    "c_communication": ["успокой", "объясн", "я помог", "вы в безопас", "сейчас мы"],
}


def score_session(state: SessionState, case: CaseDetail) -> ScoreReport:
    """Сформировать черновую оценку по чек-листу на основе логов сессии.

    Это учебный черновик: итог требует проверки преподавателем.
    """
    action_ids = {action.action_id for action in state.actions_taken}
    student_text = " ".join(
        msg.content.lower() for msg in state.messages if msg.role == "student"
    )

    items: list[ScoreItem] = []
    total = 0
    max_total = 0

    for criterion in case.checklist:
        max_total += criterion.max_points
        action_ok = any(aid in action_ids for aid in _ACTION_RULES.get(criterion.id, []))
        keyword_ok = any(kw in student_text for kw in _KEYWORD_RULES.get(criterion.id, []))
        passed = action_ok or keyword_ok

        if passed and action_ok and keyword_ok:
            points = criterion.max_points
            comment = "Критерий подтверждён действием и коммуникацией."
        elif passed:
            points = max(1, criterion.max_points - 1) if criterion.max_points > 1 else 1
            comment = "Критерий частично подтверждён по логам сессии."
        else:
            points = 0
            comment = "Подтверждений в логах сессии не найдено."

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
            f"Есть пропущенные критические действия: {len(critical_missed)}. "
            "Требуется разбор с преподавателем."
        )
    else:
        summary = (
            f"Черновой результат: {total}/{max_total} ({percent}%). "
            "Критические действия по логам отмечены. Требуется проверка преподавателем."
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
