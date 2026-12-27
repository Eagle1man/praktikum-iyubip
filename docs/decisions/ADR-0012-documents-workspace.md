# ADR-0012: Рабочий стол документов (Слой 5)

- **Статус:** Принято. Решение зафиксировано; код и документация синхронизируются по факту реализации, проверка — при приёмке.
- **Дата:** 2026-12-19.
- **Контекст:** после ADR-0011 модуль `/documentation` давал справочник (принципы, каталог форм, демо-пайплайн), но не давал рабочий кабинет для реальной учебной работы с документами на машине/ВМ. Нужен локальный контур «файл или ручная запись -> черновики связанных форм -> проверка человеком -> подтверждённый экспорт» для CPU-only ВМ без облака. Система учебная: не ставит диагнозы, не выдаёт готовый медицинский документ и не заменяет специалиста.
- **Связанные документы:** `docs/decisions/ADR-0014-documents-workspace-guards.md`, `docs/decisions/ADR-0011-documentation-module.md`, `docs/decisions/ADR-0005-content-pipeline.md`, `docs/decisions/ADR-0009-simulation-trainer-nedo.md`, `docs/decisions/OPEN_DECISIONS.md` (V-001, D10), `docs/DOCUMENTS_WORKSPACE.md`, `docs/LAYER5_DOCUMENTATION.md`, `docs/api.md`, `docs/architecture.md`, `docs/UI_V2.md`, `docs/P1_STATUS.md`, `content/documentation/pipeline_rules.json`, `content/documentation/SCHEMA.md`, `AGENTS.md`.

---

## 1. Контекст

Слой 5 должен помогать студенту/преподавателю собрать учебный комплект документов из одного события (осмотр/прививка), а не только показывать каталог форм. Ограничения проекта:

- local-only / CPU-only ВМ, без обязательного интернета и внешних AI-сервисов;
- источник фактов — учебный ввод человека (файл или ручная запись), а не модель;
- каждый значимый результат требует проверки человеком;
- персональные/медицинские данные в demo и тестах не используются; только учебные/обезличенные.

## 2. Решение

### 2.1. Правила и генерация

- Единый источник правил: `content/documentation/pipeline_rules.json` (`schema_version: 1`, disclaimer, limits, `record_fields`, 5 `templates`, `transforms`).
- Генерация детерминированная (rules-first), без LLM: из нормализованной записи (`record`) строятся 5 связанных черновиков (`112/у`, `156/у-93`, `064/у`, журнал МИБП, форма № 5).
- Статусы полей: `filled` / `requires_verification`. Пустые, неоднозначные, не преобразованные и явно учебные/fixed значения не угадываются; для них выставляется `requires_verification` и примечание «заполнить/проверить специалистом».
- Подпись/утверждение автоматически не выполняется.

### 2.2. Разбор файлов

- Локальный парсер (`backend/app/services/document_parser.py`, demo-аналог в `frontend/src/api/documentEngine.ts`): TXT/MD/CSV/JSON (UTF-8/CP1251 на backend), DOCX (stdlib zip+XML), PDF — best-effort только текстовый слой (pypdf при наличии, иначе простая эвристика).
- Ограничения: 1 МБ (`max_upload_bytes`), 20000 символов текста (`max_source_chars`), PDF до 20 страниц, ограничение распакованного DOCX XML.
- OCR/сканы не подключены; нечитаемый/сканированный PDF не превращается в «успех». Извлечённые значения — только предложения (`suggested/matches/missing_required/warnings`) и требуют проверки.

### 2.3. Хранение и API (режим ВМ)

- Таблица `document_sets` (SQLite по умолчанию, PostgreSQL-совместимые типы: JSON/String/DateTime timezone) + миграция `backend/migrations/versions/0002_document_sets.py` (`down_revision 0001_initial`).
- Хранятся: владелец, статус, источник, имя файла, исходный текст (ограниченный), нормализованная запись, формы/поля/комментарии/флаги проверки, версия, данные подтверждения специалистом.
- API `/api/documents/*` (`backend/app/api/documents.py`, схемы `backend/app/models/documents.py`, репозиторий `backend/app/repositories/documents.py`, правила/парсер в `services/`): `parse`, `create/list/get/update/approve/export`.
- Доступ: `get_current_user` + `verify_csrf` (protected router в `main.py`); владелец или `admin`; чужой/несуществующий комплект — 404 (не раскрывать существование).
- Audit: только метаданные (`documents.create/update/approve`, object_type=`document_set`, meta без содержимого документов/ПДн).

### 2.4. Правила подтверждения

- `approve` разрешён только при явном `confirm=true`, наличии `signer_name`/`signer_role`, когда все формы отмечены reviewed, все поля `requires_verification` или пустые значения подтверждены `human_checked`, а для пустых полей указан комментарий.
- После `approved` комплект неизменяем через PATCH/повторный approve (конфликт 409).
- Экспорт HTML (`/export`) доступен владельцу/admin для любого статуса; содержит дисклеймер, водяной знак статуса, блок подписи, экранирование пользовательских значений.

### 2.5. Frontend и demo

