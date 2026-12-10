# P1 Security Review — аутентификация и персистентность

Дата: 2026-12-10  
Проект: `D:\praktikum-iyubip`  
Ветка: `feat/p1-foundation`  
Область: независимый обзор безопасности по коду (auth, RBAC, CSRF, аудит, персистентность сессий).

## Метод

- Проверка выполнена по исходному коду и тестам, без запуска тестов/сборок и без изменения кода.
- Источники проверки: `docs/SECURITY.md`, `docs/plan/P1_CONTRACT.md` (разд. 3), `backend/app/core/security.py`, `backend/app/core/deps.py`, `backend/app/api/auth.py`, `backend/app/api/sessions.py`, `backend/app/main.py`, `backend/app/config.py`, `backend/app/repositories/*.py`, `backend/app/services/audit.py`, `backend/app/db/models.py`, `backend/tests/test_auth.py`, `backend/tests/test_rbac.py`, `backend/tests/test_persistence.py`, `.env.example`, `.gitignore`.
- Дополнительно выполнен точечный поиск по коду (`password`, `token`, `logger/log/print`, `safe_meta`, `AuditRepository`) для подтверждения фактов.
- Где поведение зависит от runtime/окружения/БД — помечено «не проверено».

## 1. Проверка по пунктам

### 1.1. Пароли

**Статус: соответствует (с оговорками по эксплуатационным параметрам).**

- Формат хранения: `scrypt$n$r$p$salt$hash`, соль и derived key кодируются base64. (`backend/app/core/security.py:30-48`, функция `hash_password`).
- Параметры scrypt: `n=2**14` (16384), `r=8`, `p=1`, `dklen=32`, соль 16 байт. (`backend/app/core/security.py:15-23`).
- Сравнение с постоянным временем: используется `hmac.compare_digest(derived, expected)`. (`backend/app/core/security.py:98-99`).
- Обработка битой/неподдерживаемой строки: `verify_password` возвращает `False` на неверном формате, схеме, параметрах, base64, длине hash, исключениях; не бросает исключение наружу. (`backend/app/core/security.py:51-99`).
- Защита от DoS-параметров в строке хеша: проверки `n` (степень двойки, лимит `_MAX_N=2**20`), `r*p <= _MAX_RP`, длина expected 16..128. (`backend/app/core/security.py:66-84`).
- Логирование пароля: прямого логирования/print пароля не обнаружено (поиск по `backend/app/api/auth.py`, `backend/app/core/deps.py`, `backend/app/api/sessions.py` не дал совпадений по logger/print; пароль используется только в `verify_password`). (`backend/app/api/auth.py:17,100-133`; поиск по коду).
- Выравнивание времени ответа при неизвестном email: выполняется проверка против фиктивного хеша `_DUMMY_PASSWORD_HASH`. (`backend/app/api/auth.py:30-118`).
- Пароль не возвращается в ответе: `UserPublic` формируется без секретных полей. (`backend/app/api/auth.py:37-46`; тест `backend/tests/test_auth.py:58-61,119`).

Оговорка: численные параметры scrypt фиксированы в коде (RFC 7914 interactive профиль), но их достаточность под конкретное оборудование/нагрузку не проверялась (не проверено).

### 1.2. Токены сессий

**Статус: соответствует.**

