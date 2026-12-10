# Аудит формата контента (T0.0 / CONTENT FORMAT)

Дата: 2026-06-10  
Ветка: `feat/redesign-engineering` (рабочее дерево содержит незакоммиченный редизайн; этот отчёт его не затрагивает).  
Зона изменений этой задачи: только `docs/audit/CONTENT_FORMAT.md` и `scripts/normalize_content.py`.

## 1. Три фактических источника правды

| Источник | Роль сейчас | Кто читает | Факт |
|---|---|---|---|
| `content/cases/*.json` (3 файла) + `content/checklists/*.json` (3 файла) | Редакционный/skeleton-контент (по смыслу «шаблон кейса») | Только `scripts/validate_content.py` (валидация). Runtime/backend/frontend их не импортируют и не читают. | Формат skeleton: `id/level/patient/briefing/fact_sheet[]/red_flags[] строками/actions[].id/script_hints/disclaimer`, чек-лист отдельно с `items[].text/weight/expected_evidence`. |
| `backend/app/data/*.json` (1 файл: `nursing_chest_pain.json`) | Runtime-источник для backend | `backend/app/services/case_store.py` (`DATA_DIR = .../data`, `glob("*.json")`, `CaseDetail.model_validate`). | Единственный файл, который реально загружается API. Формат совпадает с Pydantic-схемой `CaseDetail`. |
| `frontend/src/api/demo.ts` (1319 строк) | Demo-фикстуры (GitHub Pages / `VITE_DEMO_MODE=true`) | `frontend/src/api/demo.ts` сам содержит данные и логику; типы импортирует из `frontend/src/types.ts`. | 3 кейса в коде (`nursing-chest-pain-01`, `dentistry-syncope`, `pharmacy-prescription-error`). Формат близок к backend, но расширен demo-полями. |

Дополнительные нормативные/описательные источники (не runtime):
- `content/rubric.md` — рубрика оценки (вес/пороги), черновик.
- `docs/CONTENT_VALIDATION.md` — описание правил валидатора.
- `backend/app/models/schemas.py` — канонические Pydantic-модели.
- `scripts/validate_content.py` — фактический gate.

## 2. Таблица соответствия полей

### 2.1. Кейс (case)

