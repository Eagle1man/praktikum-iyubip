# Рабочий стол документов (`/documentation`)

Документ описывает рабочий контур модуля «Автоматизация медицинской документации» в проекте «ПрактикУМ»: локальный учебный кабинет для работы с документами на странице `/documentation`. Документ опирается на код и контент репозитория; предположения вне кода помечены как «ТРЕБУЕТ ПРОВЕРКИ».

Связанные документы: `docs/LAYER5_DOCUMENTATION.md`, `docs/api.md`, `docs/architecture.md`, `docs/UI_V2.md`, `docs/P1_STATUS.md`, `docs/CONTENT_VALIDATION.md`, `docs/decisions/ADR-0012-documents-workspace.md`, `docs/decisions/ADR-0013-chat-intake.md`, `docs/CAPACITY_PROFILE.md`, `content/documentation/SCHEMA.md`, `content/documentation/pipeline_rules.json`.

## 1. Назначение и границы

**Назначение:** рабочий учебный кабинет для работы с документами: загрузить или ввести одну учебную запись → разобрать файл/проверить данные → сформировать черновики 5 связанных форм → отредактировать, проверить, подписать человеком → распечатать или экспортировать HTML.

**Границы и обязательные ограничения:**

- Учебный контур. **Не медицинское изделие.** Не ставит диагнозы, не назначает лечение, не принимает клинических решений.
- Все сведения в генерируемых черновиках считаются требующими проверки: статус/маркер **«ТРЕБУЕТ ПРОВЕРКИ»** используется в правилах, шаблонах, предупреждениях парсера и в экспорте.
- Автоподпись и самоутверждение запрещены. Подтверждение комплекта выполняет только человек (явное подтверждение + ФИО/роль).
- Используются только учебные/обезличенные данные. Реальные персональные данные в контент/тестовые сценарии не вносятся.
- Локальный контур без облака/CDN: frontend и backend работают локально; парсинг и генерация черновиков детерминированы (правила из JSON), без внешних API. Локальная LLM опциональна и в текущем MVP не требуется.
- Содержимое документов/файлов не должно попадать в логи и audit-meta (см. раздел 8).

## 2. Пользовательский сценарий (UI)

Страница: `/documentation` (route в `frontend/src/App.tsx`, страница `frontend/src/pages/Documentation.tsx`).

**Фактическое устройство UI:**

- `Documentation.tsx` — оболочка страницы: hero, дисклеймер, вкладки и `tabpanel`.
- Вкладки: **«Рабочий стол»** (по умолчанию, `frontend/src/pages/DocumentationWorkspace.tsx`, стили `DocumentationWorkspace.css`, префикс `.docws-*`) и **«Справочник»** (`frontend/src/pages/DocumentationReference.tsx`, прежний обзор/каталог 55 форм).
- Переключение вкладок доступно с клавиатуры (ArrowLeft/ArrowRight/Home/End), активная вкладка монтирует соответствующий компонент.

**Сценарий рабочего стола (по реализации):**