- `/documentation` — оболочка с вкладками «Рабочий стол» (по умолчанию) и «Справочник» (`frontend/src/pages/Documentation.tsx`, `DocumentationWorkspace.tsx`, `DocumentationReference.tsx`, CSS с префиксом `.docws-*`).
- Клиент: `frontend/src/api/documentEngine.ts` (правила/парсинг/генерация/валидация/HTML-экспорт), `frontend/src/api/documentDemo.ts` (localStorage), `frontend/src/api/client.ts` (переключение demo/VM).
- Demo (`VITE_DEMO_MODE=true`): localStorage (`praktikum.documentSets.v1`), разбор только TXT/MD/CSV/JSON; DOCX/PDF недоступны и направляют на VM/backend. Нет auth/CSRF/общего доступа.
- VM-режим: backend + SQLite, вход через `/login`, cookie+CSRF.
- Целостность UI (ADR-0014): устаревшие ответы операций рабочего стола игнорируются (latest-wins для списка/открытия/разбора, привязка сохранения/подписания к `setId`, синхронные in-flight guard'ы); при несохранённых правках (`dirty`) разрушительные действия требуют подтверждения в модальном диалоге; после открытия сохранённого комплекта рабочий источник новой генерации сбрасывается в `manual` до новой загрузки файла. Панели вкладок не размонтируются при переключении.

### 2.6. Локальная модель (опционально)

- В текущем MVP локальная LLM не требуется и не подключена: генерация rules-first, провайдеры моделей остаются mock. Будущее подключение возможно только через существующий `LLMProvider`/`.env`, без прямых вызовов модели из агента/UI и без облачных API.

## 3. Отклонённые альтернативы

| Альтернатива | Почему отклонена |
|---|---| 
| Оставить только справочник/витрину | Не решает задачу рабочего учебного кабинета на ВМ. |
| Генерация/хранение только на клиенте без backend | Нет серверного хранения, ownership, audit, нормального режима ВМ. |
| Облачные LLM/OCR/внешние API | Нарушает local-only/CPU-only/privacy ограничения проекта. |
| Автоподпись/автоутверждение | Нарушает принцип «человек проверяет и принимает решение». |
| PDF/OCR/сканы как обязательная часть MVP | Дорого и хрупко для CPU-only; PDF текстовый слой оставлен best-effort, OCR — отдельно. |
| localStorage как основной режим хранения | Подходит только для demo; нет общего доступа, аудита и серверной защиты. |

## 4. Последствия

### Положительные

- Рабочий стол работает локально и детерминированно на CPU-only ВМ.
- Один источник правил используется и в backend, и в demo/frontend.
- Человек явно контролирует проверку, подтверждение и экспорт; автоподпись запрещена.
- Audit фиксирует действия без содержимого документов.

### Ограничения и риски

- Официальные формы/формулировки/реквизиты требуют подтверждения по первоисточникам — в продукте остаётся маркировка «ТРЕБУЕТ ПРОВЕРКИ».
- OCR/сканы не поддерживаются; PDF работает только при наличии текстового слоя и может извлекать мусор/частичный текст.
- Локальная LLM не подключена (MVP mock) — «умное» извлечение ограничено детерминированными правилами.
- `source_text`/record/forms хранятся в БД; политика retention/backup/очистки требует решения владельца (D10).
- Безопасность/ПДн: только учебные/обезличенные данные; demo хранит данные в localStorage браузера.
- До ADR-0014 существовал риск перезаписи состояния устаревшим ответом, молчаливой потери `dirty`-правок и утечки provenance открытого комплекта в новую генерацию; после ADR-0014 это закрывается на уровне UI-оркестрации и требует регрессионной проверки e2e/unit. Автосохранения нет; `dirty` покрывает только правки форм/названия комплекта.

## 5. Проверка

Фактическая проверка при приёмке (команды по проекту):

```powershell
node scripts/sync_demo_documentation.mjs --check
backend\.venv\Scripts\python.exe scripts\validate_documentation.py
cd backend; .\.venv\Scripts\python.exe -m pytest -q
cd backend; .\.venv\Scripts\python.exe -m ruff check app tests
cd backend; .\.venv\Scripts\python.exe -m mypy app
cd frontend; npx tsc --noEmit
node scripts/check_landing.mjs --base <BASE_URL> --no-shots
```

Ключевые файлы реализации/контракта:

- Backend: `backend/app/api/documents.py`, `backend/app/models/documents.py`, `backend/app/repositories/documents.py`, `backend/app/services/document_rules.py`, `backend/app/services/document_parser.py`, `backend/app/db/models.py`, `backend/migrations/versions/0002_document_sets.py`, `backend/app/main.py`.
- Frontend: `frontend/src/pages/Documentation.tsx`, `frontend/src/pages/DocumentationReference.tsx`, `frontend/src/pages/DocumentationWorkspace.tsx`, `frontend/src/api/documentEngine.ts`, `frontend/src/api/documentDemo.ts`, `frontend/src/api/client.ts`, `frontend/src/types.ts`.
- Контент/синхронизация: `content/documentation/pipeline_rules.json`, `scripts/sync_demo_documentation.mjs`, `scripts/validate_documentation.py`, `frontend/src/api/generated-pipeline-rules.json`.
