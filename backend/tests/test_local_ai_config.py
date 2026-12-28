from __future__ import annotations

import pytest

from app.config import Settings
from app.providers.factory import get_llm_provider
from app.providers.vision_factory import get_vision_provider


def test_settings_reads_provider_values_from_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LLM_PROVIDER", "mock")
    monkeypatch.setenv("VISION_PROVIDER", "mock")
    monkeypatch.setenv("EMBEDDING_PROVIDER", "mock")

    settings = Settings()

    assert settings.llm_provider == "mock"
    assert settings.vision_provider == "mock"
    assert settings.embedding_provider == "mock"


def test_llm_factory_rejects_unknown_provider_with_clear_error() -> None:
    settings = Settings(llm_provider="ollama")

    with pytest.raises(ValueError) as exc_info:
        get_llm_provider(settings)

    message = str(exc_info.value)
    assert "LLM_PROVIDER" in message
    assert "ollama" in message
    assert "mock" in message


def test_vision_factory_rejects_unknown_provider_with_clear_error() -> None:
    settings = Settings(vision_provider="medgemma")

    with pytest.raises(ValueError) as exc_info:
        get_vision_provider(settings)

    message = str(exc_info.value)
    assert "VISION_PROVIDER" in message
    assert "medgemma" in message
    assert "mock" in message


def test_mock_provider_is_deterministic_and_local() -> None:
    settings = Settings(llm_provider="mock", vision_provider="mock", embedding_provider="mock")
    llm = get_llm_provider(settings)
    vision = get_vision_provider(settings)

    messages = []
    context = {"role": "examiner", "checklist": [1, 2, 3]}

    assert llm.name == "mock"
    assert llm.generate(messages, context) == llm.generate(messages, context)

    answer1 = vision.answer_about_image(b"fake-image", "image/png", "Что видно?", {})
    answer2 = vision.answer_about_image(b"fake-image", "image/png", "Что видно?", {})
    assert vision.name == "mock"
    assert answer1.model_dump() == answer2.model_dump()
    assert answer1.model == "vision-mock"
    assert answer1.limitations
