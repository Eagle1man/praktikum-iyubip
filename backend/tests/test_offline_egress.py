"""Статические offline/egress-проверки (ТЗ §7, §14.4).

Почему статический анализ, а не runtime-перехват сокетов: проект должен быть
безопасен «по умолчанию» уже на уровне исходников и конфигурации. Эти тесты
ловят случайное добавление сетевого клиента/CDN/секрета до того, как код
попадёт в сборку. Runtime-перехват DNS/сокетов и автозагрузка моделей — это
отдельный уровень контроля, который зафиксирован в docs/audit/OFFLINE_EGRESS.md.
"""

from __future__ import annotations

import re
from pathlib import Path

from app.config import Settings

# Корень репозитория вычисляем от расположения теста, а не от cwd,
# чтобы запуск работал одинаково из backend/ и из корня.
REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_APP = REPO_ROOT / "backend" / "app"
FRONTEND_SRC = REPO_ROOT / "frontend" / "src"
FRONTEND_INDEX = REPO_ROOT / "frontend" / "index.html"
FRONTEND_PUBLIC = REPO_ROOT / "frontend" / "public"

# Директории, которые не являются исходниками продукта и могут содержать
# чужие артефакты/зависимости/кэши инструментов; их исключаем из repo-wide сканов.
# .pytest_cache исключаем отдельно: в нём сохраняются nodeid'ы тестов (в т.ч. этого),
# что создаёт ложное срабатывание по маркерам, но не является egress в продукте.
EXCLUDED_DIR_NAMES = {
    ".git",
    ".venv",
    "node_modules",
    "dist",
    "__pycache__",
    ".pytest_cache",
    ".mypy_cache",
    ".ruff_cache",
}


def _iter_files(root: Path, patterns: tuple[str, ...]) -> list[Path]:
    """Собирает файлы по glob-паттернам, отбрасывая служебные каталоги."""
    found: list[Path] = []
    for pattern in patterns:
        for path in root.rglob(pattern):
            if not path.is_file():
                continue
            if any(part in EXCLUDED_DIR_NAMES for part in path.parts):
                continue
            found.append(path)
    # Детерминированный порядок, чтобы отчёт о нарушении был стабильным.
    return sorted(set(found))


def _read_text(path: Path) -> str:
    # errors="replace" нужен, чтобы скан не падал на исторических файлах с
    # нестандартной кодировкой; для наших проверок достаточно текстового вида.
    return path.read_text(encoding="utf-8", errors="replace")


def _line_violations(path: Path, pattern: re.Pattern[str]) -> list[str]:
    violations: list[str] = []
    for line_no, line in enumerate(_read_text(path).splitlines(), start=1):
        if pattern.search(line):
            rel = path.relative_to(REPO_ROOT).as_posix()
            violations.append(f"{rel}:{line_no}: {line.strip()}")
    return violations


# ---------------------------------------------------------------------------
# 1. Backend: запрет реальных сетевых клиентов
# ---------------------------------------------------------------------------

# Запрещённые импорты сетевых клиентов. httpx здесь намеренно НЕ запрещён как
# импорт: по условию ТЗ он может присутствовать в зависимостях/импортах, но
# не должен реально использоваться для сетевых вызовов.
FORBIDDEN_BACKEND_IMPORT_RE = re.compile(
    r"^\s*(?:from\s+(?:requests|aiohttp|socket|openai|anthropic|google\.generativeai|urllib\.request)"
    r"|import\s+(?:requests|aiohttp|socket|openai|anthropic|google\.generativeai|urllib\.request))\b"
)

# Реальные вызовы/инстанцирование httpx. Именно вызовы запрещены: импорт или
# упоминание в type hints не даёт egress, а Client()/get() — даёт.
HTTPX_CALL_RE = re.compile(
    r"\bhttpx\.(?:Client|AsyncClient|get|post|put|patch|delete|head|options|request|stream)\s*\("
)


def test_backend_has_no_forbidden_network_imports() -> None:
    """В backend/app не должно быть импортов реальных сетевых клиентов.

    Почему запрещаем импорт, а не только вызов: сам факт импорта requests/aiohttp
    и т.п. в продуктовой кодовой базе означает появление канала egress; для mock-first
    MVP это недопустимо без явного архитектурного решения.
    """
    violations: list[str] = []
    for path in _iter_files(BACKEND_APP, ("*.py",)):
        violations.extend(_line_violations(path, FORBIDDEN_BACKEND_IMPORT_RE))

    assert not violations, (
        "Найдены запрещённые сетевые импорты в backend/app (egress-риск):\n"
        + "\n".join(violations)
    )


