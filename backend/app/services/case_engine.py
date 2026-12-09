from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from threading import Lock
from uuid import uuid4

from app.models.schemas import (
    ActionRequest,
    CaseDetail,
    ChatMessage,
    RedFlagEvent,
    SessionActionLog,
    SessionState,
)
from app.providers.base import LLMProvider
from app.services.case_store import get_case


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


@dataclass
class SessionRecord:
    """Внутреннее состояние сессии в памяти."""

    session_id: str
    case: CaseDetail
    status: str
    started_at: datetime
    updated_at: datetime
    messages: list[ChatMessage] = field(default_factory=list)
    actions_taken: list[SessionActionLog] = field(default_factory=list)
    red_flags_triggered: list[RedFlagEvent] = field(default_factory=list)

    def to_state(self) -> SessionState:
        vitals_raw = self.case.patient_card.get("vitals_on_arrival", {})
        vitals = (
            {str(key): str(value) for key, value in vitals_raw.items()}
            if isinstance(vitals_raw, dict)
            else {}
        )
        return SessionState(
            session_id=self.session_id,
            case_id=self.case.case_id,
            status=self.status,  # type: ignore[arg-type]
            started_at=self.started_at,
            updated_at=self.updated_at,
            messages=list(self.messages),
            actions_taken=list(self.actions_taken),
            red_flags_triggered=list(self.red_flags_triggered),
            available_actions=list(self.case.actions),
            vitals=vitals,
        )


