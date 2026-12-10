# FILE_MAP — карта репозитория (T0.0)

Дата фиксации: 2026-04-09  
Ветка: `feat/redesign-engineering` (локальная копия)  
Область: фактическая карта текущего состояния. Незакоммиченные изменения не анализировались как предлагаемые правки и не модифицировались.

Источники: прямое чтение файлов репозитория (`backend/app/**`, `frontend/src/**`, `content/**`, `docs/**`, `scripts/**`, `.github/workflows/pages.yml`, `README.md`, `.env.example`, конфиги). Сборки/тесты не запускались.

## 1. Точки входа

| Точка | Путь | Факт/роль | Ключевые символы/детали |
|---|---|---|---|
| Backend app factory | `backend/app/main.py` | Создаёт FastAPI-приложение, подключает CORS и роутеры под `/api`. | `create_app()`, `app = create_app()`; CORS `allow_origins=[settings.frontend_origin]` (`backend/app/main.py`). |
| Backend config | `backend/app/config.py` | Загрузка настроек из `.env` (корень репозитория) через `pydantic-settings`, singleton `get_settings()`. | `Settings`: `llm_provider`, `vision_provider`, `frontend_origin`, `debug`, `app_edition`, `clinic_feature_enabled` (`backend/app/config.py`). |
| Backend API package | `backend/app/api/__init__.py` | Пустой пакет-маркер. | Пустой файл. |
| Frontend HTML entry | `frontend/index.html` | HTML-шаблон Vite, mount `#root`, подключает `/src/main.tsx`. | `<div id="root">`, `<script type="module" src="/src/main.tsx">`. |
| Frontend runtime entry | `frontend/src/main.tsx` | Монтирует React app в `#root`, включает `BrowserRouter` с `basename` из `import.meta.env.BASE_URL`. | `createRoot(...).render(<BrowserRouter basename=...><App/>)`. |
| Frontend router/root | `frontend/src/App.tsx` | Объявляет маршруты, lazy-load страниц, общий `Layout`, fallback/error boundary. | `Routes`: `/`, `/app`, `/cases`, `/cases/:id`, `/sessions/:id/debrief`, `/explain`, `/explain/:slug`, `/models`, `/vision`, `/compare`, `*`. |
| Frontend env typing | `frontend/src/vite-env.d.ts` | Типы Vite env (`ImportMetaEnv`/`ImportMeta`). | Содержит декларации env для Vite. |
| CI / Pages deploy | `.github/workflows/pages.yml` | Сборка frontend в demo-режиме и деплой в GitHub Pages. | `VITE_DEMO_MODE="true"`, `VITE_BASE_PATH="/praktikum-iyubip/"`, `npm ci`, `npm run build`, копия `index.html` -> `404.html`. |
| Скрипты запуска | `scripts/install.ps1`, `scripts/start.ps1`, `scripts/health.ps1` | Локальная установка/запуск/проверка (Windows PowerShell). | См. раздел 5. |

## 2. Backend-модули (`backend/app/**/*.py`)

Примечание: `__pycache__/*.pyc` присутствуют в рабочем дереве (артефакты), в таблице ниже — только исходники.

