from app.config import Settings
from app.providers.base import LLMProvider
from app.providers.mock import MockLLMProvider


def get_llm_provider(settings: Settings) -> LLMProvider:
    """Вернуть LLM-провайдер по конфигурации.

    В MVP по умолчанию используется mock. Реальные провайдеры подключаются отдельно.
    """
    provider = settings.llm_provider.strip().lower()
    if provider == "mock":
        return MockLLMProvider()
    raise ValueError(
        f"Неподдерживаемый LLM_PROVIDER={settings.llm_provider!r}. "
        "Для MVP доступен только 'mock'."
    )
