# P1 PLAN — Foundation (ПрактикУМ+ 2.0)

**Статус:** план (без реализации)  
**Дата:** 2026-12-10  
**Ветка:** `feat/redesign-engineering` (текущая, не менять)  
**Основание ТЗ:** `C:\Users\diorl\AppData\Local\Temp\opencode\uploads\8c8b0e2b-765c-45e8-9849-c5c52babc33f\AGENTS (1).md`, §0, §2, §4, §5, §6, §7.5, §12, §13 (T0.1–T0.5, T12.1 частично), §14, §18, §19, §20, §22.  
**Фактический baseline (прочитано):** `docs/audit/BASELINE_AUDIT.md`, `docs/audit/FILE_MAP.md`, `docs/audit/API_INVENTORY.md`, `docs/audit/SECURITY_AND_LICENSES.md`, `docs/audit/TEST_BASELINE.md`, `docs/decisions/ADR-0001-project-baseline.md`, `AGENTS.md`, `README.md`, `docs/api.md`, `backend/app/main.py`, `backend/app/config.py`, `backend/app/models/schemas.py`.

## 0. Ограничения плана

- План покрывает **только P1 (Foundation, §12.1: WS-0 + WS-11 minimum)**. P2–P8 не детализируются.
- Код не меняется этим документом; коммиты не делаются.
- Существующие API/DTO не ломаются скрытно: изменения контракта только через ADR + миграцию + contract tests (§0.2, §4).
- Ничего не считать реализованным без тестов и реального пользовательского/системного сценария (§0.1).
- Рекомендации ниже помечены как **«предложение»** и не являются решением заказчика/методиста/юриста.

### Непроверенные/отсутствующие артефакты (факт)

| Артефакт | Статус | Влияние на план |
|---|---|---|
| `docs/audit/FRONTEND_ACCEPTANCE.md` | отсутствует (не найден в `docs/audit/`) | Frontend acceptance-критерии P1 берутся из §14.5, §15, §19 и факта `frontend/DESIGN_CONTRACT.md`; перед P1 UI-задачами нужно создать/уточнить. |
| `docs/audit/CONTENT_FORMAT.md` | отсутствует | Канонический формат контента берётся из §7.5, `scripts/validate_content.py`, `content/cases/*`, `backend/app/data/*`, расхождений в `BASELINE_AUDIT.md`/`FILE_MAP.md`; фиксация формата — отдельная задача P1. |
| `docs/decisions/OPEN_DECISIONS.md` | отсутствует | Блокирующие решения ниже извлечены из §20 ТЗ и помечены как требующие переноса в `docs/decisions/OPEN_DECISIONS.md` (предложение: создать в первой задаче P1). |

---

## 1. Блокирующие решения (из §20 ТЗ; перенести в OPEN_DECISIONS)

Легенда: «Безопасный default» — что можно делать до решения, не блокируя независимые задачи. «Блокирует» — какие WP нельзя начинать/закрывать без решения.

| # | Вопрос (§20) | Владелец решения | Блокирует WP/задачи | Безопасный default до решения | Что должно быть зафиксировано |
|---|---|---|---|---|---|
| D1 | SQLite или PostgreSQL на пилоте? | владелец проекта + техлид/админ инфраструктуры | WP-DB (финальный выбор prod-профиля), T11.1 runbook для multi-user | **Предложение:** SQLite для dev/однопользовательского пилота + единый Repository interface и Alembic-миграции, совместимые с PostgreSQL; не объявлять multi-user production-ready без нагрузочного теста (§5.3). | Число пользователей/параллельных сессий, профиль развёртывания, критерий перехода на PostgreSQL. |
| D2 | Целевая ОС и способ установки? | владелец проекта + админ | WP-OPS/CI (матрица), T11.1 install/update | Сохранять существующие Windows scripts (`scripts/install.ps1`, `scripts/start.ps1`, `scripts/health.ps1`) и не ломать Linux-совместимость путей/команд; Docker не вводить до решения (§20). | Серверная ОС, политика Docker, права администратора, каталог установки. |
| D3 | GPU-профиль? | владелец проекта + техлид | Не блокирует P1 (P1 = mock/local smoke). Блокирует P5/P7/P8. | Mock + CPU smoke tests; никакого выбора/закупки модели по предположению. | Бюджет, VRAM/RAM, число одновременных пользователей, целевые модели. |
| D4 | Приоритет специальностей? | владелец продукта + методист | WP-CONTENT (приоритет миграции/проверки кейсов) | Сохранить текущие 4 специальности/существующие кейсы; порядок новых кейсов не выдумывать. | Приоритет пилота, дисциплины, какие кейсы обязательны для демо. |
| D5 | Кто утверждает TA2/русские лейблы? | методист/предметный ответственный | WS-1/P3, частично WP-CONTENT (атрибуция/статусы review) | Любой машинный/непроверенный перевод — `requires_review`; публикация запрещена. | Ответственный, процедура утверждения/замещения. |
| D6 | МКБ-11 в пилоте? | методист + юрист/владелец | P4/WS-5 (не P1) | МКБ-11 выключена (`*_ENABLED=false`), не индексировать/не публиковать. | Требования учебной программы, условия WHO/локального runtime. |
| D7 | Источники клинических рекомендаций? | методист + юрист | P4/WS-3/WS-5 (не P1) | Индексировать/публиковать только конкретные проверенные версии после решения; в P1 RAG не включать. | Перечень документов, владелец актуализации, право использования. |
| D8 | DentalSegmentator weights? | юрист + техлид | P7/WS-7 (не P1) | Сегментация выключена; никаких весов/скачиваний. | Лицензия кода/весов/данных, допустимое использование. |
| D9 | TCIA коллекции? | юрист + методист/техлид | P7/WS-7 (не P1) | DICOM lab выключен. | Конкретные коллекции, лицензии, de-id validation. |
| D10 | Retention и backup? | владелец данных/админ + юрист (ПДн) | WP-DB (политика хранения), WP-AUDIT, T11.1 backup/restore | Не хранить аудио/сырые медиа; минимальные учебные данные; логи без содержимого диалогов/секретов (§6.3, §6.4). | Сроки хранения, RPO/RTO, роли доступа, процедура удаления/экспорта. |
| D11 | Аналитика? | владелец продукта + юрист/ответственный по ПДн | P6/WS-9 (не P1) | Агрегация с подавлением малых групп; не считать анонимной без проверки. | Минимальные показатели, политика доступа. |
| D12 | Юридический статус продукта? | юрист/руководство | Внешний пилот/релиз (не блокирует локальную dev-разработку P1) | Только учебный симулятор; без клинической практики; обязательный дисклеймер (§1.3, §21). | Правовая/регуляторная оценка назначения и функциональности. |

