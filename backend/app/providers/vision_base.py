from __future__ import annotations

from typing import Protocol, runtime_checkable

from pydantic import BaseModel, Field


class VisionAnswer(BaseModel):
    """Ответ vision-провайдера по учебному изображению."""

    answer: str
    model: str
    limitations: list[str] = Field(default_factory=list)


@runtime_checkable
class VisionProvider(Protocol):
    """Контракт VQA-провайдера.

    Бизнес-логика работает только через этот интерфейс и не импортирует
    конкретные клиенты моделей. Ответ всегда предварительный.
    """

    @property
    def name(self) -> str:
        """Имя провайдера для логов и диагностики."""
        ...

    def answer_about_image(
        self,
        image: bytes,
        mime_type: str,
        question: str,
        context: dict[str, object],
    ) -> VisionAnswer:
        """Сформировать предварительный ответ об изображении."""
        ...
