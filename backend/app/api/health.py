import asyncio

from fastapi import APIRouter
from sqlalchemy import text

from app.config import get_settings
from app.db.session import get_session_factory
from app.providers.factory import get_llm_provider
from app.providers.vision_factory import get_vision_provider
from app.services.model_registry import MODEL_REGISTRY

router = APIRouter()

# Короткий таймаут, чтобы health не зависал на недоступной БД и не блокировал
# мониторинг; при превышении считаем компонент недоступным.
_DB_CHECK_TIMEOUT_SECONDS = 1.0


async def _check_database() -> str:
    """Проверяет доступность БД через минимальный запрос.

    Возвращает только статус без деталей подключения/исключения, чтобы не
    раскрывать инфраструктуру и не утекать путями/секретами в ответ и логи.
    """
    try:
        factory = get_session_factory()
        async with factory() as session:
            await asyncio.wait_for(
                session.execute(text("SELECT 1")),
                timeout=_DB_CHECK_TIMEOUT_SECONDS,
            )
        return "ok"
    except Exception:
        # Текст исключения намеренно не логируем: в нём могут быть URL/пути.
        return "unavailable"


@router.get("/health")
async def health() -> dict[str, object]:
    """Отдаёт состояние backend и зависимостей.

    Код ответа остаётся 200 даже при деградации: сервис жив, но часть
    необязательных/внешних компонентов недоступна, что видно по полям статуса.
    """
    settings = get_settings()

    # Провайдеры разрешаем отдельно: ошибка конфигурации одного компонента
    # не должна превращать health в 500.
    try:
        llm_name = get_llm_provider(settings).name
        llm_status = "ok"
    except Exception:
        llm_name = settings.llm_provider
        llm_status = "unavailable"

    try:
        vision_name = get_vision_provider(settings).name
        vision_status = "ok"
    except Exception:
        vision_name = settings.vision_provider
        vision_status = "unavailable"

    database_status = await _check_database()
    overall_status = (
        "ok"
        if database_status == "ok" and llm_status == "ok" and vision_status == "ok"
        else "degraded"
    )
    return {
        "status": overall_status,
        "service": "praktikum-backend",
        "llm_provider": llm_name,
        "vision_provider": vision_name,
        "models_count": len(MODEL_REGISTRY),
        "mode": settings.llm_provider,
        "edition": settings.app_edition,
        "clinic_enabled": settings.clinic_feature_enabled,
        "database": database_status,
        "llm_status": llm_status,
        "vision_status": vision_status,
    }