| Путь | Ответственность | Ключевые экспорты/символы | Кто вызывает / использует |
|---|---|---|---|
| `backend/app/main.py` | Сборка FastAPI app, CORS, регистрация роутеров. | `create_app()`, `app` | Точка входа Uvicorn (`scripts/start.ps1` использует `app.main:app`); импортирует `app.api.*`, `app.config.get_settings`. |
| `backend/app/config.py` | Конфигурация приложения из env/.env. | `Settings`, `get_settings()` | `main.py`, `api/health.py`, `api/sessions.py`, `api/vision.py`, провайдер-фабрики через зависимость/вызов. |
| `backend/app/api/cases.py` | HTTP endpoints каталога кейсов. | `router`, `get_cases()`, `get_case_by_id()` | Подключается в `main.py`; использует `services.case_store.list_cases/get_public_case`, схемы `CaseSummary/CasePublic`. |
| `backend/app/api/sessions.py` | HTTP endpoints сессии симуляции/дебрифа. | `router`, `_provider()`, `start_session()`, `get_session()`, `post_message()`, `post_action()`, `debrief_session()` | Подключается в `main.py`; использует `config.get_settings`, `providers.factory.get_llm_provider`, `services.case_engine.get_engine`, `services.case_store.get_case`, `services.scoring.score_session`, схемы запросов/ответов. |
| `backend/app/api/health.py` | Health endpoint. | `router`, `health()` | Подключается в `main.py`; использует `config.get_settings`, `get_llm_provider`, `get_vision_provider`, `MODEL_REGISTRY`. |
| `backend/app/api/models.py` | Endpoint реестра моделей. | `router`, `get_models()` | Подключается в `main.py`; использует `services.model_registry.list_models`. |
| `backend/app/api/vision.py` | VQA endpoint анализа изображения. | `router`, `analyze_image()`, константы лимитов/дисклеймер | Подключается в `main.py`; использует `get_settings`, `get_vision_provider`, схему `VisionResult`. |
| `backend/app/models/schemas.py` | Pydantic-схемы API/доменных DTO. | `ChatMessage`, `CaseSummary/CaseDetail/CasePublic`, `SessionState`, `ScoreReport`, `ModelInfo`, `VisionResult` и др. | Используется почти всеми API/сервисами/провайдерами; зеркалируется во frontend (`types.ts`, `client.ts`, `demo.ts`). |
| `backend/app/services/case_store.py` | Загрузка кейсов из JSON, кэш, публичная проекция кейса. | `load_cases()`, `list_cases()`, `get_case()`, `to_public()`, `get_public_case()`, `clear_case_cache()` | `api/cases.py`, `api/sessions.py` (через `get_case`), `services/case_engine.py`; читает `backend/app/data/*.json`. |
| `backend/app/services/case_engine.py` | In-memory движок сессии: старт, сообщения, действия, red flags, debrief. | `CaseEngine`, `SessionRecord`, `get_engine()`, `reset_engine()` | `api/sessions.py`; использует `case_store.get_case`, `providers.base.LLMProvider`, схемы. |
| `backend/app/services/scoring.py` | Детерминированный скоринг сессии по checklist/action/keyword rules. | `score_session()` | `api/sessions.py`; использует `SessionState`, `CaseDetail`, `ScoreReport`. |
| `backend/app/services/model_registry.py` | Статический реестр моделей/статусов для UI. | `MODEL_REGISTRY`, `list_models()` | `api/models.py`, `api/health.py` (читает размер реестра). |
| `backend/app/providers/base.py` | Контракт LLM-провайдера. | `LLMProvider` (Protocol), `generate()` | Реализуется `providers/mock.py`; тип используется `case_engine.py`, `api/sessions.py`. |
| `backend/app/providers/factory.py` | Выбор LLM-провайдера по настройкам. | `get_llm_provider()` | `api/health.py`, `api/sessions.py`; поддерживает только `mock`. |
| `backend/app/providers/mock.py` | Детерминированный mock LLM. | `MockLLMProvider` | Создаётся `providers/factory.py`. |
| `backend/app/providers/vision_base.py` | Контракт VQA-провайдера. | `VisionProvider` (Protocol), `VisionAnswer` | Реализуется `vision_mock.py`; тип используется `vision_factory.py`, `api/vision.py`. |
| `backend/app/providers/vision_factory.py` | Выбор vision-провайдера по настройкам. | `get_vision_provider()` | `api/health.py`, `api/vision.py`; поддерживает только `mock`. |
| `backend/app/providers/vision_mock.py` | Детерминированный mock VQA. | `MockVisionProvider`, `_MOCK_LIMITATIONS` | Создаётся `vision_factory.py`. |
| `backend/app/data/nursing_chest_pain.json` | Единственный backend data-case (JSON). | Данные кейса `nursing-chest-pain-01` | Загружается `services/case_store.py` через `DATA_DIR.glob("*.json")`. |

