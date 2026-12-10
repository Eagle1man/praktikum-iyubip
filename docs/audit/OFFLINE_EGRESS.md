# Offline / Egress Enforcement (static tests)

Дата проверки: 2026-03-13 (ветка `feat/redesign-engineering`, локальная проверка).

Контекст: ТЗ «ПрактикУМ+ 2.0», §7 (offline/локальный контур) и §14.4 (контроль качества/безопасности). Проверка выполнена статически по исходникам и конфигурации; runtime-перехват сети не выполнялся.

## Что проверяется автоматически

Тест: `backend/tests/test_offline_egress.py` (pytest).

1. **Backend app (`backend/app/**/*.py`) — отсутствие реальных сетевых клиентов.**
   - Запрещены импорты: `requests`, `aiohttp`, `socket`, `openai`, `anthropic`, `google.generativeai`, `urllib.request`.
   - `httpx` разрешён только как зависимость/импорт, но запрещены реальные вызовы/инстанцирование: `httpx.Client(`, `httpx.AsyncClient(`, `httpx.get/post/put/patch/delete/head/options/request/stream(`.
   - Почему так: сам по себе импорт/зависимость не создаёт egress, а вызов клиента — создаёт.

2. **Frontend (`frontend/src/**/*.ts(x)`, `frontend/index.html`, `frontend/public/**`) — отсутствие внешних URL в исполняемых позициях.**
   - Запрещаются исполняемые позиции: `fetch('http...')`, `src="http..."`, `href="http..."` (как загрузка ресурса), `url(http...)`.
   - Любой другой внешний `http(s)://` URL во frontend считается нарушением, если он не внесён в явный allowlist с причиной.

3. **Repo-wide скан на CDN/шрифты/аналитику/телеметрию.**
   - Маркеры: `fonts.googleapis`, `cdn.jsdelivr`, `unpkg`, `analytics`, `telemetry`, `sentry`, `gtag`, `yandex-metrika` (+ типичные хосты Google Tag/Yandex Metrica/Plausible).
   - Исключаются только служебные каталоги: `.git`, `.venv`, `node_modules`, `dist`, `__pycache__`, `.pytest_cache`, `.mypy_cache`, `.ruff_cache`.
   - Точечные исключения по файлам (только документация/сам тест, не код/конфиг): `docs/audit/SECURITY_AND_LICENSES.md`, `docs/audit/TEST_BASELINE.md`, `docs/plan/P1_PLAN.md`, `docs/audit/OFFLINE_EGRESS.md`, `backend/tests/test_offline_egress.py`. Причина: в этих файлах маркеры упоминаются как текст аудита/плана/данные проверки, а не как реальная интеграция.

4. **Конфигурация/секреты.**
   - `.env.example` и `backend/app/config.py` не должны содержать маркеры реальных секретов: `sk-...`, `ghp_...`, `AKIA...`, приватные ключи.
   - `SECRET_KEY` в `.env.example` должен быть плейсхолдером (не реальный секрет).
   - URL-поля `OLLAMA_BASE_URL` / `*_BASE_URL` (если заданы) должны указывать на loopback (`127.0.0.1`, `localhost`, `::1`, `0.0.0.0`).

5. **Детерминизм mock-провайдеров.**
   - Отдельный новый тест не добавлялся (уже покрыто существующими тестами):
     - `backend/tests/test_mock_provider.py::test_mock_provider_is_deterministic_for_patient`
     - `backend/tests/test_vision.py::test_mock_vision_provider_is_deterministic`
   - Оба теста подтверждают одинаковый результат при одинаковом входе.

## Allowlist (явные исключения) и почему это не egress

