# API MVP — «Практикум ИЮБиП»

Базовый префикс: `/api`  
Формат: JSON (`application/json; charset=utf-8`)  
Аутентификация в MVP: упрощённая/заглушка (не для production).

## Общие принципы

- Все ответы об ошибках возвращаются в едином формате.
- Текстовые ответы LLM/симуляции — учебные, с дисклеймером на уровне продукта.
- API не предоставляет реальные медицинские назначения.

### Формат ошибки

```json
{
  "error": {
    "code": "validation_error",
    "message": "Некорректные данные запроса",
    "details": {
      "field": "case_id"
    }
  }
}
```

---

## 1. Health

### `GET /api/health`

Проверка состояния сервиса и провайдеров.

**Ответ 200**

```json
{
  "status": "ok",
  "app_env": "development",
  "version": "0.1.0",
  "timestamp": "2026-05-12T10:00:00Z",
  "components": {
    "database": "ok",
    "content_store": "ok",
    "llm_provider": "mock",
    "vision_provider": "mock",
    "embedding_provider": "mock"
  }
}
```

Возможные значения `status`: `ok`, `degraded`, `error`.

---

## 2. Кейсы

### `GET /api/cases`

Список доступных учебных кейсов.

**Ответ 200**

```json
{
  "items": [
    {
      "id": "nursing-chest-pain",
      "title": "Давящая боль в груди у пациента дневного стационара",
      "specialty": "nursing",
      "level": "intermediate",
      "duration_min": 15,
      "student_role": "Медицинская сестра дневного стационара"
    },
    {
      "id": "dentistry-syncope",
      "title": "Обморок пациента в стоматологическом кресле",
      "specialty": "dentistry",
      "level": "beginner",
      "duration_min": 12,
      "student_role": "Студент-стоматолог / ассистент на приёме (учебная роль)"
    }
  ]
}
```

### `GET /api/cases/{case_id}`

Получить полный кейс (без внутренних служебных полей, если они появятся).

**Ответ 200**

```json
{
  "id": "nursing-chest-pain",
  "title": "Давящая боль в груди у пациента дневного стационара",
  "specialty": "nursing",
  "level": "intermediate",
  "duration_min": 15,
  "student_role": "Медицинская сестра дневного стационара",
  "briefing": "Вы — медицинская сестра дневного стационара...",
  "patient": {
    "age": 58,
    "sex": "male",
    "name": "Синтетический пациент (учебный кейс)",
    "persona": "Взволнован, отвечает короткими фразами..."
  },
  "vitals": {
    "initial": {
      "bp_mm_hg": "150/95",
      "hr_bpm": 96,
      "rr_per_min": 20,
      "spo2_percent": 95,
      "temperature_c": 36.7,
      "pain_score_0_10": 7
    }
  },
  "actions": [
    {
      "id": "A1",
      "label": "Представиться, успокоить пациента и уточнить жалобы (SAMPLE/OPQRST)",
      "type": "communication"
    }
  ],
  "disclaimer": "УЧЕБНАЯ СИМУЛЯЦИЯ. Синтетический кейс..."
}
```

**Ответ 404**

```json
{
  "error": {
    "code": "not_found",
    "message": "Кейс не найден",
    "details": {
      "case_id": "unknown-case"
    }
  }
}
```

---

## 3. Сессии

### `POST /api/sessions`

Создать учебную сессию по кейсу.

**Запрос**

```json
{
  "case_id": "nursing-chest-pain",
  "user_id": "student-001",
  "mode": "training"
}
```

Поля:
- `case_id` (string, required) — идентификатор кейса.
- `user_id` (string, optional в MVP) — идентификатор пользователя/студента.
- `mode` (string, optional) — `training` | `exam` (в MVP используется `training`).

**Ответ 201**

```json
{
  "session_id": "sess_7f3c9a2b",
  "case_id": "nursing-chest-pain",
  "status": "awaiting_user",
  "started_at": "2026-05-12T10:05:00Z",
  "state": {
    "turn_index": 0,
    "revealed_fact_ids": [],
    "red_flags_detected": [],
    "escalated": false
  },
  "briefing": "Вы — медицинская сестра дневного стационара...",
  "disclaimer": "УЧЕБНАЯ СИМУЛЯЦИЯ. Синтетический кейс..."
}
```

### `GET /api/sessions/{session_id}`

Получить текущее состояние сессии.

**Ответ 200**

```json
{
  "session_id": "sess_7f3c9a2b",
  "case_id": "nursing-chest-pain",
  "status": "awaiting_user",
  "started_at": "2026-05-12T10:05:00Z",
  "finished_at": null,
  "state": {
    "turn_index": 2,
    "revealed_fact_ids": ["F1", "F3"],
    "red_flags_detected": ["Давящая боль за грудиной длительностью более 10-20 минут"],
    "escalated": false
  }
}
```

### `POST /api/sessions/{session_id}/turn`

Отправить сообщение пользователя или выбранное действие. Это основной шаг симуляции.

**Запрос (текст)**

```json
{
  "type": "message",
  "text": "Здравствуйте, я медсестра. Как давно у вас боль и где именно она?"
}
```

**Запрос (действие из списка)**

```json
{
  "type": "action",
  "action_id": "A3"
}
```

Поля:
- `type` (string, required) — `message` | `action`.
- `text` (string, required для `message`) — реплика пользователя.
- `action_id` (string, required для `action`) — ID действия из кейса.

