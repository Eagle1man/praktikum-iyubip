from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.sanitize import sanitize_meta
from app.db.models import AuditEventRow


class AuditRepository:
    """Журнал аудита действий пользователей и системы.

    Пишем отдельные строки, а не лог-файл, чтобы события можно было
    фильтровать по пользователю/объекту и использовать в отчётности.
    """

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def add(
        self,
        *,
        actor_id: str | None,
        actor_role: str | None,
        event_type: str,
        object_type: str,
        object_id: str | None,
        ip: str | None,
        meta: dict[str, object] | None = None,
    ) -> None:
        """Добавить событие аудита.

        meta хранит небольшой структурированный контекст. Фильтрация здесь, а не
        только в сервисе: так прямой вызов репозитория тоже не запишет пароль,
        токен или текст сообщения.
        """
        self._db.add(
            AuditEventRow(
                actor_id=actor_id,
                actor_role=actor_role,
                event_type=event_type,
                object_type=object_type,
                object_id=object_id,
                ip=ip,
                meta=sanitize_meta(meta),
                created_at=datetime.now(UTC),
            )
        )
