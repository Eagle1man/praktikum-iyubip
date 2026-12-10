from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.db.session import dispose_engine
from app.main import create_app


def test_health_returns_ok(client: TestClient) -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["llm_provider"] == "mock"
    assert data["mode"] == "mock"
    assert data["database"] == "ok"


@pytest.mark.asyncio
async def test_health_degraded_when_database_unavailable(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Невалидная схема/адрес гарантирует ошибку подключения без создания файлов.
    # cache_clear + dispose_engine нужны, чтобы health использовал именно этот URL.
    monkeypatch.setenv(
        "DATABASE_URL",
        "postgresql+asyncpg://invalid:invalid@127.0.0.1:1/none",
    )
    get_settings.cache_clear()
    await dispose_engine()

    local_client = TestClient(create_app())
    try:
        response = local_client.get("/api/health")
    finally:
        # Возвращаем глобалы в нейтральное состояние до teardown фикстуры _db.
        await dispose_engine()
        get_settings.cache_clear()

    assert response.status_code == 200
    data = response.json()
    assert data["database"] == "unavailable"
    assert data["status"] == "degraded"
    # Публичные поля должны отдаваться даже при деградации.
    assert data["service"] == "praktikum-backend"
    assert data["mode"] == "mock"
    assert data["llm_provider"] == "mock"


def test_health_response_has_no_connection_details(client: TestClient) -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    serialized = str(response.json()).lower()
    # Ответ не должен раскрывать детали инфраструктуры (URL, пути, секреты).
    assert "sqlite" not in serialized
    assert "postgres" not in serialized
    assert "password" not in serialized
    assert "praktikum.db" not in serialized
    assert ":/" not in serialized
    assert ":\\" not in serialized