| Каноническое поле (backend `CaseDetail`, `schemas.py:77-99`) | `content/cases/*.json` (skeleton) | `backend/app/data/nursing_chest_pain.json` | `frontend/src/api/demo.ts` (`DemoCase`, ~L536-557) | Статус / расхождение |
|---|---|---|---|---|
| `case_id: str` | **нет**. Есть `id` (`dentistry-syncope.json:2`, `nursing-chest-pain.json:2`, `pharmacy-prescription-error.json:2`) | есть (`nursing_chest_pain.json:2`: `nursing-chest-pain-01`) | есть (`demo.ts:564`, `813`, `1063`) | **Критично.** Имя поля другое; значение тоже расходится для nursing (`nursing-chest-pain` vs `nursing-chest-pain-01`). |
| `title: str` | есть (`*:2`) | есть | есть | Совпадает по имени. |
| `specialty: str` | есть (`*:4`, значения `nursing/dentistry/pharmacy`) | есть (`"Сестринское дело"`) | есть (`"Сестринское дело"`, `"Стоматология"`, `"Фармация"`) | **Расхождение значения/справочника.** В content — машинный код; в backend/demo — русская метка. Валидатор (`validate_content.py:18,223-225`) требует код из `{nursing,dentistry,pharmacy,obstetrics}`. |
| `difficulty: str` | **нет**. Есть `level` (`*:5`: `beginner/intermediate`) | есть (`"Средний"`) | есть (`"Средний"`, `"Начальный"`) | **Критично.** Другое имя и другая шкала значений. |
| `duration_min: int` | есть (`*:6`) | есть | есть | Совпадает. |
| `short_description: str` | **нет**. Есть `briefing` (`*:8`) | есть | есть | **Критично.** `briefing` по смыслу близок, но не то же поле (в demo `briefing` — отдельное доп. поле). |
| `patient_card: dict` (`PatientCardPublic`: name/age/sex/setting/complaint/vitals_on_arrival) | **нет**. Есть `patient` (`*:9-14`) с `{age,sex,name,persona}` | есть, все 6 полей присутствуют | есть, все 6 полей присутствуют | **Критично.** Другое имя; отсутствуют `setting`, `complaint`, `vitals_on_arrival`; есть лишнее `persona`. |
| `learning_goals: list[str]` | **нет** | есть (4 строки) | есть (4 строки) | **Критично.** В skeleton целей обучения нет. |
| `fact_sheet: dict[str, object]` (`schemas.py:89`) | есть, но **тип list** объектов `{id,text,trigger}` (`nursing-chest-pain.json:24-75`) | есть, тип dict (предметные ключи) | есть, тип dict | **Критично.** Несовместимый тип/структура. |
| `red_flags: list[CaseRedFlag]` (`id,trigger,description`) | есть, но **list[str]** (`nursing-chest-pain.json:76-83`) | есть, list объектов с `id/trigger/description` | есть, list объектов с `id/trigger/description` (+ demo-правила `action_id/keywords` в demo.ts) | **Критично.** Строки vs объекты. |
| `checklist: list[CaseChecklistItem]` (`id,criterion,max_points,critical`) | **нет встроенного**. Есть отдельный файл чек-листа | есть встроенный (8 пунктов) | есть встроенный (8 пунктов) | **Критично.** Разная композиция. |
| `actions: list[CaseAction]` (`action_id,label,description`) | есть, но элементы `{id,label,type}` (`*:91-152`) | есть `{action_id,label,description}` | есть `{action_id,label,description}` | **Критично.** `id` вместо `action_id`, нет `description`, есть `type`. |
| `tutor_hints: list[str]` | **нет**. Есть `script_hints` (dict, `*:153-159`) | есть list[str] | есть list[str] | **Критично.** Другое имя и тип (dict vs list[str]). |

Поля skeleton, которых нет в канонической схеме backend (теряются при `CaseDetail.model_validate` по умолчанию Pydantic v2 — extra игнорируются, `schemas.py` не задаёт `model_config`): `student_role`, `vitals`, `script_hints`, `disclaimer`, `patient.persona`. Их нужно либо маппить, либо сохранять отдельно, иначе потеря данных при загрузке через backend.

Поля backend/demo, которых нет в skeleton: `learning_goals`, `short_description`, `patient_card.setting/complaint/vitals_on_arrival`, `action.description`, `tutor_hints`.

### 2.2. Чек-лист (checklist)

| Каноническое поле | `content/checklists/*.checklist.json` | `backend/app/data` (встроенный checklist) | `frontend/src/api/demo.ts` (DemoChecklistItem, ~L508-526) | Статус / расхождение |
|---|---|---|---|---|
| Форма файла | объект `{case_id,title,version,items:[...]}` | встроен в кейс как `checklist:[...]` | встроен в кейс как `checklist:[...]` | **Расхождение композиции.** |
| `id` | есть (`items[].id`) | есть | есть | Совпадает. |
| `criterion` | **нет**. Есть `text` (`items[].text`) | есть | есть | **Расхождение имени.** |
| `max_points: int >= 1` | **нет**. Есть `weight` (`items[].weight`, значения 1-3) | есть (1-2) | есть (1-2) | **Расхождение имени и потенциально шкалы.** |
| `critical: bool` | есть | есть | есть | Совпадает. |
| `expected_evidence` | есть (строка) | нет | нет | Доп. поле контента (полезно, но не в схеме). |
| `version` (файл) | есть (`"0.1-draft"`) | нет | нет | Метаданные файла. |
| `action_ids/keywords/passed_comment/missed_comment` | нет | нет | есть (demo-специфика для автооценки) | Demo расширяет схему под runtime-оценку. |

### 2.3. Demo-специфичные поля (нет в backend-схеме)

