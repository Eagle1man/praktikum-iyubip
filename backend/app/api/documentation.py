from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.models.documentation import DocumentationPayload
from app.services.documentation_store import DocumentationContentError, load_documentation

router = APIRouter()


@router.get("/documentation", response_model=DocumentationPayload)
def get_documentation() -> DocumentationPayload:
    """Возвращает учебный контент модуля документации (обзор + каталог форм)."""
    try:
        return load_documentation()
    except DocumentationContentError as exc:
        # Детали не отдаём клиенту: в сообщении могут быть пути/структура контента.
        raise HTTPException(
            status_code=500,
            detail="Учебный контент модуля документации не прошёл проверку.",
        ) from exc
