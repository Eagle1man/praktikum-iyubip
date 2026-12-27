from __future__ import annotations

import csv
import io
import json
import re
import zipfile
from pathlib import Path
from typing import Any
from xml.etree import ElementTree

from app.models.documents import (
    ALLOWED_EVENT_TYPES,
    ALLOWED_SEX,
    RECORD_KEYS_ORDER,
    DocumentParseMatch,
    DocumentParseResult,
    normalize_event_date,
)
from app.services.document_rules import get_record_field_labels, load_document_rules

ALLOWED_EXTENSIONS = {"txt", "md", "markdown", "csv", "json", "docx", "pdf"}
MAX_DOCX_UNCOMPRESSED_BYTES = 5 * 1024 * 1024
MAX_PDF_PAGES = 20

# Паттерны для извлечения полей: эвристика для неподготовленных файлов.
_DATE_PAT = r"(\d{1,2}[./]\d{1,2}[./]\d{4}|\d{4}-\d{2}-\d{2})"
_FIELD_PATTERNS: dict[str, re.Pattern[str]] = {
    "event_date": re.compile(
        rf"(?:Дата(?:\s+(?:события|прививки|вакцинации|осмотра))?)\s*[:—–\-]?\s*{_DATE_PAT}",
        re.IGNORECASE,
    ),
    "patient_label": re.compile(
        r"(?:Пациент|ФИО|Реб[её]нок|Больной)\s*[:—–\-]\s*([^\n;]{1,120})",
        re.IGNORECASE,
    ),
    "age": re.compile(
        r"(?:Возраст|Дата\s+рождения|Год\s+рождения)\s*[:—–\-]\s*([^\n;]{1,80})",
        re.IGNORECASE,
    ),
    "sex": re.compile(
        r"(?:^|\n|\s)Пол\s*[:—–\-]\s*(женск\w*|мужск\w*)",
        re.IGNORECASE,
    ),
    "vaccine_name": re.compile(
        r"(?:Препарат|Вакцина|Прививка(?:\s+против)?|Наименование\s+прививки|Вид\s+(?:профилактической\s+)?прививки|Наименование\s+МИБП)\s*[:—–\-]\s*([^\n;]{1,120})",
        re.IGNORECASE,
    ),
    "series": re.compile(
        r"(?:Серия(?:\s*/\s*партия)?|Партия|Контрольный\s+номер)\s*[:—–\-]?\s*([A-Za-zА-Яа-яЁё0-9][A-Za-zА-Яа-яЁё0-9\-/]{0,39})",
        re.IGNORECASE,
    ),
    "dose": re.compile(
        r"(?:Доза|Дозировка|Количество)\s*[:—–\-]\s*([^\n;]{1,80})",
        re.IGNORECASE,
    ),
    "specialist": re.compile(
        r"(?:Специалист|Исполнитель|Врач|Медсестра|Медицинская\s+сестра|Ответственный)\s*[:—–\-]\s*([^\n;]{1,120})",
        re.IGNORECASE,
    ),
}

_FIELD_MAX_LEN: dict[str, int] = {
    "event_date": 32,
    "patient_label": 200,
    "age": 120,
    "sex": 20,
    "event_type": 64,
    "vaccine_name": 300,
    "series": 120,
    "dose": 120,
    "specialist": 200,
}


class DocumentParseError(ValueError):
    """Контролируемая ошибка чтения/разбора файла."""

    def __init__(self, detail: str, *, status_code: int = 422) -> None:
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


def _clean_filename(filename: str | None) -> str:
    name = (filename or "").strip()
    if not name:
        return "file"
    # Берём только имя файла, без каталогов.
    name = name.replace("\\", "/").split("/")[-1].strip()
    return name or "file"


def _extension(filename: str) -> str:
    return Path(filename).suffix.lower().lstrip(".")


def _normalize_text(text: str) -> str:
    # Нормализуем переводы строк, сохраняем содержимое по строкам.
    return text.replace("\r\n", "\n").replace("\r", "\n")


def _collapse_spaces(value: str) -> str:
    return re.sub(r"\s+", " ", value).strip()


def _trim_value(value: str, *, max_len: int = 300) -> str:
    cleaned = value.strip().strip(" .;,")
    if len(cleaned) > max_len:
        cleaned = cleaned[:max_len].rstrip()
    return cleaned