**Решения, реально блокирующие старт конкретных P1-задач:** D1 (финализация DB-профиля для production-runbook, но не блокирует код Repository interface), D2 (матрица CI/установки), D4 (какой кейс считать эталонным для демо), D10 (retention для audit/session/backup). Остальные D3/D5–D9/D11/D12 не блокируют P1, но требуют держать соответствующие модули выключенными.

---

## 2. Рабочие пакеты P1 (независимые, с зонами файлов)

### Сводка WP

| WP | Название | Сложность | Можно параллельно с | Жёсткие зависимости |
|---|---|---:|---|---|
| WP-00 | Контрактный каркас P1 (ADR/решения/контракты/карта) | S | стартует первым; после согласования контракта распараллеливает WP-01..07 | T0.0 артефакты (есть) |
| WP-DB | Persistence/БД/репозитории/миграции | L | WP-SEC, WP-CONTENT, WP-DOC (после WP-00) | WP-00 |
| WP-AUTH | Auth + RBAC + resource scope + audit | L | WP-CONTENT, WP-SEC, WP-DOC (частично) | WP-00, WP-DB (схема users/sessions/audit) |
| WP-CONTENT | Контентный конвейер (канон, валидация, атрибуция, demo parity) | M | WP-DB, WP-SEC, WP-DOC | WP-00 |
| WP-SEC | Provider hardening + offline enforcement + config/flags | M | WP-DB, WP-CONTENT, WP-DOC | WP-00 |
| WP-API | Контракт API/ошибки/версионирование поведения | M | WP-CONTENT (после схемы ошибок) | WP-00; координация с WP-DB/WP-AUTH для роутеров |
| WP-TEST | Тесты/CI/quality gates | M | начинается параллельно (каркас), завершается последним | WP-00; финальная зелёность зависит от WP-DB/AUTH/CONTENT/SEC/API |
| WP-DOC | Документация/лицензии/операционные инструкции (минимум) | S | параллельно со всеми | WP-00; финальная сверка после остальных |

> **Предложение по владению файлами:** один WP = один владелец на запись. Общие файлы (`backend/app/models/schemas.py`, `frontend/src/api/client.ts`, `frontend/src/types.ts`, `frontend/src/api/demo.ts`, `backend/app/main.py`, `docs/api.md`) меняются только через WP-API/WP-00 контрактный PR/коммит по согласованному мини-контракту (§12.3).

### WP-00 — Контрактный каркас P1 (интеграционный)

- **Цель:** зафиксировать границы P1, снять неоднозначность по отсутствующим артефактам и не допустить параллельных конфликтов в контрактах.
- **Объём:**
  - Создать `docs/decisions/OPEN_DECISIONS.md` по структуре §20 (вопрос, варианты, риск, safe default, статус, дата).
  - Создать ADR P1: **предложение** `docs/decisions/ADR-0002-p1-foundation-scope.md` (scope P1, контрактная стратегия, feature flags, порядок миграции). Имена ADR — предложение; если команда использует другой нейминг, сохранить ссылочность.
  - Зафиксировать контракт error envelope, правила auth/error codes, правила versioning для `SessionState`/миграций (только спецификация/ADR, без ломки кода).
  - Уточнить зоны файлов и «запрещённые для параллельной правки» файлы.
- **Зона файлов:** `docs/decisions/OPEN_DECISIONS.md` (новый), `docs/decisions/ADR-0002-p1-foundation-scope.md` (новый, предложение), `docs/plan/P1_PLAN.md` (только этот документ, уже создан), `docs/api.md` (только раздел плана изменений/пометка as-is; фактическая правка — WP-API), `docs/audit/TEST_BASELINE.md` (не переписывать исторический baseline; обновления — отдельным приложением при необходимости).
- **Зависимости:** T0.0 готов. Блокирующие решения D1/D2/D4/D10 — зафиксировать как open с safe default.
- **DoD (§19, применимые):** baseline/карта подтверждены (есть); архитектурные решения зафиксированы в ADR; документация отражает факт; известные ограничения перечислены.
- **Сложность:** S.
- **НЕ входит:** реализация auth/DB/контента, массовое обновление `docs/api.md`, изменение кода.

### WP-DB — Persistence / БД / репозитории / миграции

- **Цель:** заменить in-memory хранение сессий на персистентное, мигрируемое, тестируемое хранилище без нарушения публичных DTO.
- **Объём (P1):**
  - Ввести `backend/app/repositories/` (`base.py`, `session_repo.py`) и реализации `InMemorySessionRepository` (тесты) + `SqlSessionRepository` (runtime) (§5.2).
  - Добавить `backend/app/db/` (`session.py`, `models.py`/эквивалент) и Alembic-миграции (`alembic/`, `alembic.ini`).
  - Персистентность сессий: создание с владельцем (placeholder до WP-AUTH — безопасный технический owner/anonymous context, но без подмены реального auth), загрузка, optimistic concurrency (`version`), `state_schema_version`, timestamps, безопасная миграция старого JSON, восстановление после рестарта.
  - Перевести `CaseEngine`/session API на repository interface; убрать зависимость бизнес-логики от глобального dict как источника истины.
  - SQLite для dev/pilot по default; Postgres-совместимость через интерфейс/миграции (решение D1 фиксировать в ADR).
  - Минимальный backup/restore runbook для SQLite-файла (скрипт/инструкция) — без production DB ops сверх P1.
