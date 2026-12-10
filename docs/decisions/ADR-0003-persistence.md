# ADR-0003: Персистентность сессий и данных (pilot)

- **Статус:** принято и реализовано в P1 (2026-12-10); решение принимал координатор в рамках P1, требует подтверждения владельцем проекта.
- **Дата предложения:** 2026-12-10. **Дата фактической реализации:** 2026-12-10.
- **Авторы:** субагент (документ подготовлен по задаче ADR-0003 PERSISTENCE); фактическая реализация — команда P1.
- **Область:** `backend/app/db/*`, `backend/app/repositories/*`, `backend/migrations/*`, `backend/alembic.ini`, `backend/app/services/case_engine.py`, `backend/app/services/case_store.py`, `backend/app/config.py`.
- **Связанные документы:** ТЗ «ПрактикУМ+ 2.0» §4 (контракты), §5 (модель данных и персистентность), §6 (безопасность/аудит), §13–§14 (задачи/quality gates); `docs/audit/BASELINE_AUDIT.md`; `docs/INFRASTRUCTURE.md`; `.env.example`; `docs/plan/P1_CONTRACT.md`.
- **Примечание по входным документам:** файлы `docs/decisions/ADR-0001-project-baseline.md` и `docs/decisions/OPEN_DECISIONS.md`, указанные в задаче, в репозитории на момент подготовки ADR не найдены (каталог `docs/decisions/` был пустым). Решение опирается на фактический код и ТЗ.

## Что реализовано фактически (P1, 2026-12-10)

Реализовано (принято в рамках P1, требует подтверждения владельцем):

- **Хранилище пилота:** SQLite через SQLAlchemy 2.x async + `aiosqlite` (`backend/app/db/session.py`, `backend/pyproject.toml`). Конфигурация `DATABASE_URL` читается настройками (`backend/app/config.py`, `.env.example`).
- **Миграции:** Alembic настроен, есть начальная миграция `backend/migrations/versions/0001_initial.py` (`backend/alembic.ini`, `backend/migrations/env.py`). Для тестов/первого запуска предусмотрен `init_db()` (`create_all`).
- **Схема БД (минимум P1, по контракту):** `users`, `auth_sessions`, `sessions`, `session_messages`, `session_actions`, `session_red_flags`, `score_reports`, `audit_events`, `teacher_students` — `backend/app/db/models.py`. Типы переносимые (JSON, String, DateTime timezone).
- **Репозитории:** `SessionRepository` (create/get/load/add_message/add_action/add_red_flag/update_status/save_score_report/get_score_report/list_by_user), `UserRepository`, `AuthSessionRepository`, `AuditRepository` — `backend/app/repositories/*.py`.
- **Персистентность учебных сессий:** сессии/сообщения/действия/red flags/score report сохраняются в БД и переживают перезапуск (критерий P1 из `docs/plan/P1_CONTRACT.md`).

Отклонения от первоначального предложения ADR-0003:

- **Схема проще, чем предложенная в ADR:** фактическая схема следует `docs/plan/P1_CONTRACT.md`, а не полной матрице ADR. В частности: `session_messages`/`session_actions`/`session_red_flags` вместо `messages`/`actions`; `score_reports` хранит `payload` JSON (unique по `session_id`) без `attempt_no/model_id/config_version`; нет `case_version`, `last_event_seq`, `content_packs/content_items/attributions` в БД; `users` содержит `email/display_name` (в ADR — `login`).
- **Идемпотентность/optimistic locking:** поле `sessions.version` и `state_schema_version` есть в схеме (`backend/app/db/models.py`), но в `SessionRepository` нет проверки ожидаемой версии/`Idempotency-Key` для message/action; это остаётся открытым вопросом (см. OPEN_DECISIONS / риски).
- **Audit events:** таблица и репозиторий есть, но состав событий уже предложенной матрицы ADR; фактически подтверждены auth login/logout события (см. ADR-0002).
- **PostgreSQL:** путь масштабирования сохранён на уровне переносимых типов/SQLAlchemy, но отдельный прогон/нагрузочный профиль PostgreSQL в P1 не подтверждён.

## 1. Контекст (факт по коду)

### 1.1. Текущее состояние хранения

- Состояние сессий хранится **только в памяти процесса**. `CaseEngine` держит `self._sessions: dict[str, SessionRecord]` под `threading.Lock` (`backend/app/services/case_engine.py`, `SessionRecord`, `CaseEngine.__init__`, `_get_record`, `start_session`).
- Движок оформлен как процессный singleton: `_engine = CaseEngine()`, `get_engine()`, `reset_engine()` (`case_engine.py`). `reset_engine()` используется тестами.
- При перезапуске backend/процесса все сессии, сообщения, действия, red flags и статус debrief теряются. Механизма восстановления нет.
- API сессий (`backend/app/api/sessions.py`) работает только через in-memory engine и stateless provider factory; идентификатора пользователя/владельца не принимает и не проверяет.
- Debrief (`POST /api/sessions/{session_id}/debrief`) возвращает `ScoreReport` как вычисляемый результат (`services/scoring.py`), но не сохраняет его.
- Кейсы загружаются из JSON в `backend/app/data/*.json` через `case_store.load_cases()` с `@lru_cache` (`backend/app/services/case_store.py`). Editorial-контент в `content/cases/*.json` имеет другую схему и runtime backend его не читает (зафиксировано в `docs/audit/BASELINE_AUDIT.md`).

