# Аудит миграций Alembic (P1)

- **Дата:** 2026-12-10
- **Ветка:** `feat/p1-foundation`
- **Область:** `backend/alembic.ini`, `backend/migrations/**`, сравнение с `backend/app/db/models.py` (`Base.metadata`)
- **Код приложения (`backend/app/**`) не менялся.**

## 1. Проверка `alembic upgrade head`

Команда (из `backend/`, на пустой временной SQLite-базе):

```powershell
cd backend
$env:DATABASE_URL="sqlite+aiosqlite:///./_tmp_migr.db"
.\.venv\Scripts\alembic.exe upgrade head
```

Фактический вывод (существенная часть; в PowerShell 5.1 stderr Alembic отображается как `NativeCommandError`, но команды завершились успешно):

```text
INFO  [alembic.runtime.migration] Context impl SQLiteImpl.
INFO  [alembic.runtime.migration] Will assume non-transactional DDL.
INFO  [alembic.runtime.migration] Running upgrade  -> 0001_initial, Начальная схема P1: пользователи, auth-сессии, сессии кейса, аудит.
```

`alembic current`:

```text
INFO  [alembic.runtime.migration] Context impl SQLiteImpl.
INFO  [alembic.runtime.migration] Will assume non-transactional DDL.
0001_initial (head)
```

`alembic history`:

```text
<base> -> 0001_initial (head), Начальная схема P1: пользователи, auth-сессии, сессии кейса, аудит.
```

**Результат:** upgrade прошёл успешно, база создана, текущая ревизия — `0001_initial (head)`.

## 2. Сравнение схемы: миграции vs `Base.metadata.create_all`

Сравнение выполнялось временным скриптом (вне репозитория) на синхронном движке `sqlite:///...` через `sqlalchemy.inspect()`:

- БД A: создана `alembic upgrade head` на пустом файле.
- БД B: создана `Base.metadata.create_all()` на пустом файле.
- Сравнивались: набор таблиц, имена/порядок колонок, типы, `nullable`, `default`, первичные ключи, unique-constraints, индексы (имя/колонки/unique), внешние ключи (колонки, ref table/cols, `ondelete`).

### Таблицы

Набор таблиц совпадает (9 таблиц приложения; `alembic_version` исключена из сравнения):

| Таблица | Колонки совпадают | PK | Unique | Индексы | FK | Итог |
|---|---:|---:|---:|---:|---:|---:|
| `users` | да (после фикса) | да | да (`email`) | — | — | OK |
| `auth_sessions` | да | да | да (`token_hash`) | да (`ix_auth_sessions_token_hash`) | да (`user_id -> users.id`, CASCADE) | OK |
| `sessions` | да (после фикса) | да | — | да (`ix_sessions_user_id`, `ix_sessions_case_id`) | да (`user_id -> users.id`, без ondelete) | OK |
| `session_messages` | да | да | да (`session_id, seq`, именованный) | да (`ix_session_messages_session_id_seq`) | да (`session_id -> sessions.id`, CASCADE) | OK |
| `session_actions` | да | да | — | — | да (`session_id -> sessions.id`, CASCADE) | OK |
| `session_red_flags` | да | да | — | — | да (`session_id -> sessions.id`, CASCADE) | OK |
| `score_reports` | да | да | да (`session_id`) | — | да (`session_id -> sessions.id`, CASCADE) | OK |
| `audit_events` | да | да | — | да (`ix_audit_events_created_at`, `ix_audit_events_object_type_object_id`) | — | OK |
| `teacher_students` | да | да (составной) | — | — | да (`teacher_id/student_id -> users.id`, CASCADE) | OK |

## 3. Расхождения и исправления

### Найдено (до фикса)

Миграция `0001_initial.py` задавала серверные значения по умолчанию, которых нет в ORM-метаданных (`Base.metadata` использует Python-side `default=...`, а не `server_default=...`):

| Таблица.колонка | Миграция (до фикса) | Metadata (`create_all`) | Влияние |
|---|---|---|---|
| `users.is_active` | `server_default=sa.true()` (в БД `default='1'`) | `default=None` (Python-side default в ORM) | расхождение DDL |
| `sessions.state_schema_version` | `server_default=sa.text("1")` | `default=None` | расхождение DDL |
| `sessions.version` | `server_default=sa.text("1")` | `default=None` | расхождение DDL |

Других расхождений (типы, nullable, PK, unique, индексы, FK, ondelete) не обнаружено.

### Исправление

В `backend/migrations/versions/0001_initial.py` удалены `server_default` у трёх колонок, чтобы DDL миграции совпадал с `Base.metadata`:

- `users.is_active`: убран `server_default=sa.true()`;
- `sessions.state_schema_version`: убран `server_default=sa.text("1")`;
- `sessions.version`: убран `server_default=sa.text("1")`.

`nullable=False` и сами колонки сохранены. ORM по-прежнему задаёт значения на стороне Python (`default=True` / `default=1` в моделях).

