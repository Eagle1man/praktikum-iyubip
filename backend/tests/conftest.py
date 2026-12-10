from __future__ import annotations

from collections.abc import AsyncIterator, Awaitable, Callable
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.core.security import hash_password
from app.db.models import UserRow
from app.db.session import dispose_engine, get_session_factory, init_db
from app.main import create_app
from app.repositories.users import UserRepository
from app.services.case_store import clear_case_cache

# Пароль тестовых учётных записей. Хешируется scrypt, поэтому создавать
# пользователей нужно экономно: каждая запись стоит заметное время.
TEST_PASSWORD = "Test-passw0rd!"


@pytest.fixture(autouse=True)
async def _db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[None]:
    """Изолированная БД на каждый тест.

    SQLite-файл, а не :memory:, потому что пул соединений в памяти создаёт
    отдельную базу на каждое соединение.
    """
    db_path = (tmp_path / "test.db").as_posix()
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{db_path}")
    monkeypatch.setenv("LLM_PROVIDER", "mock")
    monkeypatch.setenv("VISION_PROVIDER", "mock")
    get_settings.cache_clear()
    await dispose_engine()
    clear_case_cache()
    await init_db()
    yield
    await dispose_engine()
    get_settings.cache_clear()
    clear_case_cache()


@pytest.fixture()
def client() -> TestClient:
    """Анонимный клиент: подходит для health и моделей."""
    return TestClient(create_app())


@pytest.fixture()
async def seed_user() -> Callable[..., Awaitable[UserRow]]:
    """Фабрика учётных записей. Позволяет не дублировать создание в каждом тесте."""

    async def _seed(
        email: str,
        role: str = "student",
        display_name: str = "Тестовый пользователь",
        password: str = TEST_PASSWORD,
    ) -> UserRow:
        async with get_session_factory()() as db:
            user = await UserRepository(db).create(
                email=email,
                display_name=display_name,
                role=role,
                password_hash=hash_password(password),
            )
            await db.commit()
            return user

    return _seed


@pytest.fixture()
async def auth_client(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> Callable[..., Awaitable[TestClient]]:
    """Фабрика клиентов, уже прошедших вход.

    Cookie живёт внутри TestClient, поэтому возвращаем готовый клиент,
    а не токен: так тесты проверяют реальный путь аутентификации.
    """

    async def _make(role: str = "student", email: str | None = None) -> TestClient:
        address = email or f"{role}@example.org"
        await seed_user(address, role=role)
        test_client = TestClient(create_app())
        response = test_client.post(
            "/api/auth/login",
            json={"email": address, "password": TEST_PASSWORD},
        )
        assert response.status_code == 200, response.text
        csrf = test_client.cookies.get("praktikum_csrf")
        if csrf:
            test_client.headers["X-CSRF-Token"] = csrf
        return test_client

    return _make


async def _login_as(
    seed_user: Callable[..., Awaitable[UserRow]], role: str, email: str
) -> TestClient:
    await seed_user(email, role=role)
    test_client = TestClient(create_app())
    response = test_client.post(
        "/api/auth/login",
        json={"email": email, "password": TEST_PASSWORD},
    )
    assert response.status_code == 200, response.text
    # CSRF double-submit: заголовок должен совпадать с cookie. TestClient
    # не делает это автоматически, поэтому подставляем токен один раз.
    csrf = test_client.cookies.get("praktikum_csrf")
    if csrf:
        test_client.headers["X-CSRF-Token"] = csrf
    return test_client


# Готовые клиенты по ролям: синхронным тестам удобнее получить клиент,
# чем вызывать асинхронную фабрику внутри теста.
@pytest.fixture()
async def student_client(seed_user: Callable[..., Awaitable[UserRow]]) -> TestClient:
    return await _login_as(seed_user, "student", "student@example.org")


@pytest.fixture()
async def teacher_client(seed_user: Callable[..., Awaitable[UserRow]]) -> TestClient:
    return await _login_as(seed_user, "teacher", "teacher@example.org")


@pytest.fixture()
async def methodist_client(seed_user: Callable[..., Awaitable[UserRow]]) -> TestClient:
    return await _login_as(seed_user, "methodist", "methodist@example.org")


@pytest.fixture()
async def admin_client(seed_user: Callable[..., Awaitable[UserRow]]) -> TestClient:
    return await _login_as(seed_user, "admin", "admin@example.org")