### 1.2. Что отсутствует

- Нет БД, ORM-моделей, репозиториев, миграций, `alembic/`, `db/` (проверено по дереву `backend/app` и поиску `sqlalchemy|create_engine|SessionLocal|alembic` — совпадений в коде приложения нет).
- Нет владельца сессии (`user_id`/`owner_id`), нет RBAC/scope-проверки доступа к сессии.
- Нет истории/журнала доменных событий как персистентной сущности (есть только список сообщений/действий в памяти в рамках объекта сессии).
- Нет audit log.
- Нет хранения score/debrief drafts/reviews.
- Нет версионирования схемы состояния сессии (`state_schema_version` отсутствует в `SessionState`).

### 1.3. Зависимости и конфигурация

- В `backend/pyproject.toml` уже есть зависимости `sqlalchemy>=2.0.30` и `aiosqlite>=0.20.0` (плюс `pydantic`, `pydantic-settings`, `fastapi`, `httpx`).
- В `.env.example` уже задан `DATABASE_URL=sqlite+aiosqlite:///./praktikum.db` и `SECRET_KEY=change-me-in-production`.
- В `backend/app/config.py` `DATABASE_URL`/`SECRET_KEY` **не читаются** (Settings содержит только `app_name`, `llm_provider`, `vision_provider`, `frontend_origin`, `debug`, `app_edition`, `clinic_feature_enabled`). Это конфигурационный дрейф, который нужно закрыть в реализации persistence/auth (предложение, требует утверждения).
- Runtime сейчас фактически не использует SQLAlchemy/aiosqlite: зависимости присутствуют, код подключения/моделей отсутствует.

### 1.4. Ограничения продукта/ТЗ, влияющие на решение

- Local-only, без облачных LLM/embedding-вызовов (AGENTS.md, ТЗ §1/§6).
- Публичные DTO не должны утекать скрытые поля кейса (`fact_sheet`, `checklist`, `tutor_hints`, скрытые `red_flags` и т.п.) — ТЗ §4.1.
- AI outputs/scoring provisional; утверждение — действие авторизованного пользователя с audit event — ТЗ §4.2/§4.4/§6.3.
- ТЗ §5.2 требует Repository interface, `InMemorySessionRepository`, `SqlSessionRepository`, `db/session.py`, `db/models.py`, Alembic migrations, owner + versioned case, optimistic/version control, атомарность, восстановление, миграцию старого `state_json`.
- ТЗ §5.3: пилот по умолчанию может использовать SQLite, если это не противоречит реальному числу одновременных пользователей; для PostgreSQL должны быть совместимы Repository interface, миграции и тесты. Самостоятельно объявлять SQLite пригодной для промышленной многопользовательской нагрузки нельзя.

## 2. Решение (предложение, требует утверждения)

### 2.1. Выбранное хранилище

**Для пилота (on-prem, одна машина, ограниченная админ-нагрузка): SQLite + SQLAlchemy 2.x async + Alembic.**

- Драйвер/URL: `sqlite+aiosqlite:///...` (уже зафиксирован в `.env.example`).
- ORM/доступ: SQLAlchemy 2.x async (`AsyncEngine`, `async_sessionmaker`, async ORM/mapped models) — совместимо с уже объявленными зависимостями.
- Миграции: Alembic (async template/config), версия схемы БД хранится стандартно Alembic.

**PostgreSQL — целевой путь масштабирования без смены ORM** (требует утверждения профиля эксплуатации):

- тот же доменный слой и Repository interface;
- те же модели SQLAlchemy (с ограничениями переносимости, см. §3.4);
- те же миграции Alembic (с проверкой на PostgreSQL в CI/нагрузочном контуре);
- переключение только конфигурацией `DATABASE_URL` (`postgresql+asyncpg://...` или согласованный драйвер) без ветвлений бизнес-логики по типу БД.

### 2.2. Обоснование

| Критерий | SQLite (пилот) | PostgreSQL (масштабирование) |
|---|---|---|
| Развёртывание | Один файл БД, нет отдельного сервиса, минимум администрирования | Отдельный сервис/узел, backup/реплика/мониторинг (см. `docs/INFRASTRUCTURE.md`) |
| Соответствие on-prem/local-only | Полностью локально, без внешних зависимостей | Локально, но сложнее эксплуатация |
| Стоимость входа | Низкая (подходит для пилота колледжа/одной машины) | Выше, оправдана при нескольких преподавателях/группах и высокой конкуренции |
| Конкурентная запись | Ограничена (один writer на БД; WAL улучшает read/write, но не даёт параллельную запись) | Нормальная MVCC-конкурентность для нескольких пользователей |
| Переносимость | Базовый контур | Целевой контур; совместимость обеспечивается SQLAlchemy/Alembic |

Решение соответствует ТЗ §5.3: SQLite допускается как pilot default при подтверждённой нагрузке; PostgreSQL не исключается и не требует смены ORM.

### 2.3. Границы решения

