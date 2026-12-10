# Аудит безопасности, offline и лицензий (T0.0)

Дата аудита: 2026-12-09 (локальная проверка, без выхода в интернет).
Область: `frontend/`, `backend/`, `.env.example`, `.gitignore`, `pyproject.toml`, `package.json`, `package-lock.json`.
Ограничение: сборки/тесты не запускались; лицензии подтверждались только по локальным метаданным пакетов (`backend/.venv` pip metadata) и lock-файлу. Где подтверждения нет — помечено «не проверено».

## 1. Сетевые обращения runtime

### 1.1 Frontend (`frontend/src`, `frontend/index.html`, `frontend/public`, `frontend/vite.config.ts`)

| Находка | Файл/строка | Факт | Риск/статус |
|---|---|---|---|
| Реальный HTTP-вызов API | `frontend/src/api/client.ts:121` (`fetch(\`${API_BASE}${path}\`, ...)`) | Единственный runtime `fetch` идёт на same-origin путь `/api` (базовый префикс `API_BASE = "/api"`, строка 29). | Реальный сетевой вызов есть, но локальный/относительный (не внешний SaaS). |
| Отсутствие XHR/WebSocket/analytics/telemetry | поиск по `frontend/src`, `frontend/index.html`, `frontend/public`, `frontend/vite.config.ts` | Совпадений `XMLHttpRequest`, `WebSocket`, `@import url`, `fonts.googleapis`, `cdn`, `analytics`, `telemetry`, `sentry`, `google-analytics` нет (кроме URL в SVG namespace и внешней ссылки). | Внешних runtime-зависимостей такого типа не найдено. |
| Внешняя ссылка в UI (не runtime fetch) | `frontend/src/components/Layout.tsx:374` (`href="https://github.com/Eagle1man/praktikum-iyubip"`) | Это обычная ссылка в интерфейсе (открывается пользователем). Автоматического запроса из кода не делает. | Низкий риск; но в strict-offline UI содержит внешний URL. |
| OG URL в HTML (метаданные) | `frontend/index.html:19` (`og:url` на `https://eagle1man.github.io/praktikum-iyubip/`) | Статическая мета-ссылка, не runtime-запрос приложения. | Для offline/demo-стенда лучше сделать конфигурируемым/локальным. |
| SVG namespace URL | `frontend/public/og.svg:1`, `frontend/public/favicon.svg:1` (`xmlns="http://www.w3.org/2000/svg"`) | Это XML namespace, не сетевое обращение. | Не является egress. |
| Dev proxy на localhost | `frontend/vite.config.ts:31-33` (`target: "http://127.0.0.1:8000"`) | Прокси Vite в dev-режиме направляет `/api` на локальный backend. | Локальный endpoint; в production-сборке proxy Vite не используется. |
| Данные-маркеры `source_url` (не вызовы) | `frontend/src/api/demo.ts:40,56,72,120,136,152` | Это поля данных mock-реестра моделей (строки URL), не `fetch`/загрузка. | Данные, не сетевой вызов. |

### 1.2 Backend (`backend/app`, `backend/pyproject.toml`)

| Находка | Файл/строка | Факт | Риск/статус |
|---|---|---|---|
| HTTP-клиент в зависимостях, но не используется | `backend/pyproject.toml:17,26` (`httpx>=0.27.0`) | Поиск по `backend/app` не нашёл `httpx`/`requests`/`urllib`/`socket`/`aiohttp`/`openai`/`anthropic`/реальных HTTP-вызовов. В коде backend сетевых клиентов нет. | Лишняя поверхность зависимостей; реального egress не найдено. |
| Локальный URL в конфиге | `backend/app/config.py:23` (`frontend_origin: "http://localhost:5173"`) | Локальный origin для CORS. | Не внешний вызов; localhost allowlist по смыслу. |
| `source_url` в реестре моделей (данные) | `backend/app/services/model_registry.py:85,108,131` (и `None` в др. записях) | Это метаданные карточек моделей, не runtime-запросы. | Данные, не сетевой вызов. |
| Сетевые endpoint/клиенты в app | поиск по `backend/app` | Не найдено `requests`, `urllib`, `socket`, `aiohttp`, `openai`, `anthropic`, `WebSocket`, исходящих URL-вызовов. | Реальных внешних вызовов в runtime-коде backend не найдено. |