### После фикса

Повторный прогон сравнения на свежей БД: расхождений нет, все колонки/индексы/FK/unique совпадают (`OK` по всем таблицам).

## 4. Проверка `alembic downgrade base`

Команда:

```powershell
cd backend
$env:DATABASE_URL="sqlite+aiosqlite:///./_tmp_migr.db"
.\.venv\Scripts\alembic.exe downgrade base
```

Фактический вывод (существенная часть):

```text
INFO  [alembic.runtime.migration] Context impl SQLiteImpl.
INFO  [alembic.runtime.migration] Will assume non-transactional DDL.
INFO  [alembic.runtime.migration] Running downgrade 0001_initial -> , Начальная схема P1: пользователи, auth-сессии, сессии кейса, аудит.
```

Проверка содержимого БД после downgrade:

```sql
SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;
-- [('alembic_version',)]
```

**Результат:** downgrade прошёл без ошибок. Все прикладные таблицы удалены; осталась только служебная таблица Alembic `alembic_version` (ожидаемое поведение).

## 5. Ограничения проверки

- Проверка выполнена только на **SQLite** (`sqlite+aiosqlite` / sync `sqlite` для inspect). На PostgreSQL поведение может отличаться (типы, DDL-транзакционность, `Boolean`/`JSON` представление, серверные defaults).
- `compare_type=True` включён в `migrations/env.py`, но фактический автогенерат (`alembic revision --autogenerate`) не запускался — сравнение делалось инспекцией схемы.
- Python-side defaults ORM (`default=True/dict/1`) намеренно не превращались в server defaults в миграции, чтобы не расходиться с `Base.metadata`; при вставке в обход ORM эти поля нужно задавать явно.
- Тесты (`pytest`) и сборка фронтенда не запускались (по условию задачи).

## 6. Как повторить

```powershell
cd D:\praktikum-iyubip\backend

# 1) Upgrade на чистой временной БД
$env:DATABASE_URL="sqlite+aiosqlite:///./_tmp_migr.db"
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\alembic.exe current
.\.venv\Scripts\alembic.exe history

# 2) (опционально) сравнение схемы migration DB vs metadata DB
# Запустить временный Python-скрипт, который:
# - создаёт _tmp_meta.db через Base.metadata.create_all() на sqlite:///
# - инспектирует обе БД через sqlalchemy.inspect()
# - сравнивает таблицы/колонки/PK/unique/indexes/FK

# 3) Downgrade
$env:DATABASE_URL="sqlite+aiosqlite:///./_tmp_migr.db"
.\.venv\Scripts\alembic.exe downgrade base

# 4) Убедиться, что прикладных таблиц нет
.\.venv\Scripts\python.exe -c "import sqlite3; c=sqlite3.connect('_tmp_migr.db'); print(c.execute(\"SELECT name FROM sqlite_master WHERE type='table' ORDER BY name\").fetchall()); c.close()"

# 5) Удалить временные файлы
Remove-Item -Force -ErrorAction SilentlyContinue .\_tmp_migr.db, .\_tmp_migr.db-journal, .\_tmp_migr.db-shm, .\_tmp_migr.db-wal, .\_tmp_meta.db
```

## 7. Дополнение: проверка 0002 и повторный прогон (2026-12-27)

Проверено на свежей временной SQLite-БД (вне репозитория, файл удалён после проверки) через Alembic API (`upgrade head`, `downgrade base`, повторный `upgrade head`) и инспекцию `sqlalchemy.inspect()`:

- `upgrade head` применяет обе ревизии: `0001_initial -> 0002_document_sets` (head).
- `current` после upgrade: `0002_document_sets (head)`.
- `downgrade 0002_document_sets -> 0001_initial` удаляет только `document_sets`, остальные таблицы сохранены.
- `downgrade base` удаляет все прикладные таблицы; остаётся только `alembic_version`.
- Повторный `upgrade head` после полного downgrade проходит успешно.

Сверка схемы после `upgrade head` с `Base.metadata` (таблицы/колонки/типы/nullable/PK/unique/индексы/FK): расхождений нет (включая `document_sets` и FK/индексы `ix_document_sets_owner_id`, `ix_document_sets_created_at`, а также FK `owner_id -> users.id` с `ON DELETE CASCADE`, `approved_by_user_id -> users.id` без `ondelete`).

### Небольшое укрепление env.py

В `backend/migrations/env.py` включён `render_as_batch` для SQLite (offline/online). Это соответствует правилу проекта для SQLite (ограничения `ALTER TABLE`) и не меняет текущие create/drop-миграции.

### Ограничения

- Проверка выполнена только на SQLite. На PostgreSQL требуется отдельный прогон (типы, DDL-транзакционность, поведение JSON/Boolean/defaults).
- `alembic check`/autogenerate против существующей БД не запускались; сравнение сделано инспекцией metadata vs мигрированная схема.