Пустые/маркерные файлы: `backend/app/__init__.py`, `backend/app/api/__init__.py`, `backend/app/models/__init__.py`, `backend/app/providers/__init__.py`, `backend/app/services/__init__.py`.

## 3. Frontend-модули

### 3.1 API / контракт / demo

| Путь | Ответственность | Ключевые экспорты | Кто использует |
|---|---|---|---|
| `frontend/src/api/client.ts` | Единый typed API-клиент; ветвление demo/real по `VITE_DEMO_MODE`; нормализация ошибок. | `DEMO_MODE`, `ApiError`, `getHealth`, `listCases`, `getCase`, `startSession`, `getSession`, `sendMessage`, `sendAction`, `getDebrief`, `getModels`, `analyzeImage` | Страницы `CaseLibrary`, `CaseSession`, `Debrief`, `Models`, `Vision`, `Landing` (частично), `Layout` (читает `DEMO_MODE`). |
| `frontend/src/api/demo.ts` | Локальный demo-backend в браузере (in-memory sessions, demo cases/models/vision). | Те же функции API, что и client ожидает (`getHealth/listCases/.../analyzeImage`) | Импортируется `api/client.ts` как `* as demo`; выбран при `VITE_DEMO_MODE=true`. |
| `frontend/src/types.ts` | Frontend-типы домена/API (зеркало backend схем + UI-поля). | `CasePublic`, `SessionState`, `ScoreReport`, `ModelInfo`, `VisionResult` и др. | `api/client.ts`, `api/demo.ts`, страницы, hooks/компоненты по типам. |
| `frontend/src/constants.ts` | UI-константы/лейблы/форматтеры. | `APP_NAME`, `APP_SUBTITLE`, `DISCLAIMER`, `SPECIALTIES`, `specialtyLabel()`, `formatDateTime()`, `formatTime()` | `Layout.tsx`, `Landing.tsx`, `CaseLibrary.tsx`, `CaseSession.tsx`, др. страницы. |

### 3.2 Layout / UI / motion / explain / hooks

| Путь | Ответственность | Ключевые экспорты | Кто использует |
|---|---|---|---|
| `frontend/src/components/Layout.tsx` | Общая оболочка приложения: skip-link, nav rail/drawer, topbar, banners, footer, outlet. | `default Layout` | `App.tsx` (route element). Использует `api/client.DEMO_MODE`, `constants`, `hooks/useOnlineStatus`, `motion`, `ShortcutsHelp`. |
| `frontend/src/components/AsyncState.tsx` | Общие состояния загрузки/ошибки/пусто. | `LoadingState`, `ErrorState`, `EmptyState` | Страницы (`CaseSession`, `Debrief`, `CaseLibrary` и др.). |
| `frontend/src/components/RouteFallback.tsx` | Suspense fallback и chunk error boundary для lazy routes. | `ChunkErrorBoundary`, `RouteFallback` | `App.tsx`. |
| `frontend/src/components/ShortcutsHelp.tsx` | Модалка/логика клавиатурных shortcuts. | `KeyboardShortcuts` | `Layout.tsx`. |
| `frontend/src/components/ui/*` | UI-kit primitives (Button/Card/Badge/Modal/Tabs/Field/Timeline и т.д.). | Реэкспорт через `components/ui/index.ts` (`Badge`, `Button`, `Callout`, `Card`, `Modal`, `Tabs`, ...) | Страницы и компоненты (`Layout`, `CaseSession`, `Debrief`, `Models`, `Vision`, `Landing`, `Explain*`, `Compare`, `NotFound`). |
| `frontend/src/components/ui/cx.ts` | Утилита объединения className. | `cx` | UI-компоненты. |
| `frontend/src/components/ui/ui.css` + `shell.css` | Стили UI-kit и shell/layout. | CSS | Импортируются компонентами (`Layout`, UI). |
| `frontend/src/motion/*` | Анимационные/viewport утилиты и обёртки. | `Reveal`, `PageTransition`, `ScrollProgress`, `useCountUp`, `usePrefersReducedMotion`, `useReveal` (`index.ts`) | `Layout.tsx` (`PageTransition`, `ScrollProgress`), страницы (`Landing`, `CaseLibrary`, etc. по потребности). |
| `frontend/src/explain/types.ts` | Типы explainer-диаграмм. | `DiagramDoc`, `DiagramLayer`, `DiagramPoint`, `DiagramStep`, ... | `ExplainerDiagram.tsx`, `explain/diagrams/*`, `ExplainIndex.tsx`, `ExplainDetail.tsx`. |
| `frontend/src/explain/ExplainerDiagram.tsx` | Интерактивный SVG-рендер диаграммы (слои/точки/шаги/zoom/pan). | `ExplainerDiagram` | `pages/ExplainDetail.tsx`; также conceptually consumed by `scripts/render_atlas.mjs` через диаграммные данные. |
| `frontend/src/explain/diagrams/index.ts` | Реестр диаграмм и категории. | `DIAGRAMS`, `DIAGRAM_CATEGORIES`, `getDiagram()` | `ExplainIndex.tsx`, `ExplainDetail.tsx`, `scripts/render_atlas.mjs` (бандлит этот модуль). |
| `frontend/src/explain/diagrams/*.ts` | Данные диаграмм (heart/lungs/pelvis/platform/prescription/tooth). | `*_DIAGRAM` константы | `explain/diagrams/index.ts`. |
| `frontend/src/hooks/useElapsedTime.ts` | Таймер сессии от `started_at`. | `useElapsedTime` | `pages/CaseSession.tsx`. |
| `frontend/src/hooks/useOnlineStatus.ts` | Состояние online/offline браузера. | `useOnlineStatus` | `components/Layout.tsx`. |
| `frontend/src/styles/*` | Глобальные токены/база/печать. | `tokens.css`, `base.css`, `print.css` | Импортируются `frontend/src/styles.css`. |
| `frontend/src/styles.css` | Точка сборки стилей. | side-effect CSS imports | Импортируется `main.tsx`. |