**Вывод по разделу:** реальных внешних вызовов (SaaS/telemetry/CDN/LLM API) в runtime-коде не найдено. Есть один реальный `fetch` на same-origin `/api` (`frontend/src/api/client.ts:121`) и dev-proxy на localhost (`frontend/vite.config.ts:31-33`). URL в `source_url`/`og:url`/GitHub-ссылке — данные/ссылки, не автоматический egress.

## 2. Frontend assets, CDN, шрифты, локальность сборки

| Проверка | Файл/строка | Факт |
|---|---|---|
| Внешние шрифты/CDN/`@import url` | поиск по `frontend/src`, `frontend/index.html`, `frontend/public` | Не найдено `fonts.googleapis`, `fonts.gstatic`, `cdn`, `@import url`. |
| Локальные assets | `frontend/index.html:37-38` (`favicon.svg`, `site.webmanifest` через `%BASE_URL%`), `frontend/public/favicon.svg`, `frontend/public/og.svg`, `frontend/public/site.webmanifest` | Иконки/манифест/OG-изображение локальные (в репозитории). |
| SVG `url(...)` в коде | `frontend/src/pages/Landing.tsx:120,139,143,146,189`, `frontend/src/explain/ExplainerDiagram.tsx:404`, `frontend/src/pages/NotFound.css:220` | Это локальные ссылки на SVG-идентификаторы (`url(#...)`), не внешние ресурсы. |
| Внешние изображения/скрипты в HTML | `frontend/index.html` | Внешних `<script src="http...">`, `<link href="http...">` нет; используются локальные `%BASE_URL%` ресурсы. |
| Сборка | `frontend/package.json` (`vite build`, `tsc --noEmit`), `frontend/vite.config.ts` | Конфигурация указывает на обычную локальную Vite-сборку; в зависимостях нет CDN runtime-пакетов. Саму сборку не запускал (ограничение Т0.0). |

**Статус:** по статическому аудиту frontend выглядит локально-сборируемым и без CDN/runtime font зависимостей. Подтверждение «сборка полностью offline на чистой машине» не выполнялось (сборка не запускалась).

## 3. Секреты и конфигурация

| Проверка | Файл/строка | Факт | Статус |
|---|---|---|---|
| `.env.example` | `.env.example:1-34` | Содержит только пример конфигурации; есть `SECRET_KEY=change-me-in-production` (плейсхолдер). Реальных токенов/паролей/API keys не видно. | Частично: плейсхолдер есть, но это пример; риск если скопировать как prod. |
| Реальный `.env` | корень репозитория | Файл `.env` отсутствует (`NO_ENV`). | OK. |
| Секреты в коде/конфиге | поиск `SECRET|TOKEN|PASSWORD|API_KEY` по `.env.example`, `backend/app`, `backend/pyproject.toml`, `frontend/src`, `frontend/package.json` | Совпадение только в `.env.example:33` (`SECRET_KEY=...`). | Явных секретов в коде не найдено. |
| CORS/credentials | `backend/app/main.py:13-17`, `backend/app/config.py:23` | CORS разрешает `allow_origins=[settings.frontend_origin]`, `allow_credentials=True`, методы/заголовки `*`. Origin по умолчанию localhost. | Для локального MVP приемлемо; для on-prem нужно ужесточить методы/заголовки и origin-политику по окружению. |
| Debug/режим | `backend/app/config.py:21-25`, `.env.example:3` | Есть `debug` флаг (default False, в примере true). | Риск случайного debug в demo/prod конфиге. |
| `.gitignore` покрытие | `.gitignore:22-27,39-45,47-49` | Игнорируются `.env`, `.env.*` (кроме `.env.example`), `data/`, `storage/`, `*.db/sqlite*`, `models/`, логи. | Базово OK. |

## 4. Логи и приватность

