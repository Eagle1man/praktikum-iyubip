from app.models.schemas import ChatMessage
from app.providers.mock import MockLLMProvider


def test_mock_provider_is_deterministic_for_patient() -> None:
    provider = MockLLMProvider()
    messages = [ChatMessage(role="student", content="Расскажите, что вас беспокоит?")]
    context = {"role": "patient", "case_title": "Боль в груди"}

    first = provider.generate(messages, context)
    second = provider.generate(messages, context)

    assert provider.name == "mock"
    assert first == second
    assert "боль" in first.lower()


def test_mock_provider_tutor_hint() -> None:
    provider = MockLLMProvider()
    messages = [ChatMessage(role="student", content="Дайте подсказку, что делать дальше")]
    context = {"role": "tutor", "case_title": "Боль в груди", "red_flags": ["одышка"]}

    reply = provider.generate(messages, context)

    assert "подсказ" in reply.lower() or "abc" in reply.lower()


def test_mock_provider_examiner_reply() -> None:
    provider = MockLLMProvider()
    messages = [ChatMessage(role="student", content="Итоги")]
    context = {"role": "examiner", "checklist": [1, 2, 3]}

    reply = provider.generate(messages, context)

    assert "3" in reply
    assert "чек" in reply.lower()