`frontend/src/api/demo.ts` хранит в кейсе дополнительные поля, нужные демо-движку: `briefing`, `patient_opening`, `replies[]`, `fallback_reply`, `action_responses{}`, `unsafe_actions[]`, `content_status`. В чек-листе demo: `action_ids[]`, `keywords[]`, `passed_comment`, `missed_comment` (см. `demo.ts:508-526`, `536-557`). Это не ошибка само по себе, но означает, что «один формат» должен либо включать эти поля как опциональные, либо demo должен собирать их из отдельного источника.

### 2.4. Расхождение идентификаторов (конкретные значения)

| Сущность | content/cases | content/checklists | backend/app/data | demo.ts |
|---|---|---|---|---|
| Nursing case | `id = "nursing-chest-pain"` | `case_id = "nursing-chest-pain"` | `case_id = "nursing-chest-pain-01"`, файл `nursing_chest_pain.json` | `case_id = "nursing-chest-pain-01"` |
| Dentistry case | `id = "dentistry-syncope"` | `case_id = "dentistry-syncope"` | **нет файла** | `case_id = "dentistry-syncope"` |
| Pharmacy case | `id = "pharmacy-prescription-error"` | `case_id = "pharmacy-prescription-error"` | **нет файла** | `case_id = "pharmacy-prescription-error"` |

Следствие: backend runtime сейчас обслуживает только 1 кейс (`nursing-chest-pain-01`), demo — 3 кейса, content — 3 skeleton-кейса с другими id/форматом.

## 3. Разбор `scripts/validate_content.py`

### 3.1. Какие правила проверяет

Файл: `scripts/validate_content.py` (486 строк, stdlib only). Запуск: `python scripts/validate_content.py`, exit 1 при ошибках, 0 при отсутствии ошибок (warnings не ломают exit).

| Группа правил | Код/место | Уровень |
|---|---|---|
| Чтение JSON/UTF-8, корректность JSON | `load_json()` L105-117 | ERROR |
| Обязательные поля кейса (`case_id,title,specialty,difficulty,duration_min,short_description,patient_card,learning_goals,fact_sheet,red_flags,checklist,actions,tutor_hints`) и типы | `REQUIRED_CASE_FIELDS` L21-35, проверка L167-206 | ERROR |
| Спец-обработка skeleton: если есть `id/level/patient/briefing` без `case_id`, выдаёт подсказку про альтернативные имена | L177-191 | ERROR |
| `duration_min > 0` | L208-212 | ERROR |
| `learning_goals` не пуст, элементы — непустые строки | L214-223 | ERROR |
| `specialty` в `{nursing,dentistry,pharmacy,obstetrics}` | L18, 223-226 | ERROR |
| `difficulty` не пустая строка (или `level` в skeleton) | L227-236 | ERROR |
| `patient_card` обязательные поля `name,age,sex,setting,complaint`; `age` int/str; `vitals_on_arrival` dict[str,str] | L30, 238-266 | ERROR (WARN для skeleton `patient`) |
| `actions[]`: объект, есть `action_id` (или ошибка с подсказкой про `id`), уникальность, непустой `label` | L268-291 | ERROR |
| `checklist[]` (встроенный): объект, уникальный `id`, `max_points` int >= 1 | L293-314 | ERROR |
| `red_flags[]`: объект с `id/trigger/description`, уникальность (строка в skeleton — ошибка с подсказкой) | L316-340 | ERROR |
| Запрещённые названия/бренды (`темп`, `medai`, `medsim`, `симулятор практик`) | `BANNED_NAMES` L33-34, L135-141 | ERROR |
| Плейсхолдеры `TODO/TBD/ЗАГЛУШКА/fake` (кроме `content_status: "skeleton"`) | `PLACEHOLDER_RE` L36-40, L143-150 | WARN |
| PII-паттерны (email, телефон, СНИЛС-подобное, ИНН-подобное, слова паспорт/полис, ФИО в author/doctor_name/teacher_name) | L43-52, 152-188 | WARN |
| Чек-лист файл: нормализация формы (`items`/`checklist`/`criteria`), уникальность `id`, наличие `criterion`/`text`, `max_points` int>=1 если есть, `critical` bool | L343-410 | ERROR/WARN |
| Сравнение кейса и чек-листа: совпадение id, расхождение `max_points`, порядок | L413-455 | WARN |
| Наличие чек-листа для кейса; лишние чек-листы без кейса | L457-537 | ERROR/WARN |

