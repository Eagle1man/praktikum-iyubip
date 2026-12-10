# Валидация учебного контента

## Зачем

`scripts/validate_content.py` — быстрый preflight перед запуском backend/демо. Он ловит структурные ошибки в `content/cases/*.json` и `content/checklists/*.json` до того, как их увидит `case_store` или сценарий занятия.

Проверка статическая, без зависимостей (только stdlib), без изменения контента.

## Запуск

```powershell
python scripts/validate_content.py
```

Код выхода: `1` — есть ошибки, `0` — ошибок нет (могут быть предупреждения).

## Что считается ошибкой (exit 1)

- Невалидный JSON / нечитаемый файл.
- Отсутствуют обязательные поля кейса: `case_id`, `title`, `specialty`, `difficulty`, `duration_min`, `short_description`, `patient_card`, `learning_goals`, `fact_sheet`, `red_flags`, `checklist`, `actions`, `tutor_hints`.
- Неверные типы (в т.ч. `bool` вместо `int`), `duration_min <= 0`, пустые `learning_goals`/`difficulty`/`trigger`.
- `specialty` вне набора: `nursing`, `dentistry`, `pharmacy`, `obstetrics`.
- Дубли `actions[].action_id`, `checklist[].id`, `red_flags[].id`; `max_points < 1`.
- `patient_card` без `name/age/sex/setting/complaint`; `vitals_on_arrival` не `dict[str,str]`.
- Для кейса не найден чек-лист (`content/checklists/<case_id>.checklist.json` или по `case_id` внутри файла).
- Запрещённые названия/упоминания: `медИИ`, `MedAI`, `MedSim`, «Клинический практикум».

## Что считается предупреждением (exit 0)

- Расхождение пунктов чек-листа кейса и файла чек-листа (по `id`, `max_points`, порядку).
- В чек-листе нет `max_points` (канон ожидает `int >= 1`).
- Заглушки/маркеры: `TODO`, `TBD`, `заглушка`, `fake` (кроме `content_status: "skeleton"`).
- PII-эвристики: email, телефон (`+7`/`8`), СНИЛС/длинный номер, ИНН-подобная последовательность, слова «паспорт/полис», ФИО в неожиданных полях.
- Чек-лист ссылается на `case_id`, для которого нет файла кейса.

## Ограничения

- Эвристики PII не являются защитой персональных данных; это подсказка ревьюеру.
- Скрипт не проверяет медицинскую корректность, только структуру/целостность.
- Формат кейса в репозитории сейчас может отличаться от канонического (`id/level/patient/...` vs `case_id/difficulty/patient_card/...`) — скрипт сообщает это как ошибки формата, не меняя контент.
- Сопоставление чек-листа: основной шаблон `<case_id>.checklist.json`; также принимаются `*.json` с совпадающим `case_id` внутри. Фактический шаблон в репозитории — `<case_id>.checklist.json`.
