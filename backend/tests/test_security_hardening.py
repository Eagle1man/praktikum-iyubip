"""Регрессионные тесты усиления безопасности (P1 hardening).

Проверяют контракты, которые легко сломать рефакторингом:
- CSRF обязателен для logout и небезопасных методов;
- security headers присутствуют;
- детали исключений не утекают при DEBUG=false;
- cookie-флаги выставляются безопасно;
- чувствительные ключи не попадают в audit meta (sanitizer/репозиторий).
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.api import auth
from app.config import get_settings
from app.core.rate_limit import LoginRateLimiter
from app.core.sanitize import sanitize_meta
from app.db.models import AuditEventRow, UserRow
from app.db.session import get_session_factory
from app.main import create_app
from app.repositories.audit import AuditRepository
from tests.conftest import TEST_PASSWORD


def _csrf_headers(client: TestClient) -> dict[str, str]:
    token = client.cookies.get("praktikum_csrf")
    assert token, "CSRF-cookie praktikum_csrf должна быть установлена после входа"
    return {"X-CSRF-Token": token}


def _set_cookie_headers(response) -> list[str]:
    return response.headers.get_list("set-cookie")


def _cookie_header(response, name: str) -> str:
    for header in _set_cookie_headers(response):
        if header.lower().startswith(name.lower() + "="):
            return header
    return ""


async def test_security_headers_present_on_api_responses() -> None:
    # Базовые заголовки должны быть на обычных ответах API.
    client = TestClient(create_app())

    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "no-referrer"
    assert response.headers["permissions-policy"] == "camera=(), microphone=(), geolocation=()"
    assert response.headers["cache-control"] == "no-store"
    csp = response.headers["content-security-policy"]
    assert "default-src 'none'" in csp
    assert "frame-ancestors 'none'" in csp


async def test_security_headers_present_on_unauthorized_response() -> None:
    # Защитные заголовки должны быть и на ошибках, чтобы ответы были единообразны.
    client = TestClient(create_app())

    response = client.get("/api/auth/me")

    assert response.status_code == 401
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"


async def test_logout_requires_csrf_header(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    # Logout меняет состояние (отзывает сессию), поэтому CSRF обязателен.
    await seed_user("logout-csrf@example.org", role="student")
    client = TestClient(create_app())
    login = client.post(
        "/api/auth/login",
        json={"email": "logout-csrf@example.org", "password": TEST_PASSWORD},
    )
    assert login.status_code == 200

    response = client.post("/api/auth/logout")

    assert response.status_code == 403
    assert response.json()["detail"] == "Неверный CSRF-токен"
    # Сессия не должна быть отозвана неавторизованным CSRF-запросом.
    me = client.get("/api/auth/me")
    assert me.status_code == 200


async def test_logout_rejects_wrong_csrf_header(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    # Неверный CSRF-токен не должен проходить даже при валидной сессии.
    await seed_user("logout-csrf-bad@example.org", role="student")
    client = TestClient(create_app())
    login = client.post(
        "/api/auth/login",
        json={"email": "logout-csrf-bad@example.org", "password": TEST_PASSWORD},
    )
    assert login.status_code == 200

    response = client.post("/api/auth/logout", headers={"X-CSRF-Token": "wrong-token"})

    assert response.status_code == 403
    assert response.json()["detail"] == "Неверный CSRF-токен"


async def test_login_does_not_require_csrf(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    # Login — исключение из CSRF (первый вход, токена ещё нет).
    await seed_user("login-no-csrf@example.org", role="student")
    client = TestClient(create_app())

    response = client.post(
        "/api/auth/login",
        json={"email": "login-no-csrf@example.org", "password": TEST_PASSWORD},
    )

    assert response.status_code == 200


async def test_auth_cookie_flags_follow_contract(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    # Флаги cookie должны соответствовать контракту P1 (HttpOnly/SameSite/Secure/path).
    await seed_user("cookie-flags@example.org", role="student")
    client = TestClient(create_app())

    response = client.post(
        "/api/auth/login",
        json={"email": "cookie-flags@example.org", "password": TEST_PASSWORD},
    )

    assert response.status_code == 200
    sid = _cookie_header(response, "praktikum_sid").lower()
    csrf = _cookie_header(response, "praktikum_csrf").lower()
    assert "httponly" in sid
    assert "httponly" not in csrf
    assert "samesite=lax" in sid
    assert "samesite=lax" in csrf
    assert "path=/" in sid
    assert "path=/" in csrf
    # По умолчанию в тестовом окружении Secure выключен.
    assert "secure" not in sid.split("samesite")[0]
    assert "secure" not in csrf.split("samesite")[0]


async def test_auth_cookie_secure_follows_settings(
    seed_user: Callable[..., Awaitable[UserRow]],
    monkeypatch,
) -> None:
    # При включённом secure-флаге обе cookie должны отдаваться с Secure.
    monkeypatch.setenv("AUTH_COOKIE_SECURE", "true")
    get_settings.cache_clear()
    await seed_user("cookie-secure@example.org", role="student")
    client = TestClient(create_app())

    response = client.post(
        "/api/auth/login",
        json={"email": "cookie-secure@example.org", "password": TEST_PASSWORD},
    )

    assert response.status_code == 200
    sid = _cookie_header(response, "praktikum_sid").lower()
    csrf = _cookie_header(response, "praktikum_csrf").lower()
    assert "secure" in sid
    assert "secure" in csrf
    get_settings.cache_clear()


async def test_debug_false_does_not_leak_exception_details() -> None:
    # В штатном режиме 500 не должен содержать traceback/детали исключения.
    isolated = FastAPI()
    isolated.include_router(auth.router, prefix="/api")

    @isolated.get("/boom")
    async def boom() -> None:
        raise RuntimeError("secret-stacktrace-marker")

    client = TestClient(isolated, raise_server_exceptions=False)
    response = client.get("/boom")

    assert response.status_code == 500
    body = response.text
    assert "secret-stacktrace-marker" not in body
    assert "Traceback" not in body
    assert "Internal Server Error" in body


async def test_debug_true_exposes_exception_details() -> None:
    # DEBUG=true включается явно: в этом режиме FastAPI/Starlette отдаёт traceback.
    # Это ожидаемое поведение для локальной диагностики (контракт: только при DEBUG=true).
    isolated = FastAPI(debug=True)
    isolated.include_router(auth.router, prefix="/api")

    @isolated.get("/boom")
    async def boom() -> None:
        raise RuntimeError("secret-stacktrace-marker")

    client = TestClient(isolated, raise_server_exceptions=False)
    response = client.get("/boom")

    assert response.status_code == 500
    assert "secret-stacktrace-marker" in response.text


async def test_sanitize_meta_removes_nested_sensitive_keys() -> None:
    # Санитайзер должен чистить вложенные dict/list и не мутировать исходный объект.
    original = {
        "safe": "ok",
        "password": "secret",
        "nested": {"token": "abc", "keep": 1, "inner": [{"cookie": "x", "ok": True}]},
        "items": [{"message": "hello", "kind": "msg"}],
    }

    cleaned = sanitize_meta(original)

    assert cleaned == {
        "safe": "ok",
        "nested": {"keep": 1, "inner": [{"ok": True}]},
        "items": [{"kind": "msg"}],
    }
    # Исходный объект не должен меняться.
    assert original["password"] == "secret"
    assert original["nested"]["token"] == "abc"


async def test_audit_repository_sanitizes_sensitive_meta() -> None:
    # Репозиторий аудита — последний рубеж: прямой вызов тоже не должен писать секреты.
    async with get_session_factory()() as db:
        await AuditRepository(db).add(
            actor_id=None,
            actor_role=None,
            event_type="security.test",
            object_type="test",
            object_id=None,
            ip="127.0.0.1",
            meta={"password": "x", "note": "ok", "nested": {"token": "y", "depth": 1}},
        )
        await db.commit()

    async with get_session_factory()() as db:
        rows = (
            (
                await db.execute(
                    select(AuditEventRow).where(AuditEventRow.event_type == "security.test")
                )
            )
            .scalars()
            .all()
        )

    assert len(rows) == 1
    assert rows[0].meta == {"note": "ok", "nested": {"depth": 1}}


async def test_failed_login_does_not_echo_password_or_token(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    # Ответ об ошибке не должен содержать секретные поля или введённый пароль.
    await seed_user("no-echo@example.org", role="student")
    client = TestClient(create_app())

    password = "super-secret-password"
    response = client.post(
        "/api/auth/login",
        json={"email": "no-echo@example.org", "password": password},
    )

    assert response.status_code == 401
    body = response.text.lower()
    assert password not in body
    assert "password_hash" not in body
    assert "token" not in body
    assert response.json() == {"detail": "Неверный email или пароль"}


async def test_rate_limiter_cleans_up_old_keys() -> None:
    # Редкий, но важный случай: словарь лимитера не должен расти на уникальных ключах.
    current = {"now": 100.0}
    limiter = LoginRateLimiter(
        per_ip_per_minute=10,
        per_email_per_minute=10,
        window_seconds=60.0,
        clock=lambda: current["now"],
    )

    await limiter.check(ip="1.1.1.1", email="a@example.org")
    await limiter.check(ip="2.2.2.2", email="b@example.org")
    assert len(limiter._ip_hits) == 2
    assert len(limiter._email_hits) == 2

    current["now"] = 200.0
    # Новый запрос после окна должен очистить старые ключи при проверке.
    await limiter.check(ip="3.3.3.3", email="c@example.org")
    assert list(limiter._ip_hits.keys()) == ["3.3.3.3"]
    assert list(limiter._email_hits.keys()) == ["c@example.org"]


async def test_create_app_wires_debug_setting(monkeypatch) -> None:
    # DEBUG из настроек должен управлять режимом FastAPI (детали 500 только в DEBUG=true).
    monkeypatch.setenv("DEBUG", "false")
    get_settings.cache_clear()
    app = create_app()
    assert app.debug is False

    monkeypatch.setenv("DEBUG", "true")
    get_settings.cache_clear()
    app = create_app()
    assert app.debug is True
    get_settings.cache_clear()


async def test_cors_rejects_wildcard_origin(monkeypatch) -> None:
    # Некорректная конфигурация "*" не должна превращаться в wildcard CORS.
    # При этом чужой Origin не должен получать разрешение на доступ.
    monkeypatch.setenv("FRONTEND_ORIGIN", "*")
    get_settings.cache_clear()
    client = TestClient(create_app())

    response = client.get(
        "/api/health",
        headers={"Origin": "https://evil.example"},
    )

    assert response.status_code == 200
    allow_origin = response.headers.get("access-control-allow-origin")
    assert allow_origin != "*"
    assert allow_origin != "https://evil.example"
    get_settings.cache_clear()
