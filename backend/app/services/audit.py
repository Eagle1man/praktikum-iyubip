"""Сервис аудита: фиксирует значимые действия пользователей и системы.

Почему отдельный модуль, а не прямые вызовы репозитория из роутеров:
- единое место, где перечислены допустимые типы событий (проще ревьюить и искать);
- единая точка вызова с фильтрацией метаданных;
- роутерам не нужно знать детали хранения аудита.

Содержимое пользовательских сообщений, пароли, токены, изображения и
производные проверки (чек-листы/подсказки) в аудит не попадают — это
требование безопасности и минимизации ПДн. Сам фильтр живёт в
`app/core/sanitize.py` и применяется также в репозитории, чтобы прямой вызов
не мог обойти защиту.
"""

from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.sanitize import sanitize_meta
from app.repositories.audit import AuditRepository

# Типы событий аудита. Строки, а не Enum: значения хранятся как есть в БД и
# должны оставаться читаемыми без миграции при добавлении нового события.
AUTH_LOGIN_SUCCESS = "auth.login.success"
AUTH_LOGIN_FAILURE = "auth.login.failure"
AUTH_LOGOUT = "auth.logout"
SESSION_START = "session.start"
SESSION_MESSAGE = "session.message"
SESSION_ACTION = "session.action"
SESSION_DEBRIEF = "session.debrief"
VISION_ANALYZE = "vision.analyze"
USER_CREATE = "user.create"
USER_DISABLE = "user.disable"
USER_ROLE_CHANGE = "user.role_change"


def safe_meta(**kwargs: object) -> dict[str, object]:
    """Собирает метаданные аудита, отбрасывая чувствительные ключи.

    Оставлено как удобный именованный вызов для точек аудита; сама фильтрация
    делегирована в `sanitize_meta`, чтобы не дублировать правила.
    """
    return sanitize_meta(dict(kwargs))


async def record(
    db: AsyncSession,
    *,
    actor_id: str | None,
    actor_role: str | None,
    event_type: str,
    object_type: str,
    object_id: str | None = None,
    ip: str | None = None,
    meta: dict[str, object] | None = None,
) -> None:
    """Записывает событие аудита.

    Тонкая обёртка над AuditRepository.add: держит вызовы в одном стиле.
    Commit выполняет вызывающий код/контекст сессии.
    """
    await AuditRepository(db).add(
        actor_id=actor_id,
        actor_role=actor_role,
        event_type=event_type,
        object_type=object_type,
        object_id=object_id,
        ip=ip,
        meta=meta or {},
    )
