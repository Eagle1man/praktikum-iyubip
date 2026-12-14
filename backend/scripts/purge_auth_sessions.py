r"""Безопасная очистка просроченных и отозванных auth_sessions.

По умолчанию работает в режиме dry-run: только показывает, что будет удалено.
Для фактического удаления передайте --apply.

Скрипт использует настройки проекта (DATABASE_URL из .env / config.py) и
существующий async-движок SQLAlchemy. Удаляет только строки из auth_sessions.
audit_events и другие таблицы не затрагиваются.

Запуск (из корня репозитория):
    backend\.venv\Scripts\python.exe backend\scripts\purge_auth_sessions.py
    backend\.venv\Scripts\python.exe backend\scripts\purge_auth_sessions.py --apply

Перед --apply рекомендуется сделать бэкап БД (см. docs/RUNBOOK_BACKUP_RESTORE.md).
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from datetime import UTC, datetime
from pathlib import Path

SCRIPT_PATH = Path(__file__).resolve()
BACKEND_DIR = SCRIPT_PATH.parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import delete, select  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.db.models import AuthSessionRow  # noqa: E402
from app.db.session import dispose_engine, get_session_factory  # noqa: E402


def _parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Очистка просроченных/отозванных auth_sessions (dry-run по умолчанию)."
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Выполнить удаление. Без этого флага скрипт только показывает кандидатов.",
    )
    return parser.parse_args(argv)


def _is_candidate(row: AuthSessionRow, now: datetime) -> tuple[bool, str]:
    if row.revoked_at is not None:
        return True, "revoked"
    # Сравнение в UTC: в БД хранится timezone-aware datetime.
    expires_at = row.expires_at
    if expires_at.tzinfo is None:
        # Защитный fallback: считаем naive-значение как UTC.
        expires_at = expires_at.replace(tzinfo=UTC)
    if expires_at < now:
        return True, "expired"
    return False, "active"


async def _run(*, apply: bool) -> int:
    settings = get_settings()
    db_url = settings.database_url
    print(f"database_url: {db_url}")
    print(f"mode: {'APPLY (удаление)' if apply else 'DRY-RUN (без изменений)'}")
    print()

    factory = get_session_factory()
    now = datetime.now(UTC)

    async with factory() as session:
        result = await session.execute(
            select(AuthSessionRow).order_by(AuthSessionRow.created_at.asc())
        )
        rows = list(result.scalars().all())

        candidates: list[tuple[AuthSessionRow, str]] = []
        active_count = 0
        for row in rows:
            is_candidate, reason = _is_candidate(row, now)
            if is_candidate:
                candidates.append((row, reason))
            else:
                active_count += 1

        print(f"Всего auth_sessions: {len(rows)}")
        print(f"Активных (не трогаем): {active_count}")
        print(f"Кандидатов на очистку: {len(candidates)}")

        if not candidates:
            print()
            print("Нечего удалять.")
            await session.rollback()
            return 0

        expired_count = sum(1 for _, reason in candidates if reason == "expired")
        revoked_count = sum(1 for _, reason in candidates if reason == "revoked")
        print(f"  - просроченных (expires_at < now): {expired_count}")
        print(f"  - отозванных (revoked_at IS NOT NULL): {revoked_count}")
        print()

        print("Кандидаты (id, user_id, reason, expires_at, revoked_at):")
        for row, reason in candidates:
            print(
                f"  {row.id}  user={row.user_id}  reason={reason}  "
                f"expires_at={row.expires_at.isoformat()}  revoked_at={row.revoked_at}"
            )

        print()
        if not apply:
            print("Dry-run: изменения не применены. Для удаления запустите с --apply.")
            await session.rollback()
            return 0

        candidate_ids = [row.id for row, _ in candidates]
        # Удаляем только выбранные auth_sessions. audit_events не трогаем.
        await session.execute(
            delete(AuthSessionRow).where(AuthSessionRow.id.in_(candidate_ids))
        )
        await session.commit()
        print(f"Удалено auth_sessions: {len(candidate_ids)}")
        print("audit_events не затрагивались.")

    return 0


async def _main_async(*, apply: bool) -> int:
    try:
        return await _run(apply=apply)
    finally:
        # Освобождаем соединения движка, чтобы процесс завершился чисто.
        await dispose_engine()


def main(argv: list[str] | None = None) -> int:
    args = _parse_args(argv if argv is not None else sys.argv[1:])
    try:
        return asyncio.run(_main_async(apply=args.apply))
    except KeyboardInterrupt:
        print("Прервано пользователем.", file=sys.stderr)
        return 130


if __name__ == "__main__":
    raise SystemExit(main())