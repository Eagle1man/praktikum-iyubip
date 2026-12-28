from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any, Literal, cast

from sqlalchemy import select, update
from sqlalchemy.engine import CursorResult
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import DocumentSetRow


@dataclass(slots=True)
class DocumentSetData:
    """Снимок комплекта документов для сервиса/API."""

    row: DocumentSetRow


class DocumentSetRepository:
    """Доступ к учебным комплектам документов.

    Репозиторий не коммитит транзакцию: это делает зависимость get_db.
    """

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def create(
        self,
        *,
        set_id: str,
        owner_id: str,
        title: str,
        status: str,
        source_kind: str,
        source_filename: str | None,
        source_text: str | None,
        record: dict[str, str],
        forms: list[dict[str, Any]],
        created_at: datetime,
        updated_at: datetime,
        version: int = 1,
    ) -> DocumentSetRow:
        row = DocumentSetRow(
            id=set_id,
            owner_id=owner_id,
            title=title,
            status=status,
            source_kind=source_kind,
            source_filename=source_filename,
            source_text=source_text,
            record=cast(dict[str, object], record),
            forms=cast(list[object], forms),
            approved_at=None,
            approved_by_user_id=None,
            approved_by_name=None,
            approved_by_role=None,
            sign_comment=None,
            created_at=created_at,
            updated_at=updated_at,
            version=version,
        )
        self._db.add(row)
        await self._db.flush()
        return row

    async def get(self, set_id: str) -> DocumentSetRow | None:
        return await self._db.get(DocumentSetRow, set_id)

    async def list_by_owner(self, owner_id: str) -> list[DocumentSetRow]:
        result = await self._db.execute(
            select(DocumentSetRow)
            .where(DocumentSetRow.owner_id == owner_id)
            .order_by(DocumentSetRow.updated_at.desc(), DocumentSetRow.created_at.desc())
        )
        return list(result.scalars().all())

    async def update(
        self,
        row: DocumentSetRow,
        *,
        title: str,
        status: str,
        forms: list[dict[str, Any]],
        updated_at: datetime,
        version: int,
    ) -> DocumentSetRow | Literal["conflict"]:
        # Условное обновление защищает от потерянных правок при гонке:
        # если версию уже сдвинули другим запросом, возвращаем конфликт.
        result = await self._db.execute(
            update(DocumentSetRow)
            .where(
                DocumentSetRow.id == row.id,
                DocumentSetRow.version == row.version,
                DocumentSetRow.status != "approved",
            )
            .values(
                title=title,
                status=status,
                forms=cast(list[object], forms),
                updated_at=updated_at,
                version=version,
            )
        )
        if cast(CursorResult[Any], result).rowcount != 1:
            return "conflict"
        await self._db.refresh(row)
        return row

    async def mark_approved(
        self,
        row: DocumentSetRow,
        *,
        approved_at: datetime,
        approved_by_user_id: str,
        approved_by_name: str,
        approved_by_role: str,
        sign_comment: str | None,
        updated_at: datetime,
        version: int,
    ) -> DocumentSetRow | Literal["already_approved", "conflict"]:
        # Атомарное условие не даёт подписать комплект дважды при гонке
        # и не затирает чужое обновление версии.
        result = await self._db.execute(
            update(DocumentSetRow)
            .where(
                DocumentSetRow.id == row.id,
                DocumentSetRow.status != "approved",
                DocumentSetRow.version == row.version,
            )
            .values(
                status="approved",
                approved_at=approved_at,
                approved_by_user_id=approved_by_user_id,
                approved_by_name=approved_by_name,
                approved_by_role=approved_by_role,
                sign_comment=sign_comment,
                updated_at=updated_at,
                version=version,
            )
        )
        if cast(CursorResult[Any], result).rowcount != 1:
            try:
                await self._db.refresh(row)
            except Exception:
                return "conflict"
            if row.status == "approved":
                return "already_approved"
            return "conflict"
        await self._db.refresh(row)
        return row