| Файл | URL/паттерн | Почему разрешено |
|---|---|---|
| `frontend/public/favicon.svg`, `frontend/public/og.svg` | `http://www.w3.org/2000/svg` (`xmlns`) | XML namespace — идентификатор формата, не сетевой запрос приложения. |
| `frontend/src/api/demo.ts` | `https://huggingface.co/...`, `https://github.com/...` в полях `source_url` | Справочные метаданные demo-модели/источника. Не используются в `fetch/src/url()`; не вызываются автоматически. |
| `frontend/index.html` | `<meta property="og:url" content="https://eagle1man.github.io/praktikum-iyubip/">` | OG-метаданные для превью/кроулеров. Не runtime-запрос приложения. |
| `frontend/src/components/Layout.tsx` | `href="https://github.com/Eagle1man/praktikum-iyubip"` | Обычная ссылка-якорь, открывается только по клику пользователя. Не автоматический egress и не загрузка скрипта/стиля/шрифта. |

Любой новый внешний URL вне этого списка должен привести к падению теста.

## Фактический результат на текущем коде

- Реальных сетевых вызовов в `backend/app` не найдено.
- В frontend нет `fetch/XMLHttpRequest/WebSocket` на внешние URL, нет CDN/внешних шрифтов/analytics/telemetry.
- В `.env.example` секреты — плейсхолдеры; `OLLAMA_BASE_URL` указывает на `127.0.0.1`.
- `httpx` присутствует в `backend/pyproject.toml` (зависимость), но не импортируется и не вызывается в `backend/app` — это латентный supply-chain риск, а не runtime-egress.

Итог: текущий код проходит static egress-check «зелёным» потому, что реальных egress-вызовов нет.

## Что тест НЕ покрывает

- **Runtime DNS/сокеты/HTTP(S) попытки**: тест не перехватывает `socket.connect`, DNS-резолвинг, TLS handshake, системные прокси.
- **Автозагрузка моделей/весов**: не проверяет, что библиотеки ML/ASR/TTS при реальной интеграции не скачивают модели из интернета.
- **CI-проверка**: тест не встроен в GitHub Actions/обязательный pipeline (в репозитории есть только `pages.yml` для Pages).
- **Динамически формируемые URL**: статический анализ не видит URL, собранный в runtime из частей.
- **Зависимости lock/SBOM/уязвимости**: нет проверки supply-chain на уровне пакетов (SBOM, audit, license policy).
- **Браузерные расширения/внешняя среда**: не контролирует egress, вызванный не приложением, а окружением.
- **Семантика «данных»**: allowlist разрешает `source_url`/`og:url`/якорь как не-egress; если такой URL начнёт использоваться в `fetch/src/url()`, тест на исполняемые позиции должен это поймать.

## Требуемые исправления в приложении (не делались в этой задаче)

Код приложения не менялся по условию задачи; ниже — что нужно исправить/добавить.

1. **Добавить явный offline-guard в конфиг/рантайм** (`backend/app/config.py`, bootstrap): режим `OFFLINE_RUNTIME=true` (или эквивалент) с fail-fast при небезопасной конфигурации.
2. **Ввести deny-by-default egress policy на runtime-уровне**: централизованный HTTP-клиент с allowlist только loopback-сервисов (Ollama/vLLM) и тест/перехват сокетов в CI.
3. **Убрать/ограничить неиспользуемую зависимость `httpx`** в `backend/pyproject.toml` или изолировать её за инфраструктурным адаптером с явным allowlist (сейчас она не используется, но расширяет поверхность supply-chain).
4. **Добавить CI job** (GitHub Actions), который запускает `pytest tests/test_offline_egress.py` и полный `pytest -q` на push/PR.
5. **Проверить demo-build на отсутствие внешних запросов**: отдельный smoke (Playwright/браузерный network log) для `VITE_DEMO_MODE=true` сборки.
6. **Зафиксировать политику для metadata URL**: `og:url` и GitHub-ссылка допустимы как не-egress, но для строго air-gapped витрины их лучше сделать конфигурируемыми/отключаемыми.
7. **Закрыть пробелы из SECURITY_AND_LICENSES.md**: auth/RBAC/audit log, SBOM/THIRD_PARTY, корректная лицензия `aiosqlite` в metadata/lock.
