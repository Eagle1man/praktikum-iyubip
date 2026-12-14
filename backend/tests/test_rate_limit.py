"""Rate limit для POST /api/auth/login."""

from __future__ import annotations

from collections.abc import Awaitable, Callable

from fastapi.testclient import TestClient

from app.core.rate_limit import LoginRateLimiter
from app.db.models import UserRow
from app.main import create_app
from tests.conftest import TEST_PASSWORD


def _client_with_limiter(limiter: LoginRateLimiter) -> TestClient:
    """Создаёт приложение с подменённым лимитером до первого запроса."""
    app = create_app()
    # Ставим лимитер в app.state заранее, чтобы dependency не создала дефолтный.
    app.state.login_rate_limiter = limiter
    return TestClient(app)


async def test_login_rate_limit_returns_429_after_threshold(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    # Лимит по email маленький, по IP большой — проверяем именно email-порог.
    limiter = LoginRateLimiter(
        per_ip_per_minute=100,
        per_email_per_minute=2,
        window_seconds=60.0,
        clock=lambda: 1000.0,
    )
    client = _client_with_limiter(limiter)
    await seed_user("limited@example.org", role="student")

    payload = {"email": "limited@example.org", "password": "wrong-password"}
    first = client.post("/api/auth/login", json=payload)
    second = client.post("/api/auth/login", json=payload)
    blocked = client.post("/api/auth/login", json=payload)

    assert first.status_code == 401
    assert second.status_code == 401
    assert blocked.status_code == 429
    assert blocked.json()["detail"] == "Слишком много попыток входа. Попробуйте позже."


async def test_login_rate_limit_does_not_leak_user_existence() -> None:
    # Лимит срабатывает одинаково для неизвестного email — без oracle по пользователю.
    limiter = LoginRateLimiter(
        per_ip_per_minute=100,
        per_email_per_minute=1,
        window_seconds=60.0,
        clock=lambda: 2000.0,
    )
    client = _client_with_limiter(limiter)

    payload = {"email": "ghost@example.org", "password": "wrong-password"}
    first = client.post("/api/auth/login", json=payload)
    blocked = client.post("/api/auth/login", json=payload)

    assert first.status_code == 401
    assert blocked.status_code == 429
    assert blocked.json()["detail"] == "Слишком много попыток входа. Попробуйте позже."


async def test_login_rate_limit_recovers_after_window(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    # После выхода из окна лимитер снова пропускает попытки.
    current = {"now": 3000.0}
    limiter = LoginRateLimiter(
        per_ip_per_minute=100,
        per_email_per_minute=2,
        window_seconds=60.0,
        clock=lambda: current["now"],
    )
    client = _client_with_limiter(limiter)
    await seed_user("window@example.org", role="student")

    bad = {"email": "window@example.org", "password": "wrong-password"}
    assert client.post("/api/auth/login", json=bad).status_code == 401
    assert client.post("/api/auth/login", json=bad).status_code == 401
    assert client.post("/api/auth/login", json=bad).status_code == 429

    # Сдвигаем время за пределы окна — счётчик должен обнулиться.
    current["now"] += 61.0

    ok = client.post(
        "/api/auth/login",
        json={"email": "window@example.org", "password": TEST_PASSWORD},
    )
    assert ok.status_code == 200
    assert ok.json()["email"] == "window@example.org"


async def test_login_rate_limit_can_be_reset(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    # Явный reset удобен для тестов/ручного обслуживания процесса.
    limiter = LoginRateLimiter(
        per_ip_per_minute=100,
        per_email_per_minute=1,
        window_seconds=60.0,
        clock=lambda: 4000.0,
    )
    client = _client_with_limiter(limiter)
    await seed_user("reset@example.org", role="student")

    bad = {"email": "reset@example.org", "password": "wrong-password"}
    assert client.post("/api/auth/login", json=bad).status_code == 401
    assert client.post("/api/auth/login", json=bad).status_code == 429

    limiter.reset()

    ok = client.post(
        "/api/auth/login",
        json={"email": "reset@example.org", "password": TEST_PASSWORD},
    )
    assert ok.status_code == 200