- **Зона файлов (предложение):**
  - Новые: `backend/app/db/**`, `backend/app/repositories/**`, `backend/alembic/**` или `alembic/**` (по фактической структуре), `backend/tests/test_session_repository.py`, `backend/tests/test_session_migrations.py`.
  - Изменяемые: `backend/app/services/case_engine.py`, `backend/app/api/sessions.py` (только wiring на repo/service), `backend/app/config.py` (DB URL/настройки), `backend/pyproject.toml` (если нужны Alembic/SQLAlchemy runtime deps — уже частично есть), `.env.example`, `docs/api.md` (описание поведения persistence/ошибок).
  - Не трогать: `frontend/**` (кроме согласованного поля version в DTO — только через WP-API), `backend/app/api/auth.py` (ещё нет), content scripts.
- **Зависимости:** WP-00. D1 (safe default = SQLite + PG-compatible interface). Для привязки owner — интерфейсный контракт с WP-AUTH.
- **DoD (§19):** персистентные сессии; проверенные миграции и восстановление; `SessionState` совместим внешне, но хранение версионировано (§4.7); тесты на restart/recovery/concurrency/conflict; backup/restore проверен для выбранного pilot-профиля.
- **Сложность:** L.
- **НЕ входит:** полноценные users/groups/enrollments UI, JWT, RBAC, аналитика, PostgreSQL tuning/HA.

### WP-AUTH — Auth + RBAC + resource scope + audit

- **Цель:** закрыть критический security-разрыв: анонимный доступ ко всем endpoint'ам и отсутствие владельца сессии.
- **Объём (P1):**
  - `backend/app/core/security.py`, `backend/app/core/rbac.py`, `backend/app/api/auth.py` (§6.1, §6.2).
  - Минимум endpoints: login/logout/me (+ refresh/revocation стратегия по ADR; без небезопасного demo-пароля в runtime).
  - Модели/таблицы users (+ минимальные groups/courses/enrollments только если нужны для scope уже в P1; иначе owner-only scope + роль/assignment stub с ADR). **Предложение:** P1-minimum = users + roles + session owner + teacher/admin scope заглушка, где безопасно; groups/enrollments полноценно — если укладывается без расползания.
  - RBAC dependency на всех защищённых endpoints; resource-scope проверка для sessions/cases (owner, назначение).
  - Audit events для auth, denied access, session start/message/action/debrief, изменений ролей/конфигурации (минимум фактически реализованного).
  - Отрицательные тесты: чужая сессия по ID, преподаватель чужой группы, методист не админ, отключённый пользователь после revoke.
  - Frontend auth state + `/login` маршрут только в рамках контрактного среза (не ломая demo mode).
- **Зона файлов (предложение):**
  - Новые: `backend/app/core/security.py`, `backend/app/core/rbac.py`, `backend/app/api/auth.py`, `backend/app/services/auth_service.py` (или эквивалент), `backend/app/repositories/user_repo.py`/`audit_repo.py`, `backend/tests/test_auth.py`, `backend/tests/test_rbac_scope.py`, `backend/tests/test_audit.py`, `frontend/src/pages/Login.tsx` (+ css), `frontend/src/api/auth.ts` или расширение `client.ts` по контракту.
  - Изменяемые: `backend/app/main.py` (подключение router/auth middleware), `backend/app/api/cases.py`, `sessions.py`, `models.py`, `vision.py` (dependencies), `backend/app/models/schemas.py` (auth DTO), `frontend/src/api/client.ts`, `frontend/src/types.ts`, `frontend/src/App.tsx`, `frontend/src/components/Layout.tsx`, `.env.example`, `docs/api.md`.
  - Осторожно: `frontend/src/App.tsx` — зона конфликта; только через WP-AUTH после согласования маршрута.
- **Зависимости:** WP-00, WP-DB (таблицы users/sessions/audit, repo). D10 (retention audit).
- **DoD (§19):** auth/RBAC/resource scope работают на backend; audit не хранит тексты учебных диалогов и секреты; negative tests на роли/scope; секреты не в Git/логах/frontend bundle.
- **Сложность:** L.
- **НЕ входит:** SSO/LDAP, сложная иерархия организаций, self-service регистрация, аналитика преподавателя (P6), права на контент-паки сверх минимального admin/methodist.

### WP-CONTENT — Контентный конвейер (канон, валидация, атрибуция, demo parity)

- **Цель:** убрать split-brain контента (`backend/app/data` vs `content/cases` vs `frontend/src/api/demo.ts`) и подготовить единый безопасный источник для P1.
- **Объём (P1):**
  - Зафиксировать канонический формат кейса/чек-листа (ADR/док): **предложение** — канон в `content/` + адаптер/сборка в runtime-формат; demo использует тот же канон/генерируемый артефакт.
  - Привести `scripts/validate_content.py` в соответствие с выбранным каноном и фактическими файлами (сейчас 74 ошибки из-за формата — см. `TEST_BASELINE.md`); сделать понятные schema checks.
  - Устранить расхождение backend runtime (1 кейс) / demo (3 кейса) / content (3 кейса, другой формат) — минимально: один канонический кейс для runtime + остальные помечены draft/quarantined или мигрированы в канон.
  - Создать `content/attribution.yaml` (минимум для существующих контентных артефактов/диаграмм/моделей) и зафиксировать статусы лицензий «проверено/не проверено» (§7.5).
  - Не делать автоматическую публикацию непроверенного контента.
