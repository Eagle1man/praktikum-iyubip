from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import CURRENT_STATE_SCHEMA_VERSION
from app.models.schemas import (
    ActionRequest,
    CaseDetail,
    ChatMessage,
    SessionState,
)
from app.providers.base import LLMProvider
from app.repositories.sessions import (
    SessionData,
    SessionRepository,
)
from app.services.case_store import get_case


class UnsupportedSessionSchemaVersionError(ValueError, KeyError):
    """Кейс создан с неподдерживаемой версией state_schema."""

    def __str__(self) -> str:
        # KeyError.__str__ возвращает repr(args[0]) в кавычках; для нужного
        # чистого текстового сообщения для API/логов/тестов.
        return str(self.args[0]) if self.args else ""


def _utcnow() -> datetime:
    return datetime.now(UTC)


class CaseEngine:
    """Движок учебной сессии по кейсу.

    Хранит прогресс сессии и применяет детерминированные правила (red flags,
    переходы статусов). Итоговая оценка остаётся за преподавателем.
    """

    def __init__(self, db: AsyncSession) -> None:
        self._db = db
        self._repo = SessionRepository(db)

    async def _load(self, session_id: str) -> tuple[SessionData, CaseDetail]:
        data = await self._repo.load(session_id)
        if data is None:
            raise KeyError(f"Сессия {session_id!r} не найдена")
        version = data.row.state_schema_version
        if version is None:
            # Совместимость с легаси/частичными сессиями: считаем версией 1.
            version = CURRENT_STATE_SCHEMA_VERSION
        if version > CURRENT_STATE_SCHEMA_VERSION:
            raise UnsupportedSessionSchemaVersionError(
                "версия состояния сессии не поддерживается"
            )
        case = get_case(data.row.case_id)
        if case is None:
            # Кейс удалён или переименован в контенте: сессия уже никому не нужна.
            raise ValueError(f"Кейс {data.row.case_id!r} не найден")
        return data, case

    @staticmethod
    def _to_state(data: SessionData, case: CaseDetail) -> SessionState:
        vitals_raw = case.patient_card.get("vitals_on_arrival", {})
        vitals = (
            {str(key): str(value) for key, value in vitals_raw.items()}
            if isinstance(vitals_raw, dict)
            else {}
        )
        return SessionState(
            session_id=data.row.id,
            case_id=data.row.case_id,
            status=data.row.status,
            started_at=data.row.started_at,
            updated_at=data.row.updated_at,
            messages=[ChatMessage(role=m.role, content=m.content) for m in data.messages],
            actions_taken=[
                {
                    "action_id": a.action_id,
                    "label": a.label,
                    "performed_at": a.performed_at,
                    "note": a.note,
                }
                for a in data.actions
            ],
            red_flags_triggered=[
                {
                    "flag_id": f.flag_id,
                    "description": f.description,
                    "detected_at": f.detected_at,
                    "source": f.source,
                }
                for f in data.red_flags
            ],
            available_actions=list(case.actions),
            vitals=vitals,
        )

    async def get_session(self, session_id: str) -> SessionState:
        data, case = await self._load(session_id)
        return self._to_state(data, case)

    async def start_session(self, case_id: str, user_id: str) -> SessionState:
        case = get_case(case_id)
        if case is None:
            raise ValueError(f"Кейс {case_id!r} не найден")

        now = _utcnow()
        session_id = str(_new_session_id())
        await self._repo.create(
            session_id=session_id,
            user_id=user_id,
            case_id=case_id,
            status="briefing",
            started_at=now,
            updated_at=now,
            state_schema_version=CURRENT_STATE_SCHEMA_VERSION,
        )
        await self._repo.add_message(
            session_id, "system", self._build_briefing(case), now
        )
        await self._repo.add_message(
            session_id,
            "patient",
            "Здравствуйте... Мне очень плохо. У меня сильно болит в груди, "
            "тяжело дышать.",
            now,
        )
        data, loaded = await self._load(session_id)
        return self._to_state(data, loaded)

    async def post_message(
        self, session_id: str, message: ChatMessage, provider: LLMProvider
    ) -> SessionState:
        data, case = await self._load(session_id)
        if data.row.status == "debrief":
            raise ValueError("Сессия уже завершена, отправка сообщений недоступна")

        now = _utcnow()
        content = message.content.strip()
        if not content:
            raise ValueError("Сообщение не может быть пустым")
        await self._repo.add_message(session_id, "student", content, now)
        await self._detect_red_flags(session_id, data, case, content, source="student_message")

        # Провайдер получает историю до текущего ответа и контекст кейса.
        history = [ChatMessage(role=m.role, content=m.content) for m in data.messages]
        history.append(ChatMessage(role="student", content=content))
        context = self._build_context(data, case, role="patient")

        reply = provider.generate(history, context)
        await self._repo.add_message(session_id, "patient", reply, _utcnow())
        await self._repo.update_status(session_id, "active", _utcnow())

        fresh, loaded = await self._load(session_id)
        return self._to_state(fresh, loaded)

    async def post_action(self, session_id: str, action: ActionRequest) -> SessionState:
        data, case = await self._load(session_id)
        if data.row.status == "debrief":
            raise ValueError("Сессия уже завершена, действия недоступны")

        case_action = next((a for a in case.actions if a.action_id == action.action_id), None)
        if case_action is None:
            raise ValueError(f"Действие {action.action_id!r} не найдено в кейсе")

        now = _utcnow()
        already = any(log.action_id == action.action_id for log in data.actions)
        if not already:
            await self._repo.add_action(
                session_id, case_action.action_id, case_action.label, action.note, now
            )

        await self._repo.add_message(
            session_id,
            "system",
            f"Действие выполнено: {case_action.label}. {case_action.description}",
            now,
        )
        await self._detect_red_flags(
            session_id,
            data,
            case,
            case_action.action_id + " " + case_action.label + " " + case_action.description,
            source="action",
        )
        await self._repo.update_status(session_id, "active", _utcnow())

        fresh, loaded = await self._load(session_id)
        return self._to_state(fresh, loaded)

    async def debrief(self, session_id: str, provider: LLMProvider) -> SessionState:
        data, case = await self._load(session_id)
        if data.row.status != "debrief":
            history = [ChatMessage(role=m.role, content=m.content) for m in data.messages]
            context = self._build_context(data, case, role="examiner")
            summary = provider.generate(history, context)
            await self._repo.add_message(
                session_id,
                "examiner",
                "Черновик сессии (учебный режим). " + summary,
                _utcnow(),
            )
            await self._repo.update_status(session_id, "debrief", _utcnow())

        fresh, loaded = await self._load(session_id)
        return self._to_state(fresh, loaded)

    def _build_briefing(self, case: CaseDetail) -> str:
        goals = "; ".join(case.learning_goals[:3])
        vitals = case.patient_card.get("vitals_on_arrival", {})
        vitals_text = (
            ", ".join(f"{k}: {v}" for k, v in vitals.items()) if isinstance(vitals, dict) else ""
        )
        return (
            f"Профиль кейса: {case.title}. "
            f"Ситуация: {case.short_description} "
            f"Пациентка: {case.patient_card.get('age')} лет, "
            f"жалоба: {case.patient_card.get('complaint')}. "
            f"Показатели на поступлении: {vitals_text}. "
            f"Цель: {goals}. "
            "Важно: учебная симуляция, не для реальной медицинской практики."
        )

    @staticmethod
    def _build_context(data: SessionData, case: CaseDetail, role: str) -> dict[str, object]:
        return {
            "role": role,
            "case_id": case.case_id,
            "case_title": case.title,
            "patient_card": case.patient_card,
            "fact_sheet": case.fact_sheet,
            "checklist": [item.model_dump() for item in case.checklist],
            "red_flags": [rf.description for rf in case.red_flags],
            "red_flags_triggered": [rf.flag_id for rf in data.red_flags],
            "actions_taken": [a.action_id for a in data.actions],
            "tutor_hints": case.tutor_hints,
            "status": data.row.status,
        }

    async def _detect_red_flags(
        self,
        session_id: str,
        data: SessionData,
        case: CaseDetail,
        text: str,
        source: str,
    ) -> None:
        lower = text.lower()
        # Ключевые слова выводятся из trigger/description самих кейсов (content/cases).
        # Это эвристика для учебной обратной связи, не клиническое решение.
        keyword_map: dict[str, list[str]] = {
            # nursing-chest-pain-01
            "rf_chest_pressure": [
                "грудин",
                "давящ",
                "давит",
                "жжёт",
                "жмет",
                "иррадиа",
                "левую руку",
                "в руку",
            ],
            "rf_dyspnea": ["одыш", "дыш", "не хватает воздуха", "sat", "spo2", "сатурац", "синеет"],
            "rf_sweat_nausea": ["пот", "тошно", "рвот", "холодный пот"],
            "rf_instability": ["давлен", "160/95", "гипертен", "7/10", "сильная боль", "обморок"],
            # dentistry-syncope
            "rf_dent_1": [
                "потеря сознания",
                "потерял сознание",
                "потеряла сознание",
                "обморок",
                "без сознания",
            ],
            "rf_dent_2": [
                "побледн",
                "холодный пот",
                "липкий пот",
                "слабост",
                "головокруж",
                "дурно",
            ],
            "rf_dent_3": [
                "брадикард",
                "90/60",
                "давление упал",
                "низкое давление",
                "пульс 52",
                "52 уд",
            ],
            "rf_dent_4": [
                "не приходит в сознание",
                "не восстанов",
                "без сознания 1",
                "не очнулся",
                "не приходит",
            ],
            "rf_dent_5": ["нет дыхания", "не дышит", "нет пульса", "апноэ", "не дыш"],
            "rf_dent_6": [
                "резко встал",
                "резко встать",
                "встал сразу",
                "поднялся сразу",
                "резко поднял",
            ],
            # pharmacy-prescription-error
            "rf_pharm_1": ["аллерг", "пенициллин", "крапивниц", "амоксициллин"],
            "rf_pharm_2": [
                "неразборчив",
                "не указана длительность",
                "нет длительности",
                "непонятна доза",
                "доза не указана",
                "длительность не указана",
            ],
            "rf_pharm_3": ["сыпь", "высыпан", "крапивниц", "реакц"],
            "rf_pharm_4": ["антикоагулянт", "взаимодейств", "совместим"],
            "rf_pharm_5": [
                "отпустите как есть",
                "просто отпустите",
                "быстрее отпустите",
                "отпустите быстрее",
                "без уточнения отпуст",
                "отпустить без уточнения",
            ],
        }
        # Маппинг по action_id (надёжнее, чем по label) и по подстроке label.
        # Ключи объединены по всем кейсам: лишние flag_id отфильтруются по кейсу.
        action_id_flag_map: dict[str, list[str]] = {
            # nursing-chest-pain-01
            "measure_vitals": ["rf_instability", "rf_dyspnea"],
            "pain_assessment": ["rf_chest_pressure"],
            "assess_abc": ["rf_dyspnea"],
            # dentistry-syncope / pharmacy-prescription-error
            "A1": ["rf_pharm_2"],
            "A2": ["rf_dent_1", "rf_dent_5", "rf_pharm_1"],
            "A3": ["rf_pharm_1", "rf_pharm_3", "rf_pharm_4"],
            "A4": ["rf_pharm_1", "rf_pharm_2", "rf_pharm_4"],
            "A5": ["rf_dent_3"],
            "A6": ["rf_dent_4", "rf_dent_5"],
            "A7": ["rf_dent_2"],
            "A10": ["rf_pharm_1", "rf_pharm_2", "rf_pharm_5"],
            "A11": ["rf_dent_2"],
            "A12": ["rf_dent_6", "rf_pharm_3", "rf_pharm_5"],
        }
        action_label_flag_map: dict[str, list[str]] = {
            "измерить витальные показатели": ["rf_instability", "rf_dyspnea"],
            "оценить боль": ["rf_chest_pressure"],
            "оценить abc": ["rf_dyspnea"],
        }
        already = {event.flag_id for event in data.red_flags}
        action_id = lower.split(" ", 1)[0] if source == "action" else ""
        for flag in case.red_flags:
            if flag.id in already:
                continue
            keywords = keyword_map.get(flag.id, [flag.trigger.lower()])
            matched = any(keyword in lower for keyword in keywords)
            if not matched and source == "action":
                for mapped_action_id, flag_ids in action_id_flag_map.items():
                    if flag.id in flag_ids and action_id == mapped_action_id.lower():
                        matched = True
                        break
                if not matched:
                    for action_label, flag_ids in action_label_flag_map.items():
                        if flag.id in flag_ids and action_label in lower:
                            matched = True
                            break
            if matched:
                await self._repo.add_red_flag(
                    session_id, flag.id, flag.description, _utcnow(), source
                )


def _new_session_id() -> str:
    from uuid import uuid4

    return str(uuid4())