| Проверка | Файл/строка | Факт | Риск |
|---|---|---|---|
| Backend логирование | поиск `logger|logging|print(` по `backend/app`, `backend/tests` | Совпадений нет. | Нет явного логирования ПДн, но и нет security/audit-логов (см. раздел 8). |
| Frontend логирование | `frontend/src/components/RouteFallback.tsx:43` | Единственный `console.error("Ошибка при загрузке маршрута:", error, info)` при ошибке lazy-route. | Низкий риск; в ошибке может попасть стек/технические детали в dev-консоль. |
| Тексты диалогов/учебных ответов | `backend/app/api/sessions.py`, `backend/app/services/*` (по структуре API), фронт хранит состояние в памяти компонентов | Явной записи текста диалогов в файлы/БД/лог не найдено в backend-коде (логирования нет). Персистентного session store в коде не видно. | Риск утечки через логи сейчас низкий; риск отсутствия аудита/контроля доступа выше. |
| Обработка изображения vision | `backend/app/api/vision.py:30-67` | Файл читается в память (`await file.read(MAX_IMAGE_BYTES + 1)`), проверяется MIME/размер/пустота, передаётся в provider; на диск не сохраняется. | Хорошая базовая минимизация. Риск: bytes остаются в памяти процесса; нет антивируса/проверки содержимого/политики ретенции (но и хранения нет). |
| Vision mock-провайдер | `backend/app/providers/vision_mock.py:32-67` | Возвращает шаблонный ответ, использует длину bytes и mime_type; не логирует и не сохраняет изображение. | Безопасно для mock; реальный провайдер должен сохранить те же гарантии. |

## 5. Зависимости и лицензии

### 5.1 Backend (`backend/pyproject.toml` + локальный `.venv`)

Источник версий/лицензий: `backend/pyproject.toml` + `python -m pip list --format=json` и `importlib.metadata` из `backend/.venv` (локально).

| Зависимость (прямая) | Версия (локально) | Назначение (по метаданным/проекту) | Лицензия (локальные metadata) | Риск |
|---|---:|---|---|---|
| fastapi | 0.165.1 | Web API framework | MIT (`License-Expression`) | Низкий/средний: следить за обновлениями security. |
| uvicorn | 0.55.0 | ASGI server | BSD-3-Clause | Низкий/средний. |
| pydantic | 2.14.4 | Валидация/схемы | MIT | Низкий. |
| pydantic-settings | 2.16.4 | Настройки из env | MIT | Низкий. |
| sqlalchemy | 2.1.10 | ORM/DB слой | MIT | Низкий/средний. |
| aiosqlite | 0.22.1 | Async SQLite driver | **не проверено** (в metadata `License`/`License-Expression` пусто) | Средний комплаенс-риск: нужна ручная проверка LICENSE файла пакета/репозитория при подготовке релиза. |
| httpx | 0.29.0 | HTTP client (заявлен) | BSD-3-Clause | Средний: зависимость не используется в `backend/app`, но увеличивает поверхность supply chain. |
| python-multipart | 0.0.34 | Парсинг multipart upload | Apache-2.0 | Средний: чувствительная зона парсинга файлов; нужен pin/обновления. |
| starlette (транзитивно, ключевая) | 1.10.0 | ASGI base для FastAPI | BSD-3-Clause | Средний: security-критичный компонент. |

Примечания:
- В локальном окружении также установлены dev/транзитивные пакеты (pytest, ruff, anyio, httptools и др.) — полный SBOM не сформирован.
- Для `aiosqlite` лицензия в metadata пустая; по ТЗ интернета нет, поэтому статус: **не проверено локальными metadata**.

### 5.2 Frontend (`frontend/package.json` + `package-lock.json`, прямые зависимости)

| Зависимость | Версия (lock) | Назначение | Лицензия (lock) | Риск |
|---|---:|---|---|---|
| react | 18.3.1 | UI runtime | MIT | Низкий. |
| react-dom | 18.3.1 | DOM renderer | MIT | Низкий. |
| react-router-dom | 6.30.6 | Routing | MIT | Низкий. |
| vite (dev) | 5.4.21 | Сборка/dev server | MIT | Средний: dev supply chain; проверять advisories перед релизом. |
| typescript (dev) | 5.9.3 | Type checking | Apache-2.0 | Низкий. |
| @vitejs/plugin-react (dev) | 4.7.0 | Vite React plugin | MIT | Низкий. |
| @types/react (dev) | 18.3.32 | Types | MIT | Низкий. |
| @types/react-dom (dev) | 18.3.7 | Types | MIT | Низкий. |

Примечания:
- Lock-файл присутствует (`frontend/package-lock.json`, lockfileVersion 3) — это плюс для воспроизводимости.
- Транзитивные npm-зависимости не инвентаризировались построчно; SBOM отсутствует.

### 5.3 Комплаенс-артефакты

| Артефакт | Статус | Факт |
|---|---|---|
| `THIRD_PARTY.md` / notices | Отсутствует | Поиск по репозиторию не нашёл `THIRD_PARTY*`/`SBOM*`/`LICENSE*` в корне. |
| SBOM (CycloneDX/SPDX) | Отсутствует | Не найдено. |
| Инвентаризация лицензий моделей/контента | Частично | В коде есть `license_note`/`source_url` метаданные (`backend/app/services/model_registry.py`, `frontend/src/api/demo.ts`), но нет файла атрибуции/политики проверки лицензий артефактов моделей. |

