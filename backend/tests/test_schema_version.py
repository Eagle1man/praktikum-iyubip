from __future__ import annotations

from collections.abc import Awaitable, Callable

import pytest
from sqlalchemy import select

from app.db.models import CURRENT_STATE_SCHEMA_VERSION, SessionRow, UserRow
from app.db.session import get_session_factory
from app.repositories.sessions import SessionRepository
from app.services.case_engine import CaseEngine, UnsupportedSessionSchemaVersionError

CASE_ID = "nursing-chest-pain-01"


async def test_create_session_writes_current_schema_version(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    user = await seed_user("schema-create@example.org")

    async with get_session_factory()() as db:
        engine = CaseEngine(db)
        state = await engine.start_session(CASE_ID, user.id)
        await db.commit()
        session_id = state.session_id

    async with get_session_factory()() as db:
        row = (
            await db.execute(select(SessionRow).where(SessionRow.id == session_id))
        ).scalar_one()
        assert row.state_schema_version == CURRENT_STATE_SCHEMA_VERSION
        assert row.state_schema_version == 1


async def test_load_session_with_current_version_ok(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    user = await seed_user("schema-ok@example.org")

    async with get_session_factory()() as db:
        engine = CaseEngine(db)
        state = await engine.start_session(CASE_ID, user.id)
        await db.commit()
        session_id = state.session_id

    async with get_session_factory()() as db:
        row = (
            await db.execute(select(SessionRow).where(SessionRow.id == session_id))
        ).scalar_one()
        row.state_schema_version = 1
        await db.commit()

    async with get_session_factory()() as db:
        engine = CaseEngine(db)
        loaded = await engine.get_session(session_id)
        assert loaded.session_id == session_id


async def test_load_session_with_future_version_raises_controlled_error(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    user = await seed_user("schema-future@example.org")

    async with get_session_factory()() as db:
        engine = CaseEngine(db)
        state = await engine.start_session(CASE_ID, user.id)
        await db.commit()
        session_id = state.session_id

    async with get_session_factory()() as db:
        row = (
            await db.execute(select(SessionRow).where(SessionRow.id == session_id))
        ).scalar_one()
        row.state_schema_version = 999
        await db.commit()

    async with get_session_factory()() as db:
        engine = CaseEngine(db)
        with pytest.raises(UnsupportedSessionSchemaVersionError) as exc_info:
            await engine.get_session(session_id)

    assert str(exc_info.value) == "версия состояния сессии не поддерживается"
    assert isinstance(exc_info.value, ValueError)


async def test_load_session_with_none_version_treated_as_v1(
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    """Совместимость: старые записи без версии читаются как версия 1."""
    user = await seed_user("schema-none@example.org")

    async with get_session_factory()() as db:
        engine = CaseEngine(db)
        state = await engine.start_session(CASE_ID, user.id)
        await db.commit()
        session_id = state.session_id

    async with get_session_factory()() as db:
        data = await SessionRepository(db).load(session_id)
        assert data is not None
        # Имитируем старую/неполную запись: версия отсутствует.
        data.row.state_schema_version = None  # type: ignore[assignment]

        engine = CaseEngine(db)

        async def _fake_load(_session_id: str) -> object:
            return data

        engine._repo.load = _fake_load  # type: ignore[assignment,method-assign]
        loaded = await engine.get_session(session_id)
        assert loaded.session_id == session_id
