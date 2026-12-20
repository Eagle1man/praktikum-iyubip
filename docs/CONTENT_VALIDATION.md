# Валидация контента кейсов

Документ описывает формат учебных кейсов и правила их проверки. Исторический аудит формата зафиксирован в `docs/audit/CONTENT_FORMAT.md`.

## 1. История (до P1)

До P1 контент существовал в трёх независимых источниках, которые расходились по схеме и составу:

| Источник | Что содержал | Кто читал | Формат |
|---|---|---|---|
| `content/cases/*.json` (3 файла) + `content/checklists/*.json` (3 файла) | skeleton-черновики кейсов | только `scripts/validate_content.py` (не runtime) | `id/level/briefing/patient` (persona), `fact_sheet[]` из объектов `{id,text,trigger}`, `red_flags[]` строками, `actions[].id/type`, `script_hints` (dict), чек-лист отдельно в `items[].text/weight/expected_evidence` |
| `backend/app/data/*.json` (1 файл: `nursing_chest_pain.json`) | runtime-источник backend | `backend/app/services/case_store.py` (`glob("*.json")` + `CaseDetail.model_validate`) | формат `CaseDetail` (Pydantic), но только 1 кейс (`nursing-chest-pain-01`) |
| `frontend/src/api/demo.ts` | демо-фикстуры (GitHub Pages / `VITE_DEMO_MODE=true`) | frontend demo-режим | 3 кейса в TS-объекте, схема близка к backend, но с demo-специфичными полями (`action_responses`, `replies`, scoring-комментарии) |

Последствия split-brain:

- Идентификаторы расходились: в content был `nursing-chest-pain`, в backend/demo — `nursing-chest-pain-01`.
- Backend runtime обслуживал только 1 кейс, demo — 3, content — 3 skeleton-кейса в другом формате.
- `validate_content.py` проверял skeleton-формат, но этот формат не совпадал с `CaseDetail`, который ожидал runtime.
- На момент аудита (2026-06-10, `docs/audit/CONTENT_FORMAT.md`) валидатор давал **FAIL: 6 файлов, 74 ошибки, 36 предупреждений**.

Разбивка ошибок аудита (74):

| Тип ошибки | Кол-во | Где |
|---|---:|---|
| отсутствует `case_id` (в skeleton было `id`) | 3 | по 1 на case |
| отсутствует `difficulty` (было `level`) | 3 | по 1 на case |
| отсутствует `short_description` (было `briefing`) | 3 | по 1 на case |
| отсутствует `patient_card` (было `patient`) | 3 | по 1 на case |
| отсутствует `learning_goals` | 3 | по 1 на case |
| отсутствует встроенный `checklist` | 3 | по 1 на case |
| отсутствует `tutor_hints` (было `script_hints`) | 3 | по 1 на case |
| в `actions[]` отсутствует `action_id` (было `id`) | 36 | dentistry 12 + nursing 12 + pharmacy 12 |
| `red_flags[]` — строка вместо объекта `{id,trigger,description}` | 17 | dentistry 6 + nursing 6 + pharmacy 5 |

Разбивка предупреждений аудита (36): по 1 предупреждению на case о невозможности сравнить встроенный checklist с отдельным файлом (3) + по 11 предупреждений на checklist-файл об отсутствии `max_points` (использовалось `weight`) (33).

## 2. Текущее состояние (после P1)

Split-brain устранён. Единственный источник правды по контенту — `content/cases/*.json`.

| Правило | Факт |
|---|---|
| Канонический каталог | `content/cases/` |
| Формат | JSON-объект, валидируемый Pydantic-схемой `CaseDetail` (`backend/app/models/schemas.py`) |
| Чек-лист | встроен в кейс в поле `checklist` (отдельных файлов чек-листов нет) |
| Runtime backend | `backend/app/services/case_store.py` читает `PROJECT_ROOT / "content" / "cases"`, валидирует через `CaseDetail.model_validate` |
| Demo frontend | `scripts/sync_demo_content.mjs` проецирует `content/cases/*.json` в `frontend/src/api/generated-cases.json`; `frontend/src/api/demo.ts` использует сгенерированный JSON как источник кейсов |
| Удалённые legacy-источники | `backend/app/data/` — отсутствует; `content/checklists/` — отсутствует |

Текущие кейсы (3):

