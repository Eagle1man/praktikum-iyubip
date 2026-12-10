import base64

import pytest
from fastapi.testclient import TestClient
from httpx import Response

from app.config import Settings
from app.providers.vision_factory import get_vision_provider
from app.providers.vision_mock import MockVisionProvider

# Валидный PNG 1x1 (прозрачный пиксель) — минимальное учебное изображение.
TINY_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)
MAX_IMAGE_BYTES = 5 * 1024 * 1024


def _analyze(
    student_client: TestClient,
    *,
    data: bytes = TINY_PNG,
    mime_type: str = "image/png",
    question: str = "Что видно на изображении?",
) -> Response:
    return student_client.post(
        "/api/vision/analyze",
        files={"file": ("study.png", data, mime_type)},
        data={"question": question},
    )


def test_vision_analyze_success(student_client: TestClient) -> None:
    response = _analyze(student_client)

    assert response.status_code == 200
    payload = response.json()
    assert payload["provider"] == "mock"
    assert payload["model"] == "vision-mock"
    assert payload["provisional"] is True
    assert payload["requires_verification"] is True
    assert payload["disclaimer"] == "Предварительный ответ ИИ. Требует проверки специалистом."
    assert "не диагноз" in payload["answer"].lower()
    assert payload["limitations"]

    limitations = " ".join(payload["limitations"]).lower()
    assert "qvac" in limitations
    assert "qwen" in limitations
    assert "формулировк" in limitations


def test_vision_rejects_wrong_mime_type(student_client: TestClient) -> None:
    response = _analyze(student_client, mime_type="text/plain")

    assert response.status_code == 415


def test_vision_rejects_too_large_file(student_client: TestClient) -> None:
    response = _analyze(student_client, data=b"0" * (MAX_IMAGE_BYTES + 1))

    assert response.status_code == 413


def test_vision_rejects_empty_file(student_client: TestClient) -> None:
    response = _analyze(student_client, data=b"")

    assert response.status_code == 400


@pytest.mark.parametrize("question", ["", "   ", "вопрос" * 100])
def test_vision_rejects_invalid_question(student_client: TestClient, question: str) -> None:
    response = _analyze(student_client, question=question)

    assert response.status_code == 422


def test_mock_vision_provider_is_deterministic() -> None:
    provider = MockVisionProvider()

    first = provider.answer_about_image(b"png-bytes", "image/png", "Где область интереса?", {})
    second = provider.answer_about_image(b"png-bytes", "image/png", "Где область интереса?", {})

    assert provider.name == "mock"
    assert first == second
    assert first.model == "vision-mock"
    assert "не диагноз" in first.answer.lower()


def test_mock_vision_provider_implements_contract() -> None:
    from app.providers.vision_base import VisionProvider

    assert isinstance(MockVisionProvider(), VisionProvider)


def test_unknown_vision_provider_raises_clear_error() -> None:
    settings = Settings(vision_provider="qvac")

    with pytest.raises(ValueError, match="VISION_PROVIDER"):
        get_vision_provider(settings)
