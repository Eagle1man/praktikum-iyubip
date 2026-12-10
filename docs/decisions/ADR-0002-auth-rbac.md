# ADR-0002: Аутентификация, RBAC и доступ к ресурсам

- Статус: принято и реализовано в P1 (2026-12-10); решение принимал координатор в рамках P1, требует подтверждения владельцем проекта/заказчиком.
- Дата предложения: 2026-12-10. Дата фактической реализации: 2026-12-10.
- Ветка/контекст: `feat/redesign-engineering`, задача P1 (безопасность и приватность).
- Основание: ТЗ «ПрактикУМ+ 2.0» §0.4, §4.1, §4.2, §4.4, §4.5, §4.7, §5.2, §6.1–6.6, §14.2, §14.4; `docs/audit/API_INVENTORY.md`; `docs/decisions/ADR-0001-project-baseline.md`; `docs/decisions/OPEN_DECISIONS.md`.
- Зона ADR: решение по AuthN/AuthZ/RBAC/audit-модели и его фактическая реализация в P1.

## Что реализовано фактически (P1, 2026-12-10)

Реализовано (принято в рамках P1, требует подтверждения владельцем):

- Локальные учётные записи + серверные auth-сессии в HttpOnly-cookie (`praktikum_sid`) и double-submit CSRF (`praktikum_csrf` + `X-CSRF-Token`): `backend/app/api/auth.py`, `backend/app/core/deps.py`, `backend/app/core/security.py`.
- Роли `student|teacher|methodist|admin`, проверка текущего пользователя и ролей, owner/scope-доступ к учебным сессиям (студент — только свои; teacher — свои и привязанных студентов через `teacher_students`; admin — все; methodist — не получает доступ к чужим сессиям по умолчанию): `backend/app/core/deps.py`, `backend/app/repositories/users.py`.
- Auth endpoints: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` (`backend/app/api/auth.py`). Публично по контракту P1 остаются только `GET /api/health`, `GET /api/models`, `POST /api/auth/login` (см. `docs/plan/P1_CONTRACT.md`).
- Персистентность пользователей/auth-сессий/аудита/связей teacher-student в БД: `backend/app/db/models.py` (`users`, `auth_sessions`, `audit_events`, `teacher_students`), `backend/app/db/session.py`, `backend/app/repositories/auth.py`, `backend/app/repositories/audit.py`, `backend/app/repositories/users.py`.
- Аудит фиксирует события входа (успех/неуспех) и выхода без паролей/токенов (`backend/app/api/auth.py`, `backend/app/repositories/audit.py`).

Отклонения от первоначального предложения:

- **Хеширование пароля:** вместо Argon2id (предпочтение ADR/TЗ) используется stdlib `hashlib.scrypt` (формат `scrypt$n$r$p$salt$hash`, параметры RFC 7914: `n=2**14, r=8, p=1`, `dklen=32`) — `backend/app/core/security.py`. Причина: air-gapped установка, внешние wheel'ы/зависимости недоступны, а `hashlib.scrypt` есть в stdlib Python 3.12. Последствия: нет зависимости от `argon2-cffi`; парольная проверка остаётся замедленной и соль случайная; параметры проверяются/ограничиваются в коде (не в конфиге); миграция на Argon2id потребует поддержки двух форматов хеша и плана пере-хеширования при следующем входе; fallback `bcrypt` не внедрялся.
- **Объём аудита в P1 уже матрицы ADR:** фактически зафиксированы login success/failure и logout; события доменных действий сессий/vision/content/access-admin предусмотрены схемой/контрактом, но полнота их записи должна подтверждаться по коду маршрутов и тестам.
- **Rate limiting/lockout на вход:** не реализован (есть только выравнивание времени ответа и однотипная ошибка); остаётся открытым риском.
- **Политика 403/404:** для недоступных/чужих учебных сессий фактически используется `404` (`backend/app/core/deps.py`), что соответствует предложению ADR и не раскрывает существование объекта.

## Context

### Фактическое состояние (as-is)

По `docs/audit/API_INVENTORY.md` и коду backend (`backend/app/main.py`, `backend/app/api/*.py`) в системе 9 анонимных HTTP endpoint'ов, все зарегистрированы без auth dependency:

| Метод | Путь | Фактический риск доступа |
|---|---|---|
| GET | `/api/health` | Анонимный; раскрывает режим/провайдеры/edition/clinic flag. |
| GET | `/api/cases` | Анонимный список кейсов. |
| GET | `/api/cases/{case_id}` | Анонимный доступ к публичной карточке кейса. |
| POST | `/api/sessions/start` | Анонимный старт сессии; владелец не фиксируется. |
| GET | `/api/sessions/{session_id}` | Анонимное чтение состояния по знанию UUID. |
| POST | `/api/sessions/{session_id}/message` | Анонимная запись сообщения в любую сессию по UUID. |
| POST | `/api/sessions/{session_id}/action` | Анонимная запись действия в любую сессию по UUID. |
| POST | `/api/sessions/{session_id}/debrief` | Анонимное завершение/получение отчёта по UUID. |
| GET | `/api/models` | Анонимный каталог моделей. |
| POST | `/api/vision/analyze` | Анонимная загрузка изображения/вопроса (до 5 МБ). |

Ключевые факты из кода:

- `backend/app/main.py` подключает только health/cases/sessions/models/vision, CORS `allow_credentials=True`, `allow_origins=[settings.frontend_origin]`, без auth middleware.
- `backend/app/models/schemas.py`: `SessionStartRequest` содержит только `case_id`; `SessionState` содержит `session_id`, `case_id`, `messages`, `actions_taken`, `red_flags_triggered` (включая `description`), `available_actions`, `vitals`, но не содержит owner/user/scope/version.
- `backend/app/services/case_engine.py`: сессии хранятся в in-memory singleton (`dict` + `Lock`), идентификатор — `uuid4()`, владелец не хранится, проверка доступа отсутствует, конкурентные мутации записи не защищены целиком.
- `backend/app/services/scoring.py`: `ScoreReport` возвращается по session_id без проверки владельца/роли.
- `backend/app/api/vision.py`: файл читается в память и не сохраняется, но endpoint анонимный и не аудируется.
- Ошибки — FastAPI default `{"detail": ...}`; нет 401/403/429, нет request_id, нет audit log.
- `docs/audit/API_INVENTORY.md` фиксирует риски: отсутствие AuthN/RBAC/resource-scope/audit (критический), раскрытие `SessionState.red_flags_triggered[].description` по UUID, отсутствие owner/version/schema_version у сессии.

ТЗ (§6.2, §6.3, §4.7, §14.2) требует проверку RBAC и scope на backend, audit log критичных действий, owner/version у сессии и отрицательные тесты на подстановку ID.

## Decision

### 1. Принципы (фиксируются этим ADR)

1. **AuthN/AuthZ обязательны на backend** для всех не-публичных ресурсов. Frontend не является границей доверия (ТЗ §4.1, §6.2).
2. **Доступ = роль + scope ресурса**. Роль недостаточна без проверки владения/назначения/группы (ТЗ §6.2).
3. **Идентичность берётся только из серверного principal** (сессия/БД), никогда из body/query/path полей `user_id`, `role`, `owner_id`, `teacher_id`, `is_admin` (ТЗ §6.2).
4. **Deny by default**: новый endpoint защищён по умолчанию; публичность — явное исключение.
5. **Минимизация данных**: в ответах и audit — только необходимые поля; тексты диалогов/документов/медиа/секреты не логируются (ТЗ §6.3, §6.4, §14.4).
6. **Демо-режим GitHub Pages остаётся анонимным read-only** и не получает реальный backend-доступ к ПДн/сессиям (ТЗ §6.1, §14.2).

### 2. Роли и матрица доступа

Роли (ТЗ/домен): `student`, `teacher`, `methodist`, `admin`, `guest_demo` (только demo-сборка, не роль реального backend runtime).

Ниже — матрица для **существующих** endpoint'ов и для ближайших категорий, вытекающих из ТЗ. «Предложение, требует утверждения» помечает правила, где ТЗ задаёт принцип, но не фиксирует детальную продуктовую политику.

| Роль | Что может (существующие endpoint'ы / поля) | Что не может |
|---|---|---|
| `student` | `GET /api/health` (только базовый статус; детали провайдеров — предложение ограничить, требует утверждения). `GET /api/cases`, `GET /api/cases/{case_id}` только по назначенным/опубликованным кейсам в своём scope (предложение; ТЗ §5.2/6.2 требует scope). `POST /api/sessions/start` только для назначенного кейса; owner берётся из principal. `GET/POST /api/sessions/{session_id}/message|action|debrief` только для **своей** сессии. `GET /api/models` — только после auth (предложение). `POST /api/vision/analyze` только если feature разрешена и пользователь аутентифицирован; лимиты/rate limit обязательны. Видит `SessionState`/`ScoreReport` только своей сессии и только в публичной проекции. | Не видит чужие `session_id`. Не видит `fact_sheet`, `checklist`, `tutor_hints`, скрытые `red_flags`, внутренние критерии скоринга, answer keys, промпты, retrieval context, model metadata сверх разрешённого. Не может передавать/менять owner/role. Не управляет пользователями/контентом/назначениями. Не вызывает admin/teacher endpoints. |
| `teacher` | Всё, что относится к преподавательскому обзору в scope своих групп/курсов (предложение): чтение сессий/ScoreReport студентов своей группы/курса, просмотр таймлайна сессии, подтверждение/override черновика оценки (будущий endpoint). `GET /api/cases*` для кейсов, назначенных его курсам/группам. `GET /api/health` (ограниченный). | Не видит сессии/оценки чужих групп. Не меняет роли, пользователей, глобальные настройки, контент-паки/глоссарий вне разрешённого процесса. Не получает сырые секреты/токены/полные промпты. Не имеет права на прямой доступ к чужой сессии по ID без scope. |
| `methodist` | Работа с контентом (будущие content/case/exercise/library endpoints): просмотр/редактирование черновиков контента, импорт/валидация пакетов, атрибуция, публикация по процессу (предложение). `GET /api/models` и ограниченный health для проверки конфигурации. | Не читает студенческие сессии, сообщения, попытки, ScoreReport и иные учебные данные студентов как класс по умолчанию. Доступ к агрегатам/обезличенной аналитике — только отдельным решением (предложение, требует утверждения). Не управляет ролями/учётками. |
| `admin` | Управление пользователями, ролями, группами, назначениями, конфигурацией, просмотр audit log, технические операции. Доступ ко всем ресурсам в рамках администрирования. | Не может обходить audit log. Не может читать/экспортировать запрещённые поля (пароли, токены, сырые секреты). Не должен использовать admin-доступ для обычной учебной деятельности без необходимости; каждое критичное действие аудируется. |
| `guest_demo` (только frontend demo build) | Только статический demo-контент через `VITE_DEMO_MODE=true` и `frontend/src/api/demo.ts`: локальные демо-кейсы/сценарии без backend. | Никакого доступа к реальному backend, реальным пользователям, реальным сессиям, ПДн, загрузкам, экспорту, audit, админ-функциям. Никаких сетевых вызовов к production API. |

Матрица для существующих endpoint'ов (целевая):

| Endpoint | student | teacher | methodist | admin | guest_demo |
|---|---:|---:|---:|---:|---:|
| `GET /api/health` | allow (минимальный ответ) | allow (минимальный) | allow (минимальный) | allow (расширенный диагностический ответ только в доверенном контуре — предложение) | нет backend |
| `GET /api/cases` | allow (только назначенные/опубликованные, proposal) | allow (scope курсов) | allow (content scope) | allow | demo local |
| `GET /api/cases/{case_id}` | allow (scope) | allow (scope) | allow (content scope) | allow | demo local |
| `POST /api/sessions/start` | allow (owner=self) | deny (proposal) | deny | allow при техподдержке/тесте (аудит) | нет |
| `GET /api/sessions/{session_id}` | owner only | group/course scope | deny | allow (аудит) | нет |
| `POST /api/sessions/{id}/message` | owner only | deny | deny | deny в обычном режиме (proposal) | нет |
| `POST /api/sessions/{id}/action` | owner only | deny | deny | deny в обычном режиме (proposal) | нет |
| `POST /api/sessions/{id}/debrief` | owner only | read/report scope по группе (proposal) | deny | allow (аудит) | нет |
| `GET /api/models` | allow authenticated (proposal) | allow | allow | allow | нет |
| `POST /api/vision/analyze` | allow authenticated + feature flag | allow authenticated + feature flag | allow authenticated + feature flag | allow + audit | нет |

Любое `deny` возвращает 401 (не аутентифицирован) или 403/404 по политике раскрытия (см. п.3).

### 3. Модель доступа к ресурсам

#### 3.1. Владение и scope

- **Session** принадлежит студенту: `owner_user_id` обязателен (ТЗ §4.7, §5.2).
- Session привязывается к `case_id` и опубликованной версии кейса (`case_version_id`/assignment context) при старте (ТЗ §5.2).
- **Teacher** видит сессии только в пределах своих групп/курсов (`group_id/course_id/enrollment/assignment` связь) — не «все сессии».
- **Methodist** имеет доступ к контентным сущностям (`cases`, `case_versions`, `content_packs`, `exercises`, `attributions`), но не к пользовательским сессиям/диалогам по умолчанию.
- **Admin** имеет технический доступ ко всем ресурсам, но все критичные действия и чтения чувствительных ресурсов аудируются (предложение для read-аудита: минимум для session/content/admin/export; требует утверждения объёма).
- **Guest demo** не является principal backend и не имеет resource scope в БД.

#### 3.2. Правила проверки (owner-or-scope)

Для каждого защищённого endpoint выполняется цепочка:

1. **Authenticate**: валидная серверная сессия/учётка активна. Иначе `401`.
2. **Authorize role**: роль principal разрешена для операции. Иначе `403`.
3. **Authorize resource scope**: ресурс загружен и проверен на владение/назначение.
   - `session`: `session.owner_user_id == principal.user_id` ИЛИ teacher имеет scope на группу/курс этой сессии ИЛИ admin.
   - `case`: опубликован и назначен студенту/курсу/группе; методист/admin — по content-scope.
   - `attempt/review/export`: владелец или преподаватель/admin по scope.
4. **State/feature check**: статус сессии, feature flag, лимиты, версия.
5. **Audit**: фиксируется попытка/результат для критичных действий.

Политика ответа при отсутствии доступа к чужому ресурсу (предложение, требует утверждения): для session-like ресурсов возвращать `404` чтобы не раскрывать существование чужого ID; для админских сущностей внутри админ-зоны — `403`. Выбор зафиксировать в API contract.

#### 3.3. Где именно в коде (слой FastAPI)

Предлагаемое размещение (предложение, согласовано с ТЗ §6.1 «Создать `core/security.py`, `core/rbac.py`, `api/auth.py`...»):

- `backend/app/core/security.py` — хэширование паролей, проверка пароля, создание/валидация server session token/cookie payload, CSRF helpers, константы security headers.
- `backend/app/core/rbac.py` — enum ролей, permission predicates (`can_read_session`, `can_start_session`, `can_review_session` и т.д.), проверки scope.
- `backend/app/api/deps.py` (или `core/dependencies.py`) — FastAPI dependencies:
  - `get_db()` / unit of work;
  - `get_current_principal()` — читает cookie/session id, загружает пользователя, проверяет active/revoked/expiry; при отсутствии/невалидности -> 401;
  - `require_authenticated`;
  - `require_roles({Role.student, ...})`;
  - `get_session_for_access(session_id, principal)` — загружает сессию и применяет owner-or-scope; не принимает owner_id из запроса.
- `backend/app/api/auth.py` — login/logout/me/change-password/bootstrap-admin (по отдельной процедуре).
- Роутеры (`cases.py`, `sessions.py`, `vision.py`, `models.py`, `health.py`) — подключают dependencies в сигнатурах endpoint'ов; бизнес-логика не дублирует парсинг auth.
- `backend/app/services/*` / `repositories/*` — получают уже проверенный `principal`/`user_id` и resource IDs; не доверяют входным DTO по вопросам доступа.
- `backend/app/db/models.py` / `repositories/session_repo.py` — поля `owner_user_id`, `case_version_id`, `status`, `version`, timestamps, индексы по owner/case/status.

Это сохраняет проверку доступа на границе API и в resource lookup, а не в frontend и не в случайных местах handler'ов.

### 4. Механизм аутентификации (on-prem, air-gapped)

#### Выбор (один): локальные учётные записи + серверные сессии (cookie)

**Статус выбора:** предложение, требует утверждения.

**Решение:** использовать локальные учётные записи в БД + серверные opaque sessions в HttpOnly cookie.

Как работает (целевое поведение):

- Пользователь логинится по локальному `login` + `password` на `POST /api/auth/login`.
- Backend проверяет парольный хэш, создаёт server-side session record (`session_id` случайный, `user_id`, `created_at`, `expires_at`, `revoked_at`, `ip/device` метаданные по минимально необходимому составу), отдаёт cookie.
- Cookie: `HttpOnly`, `Secure` (в HTTPS/production), `SameSite=Lax` (или `Strict`, если не ломает UX; решение фиксируется при реализации), `Path=/`, ограниченный TTL.
- Каждый защищённый запрос проверяет server session в БД/хранилище сессий; отключённый пользователь, отозванная или истёкшая сессия не проходят.
- Logout отзывает текущую сессию. Админ/смена роли/сброс пароля могут отзывать все активные сессии пользователя (предложение).
- CSRF: для cookie-auth на state-changing endpoints требуется CSRF token (double-submit или synchronizer token, привязанный к auth session) + проверка `Origin`/`SameSite` (предложение, требует утверждения конкретного механизма).

#### Почему этот выбор для air-gapped вуза

- Не требует внешнего IdP, OAuth, интернета, облачных KMS/identity сервисов.
- Поддерживает немедленный отзыв доступа (требование ТЗ 6.1/6.2 о disabled user/revocation) без сложной чёрной списка JWT.
- Снижает риск утечки токена: токен непрозрачный, не доступен JS (`HttpOnly`), не хранится в localStorage (ТЗ 6.1).
- Проще аудитировать и операционно сопровождать в пилоте/колледже.
- Совместим с offline-first и локальной БД (SQLite/PostgreSQL по ADR persistence).

#### Что НЕ выбираем и почему

- **JWT access/refresh в браузере как основной механизм** — не выбираем сейчас. Причины: отзыв/смена роли/блокировка требуют серверного состояния (blacklist/version), возрастает сложность ротации и хранения; риск ошибочного хранения в localStorage/URL; больше поверхность ошибок (alg/iss/aud/sub/jti/clock skew). JWT уместен как отдельный сервисный токен для не-browser интеграций, но это не текущая потребность.
- **OAuth/OIDC/SSO с внешним провайдером** — не выбираем для базового on-prem контура: противоречит air-gapped/локальной автономности и добавляет внешнюю зависимость. (Локальный OIDC/LDAP может быть рассмотрен позже отдельным ADR, требует утверждения.)
- **Basic Auth** — не выбираем: пароль уходит в каждом запросе, хуже UX/управление сессиями/отзыв.
- **Общий demo-пароль / авто-вход в реальном runtime** — запрещено ТЗ 6.1.
- **Доверие `user_id/role` из frontend** — запрещено ТЗ 6.2.

#### Пароли

- Хранение паролей: только стойкий password hash, никогда plaintext.
- Алгоритм: **Argon2id** (предпочтение ТЗ 6.1). Реализация — проверенная библиотека (предложение: `argon2-cffi`), зависимость и версия фиксируются отдельно при внедрении.
- Параметры: профиль по текущему OWASP Password Storage Cheat Sheet для Argon2id; использовать не ниже рекомендованного минимума OWASP-класса для Argon2id, значения зафиксировать в конфиге и проверить по ресурсам целевого сервера при внедрении. Конкретные числовые параметры не хардкодить в коде без ADR/config review; в этом ADR числовые значения сверх рекомендаций OWASP-класса не изобретаются.
- Fallback: только если Argon2id зависимость не может быть согласована — `bcrypt` с документированным современным профилем (ТЗ 6.1). Fallback требует отдельной записи в ADR/конфиге и теста совместимости.
- Дополнительно (ТЗ 6.1): нормализация и уникальность login, защита от перебора (rate limit + задержка/временная блокировка + audit), безопасная процедура создания первого администратора, отсутствие секретов в git/logs/URL.

### 5. Audit log

#### 5.1. Минимальный набор событий

| Категория | Событие (предложение имени) | Когда |
|---|---|---|
| Auth | `auth.login.success` / `auth.login.failure` | Успешный/неуспешный вход. |
| Auth | `auth.logout` | Явный выход. |
| Auth | `auth.session.revoked` | Отзыв сессий (logout all, disable user, admin action). |
| Session | `session.start` | Старт учебной сессии по кейсу. |
| Session | `session.message` | Отправка сообщения студентом (факт события, без текста). |
| Session | `session.action` | Фиксация учебного действия. |
| Session | `session.debrief` | Запрос/формирование чернового debrief. |
| Vision | `vision.analyze` | Запрос на vision-анализ (без изображения и вопроса). |
| Export | `export.requested` / `export.completed` / `export.failed` | Экспорт отчёта/данных (когда появится). |
| Content | `content.changed` | Создание/изменение/публикация/импорт контента/кейса/пака. |
| Access admin | `access.role.changed` / `access.user.disabled` / `access.user.enabled` / `access.assignment.changed` | Изменение прав/ролей/назначений/статуса учётки. |
| Security | `access.denied` | Отказ по RBAC/scope/rate limit (минимально, без шума DoS; предложение по порогу). |

Имена событий — предложение, требует утверждения в реализации (важна стабильность контракта).

#### 5.2. Что пишем (минимум)

Обязательные поля:

- `event_id` (UUID/ULID).
- `occurred_at` (UTC).
- `actor_user_id` (nullable для неуспешного login, если пользователь не определён).
- `actor_role` (на момент события, если известна).
- `action` (строковый код события).
- `resource_type` / `resource_id` (например, `session`, `case`, `user`, `export_job`).
- `outcome` (`success` / `denied` / `failure`).
- `request_id` / correlation id.
- `source_ip` / `user_agent` — **не писать по умолчанию в открытом виде**; предложение: хранить только усечённый/хэшированный сетевой атрибут или не хранить вовсе, если это не требуется политикой безопасности (требует утверждения по ПДн/безопасности).
- `meta` — только безопасные атрибуты (например, `case_id`, `session_status`, `reason_code`, `feature_flag`, `file_size_bytes`, `mime_type`, `content_pack_version`, `role_from`, `role_to`).

Запрещено писать: тексты сообщений, вопросы к vision, содержимое файлов/изображений/аудио, документы, промпты, retrieval chunks, пароли, токены, cookie, секреты, сырые заголовки Authorization.

#### 5.3. Где храним

- Таблица `audit_events` в основной БД (SQLite/PostgreSQL в соответствии с ADR persistence). Append-only на уровне приложения.
- Запись в audit выполняется в той же бизнес-операции для критичных admin/content/access действий, где это возможно; для login failure/denied — best-effort с гарантией отсутствия чувствительных данных.
- Доступ к просмотру audit — только admin (и, при утверждении, security auditor роль в будущем; сейчас не вводится).
- Защита от обычного редактирования через UI: нет endpoint'ов update/delete audit; DB grants/роль приложения ограничиваются insert/select (предложение для PostgreSQL; для SQLite — только прикладной контроль).

#### 5.4. Срок хранения

ТЗ требует определить сроки (§6.4), но конкретный срок не фиксирует. Предложение (требует утверждения):

- Audit log: 1 год онлайн + архив до 3 лет (или срок, установленный локальной политикой вуза/заказчика).
- Сессии/попытки: срок обучения + 1 год (предложение).
- Backup audit/DB: шифрование и срок по политике заказчика.
- До утверждения — не удалять audit автоматически без документированной retention-задачи.

### 6. Что нельзя логировать и как обеспечить на уровне кода

#### Нельзя логировать

- ПДн сверх минимально необходимого идентификатора пользователя/роль-связки.
- Тексты диалогов студента/пациента/тьютора, содержимое кейсов/документов, аудио, изображения, вопросы/ответы vision как сырой контент.
- `fact_sheet`, `checklist`, `tutor_hints`, `answer_key`, правильные варианты, скрытые red flags в свободном тексте.
- Пароли, password hashes в логах, JWT/сессии cookie, CSRF tokens, API keys, секреты конфигурации.
- Полные prompts, tool arguments с пользовательским контентом, retrieval chunks, stack traces с payload.

#### Как обеспечить

1. **Схема audit-события с allowlist**: Pydantic/ORM схема `AuditEventCreate` разрешает только фиксированные поля; `meta` валидируется по ключам (allowlist) и скалярным типам/коротким enum/code.
2. **Санитайзер/редактор логов**: централизованный фильтр logging для маскирования `authorization`, `cookie`, `password`, `token`, `secret`, `content`, `message`.
3. **Запрет логирования request/response bodies** для auth/sessions/vision/export endpoints; логировать только method, path template, status, request_id, actor_id, latency.
4. **Раздельные DTO**: внутренние DTO с контентом не передавать в audit service; audit service принимает только IDs/outcome/meta codes.
5. **Тесты на утечки**: contract/security tests проверяют, что audit rows и captured logs не содержат запрещённых ключей/подстрок (см. п.8).
6. **Code review rule**: любые новые поля audit/meta проходят review на ПДн/секреты.
7. **Хранение изображений vision**: не сохранять на диск (уже соблюдается), не писать в audit/логи, не класть в exception detail.

### 7. Миграция без поломки demo-режима

#### Принцип

- **GitHub Pages demo** остаётся статическим, анонимным, read-only, без backend и без реальных данных. Он использует `VITE_DEMO_MODE=true` и `frontend/src/api/demo.ts`.
- **Backend runtime** (локальный/пилотный/production-like) переходит на обязательную аутентификацию.

#### Этапы (предложение)

1. **Схема и сервисы**: добавить users/groups/enrollments/sessions owner/version/audit_events таблицы и репозитории; добавить `core/security.py`, `core/rbac.py`, `api/auth.py`, `api/deps.py`.
2. **Совместимость frontend**: добавить auth state только для backend-режима; demo-режим не запрашивает `/api/auth/*`.
3. **Bootstrap администратора**: отдельная CLI/one-off команда или защищённая init-процедура при первом запуске; без дефолтного пароля, без авто-входа в реальном runtime.
4. **Постепенное включение endpoint'ов**:
   - сначала `/api/auth/login|logout|me`;
   - затем защита `/api/sessions/*` (owner-or-scope);
   - затем защита `/api/cases*` по назначению/scope;
   - `/api/vision/analyze`, `/api/models` — только аутентифицированные;
   - `/api/health` оставить техническим, но минимизировать детали для неадминов (предложение).
5. **Feature flag перехода**: `AUTH_ENFORCE=true` по умолчанию для non-dev runtime; временный `AUTH_ENFORCE=false` допустим только для локальной разработки с синтетическими данными и отдельным предупреждением в логах (предложение, требует утверждения; в production/demo-backend запрещён).
6. **Данные**: существующие in-memory сессии не мигрируются (эпhemeral). При включении DB-персистентности новые сессии создаются с owner. Старые анонимные сессии после релиза не поддерживаются.
7. **Demo build**: CI GitHub Pages продолжает собирать frontend с `VITE_DEMO_MODE=true`; backend auth изменения на него не влияют.

#### Обратная совместимость

- Публичный контракт demo (`demo.ts`) сохраняется.
- Backend API получает breaking change по auth (401/403/404 вместо анонимного доступа) — это ожидаемо и должно быть отражено в API docs и frontend error handling.

### 8. Тесты, которые докажут требования

Обязательные contract/security tests (минимум 10):

1. `test_auth_login_success_and_failure_are_audited` — успешный вход создаёт audit event; неуспешный вход создаёт audit event без пароля/login-secret; ответ не раскрывает, существует ли пользователь.
2. `test_protected_endpoints_require_authentication` — все защищённые endpoints (`/api/cases*`, `/api/sessions*`, `/api/vision/analyze`, `/api/models` по принятой политике) без auth возвращают `401`.
3. `test_student_cannot_read_other_users_session_by_id` — студент A получает `404`/`403` (по политике) на `GET /api/sessions/{id}` сессии студента B; тело не содержит сообщений/оценки чужой сессии.
4. `test_student_cannot_post_message_or_action_to_other_users_session` — POST message/action/debrief по чужому `session_id` отклоняется, состояние чужой сессии не меняется.
5. `test_student_cannot_start_session_for_unassigned_case` — `POST /api/sessions/start` с case_id вне scope отклоняется; owner берётся из principal, переданный `user_id/owner_id` в body игнорируется/отвергается.
6. `test_teacher_scope_limited_to_own_groups` — преподаватель видит сессии своей группы и не видит чужую группу; подстановка ID не работает.
7. `test_methodist_cannot_access_student_sessions` — роль methodist не имеет доступа к session endpoints и не получает SessionState/ScoreReport.
8. `test_disabled_user_cannot_use_existing_session_after_revocation` — после disable/revoke существующая server session не авторизует запросы.
9. `test_session_state_does_not_leak_hidden_case_fields` — `SessionState`/case public DTO не содержат `fact_sheet`, `checklist`, `tutor_hints`, скрытые `red_flags` определения, answer keys; проверка allowlist-рекурсией по сериализованному ответу.
10. `test_audit_log_has_no_sensitive_payloads` — audit записи для login/message/action/debrief/vision/content/role change не содержат `password`, `token`, `cookie`, `content`, `message`, `prompt`, `image`, `answer`, `fact_sheet`, `retrieval`.
11. `test_vision_analyze_requires_auth_and_rate_limit` — анонимный запрос отклоняется; лимит размера/MIME сохраняется; событие audit не содержит изображение/вопрос.
12. `test_demo_mode_has_no_backend_auth_dependency` — frontend demo build не вызывает `/api/auth/*` и не требует backend; backend auth enforcement не ломает статический demo режим (отдельный frontend/e2e smoke).

Дополнительно после реализации (не блокер этого ADR): тесты CSRF, ротации сессий, password hashing profile, brute-force lockout, audit immutability.

## Consequences

### Положительные

- Закрывается критический риск анонимного доступа к сессиям и учебным данным (ТЗ §6.2).
- Появляется основа для owner/scope, audit, преподавательского review и безопасного пилота.
- Server-side sessions дают простой отзыв доступа и соответствуют air-gapped контуру.
- Demo GitHub Pages остаётся рабочим и изолированным от backend.

### Негативные / стоимость

- Потребуются новые таблицы/миграции (users, groups, enrollments, auth sessions, audit_events, owner/scope поля сессий).
- Frontend backend-режим получит auth state и обработку 401/403/CSRF.
- Нужны операционные процедуры: bootstrap admin, сброс пароля, backup, retention.
- Часть текущих тестов/клиентов сломается (ожидаемое breaking change для анонимных вызовов).

### Риски при неправильной реализации

- Утечка данных через «защищённый» endpoint без resource-scope проверки.
- Ложное чувство безопасности при JWT без реального revocation.
- Утечка ПДн/контента в audit/logs.
- Поломка demo-режима из-за смешения demo и real auth.

## Alternatives

| Альтернатива | Почему не выбрана сейчас |
|---|---|
| JWT access+refresh в cookie/localStorage | Сложнее безопасный revoke/rotation; выше риск утечки/ошибочной интеграции. Не лучший default для air-gapped пилота. |
| JWT access+refresh с server-side blacklist | Фактически добавляет состояние как у server sessions, но оставляет сложность JWT. |
| Локальный OAuth2/OIDC (Keycloak/LDAP) | Возможно для зрелого контура, но избыточно для MVP/pilot и требует отдельной эксплуатации; не базовая потребность ТЗ. |
| Только Basic Auth | Нет нормального lifecycle сессии, слабый UX, сложнее revoke/CSRF модель. |
| Полностью анонимный доступ + только network isolation | Не выполняет ТЗ §6.2/6.3 и не защищает от внутреннего злоупотребления/ошибки IDOR. |

## Migration

1. Утвердить ADR (роли, cookie-session механизм, политика 403/404, retention).
2. Ввести модель данных пользователей/ролей/scope и audit (отдельный ADR/миграция persistence).
3. Реализовать auth backend (`core/security.py`, `core/rbac.py`, `api/auth.py`, deps) и тесты.
4. Привязать `SessionState` к owner/version/schema_version; убрать анонимный доступ к сессиям.
5. Обновить frontend backend-mode (login/logout/me, 401/403 handling), не затрагивая `VITE_DEMO_MODE` demo flow.
6. Включить audit events и запрет чувствительных логов.
7. Обновить `docs/api.md`, `.env.example`, runbook bootstrap-admin.

## Follow-up

- ADR/решение по persistence сессий (owner, version, state schema migration, SQLite/PostgreSQL) — согласовать с §5.2.
- ADR по error envelope/request_id (единый формат ошибок, 401/403/404/409/429/503).
- ADR по CSRF механизму для cookie-auth (точный механизм и тесты).
- ADR по retention/backup/удалению учебных данных и audit.
- Решение по policy ответа `403` vs `404` для чужих ресурсов.
- Решение по объёму audit для read-доступа (особенно admin/teacher).

## Open questions

1. Кто является источником истины по пользователям/группам/курсам в пилоте (ручное администрирование, CSV/импорт, локальный каталог)?
2. Нужна ли интеграция с локальным LDAP/AD/SSO вуза в следующей итерации (on-prem, без внешнего облака)?
3. Какая политика для несуществующего/чужого `session_id`: `404` для всех не-owner или `403` для авторизованного без scope?
4. Какой срок хранения для audit log, учебных сессий, попыток и backup утверждает заказчик?
5. Должен ли преподаватель видеть полный таймлайн сообщений студента или только агрегированный разбор/оценку в рамках группы?
6. Может ли методист видеть обезличенную аналитику по сессиям без доступа к содержимому диалогов?
7. Нужен ли rate limit/lockout на уровне приложения, reverse proxy или обоих слоёв?
8. Кто и по какой процедуре создаёт первого администратора в закрытом контуре?
9. Требуется ли обязательная запись audit на чтение чувствительных ресурсов (session/report/export) или только на изменение?
10. Какие требования по ПДн/локальным нормативным актам вуза применимы к учебным идентификаторам и логам доступа? (Юридическое подтверждение — у заказчика/юриста, не в коде.)