### 3.2. Фактический результат запуска (2026-06-10)

Команда: `python scripts/validate_content.py` (запуск из корня репозитория).  
Итог: **FAIL**, `OK: 6 файлов, ошибок 74, предупреждений 36`.

#### Группировка ошибок по типу

| Тип ошибки | Кол-во | Файлы |
|---:|---:|---|
| `отсутствует обязательное поле 'case_id'` (найден `id`) | 3 | по 1 на каждый case |
| `отсутствует обязательное поле 'difficulty'` (есть `level`) | 3 | по 1 на каждый case |
| `отсутствует обязательное поле 'short_description'` (есть `briefing`) | 3 | по 1 на каждый case |
| `отсутствует обязательное поле 'patient_card'` (есть `patient`) | 3 | по 1 на каждый case |
| `отсутствует обязательное поле 'learning_goals'` | 3 | по 1 на каждый case |
| `отсутствует обязательное поле 'checklist'` (встроенного нет) | 3 | по 1 на каждый case |
| `отсутствует обязательное поле 'tutor_hints'` (есть `script_hints`) | 3 | по 1 на каждый case |
| `actions[i]: отсутствует 'action_id'` (найден `id`) | 36 | dentistry 12 + nursing 12 + pharmacy 12 |
| `red_flags[i] должен быть объектом ... (в skeleton — строка)` | 17 | dentistry 6 + nursing 6 + pharmacy 5 |
| **Итого ошибок** | **74** | |

#### Группировка предупреждений по типу

| Тип предупреждения | Кол-во | Файлы |
|---:|---:|---|
| `не могу сравнить с checklists/...: в кейсе checklist отсутствует или не список` | 3 | по 1 на каждый case |
| `пункт[i] ('C*'): отсутствует max_points (канонический формат ожидает int >= 1)` | 33 | по 11 на каждый checklist |
| **Итого предупреждений** | **36** | |

#### Группировка по файлу

| Файл | Ошибки | Предупреждения |
|---|---:|---:|
| `content/cases/dentistry-syncope.json` | 25 | 1 |
| `content/cases/nursing-chest-pain.json` | 25 | 1 |
| `content/cases/pharmacy-prescription-error.json` | 24 | 1 |
| `content/checklists/dentistry-syncope.checklist.json` | 0 | 11 |
| `content/checklists/nursing-chest-pain.checklist.json` | 0 | 11 |
| `content/checklists/pharmacy-prescription-error.checklist.json` | 0 | 11 |

Фактические сообщения (как выводит валидатор) сохранены в выводе команды; ключевые шаблоны:
- `ERROR: отсутствует обязательное поле 'case_id' (найдено 'id' — несоответствие каноническому формату)`
- `ERROR: actions[0]: отсутствует 'action_id' (найдено 'id' — несоответствие каноническому формату)`
- `ERROR: red_flags[0] должен быть объектом с полями id/trigger/description (в skeleton — строка)`
- `WARN:  не могу сравнить с checklists/<id>.checklist.json: в кейсе checklist отсутствует или не список`
- `WARN:  пункт[0] ('C1'): отсутствует max_points (канонический формат ожидает int >= 1)`

## 4. Решение (предложение, НЕ применяемое)

### 4.1. Каноническая схема

Предлагаемая каноническая схема — **backend `CaseDetail`** (`backend/app/models/schemas.py:77-99`) + совместимые расширения.

Почему:
- это единственная схема, которую уже валидирует runtime (`case_store.py:24` через `CaseDetail.model_validate`);
- demo (`demo.ts`) уже близок к ней по именам полей и структуре;
- `validate_content.py` уже проверяет именно её (см. `REQUIRED_CASE_FIELDS`).

Канонический case (минимум):
- `case_id, title, specialty, difficulty, duration_min, short_description, patient_card, learning_goals, fact_sheet, red_flags, checklist, actions, tutor_hints`.

