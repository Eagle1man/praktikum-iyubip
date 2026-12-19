from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from pydantic import ValidationError

from app.config import PROJECT_ROOT
from app.models.documentation import DocumentationForm, DocumentationOverview, DocumentationPayload

# Контент учебного модуля лежит отдельно от кейсов: его можно обновлять независимо.
DATA_DIR = PROJECT_ROOT / "content" / "documentation"


class DocumentationContentError(ValueError):
    """Ошибка в учебном контенте документации (файл/структура/дубликат)."""


def _format_validation_error(exc: ValidationError) -> str:
    # Берём только путь и сообщение, без входных значений, чтобы не утекал контент файлов.
    parts: list[str] = []
    for error in exc.errors():
        location = ".".join(str(item) for item in error.get("loc", ()))
        message = error.get("msg", "ошибка валидации")
        parts.append(f"{location}: {message}" if location else message)
    return "; ".join(parts)


def _read_json(path: Path) -> object:
    try:
        # utf-8-sig принимает UTF-8 с BOM и без него: контент пишем без BOM,
        # но не роняем загрузку на файле, сохранённом Windows-редактором.
        return json.loads(path.read_text(encoding="utf-8-sig"))
    except FileNotFoundError as exc:
        raise DocumentationContentError(f"Не найден файл контента: {path.name}") from exc
    except UnicodeDecodeError as exc:
        raise DocumentationContentError(
            f"Файл контента {path.name} должен быть в UTF-8"
        ) from exc
    except OSError as exc:
        raise DocumentationContentError(
            f"Не удалось прочитать файл контента: {path.name}"
        ) from exc
    except json.JSONDecodeError as exc:
        raise DocumentationContentError(
            f"Некорректный JSON в файле {path.name}: строка {exc.lineno}, столбец {exc.colno}"
        ) from exc


def _load_overview(data_dir: Path) -> DocumentationOverview:
    path = data_dir / "principles.json"
    raw = _read_json(path)
    try:
        return DocumentationOverview.model_validate(raw)
    except ValidationError as exc:
        raise DocumentationContentError(
            f"Некорректный principles.json: {_format_validation_error(exc)}"
        ) from exc


def _load_forms(data_dir: Path) -> list[DocumentationForm]:
    forms_dir = data_dir / "forms"
    if not forms_dir.exists():
        raise DocumentationContentError("Не найдена папка контента: forms")
    if not forms_dir.is_dir():
        raise DocumentationContentError("Путь forms должен быть папкой")

    forms: list[DocumentationForm] = []
    seen_ids: set[str] = set()
    # Только *.json по отсортированным именам: порядок стабилен и не зависит от ОС.
    for path in sorted(forms_dir.glob("*.json")):
        raw = _read_json(path)
        if not isinstance(raw, list):
            raise DocumentationContentError(
                f"Файл {path.name} должен содержать JSON-массив форм"
            )
        for index, item in enumerate(raw):
            try:
                form = DocumentationForm.model_validate(item)
            except ValidationError as exc:
                raise DocumentationContentError(
                    f"Некорректная форма в {path.name}[{index}]: {_format_validation_error(exc)}"
                ) from exc
            if form.id in seen_ids:
                raise DocumentationContentError(
                    f"Дублирующийся id формы '{form.id}' (файл {path.name})"
                )
            seen_ids.add(form.id)
            forms.append(form)
    if not forms:
        raise DocumentationContentError("Каталог форм пуст: не найдено ни одной формы")
    return forms


@lru_cache(maxsize=1)
def load_documentation(*, data_dir: str | None = None) -> DocumentationPayload:
    """Загружает и валидирует учебный контент модуля документации.

    data_dir используется тестами для подмены каталога через monkeypatch/tmp_path.
    """
    root = Path(data_dir) if data_dir is not None else DATA_DIR
    overview = _load_overview(root)
    forms = _load_forms(root)
    return DocumentationPayload(overview=overview, forms=forms)


def clear_documentation_cache() -> None:
    """Сбрасывает кэш контента (используется в тестах)."""
    load_documentation.cache_clear()