1. Открыть `/documentation` → по умолчанию открывается вкладка «Рабочий стол».
2. Ввести учебную запись вручную или загрузить файл. Поддерживаемые форматы в UI/backend: TXT, MD, CSV, JSON, DOCX, PDF (текстовый слой). В demo-режиме браузерный разбор доступен только для TXT/MD/CSV/JSON; DOCX/PDF в demo отклоняются с пояснением о разборе на ВМ/backend.
3. Нажать разбор файла (`POST /api/documents/parse` в VM-режиме, локальный разбор в demo): получить `suggested`, `matches` (evidence), `missing_required`, `warnings`, извлечённый текст. Предложенные значения требуют проверки специалистом.
4. Проверить/исправить запись по подсказкам правил (`record_fields` из `content/documentation/pipeline_rules.json`), затем нажать «Сформировать черновики».
5. Сформировать комплект из 5 черновиков (по `pipeline_rules.json`): `112/у` («История развития ребёнка»), `156/у-93` («Карта профилактических прививок (учётная форма / сертификат)»), `064/у` («Журнал учёта профилактических прививок»), `журнал МИБП` («Журнал медицинских иммунобиологических препаратов (МИБП)»), `форма № 5` («Сведения о профилактических прививках (сводная форма)»).
6. Заполнение полей детерминировано: значения берутся из записи по `source` + `transform` (`date_ru`, `year_ru`, `join_series_dose`); фиксированные значения (`fixed_value`) помечаются по `fixed_status` (в правилах — `requires_verification`); пустые/непреобразованные/неуказанные значения получают `requires_verification` и примечание «Не указано в записи — заполняет и проверяет специалист» / «ТРЕБУЕТ ПРОВЕРКИ». Значения не выдумываются.
7. Редактировать значения полей, отмечать «Проверено специалистом» (`human_checked`) и добавлять комментарии. Для формы доступна отметка `reviewed`.
8. Сохранить черновик (`create`/`update`). Статусы комплекта: `draft` → `reviewed` → `approved`. Статус `reviewed` вычисляется, когда все формы отмечены reviewed.
9. Подтвердить/подписать комплект человеком: указать ФИО/идентификатор специалиста, роль/должность, комментарий (опционально) и поставить явный чекбокс подтверждения (`confirm=true`). Условия approve: `confirm=true`; все формы `reviewed`; все поля, требующие проверки (`status == requires_verification`) или пустые, отмечены `human_checked`; для пустых полей есть комментарий. Автоматическая подпись запрещена.
10. После approve комплект получает статус `approved`; повторный approve и изменение (PATCH) запрещены (backend возвращает `409`; demo-движок возвращает ошибку).
11. Печать/PDF через браузер и скачивание HTML: экспорт формирует HTML-страницу с дисклеймером, статусом, записью, таблицами форм и блоком подписи (`GET /api/documents/sets/{id}/export` в VM-режиме, локальная генерация в demo). Печать — средствами браузера.
12. Список сохранённых комплектов: в demo читается из `localStorage`; в VM-режиме — через `GET /api/documents/sets`.

**Чат-ассистент (встроен в «Шаг 1. Источник записи»)**

- Где: в карточке «Шаг 1. Источник записи» над загрузкой файла и формой ручной записи (`frontend/src/pages/DocumentationChat.tsx`, встроен в `frontend/src/pages/DocumentationWorkspace.tsx`, стили `.docws-chat*` в `frontend/src/pages/DocumentationWorkspace.css`). Можно написать учебную запись обычными словами вместо загрузки файла или ручного заполнения формы.
- Как пользоваться: написать сообщение (например, «прививка от гриппа учебному пациенту-01 15.01.2026, специалист — медсестра прививочного кабинета») и нажать «Отправить» или Enter; Shift+Enter — новая строка. Быстрые запросы (`#docws-chat-suggestions`) берутся из `chat.quick_prompts` в `pipeline_rules.json`: «Прививка (пример)», «Что нужно указать?», «Какие формы доступны?». Кнопка «Сбросить диалог» (`#docws-chat-reset`) очищает только лог диалога, запись и комплект не трогает.
- Как работает: клиентский детерминированный разбор в `frontend/src/api/chatIntake.ts` (`respondToChat({ text, record, rules, now, canAutoGenerate })` → `ChatReply`, `chatWelcome(rules)`), LOCAL ONLY — без сети и без облачных/локальных LLM. Если запись полная и комплект ещё не открыт, ассистент сам запускает формирование черновиков 5 форм (`action: "generate"`). При признаках ПДн и при запросе формы вне каталога автоформирование блокируется даже при полной записи (`action=none`, в ответе просьба нажать «Сформировать черновики» или написать «сформируй»); при уже открытом комплекте молча не перегенерирует запись, а просит нажать «Сформировать черновики». Явная команда «сформируй» на полной записи запускает генерацию.
- Что умеет: распознавать русские даты (`15.01.2026`, `2026-01-15`, «15 января 2026», «сегодня/вчера» по системному времени с пометкой «проверьте»), учебного пациента (нормализация «учебному пациенту-01» → «учебный пациент-01»), препарат/прививку, серию, дозу, специалиста/роль, возраст/дату рождения, пол, тип события; отвечать на «что нужно указать» (обязательные поля) и «какие формы доступны» (5 форм каталога); выполнять команды «пример», «очисти», «сформируй».
- Чего не делает: день и месяц без года не дополняет годом (просит полную дату); не извлекает идентификационные поля при признаках ПДн (11 цифр, СНИЛС, слова «полис/снилс/паспорт/инн/телефон») и предупреждает; предупреждает о похожести на реальные ФИО; отказывает в автоподписи («Автоматическая подпись запрещена…»); не отвечает на клинические вопросы (дозировки/лечение/диагноз — «ТРЕБУЕТ ПРОВЕРКИ»); не выдумывает формы вне каталога (`086/у` и др. — сообщает, что доступны 5 форм каталога, добавление шаблона ТРЕБУЕТ ПРОВЕРКИ).
- Команды/действия: «пример»/«образец»/«подставь пример» → подставить учебный пример; «очисти»/«сброс»/«начнём заново»/«новая запись» → очистить запись (как новая запись); «сформируй»/«сгенерируй»/«сделай комплект» → сформировать черновики при полной записи.
- Приватность и сохранение: сообщения чата не сохраняются в БД и не отправляются в API — история диалога живёт только в состоянии компонента. В комплект попадают только распознанные поля записи; источник записи не затирается (если запись пришла из загруженного файла, сохраняются `source_kind=upload` и текст файла; для ручной/чат-записи — `source_kind=manual`). Затем используется существующий путь `generateFromRecord(...)` → `createDocumentSet` (тот же `POST /api/documents/sets` на ВМ, `localStorage` в demo). Если сформировать комплект не удалось, ассистент добавляет реплику с просьбой проверить сообщение об ошибке и нажать «Сформировать черновики». Backend API не менялся (7 маршрутов).
- Доступность/ID: лог `#docws-chat-log` (`role="log"`, `aria-live="polite"`, `aria-relevant="additions"`, `aria-busy`), ввод `#docws-chat-input`, отправка `#docws-chat-send`, сброс диалога `#docws-chat-reset`, подсказки `#docws-chat-suggestions`; предупреждения — отдельными блоками `.docws-chat__warning`.
- Правила и контракт: блок `chat` в `content/documentation/pipeline_rules.json` (`assistant_title`, `intro`, `rules_note`, `input_placeholder`, `quick_prompts`, `unsupported_form_codes`, `catalog_note` с маркером «ТРЕБУЕТ ПРОВЕРКИ»), синхронизируется в `frontend/src/api/generated-pipeline-rules.json`, проверяется `scripts/validate_documentation.py`; типы `PipelineChatRules`/`PipelineChatQuickPrompt`/`PipelineRules.chat?` в `frontend/src/types.ts`.
- Проверка: `node scripts/check_chat_intake.mjs` (Node-скрипт: esbuild-бандл `chatIntake.ts` + реальный `pipeline_rules.json`, без сети; 58 проверок, результат 58/58 OK). Решение и альтернативы — `docs/decisions/ADR-0013-chat-intake.md`.