Канонический checklist item (минимум, backend): `id, criterion, max_points, critical`.

Допустимые расширения (не ломают backend при `extra=ignore`, но должны быть зафиксированы в контракте): `expected_evidence`, `action_ids`, `keywords`, `passed_comment`, `missed_comment` (demo), `version` (файл чек-листа), `briefing/patient_opening/replies/fallback_reply/action_responses/unsafe_actions/content_status` (demo runtime), `student_role/vitals/script_hints/disclaimer/persona` (редакционные, пока не маппятся).

### 4.2. Миграция без потери данных

1. Не переписывать `content/cases`/`content/checklists` на месте первым шагом; генерировать нормализованные копии в отдельный каталог (`scripts/normalize_content.py --write --out-dir ...`) и ревьюить diff.
2. Сохранять немаппимые поля (`student_role`, `vitals`, `script_hints`, `disclaimer`, `persona`, `expected_evidence`, `version`, `type` у action) в выводе нормализатора (скрипт уже это делает).
3. Для полей, где смысл неочевиден, не угадывать значение: ставить `"ТРЕБУЕТ ПРОВЕРКИ"` и `requires_verification: true` (скрипт делает).
4. После ручной проверки методистом — отдельный коммит с переносом в канонический каталог (решить: `content/cases` становится каноникой или `backend/app/data`).
5. Идентификаторы (`case_id`) выровнять решением: либо везде `nursing-chest-pain`, либо везде `nursing-chest-pain-01`; пока не решено — не переименовывать автоматически (скрипт сохраняет исходный id).

### 4.3. `weight` -> `max_points`

Предложение: коэффициент **1:1** (константа `WEIGHT_TO_MAX_POINTS = 1` в `scripts/normalize_content.py`).

Обоснование: в текущих чек-листах `weight` = 1/2/3; в backend/demo `max_points` = 1/2. Это одна и та же шкала «вес пункта», значения пересекаются. Коэффициент 1 сохраняет числа как есть. Любое масштабирование (например ×2 или нормализация до 100) меняет вклад критичных пунктов в итог и **меняет смысл оценки** — поэтому запрещено без подтверждения методиста. При применении миграции методист должен подтвердить таблицу соответствия весов.

### 4.4. Обратная совместимость

- Ввести адаптер чтения в backend (`case_store`): принимать и `case_id`, и `id` (с warning в лог), и `level` как alias `difficulty` на переходный период; но целевое состояние — один формат.
- Валидатор (`validate_content.py`) оставить строгим для канонического каталога; для legacy/skeleton — отдельный режим или отдельная папка.
- Frontend demo: на переходном периоде оставить `demo.ts` как есть, но генерировать его данные из канонического JSON (build-скрипт) или читать те же JSON.
- Не ломать существующий `backend/app/data/nursing_chest_pain.json` до тех пор, пока тесты и demo не переключены.

### 4.5. Как demo и backend начинают читать один формат

Целевой вариант (предложение):
- Канонический источник: `content/cases/*.json` в формате `CaseDetail` (+ расширения) и, опционально, отдельные checklist-файлы только как редакционный артефакт, но не второй источник правды.
- Backend: `case_store.py` читает из канонического каталога (или из `backend/app/data`, но он становится копией/сборкой из `content`).
- Frontend demo: импортирует JSON из общего пакета/папки (или `scripts` генерирует `demo.generated.ts`/JSON); `demo.ts` содержит только demo-движок (replies/action_responses/scoring), но не дублирует канонические поля кейса.
- Единый id-словарь (`case_id`) используется везде.

## 5. Риски

