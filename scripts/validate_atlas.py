#!/usr/bin/env python3
"""Валидация целостности анатомического атласа.

Проверяет согласованность манифеста, каталога (catalog.ts), карты ассетов
(assets.ts) и самих SVG-файлов. Только stdlib.

Запуск:
    python scripts/validate_atlas.py
    python scripts/validate_atlas.py --strict
    python scripts/validate_atlas.py --json

Коды возврата:
    0 — ошибок нет (в режиме --strict: нет и предупреждений)
    1 — есть ошибки (или предупреждения в режиме --strict)
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
ATLAS_DIR = ROOT / "frontend" / "src" / "atlas"
ASSETS_DIR = ATLAS_DIR / "assets"
MANIFEST_PATH = ATLAS_DIR / "manifest.json"
CATALOG_PATH = ATLAS_DIR / "catalog.ts"
ASSETS_TS_PATH = ATLAS_DIR / "assets.ts"

# Обязательные непустые поля верхнеуровневой записи манифеста (проверка 2).
REQUIRED_ENTRY_FIELDS = [
    "id",
    "title",
    "file",
    "sourceTitle",
    "sourceUrl",
    "pageUrl",
    "license",
    "licenseUrl",
    "author",
]

# Значения лицензии, которые считаются незаполненными.
UNKNOWN_LICENSE_VALUES = {"", "unknown", "none", "n/a", "null"}


@dataclass
class Issue:
    """Одна проблема, найденная при проверке."""

    level: str  # "OK" | "WARN" | "FAIL" | "INFO"
    message: str
    path: str = ""


@dataclass
class Report:
    """Накопитель результатов проверки."""

    issues: list[Issue] = field(default_factory=list)
    entries_checked: int = 0

    def ok(self, message: str, path: str = "") -> None:
        self.issues.append(Issue("OK", message, path))

    def info(self, message: str, path: str = "") -> None:
        self.issues.append(Issue("INFO", message, path))

    def warn(self, message: str, path: str = "") -> None:
        self.issues.append(Issue("WARN", message, path))

    def fail(self, message: str, path: str = "") -> None:
        self.issues.append(Issue("FAIL", message, path))

    @property
    def errors(self) -> list[Issue]:
        return [i for i in self.issues if i.level == "FAIL"]

    @property
    def warnings(self) -> list[Issue]:
        return [i for i in self.issues if i.level == "WARN"]


def rel(path: Path) -> str:
    """Путь относительно корня репозитория для вывода."""
    try:
        return str(path.relative_to(ROOT)).replace("\\", "/")
    except ValueError:
        return str(path)


def load_manifest(report: Report) -> list[dict[str, Any]] | None:
    """Читает и парсит manifest.json. Возвращает список записей или None."""
    if not MANIFEST_PATH.exists():
        report.fail("manifest.json не найден", rel(MANIFEST_PATH))
        return None
    try:
        text = MANIFEST_PATH.read_text(encoding="utf-8")
    except OSError as exc:
        report.fail(f"Не удалось прочитать manifest.json: {exc}", rel(MANIFEST_PATH))
        return None
    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        report.fail(f"manifest.json — невалидный JSON: {exc}", rel(MANIFEST_PATH))
        return None
    if not isinstance(data, list):
        report.fail(
            f"manifest.json должен быть списком, получен {type(data).__name__}",
            rel(MANIFEST_PATH),
        )
        return None
    if not data:
        report.fail("manifest.json пуст (список записей пуст)", rel(MANIFEST_PATH))
        return None
    report.ok(f"manifest.json: валидный JSON, записей: {len(data)}", rel(MANIFEST_PATH))
    return data


def parse_plate_map(ts_text: str, const_name: str) -> dict[str, str]:
    """Извлекает карту "файл.svg": идентификатор из TS-константы.

    Используется регулярка, а не импорт TS: скрипт работает на чистом Python
    (stdlib), без Node/TS-рантайма. Формат assets.ts стабильный и простой
    (строковые ключи вида "name.svg"), поэтому грубый разбор достаточен.
    """
    # Берём тело конкретной константы, чтобы не смешать PLATE_MARKUP и PLATE_URL.
    pattern = rf"export\s+const\s+{re.escape(const_name)}\s*(?::[^=]+)?=\s*\{{(.*?)\}};"
    match = re.search(pattern, ts_text, re.DOTALL)
    if not match:
        return {}
    body = match.group(1)
    # Строки вида: "brain.svg": brainRaw,  или  "brain.svg": brainUrl,
    return {
        m.group(1): m.group(2)
        for m in re.finditer(r'"([^"]+\.svg)"\s*:\s*([A-Za-z_][A-Za-z0-9_]*)', body)
    }


def parse_meta_modes(ts_text: str) -> dict[str, str]:
    """Извлекает id -> mode из объекта META в catalog.ts.

    Регулярка (а не парсинг TS AST), потому что валидатор — stdlib-only Python
    и не зависит от Node.js. Структура META в проекте фиксированная: верхний
    уровень — ключ записи, внутри есть поле mode: "inline"|"image".
    """
    result: dict[str, str] = {}
    # Находим тело META.
    meta_match = re.search(
        r"const\s+META\s*(?::[^=]+)?=\s*\{(.*)\n\};", ts_text, re.DOTALL
    )
    if not meta_match:
        return result
    body = meta_match.group(1)

    # Ищем верхнеуровневые ключи META вида `  heart: {` и внутри блока mode.
    # Блоки разделены по отступу в 2 пробела на верхнем уровне объекта.
    # Ловим id и затем mode внутри ближайшего блока.
    for m in re.finditer(
        r"^\s{2}([a-z][a-z0-9-]*)\s*:\s*\{(.*?)^\s{2}\},?",
        body,
        re.DOTALL | re.MULTILINE,
    ):
        entry_id = m.group(1)
        block = m.group(2)
        mode_match = re.search(r'\bmode\s*:\s*"(inline|image)"', block)
        if mode_match:
            result[entry_id] = mode_match.group(1)
        else:
            # Ключ есть, но mode не распознан — фиксируем пустым значением,
            # чтобы проверка 6 увидела ключ, а проверка 5 сообщила о проблеме.
            result[entry_id] = ""
    return result


def is_non_empty_string(value: Any) -> bool:
    """True, если значение — непустая строка (после strip)."""
    return isinstance(value, str) and value.strip() != ""


def check_required_fields(
    entry: dict[str, Any], index: int, report: Report
) -> str | None:
    """Проверка 2: обязательные непустые поля записи. Возвращает id (если есть)."""
    entry_id = entry.get("id")
    label = f"запись[{index}] (id={entry_id!r})"
    for field_name in REQUIRED_ENTRY_FIELDS:
        if field_name not in entry:
            report.fail(f"{label}: отсутствует обязательное поле '{field_name}'")
        elif not is_non_empty_string(entry.get(field_name)):
            report.fail(f"{label}: поле '{field_name}' пустое или не строка")
    return entry_id if isinstance(entry_id, str) else None


def check_license(entry: dict[str, Any], report: Report) -> None:
    """Проверка 8: лицензия не unknown/пустая; attributionRequired => author непустой."""
    entry_id = entry.get("id", "<без id>")
    license_value = entry.get("license")
    if not is_non_empty_string(license_value):
        report.fail(f"{entry_id}: лицензия отсутствует или пустая")
    elif str(license_value).strip().lower() in UNKNOWN_LICENSE_VALUES:
        report.fail(f"{entry_id}: лицензия имеет недопустимое значение {license_value!r}")
    else:
        report.ok(f"{entry_id}: лицензия указана ({license_value})")

    if entry.get("attributionRequired") is True:
        author = entry.get("author")
        if not is_non_empty_string(author):
            report.fail(
                f"{entry_id}: attributionRequired=true, но author пустой/отсутствует"
            )


def strip_leading_prolog(text: str) -> str:
    """Убирает XML-декларацию, DOCTYPE и комментарии перед корневым тегом.

    Нужно для проверки корневого <svg>, так как реальные SVG из экспорта
    часто содержат DOCTYPE/комментарии между <?xml ...?> и <svg ...>.
    """
    pos = 0
    length = len(text)
    while pos < length:
        # Пропускаем пробелы.
        ws = re.match(r"\s+", text[pos:])
        if ws:
            pos += ws.end()
            continue
        # XML declaration.
        if text.startswith("<?", pos):
            end = text.find("?>", pos + 2)
            if end == -1:
                return text[pos:]
            pos = end + 2
            continue
        # DOCTYPE.
        if text[pos:].upper().startswith("<!DOCTYPE"):
            # DOCTYPE может содержать внутренние [...] — учитываем грубо.
            depth = 0
            i = pos
            while i < length:
                ch = text[i]
                if ch == "[":
                    depth += 1
                elif ch == "]" and depth > 0:
                    depth -= 1
                elif ch == ">" and depth == 0:
                    pos = i + 1
                    break
                i += 1
            else:
                return text[pos:]
            continue
        # Комментарий.
        if text.startswith("<!--", pos):
            end = text.find("-->", pos + 4)
            if end == -1:
                return text[pos:]
            pos = end + 3
            continue
        break
    return text[pos:]


def check_svg_file(file_name: str, label_count: Any, report: Report) -> None:
    """Проверки 7 и 10 для одного SVG-файла."""
    svg_path = ASSETS_DIR / file_name
    display = f"frontend/src/atlas/assets/{file_name}"

    if not svg_path.exists():
        report.fail(f"SVG-файл не найден: {file_name}", display)
        return

    try:
        data = svg_path.read_bytes()
    except OSError as exc:
        report.fail(f"Не удалось прочитать SVG {file_name}: {exc}", display)
        return

    size = len(data)
    if size <= 1024:
        report.fail(
            f"{file_name}: размер файла слишком мал ({size} байт, ожидается > 1 КБ)",
            display,
        )
    else:
        report.ok(f"{file_name}: размер {size} байт", display)

    # Декодируем для текстовых проверок. errors='replace' чтобы не падать на битых файлах.
    text = data.decode("utf-8", errors="replace")
    stripped = strip_leading_prolog(text)

    # Проверка 7: корневой тег <svg>.
    if re.match(r"<svg\b", stripped, re.IGNORECASE):
        report.ok(f"{file_name}: корневой тег <svg>", display)
    else:
        # Покажем, что встретили вместо svg, чтобы диагноз был полезным.
        snippet = stripped[:60].replace("\n", " ").strip()
        report.fail(
            f"{file_name}: корневой тег не <svg> (начало после пролога: {snippet!r})",
            display,
        )

    # Проверка 7: наличие viewBox.
    svg_tag_match = re.search(r"<svg\b[^>]*>", text, re.IGNORECASE | re.DOTALL)
    if svg_tag_match and re.search(r"\bviewBox\s*=", svg_tag_match.group(0), re.IGNORECASE):
        report.ok(f"{file_name}: viewBox присутствует", display)
    else:
        report.fail(f"{file_name}: отсутствует viewBox на корневом <svg>", display)

    # Проверка 7: внешние ссылки и запрещённые теги.
    # <image ... href="http..." (в т.ч. xlink:href) — внешняя картинка.
    # xlink:href="http..." / href="http..." на других элементах тоже ловим как внешнюю ссылку.
    external_patterns: list[tuple[str, str]] = [
        (r"<image\b[^>]*\bhref\s*=\s*[\"']https?://", "<image href=\"http...\""),
        (r"<image\b[^>]*\bxlink:href\s*=\s*[\"']https?://", "<image xlink:href=\"http...\""),
        (r"<script\b", "<script"),
        (r"\bxlink:href\s*=\s*[\"']https?://", "xlink:href=\"http...\""),
        (r"\bhref\s*=\s*[\"']https?://", "href=\"http...\" (внешняя ссылка)"),
    ]
    found_external: list[str] = []
    for pattern, label in external_patterns:
        if re.search(pattern, text, re.IGNORECASE):
            found_external.append(label)
    # Убираем дубли: href="http" сработает и сам по себе, и как часть <image href>.
    # Оставляем самые конкретные метки.
    if "<image href=\"http...\"" in found_external and "href=\"http...\" (внешняя ссылка)" in found_external:
        found_external.remove("href=\"http...\" (внешняя ссылка)")
    if "<image xlink:href=\"http...\"" in found_external and "xlink:href=\"http...\"" in found_external:
        found_external.remove("xlink:href=\"http...\"")
    # Если есть image+xlink:href и общий xlink:href — общий тоже избыточен.
    if "xlink:href=\"http...\"" in found_external and "href=\"http...\" (внешняя ссылка)" in found_external:
        found_external.remove("href=\"http...\" (внешняя ссылка)")

    for label in found_external:
        report.fail(f"{file_name}: обнаружена внешняя ссылка/тег ({label})", display)

    if re.search(r"<foreignObject\b", text, re.IGNORECASE):
        report.fail(f"{file_name}: обнаружен запрещённый <foreignObject>", display)

    if not found_external and not re.search(r"<foreignObject\b", text, re.IGNORECASE):
        report.ok(f"{file_name}: внешних ссылок и <foreignObject> не найдено", display)

    # Проверка 10: число <text> узлов vs labelCount.
    text_nodes = len(re.findall(r"<text\b", text, re.IGNORECASE))
    manifest_count = label_count if isinstance(label_count, int) else None
    report.info(
        f"{file_name}: текстовых узлов: {text_nodes}, в манифесте: {manifest_count}",
        display,
    )
    if text_nodes == 0 and isinstance(manifest_count, int) and manifest_count > 0:
        report.warn(
            f"{file_name}: текстовых узлов 0, но labelCount в манифесте = {manifest_count}",
            display,
        )


def check_entry(
    entry: dict[str, Any],
    index: int,
    plate_url: dict[str, str],
    plate_markup: dict[str, str],
    meta_modes: dict[str, str],
    seen_ids: set[str],
    checked_svgs: set[str],
    report: Report,
) -> None:
    """Проверки для одной записи манифеста (2-5, 7-10 частично)."""
    entry_id = check_required_fields(entry, index, report)
    if entry_id is None:
        # Если id невалидный, дальнейшие проверки по id бессмысленны.
        report.fail(f"запись[{index}]: невозможно проверить id-зависимые правила (id отсутствует)")
        entry_id = f"<index:{index}>"
    else:
        # Проверка 3: уникальность id.
        if entry_id in seen_ids:
            report.fail(f"Дублирующийся id в манифесте: {entry_id!r}")
        else:
            seen_ids.add(entry_id)

    file_name = entry.get("file")
    display_file = f"frontend/src/atlas/assets/{file_name}" if isinstance(file_name, str) else ""

    # Проверка 3: файл существует в assets.
    if isinstance(file_name, str) and file_name.strip():
        svg_path = ASSETS_DIR / file_name
        if svg_path.exists():
            report.ok(f"{entry_id}: файл {file_name} найден в assets", display_file)
        else:
            report.fail(f"{entry_id}: файл {file_name} отсутствует в assets", display_file)

        # Проверка 4: файл из манифеста присутствует в PLATE_URL.
        if file_name in plate_url:
            report.ok(f"{entry_id}: {file_name} присутствует в PLATE_URL (assets.ts)", rel(ASSETS_TS_PATH))
        else:
            report.fail(f"{entry_id}: {file_name} отсутствует в PLATE_URL (assets.ts)", rel(ASSETS_TS_PATH))

        # Проверка 5: mode из catalog.ts; если inline — должен быть в PLATE_MARKUP.
        mode = meta_modes.get(entry_id) if isinstance(entry_id, str) else None
        if mode == "inline":
            if file_name in plate_markup:
                report.ok(
                    f"{entry_id}: mode=inline и {file_name} присутствует в PLATE_MARKUP",
                    rel(ASSETS_TS_PATH),
                )
            else:
                report.fail(
                    f"{entry_id}: mode=inline, но {file_name} отсутствует в PLATE_MARKUP (assets.ts)",
                    rel(ASSETS_TS_PATH),
                )
        elif mode == "image":
            # Для image-режима в PLATE_MARKUP не требуется.
            report.ok(f"{entry_id}: mode=image (PLATE_MARKUP не требуется)", rel(CATALOG_PATH))
        elif mode == "":
            report.fail(f"{entry_id}: в META (catalog.ts) не распознан mode", rel(CATALOG_PATH))
        else:
            # mode неизвестен, т.к. записи нет в META — это ловит проверка 6.
            pass

        # Проверки 7 и 10 по самому SVG (дедупликация по имени файла).
        if file_name not in checked_svgs:
            check_svg_file(file_name, entry.get("labelCount"), report)
            checked_svgs.add(file_name)
    else:
        report.fail(f"{entry_id}: поле file пустое/некорректное, проверки файла пропущены")

    # Проверка 8.
    check_license(entry, report)

    # Проверка 9: views.
    views = entry.get("views")
    if views is not None:
        if not isinstance(views, list):
            report.fail(f"{entry_id}: поле views должно быть списком", rel(MANIFEST_PATH))
        else:
            for vi, view in enumerate(views):
                if not isinstance(view, dict):
                    report.fail(f"{entry_id}: views[{vi}] должен быть объектом")
                    continue
                view_id = view.get("id", f"<view:{vi}>")
                view_file = view.get("file")
                view_label = f"{entry_id}.views[{vi}] (id={view_id!r})"
                if not is_non_empty_string(view_file):
                    report.fail(f"{view_label}: поле file пустое/отсутствует")
                    continue
                view_path = ASSETS_DIR / str(view_file)
                view_display = f"frontend/src/atlas/assets/{view_file}"
                if view_path.exists():
                    report.ok(f"{view_label}: файл {view_file} найден в assets", view_display)
                else:
                    report.fail(f"{view_label}: файл {view_file} отсутствует в assets", view_display)
                if str(view_file) in plate_url:
                    report.ok(
                        f"{view_label}: {view_file} присутствует в PLATE_URL (assets.ts)",
                        rel(ASSETS_TS_PATH),
                    )
                else:
                    report.fail(
                        f"{view_label}: {view_file} отсутствует в PLATE_URL (assets.ts)",
                        rel(ASSETS_TS_PATH),
                    )

                # Проверка 7/10 для SVG проекции (дедупликация; labelCount у проекции
                # может отсутствовать — это нормально, передаём None).
                view_file_str = str(view_file)
                if view_file_str.lower().endswith(".svg") and view_file_str not in checked_svgs:
                    check_svg_file(view_file_str, view.get("labelCount"), report)
                    checked_svgs.add(view_file_str)


def check_meta_consistency(
    manifest_ids: list[str],
    meta_modes: dict[str, str],
    report: Report,
) -> None:
    """Проверка 6: соответствие id между manifest.json и META (catalog.ts)."""
    manifest_set = set(manifest_ids)
    meta_set = set(meta_modes.keys())

    for mid in manifest_ids:
        if mid in meta_set:
            report.ok(f"{mid}: запись есть в META (catalog.ts)", rel(CATALOG_PATH))
        else:
            report.fail(f"{mid}: id из манифеста отсутствует в META (catalog.ts)", rel(CATALOG_PATH))

    for meta_id in sorted(meta_set - manifest_set):
        report.fail(
            f"{meta_id}: ключ есть в META (catalog.ts), но отсутствует в manifest.json (лишний ключ)",
            rel(CATALOG_PATH),
        )


def check_assets_ts_present(report: Report) -> tuple[dict[str, str], dict[str, str]]:
    """Читает assets.ts и возвращает (PLATE_MARKUP, PLATE_URL)."""
    if not ASSETS_TS_PATH.exists():
        report.fail("assets.ts не найден", rel(ASSETS_TS_PATH))
        return {}, {}
    try:
        text = ASSETS_TS_PATH.read_text(encoding="utf-8")
    except OSError as exc:
        report.fail(f"Не удалось прочитать assets.ts: {exc}", rel(ASSETS_TS_PATH))
        return {}, {}

    plate_markup = parse_plate_map(text, "PLATE_MARKUP")
    plate_url = parse_plate_map(text, "PLATE_URL")

    if plate_markup:
        report.ok(f"assets.ts: PLATE_MARKUP содержит {len(plate_markup)} записей", rel(ASSETS_TS_PATH))
    else:
        report.fail("assets.ts: не удалось разобрать PLATE_MARKUP (или он пуст)", rel(ASSETS_TS_PATH))

    if plate_url:
        report.ok(f"assets.ts: PLATE_URL содержит {len(plate_url)} записей", rel(ASSETS_TS_PATH))
    else:
        report.fail("assets.ts: не удалось разобрать PLATE_URL (или он пуст)", rel(ASSETS_TS_PATH))

    return plate_markup, plate_url


def check_catalog_ts_present(report: Report) -> dict[str, str]:
    """Читает catalog.ts и возвращает карту id -> mode."""
    if not CATALOG_PATH.exists():
        report.fail("catalog.ts не найден", rel(CATALOG_PATH))
        return {}
    try:
        text = CATALOG_PATH.read_text(encoding="utf-8")
    except OSError as exc:
        report.fail(f"Не удалось прочитать catalog.ts: {exc}", rel(CATALOG_PATH))
        return {}

    meta_modes = parse_meta_modes(text)
    if meta_modes:
        report.ok(f"catalog.ts: META содержит {len(meta_modes)} записей", rel(CATALOG_PATH))
    else:
        report.fail("catalog.ts: не удалось разобрать META (или он пуст)", rel(CATALOG_PATH))
    return meta_modes


def build_summary(report: Report) -> dict[str, Any]:
    """Формирует сводку для вывода."""
    return {
        "entries_checked": report.entries_checked,
        "errors": len(report.errors),
        "warnings": len(report.warnings),
        "ok": len([i for i in report.issues if i.level == "OK"]),
        "info": len([i for i in report.issues if i.level == "INFO"]),
    }


def render_text(report: Report) -> str:
    """Текстовый отчёт в стиле валидаторов проекта."""
    lines: list[str] = []
    lines.append("=== Валидация анатомического атласа ===")
    lines.append(f"Корень: {ROOT}")
    lines.append("")

    for issue in report.issues:
        if issue.level == "INFO":
            # Информационные строки (проверка 10) — без префикса [OK/WARN/FAIL],
            # но явно помечены, чтобы не смешивались с verdict-строками.
            prefix = "[INFO]"
        else:
            prefix = f"[{issue.level}]"
        location = f" ({issue.path})" if issue.path else ""
        lines.append(f"{prefix} {issue.message}{location}")

    summary = build_summary(report)
    lines.append("")
    lines.append("=== Итог ===")
    lines.append(
        f"Проверено записей: {summary['entries_checked']}; "
        f"ошибок: {summary['errors']}; предупреждений: {summary['warnings']}"
    )
    if summary["errors"] > 0:
        lines.append("Статус: FAIL (есть ошибки)")
    elif summary["warnings"] > 0:
        lines.append("Статус: WARN (ошибок нет, есть предупреждения)")
    else:
        lines.append("Статус: PASS (ошибок и предупреждений нет)")
    return "\n".join(lines)


def render_json(report: Report) -> str:
    """JSON-отчёт (список проблем + сводка)."""
    payload = {
        "summary": build_summary(report),
        "issues": [
            {
                "level": issue.level,
                "message": issue.message,
                "path": issue.path,
            }
            for issue in report.issues
        ],
    }
    return json.dumps(payload, ensure_ascii=False, indent=2)


def run_validation() -> Report:
    """Выполняет все проверки и возвращает отчёт."""
    report = Report()

    # Читаем исходные файлы.
    manifest = load_manifest(report)
    plate_markup, plate_url = check_assets_ts_present(report)
    meta_modes = check_catalog_ts_present(report)

    if manifest is None:
        # Дальнейшие проверки невозможны без манифеста.
        return report

    report.entries_checked = len(manifest)

    # Проверка 3/4/5/7/8/9/10 по записям.
    seen_ids: set[str] = set()
    checked_svgs: set[str] = set()
    manifest_ids: list[str] = []
    for index, entry in enumerate(manifest):
        if not isinstance(entry, dict):
            report.fail(f"запись[{index}]: элемент манифеста должен быть объектом")
            continue
        check_entry(
            entry, index, plate_url, plate_markup, meta_modes, seen_ids, checked_svgs, report
        )
        entry_id = entry.get("id")
        if isinstance(entry_id, str):
            manifest_ids.append(entry_id)

    # Проверка 6: соответствие manifest <-> META.
    if meta_modes:
        check_meta_consistency(manifest_ids, meta_modes, report)
    else:
        # Если META не разобран, явно сообщаем, что проверка 6 не выполнена полноценно.
        report.fail(
            "Проверка соответствия manifest <-> META пропущена: META не разобран",
            rel(CATALOG_PATH),
        )

    # Проверка 7/10 для SVG в assets, которые не были проверены через manifest/views.
    # Это ловит "осиротевшие" SVG-файлы (есть в папке, но не участвуют в атласе).
    if ASSETS_DIR.exists():
        for svg_path in sorted(ASSETS_DIR.glob("*.svg")):
            if svg_path.name in checked_svgs:
                continue
            report.warn(
                f"{svg_path.name}: SVG есть в assets, но не referenced в manifest/views",
                rel(svg_path),
            )
            check_svg_file(svg_path.name, None, report)
            checked_svgs.add(svg_path.name)

    return report


def parse_args(argv: list[str]) -> argparse.Namespace:
    """Разбор аргументов CLI."""
    parser = argparse.ArgumentParser(
        description="Проверка целостности анатомического атласа (manifest/catalog/assets/SVG)."
    )
    parser.add_argument(
        "--strict",
        action="store_true",
        help="Считать предупреждения ошибкой (код возврата 1).",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        dest="json_output",
        help="Вывести отчёт в формате JSON.",
    )
    return parser.parse_args(argv)


def main(argv: list[str]) -> int:
    """Точка входа CLI."""
    # Корректный вывод кириллицы в Windows-консолях.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")

    args = parse_args(argv)
    report = run_validation()

    output = render_json(report) if args.json_output else render_text(report)
    print(output)

    if report.errors:
        return 1
    if args.strict and report.warnings:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