- **Зона файлов (предложение):**
  - Изменяемые: `content/cases/*.json`, `content/checklists/*.json`, `content/rubric.md` (только формат/метаданные), `scripts/validate_content.py`, `backend/app/data/*.json` (или замена механизмом загрузки), `backend/app/services/case_store.py`, `frontend/src/api/demo.ts` (только данные/адаптер, без изменения контракта API), `docs/cases.md`, `docs/CONTENT_VALIDATION.md`.
  - Новые: `content/attribution.yaml`, `docs/audit/CONTENT_FORMAT.md` (предложение: закрыть отсутствующий артефакт), `docs/content/CONTENT_PACK_SPEC.md` (минимальный P1 draft) — если не конфликтует с WP-DOC.
  - Не трогать: auth/DB/security core, роутеры кроме case loading контракта.
- **Зависимости:** WP-00. D4 (приоритет кейсов для демо). D5/D6–D9 не входят.
- **DoD (§19):** единый контентный источник; нет скрытого рассинхрона двух копий кейсов; валидатор проходит на канонических файлах; demo parity для поддерживаемых кейсов; атрибуция/статусы проверки присутствуют.
- **Сложность:** M.
- **НЕ входит:** полноценный pack import/подпись/zip pipeline (это задел P2+), RAG-индексация, перевод TA2, медицинские новые кейсы.

### WP-SEC — Provider hardening + offline enforcement + config/flags

- **Цель:** сделать offline/local-only свойство проверяемым, а конфигурацию — типобезопасной.
- **Объём (P1):**
  - Усилить `backend/app/config.py`: typed settings, явные defaults, строгий парсинг bool/enum, проверка обязательных секретов в non-demo runtime, allowlist локальных endpoints.
  - Ввести/формализовать feature flags (из §16) и гарантировать, что выключенная функция не активируется truthy-строкой.
  - Провайдеры: сохранить интерфейсы (`backend/app/providers/base.py`, `vision_base.py`); запретить внешние URL в runtime-конфиге по умолчанию; mock остаётся default.
  - Offline enforcement: runtime проверка запрета внешнего egress (минимум запрет не-loopback endpoint для model providers; плюс тест). Сетевой guard в коде не заменяет infra-изоляцию — зафиксировать в docs.
  - Убрать/ограничить лишнюю поверхность: **предложение** — пересмотреть `httpx` в runtime deps, если не используется (сейчас declared but unused; факт в `SECURITY_AND_LICENSES.md`).
  - Обновить `.env.example` безопасными значениями.
- **Зона файлов (предложение):**
  - Изменяемые: `backend/app/config.py`, `backend/app/providers/factory.py`, `backend/app/providers/vision_factory.py`, `backend/app/providers/mock.py`, `backend/app/providers/vision_mock.py`, `backend/app/main.py` (настройка CORS/flags без бизнес-логики), `.env.example`, `backend/pyproject.toml` (только обоснованно).
  - Новые: `backend/app/core/offline.py` (или эквивалент), `backend/tests/test_offline_egress.py`, `backend/tests/test_config_flags.py`, `docs/security/OFFLINE_MODEL.md` (минимум).
  - Не трогать: frontend UI, кроме `.env`-контрактных имён при необходимости.
- **Зависимости:** WP-00. D2/D10 частично для deployment-политики.
- **DoD (§19):** mock детерминирован; нет cloud fallback и внешнего egress (в рамках проверяемого контура P1); feature flags выключают функции безопасно; `.env.example` без секретов; секреты отсутствуют в Git/логах.
- **Сложность:** M.
- **НЕ входит:** реальные Ollama/vLLM интеграции с нагрузкой (P5/P10), SBOM-подпись, firewall/namespace enforcement как продуктовая автоматизация.

### WP-API — Контракт API / ошибки / совместимость

- **Цель:** стабилизировать API-контракт P1 без скрытых breaking changes.
- **Объём (P1):**
  - Ввести единый error envelope/маппинг ошибок (согласовать с `docs/api.md` или обновить docs под фактический контракт через ADR).
  - Привести `docs/api.md` к фактическому состоянию после P1 (сейчас сильно расходится — `API_INVENTORY.md`).
  - Зафиксировать public DTO allowlist-поведение (`CasePublic`, `SessionState`, `ScoreReport`, `VisionResult`) и запрет утечки red flag descriptions/скрытых полей.
  - Добавить contract tests (`backend/tests/test_contracts.py`) по §14.2 минимум для существующих и P1 endpoint'ов.
  - Согласовать ответ health (минимум честный `ok/degraded`, без раскрытия секретов).
  - Версионирование API не вводить насильно; **предложение** — оставить `/api` и документировать стратегию совместимости.
- **Зона файлов (предложение):**
  - Изменяемые: `backend/app/main.py` (exception handlers), `backend/app/api/*.py`, `backend/app/models/schemas.py`, `docs/api.md`, `frontend/src/api/client.ts`, `frontend/src/types.ts`.
  - Новые: `backend/app/api/errors.py` (или `core/errors.py`), `backend/tests/test_contracts.py`.
  - Координация: любые поля DTO — только после ADR/согласования с WP-DB/WP-AUTH/WP-CONTENT.
- **Зависимости:** WP-00. Пересечения с WP-DB/WP-AUTH/WP-SEC требуют последовательного merge.
- **DoD (§19):** публичные DTO не содержат закрытых полей; ошибки предсказуемы; OpenAPI/`docs/api.md` отражают факт; contract tests зелёные.
- **Сложность:** M.
- **НЕ входит:** новый публичный API для P4–P7, GraphQL/WebSocket, внешний API gateway.