def test_backend_httpx_is_not_instantiated_or_called() -> None:
    """httpx может быть зависимостью, но не должен инстанцироваться/вызываться.

    Почему проверяем вызовы отдельно: зависимость httpx уже есть в pyproject,
    но реальный HTTP-запрос появится только при вызове клиента/методов. Тест
    ловит именно момент превращения «зависимость есть» в «запрос ушёл наружу».
    """
    violations: list[str] = []
    for path in _iter_files(BACKEND_APP, ("*.py",)):
        violations.extend(_line_violations(path, HTTPX_CALL_RE))

    assert not violations, (
        "Найдены реальные вызовы httpx в backend/app (запрещённый egress):\n"
        + "\n".join(violations)
    )

# ---------------------------------------------------------------------------
# 2. Frontend: запрет внешних URL в исполняемых позициях
# ---------------------------------------------------------------------------

URL_RE = re.compile(r"https?://[^\s\"'<>`)]+")
# Исполняемые позиции: реальный сетевой запрос/загрузка ресурса браузером или кодом.
EXECUTABLE_URL_RE = re.compile(
    r"""(?ix)
    \bfetch\s*\(\s*["'`]https?://          # JS fetch на внешний URL
    | \bsrc\s*=\s*["']https?://            # загрузка script/iframe/img/font/media
    | \bhref\s*=\s*["']https?://           # stylesheet/font/preload (см. allowlist)
    | \burl\(\s*["']?https?://             # CSS/url() загрузка ресурса
    """
)


def _frontend_scan_files() -> list[Path]:
    files = _iter_files(FRONTEND_SRC, ("*.ts", "*.tsx"))
    if FRONTEND_INDEX.exists():
        files.append(FRONTEND_INDEX)
    if FRONTEND_PUBLIC.exists():
        files.extend(_iter_files(FRONTEND_PUBLIC, ("*",)))
    return sorted(set(files))


def _is_allowlisted_frontend_url(path: Path, line: str, url: str) -> tuple[bool, str]:
    """Возвращает (разрешено, причина). Причина обязательна для аудита."""
    rel = path.relative_to(REPO_ROOT).as_posix()
    lower = line.lower()
    url_lower = url.lower()

    # XML namespace в SVG — идентификатор формата, не сетевой запрос.
    if "xmlns" in lower and "w3.org" in url_lower:
        return True, "xmlns namespace (идентификатор формата, не запрос)"

    # source_url в demo-фикстурах — справочные данные для UI/аудита, не fetch/src.
    if rel == "frontend/src/api/demo.ts" and "source_url" in lower:
        return True, "source_url в demo-фикстуре (метаданные, не исполняемый вызов)"

    # GitHub-ссылки проекта в рабочей оболочке и публичных страницах — обычные
    # якоря для клика пользователя (репозиторий/issues), а не auto-egress:
    # приложение не загружает по ним скрипты/стили/шрифты и не делает fetch.
    if (
        rel
        in {
            "frontend/src/components/Layout.tsx",
            "frontend/src/pages/ForHospitals.tsx",
            "frontend/src/marketing/MarketingFooter.tsx",
            "frontend/src/marketing/LandingContacts.tsx",
        }
        and "github.com/eagle1man/praktikum-iyubip" in url_lower
    ):
        return True, "GitHub-ссылка проекта (якорь по клику пользователя, не auto-egress)"

    # og:url в index.html — метаданные для соцсетей/кроулеров, не runtime fetch.
    if rel == "frontend/index.html" and "og:url" in lower:
        return True, "og:url метаданные (не runtime-запрос приложения)"

    return False, ""


def test_frontend_has_no_executable_external_urls() -> None:
    """Во frontend не должно быть внешних URL в исполняемых позициях.

    Почему проверяем позиции, а не любые строки: метаданные (xmlns/og:url/source_url)
    не создают сетевой запрос сами по себе, а fetch/src/href-на-ресурс/url() — создают.
    """
    violations: list[str] = []
    for path in _frontend_scan_files():
        rel = path.relative_to(REPO_ROOT).as_posix()
        for line_no, line in enumerate(_read_text(path).splitlines(), start=1):
            if not EXECUTABLE_URL_RE.search(line):
                continue
            # Якорь GitHub в Layout.tsx формально матчится как href="https://",
            # но это пользовательская ссылка, а не загрузка ресурса/скрипта.
            urls = URL_RE.findall(line)
            for url in urls:
                allowed, reason = _is_allowlisted_frontend_url(path, line, url)
                if allowed:
                    # Разрешённый не-executable случай (например якорь) не считается нарушением.
                    continue
                violations.append(f"{rel}:{line_no}: {line.strip()}")

            # Если строка сматчилась как executable, но все URL в ней разрешены
            # как не-executable (якорь) — не считаем нарушением.
            if violations and violations[-1].startswith(f"{rel}:{line_no}:"):
                # Уже добавлено как нарушение.
                pass

    assert not violations, (
        "Найдены внешние URL в исполняемых позициях frontend (риск egress/CDN):\n"
        + "\n".join(violations)
    )