В рамках ADR-0003 (persistence foundation, предложение):
- ввести DB/repository слой и персистентные сессии/события/аудит/контент-метаданные;
- не переписывать доменную логику кейса в «магическую» ORM-модель;
- не вводить auth/RBAC реализацию целиком (это зависимость T0.2/TЗ §6), но заложить поля владельца/ссылки в схеме так, чтобы не делать ломкую миграцию позже.

## 3. Схема данных (минимальная, требует утверждения)

Ниже — минимальная схема для persistence foundation. Таблицы создаются только под реальные use cases из ТЗ §5.1/§5.2 и текущего runtime.

Общие правила (предложение):
- первичные ключи: `TEXT` UUID (хранится как строка UUID) для сущностей, которые могут создаваться распределённо/в API; для высокочастотных журналов допустим integer PK + UUID при необходимости (решить при реализации, требует утверждения).
- время: `created_at`, `updated_at` — UTC `DateTime(timezone=True)` (в SQLite хранится аффинно, но API/код работает в UTC).
- `JSON` — только переносимый SQLAlchemy JSON (не PostgreSQL-only JSONB).
- без PostgreSQL enum/native types, без `SERIAL/BIGSERIAL`, без `ALTER COLUMN`-зависимых миграций без batch-режима (см. §3.4).
- soft-delete не вводить по умолчанию; удаление/ретеншен — явной политикой (§7).

### 3.1. `users` (минимум для owner/FK; полная auth-реализация — T0.2)

| Поле | Тип | NULL | Ограничения / индекс | Назначение |
|---|---|---:|---|---|
| `id` | UUID (TEXT) | no | PK | Идентификатор пользователя |
| `login` | VARCHAR(128) | no | UNIQUE, INDEX | Учебный login (нормализованный) |
| `password_hash` | VARCHAR(512) | no | — | Хэш пароля (Argon2id/bcrypt по ADR auth; не plaintext) |
| `role` | VARCHAR(32) | no | CHECK/enum на уровне app (`student`,`teacher`,`methodist`,`admin`) | Роль RBAC |
| `is_active` | BOOLEAN | no | INDEX | Отключение доступа |
| `created_at` | DATETIME TZ | no | — | Создание |
| `updated_at` | DATETIME TZ | no | — | Обновление |

FK: нет. Индексы: `uq_users_login`, `ix_users_role_active`.

Примечание: таблица нужна для безопасного `owner_id` в сессиях и actor в аудите. Если T0.2 ещё не реализован, допускается технический bootstrap-пользователь/seed только в dev/test (требует утверждения, не для production).

### 3.2. `sessions`

| Поле | Тип | NULL | Ограничения / индекс | Назначение |
|---|---|---:|---|---|
| `id` | UUID (TEXT) | no | PK (= `session_id` API) | Идентификатор сессии |
| `owner_user_id` | UUID (TEXT) | no | FK `users.id`, INDEX | Владелец сессии (обязательный scope) |
| `case_id` | VARCHAR(128) | no | INDEX | Идентификатор кейса |
| `case_version` | VARCHAR(64) | yes (pilot) / no (после T0.3) | INDEX | Опубликованная версия кейса; до case-versioning фиксировать как `NULL`/`legacy` по решению |
| `status` | VARCHAR(32) | no | INDEX | `briefing`/`active`/`debrief` (совместимо с текущим `SessionStatus`) |
| `state_schema_version` | INTEGER | no | default/current | Версия формата сериализованного состояния |
| `version` | INTEGER | no | default 1 | Optimistic concurrency token |
| `started_at` | DATETIME TZ | no | — | Время старта |
| `updated_at` | DATETIME TZ | no | INDEX | Последнее обновление |
| `completed_at` | DATETIME TZ | yes | INDEX | Время завершения/debrief/архивации |
| `state_json` | JSON | no | — | Минимальный сериализованный снимок состояния, нужный для восстановления (см. §3.5) |
| `last_event_seq` | INTEGER | no | default 0 | Последовательность событий внутри сессии (для идемпотентности/аудита) |

FK: `owner_user_id -> users.id` (RESTRICT, не cascade delete пользователя с тихой потерей данных; поведение требует утверждения).  
Индексы: `ix_sessions_owner_updated(owner_user_id, updated_at desc)`, `ix_sessions_case_id`, `ix_sessions_status_updated`.

### 3.3. `messages`

| Поле | Тип | NULL | Ограничения / индекс | Назначение |
|---|---|---:|---|---|
| `id` | UUID (TEXT) | no | PK | Идентификатор сообщения |
| `session_id` | UUID (TEXT) | no | FK `sessions.id` ON DELETE CASCADE, INDEX | Сессия |
| `seq` | INTEGER | no | UNIQUE (`session_id`,`seq`) | Порядок сообщения в сессии |
| `role` | VARCHAR(32) | no | — | `student`/`patient`/`tutor`/`system`/`examiner` |
| `content` | TEXT | no | — | Текст сообщения (учебный диалог) |
| `created_at` | DATETIME TZ | no | INDEX | Время фиксации |
| `idempotency_key` | VARCHAR(128) | yes | UNIQUE (`session_id`,`idempotency_key`) where not null | Защита от повторной отправки (см. §6) |

Ограничение: размер `content` лимитировать на API (требует утверждения; измерить реальные сценарии).

### 3.4. `actions`

