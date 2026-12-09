from __future__ import annotations

from app.providers.vision_base import VisionAnswer

# Честные ограничения, которые сопровождают каждый mock-ответ.
_MOCK_LIMITATIONS = [
    "Mock-провайдер не выполняет реальный анализ изображения: ответ строится по тексту вопроса.",
    (
        "VQA-модели чувствительны к формулировке вопроса; один и тот же кадр "
        "может дать разные ответы."
    ),
    (
        "QVAC VisionPsy2 и Qwen3.5-2B-MedVL пока не подключены: нет проверенных "
        "весов, лицензии и оборудования."
    ),
]


class MockVisionProvider:
    """Детерминированный учебный mock для контракта VisionProvider.

    Не притворяется, что «видит» изображение: отвечает по тексту вопроса
    простыми правилами и честно помечает ответ как mock/учебный. Реальный
    адаптер (QVAC/MedVL/MedGemma) появится только после проверки весов,
    лицензии и оборудования.
    """

    @property
    def name(self) -> str:
        return "mock"

    def answer_about_image(
        self,
        image: bytes,
        mime_type: str,
        question: str,
        context: dict[str, object],
    ) -> VisionAnswer:
        lower = question.lower()
        if any(
            token in lower
            for token in ("видно", "видим", "качество", "чётк", "четк", "размыт")
        ):
            hint = (
                "Проверьте видимость и качество изображения: нет ли размытия, "
                "бликов и обрезанных краёв."
            )
        elif any(token in lower for token in ("област", "где", "локализ", "участок")):
            hint = (
                "Уточните область интереса на изображении и сравните её с "
                "описанием кейса."
            )
        elif any(token in lower for token in ("что на", "опиш", "опиши", "найди")):
            hint = (
                "Опишите находки нейтрально и не делайте диагностических выводов "
                "без преподавателя."
            )
        else:
            hint = "Сформулируйте вопрос конкретнее: что именно проверить на изображении."

        return VisionAnswer(
            answer=(
                f"[Учебный mock-ответ, не диагноз] {hint} "
                f"Изображение получено ({mime_type}, {len(image)} байт), "
                "но реальный анализ не выполнялся."
            ),
            model="vision-mock",
            limitations=list(_MOCK_LIMITATIONS),
        )