def _decode_text_bytes(data: bytes) -> str:
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            return data.decode("cp1251")
        except UnicodeDecodeError as exc:
            raise DocumentParseError(
                "Не удалось прочитать текст файла (неподдерживаемая кодировка UTF-8 или CP1251).",
                status_code=422,
            ) from exc


def _extract_docx_text(data: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            try:
                info = archive.getinfo("word/document.xml")
            except KeyError as exc:
                raise DocumentParseError(
                    "Не удалось прочитать DOCX-файл.", status_code=422
                ) from exc
            # Ограничиваем размер распакованного документа, чтобы не уйти в тяжёлый разбор.
            if info.file_size > MAX_DOCX_UNCOMPRESSED_BYTES:
                raise DocumentParseError(
                    "DOCX-файл содержит слишком большой объём текста. "
                    "Уменьшите файл или введите данные вручную.",
                    status_code=422,
                )
            with archive.open("word/document.xml") as handle:
                xml_bytes = handle.read(MAX_DOCX_UNCOMPRESSED_BYTES + 1)
            if len(xml_bytes) > MAX_DOCX_UNCOMPRESSED_BYTES:
                raise DocumentParseError(
                    "DOCX-файл содержит слишком большой объём текста. "
                    "Уменьшите файл или введите данные вручную.",
                    status_code=422,
                )
    except DocumentParseError:
        raise
    except (zipfile.BadZipFile, RuntimeError, NotImplementedError, OSError, EOFError) as exc:
        # Не возвращаем текст/содержимое исходного файла в сообщении об ошибке.
        raise DocumentParseError("Не удалось прочитать DOCX-файл.", status_code=422) from exc

    try:
        root = ElementTree.fromstring(xml_bytes)
    except ElementTree.ParseError as exc:
        raise DocumentParseError("Не удалось прочитать DOCX-файл.", status_code=422) from exc

    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    paragraphs: list[str] = []
    for paragraph in root.findall(".//w:p", ns):
        parts: list[str] = []
        for node in paragraph.findall(".//w:t", ns):
            if node.text:
                parts.append(node.text)
        line = "".join(parts)
        if line.strip():
            paragraphs.append(line)
        elif paragraphs and paragraphs[-1] != "":
            # Пустая строка разделяет абзацы, но не плодим хвост.
            paragraphs.append("")
    # Схлопываем лишние пустые строки.
    cleaned: list[str] = []
    for line in paragraphs:
        if line == "" and (not cleaned or cleaned[-1] == ""):
            continue
        cleaned.append(line)
    return "\n".join(cleaned).strip()


def _extract_pdf_text(data: bytes) -> tuple[str, list[str]]:
    warnings: list[str] = [
        "PDF: извлечение текста выполняется в упрощённом режиме (текстовый слой); "
        "результат проверьте вручную (ТРЕБУЕТ ПРОВЕРКИ)."
    ]
    # Пробуем опциональный pypdf, если он установлен в окружении (зависимость не добавляем).
    pypdf_module: Any | None = None
    try:
        import pypdf as _pypdf  # type: ignore[import-not-found]

        pypdf_module = _pypdf
    except Exception:
        pypdf_module = None

    if pypdf_module is not None:
        try:
            reader = pypdf_module.PdfReader(io.BytesIO(data))
            pages = list(reader.pages)
            total_pages = len(pages)
            pages_text: list[str] = []
            for page in pages[:MAX_PDF_PAGES]:
                extracted = page.extract_text() or ""
                if extracted.strip():
                    pages_text.append(extracted)
            if total_pages > MAX_PDF_PAGES:
                warnings.append(
                    f"PDF: обработаны первые {MAX_PDF_PAGES} страниц из {total_pages}; "
                    "остальные страницы не анализировались (ТРЕБУЕТ ПРОВЕРКИ)."
                )
            text = "\n".join(pages_text).strip()
            if not text:
                warnings.append(
                    "PDF: текст не извлечён (скан или сложное кодирование шрифтов). "
                    "Введите данные вручную — OCR в MVP не подключён."
                )
            return text, warnings
        except Exception:
            warnings.append(
                "PDF: текст не извлечён (ошибка чтения текстового слоя). "
                "Введите данные вручную — OCR в MVP не подключён."
            )
            return "", warnings

    # Упрощённая эвристика для простых текстовых PDF: ищем текстовые операторы и декодируем строки.
    text = _extract_pdf_text_heuristic(data)
    if not text.strip():
        warnings.append(
            "PDF: текст не извлечён (скан или сложное кодирование шрифтов). "
            "Введите данные вручную — OCR в MVP не подключён."
        )
    return text, warnings


def _extract_pdf_text_heuristic(data: bytes) -> str:
    chunks: list[str] = []
    for match in re.finditer(rb"stream\r?\n(.*?)\r?\nendstream", data, flags=re.DOTALL):
        raw = match.group(1)
        candidates = [raw]
        try:
            import zlib

            candidates.insert(0, zlib.decompress(raw))
        except Exception:
            pass
        for candidate in candidates:
            if not candidate:
                continue
            for string_match in re.finditer(
                rb"\((?:[^()\\]|\\.)*\)\s*(?:Tj|'|\")", candidate, flags=re.DOTALL
            ):
                token = string_match.group(0)
                inner = re.search(rb"\((?:[^()\\]|\\.)*\)", token, flags=re.DOTALL)
                if inner is None:
                    continue
                chunks.append(_decode_pdf_string(inner.group(0)[1:-1]))
            for array_match in re.finditer(rb"\[(.*?)\]\s*TJ", candidate, flags=re.DOTALL):
                for inner in re.finditer(
                    rb"\((?:[^()\\]|\\.)*\)", array_match.group(1), flags=re.DOTALL
                ):
                    chunks.append(_decode_pdf_string(inner.group(0)[1:-1]))
    # Оставляем только читаемые непустые фрагменты.
    readable = [_collapse_spaces(chunk) for chunk in chunks if _collapse_spaces(chunk)]
    # Убираем подряд идущие дубли.
    result: list[str] = []
    for item in readable:
        if not result or result[-1] != item:
            result.append(item)
    return "\n".join(result).strip()


def _decode_pdf_string(raw: bytes) -> str:
    # Минимальный набор escape-последовательностей PDF literal string.
    replacements = [
        (b"\\n", b"\n"),
        (b"\\r", b"\r"),
        (b"\\t", b"\t"),
        (b"\\b", b"\b"),
        (b"\\f", b"\f"),
        (b"\\(", b"("),
        (b"\\)", b")"),
        (b"\\\\", b"\\"),
    ]
    value = raw
    for src, dst in replacements:
        value = value.replace(src, dst)

    def _octal_replace(match: re.Match[bytes]) -> bytes:
        try:
            return bytes([int(match.group(1), 8)])
        except Exception:
            return match.group(0)

    value = re.sub(rb"\\([0-7]{1,3})", _octal_replace, value)
    for encoding in ("utf-8", "cp1251", "latin-1"):
        try:
            return value.decode(encoding)
        except UnicodeDecodeError:
            continue
    return value.decode("latin-1", errors="ignore")


def _extract_text(filename: str, extension: str, data: bytes) -> tuple[str, list[str]]:
    warnings: list[str] = []
    if extension in {"txt", "md", "markdown", "csv", "json"}:
        return _normalize_text(_decode_text_bytes(data)), warnings
    if extension == "docx":
        return _normalize_text(_extract_docx_text(data)), warnings
    if extension == "pdf":
        text, pdf_warnings = _extract_pdf_text(data)
        return _normalize_text(text), pdf_warnings
    raise DocumentParseError(
        "Формат файла не поддерживается. Доступны: TXT, MD, CSV, JSON, DOCX, PDF (текстовый слой).",
        status_code=415,
    )


def _validate_date_candidate(value: str) -> str | None:
    normalized = normalize_event_date(value)
    # Проверяем, что дата реально существует.
    try:
        from datetime import datetime as _dt

        _dt.strptime(normalized, "%Y-%m-%d")
    except ValueError:
        return None
    return normalized


def _normalize_sex(value: str) -> str | None:
    lowered = value.strip().lower()
    if lowered.startswith("жен"):
        return "женский"
    if lowered.startswith("муж"):
        return "мужской"
    return None


def _extract_event_type(text: str) -> str | None:
    lowered = text.lower()
    if re.search(r"прививк|вакцин|иммуниз|иммунопрофил", lowered):
        return "Профилактическая прививка"
    if re.search(r"осмотр|наблюден|диспансер", lowered):
        return "Осмотр/наблюдение"
    return None


def _line_evidence(text: str, match: re.Match[str], *, max_len: int = 200) -> str:
    start = match.start()
    line_start = text.rfind("\n", 0, start)
    line_start = 0 if line_start == -1 else line_start + 1
    line_end = text.find("\n", match.end())
    line_end = len(text) if line_end == -1 else line_end
    evidence = _collapse_spaces(text[line_start:line_end])
    if not evidence:
        evidence = _collapse_spaces(match.group(0))
    if len(evidence) > max_len:
        evidence = evidence[: max_len - 1].rstrip() + "…"
    return evidence


def _safe_str(value: object, *, max_len: int) -> str | None:
    if not isinstance(value, str):
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            value = str(value)
        else:
            return None
    cleaned = _trim_value(str(value), max_len=max_len)
    return cleaned or None


def _parse_json_record(
    text: str, labels: dict[str, str]
) -> tuple[dict[str, str], list[DocumentParseMatch], list[str], bool]:
    suggested: dict[str, str] = {}
    matches: list[DocumentParseMatch] = []
    warnings: list[str] = []
    try:
        payload = json.loads(text)
    except Exception:
        return suggested, matches, warnings, False
    if not isinstance(payload, dict):
        return suggested, matches, warnings, False

    for key in RECORD_KEYS_ORDER:
        if key not in payload:
            continue
        raw = _safe_str(payload.get(key), max_len=_FIELD_MAX_LEN.get(key, 200))
        if raw is None:
            continue
        value: str | None = raw
        if key == "event_date":
            value = _validate_date_candidate(raw)
            if value is None:
                warnings.append("Поле event_date в JSON не распознано как дата.")
                continue
        elif key == "sex":
            normalized = _normalize_sex(raw) or (raw if raw in ALLOWED_SEX else None)
            if normalized not in ALLOWED_SEX or not normalized:
                warnings.append("Поле sex в JSON не распознано (допустимо: женский/мужской).")
                continue
            value = normalized
        elif key == "event_type":
            if raw not in ALLOWED_EVENT_TYPES:
                warnings.append(
                    "Поле event_type в JSON не распознано (выберите значение из списка)."
                )
                continue
            value = raw
        else:
            value = raw

        if value:
            suggested[key] = value
            matches.append(
                DocumentParseMatch(
                    key=key,
                    label=labels.get(key, key),
                    value=value,
                    evidence=f'JSON-поле "{key}"',
                )
            )
    return suggested, matches, warnings, bool(suggested)


def _parse_csv_record(
    text: str, labels: dict[str, str]
) -> tuple[dict[str, str], list[DocumentParseMatch], list[str], bool]:
    suggested: dict[str, str] = {}
    matches: list[DocumentParseMatch] = []
    warnings: list[str] = []

    # Обрабатываем CSV только по первой непустой строке заголовков.
    # Не выбрасываем пустые строки из середины текста целиком: это ломает поля в кавычках.
    raw_lines = text.split("\n")
    header_index = next((i for i, line in enumerate(raw_lines) if line.strip()), None)
    if header_index is None:
        return suggested, matches, warnings, False
    header_line = raw_lines[header_index]
    has_data_line = any(line.strip() for line in raw_lines[header_index + 1 :])
    if not has_data_line:
        return suggested, matches, warnings, False

    delimiter = ";" if header_line.count(";") > header_line.count(",") else ","
    csv_text = "\n".join(raw_lines[header_index:])
    try:
        reader = csv.DictReader(io.StringIO(csv_text), delimiter=delimiter)
        fieldnames = [name.strip() for name in (reader.fieldnames or []) if isinstance(name, str)]
        known = [name for name in fieldnames if name in RECORD_KEYS_ORDER]
        if len(known) < 2:
            return suggested, matches, warnings, False
        row = next(reader)
    except (StopIteration, csv.Error, UnicodeDecodeError):
        return suggested, matches, warnings, False
    except Exception:
        # Не показываем содержимое файла и не падаем 500 на битом CSV.
        return suggested, matches, warnings, False
    if not isinstance(row, dict):
        return suggested, matches, warnings, False

    for key in RECORD_KEYS_ORDER:
        if key not in row:
            continue
        raw = _safe_str(row.get(key), max_len=_FIELD_MAX_LEN.get(key, 300))
        if raw is None:
            continue
        value: str | None = raw
        if key == "event_date":
            value = _validate_date_candidate(raw)
            if value is None:
                warnings.append("Поле event_date в CSV не распознано как дата.")
                continue
        elif key == "sex":
            normalized = _normalize_sex(raw) or (raw if raw in ALLOWED_SEX else None)
            if normalized not in ALLOWED_SEX or not normalized:
                warnings.append("Поле sex в CSV не распознано (допустимо: женский/мужской).")
                continue
            value = normalized
        elif key == "event_type":
            if raw not in ALLOWED_EVENT_TYPES:
                warnings.append(
                    "Поле event_type в CSV не распознано (выберите значение из списка)."
                )
                continue
            value = raw
        if value:
            suggested[key] = value
            matches.append(
                DocumentParseMatch(
                    key=key,
                    label=labels.get(key, key),
                    value=value,
                    evidence=f'CSV-колонка "{key}"',
                )
            )

    # Предупреждаем, если есть ещё строки данных.
    extra_rows = 0
    for _ in reader:
        extra_rows += 1
        if extra_rows > 0:
            break
    if extra_rows > 0:
        warnings.append(
            "CSV содержит несколько строк — разобрана первая запись; "
            "остальные внесите вручную или сформируйте отдельные комплекты."
        )

    return suggested, matches, warnings, bool(suggested)


def _parse_regex_record(
    text: str, labels: dict[str, str]
) -> tuple[dict[str, str], list[DocumentParseMatch], list[str]]:
    suggested: dict[str, str] = {}
    matches: list[DocumentParseMatch] = []
    warnings: list[str] = []

    for key in RECORD_KEYS_ORDER:
        pattern = _FIELD_PATTERNS.get(key)
        if pattern is None:
            continue
        found = pattern.search(text)
        if found is None:
            continue
        raw = found.group(1) if found.lastindex else found.group(0)
        raw = _trim_value(raw, max_len=_FIELD_MAX_LEN.get(key, 300))
        if not raw:
            continue

        value: str | None = raw
        if key == "event_date":
            value = _validate_date_candidate(raw)
            if value is None:
                warnings.append("Дата найдена в тексте, но не распознана как календарная дата.")
                continue
        elif key == "sex":
            value = _normalize_sex(raw)
            if value is None:
                continue
        elif key in {"patient_label", "specialist"}:
            value = _trim_value(raw, max_len=200)
        elif key == "vaccine_name":
            value = _trim_value(raw, max_len=300)
        elif key in {"age", "series", "dose"}:
            value = _trim_value(raw, max_len=120)

        if value:
            suggested[key] = value
            matches.append(
                DocumentParseMatch(
                    key=key,
                    label=labels.get(key, key),
                    value=value,
                    evidence=_line_evidence(text, found),
                )
            )

    # event_type — не отдельная метка, а по ключевым словам.
    if "event_type" not in suggested:
        event_type = _extract_event_type(text)
        if event_type:
            suggested["event_type"] = event_type
            evidence = "Найдено ключевое слово в тексте."
            for line in text.split("\n"):
                if re.search(
                    r"прививк|вакцин|иммуниз|иммунопрофил|осмотр|наблюден|диспансер", line.lower()
                ):
                    evidence = _collapse_spaces(line)[:200]
                    break
            matches.append(
                DocumentParseMatch(
                    key="event_type",
                    label=labels.get("event_type", "Событие"),
                    value=event_type,
                    evidence=evidence,
                )
            )

    # Упорядочиваем matches по порядку полей записи.
    order = {key: index for index, key in enumerate(RECORD_KEYS_ORDER)}
    matches.sort(key=lambda item: order.get(item.key, 999))
    return suggested, matches, warnings


def parse_uploaded_file(filename: str | None, data: bytes) -> DocumentParseResult:
    """Извлекает текст и детерминированно строит подсказку полей записи из файла.

    Не использует LLM/сеть. Не сохраняет содержимое. Возвращаемые данные безопасны
    для API ответов и предназначены для последующей проверки специалистом.
    """
    try:
        return _parse_uploaded_file_impl(filename, data)
    except DocumentParseError:
        raise
    except Exception as exc:
        # Не отдаём содержимое файла/внутренние детали наружу.
        raise DocumentParseError(
            "Не удалось разобрать файл. Проверьте формат и введите данные вручную.",
            status_code=422,
        ) from exc


def _parse_uploaded_file_impl(filename: str | None, data: bytes) -> DocumentParseResult:
    rules = load_document_rules()
    max_source_chars, max_upload_bytes = (
        int(rules["limits"]["max_source_chars"]),
        int(rules["limits"]["max_upload_bytes"]),
    )
    labels = get_record_field_labels(rules)

    safe_name = _clean_filename(filename)
    extension = _extension(safe_name)

    if not extension or extension not in ALLOWED_EXTENSIONS:
        raise DocumentParseError(
            "Формат файла не поддерживается. "
            "Доступны: TXT, MD, CSV, JSON, DOCX, PDF (текстовый слой).",
            status_code=415,
        )
    if len(data) == 0:
        raise DocumentParseError("Файл пуст.", status_code=400)
    if len(data) > max_upload_bytes:
        raise DocumentParseError(
            "Файл больше 1 МБ. Уменьшите файл или введите данные вручную.",
            status_code=413,
        )

    full_text, warnings = _extract_text(safe_name, extension, data)
    full_text = _normalize_text(full_text)
    text_length = len(full_text)
    truncated = text_length > max_source_chars
    extracted_text = full_text[:max_source_chars]
    if truncated:
        warnings.append("Текст сокращён до 20000 символов; разбор выполнен по началу документа.")

    suggested: dict[str, str] = {}
    matches: list[DocumentParseMatch] = []

    parse_warnings: list[str] = []
    if extension == "json":
        suggested, matches, parse_warnings, used_structured = _parse_json_record(
            extracted_text, labels
        )
        warnings.extend(parse_warnings)
        if not used_structured:
            # JSON не распознан как объект с известными полями — пробуем regex по тексту.
            suggested, matches, parse_warnings = _parse_regex_record(extracted_text, labels)
            warnings.extend(parse_warnings)
    elif extension == "csv":
        suggested, matches, parse_warnings, used_structured = _parse_csv_record(
            extracted_text, labels
        )
        warnings.extend(parse_warnings)
        if not used_structured:
            suggested, matches, parse_warnings = _parse_regex_record(extracted_text, labels)
            warnings.extend(parse_warnings)
    else:
        suggested, matches, parse_warnings = _parse_regex_record(extracted_text, labels)
        warnings.extend(parse_warnings)

    # Гарантируем порядок matches по порядку полей записи.
    order = {key: index for index, key in enumerate(RECORD_KEYS_ORDER)}
    matches.sort(key=lambda item: order.get(item.key, 999))

    # missing_required — человекочитаемые label обязательных полей, которых нет в suggested.
    missing_required: list[str] = []
    for item in rules["record_fields"]:
        if not isinstance(item, dict):
            continue
        key = item.get("key")
        label = item.get("label")
        if item.get("required") is True and isinstance(key, str) and isinstance(label, str):
            if not suggested.get(key, "").strip():
                missing_required.append(label)

    if not extracted_text.strip():
        warnings.append("Текст не извлечён из файла — заполните запись вручную.")
    elif not suggested:
        warnings.append(
            "Поля не распознаны автоматически — проверьте текст и заполните запись вручную."
        )

    if suggested:
        warnings.append("Распознанные значения требуют проверки специалистом (ТРЕБУЕТ ПРОВЕРКИ).")

    # Убираем дубли предупреждений, сохраняя порядок.
    deduped_warnings: list[str] = []
    for warning in warnings:
        if warning not in deduped_warnings:
            deduped_warnings.append(warning)

    return DocumentParseResult(
        filename=safe_name,
        extension=extension,
        text_length=text_length,
        extracted_text=extracted_text,
        truncated=truncated,
        suggested=suggested,
        matches=matches,
        missing_required=missing_required,
        warnings=deduped_warnings,
    )