| Файл | `case_id` | `specialty` | `difficulty` | `duration_min` | checklist | actions | red_flags | `requires_verification` |
|---|---|---|---|---:|---:|---:|---:|---|
| `content/cases/dentistry-syncope.json` | `dentistry-syncope` | `dentistry` | `beginner` | 12 | 11 | 12 | 6 | `true` |
| `content/cases/nursing-chest-pain-01.json` | `nursing-chest-pain-01` | `Сестринское дело` | `средний` | 15 | 8 | 8 | 4 | `true` |
| `content/cases/pharmacy-prescription-error.json` | `pharmacy-prescription-error` | `pharmacy` | `intermediate` | 15 | 11 | 12 | 5 | `true` |

Примечание: значения `specialty`/`difficulty` в текущих кейсах не нормализованы к одному словарю (есть и кодовые, и русские значения). Это зафиксированный факт текущего контента; изменение словаря — отдельное методическое/контрактное решение.

## 3. Таблица миграции полей (skeleton → canonical)

Миграция выполнялась скриптом `scripts/migrate_content.py` (режимы `--check` / `--write`). Скрипт не выдумывает недостающие обязательные поля: ставит строку `"ТРЕБУЕТ ПРОВЕРКИ"` и принудительно выставляет `requires_verification: true`.

| Было (skeleton / legacy) | Стало (`CaseDetail`) | Правило |
|---|---|---|
| `id` | `case_id` | прямое переименование |
| `level` | `difficulty` | прямое переименование |
| `briefing` | `short_description` | прямое переименование |
| `patient` | `patient_card` | переименование + нормализация полей |
| `patient.persona` | `patient_card.persona` (сохраняется в исходном JSON) | не используется публичной проекцией; в `CasePublic` не попадает |
| `patient.sex: "female"/"male"` | `patient_card.sex: "женский"/"мужской"` | нормализация значения при миграции |
| `vitals` / отсутствует | `patient_card.vitals_on_arrival` | объект строковых значений; может быть пустым `{}` |
| отсутствует | `learning_goals` | обязательный список строк |
| `fact_sheet` (list) | `fact_sheet` (dict) | оборачивается как `{"facts": [...]}` при миграции; в каноне допустим dict |
| `red_flags[]` строка | `red_flags[]` объект `{id, trigger, description}` | строка переносится в `trigger` и `description`, `id` генерируется (`rf_<n>`) |
| `checklist` в отдельном файле | `checklist[]` внутри кейса | элементы приводятся к `{id, criterion, max_points, critical, ...}` |
| `items[].text` | `checklist[].criterion` | переименование |
| `items[].weight` | `checklist[].max_points` | перенос 1:1 (без пересчёта шкалы) |
| `actions[].id` | `actions[].action_id` | прямое переименование |
| отсутствует `actions[].description` | `actions[].description` | обязательное поле; при отсутствии мигратор ставит `"ТРЕБУЕТ ПРОВЕРКИ"` |
| `script_hints` (dict) | `tutor_hints` (list[str]) | dict превращается в строки `"ключ: значение"`; list сохраняется |
| — | `requires_verification` | обязательный флаг канона; при миграции/сомнениях выставляется `true` |

Поля, которые не являются частью runtime-схемы `CaseDetail`, но могут присутствовать в каноническом JSON как дополнительные данные: `expected_evidence` у пунктов чек-листа, `type` у действий, `fact_sheet.vitals/student_role/disclaimer_source`, `patient_card.persona`. Pydantic-модель `CaseDetail` их не описывает; публичная проекция (`CasePublic` / `generated-cases.json`) их не отдаёт.

## 4. Как проверять

### 4.1. Валидация канонических кейсов

Команда (из корня репозитория):

```powershell
backend\.venv\Scripts\python.exe scripts\validate_content.py
```

Что проверяет `scripts/validate_content.py`:

- читает `content/cases/*.json`;
- загружает JSON (ошибка чтения/парсинга = FAIL);
- валидирует объект через `CaseDetail.model_validate(...)` (схема Pydantic);
- дополнительно проверяет непустые строки, уникальность `case_id`/`actions[].action_id`/`checklist[].id`/`red_flags[].id`;
- проверяет `max_points >= 1` (целое), наличие обязательных полей `patient_card`, непустые `learning_goals` и `tutor_hints`.

Коды возврата:

