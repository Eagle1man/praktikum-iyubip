# Архитектура — «ПрактикУМ» (P1)

> Документ описывает фактическую архитектуру проекта на ветке `feat/p1-foundation` (P1).
> Фокус: локальный учебный симулятор клинических сценариев, auth/RBAC, SQLite-персистентность, аудит.
> Источники фактов: код в `backend/app/**`, `frontend/src/**`, `content/**`, `scripts/**`, `docs/plan/P1_CONTRACT.md`.

Связанные документы (не дублируются здесь):
- контракт P1 и схема БД: [`docs/plan/P1_CONTRACT.md`](plan/P1_CONTRACT.md)
- статус реализации: [`docs/P1_STATUS.md`](P1_STATUS.md)
- безопасность/auth/RBAC: [`docs/SECURITY.md`](SECURITY.md)
- API: [`docs/api.md`](api.md)

## 1. Цели и границы

- Учебный симулятор клинического сценария: кейс → сессия (сообщения/действия) → debrief/оценка (`README.md`, `docs/product-spec.md`).
- Локальный запуск без обязательной внешней LLM/БД-инфраструктуры: по умолчанию mock-провайдеры и SQLite (`backend/app/config.py`).
- P1 добавляет персистентность, аутентификацию/роли и аудит; реальные LLM, RAG, PostgreSQL-production-hardening, rate limiting/MFA/SSO и т.п. в P1 не входят (`docs/plan/P1_CONTRACT.md`, разделы 1–2, 9).

Продуктовые ограничения (из `AGENTS.md`, `README.md`): система учебная, не ставит диагноз и не назначает лечение; финальное решение/интерпретация — за человеком.

## 2. Слои и модули

Фактическая структура backend (`backend/app/`):

| Слой | Модули | Назначение |
|---|---|---|
| API | `api/health.py`, `api/models.py`, `api/auth.py`, `api/cases.py`, `api/sessions.py`, `api/vision.py`, `api/documentation.py` | HTTP-эндпоинты FastAPI, валидация входа/выхода через Pydantic-схемы. |
| Сервисы / доменная логика | `services/case_engine.py`, `services/case_store.py`, `services/scoring.py`, `services/model_registry.py`, `services/audit.py`, `services/documentation_store.py`, `services/document_rules.py`, `services/document_parser.py` | Логика сессии, загрузка кейсов из контента, подсчёт score report, реестр моделей, helper аудита (`safe_meta`/`record`), загрузка/валидация учебного контента Слоя 5. |
| Репозитории | `repositories/sessions.py`, `repositories/users.py`, `repositories/auth.py`, `repositories/audit.py`, `repositories/documents.py` | Операции с БД. Коммит транзакции выполняет `get_db()` (`db/session.py`), репозитории сами commit не делают. |
| ORM / БД | `db/base.py`, `db/models.py`, `db/session.py` | SQLAlchemy Base, ORM-модели P1, engine/session factory, `init_db()`/`dispose_engine()`. |
| Core | `core/deps.py`, `core/security.py`, `core/sanitize.py` | Auth-зависимости FastAPI, CSRF, пароль/токены, санитаризация метаданных аудита. |
| Провайдеры моделей | `providers/base.py`, `providers/mock.py`, `providers/factory.py`, `providers/vision_base.py`, `providers/vision_mock.py`, `providers/vision_factory.py` | Интерфейсы и mock-реализации LLM/Vision; выбор по конфигу. |
| Конфигурация / сборка приложения | `config.py`, `main.py`, `models/schemas.py`, `models/documentation.py` | Настройки из `.env`, создание FastAPI app, lifespan, подключение роутеров, Pydantic-схемы (в т.ч. контракты Слоя 5). |

Отдельно:
- `backend/migrations/` + `backend/alembic.ini` — Alembic-миграции (`0001_initial.py`, `0002_document_sets.py` для `document_sets`, `down_revision=0001_initial`).
- `content/cases/*.json` — источник кейсов.
- `frontend/src/` — React + Vite SPA.

Чего нет в коде (важно для точности): слоёв `domain/`, `storage/`, `content/`-loader-пакета в backend в виде, описанном старой версией документа; WebSocket-эндпоинтов; `EmbeddingProvider`; PostgreSQL-специфичных типов в ORM.

## 3. Диаграмма зависимостей (факт)