### 3.3 Связь «страница → компоненты/API/данные»

| Страница | Путь | API client | Основные компоненты/зависимости |
|---|---|---|---|
| Landing | `frontend/src/pages/Landing.tsx` + `.css` | `getModels`, `listCases` | `components/ui/*`, `motion/Reveal`, `constants` (`APP_NAME`, `APP_SUBTITLE`, `SPECIALTIES`, `specialtyLabel`), типы `CaseSummary/ModelInfo`. |
| Case Library | `frontend/src/pages/CaseLibrary.tsx` + `.css` | `listCases` | `ui` (`Badge/Button/Field/Segmented`), `motion/Reveal`, `constants.specialtyLabel`, тип `CaseSummary`. |
| Case Session | `frontend/src/pages/CaseSession.tsx` + `.css` | `getCase`, `startSession`, `sendAction`, `sendMessage` (+ `DEMO_MODE` косвенно через client) | `AsyncState`, `ui` (`Badge/Button/Callout/Kbd/Timeline`), `hooks/useElapsedTime`, `constants.formatTime`, типы session/case/vitals. |
| Debrief | `frontend/src/pages/Debrief.tsx` + `.css` | `getCase`, `getDebrief`, `getSession` | `AsyncState`, `ui` (`Badge/Button/Meter/Panel/ProgressRing/SectionHeader/Stat`), типы `ScoreReport/SessionState`. |
| Models | `frontend/src/pages/Models.tsx` + `.css` | `getModels` | `ui` (`Badge/Callout/Card/EmptyState/Skeleton`), тип `ModelInfo`. |
| Vision | `frontend/src/pages/Vision.tsx` + `.css` | `analyzeImage` (и demo/real через client) | `ui` (`Badge/Button/Callout/EmptyState/Field/SectionHeader`), тип `VisionResult`. |
| Compare | `frontend/src/pages/Compare.tsx` + `.css` | Нет | В основном статический контент + UI/стили. |
| Explain Index | `frontend/src/pages/ExplainIndex.tsx` + `.css` | Нет | `explain/diagrams` (`DIAGRAMS`, `DIAGRAM_CATEGORIES`), `ui/EmptyState/SectionHeader`, `explain/types`. |
| Explain Detail | `frontend/src/pages/ExplainDetail.tsx` + `.css` | Нет | `ExplainerDiagram`, `explain/diagrams` (`DIAGRAMS`, `DIAGRAM_CATEGORIES`, `getDiagram`), `ui/EmptyState`, router params. |
| Not Found | `frontend/src/pages/NotFound.tsx` + `.css` | Нет | `ui/buttonClass`/layout styles. |