| Код | Значение |
|---:|---|
| `0` | PASS — все кейсы валидны |
| `1` | FAIL — есть ошибки валидации или отсутствует каталог/файлы кейсов |
| `2` | FAIL — не удалось импортировать `CaseDetail` (запускать интерпретатором backend venv) |

Фактический результат на текущем состоянии репозитория (проверено 2026-06-10):

```text
Кейсов проверено: 3
OK: 3
Ошибок: 0
Статус: PASS
EXIT:0
```

### 4.2. Синхронизация demo-проекции

Команда проверки (из корня репозитория):

```powershell
node scripts/sync_demo_content.mjs --check
```

Команда генерации:

```powershell
node scripts/sync_demo_content.mjs
```

Что делает скрипт:

- читает `content/cases/*.json`;
- проверяет минимальную структуру публичной проекции (обязательные поля case/patient/actions, уникальность `action_id`);
- проецирует кейсы в `frontend/src/api/generated-cases.json` (только поля `CasePublic`: без `fact_sheet`, `checklist`, `tutor_hints`, `red_flags`, `requires_verification` и без `patient_card.persona`);
- в режиме `--check` сравнивает сгенерированный JSON с текущим файлом.

Коды возврата:

| Код | Значение |
|---:|---|
| `0` | OK — проекция актуальна (`--check`) или файл успешно сгенерирован |
| `1` | Ошибка — нет каталога/кейсов, невалидный JSON/структура, дубликат `case_id`, либо `generated-cases.json` устарел/отсутствует при `--check` |

### 4.3. Миграция legacy-формата (служебно)

```powershell
python scripts/migrate_content.py --check
python scripts/migrate_content.py --write [--out-dir DIR]
```

`--check` только показывает, что будет преобразовано; `--write` записывает результат (по умолчанию в каталог кейсов). Для уже канонических файлов скрипт по умолчанию пропускает запись; `--force` принудительно перезаписывает.

## 5. Что осталось методисту

Валидатор схемы проходит, но контент всё ещё содержит методические заглушки и требует предметной проверки.

Фактическое число строковых полей, содержащих заглушку `"ТРЕБУЕТ ПРОВЕРКИ"` (проверено по JSON-контенту):

| Кейс | Всего полей с заглушкой | Где именно |
|---|---:|---|
| `dentistry-syncope` | 12 | `actions[0..11].description` (12 из 12 действий) |
| `pharmacy-prescription-error` | 13 | `fact_sheet.dispensing_policy_note` (1) + `actions[0..11].description` (12 из 12 действий) |
| `nursing-chest-pain-01` | 0 | — |

Дополнительно (не заглушка, но обязательное методическое подтверждение):

- Во всех 3 кейсах `requires_verification: true`.
- Нужно подтвердить `max_points` по каждому пункту чек-листа (миграция веса выполнялась 1:1; предметная шкала не пересчитывалась автоматически).
- Нужно подтвердить формулировки `red_flags` (`trigger`/`description`) и описания действий (`actions[].description`), особенно там, где description сейчас заполнен заглушкой.
- Нужно подтвердить единый словарь `specialty`/`difficulty` (сейчас в контенте смешаны кодовые и русские значения).

Перед снятием `requires_verification` кейс должен быть проверен методистом/предметным экспертом; автоматическая проверка схемой не заменяет предметную верификацию.

## 6. Правила добавления нового кейса

1. Создать один файл `content/cases/<case_id>.json`. Имя файла должно соответствовать `case_id` (рекомендуемый формат: `kebab-case`).
2. Использовать только каноническую схему `CaseDetail` (см. `backend/app/models/schemas.py`). Обязательные верхнеуровневые поля: `case_id`, `title`, `specialty`, `difficulty`, `duration_min`, `short_description`, `patient_card`, `learning_goals`, `fact_sheet`, `red_flags`, `checklist`, `actions`, `tutor_hints`.
3. `patient_card` должен содержать: `name`, `age`, `sex`, `setting`, `complaint`, `vitals_on_arrival` (объект строка→строка; пустой объект допустим только если это осознанно).
4. `actions[]`: уникальные `action_id`, непустые `label` и `description`. Не использовать `id` вместо `action_id`.
5. `checklist[]`: уникальные `id`, непустой `criterion`, `max_points` — целое число >= 1, `critical` — boolean.
6. `red_flags[]`: только объекты `{id, trigger, description}` с непустыми строками и уникальным `id`. Не использовать строки.
7. Чек-лист встраивается в кейс; не создавать отдельный файл в `content/checklists/` и не использовать `backend/app/data/`.
8. Не выдумывать клинические факты, нормы, дозировки, исходы, формулировки red flags или критерии оценивания. Если данные не подтверждены — ставить явную заглушку `"ТРЕБУЕТ ПРОВЕРКИ"` и `requires_verification: true`.
9. Любые PII/реальные персональные данные в кейсах запрещены; использовать синтетические/обезличенные данные.
10. После изменения кейса запустить:

