from __future__ import annotations

from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import AuthSessionRow


class AuthSessionRepository:
    """Хранилище auth-сессий (серверных токенов).

    В БД хранится только hash токена, чтобы утечка БД не давала готовые
    сессионные ключи.
    """

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def create(
        self,
        *,
        user_id: str,
        token_hash: str,
        expires_at: datetime,
        ip: str | None,
        user_agent: str | None,
    ) -> None:
        """Создать серверную auth-сессию.

        id и created_at генерируются здесь; raw token наружу не попадает.
        """
        # Ограничиваем длину метаданных сети до размера колонок, чтобы аномально
        # длинный заголовок не превращался в ошибку записи и 500 на логине.
        safe_ip = ip[:64] if ip else None
        safe_user_agent = user_agent[:512] if user_agent else None
        self._db.add(
            AuthSessionRow(
                id=str(uuid4()),
                token_hash=token_hash,
                user_id=user_id,
                created_at=datetime.now(UTC),
                expires_at=expires_at,
                revoked_at=None,
                ip=safe_ip,
                user_agent=safe_user_agent,
            )
        )

    async def get_active(self, token_hash: str, now: datetime) -> AuthSessionRow | None:
        """Найти активную auth-сессию по hash токена.

        Активная сессия — не отозванная и не истёкшая на момент проверки.
        """
        result = await self._db.execute(
            select(AuthSessionRow).where(
                AuthSessionRow.token_hash == token_hash,
                AuthSessionRow.revoked_at.is_(None),
                AuthSessionRow.expires_at > now,
            )
        )
        return result.scalar_one_or_none()

    async def revoke(self, token_hash: str, at: datetime) -> None:
        """Отозвать одну auth-сессию по hash токена.

        Если сессия уже отозвана или не найдена, ничего не меняем — logout
        должен быть идемпотентным.
        """
        row = (
            await self._db.execute(
                select(AuthSessionRow).where(AuthSessionRow.token_hash == token_hash)
            )
        ).scalar_one_or_none()
        if row is None or row.revoked_at is not None:
            return
        row.revoked_at = at

    async def revoke_all_for_user(self, user_id: str, at: datetime) -> None:
        """Отозвать все активные auth-сессии пользователя.

        Используется при деактивации/смене пароля, чтобы старые cookies
        перестали давать доступ.
        """
        rows = (
            await self._db.execute(
                select(AuthSessionRow).where(
                    AuthSessionRow.user_id == user_id,
                    AuthSessionRow.revoked_at.is_(None),
                )
            )
        ).scalars().all()
        for row in rows:
            row.revoked_at = at