```text
[Browser: React + Vite SPA]  (frontend/src/App.tsx, pages/*, api/client.ts, auth/session.ts)
   |  HTTP/JSON (fetch, credentials: include)
   |  Cookie: praktikum_sid + praktikum_csrf; Header: X-CSRF-Token (unsafe methods)
   v
[FastAPI app]  (backend/app/main.py:create_app)
   |-- public routers: /api/health, /api/models, /api/documentation, /api/auth/*
   |-- protected routers: /api/cases, /api/sessions, /api/vision
   |      dependencies: get_current_user + verify_csrf (main.py)
   v
[API handlers] (backend/app/api/*.py)
   |          \ 
   |           \-> [CaseStore] (services/case_store.py) -> content/cases/*.json
   |           \-> [Model registry / providers] (services/model_registry.py, providers/*factory.py)
   v
[CaseEngine] (services/case_engine.py)
   |  uses SessionRepository; builds context; calls LLMProvider.generate(...)
   |  reads case via case_store.get_case()
   v
[Repositories] (repositories/*.py)  <--- also used directly by API for auth/audit/score report
   v
[SQLAlchemy AsyncSession] (db/session.py:get_db -> commit/rollback)
   v
[ORM models / Base] (db/models.py, db/base.py)
   v
[SQLite file by default] (config.py: sqlite+aiosqlite:///.../backend/data/praktikum.db)
```

Параллельный контур auth:
`/api/auth/*` -> `repositories/users.py` + `repositories/auth.py` + `core/security.py` + `AuditRepository` -> `users` / `auth_sessions` / `audit_events`.

## 4. Поток запроса (защищённый endpoint)

Пример: `POST /api/sessions/{id}/message` (`backend/app/api/sessions.py`).

1. **CORS / app wiring**: приложение создаётся в `create_app()` (`backend/app/main.py`), CORS разрешает `settings.frontend_origin` и `allow_credentials=True`.
2. **Auth**: зависимость `get_current_user` (`backend/app/core/deps.py`) читает cookie `praktikum_sid`, хэширует токен (`core/security.py:token_hash`), ищет активную auth-сессию (`repositories/auth.py:get_active`), загружает пользователя (`repositories/users.py:get`) и отклоняет отсутствующего/неактивного с `401`.
3. **CSRF**: зависимость `verify_csrf` (`backend/app/core/deps.py`) для небезопасных методов требует совпадения cookie `praktikum_csrf` и заголовка `X-CSRF-Token` (сравнение через `hmac.compare_digest`), иначе `403`.
4. **Владение сессией**: handler вызывает `get_owned_session(...)` (`backend/app/core/deps.py`), который загружает `SessionRow` (`repositories/sessions.py:get`) и проверяет scope: admin — любой; student — только своя; teacher — своя или связанная через `teacher_students` (`repositories/users.py:teacher_can_view`); иначе `404` (без раскрытия существования чужой сессии). Для `methodist` отдельной ветки нет, поэтому доступ к чужой/любой учебной сессии по этому правилу вернёт `404`.
5. **Бизнес-логика**: handler создаёт `CaseEngine(db)` и вызывает `post_message(...)` (`services/case_engine.py`).
6. **Данные/контент**: `CaseEngine` читает сессию и историю из БД через `SessionRepository.load()`; читает кейс из `case_store.get_case()` (JSON из `content/cases/`); формирует контекст и вызывает `provider.generate(...)`.
7. **Запись**: репозиторий добавляет сообщения/обновляет статус (`session_messages`, `sessions.status/updated_at`).
8. **Аудит**: handler пишет событие `session.message` в `audit_events` через `AuditRepository.add(...)` (без текста сообщения в meta).
9. **Транзакция**: `get_db()` (`backend/app/db/session.py`) делает `commit` при успехе и `rollback` при исключении.

Для публичных endpoint'ов (`/api/health`, `/api/models`, `/api/auth/login`) пользовательская auth-зависимость не подключается (`main.py`). `/api/auth/logout` защищён `get_current_user` + `verify_csrf` на уровне handler/router (`api/auth.py`).

## 5. Хранение (SQLite / SQLAlchemy)

Конфигурация: `Settings.database_url` по умолчанию `sqlite+aiosqlite:///.../backend/data/praktikum.db` (`backend/app/config.py`). Для SQLite в `db/session.py` создаётся каталог файла, включается `PRAGMA foreign_keys=ON`, `expire_on_commit=False`.