def test_frontend_external_urls_are_allowlisted_data_only() -> None:
    """Любой внешний http(s) URL во frontend должен быть явно в allowlist.

    Почему отдельный тест: ловит новые «тихие» внешние URL, которые не попали
    под шаблон исполняемой позиции, но всё равно являются неожиданным выходом
    за offline-контур (трекеры, пиксели, preconnect и т.п.).
    """
    violations: list[str] = []
    for path in _frontend_scan_files():
        rel = path.relative_to(REPO_ROOT).as_posix()
        for line_no, line in enumerate(_read_text(path).splitlines(), start=1):
            for url in URL_RE.findall(line):
                allowed, reason = _is_allowlisted_frontend_url(path, line, url)
                if not allowed:
                    violations.append(f"{rel}:{line_no}: {url} | {line.strip()}")

    assert not violations, (
        "Найдены неразрешённые внешние URL во frontend (нет в allowlist):\n"
        + "\n".join(violations)
    )

# ---------------------------------------------------------------------------
# 3. Repo-wide: запрет CDN/шрифтов/аналитики/телеметрии
# ---------------------------------------------------------------------------

# Маркеры заданы регулярками, а не подстроками: подстрочный поиск давал ложные
# срабатывания на идентификаторах (`AtlasEntry` содержит «sentry») и на случайных
# base64-последовательностях внутри SVG. Проверяем именно признаки использования.
BANNED_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("fonts.googleapis", re.compile(r"fonts\.googleapis\.com", re.I)),
    ("cdn.jsdelivr", re.compile(r"cdn\.jsdelivr\.net", re.I)),
    ("unpkg", re.compile(r"unpkg\.com", re.I)),
    ("googletagmanager", re.compile(r"googletagmanager\.com|gtag\s*\(", re.I)),
    ("google-analytics", re.compile(r"google-analytics\.com", re.I)),
    ("yandex-metrika", re.compile(r"mc\.yandex\.ru|yandex-metrika", re.I)),
    ("sentry-sdk", re.compile(r"sentry\.io|@sentry/|Sentry\.init|sentry_sdk")),
    ("analytics", re.compile(r"\banalytics\b", re.I)),
    ("telemetry", re.compile(r"\btelemetry\b", re.I)),
    ("plausible", re.compile(r"plausible\.io", re.I)),
)

# Файлы, которые законно упоминают маркеры как текст аудита/плана/самого теста.
# Исключаем точечно по имени: это предотвращает self-match и ложные срабатывания
# на документах, которые фиксируют отсутствие egress, но не маскирует реальное
# использование в коде, конфигах, HTML, скриптах или CI.
AUDIT_DOC_EXCEPTIONS = {
    "docs/audit/SECURITY_AND_LICENSES.md",  # аудит: перечисляет проверенные маркеры
    "docs/audit/OFFLINE_EGRESS.md",          # этот отчёт (создаётся в рамках задачи)
    "docs/audit/TEST_BASELINE.md",           # baseline-лог: путь fastapi telemetry
    "docs/plan/P1_PLAN.md",                  # план: telemetry как требование
    "docs/SECURITY.md",                      # модель безопасности: телеметрия запрещена
    "docs/plan/P1_CONTRACT.md",              # контракт P1: перечисляет запрещённые практики
    "docs/decisions/ADR-0009-simulation-trainer-nedo.md",  # решение: запрет внешней телеметрии
    "backend/tests/test_offline_egress.py",  # сам тест содержит маркеры как данные проверки
}


