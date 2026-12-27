# P1 Status — фактическое состояние

Дата фиксации: 2026-12-10.  
Основание: фактическая реализация в `backend/app/**`, `frontend/src/**`, `content/**`, `scripts/**`, `backend/tests/**`, контракты `docs/plan/P1_CONTRACT.md` и `docs/plan/P1_PLAN.md`. Тесты/сборки в этом отчёте **не запускались**.

## 1. Итог (сводная таблица)

| Блок | Статус | Чем доказано (код/тест/артефакт) |
|---|---|---|
| Персистентность (БД, модели, репозитории, миграции, хранение сессий) | Сделано (в рамках P1) | Код: `backend/app/db/base.py`, `backend/app/db/models.py`, `backend/app/db/session.py`, `backend/app/repositories/sessions.py`, `backend/app/repositories/users.py`, `backend/app/repositories/auth.py`, `backend/app/repositories/audit.py`, `backend/app/services/case_engine.py`, `backend/app/api/sessions.py`, `backend/migrations/versions/0001_initial.py`. Тесты: `backend/tests/test_persistence.py` (`test_session_survives_restart`, `test_messages_persist_in_order_and_seq_is_monotonic`, `test_action_is_idempotent_in_db_but_logged_in_messages`, `test_status_transitions_and_repeated_debrief_is_not_duplicated`, `test_debrief_returns_draft_score_report`, `test_start_session_with_missing_case_returns_404`), `backend/tests/conftest.py` (файловая SQLite БД на тест). |
| Аутентификация/авторизация (login/logout/me, cookie+CSRF, RBAC/scope) | Сделано (в рамках P1) | Код: `backend/app/core/security.py`, `backend/app/core/deps.py`, `backend/app/api/auth.py`, `backend/app/main.py`, `backend/app/models/schemas.py` (`LoginRequest`, `UserPublic`, `UserRole`), `frontend/src/auth/session.ts`, `frontend/src/pages/Login.tsx`, `frontend/src/api/client.ts` (`credentials: "include"`, `X-CSRF-Token`). Тесты: `backend/tests/test_auth.py` (6 тестов), `backend/tests/test_rbac.py` (6 тестов), `backend/tests/test_case_public.py::test_cases_require_authentication`, `backend/tests/test_case_engine.py::test_sessions_require_auth`. |
| Контент (канонические кейсы, валидация, sync demo, скрытие скрытых полей) | Сделано (в рамках P1) | Код/данные: `content/cases/nursing-chest-pain-01.json`, `content/cases/dentistry-syncope.json`, `content/cases/pharmacy-prescription-error.json`, `backend/app/services/case_store.py` (читает `PROJECT_ROOT/content/cases`, отдаёт `CasePublic`), `scripts/validate_content.py`, `scripts/sync_demo_content.mjs`, `frontend/src/api/generated-cases.json`, `frontend/src/api/demo.ts`. Тесты: `backend/tests/test_case_public.py` (проекция/скрытые поля/404/доступ к витальным и действиям в state). |
| Слой 5 — учебный рабочий стол документов (Слой 5) | Реализовано в коде (рабочий учебный контур, проверка при приёмке) | Контент: `content/documentation/pipeline_rules.json` + `principles.json` + `forms/*.json` (55 форм/6 файлов). Backend: `/api/documents/*` (parse/create/list/get/patch/approve/export), `document_sets` + миграция `0002_document_sets`, парсер файлов, детерминированный генератор 5 форм, подтверждение человеком, HTML-экспорт, audit. Frontend: `DocumentationWorkspace` + вкладки «Рабочий стол/Справочник», demo localStorage; справочник `GET /api/documentation` сохранён. Устойчивость UI (гонки/устаревшие ответы, подтверждение потери `dirty`-правок, provenance после открытия комплекта) — ADR-0014. Ограничения: учебный контур, не медицинское изделие, «ТРЕБУЕТ ПРОВЕРКИ», OCR/сканы не подключены, PDF текстовый слой best-effort, локальная LLM не подключена (mock), D10/контакты — за владельцем, реальные ПДн не вводить. |
| Вне P1 (rate limiting, MFA/SSO, группы/курсы, retention/backup, шифрование БД, self-service регистрация, UI администрирования, mypy) | Не входит в P1 | Явно зафиксировано как не входящее/не реализованное: `docs/plan/P1_CONTRACT.md` (разд. 2, 3.2, 3.3, 8), `docs/plan/P1_PLAN.md` (разд. 1, риски D1/D2/D10 и др.), `docs/SECURITY.md` (разд. 9), `docs/decisions/OPEN_DECISIONS.md`. В коде отдельных реализаций этих функций не обнаружено. |

