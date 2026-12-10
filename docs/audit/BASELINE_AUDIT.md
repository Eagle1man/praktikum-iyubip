# T0.0 — Baseline Audit (ПрактикУМ+ 2.0)

Дата аудита: 2026-12-10 (по среде выполнения).  
Область: фактическая инвентаризация репозитория `D:\praktikum-iyubip` по коду/файлам (не по заявлениям docs).  
Ограничение: сборки/тесты не запускались; измерения — статические (git/rg/чтение файлов).

## 0. Источники ТЗ и проекта (прочитано)

- ТЗ (загруженный файл): `C:\Users\diorl\AppData\Local\Temp\opencode\uploads\8c8b0e2b-765c-45e8-9849-c5c52babc33f\AGENTS (1).md` (124708 bytes, `Get-ChildItem`; оглавление просмотрено по `Select-String`).
- Проектные правила/документация: `AGENTS.md`, `README.md`, `docs/architecture.md`, `docs/PROJECT_OVERVIEW.md` (также просмотрены `docs/UI.md`/`docs/ATLAS.md` как контекст незакоммиченных docs).

## 1. Git / baseline-состояние

**Подтверждено (`git branch --show-current`, `git log --oneline -5`, `git status --short --branch`):**
- Текущая ветка: `feat/redesign-engineering`.
- Последние коммиты: `10efbee Убран каркас акушерского кейса из демо`, `7b01f60 Добавлен документ по инфраструктуре и мощностям для локального развёртывания`, `2b03b43 Добавлена платформа ПрактикУМ: демо, модели, vision и документация`, `bca36e9 Добавлен каркас MVP платформы ПрактикУМ`.
- Рабочее дерево грязное (незакоммиченные изменения присутствуют).

**Незакоммиченные изменения (M — modified, ?? — untracked):**
- M: `README.md`, `docs/api.md`, `docs/architecture.md`, `frontend/index.html`, `frontend/src/App.tsx`, `frontend/src/components/AsyncState.tsx`, `frontend/src/components/Layout.tsx`, `frontend/src/pages/CaseLibrary.tsx`, `frontend/src/pages/CaseSession.tsx`, `frontend/src/pages/Compare.tsx`, `frontend/src/pages/Debrief.tsx`, `frontend/src/pages/Landing.tsx`, `frontend/src/pages/Models.tsx`, `frontend/src/pages/NotFound.tsx`, `frontend/src/pages/Vision.tsx`, `frontend/src/styles.css`.
- ??: `_tmp_restore.tsx`, `docs/ATLAS.md`, `docs/CONTENT_VALIDATION.md`, `docs/PROJECT_OVERVIEW.html`, `docs/PROJECT_OVERVIEW.md`, `docs/UI.md`, `docs/atlas-preview/`, `frontend/DESIGN_CONTRACT.md`, `frontend/public/`, `frontend/src/components/RouteFallback.tsx`, `frontend/src/components/ShortcutsHelp.tsx`, `frontend/src/components/shell.css`, `frontend/src/components/ui/` (UI-kit), `frontend/src/explain/` (атлас/диаграммы), `frontend/src/motion/`, `frontend/src/pages/*.css`, `frontend/src/pages/ExplainDetail.tsx`, `frontend/src/pages/ExplainIndex.tsx`, `frontend/src/styles/`, `scripts/build_overview_html.py`, `scripts/render_atlas.mjs`, `scripts/validate_content.py`.

**Предупреждение baseline:** текущий baseline включает незакоммиченный редизайн frontend/доков/скриптов. Аудит фиксирует состояние рабочей копии, а не HEAD.

## 2. Структура репозитория (верхний уровень)

**Фактически (`Get-ChildItem -Force`):** `.git/`, `.github/`, `backend/`, `content/`, `docs/`, `frontend/`, `scripts/`, `.env.example`, `.gitignore`, `AGENTS.md`, `README.md`, `_tmp_restore.tsx`.