Инициализация: `init_db()` в lifespan (`main.py`) вызывает `Base.metadata.create_all` (`db/session.py`). Alembic настроен (`backend/alembic.ini`, `backend/migrations/env.py`) и содержит начальную миграцию `backend/migrations/versions/0001_initial.py` и `0002_document_sets.py` (`0002_document_sets`, `down_revision=0001_initial`); фактическая авто-миграция при старте приложения через Alembic в коде не вызывается.

Таблицы (ORM: `backend/app/db/models.py`, контракт: `docs/plan/P1_CONTRACT.md`):

| Таблица | Назначение | Ключевые поля/связи |
|---|---|---|
| `users` | Учётные записи | `id`, `email` (unique), `role`, `password_hash`, `is_active`, `created_at`. |
| `auth_sessions` | Серверные auth-сессии | `token_hash` (unique), `user_id` FK -> `users`, `expires_at`, `revoked_at`, `ip`, `user_agent`. |
| `sessions` | Учебная сессия кейса | `id`, `user_id` FK -> `users`, `case_id`, `status` (`briefing/active/debrief`), `state_schema_version`, `started_at`, `updated_at`, `version`. |
| `session_messages` | Сообщения в сессии | `session_id` FK -> `sessions` CASCADE, `seq` (уникален в паре с session_id), `role`, `content`, `created_at`. |
| `session_actions` | Выполненные действия | `session_id` FK -> `sessions` CASCADE, `action_id`, `label`, `note`, `performed_at`. |
| `session_red_flags` | Зафиксированные red flags | `session_id` FK -> `sessions` CASCADE, `flag_id`, `description`, `detected_at`, `source`. |
| `score_reports` | Итоговый score report | `session_id` FK -> `sessions` CASCADE, unique; `payload` JSON, `created_at`. |
| `audit_events` | Аудит действий | `actor_id/role`, `event_type`, `object_type/object_id`, `ip`, `meta` JSON, `created_at`; индексы по времени и объекту. |
| `teacher_students` | Связь teacher-student для scope | составной PK (`teacher_id`, `student_id`), FK -> `users`. |
| `document_sets` | Комплекты документов рабочего стола (Слой 5) | `id` PK, `owner_id` FK -> `users` (CASCADE), `title`, `status` (`draft/reviewed/approved`), `source_kind`, `source_filename`, `source_text`, `record` JSON, `forms` JSON, `approved_at/approved_by_user_id` (FK `users`)/`approved_by_name/approved_by_role/sign_comment`, `created_at/updated_at`, `version`; индексы `ix_document_sets_owner_id`, `ix_document_sets_created_at`. |

Особенности реализации:
- Порядок сообщений восстанавливается по `seq` (`SessionRepository.load/add_message`).
- `score_reports` сохраняется upsert-по-сессии (`save_score_report`), payload хранится как JSON.
- Audit meta санитизируется (`repositories/audit.py` использует `core/sanitize.py`).
- `state_schema_version` и `sessions.version` присутствуют в модели/миграции, но отдельная логика миграции состояния или optimistic locking в `CaseEngine`/репозитории сейчас не реализована (не проверено как требование runtime-контроля beyond schema field).

## 6. Жизненный цикл сессии

Состояния учебной сессии в коде: `briefing` -> `active` -> `debrief` (`SessionRow.status`, `CaseEngine`, `schemas.py`).

