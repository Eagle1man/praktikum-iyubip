# P1: контракт реализации

- **Статус:** рабочий контракт. Обязателен для всех задач P1.
- **Дата:** 2026-12-10.
- **Основание:** `docs/plan/P1_PLAN.md`, ADR-0002 (auth), ADR-0003 (persistence), ADR-0005 (контент).
- **Правило:** если код расходится с этим документом — прав код, документ обновляется отдельно; менять контракт «по ходу» в одиночку нельзя.

---

## 1. Что входит в P1

| Блок | Результат |
|---|---|
| Персистентность | Сессии, сообщения, действия, red flags и отчёты живут в SQLite и переживают перезапуск |
| Аутентификация | Локальные учётные записи, серверные сессии в HttpOnly-cookie, роли, владение сессией, аудит |
| Контент | Один канонический формат и один источник правды: `content/cases/*.json` |

## 2. Что НЕ входит

- Реальные провайдеры моделей, RAG, агентный контур, RLS-сложность, группы/курсы как полноценная сущность.
- 3D-тренажёр (см. ADR-0009).
- Экспорт в PDF/DOCX.
- Полноценный UI администрирования пользователей (создание пользователей — скриптом).

## 3. Технические решения

| Вопрос | Решение |
|---|---|
| Хранилище | SQLite через `sqlalchemy[asyncio]` + `aiosqlite` |
| Миграции | Alembic; для тестов допустим `Base.metadata.create_all` |
| Хеширование пароля | stdlib `hashlib.scrypt`, без новых зависимостей |
| Сессия пользователя | непрозрачный токен в HttpOnly-cookie, в БД хранится только SHA-256 токена |
| CSRF | double-submit: cookie `praktikum_csrf` (читается JS) + заголовок `X-CSRF-Token` |
| Идентификаторы | строковый UUID4 для пользователей, сессий, auth-сессий |
| Время | `DateTime(timezone=True)`, UTC |

### 3.1. Cookie

| Имя | HttpOnly | SameSite | Назначение |
|---|---|---|---|
| `praktikum_sid` | да | lax | токен серверной сессии |
| `praktikum_csrf` | нет | lax | CSRF-токен |

Параметры из настроек: `auth_cookie_secure` (по умолчанию `false` для localhost), `auth_session_ttl_hours` (по умолчанию 12).

### 3.2. Роли

`student` | `teacher` | `methodist` | `admin`.

| Роль | Доступ |
|---|---|
| student | свои сессии (`sessions.user_id == user.id`), публичные кейсы |
| teacher | свои сессии + чтение сессий студентов из `teacher_students` |
| methodist | контент; сессии студентов не видит |
| admin | всё, каждое действие пишется в аудит |

Понижение прав или `is_active=false` немедленно блокирует существующую auth-сессию (проверка на каждом запросе).

### 3.3. Публичные эндпоинты

Анонимно доступны только: `GET /api/health`, `GET /api/models`, `POST /api/auth/login`.
Всё остальное требует аутентификации.

### 3.4. CSRF

Заголовок `X-CSRF-Token` обязателен для `POST/PUT/PATCH/DELETE`, кроме `POST /api/auth/login`.
Значение сравнивается с cookie `praktikum_csrf`; несовпадение → `403`.

### 3.5. Формат ошибок

Остаётся штатный FastAPI `{"detail": ...}`. Коды: `401` нет/истекла сессия, `403` нет прав или CSRF, `404` объект не найден или не принадлежит пользователю (не раскрывать существование), `409` конфликт состояния, `422` валидация.

---

## 4. Схема БД (точные имена)

Все таблицы создаёт `backend/app/db/models.py`. Типы — переносимые (без JSONB, без нативного Enum).

### `users`
| Колонка | Тип | Примечание |
|---|---|---|
| id | String(36) | PK |
| email | String(320) | unique, lower-case |
| display_name | String(200) | |
| role | String(20) | `student`/`teacher`/`methodist`/`admin` |
| password_hash | String(255) | формат `scrypt$n$r$p$salt$hash` |
| is_active | Boolean | default true |
| created_at | DateTime(tz) | |

### `auth_sessions`
| Колонка | Тип |
|---|---|
| id | String(36) PK |
| token_hash | String(64) unique |
| user_id | String(36) FK users.id ON DELETE CASCADE |
| created_at / expires_at | DateTime(tz) |
| revoked_at | DateTime(tz) nullable |
| ip / user_agent | String nullable |