### WP-TEST — Тесты / CI / quality gates

- **Цель:** сделать проверки P1 воспроизводимыми и блокирующими регрессии.
- **Объём (P1):**
  - Поддержать/уточнить команды baseline (`pytest -q`, `tsc --noEmit`, `npm run build`, demo build, `validate_content.py`, `render_atlas.mjs`).
  - Добавить отсутствующий `npm` script для demo build **или** задокументировать фактическую команду в `docs/audit/TEST_BASELINE.md`-приложении/README (не переписывая исторический факт). **Предложение:** добавить `build:demo` в `frontend/package.json` только если это не конфликтует с активными frontend-задачами.
  - Добавить CI workflow (GitHub Actions) для P1 gate: backend tests, frontend typecheck/build, content validation, atlas render. Отдельный job/шаг для offline-egress tests.
  - Добавить contract/security tests: публичный case DTO, session ownership (после WP-AUTH), draft/provisional invariants, offline no-external-egress, demo no-network smoke (минимум статический/контрактный).
  - Не удалять и не ослаблять существующие 29 тестов.
- **Зона файлов (предложение):**
  - Новые/изменяемые: `.github/workflows/ci.yml` (новый), `backend/tests/test_contracts.py`, `backend/tests/test_offline_egress.py`, `backend/tests/test_config_flags.py`, `frontend/package.json` (только script `build:demo`, по согласованию), `docs/audit/TEST_BASELINE.md` (не трогать исторический раздел; при обновлении — новый dated section/appended baseline) или новый `docs/audit/TEST_BASELINE_P1.md`.
  - Не трогать: бизнес-код, кроме тестируемых hook'ов.
- **Зависимости:** WP-00. Тесты добавляются параллельно, но финальный CI зелёный после WP-DB/AUTH/CONTENT/SEC/API.
- **DoD (§19):** обязательные команды проходят; contract/security tests добавлены; существующие тесты не ослаблены; CI блокирует регрессии P1.
- **Сложность:** M.
- **НЕ входит:** E2E playwright/cypress full suite (можно задел), нагрузка 25/50, визуальные снапшоты.

### WP-DOC — Документация / лицензии / runbooks (минимум P1)

- **Цель:** привести документацию к фактическому состоянию P1 и закрыть license/compliance пробелы, не заявляя лишнего.
- **Объём (P1):**
  - Создать/обновить: `docs/decisions/OPEN_DECISIONS.md`, `THIRD_PARTY.md` (прямые deps + статус лицензий), `CHANGELOG.md` (с даты P1), `docs/security/OFFLINE_MODEL.md`, `docs/operations/INSTALL.md`, `docs/operations/BACKUP_RESTORE.md` (минимум для SQLite pilot).
  - Обновить `README.md` только фактами (команды, ограничения, demo/real режимы).
  - Зафиксировать лицензионные статусы для контента/диаграмм/моделей-метаданных (совместно с WP-CONTENT).
  - Не объявлять лицензии подтверждёнными без evidence.
- **Зона файлов (предложение):**
  - Новые: `THIRD_PARTY.md`, `CHANGELOG.md`, `docs/security/OFFLINE_MODEL.md`, `docs/operations/INSTALL.md`, `docs/operations/BACKUP_RESTORE.md`, `docs/decisions/OPEN_DECISIONS.md` (если не создан WP-00).
  - Изменяемые: `README.md`, `docs/api.md` (в координации с WP-API), `docs/architecture.md` (только фактические обновления P1), `docs/PROJECT_OVERVIEW.md` (осторожно, большой файл; только факты).
  - Не трогать: код.
- **Зависимости:** WP-00; финализация после WP-DB/AUTH/SEC/CONTENT.
- **DoD (§19):** документация отражает фактическое состояние; новые env/зависимости описаны; runbook install/backup/restore есть; license report/provenance не скрывают неизвестное.
- **Сложность:** S.
- **НЕ входит:** юридическое заключение, полная SBOM автоматизация, маркетинговые материалы.

---

## 3. Матрица конфликтов по общим файлам

| Файл/зона | Риск конфликта | Владелец изменений (предложение) |
|---|---|---|
| `backend/app/models/schemas.py` | высокий | WP-API (интегратор) по готовым mini-контрактам от WP-DB/AUTH/CONTENT |
| `backend/app/main.py` | высокий | WP-API/WP-SEC (по очереди: config/errors/routers mount) |
| `backend/app/api/sessions.py` | высокий | WP-DB сначала (persistence), затем WP-AUTH (deps/scope), затем WP-API (errors) |
| `backend/app/services/case_engine.py` | высокий | WP-DB |
| `backend/app/config.py` | средний | WP-SEC, согласование с WP-DB/WP-AUTH |
| `frontend/src/api/client.ts`, `frontend/src/types.ts` | высокий | WP-API + WP-AUTH (только контрактные изменения) |
| `frontend/src/api/demo.ts` | средний | WP-CONTENT (данные) + WP-API (контракт) |
| `frontend/src/App.tsx` | высокий | WP-AUTH (login route) отдельно от других UI-веток |
| `docs/api.md` | высокий | WP-API финализирует, WP-DOC не трогает параллельно |
| `.env.example` | средний | WP-SEC собирает финальную версию |
| `README.md` | низкий/средний | WP-DOC |

---

## 4. Порядок слияния и параллелизации

### 4.1. Строгая последовательность

1. **WP-00 (контрактный каркас)** — сначала: OPEN_DECISIONS, ADR P1, зоны файлов, error/versioning контракт.
2. **WP-DB (persistence каркас)** — до WP-AUTH, т.к. auth требует устойчивых users/sessions/audit и owner-bound session storage (§5.2, §6.2, §12.2).
3. **WP-API (контракт ошибок/handlers)** — до массовой правки роутеров в WP-AUTH, чтобы не плодить локальные форматы ошибок.
4. **WP-AUTH** — после WP-DB и базового WP-API error/dependency каркаса.
5. **WP-TEST финальный gate + WP-DOC финальная сверка** — после feature WP.