- Генерация токена: `secrets.token_urlsafe(32)` (криптографически случайный). (`backend/app/core/security.py:102-109`).
- Хранение: в БД хранится только SHA-256 hex hash (`token_hash`, unique), сырой токен в БД не пишется. (`backend/app/core/security.py:111-117`, `backend/app/repositories/auth.py:22-47`, `backend/app/db/models.py:55-67`).
- Выдача: сырой токен ставится в cookie `praktikum_sid`; в репозиторий передаётся `token_hash(session_token)`. (`backend/app/api/auth.py:135-157`).
- TTL: `expires_at = now + auth_session_ttl_hours` (по умолчанию 12 часов из конфига). (`backend/app/api/auth.py:137`, `backend/app/config.py:35`).
- Проверка активности: `get_active` выбирает только записи с `revoked_at IS NULL` и `expires_at > now`. (`backend/app/repositories/auth.py:48-60`).
- Отзыв: `revoke()` ставит `revoked_at` для одной сессии, идемпотентен; `revoke_all_for_user()` отзывает все активные сессии пользователя. (`backend/app/repositories/auth.py:62-92`).
- Logout отзывает текущую auth-сессию по hash токена из cookie. (`backend/app/api/auth.py:160-190`).
- Поведение при `is_active=false`: `get_current_user` отклоняет пользователя с `is_active=false` (401). (`backend/app/core/deps.py:48-52`). Login также отвергает неактивного (`not user.is_active`) с тем же сообщением. (`backend/app/api/auth.py:121-133`).
- Поведение при смене роли: пользователь загружается из БД на каждом запросе (`UserRepository.get`), роль проверяется по текущему значению (`require_roles` / логика доступа). Следовательно, смена роли в БД влияет на последующие запросы без переиспользования старой роли из токена. (`backend/app/core/deps.py:30-68`, `backend/app/repositories/users.py:21-24`). Факт массового отзыва auth-сессий при смене роли/деактивации в коде endpoint-ов не обнаружен (есть только метод `revoke_all_for_user`).

### 1.3. Cookie

**Статус: соответствует.**

- `praktikum_sid`: `HttpOnly=True`, `SameSite=lax`, `Secure` берётся из `settings.auth_cookie_secure` (по умолчанию `False`), `path=/`, `max_age=TTL*3600`. (`backend/app/api/auth.py:48-74`, `backend/app/config.py:32-35`).
- `praktikum_csrf`: `HttpOnly=False` (намеренно, для double-submit), `SameSite=lax`, `Secure` берётся из `settings.auth_cookie_secure`, `path=/`, `max_age=TTL*3600`. (`backend/app/api/auth.py:48-74`).
- Имена cookie в коде deps фиксированы константами `praktikum_sid` / `praktikum_csrf`; в config есть поля `auth_cookie_name`/`csrf_cookie_name`, но в проверяемом auth/deps коде используются константы из `deps.py`, а не значения из config. (`backend/app/core/deps.py:23-25`, `backend/app/config.py:32-33`, `backend/app/api/auth.py:16`).
- Очистка cookie при logout: `delete_cookie` для обеих cookie с `path=/`. (`backend/app/api/auth.py:76-80`).
- Соответствие `config.py`: флаги Secure/SameSite/TTL берутся из настроек; имена cookie в config заданы, но фактическое применение имён в runtime-коде идёт через константы `deps.py` (расхождение по источнику значения, не по фактическому имени).

### 1.4. CSRF

**Статус: частично соответствует.**

- Механизм: double-submit cookie + заголовок `X-CSRF-Token`, сравнение через `hmac.compare_digest`. (`backend/app/core/deps.py:107-122`).
- Применение: `verify_csrf` подключён как зависимость уровня роутера для `cases`, `sessions`, `vision` (`dependencies=[Depends(get_current_user), Depends(verify_csrf)]`). (`backend/app/main.py:45-49`).
- Методы: проверка пропускает только `GET/HEAD/OPTIONS` (`_SAFE_METHODS`); для остальных методов требует cookie+header и совпадение. (`backend/app/core/deps.py:27,107-122`).
- Исключение для логина: `POST /api/auth/login` находится в публичном роутере auth без `verify_csrf` зависимости, отдельного исключения в `verify_csrf` нет. (`backend/app/main.py:39-43`, `backend/app/api/auth.py:82-88`).
- Logout: `POST /api/auth/logout` находится в auth-роутере без router-level `verify_csrf`; в самом endpoint зависимость только `get_current_user`. То есть logout требует аутентифицированную cookie, но не требует CSRF-заголовок. (`backend/app/main.py:39-43`, `backend/app/api/auth.py:160-176`). Это расходится с контрактом P1 (`X-CSRF-Token` обязателен для POST/PUT/PATCH/DELETE, кроме login) (`docs/plan/P1_CONTRACT.md:65-68`).
- GET-эндпоинты, меняющие состояние, в проверяемых роутерах не обнаружены (sessions: POST/GET; auth: POST login/logout, GET me). (по коду `backend/app/api/auth.py`, `backend/app/api/sessions.py`).
- Обход: для защищённых роутеров (cases/sessions/vision) CSRF обязателен для небезопасных методов. Для logout обход возможен как cross-site POST с браузерными cookie (без чтения CSRF-cookie) при условии валидной сессии пользователя; воздействие ограничено logout (не проверено в браузере).