| Шаг | Что делает код | Запись в БД |
|---|---|---|
| Старт (`POST /api/sessions/start`) | `CaseEngine.start_session()` проверяет кейс в `case_store`, создаёт session_id (UUID), создаёт сессию пользователя, добавляет system briefing и первое patient-сообщение. | `sessions` (status=`briefing`, started/updated), 2 строки в `session_messages` (system, patient), audit `session.start`. |
| Сообщение (`POST /api/sessions/{id}/message`) | Проверка владения, загрузка сессии+кейса, запрет если `debrief`, запись student-сообщения, детект red flags, вызов LLM provider, запись ответа patient, перевод в `active`. | `session_messages` (student, затем patient), при срабатывании — `session_red_flags`, `sessions.status='active'`, `sessions.updated_at`, audit `session.message`. |
| Действие (`POST /api/sessions/{id}/action`) | Проверка владения, запрет если `debrief`, валидация action по кейсу, дедупликация по `action_id` в рамках загруженной сессии, запись system-сообщения о действии, детект red flags, перевод в `active`. | `session_actions` (только если действие новое), `session_messages` (system), возможно `session_red_flags`, `sessions.status='active'`, `sessions.updated_at`, audit `session.action`. |
| Debrief (`POST /api/sessions/{id}/debrief`) | Проверка владения, если статус не `debrief` — генерация examiner-summary через provider и перевод в `debrief`; затем расчёт score report по кейсу/сессии. | При первом debrief: `session_messages` (examiner), `sessions.status='debrief'`, `sessions.updated_at`. Всегда: upsert `score_reports.payload`, audit `session.debrief` с `max_points/total_points`. |
| Чтение (`GET /api/sessions/{id}`) | Проверка владения, сборка `SessionState` из БД + доступных actions/vitals из кейса. | Чтение; записи нет. |

Поведение при перезапуске backend:
- Данные сессии/сообщений/действий/red flags/score report сохраняются в SQLite (или в БД из `DATABASE_URL`), поэтому чтение по `session_id` после рестарта работает при той же БД (`tests/test_persistence.py::test_session_survives_restart` подтверждает аналогичный сценарий через новый engine/app-контекст).
- In-memory состояния сессий в `CaseEngine` нет: при запросе состояние собирается из БД (`SessionRepository.load`) и JSON-кейса (`case_store.get_case`).
- Кэш кейсов в процессе очищается только вызовом `clear_case_cache()`; сам по себе рестарт процесса очищает память процесса.
- Auth-сессии тоже в БД (`auth_sessions`), cookie на клиенте содержит сырой token, сервер проверяет hash.

## 7. Контент

- Источник кейсов: JSON-файлы `content/cases/*.json` (`backend/app/services/case_store.py`, `DATA_DIR = PROJECT_ROOT / "content" / "cases"`).
- Backend загружает кейсы через `json.loads` + `CaseDetail.model_validate(...)` и кэширует список в процессе (`@lru_cache(maxsize=1)`, `clear_case_cache()`).
- Публичная выдача кейса режет скрытые поля через `to_public()`/`CasePublic` (не отдаёт `fact_sheet`, `checklist`, `tutor_hints`, `red_flags` и т.п.) (`case_store.py`, `models/schemas.py`).
- В репозитории сейчас три кейса: `dentistry-syncope.json`, `nursing-chest-pain-01.json`, `pharmacy-prescription-error.json` (`content/cases/`).
- Demo-режим frontend (`VITE_DEMO_MODE=true`) не ходит в backend за кейсами/сессиями, а использует локальный mock-слой (`frontend/src/api/client.ts`, `frontend/src/api/demo.ts`).
- `scripts/sync_demo_content.mjs` читает `content/cases/*.json`, валидирует минимальную структуру, проецирует кейсы в публичную форму и пишет `frontend/src/api/generated-cases.json` (режим `--check` для CI/проверки синхронности).
- Дополнительно есть валидатор контента `scripts/validate_content.py` (проверяет JSON-кейсы по схеме/правилам проекта).

Старое утверждение о `content/` как о пакете backend-loader'а с rubric/checklists, подгружаемых отдельным backend-слоем, не соответствует текущему коду: фактическая загрузка — только JSON кейсов через `services/case_store.py`.

### 7.1. Слой 5 — «Автоматизация медицинской документации»

Исходный контент: `content/documentation/` (схема: `content/documentation/SCHEMA.md`, правила рабочего контура: `content/documentation/pipeline_rules.json`).
- `content/documentation/principles.json` — обзор/принципы (классы, слои, стек-кандидаты, профили, приоритеты, дорожная карта, роли, риски, метрики, FAQ, демонстрационный пайплайн).
- `content/documentation/forms/*.json` — каталог форм (справочник).
- `content/documentation/pipeline_rules.json` — единый rules-first источник для рабочего стола (поля записи, лимиты, 5 шаблонов, transforms, disclaimer, блок `chat` для чат-ассистента: заголовок/intro/rules_note, placeholder, `quick_prompts`, `unsupported_form_codes`, `catalog_note` с «ТРЕБУЕТ ПРОВЕРКИ»).

