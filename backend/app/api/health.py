from fastapi import APIRouter

from app.config import get_settings
from app.providers.factory import get_llm_provider

router = APIRouter()


@router.get("/health")
def health() -> dict[str, object]:
    """Проверка состояния backend и выбранного провайдера."""
    settings = get_settings()
    provider = get_llm_provider(settings)
    return {
        "status": "ok",
        "service": "praktikum-backend",
        "llm_provider": provider.name,
        "mode": settings.llm_provider,
    }