Журнал доменных действий студента (не HTTP-аудит).

| Поле | Тип | NULL | Ограничения / индекс | Назначение |
|---|---|---:|---|---|
| `id` | UUID (TEXT) | no | PK | Идентификатор записи |
| `session_id` | UUID (TEXT) | no | FK `sessions.id` ON DELETE CASCADE, INDEX | Сессия |
| `seq` | INTEGER | no | UNIQUE (`session_id`,`seq`) | Порядок события/действия |
| `action_id` | VARCHAR(128) | no | INDEX | ID действия из кейса |
| `label` | VARCHAR(255) | no | — | Метка действия на момент выполнения |
| `note` | TEXT | yes | — | Необязательный комментарий студента (учебный) |
| `performed_at` | DATETIME TZ | no | — | Время выполнения |
| `idempotency_key` | VARCHAR(128) | yes | UNIQUE (`session_id`,`idempotency_key`) where not null | Защита от повторного POST action |

Примечание: текущее поведение движка дедуплицирует действие по `action_id` в пределах сессии (`already` в `case_engine.post_action`). При переходе на БД это правило нужно сохранить явно (уникальность `session_id+action_id` или эквивалентная бизнес-проверка) — требует утверждения, т.к. влияет на UX.

### 3.5. `score_reports`

| Поле | Тип | NULL | Ограничения / индекс | Назначение |
|---|---|---:|---|---|
| `id` | UUID (TEXT) | no | PK | Идентификатор отчёта |
| `session_id` | UUID (TEXT) | no | FK `sessions.id` ON DELETE CASCADE, INDEX | Сессия |
| `attempt_no` | INTEGER | no | UNIQUE (`session_id`,`attempt_no`) | Номер генерации отчёта в сессии |
| `case_id` | VARCHAR(128) | no | — | Снимок case_id |
| `total_points` | INTEGER | no | — | Набранные баллы |
| `max_points` | INTEGER | no | — | Максимум |
| `draft` | BOOLEAN | no | default true | Всегда true для AI/авто-скоринга (ТЗ §4.2) |
| `draft_notice` | TEXT | no | — | Дисклеймер черновика |
| `summary` | TEXT | no | — | Краткий итог |
| `items_json` | JSON | no | — | Структурированные критерии/points/passed/comment |
| `generated_at` | DATETIME TZ | no | INDEX | Время генерации |
| `model_id` | VARCHAR(128) | yes | — | ID модели/провайдера, если применимо |
| `config_version` | VARCHAR(128) | yes | — | Версия конфигурации/алгоритма скоринга |

Ограничение: `score_reports` хранит учебный черновик; финальное утверждение преподавателем — отдельная сущность/событие (`debrief_reviews` по ТЗ §5.1) вне минимального MVP persistence, но связь должна быть предусмотрена (требует утверждения).

### 3.6. `audit_events`

| Поле | Тип | NULL | Ограничения / индекс | Назначение |
|---|---|---:|---|---|
| `id` | UUID (TEXT) | no | PK | Идентификатор события |
| `actor_user_id` | UUID (TEXT) | yes | FK `users.id` SET NULL, INDEX | Кто совершил действие (null для system/bootstrap) |
| `action` | VARCHAR(128) | no | INDEX | Код действия (`session.start`, `session.message`, `session.action`, `session.debrief`, `auth.login` и т.д.) |
| `resource_type` | VARCHAR(64) | no | INDEX | Тип ресурса (`session`, `case`, `user`, `content_pack`...) |
| `resource_id` | VARCHAR(128) | yes | INDEX | ID ресурса |
| `outcome` | VARCHAR(32) | no | INDEX | `success`/`failure`/`denied` |
| `correlation_id` | VARCHAR(128) | yes | INDEX | Request/correlation ID |
| `occurred_at` | DATETIME TZ | no | INDEX | Время события |
| `meta_json` | JSON | yes | — | Только безопасные атрибуты (см. §4) |

Составные индексы: `ix_audit_occurred_at`, `ix_audit_actor_time(actor_user_id, occurred_at)`, `ix_audit_resource(resource_type, resource_id)`.

### 3.7. `content_packs`

| Поле | Тип | NULL | Ограничения / индекс | Назначение |
|---|---|---:|---|---|
| `id` | UUID (TEXT) | no | PK | Идентификатор пакета |
| `pack_key` | VARCHAR(128) | no | UNIQUE | Стабильный ключ пакета |
| `title` | VARCHAR(255) | no | — | Название |
| `version` | VARCHAR(64) | no | — | Версия пакета |
| `status` | VARCHAR(32) | no | INDEX | `draft`/`review`/`approved`/`published`/`archived` |
| `source` | TEXT | yes | — | Происхождение/источник (без секретов) |
| `license_id` | UUID (TEXT) | yes | FK `attributions.id` или отдельная ссылка (требует уточнения схемы) | Связь с атрибуцией/лицензией |
| `manifest_json` | JSON | no | — | Манифест пакета (пути/хэши/метаданные) |
| `created_at` | DATETIME TZ | no | — | Создание |
| `published_at` | DATETIME TZ | yes | — | Публикация |

Уникальность: `UNIQUE(pack_key, version)` (предложение).

### 3.8. `content_items`