## 4. Контент и данные

| Путь | Содержимое | Кто читает | Кто пишет/генерирует |
|---|---|---|---|
| `backend/app/data/nursing_chest_pain.json` | Runtime-кейс backend (схема близка к `CaseDetail`: `fact_sheet` object, checklist `criterion/max_points/critical`, actions). | `backend/app/services/case_store.py` (`load_cases()` читает `*.json` из этой папки). | Вручную/в репозитории; runtime не пишет. |
| `content/cases/*.json` (3 файла: `nursing-chest-pain.json`, `dentistry-syncope.json`, `pharmacy-prescription-error.json`) | Контентные кейсы для витрины/валидации (другая структура: checklist с `action_ids/keywords/passed_comment`, `fact_sheet` list, `patient_card.persona`, и др.). | `scripts/validate_content.py`; `scripts/build_overview_html.py` не читает кейсы, но проектный контент логически связан; backend runtime их **не** читает. | Вручную/контент-пайплайн (в репозитории статически). |
| `content/checklists/*.checklist.json` (3 файла) | Чеклисты/метаданные для контентных кейсов. | `scripts/validate_content.py` (ожидает файл по `case_id`). | Вручную/контент-пайплайн. |
| `content/rubric.md` | Рубрика оценивания (контентный документ). | Документационный/контентный артефакт; автоматического runtime-чтения в коде не найдено. | Вручную. |
| `frontend/src/explain/diagrams/*.ts` | Данные explainer-диаграмм (TypeScript-объекты `DiagramDoc`). | `frontend/src/explain/diagrams/index.ts` -> `ExplainIndex/ExplainDetail/ExplainerDiagram`; `scripts/render_atlas.mjs` (через esbuild bundle). | Вручную. |
| `docs/atlas-preview/*.svg` | Пререндер SVG превью диаграмм. | Документация/просмотр артефактов (в коде runtime-ссылок не найдено). | `scripts/render_atlas.mjs` (пишет в `docs/atlas-preview`). |

Наблюдение (факт рассинхрона): backend runtime читает только `backend/app/data/*.json` (`case_store.DATA_DIR`), тогда как `content/cases` содержит 3 кейса другой схемы; frontend demo содержит собственные 3 кейса в `frontend/src/api/demo.ts`.

## 5. Скрипты и инструменты

| Путь | Что делает | Входы | Выходы/эффекты |
|---|---|---|---|
| `scripts/install.ps1` | Установка зависимостей backend/frontend и создание `.env` при отсутствии. | `backend/pyproject.toml`, `frontend/package.json`, `.env.example`; наличие `python`/`npm` в PATH. | Создаёт `backend/.venv`, ставит pip/npm deps, копирует `.env.example` -> `.env` (если нет). |
| `scripts/start.ps1` | Запускает backend (uvicorn) и frontend (vite) в отдельных процессах. | `backend/.venv/Scripts/python.exe`, `frontend/package.json`. | Процессы на `127.0.0.1:8000` и `127.0.0.1:5173`. |
| `scripts/health.ps1` | Проверяет доступность backend `/api/health` и frontend root. | Локальные URL `127.0.0.1:8000/8001?` (факт: скрипт обращается к `:8000/api/health` и `:5173`). | Печать статуса, exit code 1 при недоступном backend. |
| `scripts/render_atlas.mjs` | Бандлит TS-диаграммы и рендерит SVG-превью с базовой валидацией layout. | `frontend/src/explain/diagrams/index.ts`, `frontend/node_modules/esbuild`, данные диаграмм. | Пишет `docs/atlas-preview/<slug>.svg`; stdout-отчёт; exit code 2 при проблемах SVG. |
| `scripts/validate_content.py` | Валидирует контент кейсов и чеклистов (schema-like checks, ссылки, PII/placeholder/banned names). | `content/cases/*.json`, `content/checklists/*.checklist.json`. | stdout отчёт; exit code 1 при ошибках, 0 при предупреждениях/ok. |
| `scripts/build_overview_html.py` | Генерирует HTML из `docs/PROJECT_OVERVIEW.md` (markdown-it). | `docs/PROJECT_OVERVIEW.md`, Python пакет `markdown_it`. | Пишет `docs/PROJECT_OVERVIEW.html`. |