| Путь | Назначение (факт) | Статус |
|---|---|---|
| `backend/` | FastAPI backend, модели/провайдеры/сервисы/тесты, `pyproject.toml` | есть |
| `frontend/` | React+TS+Vite UI, demo-клиент, UI-kit/motion/explain | есть |
| `content/` | Редакционные кейсы/checklists/rubric (`content/cases/*.json`, `content/checklists/*.json`, `content/rubric.md`) | есть |
| `docs/` | Архитектура/API/overview/UI/atlas + незакоммиченные audit/overview/html | есть |
| `scripts/` | PowerShell install/start/health + python/mjs утилиты валидации/рендера | есть |
| `.github/workflows/pages.yml` | GitHub Pages deploy demo frontend (VITE_DEMO_MODE=true) | есть |
| `.env.example` | Пример env (mock-провайдеры, sqlite URL, secret) | есть |
| `_tmp_restore.tsx` | Временный файл в корне (не в gitignore-исключении по статусу) | есть, незакоммиченный |

**Наличие/отсутствие инфраструктурных артефактов:**
- `pyproject.toml`: есть (`backend/pyproject.toml`). `requirements*.txt`: не найдено. Python lock (`poetry.lock`/`uv.lock`): не найдено.
- Frontend lock: есть (`frontend/package-lock.json`).
- Docker/compose: не найдено (`Dockerfile*`, `docker-compose*`, `compose*.yml/yaml` отсутствуют).
- CI: есть только Pages deploy (`.github/workflows/pages.yml`), CI тестов/линта/типов не найдено.
- PowerShell-скрипты: есть (`scripts/install.ps1`, `scripts/start.ps1`, `scripts/health.ps1`).

## 3. Backend (факт по коду)

### 3.1 Стек и конфигурация
- Стек: Python 3.12, FastAPI, Pydantic/Pydantic Settings, SQLAlchemy+aiosqlite в зависимостях, pytest/ruff в dev (`backend/pyproject.toml`).
- Конфиг: `backend/app/config.py` (`Settings`, env из `../.env`; поля `llm_provider`, `vision_provider`, `frontend_origin`, `debug`, `app_edition`, `clinic_feature_enabled`; дефолты mock/campus/clinic off).
- Точка входа: `backend/app/main.py` (`create_app`, CORS по `frontend_origin`, роутеры `health/cases/sessions/models/vision` под `/api`).

### 3.2 Реальные слои
- API/роутеры: `backend/app/api/health.py`, `cases.py`, `sessions.py`, `models.py`, `vision.py`.
- Схемы (DTO): `backend/app/models/schemas.py` (CaseSummary/Detail/Public, SessionState, ScoreReport, ModelInfo, VisionResult и др.).
- Сервисы: `backend/app/services/case_store.py` (загрузка JSON), `case_engine.py` (сессия/диалог/действия/red flags/debrief), `scoring.py` (rule-based scoring), `model_registry.py` (статический реестр моделей).
- Провайдеры: `backend/app/providers/base.py`, `mock.py`, `factory.py`, `vision_base.py`, `vision_mock.py`, `vision_factory.py`.
- Реальных слоёв БД/репозиториев/ORM-моделей/миграций нет в `backend/app` (поиск по `sqlalchemy/create_engine/SessionLocal/sqlite/postgres` в коде app — совпадений нет; SQLAlchemy только в зависимостях `pyproject.toml`).

### 3.3 Хранение сессий
- Сессии хранятся в памяти процесса: `CaseEngine` держит `self._sessions: dict[str, SessionRecord]` и `Lock` (`backend/app/services/case_engine.py`, строки ~60-73, 249-258).
- Глобальный singleton движка: `_engine = CaseEngine()` / `get_engine()` / `reset_engine()` (`case_engine.py`).
- Персистентности, восстановления после рестарта, user ownership сессий нет.