| Поле | Тип | NULL | Ограничения / индекс | Назначение |
|---|---|---:|---|---|
| `id` | UUID (TEXT) | no | PK | Идентификатор элемента |
| `pack_id` | UUID (TEXT) | no | FK `content_packs.id` ON DELETE RESTRICT, INDEX | Пакет |
| `item_key` | VARCHAR(128) | no | — | Ключ внутри пакета (`case_id`, `checklist_id` и т.п.) |
| `item_type` | VARCHAR(32) | no | INDEX | `case`, `checklist`, `rubric`, `asset_meta` и т.д. |
| `schema_version` | INTEGER | no | — | Версия схемы элемента |
| `status` | VARCHAR(32) | no | INDEX | Статус review/publish |
| `payload_json` | JSON | yes | — | Структурированный payload **только для не-чувствительного учебного контента** (см. §4) |
| `content_hash` | VARCHAR(128) | yes | INDEX | Хэш канонического содержимого |
| `created_at` | DATETIME TZ | no | — | Создание |

Уникальность: `UNIQUE(pack_id, item_type, item_key, schema_version)` (предложение).

### 3.9. `attributions`

| Поле | Тип | NULL | Ограничения / индекс | Назначение |
|---|---|---:|---|---|
| `id` | UUID (TEXT) | no | PK | Идентификатор записи |
| `scope_type` | VARCHAR(32) | no | INDEX | `content_pack`, `asset`, `model`, `dataset` |
| `scope_id` | VARCHAR(128) | no | INDEX | ID объекта |
| `source_name` | VARCHAR(255) | no | — | Источник |
| `source_url` | TEXT | yes | — | URL источника (если публичный) |
| `license_name` | VARCHAR(128) | no | — | Лицензия |
| `license_note` | TEXT | yes | — | Условия/ограничения |
| `attribution_text` | TEXT | yes | — | Текст атрибуции |
| `review_status` | VARCHAR(32) | no | INDEX | `pending`/`reviewed`/`approved`/`rejected` |
| `reviewed_by` | UUID (TEXT) | yes | FK `users.id` SET NULL | Кто проверил |
| `reviewed_at` | DATETIME TZ | yes | — | Когда проверено |
| `created_at` | DATETIME TZ | no | — | Создание |

Примечание: это минимальный реестр атрибуций для T0.4/TЗ §12; детальная модель review records может быть расширена отдельным ADR (требует утверждения).

### 3.10. Что осознанно НЕ включаем в эту минимальную схему

Не создавать «на будущее» без use case (ТЗ §5.1): `groups/courses/enrollments`, `case_assignments`, `debrief_reviews` как отдельная таблица, `model_runs` с полными prompt/response, RAG/vector tables, DICOM/file blob tables. Для них — отдельные ADR/миграции после согласования контракта.

## 4. Что НЕ кладём в БД (запрет/ограничение)

| Данные | Кладём в БД? | Почему | Допустимая альтернатива |
|---|---|---|---|
| Пароли в открытом виде, JWT, refresh tokens в plaintext | **Нет** | Секреты/учётные данные; компрометация БД = компрометация аккаунтов | Только `password_hash`; токены — по стратегии auth ADR (хэш/ротация/revocation) |
| ПДн/реальные персональные данные студентов сверх минимального учебного идентификатора | **Нет по умолчанию** | ТЗ §6.4: учебный идентификатор может быть ПДн; минимизация данных | Отдельное решение по составу ПДн, правовому основанию, срокам, доступам (требует утверждения) |
| Реальные клинические данные/ПДн пациентов | **Нет** | Продукт учебный; реальные данные запрещены в демо/контенте; риск утечки | Только синтетические/обезличенные учебные данные после ревью |
| Содержимое загружаемых документов/изображений (сырые файлы, base64, байты) | **Нет** | ТЗ §6.3 запрещает сырые изображения в аудите; объёмы/ПДн/секреты; текущий vision обрабатывает upload в памяти (`backend/app/api/vision.py`) | Хранить только метаданные (тип, размер, хэш, источник, статус проверки) при реальной необходимости; файлы — в согласованном локальном хранилище с доступ-контролем (отдельный ADR) |
| Полные prompts/model traces/retrieval chunks с чувствительным контекстом | **Нет** | ТЗ §6.3; риск утечки контента/ПДн | `model_configs`/`model_runs` только с безопасными техническими метаданными (model_id, latency, status, config_version) |
| Секреты конфигурации (`SECRET_KEY`, токены интеграций) | **Нет** | Секреты не должны попадать в БД/логи/контент | Env/secret storage на уровне ОС/деплоя |
| Скрытые поля кейса в публичных проекциях/логах | **Нет в публичных DTO и аудит-метаданных** | ТЗ §4.1 — утечка эталонов/подсказок ломает учебную модель | Хранить только в серверных content-таблицах/файлах с доступом по роли; публично — allowlist DTO |

## 5. Версионирование состояния сессии и миграция in-memory → БД

### 5.1. `state_schema_version`

Предложение (требует утверждения):