### 1.5. Ownership

**Статус: соответствует.**

- Проверка владения сессией вынесена в `get_owned_session(session_id, user, db)`. (`backend/app/core/deps.py:73-105`).
- `student`: доступ только если `session_row.user_id == user.id`, иначе 404. (`backend/app/core/deps.py:89-93`).
- `teacher`: доступ к своей сессии или к сессии студента при `teacher_can_view(...) == True`; иначе 404. (`backend/app/core/deps.py:95-101`, `backend/app/repositories/users.py:93-104`).
- `admin`: доступ всегда. (`backend/app/core/deps.py:86-88`).
- `methodist` и неизвестные роли: доступ к сессиям по умолчанию запрещён (404). (`backend/app/core/deps.py:103-105`).
- Чужой/недоступный объект: возвращается `404 "Сессия не найдена"` (не 403), что не раскрывает существование. (`backend/app/core/deps.py:79-105`).
- Точки применения: все session endpoints (`GET /sessions/{id}`, `POST /sessions/{id}/message`, `POST /sessions/{id}/action`, `POST /sessions/{id}/debrief`) вызывают `get_owned_session` до бизнес-логики. (`backend/app/api/sessions.py:75-146`).
- Обход через параметры запроса: `user_id` не принимается из body/query/path для выбора владельца; текущий пользователь берётся из auth-cookie через `get_current_user`. (`backend/app/core/deps.py:30-52`, `backend/app/api/sessions.py:54-66`).
- На старте сессии владелец задаётся сервером: `engine.start_session(payload.case_id, user.id)`. (`backend/app/api/sessions.py:67-71`).

### 1.6. Аудит

**Статус: частично соответствует.**

- События, которые пишутся по коду:
  - `auth.login.failure` при неизвестном email / неверном пароле / неактивном пользователе. (`backend/app/api/auth.py:106-133`).
  - `auth.login.success` при успешном входе. (`backend/app/api/auth.py:146-154`).
  - `auth.logout` при выходе. (`backend/app/api/auth.py:178-186`).
  - `session.start`, `session.message`, `session.action`, `session.debrief` в session API. (`backend/app/api/sessions.py:70,105,125,157-165`).
- Что попадает в `meta`:
  - login failure: `{"reason": "invalid_credentials"}`; пароль/токен не пишутся. (`backend/app/api/auth.py:113,130`).
  - login success/logout/session start/message/action: пустой/отсутствующий meta (в репозитории нормализуется в `{}`). (`backend/app/api/auth.py:153,185`, `backend/app/api/sessions.py:44-51`, `backend/app/repositories/audit.py:29-46`).
  - debrief: `{"max_points": report.max_points, "total_points": report.total_points}`. (`backend/app/api/sessions.py:164`).