### 3.4 Загрузка кейсов / источник данных
- Runtime backend загружает кейсы из `backend/app/data/*.json` (`DATA_DIR = Path(__file__).resolve().parents[1] / "data"`, `case_store.py`).
- В `backend/app/data/` фактически 1 файл: `nursing_chest_pain.json`.
- Публичный API отдаёт `CasePublic`/`CaseSummary` без `fact_sheet/checklist/tutor_hints/red_flags` (`case_store.py:to_public`, `api/cases.py`, схемы в `models/schemas.py`).
- Сессия содержит `available_actions` и `vitals` (`SessionState`), но не отдаёт скрытые поля кейса.

### 3.5 Тесты backend
- Файлы: `backend/tests/conftest.py`, `test_case_engine.py`, `test_case_public.py`, `test_health.py`, `test_mock_provider.py`, `test_model_registry.py`, `test_scoring.py`, `test_vision.py` (8 файлов, + `__init__.py`).
- Количество тест-функций (статически, `rg "def test_"`): 27.
- Назначение по именам/содержимому: health контракт; публичная проекция кейса/утечка скрытых полей; engine flow/action/red-flag/debrief; API session flow; mock provider; model registry/health; scoring; vision API/валидации/mock provider.

## 4. Контент: фактическое состояние и расхождения

### 4.1 Файлы контента
- `content/cases/`: `nursing-chest-pain.json`, `dentistry-syncope.json`, `pharmacy-prescription-error.json` (3 файла).
- `content/checklists/`: `nursing-chest-pain.checklist.json`, `dentistry-syncope.checklist.json`, `pharmacy-prescription-error.checklist.json` (3 файла).
- `content/rubric.md`: есть.

### 4.2 Форматы (расхождение editorial vs runtime)
- Editorial case (`content/cases/nursing-chest-pain.json`): ключи включают `id`, `level`, `briefing`, `patient`, `vitals`, `script_hints`, `student_role`, `disclaimer` (структура сценарная/демо-редакционная).
- Runtime backend case (`backend/app/data/nursing_chest_pain.json`): ключи включают `case_id`, `difficulty`, `short_description`, `patient_card`, `learning_goals`, `checklist`, `tutor_hints`, `actions[*].action_id/label/description` (структура под `CaseDetail`).
- Следствие: форматы не совпадают; backend runtime не читает `content/cases` напрямую.

### 4.3 Сколько кейсов реально отдаёт backend и использует demo
- Backend runtime data: 1 кейс (`backend/app/data/nursing_chest_pain.json`, `case_id=nursing_chest_pain`).
- Frontend demo (`frontend/src/api/demo.ts`): 3 кейса (`nursing-chest-pain-01`, `dentistry-syncope`, `pharmacy-prescription-error`; статический массив `DEMO_CASES`).
- Frontend API client (`frontend/src/api/client.ts`): при `VITE_DEMO_MODE=true` использует demo-модуль; иначе ходит в `/api/*` (`fetch` к `${API_BASE}${path}`).
- Demo deploy workflow (`.github/workflows/pages.yml`) собирает с `VITE_DEMO_MODE=true` и `VITE_BASE_PATH=/praktikum-iyubip/`.

## 5. Frontend (факт по коду)

### 5.1 Маршруты (`frontend/src/App.tsx`)
- Роуты: `/` (`Landing`), `/app` (`CaseLibrary`), `/cases` (`CaseLibrary`), `/cases/:id` (`CaseSession`), `/sessions/:id/debrief` (`Debrief`), `/explain` (`ExplainIndex`), `/explain/:slug` (`ExplainDetail`), `/models` (`Models`), `/vision` (`Vision`), `/compare` (`Compare`), `*` (`NotFound`).
- Все страницы лениво загружаются (`React.lazy` + `Suspense`) и обёрнуты `ChunkErrorBoundary`.