**Ограничения режимов:**

- Demo-режим (`VITE_DEMO_MODE=true`): нет backend, нет auth/CSRF, данные только в браузере; разбор только TXT/MD/CSV/JSON; DOCX/PDF не разбираются; список/подпись/экспорт работают локально.
- Режим ВМ (`VITE_DEMO_MODE` не true): frontend обращается к backend `/api/*`, требуется вход (`/login`), cookie+CSRF; хранилище — БД backend (SQLite по умолчанию).

## 3. Контракт правил `content/documentation/pipeline_rules.json`

Единый источник правил конструктора: `content/documentation/pipeline_rules.json` (schema_version `1`).

**Состав:**

- `disclaimer` — обязательный учебный дисклеймер (содержит «ТРЕБУЕТ ПРОВЕРКИ» и «Не медицинское изделие»).
- `limits`: `max_source_chars = 20000`, `max_upload_bytes = 1048576` (1 МБ).
- `record_fields` (9 полей записи): `event_date` (date, required), `patient_label` (text, required), `age` (text), `sex` (select: пусто/женский/мужской), `event_type` (select, required: «Профилактическая прививка», «Осмотр/наблюдение»), `vaccine_name` (text, required), `series` (text), `dose` (text), `specialist` (text, required). Для полей заданы label/hint/placeholder/example/опции.
- `templates` (5 форм): `id`, `code`, `title`, `note`, `fields[]`. Поле шаблона может иметь `source`, `transform`, `fixed_value`, `fixed_status`, `required`.
- `transforms` (фактически используемые): `date_ru` (дата → `ДД.ММ.ГГГГ`), `year_ru` (дата → `ГГГГ г.`), `join_series_dose` (склейка `series + dose`).
- `chat` — правила чат-ассистента рабочего стола: `assistant_title`, `intro`, `rules_note`, `input_placeholder`, `quick_prompts[]` (`label`/`text`, 3 быстрых запроса), `unsupported_form_codes[]` (формы вне каталога, например `086/у`), `catalog_note` (с маркером «ТРЕБУЕТ ПРОВЕРКИ»). Проверяется `scripts/validate_documentation.py`.

**Поведение правил:**