class CaseEngine:
    """Движок сценария: состояние сессии, сообщения, действия, red flags, debrief."""

    def __init__(self) -> None:
        self._sessions: dict[str, SessionRecord] = {}
        self._lock = Lock()

    def _get_record(self, session_id: str) -> SessionRecord:
        with self._lock:
            record = self._sessions.get(session_id)
        if record is None:
            raise KeyError(f"Сессия {session_id!r} не найдена")
        return record

    def get_session(self, session_id: str) -> SessionState:
        return self._get_record(session_id).to_state()

    def start_session(self, case_id: str) -> SessionState:
        case = get_case(case_id)
        if case is None:
            raise ValueError(f"Кейс {case_id!r} не найден")
        now = _utcnow()
        session_id = str(uuid4())
        briefing = self._build_briefing(case)
        record = SessionRecord(
            session_id=session_id,
            case=case,
            status="briefing",
            started_at=now,
            updated_at=now,
            messages=[
                ChatMessage(role="system", content=briefing),
                ChatMessage(
                    role="patient",
                    content=(
                        "Здравствуйте... мне очень плохо. У меня сильно болит в груди, "
                        "тяжело дышать."
                    ),
                ),
            ],
        )
        with self._lock:
            self._sessions[session_id] = record
        return record.to_state()

    def post_message(self, session_id: str, message: ChatMessage, provider: LLMProvider) -> SessionState:
        record = self._get_record(session_id)
        if record.status == "debrief":
            raise ValueError("Сессия уже завершена, отправка сообщений недоступна")
        if record.status == "briefing":
            record.status = "active"

        user_message = ChatMessage(role="student", content=message.content.strip())
        record.messages.append(user_message)
        self._detect_red_flags(record, user_message.content, source="student_message")

        context = self._build_context(record, role="patient")
        reply = provider.generate(record.messages, context)
        record.messages.append(ChatMessage(role="patient", content=reply))
        record.updated_at = _utcnow()
        return record.to_state()

    def post_action(self, session_id: str, action: ActionRequest) -> SessionState:
        record = self._get_record(session_id)
        if record.status == "debrief":
            raise ValueError("Сессия уже завершена, действия недоступны")
        if record.status == "briefing":
            record.status = "active"

        case_action = next((a for a in record.case.actions if a.action_id == action.action_id), None)
        if case_action is None:
            raise ValueError(f"Действие {action.action_id!r} не найдено в кейсе")

        already = any(log.action_id == action.action_id for log in record.actions_taken)
        if not already:
            record.actions_taken.append(
                SessionActionLog(
                    action_id=case_action.action_id,
                    label=case_action.label,
                    performed_at=_utcnow(),
                    note=action.note,
                )
            )
        record.messages.append(
            ChatMessage(
                role="system",
                content=f"Действие выполнено: {case_action.label}. {case_action.description}",
            )
        )
        self._detect_red_flags(record, case_action.label + " " + case_action.description, source="action")
        record.updated_at = _utcnow()
        return record.to_state()

    def debrief(self, session_id: str, provider: LLMProvider) -> SessionState:
        record = self._get_record(session_id)
        if record.status != "debrief":
            context = self._build_context(record, role="examiner")
            summary = provider.generate(record.messages, context)
            record.messages.append(
                ChatMessage(
                    role="examiner",
                    content=(
                        "Разбор сессии (учебный режим). " + summary
                    ),
                )
            )
            record.status = "debrief"
            record.updated_at = _utcnow()
        return record.to_state()

    def _build_briefing(self, case: CaseDetail) -> str:
        goals = "; ".join(case.learning_goals[:3])
        vitals = case.patient_card.get("vitals_on_arrival", {})
        vitals_text = ", ".join(f"{k}: {v}" for k, v in vitals.items()) if isinstance(vitals, dict) else ""
        return (
            f"Брифинг кейса: {case.title}. "
            f"Ситуация: {case.short_description} "
            f"Пациентка: {case.patient_card.get('age')} лет, жалоба: {case.patient_card.get('complaint')}. "
            f"Показатели при поступлении: {vitals_text}. "
            f"Цели: {goals}. "
            "Режим: учебная симуляция, не для реальной клинической практики."
        )

    def _build_context(self, record: SessionRecord, role: str) -> dict[str, object]:
        return {
            "role": role,
            "case_id": record.case.case_id,
            "case_title": record.case.title,
            "patient_card": record.case.patient_card,
            "fact_sheet": record.case.fact_sheet,
            "checklist": [item.model_dump() for item in record.case.checklist],
            "red_flags": [rf.description for rf in record.case.red_flags],
            "red_flags_triggered": [rf.flag_id for rf in record.red_flags_triggered],
            "actions_taken": [a.action_id for a in record.actions_taken],
            "tutor_hints": record.case.tutor_hints,
            "status": record.status,
        }

    def _detect_red_flags(self, record: SessionRecord, text: str, source: str) -> None:
        lower = text.lower()
        # Ключевые признаки, которые считаем распознаванием/проявлением red flag.
        keyword_map: dict[str, list[str]] = {
            "rf_chest_pressure": ["грудин", "давящ", "давит", "иррадиа", "левую руку", "в руку"],
            "rf_dyspnea": ["одыш", "дыш", "не хватает воздуха", "sat", "spo2", "сатурац"],
            "rf_sweat_nausea": ["пот", "тошнот", "рвот"],
            "rf_instability": ["давлен", "160/95", "гипертен", "7/10", "сильная боль", "витальн"],
        }
        # Действия, по смыслу выявляющие red flags (по id, через контекст вызова).
        action_flag_map: dict[str, list[str]] = {
            "измерить витальные показатели": ["rf_instability", "rf_dyspnea"],
            "оценить боль": ["rf_chest_pressure"],
            "оценить abc": ["rf_dyspnea"],
        }
        already = {event.flag_id for event in record.red_flags_triggered}
        for flag in record.case.red_flags:
            if flag.id in already:
                continue
            keywords = keyword_map.get(flag.id, [flag.trigger.lower()])
            matched = any(keyword in lower for keyword in keywords)
            if not matched and source == "action":
                for action_label, flag_ids in action_flag_map.items():
                    if flag.id in flag_ids and action_label in lower:
                        matched = True
                        break
            if matched:
                record.red_flags_triggered.append(
                    RedFlagEvent(
                        flag_id=flag.id,
                        description=flag.description,
                        detected_at=_utcnow(),
                        source=source,
                    )
                )


_engine = CaseEngine()


def get_engine() -> CaseEngine:
    return _engine


def reset_engine() -> None:
    """Сбросить singleton движка (для тестов)."""
    global _engine
    _engine = CaseEngine()
