from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import (
    ActionRow,
    MessageRow,
    RedFlagRow,
    ScoreReportRow,
    SessionRow,
)


@dataclass(slots=True)
class SessionData:
    """Полный снимок сессии для восстановления состояния в движке.

    Держим строки БД как есть, чтобы не дублировать маппинг между слоями.
    """

    row: SessionRow
    messages: list[MessageRow]
    actions: list[ActionRow]
    red_flags: list[RedFlagRow]


class SessionRepository:
    """Доступ к сессиям и их журналам.

    Репозиторий не владеет транзакцией: commit делает зависимость get_db,
    чтобы несколько операций одного запроса жили в одной транзакции.
    """

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def create(
        self,
        *,
        session_id: str,
        user_id: str,
        case_id: str,
        status: str,
        started_at: datetime,
        updated_at: datetime,
        state_schema_version: int,
    ) -> None:
        """Создать строку сессии с явно заданными идентификатором и временем.

        Время приходит от вызывающего кода, чтобы доменная логика и запись в БД
        использовали один и тот же момент.
        """
        self._db.add(
            SessionRow(
                id=session_id,
                user_id=user_id,
                case_id=case_id,
                status=status,
                state_schema_version=state_schema_version,
                started_at=started_at,
                updated_at=updated_at,
            )
        )

    async def get(self, session_id: str) -> SessionRow | None:
        """Вернуть строку сессии или None, если её нет."""
        return await self._db.get(SessionRow, session_id)

    async def load(self, session_id: str) -> SessionData | None:
        """Загрузить сессию вместе с журналами.

        Сообщения сортируются по seq, потому что порядок диалога — часть
        учебного контекста. Действия и red flags сортируются по времени и id,
        чтобы результат был детерминированным при одинаковых метках времени.
        """
        row = await self.get(session_id)
        if row is None:
            return None

        messages = list(
            (
                await self._db.execute(
                    select(MessageRow)
                    .where(MessageRow.session_id == session_id)
                    .order_by(MessageRow.seq.asc())
                )
            )
            .scalars()
            .all()
        )
        actions = list(
            (
                await self._db.execute(
                    select(ActionRow)
                    .where(ActionRow.session_id == session_id)
                    .order_by(ActionRow.performed_at.asc(), ActionRow.id.asc())
                )
            )
            .scalars()
            .all()
        )
        red_flags = list(
            (
                await self._db.execute(
                    select(RedFlagRow)
                    .where(RedFlagRow.session_id == session_id)
                    .order_by(RedFlagRow.detected_at.asc(), RedFlagRow.id.asc())
                )
            )
            .scalars()
            .all()
        )
        return SessionData(row=row, messages=messages, actions=actions, red_flags=red_flags)

    async def add_message(
        self,
        session_id: str,
        role: str,
        content: str,
        created_at: datetime,
    ) -> None:
        """Добавить сообщение, вычислив следующий seq внутри БД-запроса.

        MAX(seq)+1 не защищает от гонки на 100%, поэтому уникальный индекс
        (session_id, seq) в схеме остаётся последней линией защиты.
        """
        next_seq_result = await self._db.execute(
            select(func.coalesce(func.max(MessageRow.seq), 0) + 1).where(
                MessageRow.session_id == session_id
            )
        )
        next_seq = int(next_seq_result.scalar_one())
        self._db.add(
            MessageRow(
                session_id=session_id,
                seq=next_seq,
                role=role,
                content=content,
                created_at=created_at,
            )
        )

    async def add_action(
        self,
        session_id: str,
        action_id: str,
        label: str,
        note: str | None,
        performed_at: datetime,
    ) -> None:
        """Зафиксировать действие студента в журнале сессии."""
        self._db.add(
            ActionRow(
                session_id=session_id,
                action_id=action_id,
                label=label,
                note=note,
                performed_at=performed_at,
            )
        )

    async def add_red_flag(
        self,
        session_id: str,
        flag_id: str,
        description: str,
        detected_at: datetime,
        source: str,
    ) -> None:
        """Зафиксировать сработавший red flag как отдельное событие."""
        self._db.add(
            RedFlagRow(
                session_id=session_id,
                flag_id=flag_id,
                description=description,
                detected_at=detected_at,
                source=source,
            )
        )

    async def update_status(self, session_id: str, status: str, updated_at: datetime) -> None:
        """Обновить статус сессии и время изменения.

        Явная загрузка строки нужна, чтобы не строить raw SQL UPDATE и при этом
        не терять контроль над тем, какие поля меняются.
        """
        row = await self.get(session_id)
        if row is None:
            return
        row.status = status
        row.updated_at = updated_at

    async def save_score_report(self, session_id: str, payload: dict[str, object]) -> None:
        """Сохранить отчёт по сессии с upsert по session_id.

        Уникальный индекс на session_id не даёт задвоить отчёт, а выбор
        update/insert через чтение оставляет код переносимым между SQLite и PostgreSQL.
        """
        existing = (
            await self._db.execute(
                select(ScoreReportRow).where(ScoreReportRow.session_id == session_id)
            )
        ).scalar_one_or_none()
        if existing is None:
            self._db.add(
                ScoreReportRow(
                    id=str(uuid4()),
                    session_id=session_id,
                    payload=payload,
                    created_at=datetime.now(UTC),
                )
            )
            return
        existing.payload = payload

    async def get_score_report(self, session_id: str) -> dict[str, object] | None:
        """Вернуть сохранённый payload отчёта или None."""
        row = (
            await self._db.execute(
                select(ScoreReportRow).where(ScoreReportRow.session_id == session_id)
            )
        ).scalar_one_or_none()
        if row is None:
            return None
        # JSON-колонка возвращает dict; приводим тип для mypy и callers.
        return dict(row.payload)

    async def list_by_user(self, user_id: str) -> list[SessionRow]:
        """Вернуть сессии пользователя, самые свежие первыми.

        Сортировка по started_at упрощает показ истории в личном кабинете.
        """
        result = await self._db.execute(
            select(SessionRow)
            .where(SessionRow.user_id == user_id)
            .order_by(SessionRow.started_at.desc(), SessionRow.id.desc())
        )
        return list(result.scalars().all())