- Пустые/неизвестные/непреобразованные значения не угадываются — поле получает `status = requires_verification` и примечание о проверке.
- Фиксированные учебные значения (`fixed_value`) могут быть помечены `fixed_status = requires_verification` (в текущих правилах: статус «Выполнено… проверить» в 112/у и агрегат формы № 5).
- Агрегат/производное значение: `join_series_dose` и счётчик формы № 5 — учебные производные значения, требуют проверки.

**Синхронизация/валидация:**

- `scripts/sync_demo_documentation.mjs` синхронизирует `content/documentation/principles.json` + формы в `frontend/src/api/generated-documentation.json` и `content/documentation/pipeline_rules.json` в `frontend/src/api/generated-pipeline-rules.json`.
- Проверка актуальности: `node scripts/sync_demo_documentation.mjs --check`. Генерация: `node scripts/sync_demo_documentation.mjs`.
- Backend читает правила из `content/documentation/pipeline_rules.json` (`backend/app/services/document_rules.py`); frontend движок/demo читает сгенерированный JSON (`frontend/src/api/documentEngine.ts` импортирует `./generated-pipeline-rules.json`).
- `scripts/validate_documentation.py` проверяет контракт `content/documentation/` (включая `pipeline_rules.json`).

## 4. Backend API `/api/documents/*`

**Назначение:** серверный контур рабочего стола документов (разбор файла, хранение комплектов, обновление, подтверждение человеком, экспорт HTML).

**Фактическое состояние в коде:** роутер реализован в `backend/app/api/documents.py` и подключён в `backend/app/main.py` в защищённый блок (`protected = [Depends(get_current_user), Depends(verify_csrf)]`, `prefix="/api"`, tag `documents`). Модели — `backend/app/models/documents.py`; репозиторий — `backend/app/repositories/documents.py`; сервисы — `backend/app/services/document_rules.py`, `backend/app/services/document_parser.py`; БД-модель — `DocumentSetRow` в `backend/app/db/models.py`; миграция — `backend/migrations/versions/0002_document_sets.py`.

**Общие правила:**

- Защита: router подключён с зависимостями `get_current_user` + `verify_csrf` (CSRF проверяется для state-changing запросов; безопасные методы проходят проверку по общей логике проекта). Дополнительно endpoints используют `get_current_user`/`get_db` в параметрах.
- Доступ к комплекту: владелец (`owner_id == current_user.id`) или `admin`; чужой/несуществующий комплект не раскрывается (`404`).
- Аудит: только метаданные (без содержимого документов/текста). События: `documents.create`, `documents.update`, `documents.approve` (`object_type=document_set`, meta без record/forms/source_text).
- Ответы ошибок: формат FastAPI `{"detail": ...}`.

### Эндпоинты (фактический контракт)

| Метод | Путь | Назначение | Вход (ключевое) | Выход | Статусы/ошибки (по коду) |
|---|---|---|---|---|---|
| POST | `/api/documents/parse` | Разобрать загруженный файл и предложить значения записи | multipart `file: UploadFile` | `DocumentParseResult` (`filename`, `extension`, `text_length`, `extracted_text`, `truncated`, `suggested`, `matches[]`, `missing_required[]`, `warnings[]`) | 200; 400 пустой файл; 413 файл > 1 МБ; 415 неподдерживаемый формат; 422 ошибка чтения/извлечения/кодировки/битый DOCX/PDF; 401/403 по auth/CSRF |
| POST | `/api/documents/sets` | Создать комплект черновиков из одной записи | JSON `DocumentSetCreate` (`title?`, `record`, `source_kind`, `source_filename?`, `source_text?`) | `DocumentSet` | 200; 422 ошибка валидации payload/записи; 401/403 |
| GET | `/api/documents/sets` | Список комплектов текущего пользователя | — | `DocumentSetList` (`items: DocumentSetSummary[]`) | 200; 401/403 |
| GET | `/api/documents/sets/{set_id}` | Получить комплект | path `set_id` | `DocumentSet` | 200; 404 не найден/чужой; 401/403 |
| PATCH | `/api/documents/sets/{set_id}` | Обновить черновик (title/forms: value/human_checked/comment/reviewed) | JSON `DocumentSetUpdate` (`title?`, `forms[]`) | `DocumentSet` | 200; 404 не найден/чужой; 409 если комплект уже approved; 422 пустое название/несовпадение состава форм или полей; 401/403 |
| POST | `/api/documents/sets/{set_id}/approve` | Подтвердить/подписать комплект человеком | JSON `DocumentSetApprove` (`confirm=true`, `signer_name`, `signer_role`, `comment?`) | `DocumentSet` (`status=approved`, заполнены approved_* ) | 200; 404 не найден/чужой; 409 если уже approved / confirm!=true / не все формы reviewed / есть непроверенные `requires_verification` или пустые поля без подтверждения / пустое поле без комментария; 401/403 |
| GET | `/api/documents/sets/{set_id}/export` | Экспорт комплекта в HTML для печати/сохранения в PDF браузером | path `set_id` | `HTMLResponse` (`text/html; charset=utf-8`, `Content-Disposition: inline; filename="document-set-{id}.html"`) | 200; 404 не найден/чужой; 401/403 |