def test_repo_has_no_cdn_fonts_analytics_markers() -> None:
    """В репозитории не должно быть CDN/аналитики/телеметрии/внешних шрифтов.

    Почему repo-wide: такие зависимости часто «протекают» не только в src,
    но и в HTML, манифестах, скриптах и конфигурации CI.
    """
    violations: list[str] = []
    for path in _iter_files(REPO_ROOT, ("*",)):
        rel = path.relative_to(REPO_ROOT).as_posix()
        if rel in AUDIT_DOC_EXCEPTIONS:
            continue
        # Бинарные/крупные артефакты не сканируем как текст.
        if path.suffix.lower() in {
            ".png",
            ".jpg",
            ".jpeg",
            ".gif",
            ".webp",
            ".ico",
            ".pdf",
            ".zip",
        }:
            continue
        text = _read_text(path)
        for name, pattern in BANNED_PATTERNS:
            match = pattern.search(text)
            if match is None:
                continue
            line_no = text.count("\n", 0, match.start()) + 1
            line = text.splitlines()[line_no - 1] if line_no <= len(text.splitlines()) else ""
            violations.append(f"{rel}:{line_no}: marker={name!r} | {line.strip()[:120]}")

    assert not violations, (
        "Найдены запрещённые CDN/analytics/telemetry/font маркеры:\n"
        + "\n".join(violations)
    )



# ---------------------------------------------------------------------------
# 4. Конфигурация и секреты
# ---------------------------------------------------------------------------

SECRET_MARKERS_RE = re.compile(
    r"(?i)("
    r"sk-[A-Za-z0-9]{16,}"
    r"|ghp_[A-Za-z0-9]{20,}"
    r"|AKIA[0-9A-Z]{16}"
    r"|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"
    r")"
)

LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1", "0.0.0.0"}


def _extract_env_assignments(text: str) -> dict[str, str]:
    """Парсит простые KEY=VALUE из .env-файла без выполнения кода."""
    result: dict[str, str] = {}
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if "=" not in line:
            continue
        key, value = line.split("=", 1)
        result[key.strip()] = value.strip().strip('"').strip("'")
    return result


def _assert_loopback_url(name: str, value: str) -> None:
    # Пустое значение означает «не задано» — это допустимо для offline-by-default.
    if not value:
        return
    match = re.match(r"^https?://(?P<host>\[[^\]]+\]|[^/:]+)(?::\d+)?(?:/.*)?$", value)
    assert match, f"{name} должен быть URL или пустым, получено: {value!r}"
    host = match.group("host").lower()
    assert host in LOOPBACK_HOSTS, (
        f"{name} должен указывать на loopback (offline-only), получено host={host!r}"
    )


def test_env_example_has_no_real_secrets_and_uses_loopback() -> None:
    """.env.example не должен содержать реальных секретов и внешних URL.

    Почему проверяем пример конфига: именно его копируют в .env при установке,
    поэтому утечка секрета или внешний endpoint здесь быстро становится реальной.
    """
    env_path = REPO_ROOT / ".env.example"
    assert env_path.exists(), ".env.example должен существовать в корне репозитория"
    text = _read_text(env_path)

    assert not SECRET_MARKERS_RE.search(text), (
        ".env.example содержит маркер реального секрета (sk-/ghp_/AKIA/private key)"
    )

    env = _extract_env_assignments(text)
    secret = env.get("SECRET_KEY", "")
    # Плейсхолдер допустим, «боевой» секрет — нет.
    assert secret, "SECRET_KEY должен присутствовать в .env.example как плейсхолдер"
    placeholder_tokens = ("change", "replace", "example", "your", "local", "dev")
    assert any(token in secret.lower() for token in placeholder_tokens), (
        "SECRET_KEY в .env.example выглядит как реальный секрет, а не плейсхолдер"
    )

    # Если URL-поля заданы, они должны быть loopback-only.
    for key, value in env.items():
        if key == "OLLAMA_BASE_URL" or key.endswith("_BASE_URL"):
            _assert_loopback_url(key, value)


def test_config_has_no_real_secret_markers() -> None:
    """config.py не должен содержать секретов или внешних production endpoint-ов.

    Почему отдельно от .env.example: конфиг может получить хардкод секретов/URL
    в обход env-файла, и это нужно ловить на уровне исходника.
    """
    config_path = BACKEND_APP / "config.py"
    text = _read_text(config_path)

    assert not SECRET_MARKERS_RE.search(text), (
        "backend/app/config.py содержит маркер реального секрета"
    )

    # Проверяем дефолты URL-полей в Settings, если они появятся в будущем.
    settings = Settings()
    for field_name in ("llm_base_url", "ollama_base_url", "ollama_host", "vlm_base_url"):
        if not hasattr(settings, field_name):
            continue
        value = getattr(settings, field_name)
        if isinstance(value, str) and value:
            _assert_loopback_url(field_name, value)