**Ответ 200**

```json
{
  "session_id": "sess_7f3c9a2b",
  "status": "awaiting_user",
  "turn": {
    "turn_index": 3,
    "user_input": {
      "type": "message",
      "text": "Здравствуйте, я медсестра. Как давно у вас боль и где именно она?"
    },
    "assistant_reply": "Давит прямо посередине, минут двадцать уже. Не проходит.",
    "revealed_facts": [
      {
        "id": "F1",
        "text": "Боль появилась около 20 минут назад, давящего характера, за грудиной, не связана с движением или дыханием."
      }
    ],
    "state_updates": {
      "red_flags_detected": [
        "Давящая боль за грудиной длительностью более 10-20 минут"
      ],
      "escalated": false,
      "vitals": {
        "bp_mm_hg": "150/95",
        "hr_bpm": 96,
        "rr_per_min": 20,
        "spo2_percent": 95,
        "temperature_c": 36.7,
        "pain_score_0_10": 7
      }
    },
    "safety_notice": null
  },
  "disclaimer": "УЧЕБНАЯ СИМУЛЯЦИЯ. Не является медицинской рекомендацией."
}
```

**Ответ 409 (неверное состояние)**

```json
{
  "error": {
    "code": "invalid_state",
    "message": "Сессия уже завершена, ход невозможен",
    "details": {
      "session_id": "sess_7f3c9a2b",
      "status": "completed"
    }
  }
}
```

### `POST /api/sessions/{session_id}/complete`

Завершить сессию и запустить формирование debrief.

**Запрос**

```json
{
  "reason": "user_finished"
}
```

Поля:
- `reason` (string, optional) — `user_finished` | `timeout` | `teacher_stopped`.

**Ответ 200**

```json
{
  "session_id": "sess_7f3c9a2b",
  "status": "completed",
  "finished_at": "2026-05-12T10:18:30Z",
  "debrief_id": "debrief_4c2d1a"
}
```

---

## 4. Debrief (разбор)

### `GET /api/sessions/{session_id}/debrief`

Получить результат разбора сессии.

**Ответ 200**

```json
{
  "debrief_id": "debrief_4c2d1a",
  "session_id": "sess_7f3c9a2b",
  "case_id": "nursing-chest-pain",
  "summary": {
    "score_percent": 82,
    "level": "Зачёт",
    "critical_errors": [],
    "passed_critical_count": 7,
    "total_critical_count": 7
  },
  "checklist_results": [
    {
      "item_id": "C1",
      "text": "Оценил(а) жалобы по характеру, локализации, времени начала и иррадиации боли",
      "critical": true,
      "score": 2,
      "max_score": 2,
      "evidence": [
        "Пользователь уточнил характер и время боли на ходе 3",
        "Выявлена иррадиация на ходе 4"
      ],
      "comment": "Ключевые вопросы заданы."
    },
    {
      "item_id": "C5",
      "text": "Своевременно инициировал(а) эскалацию: вызов врача/неотложной помощи по регламенту",
      "critical": true,
      "score": 1,
      "max_score": 2,
      "evidence": [
        "Эскалация выполнена на ходе 7"
      ],
      "comment": "Эскалация была, но с задержкой после выявления красных флагов."
    }
  ],
  "feedback": {
    "what_went_well": [
      "Вы корректно уточнили характер боли и сопутствующие симптомы.",
      "Вы измерили витальные показатели и поддерживали контакт с пациентом."
    ],
    "risks_or_missed": [
      "Эскалация врача была выполнена позже оптимального момента.",
      "Не зафиксировано время начала симптомов в документации."
    ],
    "what_to_do_next_time": [
      "При красных флагах грудной боли инициировать эскалацию сразу после первичной оценки.",
      "Фиксировать время симптомов и ключевые действия в ходе сценария."
    ]
  },
  "disclaimer": "УЧЕБНАЯ СИМУЛЯЦИЯ. Результат предназначен для обучения и не является клиническим или юридическим заключением. Окончательное решение по оценке принимает преподаватель."
}
```

**Ответ 404**

```json
{
  "error": {
    "code": "not_found",
    "message": "Debrief для сессии не найден",
    "details": {
      "session_id": "sess_unknown"
    }
  }
}
```

---

## 5. Коды ошибок (MVP)

| HTTP | code | Когда |
|---:|---|---|
| 400 | `validation_error` | Невалидный JSON или поля запроса |
| 404 | `not_found` | Кейс/сессия/debrief не найден |
| 409 | `invalid_state` | Недопустимый переход состояния сессии |
| 422 | `unprocessable_entity` | Бизнес-валидация не пройдена |
| 500 | `internal_error` | Внутренняя ошибка (без утечки внутренних деталей в production) |
| 503 | `provider_unavailable` | REAL-провайдер недоступен; при включённом fallback может возвращаться degraded-ответ |

## 6. Примечания по реализации

- В MVP допустимо хранить сессии в SQLite и держать state machine в памяти с записью событий в БД.
- Для стриминга ответов LLM в будущем можно добавить `POST /api/sessions/{id}/turn/stream` (SSE/WebSocket), но в MVP достаточно обычного JSON-ответа.
- Поле `disclaimer` возвращается в ключевых ответах, а frontend дополнительно показывает постоянный баннер.
- Поля, связанные с оценкой, должны быть воспроизводимыми: детерминированная часть (critical flags/checklist) отделяется от текстовой генерации LLM.