- `state_schema_version` — целое число, обязательное поле в `sessions` и в сериализуемом состоянии.
- Начальное значение: `1`.
- `state_schema_version=1` соответствует текущей доменной форме: `session_id`, `case_id`, `status(briefing|active|debrief)`, `started_at/updated_at`, `messages[]`, `actions_taken[]`, `red_flags_triggered[]`, `available_actions[]`, `vitals{}`.
- Любое несовместимое изменение формата `state_json`/событий требует инкремента версии + мигратора `vN -> vN+1`.

### 5.2. Стратегия миграции состояния

1. **Dual-read/compat layer (предложение):** репозиторий умеет читать состояние версии `1` и, при необходимости, более старый legacy JSON.
2. **Lazy migration on read/write:** при загрузке старой записи применяется чистый мигратор в память, затем запись сохраняется в новой версии только в рамках обычной транзакции изменения (не массовая скрытая перезапись без аудита).
3. **Явные миграторы:** `migrate_state_v1_to_v2(payload) -> payload` и т.д., чистые функции с unit-тестами на fixtures.
4. **Не хранить «один непрозрачный JSON без стратегии»** (ТЗ §5.2): `state_json` допустим как снимок для восстановления, но критичные поля дублируются колонками (`owner_user_id`, `case_id`, `status`, `version`, `state_schema_version`, timestamps).
5. **Forward-only на уровне схемы БД:** откат — через backup/restore и совместимость чтения, а не destructive downgrade.

### 5.3. Миграция in-memory → БД без потери текущего демо

Текущее демо работает без auth и без persistence. Предложение по безопасному переходу:

- Этап A (совместимость): оставить `CaseEngine` in-memory как fallback/dev-режим под явным флагом конфигурации (например `SESSION_STORE=memory|sql`, требует утверждения имени/контракта). По умолчанию для пилота — `sql` после стабилизации; для локального демо/тестов — `memory`.
- Этап B (SQL store): реализовать `SqlSessionRepository` и адаптер движка/сервиса, который пишет в БД те же доменные события.
- Этап C (переключение API): API сессий получает зависимость `SessionRepository` (через FastAPI Depends), а не прямой singleton-движок с внутренним dict.
- Этап D (демо): demo-режим frontend (`VITE_DEMO_MODE`) продолжает работать без backend; реальный backend-режим использует SQL store. Потери демо нет, потому что demo frontend не зависит от backend persistence.

Важно: «без потери текущего демо» означает сохранение работоспособности существующего сценария chest-pain и demo-режима; in-memory runtime-сессии процесса при деплое всё равно эфемерны до переключения на SQL store.

## 6. Конкурентность и идемпотентность

### 6.1. Optimistic locking (сессии)

Предложение (соответствует ТЗ §4.7/§5.2):

- В таблице `sessions` поле `version INT NOT NULL DEFAULT 1`.
- Любое изменение состояния (`message`, `action`, `debrief`, `status change`) выполняется по схеме:
  1. прочитать сессию и её `version`;
  2. применить доменную валидацию;
  3. записать изменения в транзакции;
  4. обновить `sessions` с условием `WHERE id=:id AND version=:expected_version` и `SET version=version+1, updated_at=:now, ...`;
  5. если обновлено 0 строк — вернуть конфликт (`409 Conflict`, проблема домена «устаревшая версия сессии»).
- Для SQLite транзакция должна быть короткой (см. §9).

### 6.2. Идемпотентность `POST action` / `POST message`

Текущая проблема: API не имеет idempotency key; повторный POST при сетевом ретрае может дублировать сообщение/эффект (для message — почти наверняка, для action частично смягчено проверкой `already` в памяти).

Предложение (требует утверждения контракта API):

- Клиент передаёт `Idempotency-Key` (HTTP header) или `idempotency_key` в теле для `POST /api/sessions/{id}/message` и `/action`.
- Сервер хранит ключ в `messages.idempotency_key` / `actions.idempotency_key` (уникально в пределах сессии).
- Повтор с тем же ключом и тем же payload возвращает прежний результат (200/201, тот же эффект), не создавая дубликат.
- Повтор с тем же ключом, но другим payload — `409 Conflict`.
- Для `action` дополнительно сохранить доменное правило текущего движка: одно и то же `action_id` в сессии не применяется дважды (явный unique/проверка). Поведение при повторе — вернуть актуальное состояние без побочного эффекта (требует утверждения: 200 idempotent vs 409).
- `start` и `debrief` тоже стоит сделать идемпотентными на следующем шаге (отдельное решение), но минимум по задаче — `action/message`.

### 6.3. Транзакции и порядок

- Запись сообщения/действия, обновление `sessions.state_json/status/version/updated_at/last_event_seq` и запись audit event — в одной транзакции.
- Для SQLite использовать `BEGIN IMMEDIATE` (через настройку SQLAlchemy/engine events) для write-транзакций, чтобы уменьшить поздние `SQLITE_BUSY` (предложение, требует проверки).

## 7. Ретеншен (предложение, требует утверждения)

Конкретные сроки должны быть утверждены владельцем процесса/юристом/администратором колледжа. Ниже — техническое предложение по умолчанию для пилота.