Поток данных (режим ВМ/backend):
- `файл/ручная запись` → `POST /api/documents/parse` (`backend/app/api/documents.py`) → `services/document_parser.py` (TXT/MD/CSV/JSON/DOCX/PDF-text best-effort, лимиты, без OCR) → предложения `suggested/matches/missing_required/warnings`.
- `сообщение чата` → `respondToChat` (`frontend/src/api/chatIntake.ts`, детерминированные правила, LOCAL ONLY) → `patch/merged/clearedFields` записи → при `action=generate` — `POST /api/documents/sets` через тот же `createDocumentSet` (тот же API, без новых маршрутов; сообщения чата не сохраняются, в комплект попадают только поля записи, источник новой генерации — текущий рабочий `source_kind`: `upload` только после явной загрузки файла в текущей сессии; после открытия сохранённого комплекта рабочий источник сбрасывается в `manual`, метаданные открытого комплекта не меняются — ADR-0014). Автогенерация блокируется при признаках ПДн (включая дату рождения), запросе формы вне каталога в том же сообщении, очистке полей или уже открытом комплекте; «сформируй» в том же блокирующем сообщении не обходит блок (нужно отдельное сообщение «сформируй» без ПДн/вне-каталожного кода или кнопка). Устаревшие ответы операций рабочего стола игнорируются, при `dirty` разрушительные действия (включая чат `reset`/`generate`) требуют подтверждения (ADR-0014).
- `POST/GET /api/documents/sets`, `GET/PATCH /api/documents/sets/{set_id}`, `POST /api/documents/sets/{set_id}/approve` → `services/document_rules.py` (нормализация записи, детерминированная генерация 5 форм по `pipeline_rules.json`, статусы `filled/requires_verification`) → `repositories/documents.py` → таблица `document_sets` (SQLite по умолчанию). `GET /api/documents/sets/{set_id}/export` → HTML с экранированием, дисклеймер, водяной знак статуса, блок подписи (7 маршрутов всего).

Поток данных (demo, `VITE_DEMO_MODE=true`):
- `frontend/src/api/client.ts` переключает documents-функции на `frontend/src/api/documentDemo.ts` + `frontend/src/api/documentEngine.ts` (тот же контракт правил/генерации/валидации/HTML-экспорта в браузере).
- Комплекты хранятся в localStorage (`praktikum.documentSets.v1`); разбор только TXT/MD/CSV/JSON; DOCX/PDF недоступны и направляют на VM/backend.
- Чат-ассистент использует тот же `frontend/src/api/chatIntake.ts`; в demo создание комплекта из чата идёт в localStorage, в режиме ВМ — тем же `POST /api/documents/sets`.
- `scripts/sync_demo_documentation.mjs` синхронизирует `pipeline_rules.json` → `frontend/src/api/generated-pipeline-rules.json` (и справочный `generated-documentation.json`).