### 5.2 Страницы / крупные UI-блоки
- Страницы: `Landing`, `CaseLibrary`, `CaseSession`, `Debrief`, `Models`, `Vision`, `Compare`, `ExplainIndex`, `ExplainDetail`, `NotFound` (`frontend/src/pages/*`).
- Shell/компоненты: `Layout`, `AsyncState`, `RouteFallback`, `ShortcutsHelp`, UI-kit (`frontend/src/components/ui/*`: Button/Badge/Card/Panel/Tabs/Modal/Tooltip/Timeline/и др.).
- Атлас/визуализация: `frontend/src/explain/` (`ExplainerDiagram.tsx`, `explain.css`, `diagrams/{heart,lungs,pelvis,platform,prescription,tooth}.ts`, `types.ts`).
- Motion/доступность: `frontend/src/motion/*` (`Reveal`, `PageTransition`, `ScrollProgress`, `usePrefersReducedMotion` и др.).

### 5.3 Demo-режим / сеть / внешние обращения
- Demo mode переключается env `VITE_DEMO_MODE==='true'` (`frontend/src/api/client.ts`); в demo все API-функции идут в локальный `frontend/src/api/demo.ts`.
- Реальный сетевой вызов в runtime-коде: `fetch(${API_BASE}${path})` в `frontend/src/api/client.ts` (относительный `/api`).
- Внешние URL в коде/HTML (по `rg`): `frontend/index.html` og:url `https://eagle1man.github.io/praktikum-iyubip/`; `frontend/src/components/Layout.tsx` ссылка на GitHub repo; `frontend/src/api/demo.ts` содержит `source_url` на HuggingFace/GitHub (метаданные моделей, не runtime fetch). `@import url(...)`/CDN-шрифты не найдены.

### 5.4 Build/зависимости frontend
- `frontend/package.json`: react/react-dom/react-router-dom; scripts `dev/build(tsc --noEmit && vite build)/preview`.
- `frontend/package-lock.json` присутствует.
- `frontend/vite.config.ts`, `frontend/index.html` присутствуют (index.html содержит локальный mount `/src/main.tsx`).

## 6. Безопасность и приватность (факт)

- Auth/RBAC/учётки: не обнаружены (нет эндпоинтов auth, middleware auth, моделей пользователей; поиск по role/rbac/jwt/oauth/password в backend/app даёт только role сообщений/моделей, не доступ).
- БД/аудит-персистентность: не реализованы (см. §3.3, §3.2; storage только in-memory; audit trail как БД отсутствует).
- Хранение файлов: upload обрабатывается в памяти для vision (`UploadFile.read`, лимит размера/типы проверяются; файл не сохраняется на диск) (`backend/app/api/vision.py`).
- Логирование: явного логирования запросов/PII в коде app не найдено (поиск `logging/logger/audit` в backend/app — пусто). Риск: стандартные логи сервера/инфры не оценивались.
- Утечки скрытых полей в публичных DTO: для кейсов есть защита проекцией `CasePublic`/`to_public` и тест `test_case_public.py` проверяет отсутствие `fact_sheet/checklist/red_flags/tutor_hints`.
- CORS ограничен `frontend_origin` из settings (`backend/app/main.py`).
- Секреты: `.env.example` содержит `SECRET_KEY=change-me-in-production`, но в коде backend использование SECRET_KEY не найдено (не подтверждено применением).

## 7. Расхождения с ТЗ «ПрактикУМ+ 2.0» (high-level)