### 4.2. Что можно параллельно

После WP-00 (контракт согласован):

- **Параллельно A:** WP-DB + WP-SEC + WP-CONTENT + WP-DOC(черновики) + WP-TEST(каркас CI/тестов).
- **Параллельно B (после merge WP-DB + каркаса WP-API):** WP-AUTH + WP-CONTENT (если не трогает sessions/auth) + WP-DOC.
- **Параллельно C (после WP-AUTH):** WP-TEST security/RBAC contract tests + WP-DOC runbooks + WP-API финальная документация.

### 4.3. Граф зависимостей P1

```text
T0.0 (есть)
  └─ WP-00 Контракт/ADR/OPEN_DECISIONS
       ├─ WP-SEC config/offline/flags/provider hardening
       ├─ WP-CONTENT канон/валидация/атрибуция/demo parity
       ├─ WP-DB repos+SQL+migrations+session persistence
       │    ├─ WP-API error envelope + session DTO/versioning wiring
       │    │    └─ WP-AUTH auth+RBAC+scope+audit
       │    │         └─ WP-TEST security/contract/RBAC финал
       │    └─ WP-TEST persistence/migration/recovery tests
       ├─ WP-TEST CI/командный каркас (ранний)
       └─ WP-DOC черновики -> финальная сверка
```

### 4.4. Правило интеграции

- Один интегратор на P1 (роль: tech lead/maintainer). **Предложение:** интегратор принимает только WP с зелёными целевыми тестами и обновлённой документацией.
- Merge по маленьким вертикальным PR/коммитам: DB каркас → session wiring → error contract → auth → content canon → tests/CI → docs.
- Запрещено параллельно менять `schemas.py`, `client.ts`, `types.ts`, `demo.ts`, `main.py`, `App.tsx` без заранее записанного контракта (см. §12.3).

---

## 5. Минимальный пилот P1 (безопасная демонстрация)

### 5.1. Наименьший набор WP

**Минимум для безопасной локальной demo (dev/pilot, не production):** WP-00 + WP-SEC + WP-CONTENT + WP-DB (session persistence/recovery) + WP-TEST (базовый gate) + WP-DOC (минимум).

**Минимум для контролируемого multi-user пилота:** добавить WP-AUTH + negative RBAC/scope tests + backup/restore runbook + решение D1/D2/D10.

### 5.2. Что можно показать без auth (только локальная/демо среда, synthetic data)

- Запуск backend/frontend локально (`scripts/start.ps1` или эквивалент), health endpoint.
- Каталог кейсов и публичная проекция без `fact_sheet/checklist/tutor_hints/red_flags` (проверяется contract tests).
- Прохождение учебного кейса: старт сессии → сообщение → действие → debrief (draft).
- `ScoreReport` как черновик (`draft=true`, `draft_notice`) — без итоговой оценки.
- Vision mock с `provisional=true`, `requires_verification=true`.
- Demo mode (`VITE_DEMO_MODE=true`) без backend.
- Персистентность сессии после перезапуска (если WP-DB включён).
- Offline guard: отказ не-loopback/внешнего model endpoint в runtime-конфигурации + тест.

### 5.3. Что НЕЛЬЗЯ показывать/обещать без auth

- Любой доступ нескольких реальных пользователей к одному инстансу.
- Персональные учебные кабинеты, «мои сессии», назначение групп/курсов как защищённую функцию.
- Просмотр чужих сессий/результатов с контролем доступа (сейчас невозможно доказать).
- Teacher/admin workflow как защищённый контур.
- Любую обработку реальных ПДн/данных пациентов.
- Production-ready эксплуатацию, публичную сеть, открытый endpoint.

### 5.4. Критерий demo-go (предложение)

Demo разрешается только если: все P1 gates зелёные; используются синтетические данные; включён дисклеймер (§1.3/§21 ТЗ); auth отсутствует => инстанс только локальный, single-user, без реальных ПДн; в README явно написано ограничение.

---

## 6. Что нельзя делать в P1

| Запрет | Почему | Где зафиксировано |
|---|---|---|
| Клинический контур / помощь реальным пациентам / диагностика / лечение / дозировки | Продукт — учебный симулятор, не медицинское изделие | §1.3, §21 |
| Реальные модели/веса/датасеты с непроверенной лицензией или неизвестным происхождением | Юридический/комплаенс риск; код и веса лицензируются отдельно | §0.4, §7.4, §7.5, D8/D9 |
| Любые облачные LLM/embedding/ASR/TTS/SaaS вызовы в runtime | Local-only/offline политика | §0.4, §6.5, §19 |
| Внешний egress в runtime (кроме явно разрешённого loopback model endpoint по решению) | Нарушение offline/безопасности | §6.5, WP-SEC |
| Авто-утверждение AI-результатов, оценок, переводов, сегментации | Human-in-the-loop обязателен | §0.1, §0.4, §4.2–§4.4, §10.2 |
| Хранение сырого аудио/изображений/DICOM/ПДн без утверждённой политики | Приватность и безопасность | §0.4, §6.4, D10 |
| Скрытые поля кейса/answer keys в frontend/public API | Утечка эталонов | §4.1, §4.5, §14.2 |
| Прямые SQL/HTTP к модели из бизнес-логики в обход провайдеров/репозиториев | Нарушение архитектуры | §3.1, §4.6, AGENTS.md |
| Массовый рефакторинг несвязанных модулей «заодно» | Риск регрессий и конфликтов | §0.3, §0.4 |
| Удаление/ослабление тестов ради CI | Ложная готовность | §0.4, §14.6 |
| Production-deploy без решения D1/D2/D10/D12 и security gate | Неподтверждённая эксплуатационная готовность | §19, §20 |