- Фильтр чувствительных полей: в `backend/app/services/audit.py` есть `safe_meta()`/`_scrub()` и denylist чувствительных ключей (`password`, `token`, `cookie`, `content`, `message`, `image` и др.). (`backend/app/services/audit.py:38-122`).
- Фактическое использование фильтра: `safe_meta()` не используется в auth/sessions API; они пишут через `AuditRepository.add(...)` напрямую. `services/audit.record()` (который вызывает `safe_meta`) в коде не используется. (`backend/app/api/auth.py:21,96,106-154,178-186`, `backend/app/api/sessions.py:19,44-51,157-165`; поиск по `safe_meta/record(`).
- Тексты сообщений/токены/пароли в аудит не пишутся в текущих путях записи (по коду): в audit передаются ID/role/event_type/IP/нечувствительные meta. Тело сообщения в session API не передаётся в `_audit`. (`backend/app/api/sessions.py:36-52,89-106`, `backend/app/api/auth.py:106-154`).
- Тест подтверждает отсутствие пароля в audit meta при неудачном логине. (`backend/tests/test_auth.py:182-214`).

Оговорка: есть риск регрессии, потому что единый фильтр `safe_meta` не подключён к фактическим путям записи.

### 1.7. Секреты

**Статус: частично соответствует.**

- `.env` не присутствует в рабочем дереве и не отслеживается git (`git ls-files --error-unmatch .env` не находит). (`.gitignore:22-24`; проверка git/файловой системы).
- `.gitignore` исключает `.env`, `.env.*`, но оставляет `!.env.example`; также игнорирует `/data/`, `*.db`. (`.gitignore:21-35`).
- `.env.example` содержит placeholder `SECRET_KEY=change-me-in-production` и закомментированный пример DB URL с учебными кредами `praktikum:praktikum` (в комментарии). Реальных секретов/боевых токенов не видно. (`.env.example:30-36`).
- `backend/app/config.py` не содержит секретных ключей/паролей; есть значения по умолчанию для путей, origin, TTL, cookie secure flag. (`backend/app/config.py:10-40`).
- В коде нет hardcoded JWT/внешних API ключей; токены сессии/CSRF генерируются через `secrets`. (`backend/app/core/security.py:102-125`).

Оговорка: наличие placeholder `SECRET_KEY` в `.env.example` само по себе не секрет, но может быть ошибочно воспринято как используемый приложением секрет; фактическое использование `SECRET_KEY` в проверенном backend-коде не обнаружено.

### 1.8. Ошибки

**Статус: соответствует.**

- 401 при отсутствии/невалидной/отозванной/истёкшей auth-сессии и при неактивном пользователе: единый ответ `401 "Требуется вход"`. (`backend/app/core/deps.py:40-52`).
- 401 при неверных кредах: единый ответ `401 "Неверный email или пароль"` для неизвестного email, неверного пароля и неактивного пользователя. (`backend/app/api/auth.py:28-133`).
- 403 при отсутствии прав роли: `403 "Недостаточно прав"`. (`backend/app/core/deps.py:55-68`).
- 403 при CSRF: `403 "Неверный CSRF-токен"` без деталей причины (нет cookie/нет header/не совпало). (`backend/app/core/deps.py:118-122`).
- 404 для чужих/недоступных сессий: `404 "Сессия не найдена"` (без 403). (`backend/app/core/deps.py:77-105`).
- 404 для отсутствующего кейса/сессии в API: сообщения нейтральные (`Кейс не найден`, `Сессия не найдена`). (`backend/app/api/sessions.py:68-69,84-86,101-103,122-124,142-144`).
- Явной утечки stack trace/внутренних исключений в проверяемом коде не видно: обработка ошибок через `HTTPException` с контролируемыми `detail`. (`backend/app/api/auth.py`, `backend/app/api/sessions.py`, `backend/app/core/deps.py`).
- Режим `debug` есть в config (`default False`), но отдельного обработчика исключений/вывода detail по debug в проверенных файлах нет (поведение FastAPI по умолчанию не проверялось runtime). (`backend/app/config.py:23`).

### 1.9. CORS

**Статус: соответствует.**