**Детали поведения:**

- Parse: backend читает не более `max_upload_bytes + 1` байта, отклоняет переполнение до парсинга; ошибки парсера маппятся в HTTP через `DocumentParseError.status_code/detail`.
- Create: запись нормализуется схемой `DocumentRecordInput`; формы строятся детерминированно через `build_draft_forms`; статус `draft`, version `1`; audit `documents.create` с meta `{status, forms_count, source_kind}`.
- List: возвращает комплекты владельца (`list_by_owner`), сортировка по `updated_at desc, created_at desc`.
- Update: разрешён только для не-`approved`; состав форм/полей должен совпадать с сохранённым черновиком (иначе 422); обновляются только `value/human_checked/comment/reviewed` и опционально `title`; статус пересчитывается (`reviewed` если все формы reviewed, иначе `draft`); version инкрементируется; audit `documents.update`.
- Approve: проверяет `confirm`, статус не approved, все формы reviewed, проверку полей и комментарии для пустых полей; пишет `approved_at/by_user_id/by_name/by_role/sign_comment`, status `approved`, version+1; audit `documents.approve`.
- Export: доступен для draft/reviewed/approved (владельцу/admin); HTML экранирует значения (`html.escape`), включает дисклеймер, watermark статуса и блок подписи.

### Правила approve (должны соблюдаться и в UI, и в backend)

- `confirm` должен быть `true` (явное подтверждение; автоматическая подпись запрещена).
- `signer_name` и `signer_role` обязательны (непустые, min длина 2 по backend-схеме).
- Все формы должны быть отмечены как проверенные (`reviewed=true`).
- Каждое поле, которое `requires_verification` **или** пустое, должно быть отмечено `human_checked=true`.
- Для пустого поля обязателен комментарий.
- После успешного approve: статус `approved`, фиксируются `approved_at`, `approved_by_user_id/name/role`, `sign_comment`, увеличивается `version`.
- После approve изменения (PATCH) и повторный approve запрещены (409).

### Схема хранения: `document_sets`

Таблица: `document_sets` (ORM: `DocumentSetRow`, миграция `backend/migrations/versions/0002_document_sets.py`, ревизия `0002_document_sets`, зависит от `0001_initial`).

| Поле | Тип | Назначение |
|---|---|---|
| `id` | `String(36)`, PK | Идентификатор комплекта (UUID строкой). |
| `owner_id` | `String(36)`, FK `users.id` (CASCADE) | Владелец комплекта. |
| `title` | `String(200)` | Название комплекта. |
| `status` | `String(20)` | `draft` / `reviewed` / `approved`. |
| `source_kind` | `String(20)` | `manual` / `upload`. |
| `source_filename` | `String(255)`, nullable | Имя исходного файла (только для upload; basename). |
| `source_text` | `Text`, nullable | Извлечённый/введённый текст источника (ограничен лимитом; для upload). |
| `record` | `JSON` | Нормализованная запись (ключи `record_fields`). |
| `forms` | `JSON` | Снимок 5 форм с полями/статусами/комментариями/флагами. |
| `approved_at` | `DateTime(timezone=True)`, nullable | Время подтверждения. |
| `approved_by_user_id` | `String(36)`, FK `users.id`, nullable | Пользователь, подтвердивший комплект. |
| `approved_by_name` | `String(200)`, nullable | ФИО/идентификатор подписанта. |
| `approved_by_role` | `String(100)`, nullable | Роль/должность подписанта. |
| `sign_comment` | `Text`, nullable | Комментарий подписи. |
| `created_at` | `DateTime(timezone=True)` | Время создания. |
| `updated_at` | `DateTime(timezone=True)` | Время последнего изменения. |
| `version` | `Integer` | Версия записи (инкремент при изменениях). |

