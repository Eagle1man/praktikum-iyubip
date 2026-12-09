from app.config import Settings
from app.providers.vision_base import VisionProvider
from app.providers.vision_mock import MockVisionProvider


def get_vision_provider(settings: Settings) -> VisionProvider:
    """Вернуть vision-провайдер по конфигурации.

    Реальные адаптеры (MedGemma, QVAC VisionPsy2, Qwen3.5-2B-MedVL) не
    подключены: нет проверенных весов, лицензии и оборудования. Поэтому в MVP
    доступен только детерминированный mock.
    """
    provider = settings.vision_provider.strip().lower()
    if provider == "mock":
        return MockVisionProvider()
    raise ValueError(
        f"Неподдерживаемый VISION_PROVIDER={settings.vision_provider!r}. "
        "Для MVP доступен только 'mock'."
    )