- CORS настроен с `allow_origins=[settings.frontend_origin]` и `allow_credentials=True`; `*` не используется. (`backend/app/main.py:31-37`).
- Origin берётся из конфигурации, default `http://localhost:5173`. (`backend/app/config.py:22`).
- `allow_methods=["*"]`, `allow_headers=["*"]` при конкретном origin и credentials не дают wildcard-origin, но расширяют поверхность preflight (факт конфигурации). (`backend/app/main.py:34-36`).

## 2. Находки

1. **[Medium] Logout не защищён CSRF, хотя контракт требует CSRF для POST (кроме login).**  
   Риск: при валидной пользовательской cookie злоумышленный сайт может выполнить cross-site POST на `/api/auth/logout` и принудительно завершить сессию (logout CSRF). Утечки данных нет, но это нарушение контракта и нарушение state-changing защиты.  
   Где: `backend/app/main.py:39-43` (auth router подключён без `verify_csrf`), `backend/app/api/auth.py:160-176` (logout без CSRF dependency), контракт `docs/plan/P1_CONTRACT.md:65-68`.  
   Предложение: добавить `Depends(verify_csrf)` на logout (или подключить auth router с selective dependencies) при сохранении исключения только для `POST /api/auth/login`.

2. **[Medium] Фильтр `safe_meta` для аудита реализован, но не используется в фактических путях записи.**  
   Риск: текущие события безопасны по коду, но будущие изменения в `auth.py`/`sessions.py` могут случайно записать чувствительные поля в audit (`token`, `password`, `content` и т.п.), минуя централизованную фильтрацию.  
   Где: фильтр есть в `backend/app/services/audit.py:38-122`; реальные записи идут напрямую через `AuditRepository.add(...)` в `backend/app/api/auth.py:96,106-154,178-186` и `backend/app/api/sessions.py:44-51,157-165`.  
   Предложение: использовать единый `services.audit.record(...)` во всех путях записи аудита или применять `safe_meta` перед `AuditRepository.add`.

3. **[Low] Имена cookie в config не используются фактическим кодом deps/auth.**  
   Риск: оператор может изменить `auth_cookie_name`/`csrf_cookie_name` в настройках, но runtime продолжит использовать `praktikum_sid`/`praktikum_csrf`; это конфигурационный дрейф и возможная ошибка при эксплуатации/диагностике.  
   Где: `backend/app/config.py:32-33`, `backend/app/core/deps.py:23-25`, `backend/app/api/auth.py:16,62-74`.  
   Предложение: либо использовать значения из `settings` в deps/auth, либо удалить неиспользуемые поля из config/документации.

4. **[Low] При смене роли/деактивации пользователя активные auth-сессии не отзываются автоматически.**  
   Риск: немедленная блокировка сейчас обеспечивается проверкой пользователя в БД на каждом запросе (`is_active`/role), что корректно. Но «висячие» неотозванные session rows остаются активными по сроку до TTL; при ошибке в будущей логике проверки возможен повторный доступ. Также усложняется аудит/инвентаризация активных сессий.  
   Где: есть `revoke_all_for_user()` (`backend/app/repositories/auth.py:77-92`), но вызовов в коде нет (поиск по репозиторию); проверка доступа опирается на `get_current_user` (`backend/app/core/deps.py:48-68`).  
   Предложение: при деактивации/смене роли/смене пароля вызывать `revoke_all_for_user` в том же потоке админ-действия.

5. **[Low] В audit хранится `user_agent` и `ip` как есть, а в событиях логина failure для существующего пользователя при неверном пароле сохраняется `object_id=user.id`.**  
   Риск: это не секреты и может быть полезно для расследований, но увеличивает объём персональных/технических метаданных. `object_id` при password-mismatch косвенно подтверждает существование аккаунта внутри audit-логов (не в API-ответе).  
   Где: `backend/app/repositories/auth.py:28-45` (сохраняет ip/user_agent), `backend/app/api/auth.py:123-131` (failure с `object_id=user.id` при `password_ok`), `backend/app/api/auth.py:139-154` (success пишет ip/user_agent).  
   Предложение: зафиксировать политику в SECURITY.md (что хранится и кто имеет доступ); при необходимости минимизировать `user_agent` (усечение/хэширование) и унифицировать failure-события без `object_id`.

