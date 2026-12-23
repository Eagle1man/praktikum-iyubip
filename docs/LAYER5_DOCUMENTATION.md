# Слой 5. Автоматизация медицинской документации

Документ описывает реализацию учебного модуля «Автоматизация медицинской документации» для проекта «ПрактикУМ» (медицинский колледж ИУБИП). Модуль включает рабочий учебный кабинет документов (рабочий стол) и справочник по автоматизации форм; подробности рабочего стола — в [docs/DOCUMENTS_WORKSPACE.md](DOCUMENTS_WORKSPACE.md).

## Оглавление

1. [Назначение и границы](#1-назначение-и-границы)
2. [Контент](#2-контент)
3. [Backend](#3-backend)
4. [Frontend](#4-frontend)
5. [Demo/API-интеграция](#5-demoapi-интеграция)
6. [Проверка и эксплуатация](#6-проверка-и-эксплуатация)
7. [Ограничения и открытые вопросы](#7-ограничения-и-открытые-вопросы)

---

## 1. Назначение и границы

**Цель слоя:** показать учебную модель автоматизации медицинской документации — как одна условная запись события помогает собрать черновики связанных форм, где автоматизация уместна, а где решение остаётся за человеком. На странице `/documentation` это реализовано как рабочий кабинет (загрузка/ручная запись → разбор → 5 черновиков → проверка/правка → подтверждение человеком → печать/HTML) и как справочник (принципы, классы A/B/C, каталог форм).

| Аспект | Граница / правило |
|---|---|
| Статус | Учебная симуляция. **Не медицинское изделие.** Не ставит диагноз, не назначает лечение, не принимает клинических решений. |
| Роль ИИ | ИИ/автозаполнение готовит черновик/подсказку. Человек проверяет, редактирует и подписывает. Автоподписи нет. |
| Маркер проверки | Все сведения, выводы, метрики, номера/редакции форм и примеры помечены как требующие проверки: **«ТРЕБУЕТ ПРОВЕРКИ»** / `requires_verification: true`. |
| Источник данных | Входной учебный конспект владельца (не нормативный источник, не медицинская рекомендация). |
| Данные | Только учебные/условные/обезличенные данные. Реальные персональные данные в контент и рабочий стол не вводятся; клинические дозировки не приводятся. |
| Контур | Локальный/on-prem. Без облачных сервисов, без CDN, без внешних API для данных модуля. |
| Автозаполнение | Локальная LLM для рабочего стола в MVP не подключена: разбор и черновики строятся детерминированными правилами (`pipeline_rules.json`), провайдер моделей — mock. |
| Файлы | PDF обрабатывается только по текстовому слою (best-effort); сканы/OCR не подключены. В demo парсер поддерживает TXT/MD/CSV/JSON; DOCX/PDF — на ВМ через backend. |

В интерфейсе и в данных модуля всегда присутствует дисклеймер о учебном характере и необходимости проверки специалистом (`meta.disclaimer`, баннер на странице, примечание в футере страницы, дисклеймер promo-секции на лендинге).

## 2. Контент

Канонический контент модуля лежит в `content/documentation/`. Контракт описан в `content/documentation/SCHEMA.md` (версия схемы `1`).

### 2.1. Файлы

| Файл | Назначение |
|---|---|
| `content/documentation/principles.json` | Обзор/справочник модуля: meta, классы, слои, код vs модель, стек кандидатов, профили, приоритеты, дорожная карта, роли, риски, метрики, FAQ, демонстрационный конвейер «одна запись → формы». |
| `content/documentation/pipeline_rules.json` | Правила рабочего стола: disclaimer, лимиты (20000 символов / 1 МБ), поля записи, 5 шаблонов черновиков (112/у, 156/у-93, 064/у, журнал МИБП, форма № 5), детерминированные трансформации (`date_ru`, `year_ru`, `join_series_dose`), блок `chat` для чат-ассистента (подсказки, быстрые запросы, границы каталога форм). |
| `content/documentation/forms/inpatient.json` | Каталог форм: стационар. |
| `content/documentation/forms/outpatient.json` | Каталог форм: амбулатория и ЭМК. |
| `content/documentation/forms/preventive.json` | Каталог форм: диспансеризация, дети, прививки. |
| `content/documentation/forms/emergency_stats.json` | Каталог форм: скорая помощь, ФАП, статистическая отчётность. |
| `content/documentation/forms/journals.json` | Каталог форм: санитарные журналы, МИБП, расходные материалы. |
| `content/documentation/forms/supplementary.json` | Дополнительные формы (учебные карточки): 031/у, журнал беременных, учёт родов на дому, отчёт № 35 канцер-регистра. |

Формат: UTF-8 без BOM, только валидный JSON (без комментариев и висячих запятых). Каждый файл в `forms/*.json` — JSON-массив объектов формы (не обёртка).

### 2.2. `principles.json` (schema_version 1)

Структура верхнего уровня (все обязательны): `schema_version`, `meta`, `classes`, `layers`, `code_vs_model`, `stack`, `profiles`, `priorities`, `roadmap`, `roles`, `risks`, `metrics`, `faq`, `pipeline`.

Ключевые правила контракта:

- `schema_version`: `1`.
- `meta`: `title`, `subtitle`, `disclaimer`, `source_note`, `requires_verification: true`; `disclaimer` содержит «ТРЕБУЕТ ПРОВЕРКИ» и «Не медицинское изделие».
- `classes`: ровно 3 элемента с `id` = `A`, `B`, `C`.
- `layers`: ровно 5 элементов с `n` = 1..5; у каждого `requires_verification: true`.
- `code_vs_model`: `decision` ∈ `code | model | hybrid`; `decision_label` ∈ `Код | Модель | Гибрид`.
- `stack`: кандидаты (`connected: false`, `license_status: "ТРЕБУЕТ ПРОВЕРКИ"`); `category` ∈ `ASR | VAD | embeddings | LLM | OCR | прочее`; `tier` ∈ `минимум | стандарт | расширенный`.
- `profiles`: ровно 3 (`minimum`, `standard`, `extended`).
- `priorities`: ровно 10 элементов с `rank` 1..10.
- `roadmap`: ровно 5 этапов; у каждого `requires_verification: true`.
- `roles`: ровно 5 ролей.
- `risks`: не менее 5.
- `metrics.source_claims`: не менее 4, у каждого `note` содержит «ТРЕБУЕТ ПРОВЕРКИ»; `metrics.recommended`: не менее 5.
- `faq`: не менее 5 вопросов.
- `pipeline`: `record` — не менее 5 полей; `forms` — ровно 5 форм (`112/у`, `156/у-93`, `064/у`, журнал МИБП, форма № 5 по разделу 7.1 конспекта); `note` содержит «ТРЕБУЕТ ПРОВЕРКИ».

### 2.3. Форма (`DocumentationForm`)

Обязательные поля: `id`, `code`, `title`, `setting`, `document_class`, `summary`, `automation`, `residual_human_work`, `sections`, `requires_verification`, `source_note`.

Правила:

- `id`: латиница, цифры, дефис (`^[a-z0-9-]+$`), уникален по всему каталогу.
- `code`: как в источнике (например `003/у`, `025-1/у`, `СЭМД 014`, `№ 5`).
- `title`: русское название без выдуманных уточнений.
- `setting` ∈ `inpatient | outpatient | preventive | children | emergency | primary_care | statistics`.
- `document_class` ∈ `A | B | C` (A — первичные события, B — производные, C — журналы/сводки).
- `summary`: 1–2 предложения, без обещаний и клинических рекомендаций.
- `automation`: 1–6 непустых строк (только то, что есть в источнике).
- `residual_human_work`: 1–6 непустых строк, обязательно включает проверку/решение человека.
- `sections`: массив `{ "title": string, "fields": [ { field, source, technique, human_role } ] }`; может быть `[]`, если в источнике нет детализации; если непустой — в каждом разделе `fields` непустой, все строки непустые.
- `requires_verification`: строго `true`.
- `source_note`: непустая строка с пометкой о проверке по первоисточнику.

Запрещено в контенте: дозировки препаратов, схемы лечения, диагнозы как рекомендации, реальные ФИО/телефоны/адреса пациентов, ссылки на скачивание/облака, придуманные номера приказов или даты, отсутствующие во входном конспекте.

## 3. Backend

### 3.1. Справочник (публичный API)

Роутер: `backend/app/api/documentation.py`, префикс API `/api`.

| Метод | Путь | Auth | Ответ | Назначение |
|---|---|---|---|---|
| `GET` | `/api/documentation` | Нет (публичный) | `DocumentationPayload` | Возвращает учебный контент справочника: обзор + каталог форм. |

`DocumentationPayload` (`app/models/documentation.py`): `{ "overview": DocumentationOverview, "forms": [DocumentationForm, ...] }`.

При ошибке валидации/чтения контента (`DocumentationContentError`) endpoint возвращает `500` с безопасным телом:

```json
{ "detail": "Учебный контент модуля документации не прошёл проверку." }
```

Детали (пути, структура, текст ошибки парсинга/валидации) клиенту не отдаётся.

### 3.2. Рабочий стол документов (защищённый API)

Роутер: `backend/app/api/documents.py`, префикс `/api/documents`; подключён в `backend/app/main.py`. Endpoints требуют аутентификации (`get_current_user`) и CSRF для state-changing запросов (`verify_csrf`).

| Метод | Путь | Назначение |
|---|---|---|
| `POST` | `/api/documents/parse` | Разбор загруженного файла (multipart `file`) → `DocumentParseResult` (suggested record, matches/evidence, missing_required, warnings, extracted_text). |
| `POST` | `/api/documents/sets` | Создать комплект: нормализация записи по `pipeline_rules.json`, генерация 5 черновиков, сохранение (status `draft`). |
| `GET` | `/api/documents/sets` | Список комплектов текущего пользователя (admin — все). |
| `GET` | `/api/documents/sets/{set_id}` | Получить комплект (владелец или admin; иначе `404`). |
| `PATCH` | `/api/documents/sets/{set_id}` | Обновить запись/формы/отметки; после approve — `409`. |
| `POST` | `/api/documents/sets/{set_id}/approve` | Явное подтверждение человеком (`confirm=true`, имя/роль). Проверки: все формы reviewed, поля `requires_verification` отмечены `human_checked`, пустые значения без комментария запрещены. Автоподпись запрещена. |
| `GET` | `/api/documents/sets/{set_id}/export` | Скачать HTML для печати/PDF (`text/html`, `Content-Disposition: attachment`). |

Контроль доступа: владелец (`owner_id == current_user.id`) или `admin`; чужой комплект возвращает `404` (без раскрытия существования). Audit-meta пишется без содержимого документов (`documents.create/update/approve`, только ids/статус/счётчики/флаги).

### 3.3. Модели данных и правила

- **Справочник:** Pydantic-схемы `backend/app/models/documentation.py` (`_StrictModel`, `extra="forbid"`, `requires_verification=true` для критичных полей, проверка disclaimer/классов/слоёв/приоритетов/стека).
- **Рабочий стол:** модели `backend/app/models/documents.py` (`DocumentRecord`, `DocumentSet*`, parse/approve/update DTO).
- **Правила генерации:** `backend/app/services/document_rules.py` — читает `content/documentation/pipeline_rules.json`, нормализует запись, строит 5 черновиков, применяет `fixed_value`/`transform` (`date_ru`, `year_ru`, `join_series_dose`), выставляет `requires_verification` для пустых/неразобранных/фиксированных полей.
- **Парсер файлов:** `backend/app/services/document_parser.py` — TXT/MD/CSV/JSON/DOCX/PDF (текстовый слой, best-effort), лимиты 1 МБ / 20000 символов / 20 страниц PDF, безопасные ошибки, без OCR.
- **Хранение:** ORM `DocumentSetRow` (`backend/app/db/models.py`), репозиторий `backend/app/repositories/documents.py`, миграция `backend/migrations/versions/0002_document_sets.py` (таблица `document_sets`, JSON/Text/DateTime(timezone=True), без PostgreSQL-специфичных типов).

### 3.4. Тесты

- `backend/tests/test_documentation.py` — справочник: endpoint без auth, порядок форм, уникальность `id`, валидация форм/стека/disclaimer/source_claims/приоритетов/слоёв/decision_label, безопасные `500`.
- `backend/tests/test_documents.py` — рабочий стол: auth required, генерация 5 форм по правилам и трансформациям, валидация записи, parse TXT/DOCX/JSON/CSV и ошибки/PDF best-effort/обрезка, CRUD lifecycle, approve-ограничения (confirm/reviewed/requires_verification/пустые без комментария/повтор/patch после approve), ownership 404 и admin доступ, HTML-экспорт с экранированием и маркерами, audit без содержимого.

Примечание: точные числа тестов в отчёте меняются по мере развития; актуальный прогон фиксируется в отчёте приёмки (`pytest -q`).

## 4. Frontend

### 4.1. Страница `/documentation` (оболочка)

Файлы: `frontend/src/pages/Documentation.tsx`, `frontend/src/pages/Documentation.css`.

Роутинг/навигация:

- lazy-роут в `frontend/src/App.tsx`: `const Documentation = lazy(() => import("./pages/Documentation"));`, маршрут `<Route path="/documentation" element={<Documentation />} />`.
- пункт навигации `Документация` в `frontend/src/components/Layout.tsx` (раздел рабочей оболочки).

Страница — оболочка модуля (без собственной загрузки API): hero + дисклеймер + вкладки.

- **Hero:** eyebrow «Слой 5 · Учебный модуль», заголовок «Автоматизация медицинской документации», пояснение о рабочем столе и справочнике, метка «учебный контур / локальные данные / без автоподписи».
- **Дисклеймер:** `Callout` (warning) с `PIPELINE_RULES.disclaimer` (fallback на учебный текст «не медицинское изделие / ТРЕБУЕТ ПРОВЕРКИ»).
- **Вкладки (ARIA tablist/tab/tabpanel, управление стрелками/Home/End):** `Рабочий стол` (по умолчанию) и `Справочник`.

Компоненты: `DocumentationWorkspace.tsx` (рабочий стол) и `DocumentationReference.tsx` (справочник).

### 4.2. Рабочий стол (`DocumentationWorkspace.tsx`, `DocumentationWorkspace.css`)

Шаги UI (одна страница): источник/файл → запись (форма полей из `pipeline_rules.json`) → 5 черновиков → правка полей/отметки «Проверено специалистом»/комментарии → сохранение/подпись → печать/HTML. Список сохранённых комплектов доступен на странице.

Поведение:

- чат-ассистент в карточке «Шаг 1. Источник записи» (`DocumentationChat.tsx` + `frontend/src/api/chatIntake.ts`): свободное сообщение разбирается локально по детерминированным правилам (`respondToChat`) в поля записи и при полной записи (комплект ещё не открыт) запускает формирование черновиков тем же путём `createDocumentSet`; сообщения чата не сохраняются в БД/API, история — только в состоянии компонента; ПДн не извлекаются, автоподпись и клинические вопросы запрещены, формы вне каталога не выдумываются; тексты/быстрые запросы — из блока `chat` в `pipeline_rules.json`;
- загрузка файла через `parseDocumentFile` (API в VM-режиме, локальный demo-парсер в demo); поддерживаемые форматы показываются по режиму; лимиты 1 МБ / 20000 символов;
- ручная запись по полям `record_fields` (`event_date`, `patient_label`, `age`, `sex`, `event_type`, `vaccine_name`, `series`, `dose`, `specialist`) с подсказкой про учебные/обезличенные данные;
- генерация/обновление черновиков детерминированно по `documentEngine`/`pipeline_rules.json`; статусы полей `auto/needs_review/requires_verification`;
- отметка формы «Проверено специалистом», сохранение комплекта, явное подтверждение и подпись человеком (ФИО/роль, `confirm`), запрет автоподписи; скачивание HTML (`exportDocumentSet`) и печать/PDF через браузер;
- demo-режим: хранение в `localStorage` (`praktikum.documentSets.v1`), вход не требуется; VM-режим: backend + SQLite + auth/CSRF, список/CRUD через `/api/documents/*`.

Доступность/UX: подписи полей, `aria-*`/`aria-live` для статусов и ошибок, явные предупреждения «учебная симуляция / не медицинское изделие / ТРЕБУЕТ ПРОВЕРКИ», предупреждение о привязке к событию (не к прививке), видимые статусы `draft/reviewed/approved`.

### 4.3. Справочник (`DocumentationReference.tsx`)

Прежний каталог/обзор (ленивая загрузка данных через `getDocumentation()` / `GET /api/documentation`; в demo — из `generated-documentation.json`): hero/дисклеймер из `overview.meta`, классы A/B/C, 5 слоёв, код vs модель, стек кандидатов, профили, приоритеты, дорожная карта, роли, риски, метрики, FAQ, демонстрационный конвейер «Одна запись → комплект форм», каталог 55 форм с поиском/фильтрами (setting, A/B/C), раскрытие секций/полей и `source_note`.

Доступность/UX: подписи полей, `aria-label`/`aria-live` для загрузки и счётчика, таблицы в scroll-wrap с `role="region"`, раскрытие секций формы кнопкой с `aria-expanded`/`aria-controls`, состояния «нет форм / ничего не найдено». Стили: `DocumentationReference.css` / `Documentation.css` (адаптивная сетка).

### 4.4. Promo-секция на лендинге

Файлы: `frontend/src/marketing/DocumentationPromo.tsx`, `frontend/src/marketing/DocumentationPromo.css`.

- Секция `#documentation-promo` (`.mkt-section.mkt-section--paper.lp-docpromo`) с заголовком «Автоматизация медицинской документации», CTA «Открыть модуль» → `/documentation`.
- SVG-иллюстрация цепочки (5 шагов: «Запись приёма → Структура → Справочники → Черновики форм → Проверка», подпись «подпись человека»).
- 4 карточки принципов (одна запись → комплект форм; 5 слоёв; код вместо модели; человек — финальный редактор и подпись).
- Дисклеймер-блок «ТРЕБУЕТ ПРОВЕРКИ»: учебная симуляция, не медицинское изделие, примеры требуют проверки, черновик не подписывается автоматически.
- Ссылки на модуль присутствуют в `frontend/src/marketing/MarketingHeader.tsx` и `frontend/src/marketing/MarketingFooter.tsx` (якорь/маршрут на `/documentation` и/или promo-блок лендинга).

## 5. Demo/API-интеграция

### 5.1. Клиент и demo-режим

- `frontend/src/api/client.ts`:
  - справочник: `getDocumentation(): Promise<DocumentationPayload>` — `GET /api/documentation` (в `DEMO_MODE` — из generated JSON);
  - рабочий стол: `parseDocumentFile`, `listDocumentSets`, `getDocumentSet`, `createDocumentSet`, `updateDocumentSet`, `approveDocumentSet`, `exportDocumentSet` — вызывают `/api/documents/*` в VM-режиме, а в `DEMO_MODE` делегируют в `frontend/src/api/documentDemo.ts`.
- `frontend/src/api/documentEngine.ts`: детерминированные правила/нормализация/генерация 5 черновиков/проверки approve/HTML-экспорт (использует `generated-pipeline-rules.json`).
- `frontend/src/api/documentDemo.ts`: demo-парсер и хранилище комплектов. Парсер поддерживает только TXT/MD/CSV/JSON; для DOCX/PDF возвращает понятную ошибку «разбор доступен на ВМ с backend». Комплекты сохраняются в `localStorage` (ключ `praktikum.documentSets.v1`).
- Типы фронтенда: `frontend/src/types.ts`.

### 5.2. Генерация demo-payload

Скрипт: `scripts/sync_demo_documentation.mjs`.

Назначение: синхронизирует demo-снимки из `content/documentation/`:
- `frontend/src/api/generated-documentation.json` (overview + forms),
- `frontend/src/api/generated-pipeline-rules.json` (pipeline_rules).

Поведение:

- читает `principles.json`, `pipeline_rules.json` и все `*.json` из `content/documentation/forms/` (файлы по имени, порядок форм внутри файла сохраняется);
- выполняет базовую структурную проверку (обязательные поля/разделы, `schema_version === 1`, `meta.requires_verification === true`, непустые строки, уникальность `id` форм, структура pipeline_rules/templates/record_fields);
- полная предметная валидация контракта выполняется backend-валидатором (`validate_documentation.py` / `documentation_store` + правила pipeline);
- пишет JSON с форматированием (`2` пробела) и завершающим переводом строки.

Режимы запуска:

```powershell
node scripts/sync_demo_documentation.mjs          # перегенерировать
node scripts/sync_demo_documentation.mjs --check  # проверить актуальность (exit 1 при расхождении)
```

### 5.3. Как обновлять после правки контента

1. Изменить `content/documentation/principles.json`, `pipeline_rules.json` и/или файлы в `content/documentation/forms/*.json` (соблюдая `SCHEMA.md`).
2. Проверить контракт: `backend\.venv\Scripts\python.exe scripts\validate_documentation.py` (проверяет и `pipeline_rules.json`).
3. Перегенерировать demo-снимки: `node scripts/sync_demo_documentation.mjs`.
4. При необходимости проверить актуальность в CI-режиме: `node scripts/sync_demo_documentation.mjs --check`.
5. Прогнать проверки backend/frontend (см. раздел 6).

## 6. Проверка и эксплуатация

### 6.1. Команды

```powershell
# Валидация учебного контента документации (принципы + формы + pipeline_rules.json, UTF-8 без BOM)
backend\.venv\Scripts\python.exe scripts\validate_documentation.py

# Актуальность demo-снимков (generated-documentation.json + generated-pipeline-rules.json)
node scripts/sync_demo_documentation.mjs --check

# Backend
cd backend
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m pytest tests/test_documentation.py tests/test_documents.py -q
.\.venv\Scripts\python.exe -m ruff check app tests
.\.venv\Scripts\python.exe -m mypy app

# Frontend
cd frontend
npx tsc --noEmit

# Лендинг/маркетинг + smoke /documentation (рабочий стол в demo)
node scripts/check_landing.mjs --base <BASE_URL> --no-shots

# Правила чат-ассистента рабочего стола (142 проверки, без сети)
node scripts/check_chat_intake.mjs

# Headless Chrome/CDP smoke рабочего стола (99 проверок, сценарий C — чат-ассистент)
node scripts/check_documents_workspace.mjs
```

Примечание: команды сборки/сервера здесь приведены как справка по проверке; в рамках текущей подзадачи они не запускались.

### 6.2. Актуальный срез проверки

- Контент: **55 форм в 6 файлах** (A=10, B=20, C=25; типы: children 7, emergency 3, inpatient 9, outpatient 19, preventive 4, primary_care 5, statistics 8), **3 класса**, **5 слоёв**, **11 кандидатов стека** (все не подключены, `license_status` «ТРЕБУЕТ ПРОВЕРКИ»), **3 профиля**, **10 приоритетов**, **5 этапов** дорожной карты, **5 ролей**, **6 рисков**, **5 source_claims + 6 recommended** метрик, **6 FAQ**. Демо-pipeline в `principles.json` — 6 полей записи → 5 форм; рабочие правила в `pipeline_rules.json` — 9 полей записи (`record_fields`) → 5 шаблонов (`templates`).
- Backend: `pytest` покрывает справочник (`tests/test_documentation.py`, 19 тестов) и рабочий стол (`tests/test_documents.py`, 15 тестов); `ruff` и `mypy --strict` — чисто. Суммарный passed/число файлов strict-прогона фиксируется в отчёте приёмки (не дублируется здесь, чтобы не расходиться).
- Frontend: `tsc --noEmit` — проверка типов (в составе стандартной проверки).
- Чат-ассистент: `node scripts/check_chat_intake.mjs` — 142 проверки на реальном `pipeline_rules.json` без сети (результат реализации: 142/142 OK; см. ADR-0013).
- Рабочий стол (headless Chrome/CDP smoke): `node scripts/check_documents_workspace.mjs --base <URL> --out-dir <dir>` — 99 проверок, 99/99 OK; добавлен сценарий C (чат-ассистент: автоформирование 5 черновиков из быстрого запроса, «очисти», неполное сообщение, ПДн, отказ в автоподписи, 086/у вне каталога, сброс диалога, помощь). При признаках ПДн (включая дату рождения) или запросе формы вне каталога в том же сообщении формирование блокируется: «сформируй» не обходит блок, нужен отдельный запрос «сформируй» (без ПДн/вне-каталожного кода) или кнопка «Сформировать черновики».
- Smoke `scripts/check_landing.mjs --base <BASE_URL> --no-shots`: для `/documentation` проверяется рабочий стол в demo (17 проверок: `docws`, поля записи, загрузка файла, генерация, чат-ассистент и его ARIA/поля, быстрые запросы, фраза про локальные детерминированные правила без облачных LLM, вкладка «Справочник», отсутствие ошибки загрузки/входа); ранее было 14 проверок (справочный smoke), текущие 17 включают 3 проверки чат-ассистента. Итоговое число проверок без скриншотов — 67 (актуальное число по `scripts/check_landing.mjs`).

## 7. Ограничения и открытые вопросы

### 7.1. Ограничения

- Модуль учебный: не медицинское изделие, не источник клинических рекомендаций, не автоподпись и не автоутверждение документов.
- Рабочий стол формирует черновики по детерминированным правилам; локальная LLM в MVP не подключена (провайдер моделей — mock). Человек проверяет и подтверждает результат.
- OCR/сканы не подключены; PDF обрабатывается только по текстовому слою (best-effort, ограничение по страницам/размеру). В demo DOCX/PDF не разбираются.
- Официальные наименования/номера/редакции форм и приказов — **ТРЕБУЕТ ПРОВЕРКИ** по первоисточникам.
- Лицензии, размеры, WER/метрики и применимость компонентов стека — **ТРЕБУЕТ ПРОВЕРКИ**; все кандидаты помечены как не подключённые (`connected: false`).
- Метрики эффекта из конспекта — заявленные, не подтверждённые пилотом; для внедрения нужны собственные замеры «до/после».
- Retention/backup/политика хранения загруженных текстов и комплектов (в т.ч. `source_text`) — решение владельца (см. D10); в demo хранение только в `localStorage` браузера.
- Только учебные/обезличенные данные; реальные ПДн в модуль не вводятся.
- Никаких облачных сервисов/CDN/внешних API для данных модуля.

### 7.2. Открытые вопросы / решения владельца

1. Подтвердить официальные наименования и номера форм по действующим приказам/реестрам (в т.ч. унификация кодов `у`/`у-` и электронных СЭМД-форм).
2. Подтвердить актуальные редакции приказов и срок действия ссылочных норм, упомянутых в источнике-конспекте.
3. Подтвердить лицензии/условия использования кандидатов стека перед любым подключением.
4. Определить состав пилота и метрики «до/после», которые будут реально измеряться.
5. Уточнить целевой контур развёртывания (рабочее место / локальный сервер / интеграция с МИС) и требования ИБ.
6. Подтвердить, какие формы из каталога входят в минимальный учебный сценарий, а какие остаются справочными.

### 7.3. Спорные допущения (зафиксировать до правок контента)

- Использованы описательные `id`/коды у протоколов лаборатории/лучевой диагностики/ЭКГ (в конспекте приведены как шаблоны без единого номера; в `source_note` отмечено «описательный код») — **ТРЕБУЕТ ПРОВЕРКИ**.
- Формы `005/у` и `009/у` в конспекте упомянуты совместно без раскрытия различий; в каталоге названия разведены по коду формы (`форма 005/у` / `форма 009/у`), назначение и различие — **ТРЕБУЕТ ПРОВЕРКИ** по действующей номенклатуре.
- `form-067-u` названа как «Карта учёта ПМУ (патронаж)» по конспекту, без подстановки иного официального названия; расшифровка аббревиатуры ПМУ — **ТРЕБУЕТ ПРОВЕРКИ**.
- `form-fap` — учебное обобщение (контур/комплект документации ФАП по Части 10 конспекта), а не отдельная нумерованная форма; в `title`/`source_note` это помечено явно.
- `journal-mibp`, `journal-disinfection`, `journal-sterilization`, `journal-cold-chain`, `journal-consumables` — учебные журналы по Части 7 конспекта; официальные наименования/номера/необходимость раздельных журналов — **ТРЕБУЕТ ПРОВЕРКИ**.
- Названия/состав `008/у` и `001/у` приведены по конспекту; официальные формулировки и обязательность полей — **ТРЕБУЕТ ПРОВЕРКИ**.
- Пробелы каталога, ранее отмеченные в этом пункте, частично закрыты: добавлены 4 учебные карточки в `content/documentation/forms/supplementary.json` — `031/у` (тетрадь учёта вызовов на дом), журнал беременных, тетрадь учёта родов на дому, форма № 35 (отчёт по канцер-регистру). Детализация полей/секций в конспекте отсутствует, поэтому у всех четырёх `sections: []`, `requires_verification: true`, в `source_note` есть пометка «ТРЕБУЕТ ПРОВЕРКИ». Сводные ведомости ФАП (Часть 10) отдельной карточкой по-прежнему не заведены; состав MVP и необходимость добавления — решение владельца, **ТРЕБУЕТ ПРОВЕРКИ**.
- `sync_demo_documentation.mjs` выполняет базовую структурную проверку (обязательные поля, `requires_verification === true`, уникальность `id`, валидный JSON); источником истины по полному контракту остаётся backend-валидация (`validate_documentation.py` / Pydantic-схемы). Это осознанное разделение, но его нужно учитывать при изменении схемы.
