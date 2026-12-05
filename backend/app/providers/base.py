from typing import Protocol, runtime_checkable

from app.models.schemas import ChatMessage


@runtime_checkable
class LLMProvider(Protocol):
    """Контракт LLM-провайдера. Агентная логика работает только через этот интерфейс."""

    @property
    def name(self) -> str:
        """Имя провайдера для логов и диагностики."""
        ...

    def generate(self, messages: list[ChatMessage], context: dict[str, object]) -> str:
        """Сформировать ответ по истории сообщений и контексту сцены."""
        ...
