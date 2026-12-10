"""Зависимости FastAPI для аутентификации, CSRF и проверки доступа.

Модуль держит только проверку запроса и ролей. Бизнес-логика и хранение
живут в репозиториях, чтобы auth-слой не знал детали схемы БД.
"""

from __future__ import annotations

import hmac
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime

from fastapi import Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import token_hash
from app.db.models import SessionRow, UserRow
from app.db.session import get_db
from app.repositories.auth import AuthSessionRepository
from app.repositories.sessions import SessionRepository
from app.repositories.users import UserRepository

SID_COOKIE = "praktikum_sid"
CSRF_COOKIE = "praktikum_csrf"
CSRF_HEADER = "X-CSRF-Token"

_SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


async def get_current_user(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> UserRow:
    """Возвращает текущего пользователя по серверной auth-сессии из cookie.

    Ошибки намеренно однотипные: не раскрываем, существует ли пользователь,
    активен ли он и найден ли токен. Так ответ нельзя использовать для перебора.
    """
    token = request.cookies.get(SID_COOKIE)
    if not token:
        raise HTTPException(status_code=401, detail="Требуется вход")

    auth_repo = AuthSessionRepository(db)
    auth_session = await auth_repo.get_active(token_hash(token), datetime.now(UTC))
    if auth_session is None:
        raise HTTPException(status_code=401, detail="Требуется вход")

    user = await UserRepository(db).get(auth_session.user_id)
    if user is None or not user.is_active:
        # Не различаем "нет пользователя" и "отключён", чтобы не давать лишний сигнал.
        raise HTTPException(status_code=401, detail="Требуется вход")
    return user


def require_roles(*roles: str) -> Callable[..., Awaitable[UserRow]]:
    """Создаёт зависимость, допускающую только перечисленные роли.

    Проверка роли идёт после аутентификации, чтобы 403 означал именно
    недостаток прав уже опознанного пользователя.
    """

    async def dependency(
        current_user: UserRow = Depends(get_current_user),
    ) -> UserRow:
        if current_user.role not in roles:
            raise HTTPException(status_code=403, detail="Недостаточно прав")
        return current_user

    return dependency


async def get_owned_session(
    session_id: str,
    user: UserRow,
    db: AsyncSession,
) -> SessionRow:
    """Возвращает сессию практикума, если пользователю разрешён доступ.

    Недоступная или чужая сессия отдаёт 404, а не 403: это не раскрывает
    существование объекта пользователям без права просмотра.
    """
    session_row = await SessionRepository(db).get(session_id)
    if session_row is None:
        raise HTTPException(status_code=404, detail="Сессия не найдена")

    if user.role == "admin":
        return session_row

    if user.role == "student":
        if session_row.user_id == user.id:
            return session_row
        raise HTTPException(status_code=404, detail="Сессия не найдена")

    if user.role == "teacher":
        # Преподаватель видит свою сессию и сессии привязанных студентов.
        if session_row.user_id == user.id:
            return session_row
        can_view = await UserRepository(db).teacher_can_view(user.id, session_row.user_id)
        if can_view:
            return session_row
        raise HTTPException(status_code=404, detail="Сессия не найдена")

    # Методист и неизвестные роли не получают доступ к чужим сессиям по умолчанию.
    raise HTTPException(status_code=404, detail="Сессия не найдена")


async def verify_csrf(request: Request) -> None:
    """Проверяет double-submit CSRF для небезопасных методов.

    Для GET/HEAD/OPTIONS проверки нет, потому что они не меняют состояние.
    Сравнение через compare_digest исключает тайминг-утечки при проверке токена.
    """
    if request.method in _SAFE_METHODS:
        return

    cookie_token = request.cookies.get(CSRF_COOKIE)
    header_token = request.headers.get(CSRF_HEADER)
    if not cookie_token or not header_token:
        raise HTTPException(status_code=403, detail="Неверный CSRF-токен")

    if not hmac.compare_digest(cookie_token, header_token):
        raise HTTPException(status_code=403, detail="Неверный CSRF-токен")
