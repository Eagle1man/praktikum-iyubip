from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select

from app.db.models import AuditEventRow, AuthSessionRow, UserRow
from app.db.session import get_session_factory
from scripts.purge_auth_sessions import _is_candidate, _run, main


def _dt(hours: int) -> datetime:
    """Вспомогательный UTC-datetime со смещением от текущего момента."""
    return datetime.now(UTC) + timedelta(hours=hours)


def _make_session(
    *,
    session_id: str,
    user_id: str,
    token_hash: str,
    expires_at: datetime,
    revoked_at: datetime | None = None,
) -> AuthSessionRow:
    return AuthSessionRow(
        id=session_id,
        token_hash=token_hash,
        user_id=user_id,
        created_at=datetime.now(UTC) - timedelta(hours=2),
        expires_at=expires_at,
        revoked_at=revoked_at,
        ip="127.0.0.1",
        user_agent="pytest",
    )


async def _seed_user(user_id: str = "user-1") -> None:
    async with get_session_factory()() as db:
        db.add(
            UserRow(
                id=user_id,
                email=f"{user_id}@example.org",
                display_name="Тестовый пользователь",
                role="student",
                password_hash="not-a-real-hash",
                is_active=True,
                created_at=datetime.now(UTC),
            )
        )
        await db.commit()


async def _seed_auth_sessions() -> dict[str, str]:
    """Создаёт набор: активная, просроченная, отозванная. Возвращает id по ключам."""
    await _seed_user("user-1")
    rows = {
        "active": _make_session(
            session_id="sess-active",
            user_id="user-1",
            token_hash="hash-active",
            expires_at=_dt(+24),
            revoked_at=None,
        ),
        "expired": _make_session(
            session_id="sess-expired",
            user_id="user-1",
            token_hash="hash-expired",
            expires_at=_dt(-24),
            revoked_at=None,
        ),
        "revoked": _make_session(
            session_id="sess-revoked",
            user_id="user-1",
            token_hash="hash-revoked",
            expires_at=_dt(+24),
            revoked_at=_dt(-1),
        ),
    }
    async with get_session_factory()() as db:
        db.add_all(list(rows.values()))
        await db.commit()
    return {name: row.id for name, row in rows.items()}


async def _session_ids() -> set[str]:
    async with get_session_factory()() as db:
        result = await db.execute(select(AuthSessionRow.id))
        return set(result.scalars().all())


async def _audit_count() -> int:
    async with get_session_factory()() as db:
        return int(
            (await db.execute(select(func.count()).select_from(AuditEventRow))).scalar_one()
        )


def test_is_candidate_active_session() -> None:
    row = _make_session(
        session_id="s1",
        user_id="u1",
        token_hash="h1",
        expires_at=_dt(+2),
        revoked_at=None,
    )
    is_candidate, reason = _is_candidate(row, datetime.now(UTC))
    assert is_candidate is False
    assert reason == "active"


def test_is_candidate_expired_session() -> None:
    row = _make_session(
        session_id="s1",
        user_id="u1",
        token_hash="h1",
        expires_at=_dt(-2),
        revoked_at=None,
    )
    is_candidate, reason = _is_candidate(row, datetime.now(UTC))
    assert is_candidate is True
    assert reason == "expired"


def test_is_candidate_revoked_session() -> None:
    row = _make_session(
        session_id="s1",
        user_id="u1",
        token_hash="h1",
        expires_at=_dt(+2),
        revoked_at=_dt(-1),
    )
    is_candidate, reason = _is_candidate(row, datetime.now(UTC))
    assert is_candidate is True
    assert reason == "revoked"


def test_is_candidate_naive_expires_at_treated_as_utc() -> None:
    # SQLite может вернуть naive datetime; скрипт должен трактовать его как UTC.
    naive_expired = datetime.now(UTC).replace(tzinfo=None) - timedelta(hours=1)
    row = _make_session(
        session_id="s1",
        user_id="u1",
        token_hash="h1",
        expires_at=naive_expired,
        revoked_at=None,
    )
    is_candidate, reason = _is_candidate(row, datetime.now(UTC))
    assert is_candidate is True
    assert reason == "expired"


@pytest.mark.asyncio
async def test_purge_dry_run_does_not_delete() -> None:
    ids = await _seed_auth_sessions()
    before = await _session_ids()

    code = await _run(apply=False)

    assert code == 0
    assert await _session_ids() == before == {ids["active"], ids["expired"], ids["revoked"]}


@pytest.mark.asyncio
async def test_purge_apply_deletes_only_expired_and_revoked() -> None:
    ids = await _seed_auth_sessions()

    code = await _run(apply=True)

    assert code == 0
    remaining = await _session_ids()
    assert remaining == {ids["active"]}
    assert ids["expired"] not in remaining
    assert ids["revoked"] not in remaining


@pytest.mark.asyncio
async def test_purge_apply_does_not_touch_audit_events() -> None:
    await _seed_auth_sessions()
    async with get_session_factory()() as db:
        db.add(
            AuditEventRow(
                actor_id="user-1",
                actor_role="student",
                event_type="login",
                object_type="auth_session",
                object_id="sess-active",
                ip="127.0.0.1",
                meta={"note": "test"},
                created_at=datetime.now(UTC),
            )
        )
        await db.commit()

    before = await _audit_count()
    code = await _run(apply=True)

    assert code == 0
    assert await _audit_count() == before == 1


@pytest.mark.asyncio
async def test_purge_limit_applies_to_selected_candidates() -> None:
    ids = await _seed_auth_sessions()

    code = await _run(apply=True, limit=1)

    assert code == 0
    remaining = await _session_ids()
    # Активная всегда остаётся; из двух кандидатов удалён только один (самый ранний по created_at).
    assert ids["active"] in remaining
    assert len(remaining) == 2


@pytest.mark.asyncio
async def test_purge_nothing_to_delete() -> None:
    await _seed_user("user-1")
    async with get_session_factory()() as db:
        db.add(
            _make_session(
                session_id="sess-active-only",
                user_id="user-1",
                token_hash="hash-active-only",
                expires_at=_dt(+24),
                revoked_at=None,
            )
        )
        await db.commit()

    code = await _run(apply=True)
    assert code == 0
    assert await _session_ids() == {"sess-active-only"}


def test_main_rejects_invalid_limit() -> None:
    # Проверка limit выполняется до обращения к настройкам/БД.
    code = main(["--apply", "--limit", "0"])
    assert code == 2


def test_main_rejects_negative_limit() -> None:
    code = main(["--limit", "-5"])
    assert code == 2