6. **[Low] В `AuthSessionRepository.create` нет нормализации timezone для `expires_at/now` и нет явной обработки коллизии token hash.**  
   Риск: при передаче наивного datetime возможны некорректные сравнения в зависимости от драйвера/БД; коллизия уникального `token_hash` крайне маловероятна, но обработка не описана.  
   Где: `backend/app/repositories/auth.py:22-60`, `backend/app/api/auth.py:137-145` (передаёт aware UTC).  
   Предложение: требовать aware UTC на входе (`ValueError`/assert) или нормализовать; оставить как есть, но покрыть тестом на aware datetime.

7. **[Low] Контрактное несоответствие в именовании audit-события logout.**  
   Риск: мониторинг/алерты, построенные по контрактному списку событий, могут не увидеть logout. Прямой security-impact низкий.  
   Где: код пишет `auth.logout` (`backend/app/api/auth.py:181`, `backend/app/services/audit.py:26`), а в контракте/SECURITY перечислены `auth.login.success/failure` и другие события, но logout явно не перечислен (`docs/plan/P1_CONTRACT.md:3.5/аудит-раздел в SECURITY.md:105-111`; в SECURITY есть рекомендация по типам, но не канонический список для logout).  
   Предложение: синхронизировать контракт/SECURITY с фактическим event_type (`auth.logout`) и зафиксировать канонический список.

## 3. Что не покрыто проверкой

- Runtime-поведение приложения/FastAPI/SQLAlchemy (сервер не запускался, тесты не запускались).
- Нагрузочное поведение и устойчивость к DoS (включая стоимость scrypt под реальной нагрузкой).
- Брутфорс/credential stuffing/rate limiting/lockout (вне P1 по контракту, в коде не реализовано).
- Реальная браузерная проверка CSRF/cookie (SameSite/Secure поведение в разных браузерах/проксировании).
- Безопасность хранения на диске, шифрование БД/at-rest, backup/restore, права ОС на файл SQLite.
- Сетевой периметр/HTTPS-терминация/reverse proxy заголовки (`X-Forwarded-*` не используются, но прокси-конфигурация не проверялась).
- Миграции Alembic в runtime и соответствие фактической БД схеме (проверены только модели/код).
- Конкурентные гонки (например, одновременный login/logout/revoke) на реальной СУБД/нагрузке.
- Полный аудит всех будущих endpoint-ов на предмет обязательного использования `get_current_user`/`verify_csrf`/`safe_meta`.

## 4. Итог

**3 главных находки:**
1. `POST /api/auth/logout` не проходит CSRF-проверку, хотя контракт требует CSRF для всех POST кроме login (`backend/app/main.py:39-43`, `backend/app/api/auth.py:160-176`).
2. Централизованный фильтр чувствительных полей аудита (`safe_meta`) есть, но не подключён к реальным путям записи (`backend/app/services/audit.py:38-122`, `backend/app/api/auth.py`, `backend/app/api/sessions.py`).
3. Конфигурационные cookie-имена в `config.py` не используются runtime-кодом (риск дрейфа конфигурации) (`backend/app/config.py:32-33`, `backend/app/core/deps.py:23-25`).

**Что соответствует полностью (по проверенным пунктам):**
- Пароли: scrypt-хэш формата `scrypt$n$r$p$salt$hash`, случайная соль, `hmac.compare_digest`, безопасная обработка битых строк, отсутствие логирования пароля в коде.
- Токены auth-сессий: случайный opaque token, в БД только SHA-256 hash, TTL/expiry/revoke реализованы, logout отзывает текущую сессию.
- Cookie: `praktikum_sid` HttpOnly, `praktikum_csrf` не HttpOnly, SameSite=Lax, Secure из config, path `/`.
- Ownership: проверка на сервере по текущему пользователю из cookie; чужие/недоступные сессии возвращают 404; обход через параметры запроса не обнаружен.
- Ошибки: унифицированные 401/403/404 без раскрытия лишних деталей; CSRF/credentials ошибки не раскрывают внутренности.
- CORS: `allow_credentials=True` только с конкретным `allow_origins=[frontend_origin]`, без `*`.
- Секреты: `.env` не в git и отсутствует; `.env.example` содержит только placeholders; в config секретов нет.