## 6. Offline-политика (факт vs ожидание ТЗ)

| Контроль (ожидание из AGENTS/TЗ 0.4, 6.5, 7.3) | Факт в коде | Статус |
|---|---|---|
| Нет облачных LLM/SaaS API в runtime | В backend/app нет HTTP-клиентов/вызовов внешних API; провайдеры mock (`backend/app/providers/*`). | Соответствует (на текущем mock-срезе). |
| Нет CDN/внешних шрифтов/телеметрии во frontend | Поиск не нашёл CDN/fonts/analytics/telemetry; assets локальные. | Соответствует. |
| Явный `OFFLINE_RUNTIME`/политика запрета egress | В конфиге/коде нет `OFFLINE_RUNTIME`, allowlist enforcement, сетевых guard'ов (`backend/app/config.py`, поиск по репо). | Не соответствует. |
| Тест/проверка egress (deny-by-default) | Не найдено тестов/скриптов на egress/offline policy. | Не соответствует. |
| Allowlist local endpoints (loopback model services) | Нет конфигурации allowlist; только CORS origin и Vite dev proxy на localhost. | Частично/не оформлено как политика. |
| Запрет автозагрузки моделей | Автозагрузки нет (модели только как mock-реестр/метаданные), но и механизма контроля загрузок нет. | Частично. |
| Локальные model services только явно разрешённые | Реальных интеграций Ollama/vLLM в runtime-коде нет (только настройки в `.env.example`). | Не применимо/не реализовано. |

## 7. Загрузки / экспорт / поверхность атак данных

| Контроль | Файл/строка | Факт | Риск |
|---|---|---|---|
| Upload endpoint | `backend/app/api/vision.py:18-67` | `POST /api/vision/analyze` принимает `UploadFile` + `question`. | Ожидаемая поверхность загрузки. |
| Ограничение типа (MIME) | `backend/app/api/vision.py:12,30-37` | Allowlist: `image/jpeg`, `image/png`, `image/webp`; иначе 415. | Базово OK; MIME можно подделать, но глубокой обработки нет. |
| Ограничение размера | `backend/app/api/vision.py:11,48-56` | Лимит 5 MB, чтение `MAX_IMAGE_BYTES + 1`, иначе 413. | Хорошо. |
| Пустой файл/пустой вопрос | `backend/app/api/vision.py:39-47,50-52` | Валидация есть (422/400). | Хорошо. |
| Хранение файла | `backend/app/api/vision.py:48-67` | Файл только в памяти, не пишется на диск, имя файла не используется. | Низкий риск path traversal. |
| DICOM/PDF/архивы/импорт пакетов | поиск по backend/frontend | Поддержки DICOM/PDF/zip/tar/import-pack не найдено; upload только image. | Соответствует текущему срезу; future risk при расширении. |
| SSRF | backend/app | Нет исходящих HTTP-запросов по URL пользователя/конфигу. | SSRF сейчас практически не применим. |
| Path traversal | `backend/app/services/case_store.py:14-24` | Чтение только `*.json` из фиксированной директории `backend/app/data` через `Path` и фиксированный glob. Пользовательский путь не принимается. | Низкий риск сейчас. |
| Export/download | поиск по backend/app | Специализированных export endpoint'ов нет. | Низкая поверхность сейчас. |

## 8. Аудит и RBAC

| Контроль (ожидание ТЗ 6.1-6.3) | Факт | Статус |
|---|---|---|
| Аутентификация | Нет auth endpoints/модулей (`backend/app/api/*`, `config.py`) | Не реализовано. |
| RBAC / роли / resource-scope | Нет ролей, проверок доступа, ownership. Все endpoints публичны в рамках API. | Не реализовано. |
| Audit log | Нет audit событий/хранилища/логгера. | Не реализовано. |
| Correlation/request ID | Не видно middleware/генерации request_id (кроме заготовки парсинга в frontend API error). | Не реализовано. |

**События, которые должны аудироваться по ТЗ (минимум, когда появится функционал):** login/logout/refresh/revocation, отказ доступа (RBAC), старт/завершение сессии, отправка сообщений/действий, просмотр кейса/материалов с ограниченным доступом, генерация score/debrief, vision-анализ (метаданные без ПДн/изображения), изменение конфигурации/фичефлагов, импорт/экспорт контент-паков, обращения к model/provider и ошибки провайдеров, admin/security-операции.