---

## 7. Матрица рисков P1

| Риск | Вероятность | Влияние | WP | Мера/проверка |
|---|---:|---:|---|---|
| P1 стартует без OPEN_DECISIONS и команды расходятся в допущениях | высокая | высокое | WP-00 | Создать `docs/decisions/OPEN_DECISIONS.md` и ADR P1 до кода; safe defaults из §1. |
| Конфликт в `schemas.py`/`client.ts`/`App.tsx` при параллельной работе | высокая | высокое | WP-00, WP-API, WP-AUTH | Матрица владельцев файлов (§3), контракт-first, один интегратор. |
| In-memory сессии теряются при рестарте | уже факт | высокое | WP-DB | SQL repo + migration + restart/recovery test. |
| Сессии/оценки доступны по ID без владельца | уже факт | критическое | WP-AUTH, WP-API | Owner-bound access, RBAC deps, negative tests 403/404 policy. |
| Split-brain контента (3 источника) даёт разные кейсы в demo/backend | уже факт | высокое | WP-CONTENT | Канонический формат, валидатор, один источник истины, demo parity test. |
| `docs/api.md` расходится с кодом и ломает интеграцию | уже факт | среднее | WP-API, WP-DOC | Обновить `docs/api.md` по факту + contract tests/OpenAPI сверка. |
| Offline-политика декларирована, но egress возможен технически | средняя | высокое | WP-SEC, WP-TEST | Config allowlist + offline-egress test + doc `OFFLINE_MODEL.md`; не заявлять infra isolation без проверки. |
| Секреты/ПДн попадут в логи, .env, коммиты | средняя | критическое | WP-AUTH, WP-SEC, WP-DOC | `.env` в gitignore (есть), secret validation, audit sanitization, review checklist. |
| Миграция ломает старые сессии/формат JSON | средняя | среднее | WP-DB | `state_schema_version`, migration tests, rollback/forward recovery notes. |
| CI отсутствует и регрессии ловятся вручную | уже факт | высокое | WP-TEST | Добавить `.github/workflows/ci.yml` с P1 gates. |
| Зависимость с неясной лицензией попадёт в поставку | средняя | среднее | WP-DOC, WP-SEC | `THIRD_PARTY.md`, проверка metadata, пометка «не проверено». |
| Auth внедрён поверх нестабильного storage и ломает demo | средняя | высокое | WP-DB, WP-AUTH, WP-CONTENT | Последовательность DB→API→AUTH; demo mode сохранить; feature flag. |

---

## 8. Чек-лист приёмки P1 (проверяемые команды/артефакты)

> Выполнять из корня репозитория `D:\praktikum-iyubip` (если не указано иное). Команды фиксируют факт; ожидаемый результат — PASS/exit 0, кроме специально оговорённых negative tests.

### 8.1. Базовые quality gates (существующие)

| # | Проверка | Команда (PowerShell) | Ожидаемый результат |
|---|---|---|---|
| A1 | Backend unit/integration tests | `cd backend; .\.venv\Scripts\python.exe -m pytest -q` | exit 0; существующие тесты проходят; новые P1 тесты зелёные |
| A2 | Frontend typecheck | `cd frontend; npx tsc --noEmit` | exit 0 |
| A3 | Frontend prod build | `cd frontend; npm run build` | exit 0 |
| A4 | Frontend demo build | `cd frontend; $env:VITE_DEMO_MODE='true'; npm run build; Remove-Item Env:\VITE_DEMO_MODE -ErrorAction SilentlyContinue` | exit 0 (или эквивалентный `npm run build:demo`, если скрипт добавлен) |
| A5 | Валидация контента | `cd D:\praktikum-iyubip; python scripts/validate_content.py` | exit 0; канонические кейсы/чек-листы без ошибок |
| A6 | Рендер/валидация атласа | `cd D:\praktikum-iyubip; node scripts/render_atlas.mjs` | exit 0; SVG/предупреждения в норме |

### 8.2. P1 contract/security/offline gates (добавляемые)

| # | Проверка | Команда/проверка | Ожидаемый результат |
|---|---|---|---|
| B1 | Contract tests | `cd backend; .\.venv\Scripts\python.exe -m pytest -q tests/test_contracts.py` | exit 0; публичные DTO без секретных полей; draft/provisional инварианты |
| B2 | Offline egress test | `cd backend; .\.venv\Scripts\python.exe -m pytest -q tests/test_offline_egress.py` | exit 0; внешние HTTP/DNS/не-loopback model endpoints запрещены в тесте |
| B3 | Config/flags tests | `cd backend; .\.venv\Scripts\python.exe -m pytest -q tests/test_config_flags.py` | exit 0; truthy-string pitfalls не включают фичи |
| B4 | Auth/RBAC negative tests (если WP-AUTH в срезе) | `cd backend; .\.venv\Scripts\python.exe -m pytest -q tests/test_auth.py tests/test_rbac_scope.py` | exit 0; чужой ID/роль/scope дают deny |
| B5 | Session persistence/recovery | `cd backend; .\.venv\Scripts\python.exe -m pytest -q tests/test_session_repository.py tests/test_session_migrations.py` | exit 0; restart/recovery/version conflict покрыты |
| B6 | Demo no-backend smoke (ручной/автоматический) | Открыть demo build (`VITE_DEMO_MODE=true`) и пройти кейс до debrief; в DevTools Network нет запросов к `/api` внешнего backend | проход без backend; без внешних CDN/telemetry |

### 8.3. Документы/артефакты P1