Индексы: `ix_document_sets_owner_id` (`owner_id`), `ix_document_sets_created_at` (`created_at`).

Примечание по переносимости: используются `JSON`, `String`, `DateTime(timezone=True)` (без PostgreSQL-специфичных JSONB/Enum/TIMESTAMP без TZ).

## 5. Парсер файлов

Реализация: `backend/app/services/document_parser.py` (backend), `frontend/src/api/documentEngine.ts` (demo/browser).

**Поддерживаемые форматы:**

- Backend: `txt`, `md`, `markdown`, `csv`, `json`, `docx`, `pdf` (текстовый слой).
- Demo (браузер): `txt`, `md`, `markdown`, `csv`, `json`. `docx`/`pdf` в demo отклоняются с сообщением о разборе на ВМ/backend.

**Обработка:**

- Текстовые форматы (`txt/md/markdown/csv/json`): декодирование UTF-8-sig, fallback CP1251 (backend).
- DOCX: чтение `word/document.xml` из zip (stdlib `zipfile` + `xml.etree.ElementTree`), извлечение текста параграфов; ограничение размера распакованного XML (`MAX_DOCX_UNCOMPRESSED_BYTES = 5 МБ`).
- PDF: best-effort извлечение текстового слоя. Сначала попытка через `pypdf` (если установлен; зависимость не обязательна), иначе эвристика по текстовым операторам (`Tj/TJ` и т.п.). Поддерживаются только документы с текстовым слоем; сканы/сложные шрифты могут не распознаться. OCR в MVP не подключён.
- Лимиты: размер файла ≤ 1 МБ (`max_upload_bytes`), текст ≤ 20000 символов (`max_source_chars`, лишнее обрезается с предупреждением), PDF — до 20 страниц (`MAX_PDF_PAGES = 20`).
- Неизвестный формат / пустой файл / битый DOCX / нечитаемый текст / слишком большой файл → контролируемые ошибки с русскими сообщениями (backend: `DocumentParseError` со статусом 400/413/415/422; demo: `Error`).
- Фактические сообщения (backend): неподдерживаемый формат — `Формат файла не поддерживается. Доступны: TXT, MD, CSV, JSON, DOCX, PDF (текстовый слой).`; пустой файл — `Файл пуст.`; превышение размера — `Файл больше 1 МБ. Уменьшите файл или введите данные вручную.`; при обрезке текста — `Текст сокращён до 20000 символов; разбор выполнен по началу документа.`
- Извлечение полей: детерминированное (без LLM). Для JSON/CSV — чтение известных ключей/колонок (`record_fields`); для остальных/как fallback — regex-поиск по меткам (дата, пациент, возраст, пол, препарат/прививка, серия, доза, специалист) + эвристика `event_type` по ключевым словам.
- Результат: `suggested`, `matches` (key/label/value/evidence), `missing_required`, `warnings`, `extracted_text`, `truncated`, `text_length`.
- Предупреждение о проверке распознанных значений (backend): `Распознанные значения требуют проверки специалистом (ТРЕБУЕТ ПРОВЕРКИ).` (добавляется, когда есть `suggested`). Frontend demo-движок использует тот же смысл предупреждения («ТРЕБУЕТ ПРОВЕРКИ»).
- Содержимое файла/текста не логируется (парсер возвращает результат; API не пишет текст в audit).

## 6. Demo-режим и режим ВМ

### Demo-режим (GitHub Pages / `VITE_DEMO_MODE=true`)

- Без backend, без auth/CSRF. Определяется по `import.meta.env.VITE_DEMO_MODE === "true"` (`frontend/src/api/client.ts`, `frontend/src/auth/session.ts`).
- Разбор файлов: только TXT/MD/CSV/JSON в браузере (`frontend/src/api/documentDemo.ts` + `documentEngine.ts`). DOCX/PDF недоступны — показывается сообщение о необходимости ВМ/backend.
- Комплекты хранятся в `localStorage` браузера, ключ `praktikum.documentSets.v1` (JSON-массив `DocumentSet[]`).
- Формирование/редактирование/проверка/подпись/экспорт HTML работают локально (движок `documentEngine.ts`).
- Данные не покидают браузер (нет сетевых вызовов в demo-ветке клиента).
- Ограничения: данные привязаны к одному браузеру/профилю; очистка storage/кэша браузера удаляет комплекты; нет серверного аудита/общего доступа; нет server-side ownership.