## 6. Документация (`docs/**`)

| Путь | Назначение (по содержанию/имени) |
|---|---|
| `docs/api.md` | Описание API. |
| `docs/architecture.md` | Архитектура/потоки/срезы системы. |
| `docs/ATLAS.md` | Документация по explainer/atlas диаграммам. |
| `docs/cases.md` | Формат/описание кейсов. |
| `docs/COMPETITORS.md` | Конкурентный обзор. |
| `docs/concept.md` | Концепция продукта. |
| `docs/CONTENT_VALIDATION.md` | Правила валидации контента. |
| `docs/INFRASTRUCTURE.md` | Инфраструктурные заметки/профили. |
| `docs/LANGUAGE_AND_TERMINOLOGY.md` | Термины и язык. |
| `docs/MODELS.md` | Реестр/план по моделям. |
| `docs/PRINCIPLES.md` | Принципы/ограничения продукта. |
| `docs/PROJECT_OVERVIEW.md` | Сводный обзор проекта (источник для HTML). |
| `docs/PROJECT_OVERVIEW.html` | Сгенерированный HTML обзор. |
| `docs/UI.md` | UI-заметки/контракт поведения интерфейса. |
| `docs/atlas-preview/heart.svg` | Пререндер диаграммы heart. |
| `docs/atlas-preview/lungs.svg` | Пререндер диаграммы lungs. |
| `docs/atlas-preview/pelvis.svg` | Пререндер диаграммы pelvis. |
| `docs/atlas-preview/platform.svg` | Пререндер диаграммы platform. |
| `docs/atlas-preview/prescription.svg` | Пререндер диаграммы prescription. |
| `docs/atlas-preview/tooth.svg` | Пререндер диаграммы tooth. |

Дополнительно в корне: `README.md` (обзор/запуск), `AGENTS.md` (локальные правила репозитория), `.env.example` (шаблон env).

## 7. Границы изменений (контрактные связки, нельзя менять изолированно)