| Область ТЗ | Факт в baseline | Статус |
|---|---|---|
| Auth / RBAC / роли (student/teacher/admin и т.д.) | Нет auth/RBAC, нет user-модели/эндпоинтов | отсутствует |
| Персистентная БД (users/cases/sessions/audit), миграции | In-memory sessions; кейсы из JSON; SQLAlchemy не используется в app; миграций нет | отсутствует |
| Content packs / import pipeline / versioning | Есть `content/` JSON + `scripts/validate_content.py`; нет pack-импорта/БД-реестра/версий | частично |
| Attributions / лицензии контента | Для моделей есть `license_note/source_url`; для медиа/контента атрибуций не видно | частично |
| RAG / embeddings runtime | `EmbeddingProvider` в ТЗ/арх. упоминается; в коде только модельный реестр/настройки, без retrieval/index | отсутствует |
| Agent layer / tool registry / safety policy | Нет tool registry/agent orchestration; есть только case engine + mock providers | отсутствует |
| Exercises / accreditation mode | Нет сущностей/роутов упражнений/аккредитации | отсутствует |
| Library / методические материалы | Есть кейсы и explain-атлас; библиотека/методички/поиск по материалам не реализованы | частично |
| Pharma / DICOM / 3D atlas (clinical-grade) | Есть учебные SVG-диаграммы explain и demo pharma-case; DICOM/3D/фарма-модуля нет | частично (учебный atlas/demo only) |
| Voice (ASR/TTS) | В реестре моделей отмечены как planned; в runtime/API/UI нет | отсутствует |
| Teacher/admin кабинет, отчёты, PDF export | Роутов/ролей/экспорта нет (есть debrief для студента) | отсутствует |
| Offline-first/PWA sync | Нет service worker/manifest sync логики подтверждено; PWA/офлайн не реализован (manifest файл в public не проверялся детально) | не подтверждено/скорее отсутствует |
| Audit log / security events | Не найдено | отсутствует |

## 8. Риски (8–15)

| # | Приоритет | Риск | Факт/основание (файл/строка) |
|---|---|---|---|
| R1 | blocker | Baseline грязный: незакоммиченный редизайн может смешаться с задачами T0.x/T1+ | `git status --short` (см. §1); много M/?? в `frontend/`, `docs/`, `scripts/` |
| R2 | high | Нет персистентности сессий/данных: рестарт = потеря сессий, нет аудита | `backend/app/services/case_engine.py:60-73,249-258` (in-memory dict) |
| R3 | high | Два расходящихся источника кейсов (content vs backend runtime) создают риск дрейфа контента/контрактов | `backend/app/services/case_store.py:14-19` читает `backend/app/data`; `content/cases/*` имеет другую схему (`id/level/patient/script_hints`) |
| R4 | high | Backend фактически отдаёт 1 кейс, demo — 3: поведение demo и real режима расходится | `backend/app/data/` = 1 файл; `frontend/src/api/demo.ts:564,813,1063` (3 case_id) |
| R5 | high | Нет auth/RBAC/ownership сессии: любой знает session_id? (в текущем API нет auth) и данные не сегрегированы | `backend/app/api/sessions.py` (нет auth dependency); `case_engine.py` получает по session_id без пользователя |
| R6 | medium | SQLAlchemy/DB заявлены зависимостью, но не используются; риск ложного ожидания готовности persistence | `backend/pyproject.toml` deps include SQLAlchemy/aiosqlite; поиск по DB engine в `backend/app` пустой |
| R7 | medium | Нет CI на тесты/линт/типизацию; есть только Pages deploy demo | `.github/workflows/pages.yml` (deploy only); других workflow нет |
| R8 | medium | Отсутствуют Docker/compose/requirements lock для backend: воспроизводимость окружения ограничена | отсутствие `Dockerfile*`/compose/`requirements*.txt`/`uv.lock` (поиск); только `backend/pyproject.toml` |
| R9 | medium | Временный файл `_tmp_restore.tsx` в корне репозитория (мусор/риск случайной утечки/путаницы) | `git status --short` (`?? _tmp_restore.tsx`) |
| R10 | medium | Документация/архитектура частично расходится с фактом (напр. architecture описывает слои `domain/content/storage`, WebSocket, state machine варианты) | `docs/architecture.md` (разделы 2-4) vs фактические каталоги `backend/app/{api,models,providers,services,data}` |
| R11 | medium | Конфиг/настройки содержат DB/secret/model knobs, но не подключены к реальной логике (потенциальный config drift) | `.env.example` (`DATABASE_URL`, `SECRET_KEY`, `OLLAMA_*`); `backend/app/config.py` не использует DB/secret; provider factories принимают только mock |
| R12 | low | CORS открыт только на один origin, но конфигурируется строкой без списка; для multi-env может потребовать доработки | `backend/app/main.py:16-22`, `backend/app/config.py:24` |
| R13 | low | Vision endpoint принимает upload в память (лимит 5MB есть) — ок для MVP, но нет антиабьюз/аудита/сканирования | `backend/app/api/vision.py:11-47,67-78` |