### `sessions`
| Колонка | Тип |
|---|---|
| id | String(36) PK |
| user_id | String(36) FK users.id |
| case_id | String(100) |
| status | String(20) — `briefing`/`active`/`debrief` |
| state_schema_version | Integer default 1 |
| started_at / updated_at | DateTime(tz) |
| version | Integer default 1 — оптимистическая блокировка |

### `session_messages`
`id` Integer PK autoincrement, `session_id` FK ON DELETE CASCADE, `seq` Integer, `role` String(20), `content` Text, `created_at`. Уникальность `(session_id, seq)`.

### `session_actions`
`id` Integer PK, `session_id` FK CASCADE, `action_id` String(100), `label` String(255), `note` Text nullable, `performed_at`.

### `session_red_flags`
`id` Integer PK, `session_id` FK CASCADE, `flag_id` String(100), `description` Text, `detected_at`, `source` String(50).

### `score_reports`
`id` String(36) PK, `session_id` FK CASCADE unique, `payload` JSON, `created_at`.

### `audit_events`
`id` Integer PK, `actor_id` String(36) nullable, `actor_role` String(20) nullable, `event_type` String(50), `object_type` String(50), `object_id` String(100) nullable, `ip` String(64) nullable, `meta` JSON default `{}`, `created_at`.

### `teacher_students`
`teacher_id` FK users.id, `student_id` FK users.id, PK `(teacher_id, student_id)`.

---

## 5. Интерфейсы (точные сигнатуры)

### 5.1. `app/db/base.py`
```python
class Base(DeclarativeBase): ...
```

### 5.2. `app/db/session.py`
```python
def get_engine() -> AsyncEngine: ...
def get_session_factory() -> async_sessionmaker[AsyncSession]: ...
async def get_db() -> AsyncIterator[AsyncSession]: ...
async def init_db() -> None: ...   # create_all, используется в тестах и при первом запуске
async def dispose_engine() -> None: ...
```

### 5.3. `app/core/security.py`
```python
def hash_password(password: str) -> str: ...
def verify_password(password: str, stored: str) -> bool: ...
def new_token() -> str: ...            # secrets.token_urlsafe(32)
def token_hash(token: str) -> str: ... # sha256 hex
def new_csrf_token() -> str: ...
```

### 5.4. `app/repositories/sessions.py`
```python
@dataclass
class SessionData:
    row: SessionRow
    messages: list[MessageRow]
    actions: list[ActionRow]
    red_flags: list[RedFlagRow]

class SessionRepository:
    def __init__(self, db: AsyncSession) -> None: ...
    async def create(self, *, session_id: str, user_id: str, case_id: str, status: str,
                     started_at: datetime, updated_at: datetime) -> None: ...
    async def get(self, session_id: str) -> SessionRow | None: ...
    async def load(self, session_id: str) -> SessionData | None: ...
    async def add_message(self, session_id: str, role: str, content: str,
                          created_at: datetime) -> None: ...
    async def add_action(self, session_id: str, action_id: str, label: str,
                         note: str | None, performed_at: datetime) -> None: ...
    async def add_red_flag(self, session_id: str, flag_id: str, description: str,
                           detected_at: datetime, source: str) -> None: ...
    async def update_status(self, session_id: str, status: str, updated_at: datetime) -> None: ...
    async def save_score_report(self, session_id: str, payload: dict[str, object]) -> None: ...
    async def get_score_report(self, session_id: str) -> dict[str, object] | None: ...
    async def list_by_user(self, user_id: str) -> list[SessionRow]: ...
```

### 5.5. `app/repositories/users.py`
```python
class UserRepository:
    def __init__(self, db: AsyncSession) -> None: ...
    async def get(self, user_id: str) -> UserRow | None: ...
    async def get_by_email(self, email: str) -> UserRow | None: ...
    async def create(self, *, email: str, display_name: str, role: str,
                     password_hash: str) -> UserRow: ...
    async def set_active(self, user_id: str, active: bool) -> None: ...
    async def set_role(self, user_id: str, role: str) -> None: ...
    async def link_teacher_student(self, teacher_id: str, student_id: str) -> None: ...
    async def teacher_can_view(self, teacher_id: str, student_id: str) -> bool: ...
```

### 5.6. `app/repositories/auth.py`
```python
class AuthSessionRepository:
    def __init__(self, db: AsyncSession) -> None: ...
    async def create(self, *, user_id: str, token_hash: str, expires_at: datetime,
                     ip: str | None, user_agent: str | None) -> None: ...
    async def get_active(self, token_hash: str, now: datetime) -> AuthSessionRow | None: ...
    async def revoke(self, token_hash: str, at: datetime) -> None: ...
    async def revoke_all_for_user(self, user_id: str, at: datetime) -> None: ...
```