Компоненты:
- Backend: `backend/app/api/documents.py`, `backend/app/models/documents.py`, `backend/app/repositories/documents.py`, `backend/app/services/document_rules.py`, `backend/app/services/document_parser.py`, `backend/app/db/models.py` (`DocumentSetRow`), `backend/migrations/versions/0002_document_sets.py`, подключение router в `backend/app/main.py` (protected: auth + CSRF).
- Frontend: `frontend/src/pages/Documentation.tsx` (оболочка-вкладки «Рабочий стол»/«Справочник»; обе панели остаются смонтированными, неактивная скрыта `hidden`), `DocumentationWorkspace.tsx/.css` (`.docws-*`, `.docws-chat*`), `documentWorkspaceGuards.ts` (pure-guard'ы запросов и provenance, ADR-0014), `DocumentationReference.tsx`, `frontend/src/components/ui/Modal.tsx` (модальное подтверждение потери `dirty`, опциональный `initialFocusRef`), `frontend/src/api/documentEngine.ts`, `frontend/src/api/documentDemo.ts`, `frontend/src/api/client.ts`, типы в `frontend/src/types.ts`.
- Справочный слой (ADR-0011) сохранён: `GET /api/documentation` (`services/documentation_store.py`, `models/documentation.py`, `api/documentation.py`) отдаёт обзор/каталог форм.
- Чат-ассистент рабочего стола (ADR-0013): `frontend/src/api/chatIntake.ts` (`respondToChat`, `chatWelcome`; локальный разбор без сети/LLM), `frontend/src/pages/DocumentationChat.tsx` (лог диалога, ввод, быстрые запросы; синхронный in-flight guard отправки), встроен в `DocumentationWorkspace.tsx` («Шаг 1. Источник записи»). Проверка — `node scripts/check_chat_intake.mjs` (142 проверки, 142/142 OK, без сети).
- Защита целостности рабочего стола (ADR-0014): `frontend/src/pages/documentWorkspaceGuards.ts` (`createRequestGuard` — latest-wins токены для списка/открытия/разбора; provenance-функции `sourceAfterOpenSet`/`sourceAfterFileUpload`/`normaliseGenerationSource`), синхронные in-flight guard'ы и привязка к `setId` в `DocumentationWorkspace.tsx`, подтверждение `dirty` через `Modal`, `beforeunload` и перехват кликов по внутренним ссылкам. Проверка — `node scripts/check_workspace_guards.mjs` (без сети), плюс сценарии D–F в `scripts/check_documents_workspace.mjs`.

| Модуль чат-ассистента | Назначение |
|---|---|
| `frontend/src/api/chatIntake.ts` | Детерминированный разбор свободного сообщения в `patch/merged/clearedFields` записи и ответы ассистента; нормализация падежей пациента и составных ролей специалиста; команды очистки полей/полного сброса; дата с 2-значным годом не применяется, дата рождения не переносится в возраст (ПДн-блок); усиленный детектор ПДн (цифры/телефон/паспорт/СНИЛС/ключевые слова) не извлекает идентификационные поля; «сформируй» не обходит ПДн/вне-каталожный блок в том же сообщении; отказ от автоподписи и клинических вопросов, формы вне каталога не выдумываются; `action: none/generate/example/reset`. |
| `frontend/src/pages/DocumentationChat.tsx` | UI чата: лог (`role="log"`, `aria-live`, `aria-busy`, `tabIndex={0}`, видимый `:focus-visible`, `#docws-chat-log`), ввод (`#docws-chat-input`, Enter/Shift+Enter), отправка (`#docws-chat-send`), сброс диалога (`#docws-chat-reset`), быстрые запросы (`#docws-chat-suggestions`). Фокус возвращается в ввод после busy/reset; pending без отдельного `role="status"`; автопрокрутка только у нижнего края/своё сообщение; при `disabled && !busy` — подсказка `#docws-chat-disabled-hint` (`role=note`, связана через `aria-describedby`). |
| `content/documentation/pipeline_rules.json` → блок `chat` | Тексты ассистента, быстрые запросы, `unsupported_form_codes`, `catalog_note`; синхронизируется в `frontend/src/api/generated-pipeline-rules.json`. |

Принципы/ограничения:
- Local only, без облачных LLM/OCR/API; локальная LLM не обязательна и в текущем MVP не подключена (провайдеры mock). Будущее подключение — только через `LLMProvider`/`.env`.
- Контент и генерация учебные: не медицинское изделие, не диагноз, не автоподпись. Человек проверяет, правит и подтверждает.
- Пустые/неоднозначные/фиксированные учебные значения помечаются `ТРЕБУЕТ ПРОВЕРКИ` (`requires_verification`); approve блокируется до явного подтверждения.
- OCR/сканы не подключены; PDF — только текстовый слой best-effort.
- Audit хранит только метаданные действий (без текста документов/ПДн); доступ к комплектам owner/admin, чужой/нет → 404.
- PII/реальные медданные в демо/тестах не используются; retention/backup — решение владельца (D10).

## 8. Аутентификация и роли

Кратко (детали — в `docs/SECURITY.md`):
- Auth: login/logout/me в `backend/app/api/auth.py`; пароль проверяется через `core/security.py`; auth-сессия хранится в БД (`auth_sessions`) как hash токена.
- Cookies: `praktikum_sid` (HttpOnly) и `praktikum_csrf` (не HttpOnly) выставляются при login (`api/auth.py`, настройки в `config.py`).
- CSRF: double-submit (`praktikum_csrf` cookie + `X-CSRF-Token`) для unsafe-методов, кроме login (`core/deps.py`, `api/auth.py`); frontend добавляет заголовок в `api/client.ts` и `auth/session.ts`.
- Роли: `student`, `teacher`, `methodist`, `admin` (`models/schemas.py`).
- Scope сессий: owner/admin/teacher-связь через `teacher_students`; чужие/недоступные сессии маскируются под `404` (`core/deps.py:get_owned_session`).
- Frontend: есть страница `/login` и auth API-клиент (`frontend/src/pages/Login.tsx`, `frontend/src/auth/session.ts`), но глобального route-guard/redirect в `frontend/src/App.tsx` нет (факт также отражён в `docs/P1_STATUS.md`).

## 9. API и интерфейсы (фактические)

Подключение роутеров (`backend/app/main.py`):

| Endpoint(ы) | Auth/CSRF | Назначение |
|---|---|---|
| `GET /api/health` | public | Состояние backend: `status` (`ok/degraded`), провайдеры/режим, `models_count`, `database`, `llm_status`, `vision_status` (DB check `SELECT 1` с таймаутом 1с). |
| `GET /api/models` | public | Реестр моделей (`services/model_registry.py`). |
| `GET /api/documentation` | public | Учебный контент Слоя 5 «Автоматизация медицинской документации» (`services/documentation_store.py`, `content/documentation/`). |
| `POST /api/documents/parse`, `POST/GET /api/documents/sets`, `GET/PATCH /api/documents/sets/{set_id}`, `POST /api/documents/sets/{set_id}/approve`, `GET /api/documents/sets/{set_id}/export` | protected (`get_current_user` + `verify_csrf`) | Рабочий стол документов (7 маршрутов): разбор файла, создание/список/чтение/правка комплекта, явное подтверждение человеком, HTML-экспорт. |
| `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` | login public; logout/me требуют auth; logout требует CSRF | Аутентификация и текущий пользователь. |
| `GET /api/cases`, `GET /api/cases/{case_id}` | protected (`get_current_user` + `verify_csrf`) | Список/карточка кейса (публичная проекция). |
| `POST /api/sessions/start`, `GET /api/sessions/{session_id}`, `POST /api/sessions/{session_id}/message`, `POST /api/sessions/{session_id}/action`, `POST /api/sessions/{session_id}/debrief` | protected + ownership check в handlers | Жизненный цикл учебной сессии и debrief. |
| `POST /api/vision/analyze` | protected (`get_current_user` + `verify_csrf`) | Учебный vision/VQA-анализ загруженного изображения (валидация типа/размера/вопроса, mock/real provider). |

Наблюдения по факту:
- WebSocket endpoint'ов в `backend/app` и `frontend/src` не найдено (поиск по `websocket/WebSocket`).
- Debrief — это endpoint сессии (`/sessions/{id}/debrief`), а не отдельный router.
- Ошибки auth/доступа используют `HTTPException` с кодами 401/403/404/409/422 по ситуации (см. `core/deps.py`, `api/auth.py`, `api/sessions.py`, `docs/SECURITY.md`).

## 10. Провайдеры и режимы MOCK/REAL

- LLM: интерфейс `providers/base.py`, mock `providers/mock.py`, выбор в `providers/factory.py` (`get_llm_provider` по `settings.llm_provider`).
- Vision: интерфейс `providers/vision_base.py`, mock `providers/vision_mock.py`, выбор в `providers/vision_factory.py`.
- Реестр моделей для UI/API: `services/model_registry.py`, endpoint `/api/models`.
- Конфигурация через env (`backend/app/config.py`): `llm_provider`, `vision_provider`, `database_url`, `frontend_origin`, cookie/auth параметры и др.

Факт о границе реализации: EmbeddingProvider/RAG в коде не реализованы; старый раздел архитектуры про embedding/RAG следует считать историческим планом, а не текущей реализацией.

## 11. Ограничения текущей реализации (по коду)

- Состояние сессии хранится в БД, но логика CaseEngine простая (без полноценной state machine из старого документа и без optimistic locking).
- `init_db()` использует `create_all`; Alembic миграция есть, но не применяется автоматически при старте.
- Audit пишет только безопасные метаданные/факты событий (без текста сообщений/паролей/токенов); coverage событий ограничен текущими handlers.
- Frontend auth есть, но route guard на стороне SPA не реализован.
- Rate limiting, MFA/SSO, production backup/retention automation, self-service управления пользователями — вне P1/не реализованы (см. `docs/SECURITY.md`, `docs/P1_STATUS.md`).
