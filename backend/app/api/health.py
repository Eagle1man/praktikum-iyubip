from fastapi import APIRouter

from app.config import get_settings
from app.providers.factory import get_llm_provider
from app.providers.vision_factory import get_vision_provider
from app.services.model_registry import MODEL_REGISTRY

router = APIRouter()


@router.get("/health")
def health() -> dict[str, object]:
    """Проверка состояния backend и выбранных провайдеров."""
    settings = get_settings()
    provider = get_llm_provider(settings)
    vision = get_vision_provider(settings)
    return {
        "status": "ok",
        "service": "praktikum-backend",
        "llm_provider": provider.name,
        "vision_provider": vision.name,
        "models_count": len(MODEL_REGISTRY),
        "mode": settings.llm_provider,
        "edition": settings.app_edition,
        "clinic_enabled": settings.clinic_feature_enabled,
    }
