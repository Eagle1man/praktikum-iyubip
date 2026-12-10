"""Фильтрация данных перед записью в аудит.

Почему отдельный модуль: фильтр нужен и сервису аудита, и репозиторию.
Если оставить его только в сервисе, любой прямой вызов репозитория обойдёт
защиту. Здесь нет зависимостей от БД, поэтому импортировать безопасно отовсюду.
"""

from __future__ import annotations

from typing import Any

# Ключи, которые нельзя писать в аудит ни при каких обстоятельствах:
# в них может оказаться ПДн, секрет или содержимое диалога/изображения.
_SENSITIVE_KEYS = frozenset(
    {
        "content",
        "message",
        "password",
        "token",
        "cookie",
        "image",
        "question",
        "fact_sheet",
        "checklist",
        "tutor_hints",
    }
)


def _is_sensitive_key(key: object) -> bool:
    """Относится ли ключ к чувствительным данным (сравнение без учёта регистра)."""
    return isinstance(key, str) and key.casefold() in _SENSITIVE_KEYS


def _scrub(value: Any) -> Any:
    """Рекурсивно удаляет чувствительные ключи из вложенных структур.

    Плоской фильтрации недостаточно: чувствительное поле внутри вложенного
    объекта или списка всё равно попало бы в БД.
    """
    if isinstance(value, dict):
        cleaned: dict[str, object] = {}
        for key, item in value.items():
            if _is_sensitive_key(key):
                continue
            cleaned[str(key)] = _scrub(item)
        return cleaned
    if isinstance(value, list):
        return [_scrub(item) for item in value]
    if isinstance(value, tuple):
        return [_scrub(item) for item in value]
    return value


def sanitize_meta(meta: dict[str, object] | None) -> dict[str, object]:
    """Возвращает копию метаданных без чувствительных ключей.

    Исходный словарь не мутируется: вызывающий код может использовать его дальше.
    """
    if not meta:
        return {}
    cleaned: dict[str, object] = {}
    for key, value in meta.items():
        if _is_sensitive_key(key):
            continue
        cleaned[str(key)] = _scrub(value)
    return cleaned