| Связка | Почему связана | Риск при изолированном изменении |
|---|---|---|
| `backend/app/models/schemas.py` ↔ `frontend/src/types.ts` ↔ `frontend/src/api/client.ts` ↔ `frontend/src/api/demo.ts` | Frontend типы/клиент/demo зеркалируют backend DTO/поля (`CasePublic`, `SessionState`, `ScoreReport`, `VisionResult` и др.). | Ломается парсинг/рендер/типизация, demo перестаёт соответствовать real API. |
| `backend/app/api/*.py` ↔ `backend/app/main.py` ↔ `frontend/src/api/client.ts` | Пути/методы/форматы запросов (`/api/cases`, `/sessions/*`, `/health`, `/models`, `/vision/analyze`). | 404/422/несовместимый payload на UI. |
| `backend/app/services/case_store.py` ↔ `backend/app/data/*.json` ↔ `backend/app/models/schemas.py` | `case_store` валидирует JSON через `CaseDetail.model_validate`; структура JSON должна соответствовать схеме. | Кейсы не загрузятся/упадёт валидация. |
| `content/cases/*.json` ↔ `content/checklists/*.checklist.json` ↔ `scripts/validate_content.py` | Валидатор ожидает имя/`case_id`, наличие checklist-файла, cross-links action_ids/keywords/evidence. | Контент "валиден" по факту, но ломает валидатор/пайплайн, или наоборот. |
| `backend/app/data/*.json` ↔ `content/cases/*.json` (семантическая связка) | Сейчас это два разных источника/формата для похожих кейсов (backend runtime vs content pack/demo content). | Рассинхрон учебного смысла/ID/структуры между demo, backend и контентом. |
| `frontend/src/api/demo.ts` ↔ `frontend/src/types.ts` ↔ страницы (`CaseSession/Debrief/Vision/...`) | Demo-логика имитирует поведение API и формирует состояние/скоринг/vision ответ. | UI работает в demo, но не воспроизводит real API (или наоборот). |
| `backend/app/services/case_engine.py` ↔ `backend/app/services/scoring.py` ↔ `backend/app/models/schemas.py` ↔ `backend/app/data/*.json` | Engine пишет `actions_taken/messages/red_flags`; scoring ожидает checklist IDs/action/keyword rules и `SessionState` shape. | Некорректный debrief/оценка/red flags при смене ID или структуры. |
| `backend/app/providers/*` ↔ `backend/app/api/*` ↔ `backend/app/config.py` | API получает провайдеры через фабрики и settings (`llm_provider`/`vision_provider`). | Несовместимая конфигурация/ошибки startup-request при добавлении провайдера без фабрики/настроек. |
| `frontend/src/App.tsx` ↔ `frontend/src/pages/*` ↔ `frontend/src/components/Layout.tsx` | Маршруты, lazy imports, nav links (`/cases`, `/explain`, `/models`, `/vision`, `/compare`) должны совпадать. | Битые ссылки/404/неподключённые страницы. |
| `frontend/src/styles/tokens.css` ↔ `frontend/src/styles/base.css` ↔ `frontend/src/styles.css` ↔ `frontend/src/components/ui/ui.css`/`components/shell.css`/page css | Общие дизайн-токены и базовые стили используются всеми UI-компонентами/страницами. | Визуальные регрессии/несогласованные состояния. |
| `frontend/src/explain/diagrams/index.ts` + `diagrams/*.ts` + `types.ts` ↔ `ExplainIndex.tsx`/`ExplainDetail.tsx`/`ExplainerDiagram.tsx` ↔ `scripts/render_atlas.mjs` | Реестр диаграмм — единый источник для UI и prerender-скрипта. | Страница explain и SVG-рендер расходятся/падают. |
| `.env.example` ↔ `backend/app/config.py` ↔ `scripts/install.ps1` | install копирует `.env.example`; config читает только определённые поля. | Ложные ожидания по env (в `.env.example` есть ключи, которых нет в `Settings`, и наоборот). |

## 8. Карта зависимостей (ASCII)

```text
                              (CI / Pages)
                     .github/workflows/pages.yml
                                  |
                                  | VITE_DEMO_MODE=true, VITE_BASE_PATH
                                  v
frontend/index.html -> frontend/src/main.tsx -> frontend/src/App.tsx -> Layout + lazy pages
                                                     |                    |
                                                     |                    +-> components/ui/*, motion/*, hooks/*
                                                     |
                                                     +-> pages/*
                                                           |
                                                           +-> api/client.ts (typed)
                                                                 |
                                                    +------------+-------------+
                                                    |                          |
                                             DEMO_MODE=true             DEMO_MODE=false
                                                    |                          |
                                                    v                          v
                                         frontend/src/api/demo.ts      HTTP /api (same-origin, Vite proxy)
                                         (in-memory cases/sessions,            |
                                          local scoring/vision mock)           v
                                                                     FastAPI backend/app/main.py
                                                                               |
                                                                  +------------+------------+
                                                                  |   |   |   |    |       |
                                                              /health /cases /sessions /models /vision
                                                                  |   |      |        |      |
                                                                  |   |      |        |      +-> vision_factory -> vision_mock
                                                                  |   |      |        +-> model_registry (static)
                                                                  |   |      +-> case_engine -> case_store -> backend/app/data/*.json
                                                                  |   |      +-> scoring
                                                                  |   |      +-> llm factory -> mock provider
                                                                  |   +-> case_store
                                                                  +-> config/providers/model_registry

Параллельный контентный контур (не подключён к backend runtime):
content/cases/*.json + content/checklists/*.checklist.json + content/rubric.md
        |                         |
        +------ scripts/validate_content.py (валидация)
        |
        +------ frontend/src/api/demo.ts (ручная/отдельная demo-модель данных, не авто-импорт)

Explain/atlas контур:
frontend/src/explain/diagrams/*.ts -> diagrams/index.ts -> ExplainIndex/ExplainDetail/ExplainerDiagram
                                         |
                                         +-> scripts/render_atlas.mjs -> docs/atlas-preview/*.svg
```