| Данные | Предложение по сроку | Основание | Кто инициирует удаление/архивацию |
|---|---|---|---|
| `sessions` (активные/завершённые) | 1 учебный год после завершения, затем архив/удаление | Учебная ценность для разбора и аналитики; минимизация хранения | Администратор/методист по регламенту; автоматическая задача очистки (требует реализации) |
| `messages`, `actions` | Вместе с сессией (тот же срок) | Составляют историю учебной сессии | Каскадно при удалении сессии по политике ретеншена |
| `score_reports` (draft) | Вместе с сессией или до 1 учебного года | Нужны для debrief/проверки преподавателя | Администратор/процесс ретеншена |
| `audit_events` | 1–3 года (требует утверждения) | Безопасность и разбор инцидентов; ТЗ §6.3 требует аудит без лишних данных | Администратор/служба ИБ; отдельный регламент, не обычный пользователь |
| `content_packs/items/attributions` | До вывода из эксплуатации/замены версии + архив метаданных | Прослеживаемость происхождения и лицензий | Методист/администратор контента |
| Технические логи приложения | 30–90 дней (требует утверждения) | Операционная диагностика | Администратор/ротация логов |

Обязательные правила:
- удаление должно быть контролируемым (роль, аудит события удаления/архивации);
- перед массовой очисткой — backup (связь с `docs/INFRASTRUCTURE.md`, раздел backup);
- для ПДн (если появятся) сроки и основания обрабатываются отдельно по ТЗ §6.4.

## 8. Миграционный план (этапы) и тесты

### 8.1. Этапы

| Этап | Содержание | Можно без auth? | Блокеры / примечания |
|---|---|---:|---|
| M0. Подготовка | Уточнить ADR-0001/OPEN_DECISIONS, утвердить ADR-0003, зафиксировать имена конфигов (`DATABASE_URL`, `SESSION_STORE`) | Да | Нужны решения владельца (см. §10) |
| M1. DB foundation | Добавить `db/session.py`, `db/models.py`, Alembic, базовую миграцию, health-check БД | Да | Не включать в runtime бизнес-логику сессий до репозитория |
| M2. Repository layer | `repositories/base.py`, `InMemorySessionRepository`, `SqlSessionRepository`, контракты ошибок | Да | `InMemory` сохраняет текущие unit-тесты быстрыми |
| M3. Session persistence | Перевести `CaseEngine`/сервис сессий на репозиторий; `state_schema_version`, `version`, события/сообщения/действия | Да, технически | Без auth owner будет заглушкой — **нельзя считать production-ready**; для пилота только изолированный single-user/demo режим по явному решению |
| M4. Audit events | Писать минимальные audit events на start/message/action/debrief/errors доступа | Частично | Полноценный actor из auth; без auth только system/anonymous technical actor (ограниченно, требует решения) |
| M5. Auth/RBAC integration | `owner_user_id` обязателен, scope-check, 401/403, negative tests | Нет | Требует T0.2 (auth/RBAC) |
| M6. Content pack persistence/import | Таблицы content_packs/items/attributions + importer/validator | Да | Требует согласования с T0.3/T0.4 и схемой контента |
| M7. PostgreSQL validation | Прогон миграций/тестов на PostgreSQL, нагрузочный тест, решение о production profile | Нет для промышленного запуска | Требует среды PostgreSQL и нагрузочного профиля (ТЗ §5.3) |

Что нельзя делать без auth (жёстко):
- открывать доступ к сессиям по `session_id` без проверки владельца в многопользовательском режиме;
- включать teacher/admin функции;
- считать audit полноценным (нет достоверного actor);
- публиковать контент с ответственным review workflow.

### 8.2. Тесты (конкретные, 14 шт.)

1. **`test_session_repo_inmemory_roundtrip`** — создание/чтение/обновление сессии в `InMemorySessionRepository` сохраняет статус, messages, actions, red flags.
2. **`test_session_repo_sql_roundtrip`** — то же на `SqlSessionRepository` с временной SQLite БД (файл, не `:memory:` для async pool).
3. **`test_session_persists_after_engine_restart`** — после создания нового экземпляра engine/repo данные сессии читаются из БД.
4. **`test_session_state_schema_version_persisted`** — новая сессия сохраняется с `state_schema_version=1`.
5. **`test_legacy_state_json_migrated_on_read`** — fixture со старым `state_json` без новых полей читается через мигратор и получает актуальную версию.
6. **`test_session_version_conflict_returns_409`** — параллельные/устаревшие обновления с одним `expected_version` дают конфликт, вторая запись не теряет первую.
7. **`test_post_message_idempotency_key_deduplicates`** — повтор `POST message` с тем же idempotency key не создаёт второе сообщение.
8. **`test_post_action_idempotency_key_deduplicates`** — повтор `POST action` с тем же idempotency key не дублирует действие/побочные эффекты.
9. **`test_post_action_same_action_id_is_not_double_applied`** — повтор того же `action_id` (даже без ключа, по доменному правилу) не дублирует `actions_taken`.
10. **`test_session_owner_scope_denied`** — пользователь A не может читать/изменять сессию пользователя B (negative, после M5/auth).
11. **`test_audit_event_written_for_session_lifecycle`** — start/message/action/debrief создают audit events с actor/action/resource/outcome/correlation_id без запрещённых полей.
12. **`test_audit_event_contains_no_forbidden_payload`** — в audit/meta_json нет текста диалога, паролей, JWT, сырых файлов, prompt chunks.
13. **`test_alembic_migration_upgrade_on_empty_sqlite`** — `alembic upgrade head` на пустой SQLite проходит и создаёт ожидаемые таблицы.
14. **`test_case_not_found_and_session_not_found_contract`** — контракт ошибок API сохраняется после перехода на SQL store (404/400, без утечки внутренних деталей).

