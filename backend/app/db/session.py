"""Фабрика движка и сессий БД.

Модуль держит singleton-движок, чтобы не плодить подключения при каждом запросе.
Сброс состояния через dispose_engine() нужен тестам, которые подменяют DATABASE_URL.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

from sqlalchemy import event
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.config import get_settings
from app.db.base import Base

_engine: AsyncEngine | None = None
_session_factory: async_sessionmaker[AsyncSession] | None = None


def _is_sqlite_url(url: str) -> bool:
    return url.startswith("sqlite")


def _sqlite_path_from_url(url: str) -> Path | None:
    """Извлекает путь к файлу из SQLite URL, чтобы создать каталог до подключения."""
    prefix = "sqlite+aiosqlite:///"
    if not url.startswith(prefix):
        return None
    raw_path = url[len(prefix) :]
    # Для относительных путей (sqlite+aiosqlite:///./file.db) сохраняем как есть.
    if not raw_path:
        return None
    return Path(raw_path)


def _ensure_sqlite_dir(url: str) -> None:
    db_path = _sqlite_path_from_url(url)
    if db_path is None:
        return
    parent = db_path.parent
    if str(parent) and str(parent) != ".":
        parent.mkdir(parents=True, exist_ok=True)


def _set_sqlite_pragma(dbapi_connection: Any, _connection_record: Any) -> None:
    # SQLite не включает проверку внешних ключей по умолчанию.
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


def get_engine() -> AsyncEngine:
    """Возвращает singleton AsyncEngine, создавая его при первом обращении."""
    global _engine
    if _engine is None:
        settings = get_settings()
        url = settings.database_url
        if _is_sqlite_url(url):
            _ensure_sqlite_dir(url)
        _engine = create_async_engine(url, future=True)
        if _is_sqlite_url(url):
            event.listen(_engine.sync_engine, "connect", _set_sqlite_pragma)
    return _engine


def get_session_factory() -> async_sessionmaker[AsyncSession]:
    """Возвращает фабрику сессий с expire_on_commit=False.

    expire_on_commit=False нужен, чтобы атрибуты оставались доступными после commit
    без лишних запросов (и без MissingGreenlet в async-контексте).
    """
    global _session_factory
    if _session_factory is None:
        _session_factory = async_sessionmaker(
            get_engine(),
            class_=AsyncSession,
            expire_on_commit=False,
        )
    return _session_factory


async def get_db() -> AsyncIterator[AsyncSession]:
    """Отдаёт сессию БД на один запрос и фиксирует/откатывает транзакцию."""
    factory = get_session_factory()
    async with factory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


async def init_db() -> None:
    """Создаёт таблицы по метаданным ORM.

    Используется в тестах и при первом запуске; в рабочем контуре схема
    управляется миграциями Alembic.
    """
    # Импорт моделей нужен, чтобы Base.metadata содержал все таблицы.
    from app.db import models  # noqa: F401

    engine = get_engine()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


async def dispose_engine() -> None:
    """Закрывает движок и сбрасывает singleton-ы (для тестов и корректного shutdown)."""
    global _engine, _session_factory
    if _engine is not None:
        await _engine.dispose()
    _engine = None
    _session_factory = None