### Режим ВМ (`VITE_DEMO_MODE` не true)

- Frontend использует backend API (`/api/...`) с `credentials: "include"` и CSRF-заголовком `X-CSRF-Token` для небезопасных методов (`frontend/src/api/client.ts`, `frontend/src/auth/session.ts`).
- Вход через `/login`; сессия — cookie (`praktikum_sid`) + CSRF cookie (`praktikum_csrf`).
- Хранилище комплектов — БД backend (`document_sets`, SQLite по умолчанию через `DATABASE_URL`).
- Разбор файлов на backend поддерживает DOCX/PDF (текстовый слой) и те же текстовые форматы.

## 7. Развёртывание на ВМ

**Локальный запуск (по README/скриптам репозитория):**

- Windows/PowerShell: `.\scripts\install.ps1` (venv, зависимости backend/frontend, `.env` из `.env.example`), `.\scripts\start.ps1` (backend :8000 + frontend :5173), `.\scripts\health.ps1` (проверка `/api/health` и frontend).
- Backend вручную (Windows): `cd backend; python -m venv .venv; .\.venv\Scripts\python.exe -m pip install -e ".[dev]"; .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000`.
- Frontend вручную: `cd frontend; npm install; npm run dev`.

**БД/миграции:**

- `DATABASE_URL` по умолчанию SQLite (`sqlite+aiosqlite:///./praktikum.db`, см. `backend/app/config.py` / README).
- Миграции Alembic: `backend/migrations/versions/0001_initial.py`, `0002_document_sets.py` (для `document_sets`).
- При старте backend вызывает `init_db()` (create_all) в lifespan (`backend/app/main.py`) — это помогает пустому локальному запуску; рабочий/контролируемый контур схемы должен опираться на Alembic-миграции.

**CPU-only/локальность:**

- Контур рассчитан на локальную работу без интернета после установки (зависимости/пакеты устанавливаются заранее).
- Локальная LLM не требуется: разбор и генерация форм детерминированы по правилам JSON.
- Текущее состояние провайдера LLM в коде: `backend/app/providers/factory.py` поддерживает только `mock` (`LLM_PROVIDER=mock`; иначе `ValueError`). Подключение локальной LLM в будущем — только через `LLMProvider` и `.env`, без прямых вызовов в бизнес-логике; в текущем MVP документного контура LLM не используется.

**Профиль ВМ (ссылка):** ориентир по ресурсам/профилям — `docs/CAPACITY_PROFILE.md` (профиль B как рекомендуемый старт пилота; CPU-only разработка 8 ГБ, целевая RTX 3050 для реальной AI-модели — по правилам проекта) и ADR-0009. Значения профиля — оценки, требуют замера/подтверждения.

## 8. Безопасность и приватность

- Не логировать содержимое документов, извлечённый текст и загруженные файлы. Audit/meta — только технические метаданные (`documents.create/update/approve`, status/forms_count/source_kind/version без текста).
- Ownership: доступ к комплекту только владельцу или admin; для чужого/отсутствующего комплекта возвращается `404` (без раскрытия существования).
- Экспорт HTML экранирует пользовательские значения (backend: `html.escape` в `_render_export_html`; frontend/demo: `escapeHtml` в `buildExportHtml`).
- Лимиты загрузки/текста: 1 МБ файл, 20000 символов текста, ограничение страниц PDF (20), ограничение распакованного DOCX XML.
- Использовать только учебные/обезличенные данные; не вводить реальные ФИО/номера полисов/ПДн.
- Demo-режим хранит комплекты в `localStorage` браузера (`praktikum.documentSets.v1`) — данные остаются локально в браузере, но подчиняются политике устройства/браузера.
- Новых сетевых/облачных вызовов для документного контура не добавлять; внешние AI/embedding API запрещены политикой проекта.

## 9. Проверка и эксплуатация

Команды проверки (по README/документации проекта):

```powershell
# Валидация/актуальность demo-снимков документации и правил пайплайна
node scripts/sync_demo_documentation.mjs --check

# Валидация контента документации (включая pipeline_rules.json и блок chat)
backend\.venv\Scripts\python.exe scripts\validate_documentation.py

# Проверка правил чат-ассистента (58 проверок, без сети)
node scripts/check_chat_intake.mjs

# Backend (из backend/)
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m pytest tests/test_documents.py -q
.\.venv\Scripts\python.exe -m ruff check app tests
.\.venv\Scripts\python.exe -m mypy app

# Frontend (из frontend/)
npx tsc --noEmit

# Smoke лендинга / статический DOM (67 проверок; 17 на /documentation, включая рабочий стол и чат)
node scripts/check_landing.mjs --base <BASE_URL> --no-shots

# E2E smoke рабочего стола документов в demo-режиме (ручной ввод, гейт автоподписи,
# проверка/подпись, сохранение/история, reload/localStorage, TXT upload, mobile 390px)
node scripts/check_documents_workspace.mjs --base http://localhost:4194 --out-dir <dir>
```