## 9. Файлы/каталоги, которых нет, но ожидаются по ТЗ

| Ожидается по ТЗ/целевой структуре | Есть сейчас | Факт/комментарий |
|---|---|---|
| `backend/app/repositories/` | Нет | Нет каталога; есть только `services/case_store.py` (in-memory/file read). |
| `backend/app/db/` | Нет | Нет DB слоя/сессий/миграций. |
| `backend/app/core/security.py` | Нет | Нет `core/` и security-модуля; auth/security слоёв в коде нет. |
| `backend/app/api/auth.py` | Нет | В `api/` только `cases.py`, `health.py`, `models.py`, `sessions.py`, `vision.py`. |
| `content/packs/` (content packs) | Нет | Есть `content/cases`, `content/checklists`, `content/rubric.md`, но нет каталога packs/manifest-паков. |
| `docs/security/*` | Нет | Каталог `docs/` есть, `docs/security/` отсутствует. |
| `THIRD_PARTY.md` | Нет | В корне отсутствует. |
| `CHANGELOG.md` | Нет | В корне отсутствует. |
| `docs/benchmarks/*` | Нет | Каталог отсутствует. |
| `docs/audit/BASELINE_AUDIT.md` | Нет (на момент карты создан только `FILE_MAP.md`) | Ожидается T0.0, но в репо отсутствовал. |
| `docs/audit/API_INVENTORY.md` | Нет | Ожидается T0.0. |
| `docs/audit/TEST_BASELINE.md` | Нет | Ожидается T0.0. |
| `docs/decisions/ADR-0001-project-baseline.md` | Нет | `docs/decisions/` отсутствует. |
| `backend/app/services/auth*` / RBAC | Нет | Нет сервиса авторизации/ролей; роли описаны в документах/ТЗ, не в коде. |
| `alembic/` / миграции | Нет | Не обнаружено. |
| `.github/workflows/*` кроме Pages | Нет | Есть только `.github/workflows/pages.yml`. |
| `frontend/src/design-contract` / `frontend/DESIGN_CONTRACT.md` | Нет | Упоминаний/файла не найдено. |
| `backend/tests/*` (структура присутствует) | Есть | Тесты есть (`8` файлов), но это не «ожидаемый отсутствующий» элемент; фиксирую как факт наличия. |

## 10. Фактические наблюдения, важные для следующих аудитов (без изменений)

- Backend stateful in-memory: `CaseEngine` хранит сессии в памяти процесса (`backend/app/services/case_engine.py`), без БД/персистентности.
- API `POST /sessions/start` вызывает `get_llm_provider(settings)` перед стартом сессии, даже если далее используется только engine/mock-поток (`backend/app/api/sessions.py`).
- `case_store` читает только `backend/app/data/*.json`; `content/cases` не является runtime-источником backend.
- `.env.example` содержит ключи (`VLM_*`, `EMBEDDING_*`, `DATABASE_URL`, `SECRET_KEY` и др.), которых нет в `Settings` (`backend/app/config.py`); `Settings` при этом имеет `extra="ignore"`.
- Frontend router дублирует библиотеку кейсов на `/app` и `/cases` (`frontend/src/App.tsx`).
- В репозитории присутствуют `__pycache__`/`.pytest_cache`/`.venv`/`node_modules` артефакты/локальные каталоги (по дереву); это важно для baseline-аудита, но в рамках T0.0 не изменялось.