Дополнительно при появлении PostgreSQL-контура (не блокирует SQLite pilot): `test_alembic_upgrade_on_postgresql`, `test_concurrent_session_updates_postgresql`.

## 9. Ограничения SQLite для нескольких преподавателей одновременно

Факты:
- Текущее состояние — один процесс, in-memory singleton без БД (`case_engine.py`).
- ТЗ §5.3 прямо запрещает самостоятельно объявлять SQLite пригодной для промышленной многопользовательской нагрузки без нагрузочного теста и решения владельца.
- `docs/INFRASTRUCTURE.md` ориентирует пилот на 30–50 одновременных сессий и профиль B, но это ориентиры по LLM-инфраструктуре, не измерение БД.

Ограничения SQLite (качественно, без выдуманных чисел):
- SQLite допускает много читателей, но **запись в БД сериализуется** (один writer в момент времени). При конкурентных write-запросах возможны `SQLITE_BUSY`/ожидания.
- Режим WAL обычно улучшает параллельность read/write, но **не превращает SQLite в многопользовательский серверный RDBMS**.
- Для коротких учебных транзакций (добавить сообщение/действие/событие) SQLite часто достаточен на пилоте, но фактический предел зависит от: числа одновременных преподавателей/студентов, частоты сообщений, задержек LLM, длительности транзакций, размещения файла БД (локальный NVMe vs сетевой диск), режима WAL, таймаутов busy handler.
- Размещение SQLite на сетевом/SMB-диске повышает риск блокировок/повреждений — для пилота использовать только локальный диск сервера (предложение, требует подтверждения администратором).

Числа/пороги:
- **Требует замера.** Перед включением многопользовательского режима выполнить нагрузочный тест (минимум сценарии 1/5/10 конкурентных write-сессий и профиль, соответствующий ожидаемому пилоту) и зафиксировать p50/p95 latency, ошибки `SQLITE_BUSY`, потерю/конфликты версий, поведение при restart.
- До замера **не заявлять** поддержку «нескольких преподавателей одновременно» как подтверждённую.

## 10. Риски и открытые вопросы

### Риски

1. **R1 (high): Scope без auth.** Если внедрить SQL sessions до T0.2, можно случайно сохранить текущую модель «любой, кто знает session_id, получает доступ». Нужен явный режим: single-user/dev only до auth.
2. **R2 (high): Конкурентность SQLite.** При нескольких преподавателях возможны блокировки записи и деградация latency; без замера нельзя обещать рабочий многопользовательский пилот.
3. **R3 (medium): Дрейф схем контента.** Runtime берёт кейс из `backend/app/data`, editorial — из `content/cases` с другой схемой (baseline R3). Если persistence завяжется на неверный источник/versioning, миграция контента усложнится.
4. **R4 (medium): Конфигурационный дрейф.** `.env.example` содержит `DATABASE_URL/SECRET_KEY`, но `config.py` их не читает; при внедрении легко получить «настроено в env, но не работает в коде».
5. **R5 (medium): Утечка чувствительных данных в audit/state_json.** Без явного allowlist легко записать в JSON/аудит тексты, промпты или файлы, нарушив ТЗ §6.3.

### Открытые вопросы (требуют утверждения)

- Утвердить pilot DB = SQLite, production target = PostgreSQL (или иной).
- Утвердить политику owner до внедрения auth: запрет многопользовательского режима / технический локальный пользователь / feature flag.
- Утвердить контракт idempotency key (header vs body, формат, TTL/хранение).
- Утвердить retention сроки и роль, ответственную за очистку/backup.
- Утвердить, нужен ли `case_version` уже в M3 или после T0.3 content pipeline.
- Согласовать, где хранить файловые артефакты (если появятся): локальная FS/S3-compatible MinIO, но не в БД.

## 11. Критерии готовности ADR-0003 к реализации

ADR считается реализуемым (после утверждения), когда:

- подтверждён профиль нагрузки пилота (сколько одновременных пользователей/преподавателей);
- выбран режим до-auth (запрет или изолированный dev bootstrap);
- утверждена минимальная схема и retention;
- согласован migration plan M0–M5 с владельцем;
- подготовлены тесты из §8.2 и baseline команды из ТЗ §14.1.

## 12. Итог для отчёта

- **Выбранное хранилище (предложение):** SQLite для пилота + SQLAlchemy 2.x async + Alembic; PostgreSQL — путь масштабирования без смены ORM.
- **3 главных риска:** (1) внедрение persistence без auth ломает модель доступа к сессиям; (2) конкурентная запись SQLite для нескольких преподавателей не подтверждена замером; (3) дрейф источников/схем контента (`backend/app/data` vs `content/cases`) усложнит versioning и миграции.
- **Что блокирует внедрение:** утверждение ADR владельцем; решение по auth/owner-scope до многопользовательского режима; согласование retention/ПДн; нагрузочный тест SQLite на целевом сценарии; фиксация источника истины для case versioning/content pipeline.