## 9. Что подтверждено измерением

- Git: ветка `feat/redesign-engineering`; 4 коммита в логе; dirty рабочее дерево с 16 modified и 25 untracked путями (`git status --short --branch`).
- Backend: 5 API роутеров (`health/cases/sessions/models/vision`), 6 service/provider base+factory+mock модулей, 1 runtime case JSON в `backend/app/data/`.
- Тесты: 8 тест-файлов, 27 `def test_` (статический подсчёт `rg`).
- Контент: 3 editorial case JSON + 3 checklist JSON + `rubric.md` в `content/`.
- Frontend: 10 маршрутов в `frontend/src/App.tsx`; lazy-load всех страниц; 1 runtime `fetch` в `frontend/src/api/client.ts`; demo mode ветвление в `frontend/src/api/client.ts`.
- Внешние URL в исходниках: `index.html` og:url, `Layout.tsx` GitHub link, `demo.ts` model source_url метаданные (без fetch).
- Инфра-файлы: нет Docker/compose/requirements/uv.lock/poetry.lock; есть `.env.example`, `package-lock.json`, Pages workflow.

## 10. Заявлено в документации (не измерялось запуском)

- `README.md`: заявляет MVP платформы, mock-провайдер, 3 кейса, Windows scripts, backend 10 pytest passed (текст README содержит признаки кодировочной порчи при выводе, но смысл читается частично).
- `docs/architecture.md`: заявляет state machine, provider interfaces, SQLite/Postgres через SQLAlchemy, audit/logging, WebSocket как возможный.
- `docs/PROJECT_OVERVIEW.md`: заявляет 1 backend case + 3 demo cases, 29 backend tests, in-memory sessions, demo mode GitHub Pages.
- `AGENTS.md`: фиксирует local-only, mock/real через env, один этап = один набор изменений, запрет fake/TODO/pass.

## 11. Непроверено / ограничения

- Тесты/линт/типизация не запускались (по инструкции задачи; отдельный артефакт `TEST_BASELINE.md` не создавался этим агентом).
- Реальная сборка frontend (`npm run build`) и запуск backend не проверялись.
- Содержимое больших незакоммиченных docs (`docs/UI.md`, `docs/ATLAS.md`, `docs/PROJECT_OVERVIEW.html`) просмотрено выборочно/по наличию, не аудировалось построчно.
- Соответствие demo-кейсов и content/checklist по смыслу медицины не оценивалось (только структурные факты).
- Наличие/корректность PII в контенте не проверялось специализированным сканером; только поверхностно.
- Поведение GitHub Pages deploy фактически не проверялось.

## 12. Итоговая таблица: «заявлено в baseline → фактически → статус»