```powershell
backend\.venv\Scripts\python.exe scripts\validate_content.py
node scripts/sync_demo_content.mjs
node scripts/sync_demo_content.mjs --check
```

11. Перед коммитом убедиться, что `generated-cases.json` обновлён вместе с кейсом (иначе `--check` упадёт в CI/локальной проверке).
12. Снимать `requires_verification` или заменять заглушки `"ТРЕБУЕТ ПРОВЕРКИ"` можно только после предметной проверки методиста/эксперта.

## 7. Валидация контента Слоя 5 (документация)

Отдельный контур контента: `content/documentation/` (контракт — `content/documentation/SCHEMA.md`). Это не кейсы (`content/cases/`) и не проверяется `scripts/validate_content.py`.

### 7.1. Валидация канонического контента

Команда (из корня репозитория):

```powershell
backend\.venv\Scripts\python.exe scripts\validate_documentation.py
```

Что проверяет `scripts/validate_documentation.py`:

- все `*.json` в `content/documentation/` читаются как UTF-8 без BOM (BOM/не-UTF-8 = ошибка), включая `pipeline_rules.json`;
- загружает контент через `load_documentation()` (`backend/app/services/documentation_store.py`) — то есть валидация совпадает с тем, что реально отдаёт `GET /api/documentation`: схема Pydantic (`DocumentationOverview`/`DocumentationForm`), структура, уникальность `id` форм;
- у каждой формы `source_note` содержит пометку «ТРЕБУЕТ ПРОВЕРКИ»;
- в `overview.pipeline.forms` присутствуют ожидаемые коды `112/у`, `156/у-93`, `064/у`, а также журнал МИБП и форма № 5 (по конвейеру «одна запись → формы»);
- загружает `content/documentation/pipeline_rules.json` через backend-валидатор правил (`load_document_rules()` + `clear_document_rules_cache()` из `backend/app/services/document_rules.py`) и дополнительно проверяет инварианты контента (см. 7.1.1);
- печатает статистику: `schema_version`, число классов/слоёв, число кандидатов стека, число форм и уникальных `id`, распределение по классам (`document_class`) и по типам (`setting`), а также сводку по `pipeline_rules.json`.

Коды возврата:

| Код | Значение |
|---:|---|
| `0` | PASS — контент валиден |
| `1` | FAIL — есть ошибки валидации/структуры/проверок |
| `2` | FAIL — не удалось импортировать backend-загрузчик/валидатор правил (запускать интерпретатором backend venv) |

Ожидаемый результат на текущем составе контента (55 форм в 6 файлах форм, 5 шаблонов конвейера):

```text
Принципы: schema_version=1, классов=3, слоёв=5, стек=11 кандидатов (все не подключены)
Форм: 55 (уникальных id: 55)
По классам: {'A': 10, 'B': 20, 'C': 25}
По типам: {'children': 7, 'emergency': 3, 'inpatient': 9, 'outpatient': 19, 'preventive': 4, 'primary_care': 5, 'statistics': 8}
Правила конвейера: templates=5, record_fields=9, transforms=date_ru/join_series_dose/year_ru, лимиты=1 МиБ/20000 символов
pipeline_rules.json проверен
Статус: PASS
```

(Точное распределение по типам и число кандидатов стека выводит сам скрипт; контрольные значения: 55 форм, A=10, B=20, C=25, 6 файлов форм в `content/documentation/forms/`. Четыре дополнительные учебные карточки (`031/у`, журнал беременных, учёт родов на дому, отчёт № 35 канцер-регистра) описаны в `forms/supplementary.json` как описательные коды/учебные карточки без детализации полей; у всех `requires_verification: true`, в `source_note` — пометка «ТРЕБУЕТ ПРОВЕРКИ».)

### 7.1.1. Проверка `pipeline_rules.json`