| # | Артефакт | Критерий |
|---|---|---|
| C1 | `docs/decisions/OPEN_DECISIONS.md` | существует; содержит D1–D12 из §20 со статусом и safe default |
| C2 | ADR P1 scope | существует; фиксирует границы P1, контракты, миграции, feature flags |
| C3 | `docs/api.md` | соответствует фактическому API после P1 (ошибки/поля/статусы) |
| C4 | `.env.example` | только безопасные значения; новые переменные описаны |
| C5 | `THIRD_PARTY.md` | прямые зависимости перечислены; неизвестные лицензии помечены «не проверено» |
| C6 | `docs/security/OFFLINE_MODEL.md` | описаны локальные endpoint'ы, ограничения и что именно проверено тестом |
| C7 | `docs/operations/INSTALL.md`, `BACKUP_RESTORE.md` | воспроизводимая локальная установка и backup/restore pilot-профиля |
| C8 | `CHANGELOG.md` | есть запись P1 с фактами |

### 8.4. Security/DoD ручные проверки (P1)

- [ ] `GET /api/cases/{id}` не отдаёт `fact_sheet/checklist/tutor_hints/red_flags`.
- [ ] `ScoreReport` содержит `draft=true` и `draft_notice`.
- [ ] `VisionResult` содержит `provisional=true` и `requires_verification=true`.
- [ ] Нет секретов в git-tracked файлах (`.env` не коммитится, `.env.example` без секретов).
- [ ] Audit/logs не содержат текстов диалогов, токенов, содержимого upload.
- [ ] Feature flags выключают незавершённые модули (значения `false`, пусто, неизвестная строка — не включают).
- [ ] Существующие 29 тестов не удалены и не ослаблены.

---

## 9. Предлагаемая разбивка P1 на задачи для субагентов (после утверждения)

> Это **предложение** по декомпозиции, не старт работ. Каждый субагент получает одну bounded task (§0.3, §12.3).

| ID | WP | Задача (bounded) | Разрешённые файлы (основные) | Запрет |
|---|---|---|---|---|
| P1-00-A | WP-00 | Создать `OPEN_DECISIONS.md` + ADR P1 scope | `docs/decisions/*` | код/контракты runtime |
| P1-01-A | WP-DB | Репозитории + DB session model + Alembic каркас | `backend/app/db/**`, `backend/app/repositories/**`, `alembic/**`, тесты DB | auth, frontend, content |
| P1-01-B | WP-DB | Перевести `CaseEngine`/sessions на repo + recovery tests | `backend/app/services/case_engine.py`, `backend/app/api/sessions.py`, тесты | auth deps, schemas кроме согласованного |
| P1-02-A | WP-SEC | Typed config + feature flags + offline guard | `backend/app/config.py`, `backend/app/core/offline.py`, `.env.example`, тесты config/offline | routers business logic |
| P1-03-A | WP-API | Error envelope + handlers + contract tests каркас | `backend/app/main.py`, `backend/app/api/errors.py`, `backend/tests/test_contracts.py`, `docs/api.md` | DB/auth бизнес-правила |
| P1-04-A | WP-CONTENT | Канон кейсов/чек-листов + починка `validate_content.py` | `content/**`, `scripts/validate_content.py`, `docs/CONTENT_VALIDATION.md`, `docs/cases.md` | backend runtime API |
| P1-04-B | WP-CONTENT | Demo/runtime parity (case_store + demo data) | `backend/app/services/case_store.py`, `backend/app/data/*`, `frontend/src/api/demo.ts` | auth, schemas |
| P1-05-A | WP-AUTH | Security core + auth endpoints + user/audit tables | `backend/app/core/**`, `backend/app/api/auth.py`, repos/models/tests auth | frontend routing, session business logic |
| P1-05-B | WP-AUTH | RBAC/scope dependencies + frontend login state | `backend/app/api/*.py` deps, `frontend/src/App.tsx`, `frontend/src/api/client.ts`, `frontend/src/types.ts`, login page | DB schema redesign |
| P1-06-A | WP-TEST | CI workflow + demo build command/doc | `.github/workflows/ci.yml`, `frontend/package.json` (только script), docs test baseline appendix | бизнес-код |
| P1-07-A | WP-DOC | THIRD_PARTY/SECURITY/OFFLINE/OPS docs | `THIRD_PARTY.md`, `CHANGELOG.md`, `docs/security/*`, `docs/operations/*`, `README.md` | runtime code |

---

## 10. Отчёт по плану

- **Количество WP:** 8 (WP-00, WP-DB, WP-AUTH, WP-CONTENT, WP-SEC, WP-API, WP-TEST, WP-DOC).
- **Что блокирует старт P1:**
  - **Не блокирует начало технической подготовки:** отсутствующие `OPEN_DECISIONS.md` / `FRONTEND_ACCEPTANCE.md` / `CONTENT_FORMAT.md` — их нужно создать/зафиксировать в WP-00/WP-CONTENT.
  - **Блокирует закрытие отдельных P1 задач (но не весь P1):** D1 (prod DB профиль/runbook), D2 (целевая ОС/установка/CI матрица), D4 (какой кейс/набор кейсов обязательны для пилотного demo), D10 (retention/RPO/RTO для audit/session/backup).
  - **Не блокирует P1, но держит модули выключенными:** D3, D5, D6, D7, D8, D9, D11, D12.
- **Минимальный пилот:** WP-00 + WP-SEC + WP-CONTENT + WP-DB + WP-TEST(базовый) + WP-DOC(минимум) для **локальной single-user demo на synthetic data**; WP-AUTH обязателен перед любым multi-user/преподавательским доступом и перед обработкой реальных ПДн.
- **Безопасные defaults (предложение):** SQLite + PG-compatible migrations; mock providers only; feature flags OFF; no egress; no audio/raw media retention; demo/local-only без auth; любой непроверенный контент/перевод = `requires_review`.