**Что осталось вне проверки:** runtime-поведение, нагрузка/DoS, brute-force устойчивость, браузерная проверка CSRF/cookie, шифрование/безопасность хранения БД, прокси/HTTPS-конфигурация, конкурентные гонки.

## Статус исправлений (2026-12-10)

Проверено по коду (без запуска тестов/сборок).

| Находка | Приоритет | Статус | Что сделано |
|---|---|---|---|
| Logout без CSRF (находка 1) | Medium | Исправлено | У `POST /api/auth/logout` добавлена зависимость `Depends(verify_csrf)` в `backend/app/api/auth.py` (`@router.post("/auth/logout", ..., dependencies=[Depends(verify_csrf)])`). `POST /api/auth/login` по-прежнему без CSRF-проверки (публичный endpoint, зависимости `verify_csrf` нет). Router `auth` подключён в `main.py` без router-level CSRF, поэтому исключение только для login сохраняется фактически. |
| Обход `safe_meta` при прямой записи аудита (находка 2) | Medium | Исправлено | Фильтр вынесен в `backend/app/core/sanitize.py` (`sanitize_meta`/`_scrub`, denylist чувствительных ключей). `AuditRepository.add(...)` в `backend/app/repositories/audit.py` теперь сам применяет `sanitize_meta(meta)` перед записью, поэтому прямой вызов репозитория тоже санитизирует `meta`. `backend/app/services/audit.py` делегирует фильтрацию в `sanitize_meta` (обёртка `safe_meta`) и содержит `record(...)`, но `record()` в проверенных путях auth/sessions не используется; это не обход защиты, так как репозиторий фильтрует сам. |
| Дрейф имён cookie в config (находка 3) | Low | Исправлено | Неиспользуемые поля `auth_cookie_name`/`csrf_cookie_name` удалены из `backend/app/config.py`. Имена cookie заданы константами `SID_COOKIE = "praktikum_sid"` и `CSRF_COOKIE = "praktikum_csrf"` в `backend/app/core/deps.py`; `backend/app/api/auth.py` импортирует их оттуда (единый источник имён в runtime-коде). |

**Проверка после исправлений (по сообщению координатора):** `pytest` — 58 passed; `ruff check app tests` — без замечаний. Самостоятельно тесты/сборки не запускались.

### Что осталось открытым

- **P1-Q1 (rate limiting на вход)** — не реализовано/не закрыто в рамках этого исправления. См. `docs/decisions/OPEN_DECISIONS.md`.
- **P1-Q2 (retention/очистка аудита)** — не реализовано/не закрыто. См. `docs/decisions/OPEN_DECISIONS.md`.
- **P1-Q3 (миграция/версионирование `state_schema_version`)** — не реализовано/не закрыто. См. `docs/decisions/OPEN_DECISIONS.md`.
- **P1-Q4 (teacher-доступ без групп/привязок)** — не реализовано/не закрыто. См. `docs/decisions/OPEN_DECISIONS.md`.

Также остаются открытыми пункты из раздела «4. Итог / Что осталось вне проверки» исходного отчёта (runtime-поведение, нагрузка/DoS, brute-force устойчивость, браузерная проверка CSRF/cookie, безопасность хранения БД, прокси/HTTPS-конфигурация, конкурентные гонки) и низкоприоритетные наблюдения 4–7, если они не входили в этот фикс (по коду отдельно не перепроверялись, кроме находок 1–3).