| Риск | Почему критично | Что сделать |
|---|---|---|
| Пересчёт `weight`/`max_points` меняет оценку | Влияет на баллы, пороги зачёта, критичные пункты (см. `content/rubric.md`: критичные ошибки отдельным правилом). | Коэффициент только 1:1; любое изменение — только после подтверждения методиста; зафиксировать маппинг в ADR/таблице. |
| Переименование `red_flags` строк -> объектов теряет/искажает смысл | В skeleton строка совмещает trigger+description; автоматическое дублирование в оба поля — технически безопасно, но семантически грубо. | Скрипт ставит `requires_verification: true`; ручная проверка каждого red flag методистом. |
| `fact_sheet` list->dict меняет структуру | Backend/demo ожидают предметный dict; механическая упаковка по id не равна предметным ключам (`pain`, `history`, ...). | Не использовать механически упакованный fact_sheet в runtime без ручной сборки; считать блокирующим для миграции кейса. |
| `script_hints` (dict) -> `tutor_hints` (list[str]) | Потеря структуры подсказок или выдумывание текста. | Только ручная переработка методистом; скрипт ставит placeholder. |
| Расхождение `case_id` (`nursing-chest-pain` vs `nursing-chest-pain-01`) | Сломает ссылки, кеши, сохранённые сессии/результаты. | Зафиксировать канонический id до миграции; добавить alias-map на переходный период. |
| `specialty` код vs русская метка | Валидатор требует код, runtime/demo показывают метку. | Развести `specialty_code` (enum) и `specialty_label` (отображение) или договориться о едином словаре; не менять молча. |
| Потеря editorial-полей при загрузке через Pydantic (`extra=ignore`) | `student_role/vitals/script_hints/disclaimer/persona/expected_evidence` исчезнут из runtime-объекта. | Либо расширить схему, либо хранить raw JSON рядом; решить до миграции. |
| Два чек-листа (встроенный + отдельный файл) расходятся | Уже видно: content checklist имеет 11 пунктов C1-C11, backend встроенный — 8 пунктов c_abc..c_communication. Это **разные чек-листы**. | **Блокер.** Нельзя объединять автоматически без методической сверки. |

## 6. План (5–7 шагов) с проверками

1. **Зафиксировать канонический контракт (решение, без правки контента).**
   - Артефакт: ADR/схема (`CaseDetail` + расширения), словарь specialty/difficulty, правило id.
   - Проверка: ревью методиста + архитектора.

2. **Уточнить валидатор под два режима.**
   - `validate_content.py --canonical` (строгий, для целевого формата) и/или явная маркировка legacy skeleton.
   - Проверка: `python scripts/validate_content.py` на текущем skeleton даёт ожидаемый отчёт; на каноническом примере — exit 0.

3. **Сверить чек-листы методически (ручной шаг).**
   - Сопоставить 11 пунктов `content/checklists/*` с 8 пунктами `backend/app/data/nursing_chest_pain.json` и demo checklist; решить, какой набор канонический.
   - Проверка: таблица маппинга пунктов подписана методистом; `weight/max_points` подтверждены.

4. **Нормализовать кейсы в отдельный каталог и вручную дозаполнить.**
   - `python scripts/normalize_content.py --write --out-dir content/canonical_preview` (уже работает).
   - Ручно заполнить: `learning_goals`, `tutor_hints` (из `script_hints`), `patient_card.setting/complaint`, предметный `fact_sheet`, корректные `red_flags.trigger/description`, `specialty` по словарю, `case_id`.
   - Проверка: `python scripts/validate_content.py` (после переключения/адаптации) exit 0; ручной просмотр diff.

5. **Переключить backend на канонический источник.**
   - `case_store.py` читает канонический каталог; `backend/app/data` убирается или генерируется.
   - Проверка: `pytest` (все существующие тесты + тест на загрузку всех канонических кейсов), `ruff check`, `mypy`.

6. **Переключить demo на тот же источник.**
   - Demo-движок читает канонические JSON (или импортирует сгенерированный модуль); demo-специфичные поля (`action_responses/replies/...`) хранятся отдельно или как расширение схемы.
   - Проверка: `npm run build` / `npm run demo:build` (или актуальная команда проекта), ручной smoke в demo-режиме.

7. **Финальный gate.**
   - `python scripts/normalize_content.py --check` (0 расхождений для канонического каталога).
   - `python scripts/validate_content.py` exit 0.
   - `pytest` зелёный.
   - Demo-сборка зелёная.
   - Ревью методиста на смысл оценки/красных флагов.
