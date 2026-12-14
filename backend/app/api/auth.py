"""Маршруты аутентификации: вход, выход, текущий пользователь.

Роутер не знает о префиксе /api — его подключает main.py. Это упрощает
сборку приложения и избегает дублирования префиксов.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import cast

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core.deps import CSRF_COOKIE, SID_COOKIE, get_current_user, verify_csrf
from app.core.rate_limit import LoginRateLimiter, get_login_rate_limiter
from app.core.security import new_csrf_token, new_token, token_hash, verify_password
from app.db.models import UserRow
from app.db.session import get_db
from app.models.schemas import LoginRequest, UserPublic, UserRole
from app.repositories.audit import AuditRepository
from app.repositories.auth import AuthSessionRepository
from app.repositories.users import UserRepository

router = APIRouter()

# Единый текст ошибки, чтобы ответ не подсказывал, что именно неверно.
_INVALID_CREDENTIALS_DETAIL = "Неверный email или пароль"

# Фиктивный хеш для выравнивания времени ответа, когда email не найден.
# Без этого ветка "пользователь не существует" была бы заметно быстрее.
_DUMMY_PASSWORD_HASH = (
    "scrypt$16384$8$1$rxYF29BwKMettoR0oRjwUQ==$ms8rXopx95tDd08tC3O7mnl2cGFvcoFyHVAA9JMC4QQ="
)


def _user_public(user: UserRow) -> UserPublic:
    """Преобразует ORM-строку в публичную схему без секретных полей."""
    return UserPublic(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        role=cast(UserRole, user.role),
        is_active=user.is_active,
    )


def _set_auth_cookies(response: Response, *, session_token: str, csrf_token: str) -> None:
    """Устанавливает cookie сессии и CSRF с едиными параметрами безопасности.

    Session-cookie HttpOnly, чтобы JS не мог прочитать токен. CSRF-cookie
    доступен клиентскому JS, чтобы тот передал значение в заголовке.
    """
    settings = get_settings()
    max_age = settings.auth_session_ttl_hours * 3600
    secure = settings.auth_cookie_secure
    response.set_cookie(
        key=SID_COOKIE,
        value=session_token,
        httponly=True,
        samesite="lax",
        secure=secure,
        max_age=max_age,
        path="/",
    )
    response.set_cookie(
        key=CSRF_COOKIE,
        value=csrf_token,
        httponly=False,
        samesite="lax",
        secure=secure,
        max_age=max_age,
        path="/",
    )


def _clear_auth_cookies(response: Response) -> None:
    """Удаляет auth-cookie на клиенте при выходе или инвалидной сессии."""
    response.delete_cookie(key=SID_COOKIE, path="/")
    response.delete_cookie(key=CSRF_COOKIE, path="/")


@router.post("/auth/login", response_model=UserPublic)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    rate_limiter: LoginRateLimiter = Depends(get_login_rate_limiter),
) -> UserPublic:
    """Проверяет учётные данные, создаёт серверную сессию и ставит cookie.

    При неверных данных возвращает одинаковую ошибку и пишет audit-событие
    без пароля и токена. Это не даёт подтвердить существование аккаунта.
    """
    settings = get_settings()
    users = UserRepository(db)
    audit = AuditRepository(db)
    client_ip = request.client.host if request.client else None
    user_agent = request.headers.get("user-agent")

    # Brute-force guard: проверяем до обращения к БД и до проверки пароля.
    await rate_limiter.check(ip=client_ip, email=payload.email)

    user = await users.get_by_email(payload.email)

    # При неизвестном email всё равно выполняем проверку хеша, чтобы время
    # ответа было ближе к обычному и сложнее было перебирать аккаунты.
    if user is None:
        verify_password(payload.password, _DUMMY_PASSWORD_HASH)
        await audit.add(
            actor_id=None,
            actor_role=None,
            event_type="auth.login.failure",
            object_type="user",
            object_id=None,
            ip=client_ip,
            meta={"reason": "invalid_credentials"},
        )
        # Фиксируем событие до выброса 401: иначе get_db откатит транзакцию
        # и неудачный вход не останется в аудите — а именно он и нужен.
        await db.commit()
        raise HTTPException(status_code=401, detail=_INVALID_CREDENTIALS_DETAIL)

    password_ok = verify_password(payload.password, user.password_hash)
    if not password_ok or not user.is_active:
        # Неактивный пользователь получает тот же ответ, что и неверный пароль.
        await audit.add(
            actor_id=None,
            actor_role=None,
            event_type="auth.login.failure",
            object_type="user",
            object_id=user.id if password_ok else None,
            ip=client_ip,
            meta={"reason": "invalid_credentials"},
        )
        await db.commit()
        raise HTTPException(status_code=401, detail=_INVALID_CREDENTIALS_DETAIL)

    session_token = new_token()
    csrf_token = new_csrf_token()
    expires_at = datetime.now(UTC) + timedelta(hours=settings.auth_session_ttl_hours)

    await AuthSessionRepository(db).create(
        user_id=user.id,
        token_hash=token_hash(session_token),
        expires_at=expires_at,
        ip=client_ip,
        user_agent=user_agent,
    )
    await audit.add(
        actor_id=user.id,
        actor_role=user.role,
        event_type="auth.login.success",
        object_type="user",
        object_id=user.id,
        ip=client_ip,
        meta={},
    )

    _set_auth_cookies(response, session_token=session_token, csrf_token=csrf_token)
    return _user_public(user)


@router.post("/auth/logout", status_code=204, dependencies=[Depends(verify_csrf)])
async def logout(
    request: Request,
    response: Response,
    current_user: UserRow = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Отзывает текущую auth-сессию и удаляет cookie.

    Требует аутентификации, чтобы logout не маскировал состояние сессии
    для случайных запросов без контекста пользователя.
    """
    token = request.cookies.get(SID_COOKIE)
    if token:
        # Отзываем только текущую сессию, не все: пользователь может быть
        # залогинен в другом браузере, и тот вход должен остаться живым.
        await AuthSessionRepository(db).revoke(token_hash(token), datetime.now(UTC))

    await AuditRepository(db).add(
        actor_id=current_user.id,
        actor_role=current_user.role,
        event_type="auth.logout",
        object_type="user",
        object_id=current_user.id,
        ip=request.client.host if request.client else None,
        meta={},
    )

    _clear_auth_cookies(response)
    response.status_code = 204
    return response


@router.get("/auth/me", response_model=UserPublic)
async def me(current_user: UserRow = Depends(get_current_user)) -> UserPublic:
    """Возвращает публичные данные текущего пользователя.

    Эндпоинт нужен фронтенду для восстановления состояния после перезагрузки.
    """
    return _user_public(current_user)