### 5.7. `app/repositories/audit.py`
```python
class AuditRepository:
    def __init__(self, db: AsyncSession) -> None: ...
    async def add(self, *, actor_id: str | None, actor_role: str | None, event_type: str,
                  object_type: str, object_id: str | None, ip: str | None,
                  meta: dict[str, object] | None = None) -> None: ...
```

### 5.8. `app/core/deps.py`
```python
SID_COOKIE = "praktikum_sid"
CSRF_COOKIE = "praktikum_csrf"
CSRF_HEADER = "X-CSRF-Token"

async def get_current_user(request: Request, db: AsyncSession = Depends(get_db)) -> UserRow: ...
def require_roles(*roles: str) -> Callable[..., Awaitable[UserRow]]: ...
async def get_owned_session(session_id: str, user: UserRow,
                            db: AsyncSession) -> SessionRow: ...
async def verify_csrf(request: Request) -> None: ...
```

`get_owned_session`: владелец — всегда; teacher — если `teacher_can_view`; admin — всегда; иначе `404`.

### 5.9. `app/api/auth.py`
- `POST /api/auth/login` `{email, password}` → `UserPublic`, ставит cookies.
- `POST /api/auth/logout` → `204`, отзывает текущую auth-сессию.
- `GET /api/auth/me` → `UserPublic`.

---

## 6. Контент

### 6.1. Канонический источник

`content/cases/<case_id>.json`, схема — `CaseDetail` (см. `backend/app/models/schemas.py`), чек-лист встроен в кейс.

Удаляются: `backend/app/data/*.json`, `content/checklists/*.json`.

`backend/app/services/case_store.py` читает `PROJECT_ROOT / "content" / "cases"`.

### 6.2. Обязательные поля

Все поля `CaseDetail`. Дополнительно допускается `requires_verification: bool = true`.

При миграции:
- `weight` → `max_points` один к одному (коэффициент 1);
- `red_flags` строкой → объект `{id, trigger, description}`; `trigger` = исходная строка, `description` = она же;
- отсутствующие поля заполняются явно и помечаются `requires_verification: true`;
- ничего не выдумывать: если значение неизвестно — `"ТРЕБУЕТ ПРОВЕРКИ"`.

### 6.3. Проверки

`scripts/validate_content.py` обязан завершаться с кодом 0 на текущем наборе и проверять: схему, уникальность `case_id`, ссылочную целостность `actions`/`checklist`/`red_flags`, наличие `max_points >= 1`, отсутствие пустых строк.

### 6.4. Демо

`scripts/sync_demo_content.mjs` читает `content/cases/*.json` и пишет `frontend/src/api/generated-cases.json`.
`frontend/src/api/demo.ts` использует этот файл как единственный источник кейсов.

---

## 7. Зоны ответственности (кто какие файлы пишет)

| Задача | Файлы |
|---|---|
| DB | `backend/app/db/**`, `backend/alembic.ini`, `backend/migrations/**` |
| Security | `backend/app/core/security.py` |
| Repositories | `backend/app/repositories/**` |
| Auth API | `backend/app/api/auth.py`, `backend/app/core/deps.py` |
| Audit | `backend/app/services/audit.py` |
| Контент | `content/cases/**`, `scripts/validate_content.py`, `scripts/migrate_content.py` |
| Демо | `scripts/sync_demo_content.mjs`, `frontend/src/api/demo.ts`, `frontend/src/api/generated-cases.json` |
| Фронт-вход | `frontend/src/pages/Login.tsx`, `frontend/src/pages/Login.css`, `frontend/src/auth/**` |
| Документация | `docs/SECURITY.md`, `docs/api.md` |
| CI | `.github/workflows/backend.yml` |
| Тесты auth | `backend/tests/test_auth.py`, `backend/tests/test_rbac.py` |
| Тесты persistence | `backend/tests/test_persistence.py` |

Общие файлы (`config.py`, `schemas.py`, `main.py`, `case_engine.py`, `api/sessions.py`, `case_store.py`, `conftest.py`, `client.ts`, `App.tsx`) правит только координатор.

## 8. Критерии приёмки P1

```powershell
cd backend
.venv\Scripts\python.exe -m pytest -q          # всё зелёное
.venv\Scripts\ruff.exe check app tests          # без замечаний
cd ..\..\ 
py scripts\validate_content.py                  # exit 0
cd frontend
npx tsc --noEmit                                # 0 ошибок
$env:VITE_DEMO_MODE="true"; npm run build       # успешно
```

Плюс ручная проверка: сессия, созданная до перезапуска backend, читается после перезапуска.