| Заявлено в baseline (источник) | Фактически (код/файлы) | Статус |
|---|---|---|
| Ветка редизайна для работы (`feat/redesign-engineering`) | Ветка `feat/redesign-engineering`, есть незакоммиченные изменения | подтверждено (с оговоркой dirty) |
| Backend FastAPI + /api/health/cases/sessions/models/vision (`README.md`, `docs/architecture.md`, `docs/PROJECT_OVERVIEW.md`) | Роутеры и включение в `backend/app/main.py` присутствуют | подтверждено |
| Mock/real переключение через env, без if-mock в бизнес-логике (`AGENTS.md`, `.env.example`, `config.py`) | Переключение через `Settings.llm_provider/vision_provider` + фабрики; фабрики поддерживают только `mock` | частично (переключатель есть, real не реализован) |
| Кейсы загружаются из JSON (`docs/architecture.md`, `case_store.py`) | Backend грузит `backend/app/data/*.json` (1 файл), не `content/cases` | подтверждено (но источник ограничен) |
| 3 кейса доступны (README/overview/demo) | `content/cases` = 3; demo = 3; backend runtime = 1 | расхождение |
| Сессии/stateful case engine (`docs/architecture.md`) | Есть `CaseEngine` с in-memory `_sessions`, старт/сообщение/действие/debrief | подтверждено |
| State machine как в docs (created/briefing_shown/.../error) (`docs/architecture.md`) | Фактические статусы `SessionStatus = briefing|active|debrief` (`models/schemas.py`), без полной machine из docs | расхождение |
| Публичный API кейса не должен утекать hidden fields (`AGENTS.md` security intent, `test_case_public.py`) | `CasePublic`/`to_public` исключают hidden fields; тест присутствует | подтверждено |
| Vision upload не хранится на диске (`docs/PROJECT_OVERVIEW.md`) | `vision.py` читает файл в память, валидирует тип/размер, не пишет на диск | подтверждено |
| Local-only, без внешних runtime AI вызовов (`AGENTS.md`) | В коде нет внешних AI clients; frontend fetch только на `/api`; внешние URL — ссылки/метаданные | подтверждено |
| Auth/RBAC/DB/audit (требования ТЗ 2.0) | Не обнаружены в коде | отсутствует |
| RAG/agent/exercises/teacher/PDF/voice/DICOM/3D clinical-grade (ТЗ 2.0) | Не обнаружены как реализованные runtime-модули; только demo/заглушки/упоминания | отсутствует / частично (demo/план) |
| CI качества (tests/lint/types) | Только `.github/workflows/pages.yml` deploy demo | отсутствует |
| Docker/compose для развёртывания | Не найдено | отсутствует |
| Backend tests есть (`README.md` заявляет 10 passed; overview заявляет 29) | Фактически 8 файлов, 27 тест-функций (статически) | расхождение в количестве/формулировке |

## 13. Ключевые расхождения (кратко)

1. **Контент split-brain:** `content/cases` (3, editorial schema) vs `backend/app/data` (1, runtime schema) — backend и контент-пак расходятся.
2. **Demo vs real режим:** demo использует 3 встроенных кейса, backend runtime отдаёт 1 кейс.
3. **Архитектура docs vs код:** docs описывает более широкую state machine/слои/БД/аудит, код — минимальный in-memory MVP.
4. **ТЗ 2.0 vs baseline:** отсутствуют auth/RBAC/БД/audit/RAG/agent/exercises/teacher/voice/PDF/DICOM.
5. **Метрики качества в docs расходятся:** README/overview приводят разные числа тестов; фактически 27 тест-функций в 8 файлах (без запуска).

## 14. 5 главных рисков

1. **R1 (blocker):** грязный baseline с незакоммиченным редизайном — высокий риск смешения задач и потери контекста.
2. **R2 (high):** in-memory сессии без персистентности/восстановления.
3. **R3 (high):** расхождение форматов/источников контента (`content/cases` vs `backend/app/data`).
4. **R5 (high):** отсутствие auth/RBAC/ownership сессий.
5. **R7 (medium/high для масштаба):** нет CI на тесты/линт/типы, только demo deploy.

## 15. Что осталось непроверенным

- Запуск `pytest`, `ruff`, `mypy` (если есть), `npm run build/tsc` и фактическая работоспособность.
- Реальный UX/визуал и доступность в браузере.
- Полная семантическая корректность медицинского контента и чеклистов.
- Наличие PII в незакоммиченных docs/контенте (глубокая проверка).
- Соответствие незакоммиченного редизайна дизайн-контракту/ожиданиям продукта.
