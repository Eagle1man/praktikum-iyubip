"""Тесты аутентификации: логин, логаут, cookie, CSRF, аудит.

Покрывают контракт P1 разделы 3.1, 3.3, 3.4, 3.5, 5.9.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db.models import AuditEventRow, UserRow
from app.db.session import get_session_factory
from app.main import create_app
from tests.conftest import TEST_PASSWORD


def _csrf_headers(client: TestClient) -> dict[str, str]:
    """Достаёт CSRF-токен из cookie, чтобы передать его в заголовке double-submit."""
    token = client.cookies.get("praktikum_csrf")
    assert token, "CSRF-cookie praktikum_csrf должна быть установлена после входа"
    return {"X-CSRF-Token": token}


def _set_cookie_headers(response) -> list[str]:
    """Возвращает все Set-Cookie заголовки ответа."""
    # Starlette/HTTPX в TestClient хранит их в headers.get_list.
    return response.headers.get_list("set-cookie")


def _cookie_header(response, name: str) -> str:
    """Находит Set-Cookie заголовок для конкретной cookie."""
    for header in _set_cookie_headers(response):
        if header.lower().startswith(name.lower() + "="):
            return header
    return ""


async def test_login_success_sets_cookies_and_returns_user_public(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    # Успешный вход должен вернуть публичный профиль и выставить обе cookie.
    await seed_user("student@example.org", role="student", display_name="Иван Студентов")
    client = TestClient(create_app())

    response = client.post(
        "/api/auth/login",
        json={"email": "student@example.org", "password": TEST_PASSWORD},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["email"] == "student@example.org"
    assert body["display_name"] == "Иван Студентов"
    assert body["role"] == "student"
    assert body["is_active"] is True
    assert "id" in body
    # Пароль и его хэш никогда не должны утекать в публичный ответ.
    assert "password" not in body
    assert "password_hash" not in body

    # Cookie сессии и CSRF должны быть выставлены сервером.
    assert client.cookies.get("praktikum_sid")
    assert client.cookies.get("praktikum_csrf")

    sid_header = _cookie_header(response, "praktikum_sid").lower()
    csrf_header = _cookie_header(response, "praktikum_csrf").lower()
    assert sid_header, "Set-Cookie для praktikum_sid должен присутствовать"
    assert csrf_header, "Set-Cookie для praktikum_csrf должен присутствовать"
    # Сессионная cookie HttpOnly, чтобы JS не мог её прочитать.
    assert "httponly" in sid_header
    # CSRF-cookie намеренно НЕ HttpOnly: фронтенд читает её и кладёт в заголовок.
    assert "httponly" not in csrf_header


async def test_login_wrong_password_returns_401_same_message_as_unknown_user(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    # Нельзя раскрывать, существует ли пользователь: текст ошибки должен совпадать.
    await seed_user("known@example.org", role="student")
    client = TestClient(create_app())

    wrong_password = client.post(
        "/api/auth/login",
        json={"email": "known@example.org", "password": "wrong-password"},
    )
    unknown_user = client.post(
        "/api/auth/login",
        json={"email": "nobody@example.org", "password": "wrong-password"},
    )

    assert wrong_password.status_code == 401
    assert unknown_user.status_code == 401
    assert wrong_password.json()["detail"] == unknown_user.json()["detail"]


async def test_me_requires_auth_and_returns_current_user_after_login(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    # /me без cookie — 401; после входа возвращает того же пользователя.
    await seed_user("me@example.org", role="student", display_name="Мария Тестова")
    client = TestClient(create_app())

    anonymous = client.get("/api/auth/me")
    assert anonymous.status_code == 401

    login = client.post(
        "/api/auth/login",
        json={"email": "me@example.org", "password": TEST_PASSWORD},
    )
    assert login.status_code == 200

    me = client.get("/api/auth/me")
    assert me.status_code == 200
    body = me.json()
    assert body["email"] == "me@example.org"
    assert body["display_name"] == "Мария Тестова"
    assert "password_hash" not in body


async def test_logout_revokes_session_and_rejects_stolen_cookie(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    # После logout cookie нельзя переиспользовать: серверная сессия отозвана.
    await seed_user("logout@example.org", role="student")
    client = TestClient(create_app())

    login = client.post(
        "/api/auth/login",
        json={"email": "logout@example.org", "password": TEST_PASSWORD},
    )
    assert login.status_code == 200
    stolen_sid = client.cookies.get("praktikum_sid")
    assert stolen_sid

    logout = client.post("/api/auth/logout", headers=_csrf_headers(client))
    assert logout.status_code == 204

    # Текущий клиент больше не аутентифицирован.
    me_after = client.get("/api/auth/me")
    assert me_after.status_code == 401

    # Повторное использование украденной cookie тоже должно быть отклонено.
    attacker = TestClient(create_app())
    attacker.cookies.set("praktikum_sid", stolen_sid)
    replay = attacker.get("/api/auth/me")
    assert replay.status_code == 401


async def test_protected_endpoint_requires_authentication() -> None:
    # Список кейсов — защищённый ресурс в P1 (требует аутентификации).
    client = TestClient(create_app())

    response = client.get("/api/cases")

    assert response.status_code == 401


async def test_unsafe_method_without_csrf_header_is_rejected(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    # Валидная сессия без X-CSRF-Token не должна проходить на небезопасный метод.
    await seed_user("csrf@example.org", role="student")
    client = TestClient(create_app())
    login = client.post(
        "/api/auth/login",
        json={"email": "csrf@example.org", "password": TEST_PASSWORD},
    )
    assert login.status_code == 200
    assert client.cookies.get("praktikum_sid")

    response = client.post(
        "/api/sessions/start",
        json={"case_id": "nursing-chest-pain-01"},
        # Заголовок X-CSRF-Token намеренно не передаём.
    )

    assert response.status_code == 403


async def test_failed_login_is_audited_without_password(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    # Неудачный вход должен оставлять audit-событие, но без секрета пароля.
    await seed_user("audit@example.org", role="student")
    client = TestClient(create_app())

    response = client.post(
        "/api/auth/login",
        json={"email": "audit@example.org", "password": "definitely-wrong"},
    )
    assert response.status_code == 401

    async with get_session_factory()() as db:
        rows = (
            (
                await db.execute(
                    select(AuditEventRow).where(AuditEventRow.event_type == "auth.login.failure")
                )
            )
            .scalars()
            .all()
        )

    assert rows, "Должна быть записана хотя бы одна запись auth.login.failure"
    event = rows[-1]
    assert event.event_type == "auth.login.failure"
    # В meta не должно быть пароля или его хэша.
    meta = event.meta or {}
    serialized = str(meta).lower()
    assert "definitely-wrong" not in serialized
    assert "password_hash" not in serialized
    assert "password" not in meta