## 2. Что реализовано (по блокам)

### 2.1. Персистентность

- ORM-модели P1 (SQLite/PostgreSQL-совместимые типы: `JSON`, `String`, `DateTime(timezone=True)`, без JSONB/Enum/SERIAL): `backend/app/db/models.py` (`UserRow`, `AuthSessionRow`, `SessionRow`, `SessionMessageRow` (`session_messages`), `SessionActionRow` (`session_actions`), `SessionRedFlagRow` (`session_red_flags`), `ScoreReportRow`, `AuditEventRow`, `TeacherStudentRow`).
- База/движок/сессии: `backend/app/db/base.py` (`Base`), `backend/app/db/session.py` (`get_engine`, `get_session_factory`, `get_db`, `init_db`, `dispose_engine`; для SQLite создаёт каталог файла, включает `PRAGMA foreign_keys=ON`, `expire_on_commit=False`).
- Миграция Alembic (начальная схема): `backend/migrations/env.py`, `backend/migrations/script.py.mako`, `backend/migrations/versions/0001_initial.py` (revision `0001_initial`, создаёт все таблицы/индексы P1). Конфиг: `backend/alembic.ini`.
- Репозитории: `backend/app/repositories/sessions.py` (`SessionRepository`: create/get/load/add_message/add_action/add_red_flag/update_status/save_score_report/get_score_report/list_by_user`; `SessionData`), `backend/app/repositories/users.py` (`UserRepository`: get/get_by_email/create/set_active/set_role/link_teacher_student/teacher_can_view`), `backend/app/repositories/auth.py` (`AuthSessionRepository`: create/get_active/revoke/revoke_all_for_user`), `backend/app/repositories/audit.py` (`AuditRepository.add`).
- Доменная логика сессии переведена на БД: `backend/app/services/case_engine.py` (`CaseEngine(db)` использует `SessionRepository`, пишет/читает сообщения, действия, red flags, статус, score report payload; время передаётся явно; `utcnow` через `datetime.now(UTC)`).
- API сессий использует БД и аудит: `backend/app/api/sessions.py` (DI: `get_db`, `get_current_user`, `get_owned_session`; вызовы `CaseEngine(db)`, `SessionRepository(db).save_score_report`, `AuditRepository(db).add`).
- Конфигурация БД: `backend/app/config.py` (`database_url` по умолчанию `sqlite+aiosqlite:///.../backend/data/praktikum.db`, `auth_session_ttl_hours`, cookie-настройки). Инициализация при старте: `backend/app/main.py` (`lifespan` вызывает `init_db()`, на shutdown — `dispose_engine()`).

### 2.2. Аутентификация и доступ

- Безопасность паролей/токенов: `backend/app/core/security.py` (`hash_password`/`verify_password` на `hashlib.scrypt`, формат `scrypt$n$r$p$salt$hash`, проверка параметров; `new_token`, `token_hash` SHA-256, `new_csrf_token`).
- Зависимости FastAPI: `backend/app/core/deps.py` (`get_current_user` по cookie `praktikum_sid` + hash в БД + проверка активности; `require_roles`; `get_owned_session` с правилами owner/admin/teacher через `teacher_can_view`, иначе 404; `verify_csrf` double-submit `praktikum_csrf` + `X-CSRF-Token` для небезопасных методов).
- Auth API: `backend/app/api/auth.py` (`POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`; установка/очистка cookie; единое сообщение об ошибке логина; dummy-hash для несуществующего пользователя; audit-события `auth.login.failure/success`, `auth.logout`).
- Подключение роутеров и защита: `backend/app/main.py` (публичные: `/api/health`, `/api/models`, `/api/auth/*`; защищённые `cases/sessions/vision` через `Depends(get_current_user), Depends(verify_csrf)`; CORS с `allow_credentials=True` и `frontend_origin`).
- Схемы: `backend/app/models/schemas.py` (`UserPublic`, `LoginRequest`, `UserRole`, `CasePublic` без скрытых полей, `SessionState` и др.).
- Аудит-сервис (утилита санитаризации meta): `backend/app/services/audit.py` (`safe_meta/_scrub`, константы типов событий) — есть в коде; фактическая запись в API выполняется через `app.repositories.audit.AuditRepository`.
- Frontend auth: `frontend/src/auth/session.ts` (`login/logout/fetchMe`, `credentials: "include"`, CSRF-заголовок из cookie `praktikum_csrf`), `frontend/src/pages/Login.tsx` (форма входа, обработка ошибки, demo-режим), `frontend/src/App.tsx` (route `/login`). API-клиент: `frontend/src/api/client.ts` (`credentials: "include"`, добавляет `X-CSRF-Token` для небезопасных методов, DEMO_MODE ветка).

### 2.3. Контент

- Канонические кейсы: `content/cases/nursing-chest-pain-01.json`, `content/cases/dentistry-syncope.json`, `content/cases/pharmacy-prescription-error.json` (во всех присутствует `"requires_verification": true`).
- Загрузка кейсов backend: `backend/app/services/case_store.py` (`DATA_DIR = PROJECT_ROOT / "content" / "cases"`, `load_cases/list_cases/get_case/to_public/get_public_case/clear_case_cache`; публичная проекция `CasePublic` не включает `fact_sheet`, `checklist`, `tutor_hints`, `red_flags`).
- Валидация контента: `scripts/validate_content.py` (читает `content/cases/*.json`, валидирует через `CaseDetail` + проверки обязательных полей/уникальности id/непустых строк/`max_points>=1`/vitals; exit 0/1/2).
- Синхронизация demo-контента: `scripts/sync_demo_content.mjs` (читает `content/cases/*.json`, проецирует в публичную структуру, пишет/проверяет `frontend/src/api/generated-cases.json`, режим `--check`).
- Сгенерированный demo-артефакт: `frontend/src/api/generated-cases.json`. Demo-слой: `frontend/src/api/demo.ts` (импортирует `generated-cases.json`, содержит локальную симуляцию диалога/скоринга/ред-флагов для demo-режима).

## 3. Чем доказано (проверки и команды)

> Числа прогонов/результаты не приводятся: проверки в рамках этого отчёта не запускались. Ожидаемый результат указан по смыслу команды/теста.

| Проверка | Команда | Ожидаемый результат | Статус прогона |
|---|---|---|---|
| Backend тесты (все) | `cd backend; .\.venv\Scripts\python.exe -m pytest -q` | Все тесты проходят (exit 0). | Не запускалось (запускается координатором). |
| Backend тесты P1 auth | `cd backend; .\.venv\Scripts\python.exe -m pytest -q tests/test_auth.py` | 6 тестов auth проходят. | Не запускалось (запускается координатором). |
| Backend тесты P1 RBAC/scope | `cd backend; .\.venv\Scripts\python.exe -m pytest -q tests/test_rbac.py` | 6 тестов RBAC/scope проходят. | Не запускалось (запускается координатором). |
| Backend тесты P1 persistence | `cd backend; .\.venv\Scripts\python.exe -m pytest -q tests/test_persistence.py` | 6 тестов persistence проходят. | Не запускалось (запускается координатором). |
| Линтер backend | `cd backend; .\.venv\Scripts\ruff.exe check app tests` | Нет ошибок линтера (exit 0). | Не запускалось (запускается координатором). |
| Валидация контента | `python scripts/validate_content.py` | `STATUS: PASS`, exit 0 (все `content/cases/*.json` валидны). | Не запускалось (запускается координатором). |
| Синхронизация demo-контента (проверка) | `node scripts/sync_demo_content.mjs --check` | `OK ... синхронен`, exit 0 (или MISMATCH с exit 1). | Не запускалось (запускается координатором). |
| TypeScript (frontend) | `cd frontend; npx tsc --noEmit` | 0 ошибок типизации (exit 0). | Не запускалось (запускается координатором). |

Точечные доказательства тестами (по именам): auth — `backend/tests/test_auth.py` (`test_login_success_sets_cookies_and_returns_user_public`, `test_login_wrong_password_returns_401_same_message_as_unknown_user`, `test_logout_revokes_session_and_rejects_stolen_cookie`, `test_me_requires_auth_and_returns_current_user_after_login`, `test_unsafe_method_without_csrf_header_is_rejected`, `test_failed_login_is_audited_without_password`, `test_protected_endpoint_requires_authentication`); RBAC — `backend/tests/test_rbac.py` (`test_student_cannot_read_foreign_session_returns_404`, `test_student_cannot_send_message_or_action_to_foreign_session`, `test_teacher_can_view_only_linked_student_session`, `test_methodist_cannot_access_student_sessions`, `test_admin_can_read_any_session`, `test_student_cannot_start_session_for_unknown_case`); persistence — `backend/tests/test_persistence.py` (`test_session_survives_restart`, `test_messages_persist_in_order_and_seq_is_monotonic`, `test_action_is_idempotent_in_db_but_logged_in_messages`, `test_status_transitions_and_repeated_debrief_is_not_duplicated`, `test_debrief_returns_draft_score_report`, `test_start_session_with_missing_case_returns_404`); скрытие контента — `backend/tests/test_case_public.py`.

## 4. Что осталось за пределами P1 (по факту)

- Rate limiting / защита от brute-force / lockout — нет реализации (подтверждено ограничением в `docs/SECURITY.md` разд. 9; в `backend/app/api/auth.py`/`core/deps.py` лимитов нет).
- MFA/SSO/внешний IdP — нет (`docs/SECURITY.md` разд. 9, `docs/decisions/OPEN_DECISIONS.md`).
- Группы/курсы/полноценная модель оргструктуры (только связь `teacher_students`) — нет (`backend/app/db/models.py::TeacherStudentRow`, `backend/app/repositories/users.py`).
- Retention/backup-политика и автоматизация — нет (`docs/SECURITY.md` разд. 7.4/9, `docs/decisions/OPEN_DECISIONS.md` D10).
- Шифрование БД на уровне приложения/TDE-управление — нет (`docs/SECURITY.md` разд. 9).
- Self-service регистрация / сброс пароля — нет (есть только login/logout/me; `docs/SECURITY.md` разд. 9).
- UI администрирования пользователей/ролей — нет (есть только страница логина `frontend/src/pages/Login.tsx`, маршрут в `frontend/src/App.tsx`; админ-API/экраны не реализованы).
- mypy как обязательный gate P1 — не зафиксирован как выполненный/не настроен в проверках P1 здесь (в P1-плане/контракте акцент на pytest/ruff/tsc/validate; `docs/plan/P1_PLAN.md`).

## 5. Что требует решения людей

- `docs/decisions/OPEN_DECISIONS.md` D10 (retention/backup): сроки хранения audit/session/backup, RPO/RTO, кто имеет право на экспорт/удаление — P1 не закрывает; по факту автоматизации нет (см. также `docs/SECURITY.md` разд. 7.4, `docs/plan/P1_PLAN.md` риск D10).
- `docs/decisions/OPEN_DECISIONS.md` D4 (приоритет/состав клинических кейсов): подтверждение, какие кейсы обязательны для демо/пилота; в репозитории есть 3 кейса (`content/cases/nursing-chest-pain-01.json`, `dentistry-syncope.json`, `pharmacy-prescription-error.json`).
- Подтверждение методистом предметного содержания и заглушек «ТРЕБУЕТ ПРОВЕРКИ» в `content/cases/dentistry-syncope.json` и `content/cases/pharmacy-prescription-error.json` (поля `tutor_hints` содержат явные маркеры `ТРЕБУЕТ ПРОВЕРКИ СПЕЦИАЛИСТОМ`; `requires_verification=true` в обоих файлах). Для `nursing-chest-pain-01.json` также установлен `requires_verification=true`, но текстовых маркеров «ТРЕБУЕТ ПРОВЕРКИ» в `tutor_hints` нет — предметное подтверждение всё равно требуется.
- Решения вне P1, но влияющие на следующий этап (зафиксированы в `docs/decisions/OPEN_DECISIONS.md`): D1 (PostgreSQL/production DB-профиль), D2 (CI/runner/установщик), D5/D6/D7/D8/D9/D11/D12.

## 6. Известные ограничения реализации

- SQLite по умолчанию для пилота/разработки: `backend/app/config.py` (`database_url` по умолчанию `sqlite+aiosqlite:///.../praktikum.db`); при этом модели/миграция написаны в переносимом стиле (см. `backend/app/db/models.py`, `backend/migrations/versions/0001_initial.py`).
- `state_schema_version` объявлен в модели/миграции, но не используется для ветвления/миграции состояния сессии в коде: поле есть в `backend/app/db/models.py::SessionRow` и в `backend/migrations/versions/0001_initial.py`, но чтение/проверка версии отсутствуют в `backend/app/services/case_engine.py` и `backend/app/repositories/sessions.py`.
- Отчёт дебрифа хранится как JSON без версии: `backend/app/db/models.py::ScoreReportRow.payload` (`JSON`, без поля версии схемы payload) и `backend/app/repositories/sessions.py::save_score_report/get_score_report` (upsert по `session_id`, payload как dict).
- Доступ teacher только через `teacher_students` (без групп/курсов): `backend/app/db/models.py::TeacherStudentRow`, `backend/app/repositories/users.py::teacher_can_view/link_teacher_student`, проверка в `backend/app/core/deps.py::get_owned_session`.
- `app/services/audit.py` содержит утилиту санитаризации/константы, но основные точки записи аудита используют `app/repositories/audit.py` напрямую (`backend/app/api/auth.py`, `backend/app/api/sessions.py`).
- Frontend содержит страницу логина (`frontend/src/pages/Login.tsx`) и auth-клиент (`frontend/src/auth/session.ts`), но в `frontend/src/App.tsx` нет глобального guard/redirect на `/login` (маршрут `/login` есть; защищённость фактически обеспечивается backend 401/403/CSRF).
- `init_db()` вызывает `Base.metadata.create_all` (`backend/app/db/session.py`) — это удобно для тестов/локального старта, но миграции Alembic также существуют (`backend/migrations/versions/0001_initial.py`); стратегия применения миграций в окружении должна быть согласована отдельно.

## 7. Как проверить руками (локально)

Ниже — минимальный ручной сценарий (PowerShell), согласованный с P1-контрактом. Перед запуском убедиться, что `.env`/настройки указывают на тестируемую БД и `frontend_origin`.

1. Поднять backend (в отдельном терминале):
   - `cd backend`
   - `.\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000`
2. Создать пользователя (однократно) через Python-скрипт/REPL с использованием сервисного кода (без SQL-однострочника с кавычками):
   - использовать `get_session_factory()` из `backend/app/db/session.py`, `UserRepository.create()` из `backend/app/repositories/users.py`, `hash_password()` из `backend/app/core/security.py`;
   - пример роли: `student`, email `student@example.org`, пароль `Test-passw0rd!` (как в `backend/tests/conftest.py`).
3. Войти через API (проверка cookie/CSRF):
   - `POST /api/auth/login` с JSON `{ "email": "student@example.org", "password": "Test-passw0rd!" }` (см. `backend/app/api/auth.py`), убедиться, что установлены cookie `praktikum_sid` и `praktikum_csrf`.
   - `GET /api/auth/me` с cookie-сессией должен вернуть пользователя.
4. Пройти сессию (минимум): `POST /api/sessions/start` (`{"case_id":"nursing-chest-pain-01"}`), затем `POST /api/sessions/{id}/message`, `POST /api/sessions/{id}/action`, `POST /api/sessions/{id}/debrief` (нужны cookie + заголовок `X-CSRF-Token` = значение `praktikum_csrf`).
5. Перезапустить backend (остановить uvicorn и запустить снова) и убедиться, что сессия на месте:
   - `GET /api/sessions/{id}` с той же auth-cookie должен вернуть состояние с историей сообщений/действий (доказательство persistence в БД, а не в памяти процесса).
6. Проверить негативные кейсы (опционально): запрос без cookie -> 401; POST без `X-CSRF-Token` -> 403; доступ к чужой сессии другим student -> 404 (см. `backend/app/core/deps.py`, тесты `backend/tests/test_auth.py`, `backend/tests/test_rbac.py`).

### 7.1. Скрипты запуска/остановки (факт, волна 4)

- В репозитории есть скрипты `scripts/install.ps1`, `scripts/start.ps1`, `scripts/health.ps1`, `scripts/stop.ps1` и канонический CLI `scripts/create_user.py` (обёртка совместимости: `backend/scripts/create_user.py`).
- Проверено в этой волне: синтаксис PowerShell (`Parser::ParseFile`) для всех `.ps1`, `stop.ps1 -WhatIf` (dry-run, без остановки процессов), точечные pytest-тесты `backend/tests/test_ops_scripts.py` на временной SQLite-БД вне репозитория, `ruff check` для `scripts/create_user.py`, `backend/scripts/create_user.py`, `backend/tests/test_ops_scripts.py`.
- Не проверялось в этой волне: реальный `install/start/health/stop` на чистой машине, реальный запуск сервисов, права ExecutionPolicy/антивирус/прокси.
- Границы: `stop.ps1` останавливает только процессы проекта (PID-файлы `.run/` и/или порты 8000/5173 с проверкой командной строки); preview/E2E порты 4194/4173 не трогаются; данные не удаляются.
- Подробности и команды: `docs/OPERATIONS.md`.

## 8. Слой 5 — учебный модуль «Автоматизация медицинской документации» (поверх P1)

> Статус зафиксирован по факту кода/контента (без заявлений о прохождении CI или публикации). Финальный прогон проверок — при приёмке.

### 8.1. Что реализовано

- **Контент (канонический источник):** `content/documentation/SCHEMA.md`, `content/documentation/principles.json`, `content/documentation/forms/*.json` (6 файлов: стационар, амбулатория/ВЛО, диспансеризация/ОМС/прививки, скорая/СМП/статистика, журналы, `supplementary.json`; всего 55 форм в каталоге, классы A=10, B=20, C=25). В `supplementary.json` добавлены 4 ранее отсутствующие учебные карточки (носитель РМИС, метаданные подтверждены): `form-031-u` / 031/у «Медицинская карта амбулаторного пациента», `journal-pregnant` «Журнал беременных», `journal-home-births` «Журнал родов на дому», `report-35` / ф.35 «Сведения о больных-регистрах (форма № 35)».
- **Правила рабочего контура:** `content/documentation/pipeline_rules.json` (schema_version 1, disclaimer, limits, `record_fields`, 5 templates, transforms) — единый источник для backend и demo/frontend.
- **Backend:** защищённые endpoints `/api/documents/*` (`parse/create/list/get/patch/approve/export`) в `backend/app/api/documents.py` (router подключён в `backend/app/main.py` с `get_current_user` + `verify_csrf`), схемы `backend/app/models/documents.py`, репозиторий `backend/app/repositories/documents.py`, сервисы `backend/app/services/document_rules.py` и `backend/app/services/document_parser.py`, ORM `DocumentSetRow` в `backend/app/db/models.py`, миграция `backend/migrations/versions/0002_document_sets.py` (`down_revision 0001_initial`). Справочный endpoint `GET /api/documentation` сохранён.
- **Demo-проекция:** `frontend/src/api/generated-documentation.json` (справочник) + `frontend/src/api/generated-pipeline-rules.json` (правила), синхронизация `scripts/sync_demo_documentation.mjs --check`.
- **Frontend:** страница `/documentation` (`frontend/src/pages/Documentation.tsx`, вкладки tablist, lazy в `App.tsx`) — «Рабочий стол» по умолчанию (`DocumentationWorkspace.tsx/.css`) + «Справочник» (`DocumentationReference.tsx`); промо `#documentation-promo`; пункт «Документация» в навигации. Клиент: `frontend/src/api/client.ts`, `frontend/src/api/documentDemo.ts` (localStorage), `frontend/src/api/documentEngine.ts`.
- **Валидация контента:** `scripts/validate_documentation.py`.

### 8.2. Ограничения и границы (обязательно)

- Учебная симуляция, **не медицинское изделие**; ИИ/система не ставит диагнозы и не выдаёт готовый медицинский документ.
- Номера приказов/форм, составы реквизитов, шаблоны и подлинные фрагменты — **«ТРЕБУЕТ ПРОВЕРКИ»** (сверка по первоисточникам). В контенте используются учебные названия/метаданные вместо фактов издания.
- Рабочий стол детерминированный (rules-first): пустые/неоднозначные/фиксированные учебные значения помечаются `ТРЕБУЕТ ПРОВЕРКИ`; автоподпись запрещена, подтверждение — только человеком.
- OCR/сканы не подключены; PDF поддерживается только как текстовый слой (best-effort).
- Локальная LLM не подключена в MVP (провайдеры mock). Будущее подключение — только через `LLMProvider`/`.env`, без облачных API.
- Retention/backup (D10) и названия контактов/регламенты — решения владельца (для реализации слоя 5 автоматизации нет).
- ПДн/реальные медицинские данные в демо/тестах не использовать; demo хранит комплекты в localStorage браузера.

### 8.3. Проверки (статус)

- Локальные проверки по факту реализации выполнялись (backend pytest/ruff/mypy strict, frontend `tsc --noEmit`, сборка, `check_landing.mjs`, валидация/синхронизация контента). Точные числа прогонов в этой сессии не фиксируются: финальный прогон — при приёмке.