`content/documentation/pipeline_rules.json` — единый источник правил конвейера «одна учебная запись → 5 форм». Его копия для frontend-demo синхронизируется в `frontend/src/api/generated-pipeline-rules.json` командой `node scripts/sync_demo_documentation.mjs` (проверка актуальности — `node scripts/sync_demo_documentation.mjs --check`).

Что проверяет `scripts/validate_documentation.py` для `pipeline_rules.json`:

- файл читается как UTF-8 без BOM (общая проверка `content/documentation/**/*.json`);
- backend-валидатор правил (`load_document_rules()` / `clear_document_rules_cache()`, `DocumentRulesError`) подтверждает структуру и базовые инварианты;
- `schema_version == 1`;
- `disclaimer` непустой и содержит «Не медицинское изделие» и «ТРЕБУЕТ ПРОВЕРКИ»;
- `limits.max_source_chars` и `limits.max_upload_bytes` — положительные целые числа разумного диапазона (> 0 и ≤ 10 000 000);
- `record_fields`: не меньше 5 полей (текущий состав: 9), ключи уникальны и соответствуют `^[a-z0-9_]+$`, `type ∈ {text,date,select}`, `label` непустой; для `select` есть непустой список `options`; обязательные поля (`required=true`) включают `event_date`, `patient_label`, `event_type`, `vaccine_name`, `specialist`;
- `templates`: ровно 5 шаблонов, `id`/`code` уникальны, `title`/`note` непустые, `fields` непустые; ключи полей внутри шаблона уникальны;
- для каждого поля шаблона: либо `fixed_value` (непустая строка; `fixed_status ∈ {None,"requires_verification"}`; одновременно с `fixed_value` не задаётся `source`/`transform`), либо `source` (может быть пустым — поле заполняет специалист; если непустой — ключ из `record_fields` или специальное `series+dose` с `transform == "join_series_dose"`); `transform ∈ {None,"date_ru","year_ru","join_series_dose"}`; `source_note` в правилах не задаётся (генерируется кодом);
- коды шаблонов `pipeline_rules.json` соответствуют кодам `principles.json.pipeline.forms` (сравнение нормализованное по пробелам/регистру; расхождение = FAIL, чтобы ловить рассинхрон контента).

Команды:

```powershell
backend\.venv\Scripts\python.exe scripts\validate_documentation.py
node scripts/sync_demo_documentation.mjs --check
```

### 7.2. Актуальность demo-проекции

Команда проверки (из корня репозитория):

```powershell
node scripts/sync_demo_documentation.mjs --check
```

Команда генерации:

```powershell
node scripts/sync_demo_documentation.mjs
```

Что проверяет/делает скрипт:

- читает `content/documentation/principles.json` и `content/documentation/forms/*.json` (файлы форм по имени, порядок форм внутри файла сохраняется);
- проверяет базовую структуру payload (наличие обязательных разделов/полей, `schema_version=1`, `requires_verification` у meta, массивы/объекты на ожидаемых местах) и уникальность `id` форм;
- читает `content/documentation/pipeline_rules.json` и проверяет его базовую структуру (объект, `schema_version=1`, disclaimer, limits, `record_fields`, 5 шаблонов);
- генерирует `frontend/src/api/generated-documentation.json` (`{ overview, forms }`) и `frontend/src/api/generated-pipeline-rules.json` — источники для demo-режима (`VITE_DEMO_MODE=true`);
- в режиме `--check` сравнивает сгенерированные JSON с текущими файлами и завершается ошибкой при расхождении.

Коды возврата:

| Код | Значение |
|---:|---|
| `0` | OK — проекции актуальны (`--check`) или файлы успешно сгенерированы |
| `1` | Ошибка — нет файлов/структуры, некорректный JSON, дубликат `id`, либо `generated-documentation.json` / `generated-pipeline-rules.json` устарел/отсутствует при `--check` |

Ожидаемый вывод при актуальной проекции (текущий состав контента):

```text
[sync_demo_documentation] OK: 55 форм из 6 файлов, payload синхронен (frontend\src\api\generated-documentation.json), pipeline rules синхронен (frontend\src\api\generated-pipeline-rules.json).
```

Примечание: скрипт синхронизации выполняет базовую структурную проверку; нормативной проверкой контракта Слоя 5 и правил конвейера остаётся `scripts/validate_documentation.py` (Pydantic/backend-валидация).
