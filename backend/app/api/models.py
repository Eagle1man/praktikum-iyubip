from fastapi import APIRouter

from app.models.schemas import ModelInfo
from app.services.model_registry import list_models

router = APIRouter()


@router.get("/models", response_model=list[ModelInfo])
def get_models() -> list[ModelInfo]:
    """Реестр моделей: кандидаты, запланированные и mock-компоненты."""
    return list_models()