## 9. Чек-лист соответствия (ТЗ 6.1–6.6, 7.3)

| Требование | Статус | Факты/комментарий |
|---|---|---|
| 6.1 Аутентификация (login/logout/me, защита токенов, rate limit) | Не соответствует | Auth нет; endpoints `/api/*` открытые. Есть только CORS origin (`backend/app/main.py:13-17`). |
| 6.2 RBAC и resource-scope | Не соответствует | Ролей/проверок владельца/группы/курса нет. |
| 6.3 Audit log (без ПДн/секретов) | Не соответствует | Audit-событий и журнала нет; backend логирование отсутствует. |
| 6.4 Защита ПДн/минимизация | Частично | Положительно: изображение не сохраняется на диск (`backend/app/api/vision.py:48-67`), логирования ПДн нет. Но нет auth/RBAC/шифрования/политик ретенции/маскировки/DSR-процессов. |
| 6.5 Offline/egress deny-by-default | Частично | Положительно: внешних runtime вызовов и CDN не найдено; fetch только same-origin `/api`. Отсутствуют: `OFFLINE_RUNTIME`, egress enforcement, allowlist policy, тест на сетевую изоляцию. |
| 6.6 Upload/export security | Частично | Положительно: image allowlist+size limit+memory-only (`backend/app/api/vision.py`). Нет DICOM/PDF/zip import/export pipeline, нет проверок zip-slip/AV/manifest/checksum (пока не применимо). |
| 7.3 Безопасный import контент-паков (manifest/checksum/license/PII/rollback) | Не соответствует / не применимо в текущем срезе | Функционал импорта контент-паков не реализован; есть только чтение локальных JSON кейсов из фиксированной папки (`backend/app/services/case_store.py`). |

## 10. Главные security-риски (приоритет)

1. **Нет auth/RBAC/resource-scope** — все API доступны без идентификации (`backend/app/api/*.py`, `backend/app/main.py`). Для любого не-demo сценария это блокер.
2. **Нет audit log и security-событий** — невозможно расследовать доступ/ошибки/операции с данными (поиск по `backend/app` не нашёл logging/audit).
3. **Offline-политика не enforced** — отсутствие `OFFLINE_RUNTIME`/egress deny/allowlist/test означает, что будущие изменения могут незаметно добавить внешний вызов.
4. **Supply-chain/compliance пробелы** — нет `THIRD_PARTY.md` и SBOM; лицензия `aiosqlite` не подтверждена локальными metadata; `httpx` declared but unused.
5. **Конфигурационные риски demo/prod** — CORS с `allow_credentials=True` и широкими methods/headers (`backend/app/main.py:13-17`), `DEBUG=true` в `.env.example`, плейсхолдер `SECRET_KEY`; при появлении auth это станет критичнее.

## 11. Что блокирует offline-режим по ТЗ (конкретно)

- Нет флага/режима `OFFLINE_RUNTIME=true` и связанной runtime-политики (запрет egress по умолчанию).
- Нет механизма allowlist для локальных model endpoints (loopback Ollama/vLLM) и явного запрета остальных сетевых адресов.
- Нет теста/проверки egress (в т.ч. на DNS/HTTP(S)/WS) и нет проверки «без внешних CDN/fonts/telemetry» в CI.
- Нет политики/технического контроля запрета автозагрузки моделей/весов при старте.
- Нет документированного offline-пакета поставки (SBOM/THIRD_PARTY/lock-check/air-gapped инструкция) — есть только lock-файлы и локальные зависимости.
- В UI/метаданных присутствуют внешние URL (`frontend/index.html:19`, `frontend/src/components/Layout.tsx:374`) — не runtime egress, но нарушают строгую offline-изолированность UX/контента.

## 12. Краткий итог

- **Реальные внешние runtime-вызовы:** не обнаружены. Найден только same-origin `fetch` к `/api` и localhost dev-proxy.
- **Состояние безопасности:** базовые ограничения upload есть, секретов в коде не видно, но отсутствуют auth/RBAC/audit и enforced offline-policy.
- **Состояние лицензий:** прямые зависимости в основном с понятными лицензиями (MIT/BSD/Apache-2.0), но `aiosqlite` license metadata пустая (не проверено), `THIRD_PARTY.md` и SBOM отсутствуют.