Примечания:

- `backend/tests/test_documents.py` присутствует (15 тестов; покрывает auth, правила/трансформации, парсинг txt/docx/json/csv/pdf/ошибки, CRUD/approve/export/ownership/audit). На момент приёмки: 15 passed в `test_documents.py`, 105 passed всего по backend, `ruff` clean, `mypy` strict (47 files) — см. отчёт приёмки.
- `scripts/check_landing.mjs` проверяет `/documentation` на наличие оболочки и элементов рабочего стола (17 проверок на маршрут документации в текущем скрипте: добавлены 3 проверки чата — наличие `.docws-chat` / `#docws-chat-log role=log` / `#docws-chat-input` / `#docws-chat-send`, быстрые запросы `#docws-chat-suggestions` с «Прививка (пример)» и «Какие формы доступны?», фраза «детерминированным правилам, без облачных LLM»).
- `scripts/check_documents_workspace.mjs` — браузерный smoke через headless Chrome/CDP для demo-режима (99 проверок, итог 99/99 OK); требует запущенный frontend preview/base URL. Сценарий C («chat assistant (local rules, no cloud)») проверяет: рендер чата, a11y (`role=log`, `aria-live=polite`), приветствие, чипы, плейсхолдер, автоформирование 5 черновиков по быстрому запросу «Прививка (пример)», лог, сообщение «Заполнил из сообщения», follow-up про ручную проверку/подпись, заполнение формы записи из чата, коды 5 форм, содержимое черновиков, команду «очисти» (сброс записи и черновиков), неполное сообщение (просит специалиста, не генерирует), ПДн (предупреждение, идентификатор не в записи, блок молчаливой автогенерации), отказ в автоподписи (комплект не подписан), форму вне каталога 086/у (отказ со списком 5 форм и маркером ТРЕБУЕТ ПРОВЕРКИ, не генерирует), сброс диалога, быстрый запрос помощи.
- `scripts/check_chat_intake.mjs` — автономная проверка чат-ассистента: собирает `frontend/src/api/chatIntake.ts` через esbuild и прогоняет 58 сценариев на реальном `content/documentation/pipeline_rules.json` без сети (результат реализации: 58/58 OK).

## 10. Ограничения и открытые вопросы (ТРЕБУЕТ ПРОВЕРКИ)

- Официальные наименования/коды/реквизиты форм и ссылочных приказов (включая 112/у, 156/у-93, 064/у, журнал МИБП, форма № 5) — **ТРЕБУЕТ ПРОВЕРКИ** по первоисточникам.
- Клиническая валидность полей, обязательность, состав реквизитов, правила агрегации и трактовка статусов — **ТРЕБУЕТ ПРОВЕРКИ**.
- OCR для сканов/фото/PDF без текстового слоя не подключён; качество извлечения PDF зависит от текстового слоя/кодировок.
- Локальная LLM не подключена в MVP документного контура (фабрика провайдеров поддерживает только `mock`); чат-ассистент работает по детерминированным правилам. Возможное будущее подключение локальной LLM (в т.ч. для чата) — только через `LLMProvider`/`.env`, отдельным решением и ТРЕБУЕТ ПРОВЕРКИ.
- Политика retention/backup/хранения загруженных текстов и сроков хранения комплектов (`source_text`, `record`, `forms`, audit) — требует решения владельца (см. D10 в проектных решениях).
- Официальные контакты/юридические реквизиты для пользовательских текстов — **ТРЕБУЕТ ПРОВЕРКИ**.
- Backend export рендерит HTML по серверному шаблону (`_render_export_html`), demo export — по шаблону frontend (`buildExportHtml`); оба включают дисклеймер/статус/подпись, но визуальная структура HTML отличается (функционально эквивалентно для учебного контура, унификация при необходимости — **ТРЕБУЕТ ПРОВЕРКИ**).
- Для production/общего контура нужны отдельные решения по хранению ПДн/учебных данных, резервному копированию, роли доступа и официальному подтверждению шаблонов форм.
