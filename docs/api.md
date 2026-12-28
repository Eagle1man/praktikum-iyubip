# API — «ПрактикУМ» (фактический контракт)

**Дата актуализации:** 2026-12-10  
**Статус:** соответствует состоянию после P1 (персистентность, аутентификация, единый формат контента).

Документ описывает **фактическое** поведение backend по коду (`backend/app/main.py`, `backend/app/api/*.py`, `backend/app/models/schemas.py`, `backend/app/services/*`, `backend/app/providers/*`, `backend/app/config.py`). Если поведение в коде не задано явно, указано «в коде не указано».

## Базовые правила

- Базовый префикс: `/api` (роутеры подключаются в `create_app()` с `prefix="/api"`).
- Формат JSON: `application/json; charset=utf-8` (FastAPI по умолчанию).
- Формат ошибок: FastAPI по умолчанию — `{"detail": ...}` (кастомных exception handler'ов нет). Единый envelope `{ "error": { ... } }` **не используется**.
- Аутентификация/авторизация: серверные сессии в HttpOnly-cookie + CSRF double-submit + роли (student/teacher/methodist/admin) и проверка владения сессией. См. раздел «Аутентификация» и `docs/SECURITY.md`.
- CORS: `allow_origins=[settings.frontend_origin]`, `allow_credentials=True`, `allow_methods=["*"]`, `allow_headers=["*"]`. Значение `frontend_origin` по умолчанию: `http://localhost:5173` (`backend/app/config.py`).
- Конфигурация (по умолчанию): `llm_provider="mock"`, `vision_provider="mock"`, `app_name="Praktikum IYuBIP Backend"`, `app_edition="campus"`, `clinic_enabled=False`, `debug=False`. Значения читаются из `.env` / окружения (pydantic-settings, `extra="ignore"`).
- Конфигурация auth (`backend/app/config.py`): `auth_cookie_secure` (по умолчанию `false` для localhost), `auth_session_ttl_hours` (по умолчанию `12`), `database_url`.

## Аутентификация

> Раздел описывает **реализованное в P1** поведение (`backend/app/api/auth.py`, `backend/app/core/deps.py`). Правила проекта: `docs/plan/P1_CONTRACT.md`, ADR-0002.

### Эндпоинты

| Метод | Путь | Тело запроса | Ответ | Назначение |
|---|---|---|---|---|
| POST | `/api/auth/login` | `{ "email": string, "password": string }` | `200` + `UserPublic`, Set-Cookie (`praktikum_sid`, `praktikum_csrf`) | Вход. Проверяет учётную запись и пароль, создаёт серверную сессию. |
| POST | `/api/auth/logout` | — (пустое тело) | `204 No Content`, очищает cookies | Выход. Отзывает текущую auth-сессию (серверная сторона). |
| GET | `/api/auth/me` | — | `200` + `UserPublic` | Текущий аутентифицированный пользователь. |

`UserPublic` (публичный профиль, без секретов): поля `id`, `email`, `display_name`, `role`, `is_active` (`backend/app/models/schemas.py`; **без** `password_hash`).

### Cookie-схема

| Cookie | HttpOnly | SameSite | Читает JS | Назначение |
|---|---:|---|---:|---|
| `praktikum_sid` | да | `lax` | нет | Токен серверной сессии (opaque). В БД хранится только SHA-256 хэш токена. |
| `praktikum_csrf` | нет | `lax` | да (для чтения значения и отправки в заголовке) | Значение для double-submit CSRF. |

Параметры (`config.py`): `auth_cookie_secure` (по умолчанию `false` для localhost), `auth_session_ttl_hours` (по умолчанию `12`).

### CSRF

- Механизм: double-submit cookie.
- Заголовок: `X-CSRF-Token`.
- Требуется для `POST`, `PUT`, `PATCH`, `DELETE`.
- Исключение: `POST /api/auth/login` (CSRF не требуется).
- Проверка: значение `X-CSRF-Token` должно совпадать со значением cookie `praktikum_csrf`; при несовпадении/отсутствии — `403`.
- Перед каждым state-changing запросом фронтенд читает `praktikum_csrf` и отправляет его в `X-CSRF-Token`.

### Коды ошибок (auth/RBAC)

| Код | Когда |
|---:|---|
| 401 | Нет валидной сессии / сессия истекла / отозвана / неактивный пользователь. |
| 403 | Нет роли/права на операцию **или** не пройдена CSRF-проверка. |
| 404 | Объект не существует **или** недоступен текущему пользователю (намеренно не раскрываем существование чужого объекта). |
| 409 | Зарезервирован под конфликт состояния; в P1 не используется. |
| 422 | Ошибка валидации тела/параметров. |

Формат тела ошибки — стандартный FastAPI `{"detail": ...}` (без envelope).

### Матрица доступа по эндпоинтам (реализовано в P1)

Публичные (без входа): `GET /api/health`, `GET /api/models`, `GET /api/documentation`, `POST /api/auth/login`.

Все остальные эндпоинты требуют аутентифицированной сессии:

| Эндпоинт | Auth | Дополнительное ограничение (P1) |
|---|---|---|
| `GET /api/health` | нет | публичный |
| `GET /api/models` | нет | публичный (каталог моделей) |
| `GET /api/documentation` | нет | публичный (учебный контент Слоя 5, без auth/CSRF) |
| `POST /api/auth/login` | нет | публичный; rate limit — не входит в P1 |
| `POST /api/auth/logout` | да | только своя auth-сессия |
| `GET /api/auth/me` | да | только свой профиль |
| `GET /api/cases` | да | любой аутентифицированный пользователь |
| `GET /api/cases/{case_id}` | да | кейс в scope пользователя |
| `POST /api/sessions/start` | да | `owner = current user`; привязка к разрешённому кейсу |
| `GET /api/sessions/{session_id}` | да | владелец; teacher — только если `teacher_can_view` (связь `teacher_students`); admin — да; иначе `404` |
| `POST /api/sessions/{session_id}/message` | да | владелец сессии |
| `POST /api/sessions/{session_id}/action` | да | владелец сессии |
| `POST /api/sessions/{session_id}/debrief` | да | владелец, teacher по связи `teacher_students`, admin |
| `POST /api/vision/analyze` | да | аутентифицированный пользователь; лимиты/rate limit — не входит в P1 |
| `POST /api/documents/parse` | да | аутентифицированный пользователь; CSRF обязателен (protected router) |
| `POST /api/documents/sets` | да | `owner = current user`; CSRF обязателен |
| `GET /api/documents/sets` | да | список своих комплектов (owner) |
| `GET /api/documents/sets/{set_id}` | да | владелец или admin; чужой/нет → 404 |
| `PATCH /api/documents/sets/{set_id}` | да | владелец или admin; approved → 409; CSRF обязателен |
| `POST /api/documents/sets/{set_id}/approve` | да | владелец или admin; явное подтверждение человеком; CSRF обязателен |
| `GET /api/documents/sets/{set_id}/export` | да | владелец или admin; HTML-экспорт (печать/PDF через браузер) |

Примечание: `POST /api/auth/logout`, `POST /api/sessions/*/message|action|debrief` и другие state-changing вызовы требуют заголовок `X-CSRF-Token` (кроме `/api/auth/login`).

## Сводка эндпоинтов (18)

| Метод | Путь | Тег | Назначение | Response model (фактически) | Доступ (P1, контракт) |
|---|---|---|---|---|---|
| GET | `/api/health` | health | Проверка состояния сервиса и привязки провайдеров | `dict[str, object]` (без `response_model`) | публичный |
| GET | `/api/cases` | cases | Список кейсов (публичная карточка выдача) | `list[CaseSummary]` | auth |
| GET | `/api/cases/{case_id}` | cases | Публичная карточка кейса для студента | `CasePublic` | auth + scope |
| POST | `/api/sessions/start` | sessions | Создать учебную сессию по кейсу | `SessionState` | auth (owner=self) |
| GET | `/api/sessions/{session_id}` | sessions | Получить текущее состояние сессии | `SessionState` | auth + owner/teacher_can_view |
| POST | `/api/sessions/{session_id}/message` | sessions | Отправить сообщение студенту, получить ответ пациента | `SessionState` | auth + owner |
| POST | `/api/sessions/{session_id}/action` | sessions | Зафиксировать действие студента и реакцию | `SessionState` | auth + owner |
| POST | `/api/sessions/{session_id}/debrief` | sessions | Завершить кейс и получить черновой разбор/оценку | `ScoreReport` | auth + owner |
| GET | `/api/models` | models | Реестр моделей/провайдеров (метаданные) | `list[ModelInfo]` | публичный |
| GET | `/api/documentation` | documentation | Учебный контент слоя «Автоматизация медицинской документации» (слой 5) | `DocumentationPayload` | публичный |
| POST | `/api/documents/parse` | documents | Разобрать файл, извлечь текст и предложить значения полей записи | `DocumentParseResult` | auth + owner (CSRF) |
| POST | `/api/documents/sets` | documents | Создать комплект черновиков из записи (5 форм) | `DocumentSet` | auth + owner (CSRF) |
| GET | `/api/documents/sets` | documents | Список комплектов текущего пользователя | `DocumentSetList {items: DocumentSetSummary[]}` | auth + owner |
| GET | `/api/documents/sets/{set_id}` | documents | Получить комплект | `DocumentSet` | auth + owner/admin |
| PATCH | `/api/documents/sets/{set_id}` | documents | Сохранить правки форм (поля/проверено/комментарии) | `DocumentSet` | auth + owner (CSRF) |
| POST | `/api/documents/sets/{set_id}/approve` | documents | Подтвердить комплект человеком (подпись специалиста) | `DocumentSet` | auth + owner (CSRF) |
| GET | `/api/documents/sets/{set_id}/export` | documents | Экспорт комплекта в HTML (печать/PDF через браузер) | `text/html` | auth + owner/admin |
| POST | `/api/vision/analyze` | vision | Предварительный VQA-ответ по учебному изображению | `VisionResult` | auth |

---

---

## 1. Health

### `GET /api/health`

**Назначение:** возвращает состояние backend и зависимостей. Используется для проверки живости и базовой диагностики.

**Параметры запроса:** нет.

**Ответ 200** (`dict`, поля формируются в `health.py`):

| Поле | Тип | Обязательность | Описание |
|---|---|---|---|
| `status` | string | всегда | Общий статус: `"ok"` или `"degraded"`. `degraded` выставляется, если БД или провайдер недоступен/не сконфигурирован. |
| `service` | string | всегда | `"praktikum-backend"`. |
| `llm_provider` | string | всегда | Имя LLM-провайдера (для mock: `"mock"`). При ошибке разрешения провайдера — значение из конфигурации. |
| `vision_provider` | string | всегда | Имя vision-провайдера (для mock: `"mock"`). При ошибке разрешения провайдера — значение из конфигурации. |
| `models_count` | integer | всегда | `len(MODEL_REGISTRY)` (фактически 9). |
| `mode` | string | всегда | `settings.llm_provider` (по умолчанию `"mock"`). |
| `edition` | string | всегда | `settings.app_edition` (по умолчанию `"campus"`). |
| `clinic_enabled` | boolean | всегда | `settings.clinic_feature_enabled` (по умолчанию `false`). |
| `database` | string | всегда | `"ok"` или `"unavailable"` (минимальная проверка `SELECT 1` с таймаутом). |
| `llm_status` | string | всегда | `"ok"` или `"unavailable"`. |
| `vision_status` | string | всегда | `"ok"` или `"unavailable"`. |

**Ошибки (явные в handler):** нет. Ответ остаётся `200` даже при деградации (статус виден по полям). Детали подключения/исключений в ответ не включаются.

**Пример ответа 200 (нормальный режим):**

```json
{
  "status": "ok",
  "service": "praktikum-backend",
  "llm_provider": "mock",
  "vision_provider": "mock",
  "models_count": 9,
  "mode": "mock",
  "edition": "campus",
  "clinic_enabled": false,
  "database": "ok",
  "llm_status": "ok",
  "vision_status": "ok"
}
```

**curl:**

```bash
curl -s http://127.0.0.1:8000/api/health
```

---

## 2. Кейсы

### `GET /api/cases`

**Назначение:** вернуть список доступных учебных кейсов (краткие карточки). Скрытые учебные поля не включаются.

**Параметры запроса:** нет.

**Ответ 200:** массив объектов `CaseSummary`.

`CaseSummary`:

| Поле | Тип | Обязательность | Ограничения/заметки |
|---|---|---|---|
| `case_id` | string | обязательно | Идентификатор кейса (из JSON). |
| `title` | string | обязательно | — |
| `specialty` | string | обязательно | — |
| `difficulty` | string | обязательно | — |
| `duration_min` | integer | обязательно | — |
| `short_description` | string | обязательно | — |

**Ошибки (явные в handler):** нет. При пустом каталоге возвращается `[]`.

**Пример ответа 200:**

```json
[
  {
    "case_id": "nursing-chest-pain-01",
    "title": "Боль в груди у пациентки в приёмном отделении",
    "specialty": "Сестринское дело",
    "difficulty": "Базовый",
    "duration_min": 15,
    "short_description": "Синтетический учебный кейс: пациентка с давящей болью в груди, требуется первичная сестринская оценка и эскалация."
  }
]
```

**curl:**

```bash
curl -s http://127.0.0.1:8000/api/cases
```

### `GET /api/cases/{case_id}`

**Назначение:** вернуть публичную карточку кейса для старта сессии/отображения студенту. Скрытые поля исключены проекцией `to_public()`.

**Path-параметры:**

| Параметр | Тип | Обязательность | Описание |
|---|---|---|---|
| `case_id` | string | обязательно | Идентификатор кейса. |

**Ответ 200:** `CasePublic`.

| Поле | Тип | Обязательность | Ограничения/заметки |
|---|---|---|---|
| `case_id` | string | обязательно | — |
| `title` | string | обязательно | — |
| `specialty` | string | обязательно | — |
| `difficulty` | string | обязательно | — |
| `duration_min` | integer | обязательно | — |
| `short_description` | string | обязательно | — |
| `patient_card` | `PatientCardPublic` | обязательно | Публичная часть карточки пациента. |
| `learning_goals` | array[string] | обязательно | — |
| `actions` | array[`CaseAction`] | обязательно | Действия, доступные студенту в UI. |

`PatientCardPublic`:

| Поле | Тип | Обязательность | Ограничения/заметки |
|---|---|---|---|
| `name` | string | обязательно | — |
| `age` | integer \| string | обязательно | В схеме `int | str`. |
| `sex` | string | обязательно | — |
| `setting` | string | обязательно | — |
| `complaint` | string | обязательно | — |
| `vitals_on_arrival` | object (`dict[str, str]`) | необязательно (default `{}`) | Ключ/значение — строки. |

`CaseAction`:

| Поле | Тип | Обязательность |
|---|---|---|
| `action_id` | string | обязательно |
| `label` | string | обязательно |
| `description` | string | обязательно |

**Ошибки (явные):**

| Код | Условие | Тело (`detail`) |
|---:|---|---|
| 404 | кейс не найден (`get_public_case` вернул `None`) | `"Кейс не найден"` |
| 422 | невалидный `case_id` (пустой/слишком длинный путь) | стандартная ошибка валидации FastAPI |

**Пример ошибки 404:**

```json
{
  "detail": "Кейс не найден"
}
```

**Пример ответа 200** (фрагмент реального кейса `nursing-chest-pain-01`):

```json
{
  "case_id": "nursing-chest-pain-01",
  "title": "Боль в груди у пациентки в приёмном отделении",
  "specialty": "Сестринское дело",
  "difficulty": "Базовый",
  "duration_min": 15,
  "short_description": "Синтетический учебный кейс: пациентка с давящей болью в груди, требуется первичная сестринская оценка и эскалация.",
  "patient_card": {
    "name": "Учебная пациентка (синтетический профиль)",
    "age": 58,
    "sex": "женский",
    "setting": "Приёмное отделение, дневная смена",
    "complaint": "Давящая боль за грудиной, одышка, тревога",
    "vitals_on_arrival": {
      "bp": "160/95 мм рт. ст.",
      "hr": "96 уд/мин",
      "rr": "22 в мин",
      "spo2": "94% на воздухе",
      "temperature": "36.7 C"
    }
  },
  "learning_goals": [
    "Провести первичную оценку пациента с болью в груди по принципу ABC.",
    "Распознать тревожные признаки возможного острого коронарного синдрома.",
    "Выполнить приоритетные сестринские действия и своевременно сообщить врачу.",
    "Чётко документировать данные и передать информацию по SBAR."
  ],
  "actions": [
    {
      "action_id": "assess_abc",
      "label": "Оценить ABC",
      "description": "Первичная оценка проходимости дыхательных путей, дыхания, кровообращения."
    },
    {
      "action_id": "measure_vitals",
      "label": "Измерить витальные показатели",
      "description": "АД, пульс, ЧД, SpO2, температура."
    }
  ]
}
```

*Примечание:* в примере `actions` сокращён до 2 элементов для читаемости; фактический ответ содержит все 8 действий из кейса.

**curl:**

```bash
curl -s http://127.0.0.1:8000/api/cases/nursing-chest-pain-01
```

---

## 3. Сессии

### Общая схема состояния (`SessionState`)

Используется как ответ `start/get/message/action`.

| Поле | Тип | Обязательность | Ограничения/заметки |
|---|---|---|---|
| `session_id` | string | обязательно | UUID (генерируется `uuid4()` в engine). |
| `case_id` | string | обязательно | — |
| `status` | string (literal) | обязательно | `"briefing" \| "active" \| "debrief"`. |
| `started_at` | datetime (ISO 8601) | обязательно | UTC (`datetime.now(timezone.utc)`). |
| `updated_at` | datetime (ISO 8601) | обязательно | UTC. |
| `messages` | array[`ChatMessage`] | обязательно | История сообщений. |
| `actions_taken` | array[`SessionActionLog`] | обязательно | Лог выполненных действий. |
| `red_flags_triggered` | array[`RedFlagEvent`] | обязательно | Сработавшие red flags. |
| `available_actions` | array[`CaseAction`] | необязательно (default `[]`) | В фактическом ответе engine всегда заполняет действиями кейса. |
| `vitals` | object (`dict[str, str]`) | необязательно (default `{}`) | В фактическом ответе engine заполняет из `case.patient_card.vitals_on_arrival` (если dict). |

`ChatMessage`:

| Поле | Тип | Обязательность | Ограничения |
|---|---|---|---|
| `role` | string (literal) | обязательно | `"student" \| "patient" \| "tutor" \| "system" \| "examiner"`. |
| `content` | string | обязательно | `min_length=1`. |

`SessionActionLog`:

| Поле | Тип | Обязательность |
|---|---|---|
| `action_id` | string | обязательно |
| `label` | string | обязательно |
| `performed_at` | datetime | обязательно |
| `note` | string \| null | необязательно (default `null`) |

`RedFlagEvent`:

| Поле | Тип | Обязательность | Замечание |
|---|---|---|---|
| `flag_id` | string | обязательно | — |
| `description` | string | обязательно | Текст описания red flag из кейса (см. раздел безопасности). |
| `detected_at` | datetime | обязательно | — |
| `source` | string | обязательно | Фактические значения из кода: `"student_message"` или `"action"`. |

### `POST /api/sessions/start`

**Назначение:** создать новую учебную сессию по `case_id`. При создании формируется briefing (system) и первое сообщение пациента.

**Request body (`SessionStartRequest`):**

| Поле | Тип | Обязательность | Ограничения |
|---|---|---|---|
| `case_id` | string | обязательно | `min_length=1`, `max_length=100`. Должен существовать в store кейсов. |

**Ответ 200:** `SessionState`.

**Побочные эффекты (по коду):** вызывается `get_llm_provider(settings)` (валидация конфигурации провайдера); создаётся запись в in-memory engine; статус `briefing`; добавляются 2 сообщения:
- `system`: `"Брифинг кейса: {title}. Ситуация: {short_description} Пациентка: {age} лет, жалоба: {complaint}. Показатели при поступлении: {vitals_text}. Цели: {goals[:3]}. Режим: учебная симуляция, не для реальной клинической практики."`
- `patient`: `"Здравствуйте... мне очень плохо. У меня сильно болит в груди, тяжело дышать."`

**Ошибки (явные):**

| Код | Условие | Тело (`detail`) |
|---:|---|---|
| 404 | кейс не найден (`engine.start_session` -> `ValueError`) | текст `ValueError`, например `"Кейс 'unknown' не найден"` |
| 422 | невалидное тело запроса | стандартная ошибка валидации FastAPI (`detail` — список ошибок) |

**Пример запроса:**

```json
{
  "case_id": "nursing-chest-pain-01"
}
```

**Пример ответа 200 (структура реальная; `session_id`/времена — пример формата):**

```json
{
  "session_id": "3f6a9d2e-6e8a-4b6f-9d6f-2c8a5b4d1e2f",
  "case_id": "nursing-chest-pain-01",
  "status": "briefing",
  "started_at": "2026-12-10T10:00:00+00:00",
  "updated_at": "2026-12-10T10:00:00+00:00",
  "messages": [
    {
      "role": "system",
      "content": "Брифинг кейса: Боль в груди у пациентки в приёмном отделении. Ситуация: Синтетический учебный кейс: пациентка с давящей болью в груди, требуется первичная сестринская оценка и эскалация. Пациентка: 58 лет, жалоба: Давящая боль за грудиной, одышка, тревога. Показатели при поступлении: bp: 160/95 мм рт. ст., hr: 96 уд/мин, rr: 22 в мин, spo2: 94% на воздухе, temperature: 36.7 C. Цели: Провести первичную оценку пациента с болью в груди по принципу ABC.; Распознать тревожные признаки возможного острого коронарного синдрома.; Выполнить приоритетные сестринские действия и своевременно сообщить врачу.. Режим: учебная симуляция, не для реальной клинической практики."
    },
    {
      "role": "patient",
      "content": "Здравствуйте... мне очень плохо. У меня сильно болит в груди, тяжело дышать."
    }
  ],
  "actions_taken": [],
  "red_flags_triggered": [],
  "available_actions": [
    {
      "action_id": "assess_abc",
      "label": "Оценить ABC",
      "description": "Первичная оценка проходимости дыхательных путей, дыхания, кровообращения."
    }
  ],
  "vitals": {
    "bp": "160/95 мм рт. ст.",
    "hr": "96 уд/мин",
    "rr": "22 в мин",
    "spo2": "94% на воздухе",
    "temperature": "36.7 C"
  }
}
```

*Примечание:* `available_actions` в реальном ответе содержит все 8 действий кейса; показан 1 элемент для краткости.

**curl:**

```bash
curl -s -X POST http://127.0.0.1:8000/api/sessions/start \
  -H "Content-Type: application/json" \
  -d '{"case_id":"nursing-chest-pain-01"}'
```

### `GET /api/sessions/{session_id}`

**Назначение:** получить текущее состояние сессии.

**Path-параметры:** `session_id: str` (обязательно).

**Ответ 200:** `SessionState`.

**Ошибки (явные):**

| Код | Условие | Тело (`detail`) |
|---:|---|---|
| 404 | сессия не найдена (`KeyError`) | `"Сессия {session_id!r} не найдена"` |

**curl:**

```bash
curl -s http://127.0.0.1:8000/api/sessions/<SESSION_ID>
```

### `POST /api/sessions/{session_id}/message`

**Назначение:** принять сообщение студента, обновить состояние, детектировать red flags по тексту, сгенерировать ответ пациента через LLMProvider и вернуть обновлённое состояние.

**Path-параметры:** `session_id: str`.

**Request body (`ChatMessage`):**

| Поле | Тип | Обязательность | Ограничения |
|---|---|---|---|
| `role` | string literal | обязательно | `"student" \| "patient" \| "tutor" \| "system" \| "examiner"`. Клиент фактически отправляет `"student"`. |
| `content` | string | обязательно | `min_length=1`, `max_length=4000`. Пустая/пробельная строка отклоняется (422). |

**Поведение (по коду):** если сессия в `briefing`, переводит в `active`. Если `debrief` — ошибка 400. Сообщение студента добавляется в историю; затем вызывается `provider.generate(messages, context)` с `role="patient"`; ответ добавляется как `ChatMessage(role="patient", ...)`.

**Ошибки (явные):**

| Код | Условие | Тело (`detail`) |
|---:|---|---|
| 404 | сессия не найдена | `"Сессия {session_id!r} не найдена"` |
| 400 | сессия уже завершена (`status=="debrief"`) | `"Сессия уже завершена, отправка сообщений недоступна"` |
| 422 | невалидное тело (например пустой `content`, неверный `role`) | стандартная ошибка валидации FastAPI |

**Пример запроса:**

```json
{
  "role": "student",
  "content": "Здравствуйте, где именно у вас болит и как давно?"
}
```

**Пример ответа 200:** объект `SessionState` (как в `/start`), но `status` станет `"active"`, в `messages` добавятся сообщение студента и ответ `patient`, `updated_at` обновится. Содержимое ответа `patient` зависит от провайдера (в mock — детерминированные шаблоны по ключевым словам).

**curl:**

```bash
curl -s -X POST http://127.0.0.1:8000/api/sessions/<SESSION_ID>/message \
  -H "Content-Type: application/json" \
  -d '{"role":"student","content":"Здравствуйте, где именно у вас болит и как давно?"}'
```

### `POST /api/sessions/{session_id}/action`

**Назначение:** зафиксировать действие студента (из списка действий кейса). Добавляет запись в лог действий и системное сообщение.

**Path-параметры:** `session_id: str`.

**Request body (`ActionRequest`):**

| Поле | Тип | Обязательность | Ограничения |
|---|---|---|---|
| `action_id` | string | обязательно | Должен существовать в `case.actions`. |
| `note` | string \| null | необязательно | По умолчанию `null`. `max_length=500`, пустая строка нормализуется в `null`. |

**Поведение (по коду):** если сессия `debrief` — 400. Если `briefing` — переводит в `active`. Если `action_id` не найден в кейсе — 400. Дедупликация: если действие с таким `action_id` уже есть в `actions_taken`, новая запись в `actions_taken` не добавляется; но системное сообщение `"Действие выполнено: {label}. {description}"` и детект red flags по действию всё равно выполняются.

**Ошибки (явные):**

| Код | Условие | Тело (`detail`) |
|---:|---|---|
| 404 | сессия не найдена | `"Сессия {session_id!r} не найдена"` |
| 400 | сессия уже завершена | `"Сессия уже завершена, действия недоступны"` |
| 400 | действие не найдено в кейсе | `"Действие {action_id!r} не найдено в кейсе"` |
| 422 | невалидное тело | стандартная ошибка валидации FastAPI |

**Пример запроса:**

```json
{
  "action_id": "measure_vitals",
  "note": "Проверяю давление и сатурацию"
}
```

**curl:**

```bash
curl -s -X POST http://127.0.0.1:8000/api/sessions/<SESSION_ID>/action \
  -H "Content-Type: application/json" \
  -d '{"action_id":"measure_vitals","note":"Проверяю давление и сатурацию"}'
```

### `POST /api/sessions/{session_id}/debrief`

**Назначение:** завершить сессию (если ещё не завершена), сформировать экзаменационное/разборное сообщение и вернуть черновой `ScoreReport`.

**Path-параметры:** `session_id: str`.

**Request body:** нет.

**Ответ 200:** `ScoreReport`.

`ScoreReport`:

| Поле | Тип | Обязательность | Ограничения/заметки |
|---|---|---|---|
| `session_id` | string | обязательно | — |
| `case_id` | string | обязательно | — |
| `total_points` | integer | обязательно | Сумма баллов по пунктам. |
| `max_points` | integer | обязательно | Максимум по чек-листу. |
| `items` | array[`ScoreItem`] | обязательно | Результат по каждому критерию чек-листа. |
| `summary` | string | обязательно | Текстовая сводка (формируется в `scoring.py`). |
| `draft` | boolean | необязательно (default `true`) | Всегда `true` в текущей реализации. |
| `draft_notice` | string | необязательно (default `"Черновик: требует проверки преподавателем."`) | Дисклеймер черновика. |
| `generated_at` | datetime | необязательно (default factory UTC now) | Время формирования отчёта. |

`ScoreItem`:

| Поле | Тип | Обязательность | Ограничения/заметки |
|---|---|---|---|
| `criterion` | string | обязательно | Текст критерия из чек-листа кейса. |
| `max_points` | integer | обязательно | — |
| `points` | integer | обязательно | Выставляется правилом скоринга (0 / частично / max). |
| `passed` | boolean | обязательно | `true`, если критерий подтверждён действием или ключевым словом. |
| `comment` | string | обязательно | Фиксированный комментарий по исходу (см. раздел о скоринге). |

**Ошибки (явные):**

| Код | Условие | Тело (`detail`) |
|---:|---|---|
| 404 | сессия не найдена | `"Сессия {session_id!r} не найдена"` |
| 404 | связанный кейс удалён/недоступен | `"Связанный кейс для сессии не найден"` |
| 400 | бизнес-ошибка движка (например повторное недопустимое действие) | текст исключения (нейтральный, без внутренних деталей) |
| 422 | невалидный `session_id` (пустой/слишком длинный путь) | стандартная ошибка валидации FastAPI |

**Поведение при повторном вызове:** если статус уже `debrief`, engine не генерирует новое examiner-сообщение, но endpoint всё равно пересчитывает и возвращает `ScoreReport` по текущему состоянию.

**Пример ответа 200 (значения соответствуют логике `scoring.py`; числа зависят от фактически выполненных действий/сообщений):**

```json
{
  "session_id": "3f6a9d2e-6e8a-4b6f-9d6f-2c8a5b4d1e2f",
  "case_id": "nursing-chest-pain-01",
  "total_points": 4,
  "max_points": 13,
  "items": [
    {
      "criterion": "Первичная оценка ABC (проходимость дыхательных путей, дыхание, кровообращение)",
      "max_points": 2,
      "points": 2,
      "passed": true,
      "comment": "Критерий подтверждён действием и коммуникацией."
    },
    {
      "criterion": "Оценены витальные показатели (АД, пульс, ЧД, SpO2)",
      "max_points": 2,
      "points": 1,
      "passed": true,
      "comment": "Критерий частично подтверждён по логам сессии."
    },
    {
      "criterion": "Инициировано снятие ЭКГ / эскалация диагностики",
      "max_points": 2,
      "points": 0,
      "passed": false,
      "comment": "Подтверждений в логах сессии не найдено."
    }
  ],
  "summary": "Черновой результат: 4/13 (31%). Есть пропущенные критические действия: 2. Требуется разбор с преподавателем.",
  "draft": true,
  "draft_notice": "Черновик: требует проверки преподавателем.",
  "generated_at": "2026-12-10T10:15:00+00:00"
}
```

*Примечание:* пример сокращён до 3 пунктов; реальный ответ содержит 8 пунктов чек-листа кейса.

**curl:**

```bash
curl -s -X POST http://127.0.0.1:8000/api/sessions/<SESSION_ID>/debrief
```

---

## 4. Модели

### `GET /api/models`

**Назначение:** вернуть статический реестр моделей/провайдеров для UI (каталог). Реальный инференс не выполняется.

**Параметры запроса:** нет.

**Ответ 200:** массив `ModelInfo`.

`ModelInfo`:

| Поле | Тип | Обязательность | Ограничения |
|---|---|---|---|
| `id` | string | обязательно | — |
| `name` | string | обязательно | — |
| `vendor` | string | обязательно | — |
| `modality` | string literal | обязательно | `"text" \| "vision" \| "embedding" \| "asr" \| "tts"` |
| `role` | string | обязательно | — |
| `deployment` | string literal | обязательно | `"server" \| "edge" \| "cpu" \| "device"` |
| `local` | boolean | обязательно | — |
| `status` | string literal | обязательно | `"integrated_mock" \| "candidate" \| "planned"` |
| `description_ru` | string | обязательно | — |
| `limitations_ru` | string | обязательно | — |
| `license_note` | string | обязательно | — |
| `source_url` | string \| null | необязательно (default `null`) | — |

**Ошибки (явные):** нет.

**Пример ответа 200 (один элемент из реального реестра):**

```json
[
  {
    "id": "medgemma-2-26b",
    "name": "MedGemma 2 26B",
    "vendor": "Google",
    "modality": "text",
    "role": "Основная медицинская мультимодальная, сложные ответы пациента, разбор кейсов, анализ с контекстом изображений",
    "deployment": "server",
    "local": true,
    "status": "candidate",
    "description_ru": "Крупная модель медицинского домена для серверного контура inference. Может использоваться для генерации ролей и для задач при наличии GPU/памяти.",
    "limitations_ru": "Требуется не менее одной из конфигураций: точный RU benchmark, доступ RAM/VRAM, latency и structured output. Нельзя делать её основным вариантом всего продукта.",
    "license_note": "Проверить и зафиксировать условия commercial use/redistribution конкретного файла. Ссылку на источник или страницу модели и checksum.",
    "source_url": null
  }
]
```

*Примечание:* фактический ответ содержит 9 моделей. Значение `role`/описаний приведено как в `backend/app/services/model_registry.py`.

**curl:**

```bash
curl -s http://127.0.0.1:8000/api/models
```

---

## 5. Vision

### `POST /api/vision/analyze`

**Назначение:** получить предварительный учебный VQA-ответ по изображению. Изображение читается в память и не сохраняется на диск (по комментарию и реализации кода).

**Content-Type:** `multipart/form-data`.

**Поля формы:**

| Поле | Тип | Обязательность | Ограничения |
|---|---|---|---|
| `file` | file (`UploadFile`) | обязательно | MIME: `image/jpeg`, `image/png`, `image/webp`. Максимум 5 МБ (`5 * 1024 * 1024` байт). Пустой файл запрещён. |
| `question` | string (Form) | обязательно | После `strip()` не пустой. Длина <= 500 символов. |

**Ответ 200:** `VisionResult`.

| Поле | Тип | Обязательность | Ограничения/заметки |
|---|---|---|---|
| `provider` | string | обязательно | Имя провайдера (mock: `"mock"`). |
| `model` | string | обязательно | Имя модели от провайдера (mock: `"vision-mock"`). |
| `answer` | string | обязательно | Предварительный ответ. |
| `provisional` | boolean | необязательно (default `true`) | В API всегда `true` (выставляется моделью/созданием ответа). |
| `requires_verification` | boolean | необязательно (default `true`) | В API всегда `true`. |
| `disclaimer` | string | необязательно (default в схеме `"Предварительный ответ ИИ. Требует проверки специалистом."`) | Фактически API передаёт: `"Пояснение ИИ. Не диагноз. Решение принимает специалист."` (константа `VISION_DISCLAIMER` в `vision.py`). |
| `limitations` | array[string] | необязательно (default `[]`) | Ограничения от провайдера. |

**Ошибки (явные):**

| Код | Условие | Тело (`detail`) |
|---:|---|---|
| 415 | MIME не в `{image/jpeg, image/png, image/webp}` | `"Неподдерживаемый тип файла {mime_type!r}. Допустимо: image/jpeg, image/png, image/webp."` |
| 422 | вопрос пустой после `strip()` | `"Вопрос не должен быть пустым"` |
| 422 | длина вопроса > 500 | `"Вопрос слишком длинный (максимум 500 символов)"` |
| 400 | файл пустой (`not content`) | `"Файл изображения пуст"` |
| 413 | размер файла > 5 МБ | `"Размер изображения превышает 5242880 байт"` |
| 422 | отсутствуют обязательные поля формы (FastAPI) | стандартная ошибка валидации FastAPI |

**Пример ответа 200 (mock-провайдер, значение `answer` зависит от вопроса/файла):**

```json
{
  "provider": "mock",
  "model": "vision-mock",
  "answer": "[Учебный mock-ответ, не диагноз] Признаки тревоги на учебном изображении: это не диагноз, нужен осмотр и анамнез врача. Изображение получено (image/jpeg, 12345 байт), но содержимое пикселей не анализируется.",
  "provisional": true,
  "requires_verification": true,
  "disclaimer": "Пояснение ИИ. Не диагноз. Решение принимает специалист.",
  "limitations": [
    "Mock-провайдер не анализирует пиксели/содержимое изображения: ответ формируется по тексту вопроса.",
    "VQA-ответ предварительный и учебно-ориентированный; он и сам по себе не может быть верным ответом.",
    "QVAC VisionPsy2 и Qwen3.5-2B-MedVL пока не подключены: нет проверенных весов, лицензий и оборудования."
  ]
}
```

*Примечание:* точный текст `answer` формируется mock-провайдером по ключевым словам вопроса и включает MIME/размер файла.

**curl (multipart):**

```bash
curl -s -X POST http://127.0.0.1:8000/api/vision/analyze \
  -F "file=@./sample.jpg;type=image/jpeg" \
  -F "question=Есть ли признаки тревоги на изображении?"
```

---

## 6. Документация (Слой 5)

### `GET /api/documentation`

**Назначение:** вернуть учебный контент модуля «Автоматизация медицинской документации» (обзор + каталог форм). Эндпоинт публичный, без аутентификации и без CSRF.

**Параметры запроса:** нет.

**Request body:** нет.

**Ответ 200:** `DocumentationPayload` (`backend/app/models/documentation.py`).

| Поле | Тип | Обязательность | Описание |
|---|---|---|---|
| `overview` | `DocumentationOverview` | обязательно | Обзор/принципы модуля (единый объект). |
| `forms` | array[`DocumentationForm`] | обязательно | Каталог форм. Порядок стабильный: файлы `content/documentation/forms/*.json` читаются по имени (лексикографически), порядок форм внутри каждого файла сохраняется. |

Ключевые разделы `overview` (по схеме `DocumentationOverview`):

| Поле | Тип / состав | Примечание |
|---|---|---|
| `schema_version` | `1` (literal) | Версия схемы контента. |
| `meta` | object | `title`, `subtitle`, `disclaimer`, `source_note`, `requires_verification`. |
| `classes` | array (3) | Классы документов `A`, `B`, `C`: `id`, `title`, `summary`, `automation`, `examples`. |
| `layers` | array (5) | Слои контура (`n` 1..5): `n`, `title`, `summary`, `points`, `requires_verification`. |
| `code_vs_model` | array (>= 1) | Задачи и выбор решения: `task`, `decision` (`code`/`model`/`hybrid`), `decision_label`, `reason`, `detail`. |
| `stack` | array (>= 1) | Кандидаты стека (не подключены): `name`, `category`, `size`, `role`, `note`, `license_status`, `tier`, `connected`. |
| `profiles` | array (3) | Профили развёртывания (`minimum`, `standard`, `extended`): `id`, `title`, `hardware`, `works`, `audience`. |
| `priorities` | array (10) | Приоритеты документов (`rank` 1..10): `rank`, `document`, `reason`. |
| `roadmap` | array (5) | Этапы внедрения: `stage`, `title`, `items`, `requires_verification`. |
| `roles` | array (5) | Роли и сценарии: `id`, `role`, `points`. |
| `risks` | array (>= 5) | Риски: `risk`, `essence`, `mitigation`. |
| `metrics` | object | `source_claims` (>= 4, элементы `{label, value, note}`) и `recommended` (>= 5 строк) для замера «до/после». |
| `faq` | array (>= 5) | Вопросы/ответы: `question`, `answer`. |
| `pipeline` | object | Демонстрационный конвейер «одна запись → формы»: `label`, `note`, `record` (>= 5 элементов `{name, value}`), `forms` (5 элементов `{code, title, fields, note}`). |

Поля элемента `forms[]` (`DocumentationForm`, точно по модели):

| Поле | Тип | Обязательность | Ограничения/заметки |
|---|---|---|---|
| `id` | string | обязательно | Латиница/цифры/дефис (`^[a-z0-9-]+$`), уникален по каталогу. |
| `code` | string | обязательно | Код/номер формы как в источнике (например `003/у`, `025-1/у`). |
| `title` | string | обязательно | Название формы. |
| `setting` | string (literal) | обязательно | `inpatient \| outpatient \| preventive \| children \| emergency \| primary_care \| statistics`. |
| `document_class` | string (literal) | обязательно | `A \| B \| C`. |
| `summary` | string | обязательно | Краткое описание назначения (1–2 предложения). |
| `automation` | array[string] | обязательно | 1–6 непустых строк: что автоматизируется. |
| `residual_human_work` | array[string] | обязательно | 1–6 непустых строк: что остаётся человеку (проверка/решение). |
| `sections` | array[`DocumentationSection`] | обязательно | Может быть пустым `[]`. Элемент: `title` (string), `fields` (непустой массив `DocumentationField`). |
| `sections[].fields[]` | object | при наличии раздела | `field`, `source`, `technique`, `human_role` — непустые строки. |
| `requires_verification` | boolean | обязательно | Строго `true` (учебный контент не помечается как проверенный). |
| `source_note` | string | обязательно | Пометка об источнике и необходимости проверки по первоисточнику. |

**Ошибки (явные):**

| Код | Условие | Тело (`detail`) |
|---:|---|---|
| 500 | контент не прошёл проверку (`DocumentationContentError` в загрузчике: структура/JSON/дубликат/схема) | `"Учебный контент модуля документации не прошёл проверку."` |

Детали ошибки (пути/фрагменты контента) клиенту не возвращаются.

**Примечания:**

- Контент читается из `content/documentation/` (`principles.json` + `forms/*.json`) и валидируется Pydantic-схемами при загрузке (`backend/app/services/documentation_store.py`).
- В demo-режиме фронтенда (`VITE_DEMO_MODE=true`) функция `getDocumentation()` не делает HTTP-запрос, а возвращает данные из локального `frontend/src/api/generated-documentation.json` (`frontend/src/api/demo.ts`, `frontend/src/api/client.ts`).

**Пример ответа 200 (фрагмент, структура реальная):**

```json
{
  "overview": {
    "schema_version": 1,
    "meta": {
      "title": "Автоматизация медицинской документации",
      "subtitle": "Учебный модуль: одна запись → много форм",
      "disclaimer": "Учебная симуляция. Не медицинское изделие... ТРЕБУЕТ ПРОВЕРКИ.",
      "source_note": "Составлено по входному учебному конспекту; не нормативный источник.",
      "requires_verification": true
    },
    "classes": [
      {
        "id": "A",
        "title": "Первичные события",
        "summary": "...",
        "automation": "...",
        "examples": ["003/у"]
      }
    ],
    "layers": [],
    "code_vs_model": [],
    "stack": [],
    "profiles": [],
    "priorities": [],
    "roadmap": [],
    "roles": [],
    "risks": [],
    "metrics": { "source_claims": [], "recommended": [] },
    "faq": [],
    "pipeline": {
      "label": "Одна учебная запись",
      "note": "Учебная схема. Все значения условные; ТРЕБУЕТ ПРОВЕРКИ.",
      "record": [],
      "forms": []
    }
  },
  "forms": [
    {
      "id": "form-003-u",
      "code": "003/у",
      "title": "Медицинская карта стационарного больного",
      "setting": "inpatient",
      "document_class": "A",
      "summary": "Краткое описание назначения формы (1–2 предложения).",
      "automation": ["ASR + LLM"],
      "residual_human_work": ["Проверка врачом", "Подпись УКЭП"],
      "sections": [
        {
          "title": "Название раздела",
          "fields": [
            {
              "field": "Название поля/блока",
              "source": "Откуда берётся значение",
              "technique": "Техника автоматизации",
              "human_role": "Что делает человек"
            }
          ]
        }
      ],
      "requires_verification": true,
      "source_note": "По данным входного учебного конспекта; номер, редакцию и требования проверить по первоисточнику."
    }
  ]
}
```

*Примечание:* пример сокращён; фактический ответ содержит полный `overview` (3 класса, 5 слоёв, 10 приоритетов, 5 этапов дорожной карты, 5 ролей, >= 5 рисков, метрики, FAQ, pipeline) и все формы каталога.

**curl:**

```bash
curl -s http://127.0.0.1:8000/api/documentation
```

---


## 7. Документы — рабочий стол (Слой 5)

Назначение: локальный учебный контур «файл или ручная запись -> разбор/проверка -> черновики 5 связанных форм -> правка/проверка человеком -> явное подтверждение специалистом -> печать/PDF (браузер) и экспорт HTML». Это учебный инструмент, не медицинское изделие и не автоподпись.

Аутентификация/доступ:
- Все endpoints `/api/documents/*` защищены router-level зависимостями `get_current_user` + `verify_csrf` (см. `backend/app/main.py`).
- Доступ к комплекту: владелец (`owner_id`) или `admin`. Чужой/несуществующий комплект возвращает `404` «Комплект документов не найден.» (без раскрытия существования).
- Audit (без содержимого документов/ПДн): `documents.create` (`meta={status, forms_count, source_kind}`), `documents.update` (`meta={status, version}`), `documents.approve` (`meta={status, forms_count}`).
- `GET /api/documentation` (раздел 6) остаётся публичным справочным endpoint.

Демо-режим (frontend, `VITE_DEMO_MODE=true`): backend не вызывается; функции `parseDocumentFile/listDocumentSets/getDocumentSet/createDocumentSet/updateDocumentSet/approveDocumentSet/exportDocumentSet` в `frontend/src/api/client.ts` переключаются на `frontend/src/api/documentDemo.ts` + `frontend/src/api/documentEngine.ts`; данные комплектов хранятся в localStorage браузера (`praktikum.documentSets.v1`); разбор поддерживает только TXT/MD/CSV/JSON; DOCX/PDF в demo недоступны (направление на режим ВМ/backend). Auth/CSRF в demo нет.

Чат-ассистент рабочего стола (`frontend/src/api/chatIntake.ts`, `frontend/src/pages/DocumentationChat.tsx`) — клиентский: новых эндпоинтов API нет. Разбор сообщения выполняется локально (детерминированные правила, без сети и без LLM) в demo и в режиме ВМ; при полной записи комплект создаётся тем же `POST /api/documents/sets` (в demo — запись в `localStorage`); `source_kind` — текущий рабочий источник ввода (`manual` или `upload` из файла, загруженного в текущей сессии). После открытия сохранённого комплекта рабочий источник для новой генерации сбрасывается в `manual` до новой загрузки файла; метаданные уже сохранённого комплекта не меняются (ADR-0014). Новых полей/эндпоинтов API нет. Сообщения чата не отправляются на backend и не сохраняются в БД; в комплект попадают только поля записи. Тексты и быстрые запросы — блок `chat` в `content/documentation/pipeline_rules.json` (синхронизируется в `frontend/src/api/generated-pipeline-rules.json`).

### Сводка

| Метод | Путь | Тело | Ответ | Назначение |
|---|---|---|---|---|
| POST | `/api/documents/parse` | multipart `file` | `DocumentParseResult` | Разобрать загруженный файл и предложить значения полей записи |
| POST | `/api/documents/sets` | `DocumentSetCreate` (JSON) | `DocumentSet` | Создать и сохранить комплект из 5 черновиков |
| GET | `/api/documents/sets` | - | `DocumentSetList {items: DocumentSetSummary[]}` | Список своих комплектов (`updated_at desc`) |
| GET | `/api/documents/sets/{set_id}` | - | `DocumentSet` | Получить комплект |
| PATCH | `/api/documents/sets/{set_id}` | `DocumentSetUpdate` (JSON) | `DocumentSet` | Сохранить правки форм/полей/отметок проверки |
| POST | `/api/documents/sets/{set_id}/approve` | `DocumentSetApprove` (JSON) | `DocumentSet` | Явное подтверждение специалистом (подпись человеком) |
| GET | `/api/documents/sets/{set_id}/export` | - | `text/html` | HTML для печати/«Сохранить как PDF» |

### Общие типы

`DocumentRecord` (ключи из `content/documentation/pipeline_rules.json` / `record_fields`): `event_date`, `patient_label`, `age`, `sex`, `event_type`, `vaccine_name`, `series`, `dose`, `specialist`. Обязательные: `event_date`, `patient_label`, `event_type`, `vaccine_name`, `specialist`. `event_type` ∈ {`Профилактическая прививка`, `Осмотр/наблюдение`}. `sex` ∈ {`""`, `женский`, `мужской`} (по правилам/коду; регистр приведён к `pipeline_rules.json`). `event_date` нормализуется в ISO (`YYYY-MM-DD`), допускаются вводы ISO/`DD.MM.YYYY`/`D.M.YYYY`/`DD/MM/YYYY`.

`DocumentSetStatus`: `draft` | `reviewed` | `approved`. `DocumentSourceKind`: `manual` | `upload`. `DocumentFieldStatus`: `filled` | `requires_verification`.

`DocumentDraftField`: `key`, `label`, `value`, `status`, `source_note`, `required`, `human_checked`, `comment`.
`DocumentDraftForm`: `id`, `code`, `title`, `note`, `reviewed`, `fields[]`.
`DocumentSetSummary`: `id`, `title`, `status`, `source_kind`, `source_filename`, `created_at`, `updated_at`, `approved_at`, `approved_by_name`, `forms_count`, `patient_label`, `event_date`.
`DocumentSet`: поля summary + `source_text`, `record`, `forms[]`, `approved_by_role`, `sign_comment`, `version`.

### POST /api/documents/parse

Разбор файла без сохранения комплекта. Тело: `multipart/form-data`, поле `file`.

Ответ 200 (`DocumentParseResult`): `filename`, `extension`, `text_length`, `extracted_text`, `truncated` (true если текст обрезан до 20000 символов), `suggested` (record-словарь), `matches[]` (`key,label,value,evidence`), `missing_required[]` (labels обязательных полей), `warnings[]`.

Ограничения/форматы: TXT/MD/CSV/JSON (UTF-8/CP1251), DOCX (stdlib zip+XML), PDF — best-effort текстовый слой (pypdf при наличии, иначе простая эвристика; без OCR). Лимиты: 1 МБ, 20000 символов. PDF — до 20 страниц; при усечении PDF добавляется предупреждение (ТРЕБУЕТ ПРОВЕРКИ). DOCX — ограничение распакованного XML; битый/неподдерживаемый DOCX, CSV или неожиданная ошибка разбора возвращают контролируемый `422` без содержимого файла. В demo-режиме загрузка декодируется так же: строгий UTF-8, затем windows-1251.

Ошибки: `400` (пустой файл), `401` (нет сессии), `403` (нет доступа/CSRF), `413` (файл > 1 МБ), `415` (неподдерживаемый формат), `422` (нечитаемый/битый DOCX/PDF/кодировка, ошибка извлечения).

Пример:

```bash
curl -s -X POST http://127.0.0.1:8000/api/documents/parse \
  -H "X-CSRF-Token: <csrf>" \
  -b cookies.txt \
  -F "file=@./record.txt;type=text/plain"
```

### POST /api/documents/sets

Создаёт комплект из 5 черновиков по правилам `pipeline_rules.json`, сохраняет в `document_sets`, статус `draft`, version `1`.

Тело (`DocumentSetCreate`): `title?` (пустая строка -> автозаголовок `Комплект от DD.MM.YYYY — <patient_label>`), `record` (DocumentRecordInput), `source_kind` (`manual|upload`), `source_filename?`, `source_text?` (для `manual` очищаются; для `upload` filename нормализуется до basename, source_text обрезается по лимиту).

Ответ 200: `DocumentSet`.

Ошибки: `401/403`, `422` (ошибка валидации payload/record; например невалидная дата, неизвестный `event_type/sex`, пустые обязательные поля).

Пример:

```bash
curl -s -X POST http://127.0.0.1:8000/api/documents/sets \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: <csrf>" \
  -b cookies.txt \
  -d "{\"title\":\"\",\"source_kind\":\"manual\",\"record\":{\"event_date\":\"2026-01-15\",\"patient_label\":\"учебный пациент-01\",\"age\":\"7 лет\",\"sex\":\"Мужской\",\"event_type\":\"Профилактическая прививка\",\"vaccine_name\":\"учебная вакцина А\",\"series\":\"АБ-001\",\"dose\":\"0.5 мл\",\"specialist\":\"врач (учебно)\"}}"
```

### GET /api/documents/sets

Возвращает список комплектов текущего пользователя (`owner_id = current user`), сортировка `updated_at desc, created_at desc`.

Ответ 200: `{"items": [DocumentSetSummary, ...]}`.

Ошибки: `401/403`.

### GET /api/documents/sets/{set_id}

Возвращает комплект. Доступ: владелец или admin.

Ответ 200: `DocumentSet`. Ошибки: `401/403`, `404` (`"Комплект документов не найден."` для чужого/несуществующего).

### PATCH /api/documents/sets/{set_id}

Сохраняет правки черновика. Для approved-комплекта изменения запрещены.

Тело (`DocumentSetUpdate`): `title?`, `forms?` (если передан — полный список форм в том же составе). `forms[]`: `{id, reviewed, fields:[{key, value, human_checked, comment}]}`. Состав/порядок форм и ключей полей должны совпадать с текущим комплектом (иначе `422`).

Поведение: обновляются `value/human_checked/comment/reviewed`; статус пересчитывается (`reviewed`, если все формы reviewed, иначе `draft`); `version` увеличивается на 1; `updated_at` обновляется. Запись выполняется условным `UPDATE` по текущей версии и статусу `!= approved` (защита от потерянных правок при гонке); при конфликте версии — `409` без записи в audit.

Ошибки: `401/403`, `404`, `409` (`"Комплект подписан специалистом; изменения запрещены."`; `"Комплект был изменён другой операцией. Обновите страницу и повторите попытку."`), `422` (пустой title, несовпадение состава форм/полей, дубли id/key, повреждённая структура комплекта).

### POST /api/documents/sets/{set_id}/approve

Явное подтверждение специалистом. Автоматическая подпись запрещена.

Тело (`DocumentSetApprove`): `confirm` (bool), `signer_name` (min 2), `signer_role` (min 2), `comment?`.

Проверки (ошибка `409`): `"Комплект уже подписан специалистом."`; `"Подтверждение специалиста обязательно: автоматическая подпись запрещена."` (`confirm != true`); `"Не все формы отмечены как проверенные специалистом."`; `"Есть поля «ТРЕБУЕТ ПРОВЕРКИ» без подтверждения специалистом."` (для полей с `status != filled`, включая `requires_verification`, или пустым `value` нужен `human_checked=true`); `"Для пустых полей укажите комментарий специалиста."` (пустое значение требует comment); `"Структура комплекта повреждена. Подписание невозможно."` (не-dict формы/поля, пустой список полей).

Успех: `status=approved`, `approved_at/by_name/by_role/sign_comment` заполнены, `version+1`, audit `documents.approve`. Подписание выполняется атомарным условным `UPDATE` (`status != approved` и текущая `version`); повторная/параллельная попытка возвращает `409` (`"Комплект уже подписан специалистом."` или конфликт версии) без дубля подписи и audit.

Ошибки: `400/422` (валидация тела), `401/403`, `404`, `409` (конфликт состояния/проверок).

Пример:

```bash
curl -s -X POST http://127.0.0.1:8000/api/documents/sets/<SET_ID>/approve \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: <csrf>" \
  -b cookies.txt \
  -d "{\"confirm\":true,\"signer_name\":\"Иванов И.И. (учебно)\",\"signer_role\":\"врач (учебная роль)\",\"comment\":\"Проверено в учебном контуре\"}"
```

### GET /api/documents/sets/{set_id}/export

Возвращает HTML-представление комплекта для печати/сохранения в PDF средствами браузера. Доступен владельцу/admin для любого статуса.

Ответ 200: `text/html; charset=utf-8`, `Content-Disposition: inline; filename="document-set-{id}.html"`. Содержит дисклеймер («Не медицинское изделие», «ТРЕБУЕТ ПРОВЕРКИ»), запись, источник (`Файл: …` / `Ручной ввод`), статус формы (проверена специалистом / не проверена), 5 форм, водяной знак статуса и блок подписи; пользовательские значения экранируются; таблицы с `table-layout: fixed` и переносами, A4 `@page`, `break-inside: avoid` для форм/подписи/строк.

Ошибки: `401/403`, `404`.

### Таблица БД и миграция

`document_sets` (ORM: `DocumentSetRow`, миграция `0002_document_sets`, `down_revision=0001_initial`): `id` (String(36), PK), `owner_id` (FK users.id, CASCADE), `title` (String(200)), `status` (String(20)), `source_kind` (String(20)), `source_filename` (String(255), nullable), `source_text` (Text, nullable), `record` (JSON), `forms` (JSON), `approved_at` (DateTime tz, nullable), `approved_by_user_id` (FK users.id, nullable), `approved_by_name` (String(200)), `approved_by_role` (String(100)), `sign_comment` (Text), `created_at/updated_at` (DateTime tz), `version` (Integer). Индексы: `ix_document_sets_owner_id`, `ix_document_sets_created_at`.

Ограничение совместимости: только JSON/String/DateTime(timezone=True), без PostgreSQL-специфичных типов (см. AGENTS.md).
## Что отдаёт `CasePublic`

`GET /api/cases/{case_id}` возвращает `CasePublic` (сборка в `backend/app/services/case_store.py::to_public()`), содержащий только:

- идентификатор и метаданные: `case_id`, `title`, `specialty`, `difficulty`, `duration_min`, `short_description`;
- `patient_card` в публичной форме `PatientCardPublic` (`name`, `age`, `sex`, `setting`, `complaint`, `vitals_on_arrival`);
- `learning_goals`;
- `actions` (действия, доступные студенту).

`GET /api/cases` возвращает ещё более узкий `CaseSummary` (без `patient_card`, `learning_goals`, `actions`).

### Какие поля скрыты и почему

Из внутренней модели `CaseDetail` **не попадают** в `CasePublic`:

| Скрытое поле | Причина сокрытия (по коду/назначению) |
|---|---|
| `fact_sheet` | Содержит факты/подсказки сценария (боль, анамнез, критические действия), которые студент не должен видеть заранее. |
| `checklist` | Содержит критерии оценивания, баллы и признак `critical` — раскрытие даёт ответный ключ. |
| `tutor_hints` | Подсказки преподавателя/сценария, не для студента. |
| `red_flags` | Триггеры/описания скрытых флагов; раскрытие облегчает прохождение и ломает учебную цель. |

Реализация защиты: `to_public()` собирает `CasePublic` явным перечислением разрешённых полей (allowlist), а не копированием полного объекта. Прямого endpoint, возвращающего `CaseDetail`, в API нет.

**Ограничение, видимое по коду:** хотя сами `red_flags` кейса не отдаются, события `red_flags_triggered` в `SessionState` содержат `description` сработавшего red flag. Это не часть `CasePublic`, но является раскрытием текста red flag через runtime-сессию.

---

## Сессии

### Жизненный цикл

1. **`POST /api/sessions/start`** — создаёт сессию по `case_id`.
   - Проверяет, что провайдер LLM сконфигурирован (`get_llm_provider`).
   - Загружает кейс; если не найден — 404.
   - Создаёт `session_id = uuid4()`, статус `briefing`, timestamps UTC.
   - Добавляет system-briefing и первое сообщение `patient`.
2. **`POST /api/sessions/{session_id}/message`** — ход студента текстом.
   - Только если сессия не в `debrief` (иначе 400).
   - `briefing` -> `active`.
   - Сообщение студента (role принудительно `student`, content strip) добавляется в историю.
   - Детектируются red flags по тексту (`source="student_message"`).
   - Вызывается `LLMProvider.generate(messages, context)`; ответ добавляется как `patient`.
3. **`POST /api/sessions/{session_id}/action`** — действие из кейса.
   - Только если сессия не в `debrief`.
   - `briefing` -> `active`.
   - `action_id` должен существовать в кейсе (иначе 400).
   - Действие логируется в `actions_taken` (без дубля по `action_id`), добавляется system-сообщение, детектируются red flags (`source="action"`).
4. **`POST /api/sessions/{session_id}/debrief`** — завершение и оценка.
   - Если не `debrief`: генерирует examiner-сообщение через provider, добавляет его, ставит `status="debrief"`.
   - Считает `ScoreReport` через `score_session(state, case)` и возвращает его.
5. **`GET /api/sessions/{session_id}`** — чтение текущего состояния в любой момент.

### Где хранится состояние

- В памяти процесса: `CaseEngine._sessions: dict[str, SessionRecord]` (`backend/app/services/case_engine.py`).
- Глобальный singleton: `get_engine()` возвращает один экземпляр `_engine`; `reset_engine()` пересоздаёт его (используется в тестах).
- Доступ к словарю защищён `threading.Lock` при чтении/создании записи; сама мутация полей записи после получения ссылки в коде не обёрнута тем же lock.

### Что теряется при перезапуске

- Все сессии, история сообщений, действия, red flags, статус — полностью теряются (нет БД/файлового/внешнего persistence для сессий).
- Кейсы при этом перечитываются из JSON (`case_store.load_cases()` кэшируется через `lru_cache`, кэш в памяти процесса).

### Отсутствие владельца/версии (фактические последствия)

- В `SessionStartRequest` нет `user_id`/owner; в `SessionState` нет owner/tenant.
- Нет `version`, `state_schema_version`, optimistic concurrency token.
- Нет проверки прав на доступ к `session_id`: любой клиент, знающий UUID, может читать/писать/завершать сессию.
- Нет TTL/очистки сессий.
- Нет audit log.

---

## Черновик и дисклеймер

### Как в `ScoreReport` выражается `draft` / `draft_notice`

- `ScoreReport.draft: bool = True` — дефолт схемы (`schemas.py`) и явно передаётся в `score_session()`.
- `ScoreReport.draft_notice: str = "Черновик: требует проверки преподавателем."` — дефолт схемы и явно передаётся в `score_session()`.
- `summary` также содержит текст о проверке преподавателем:
  - при пропущенных критических: `"Черновой результат: ... Есть пропущенные критические действия: ... Требуется разбор с преподавателем."`
  - иначе: `"Черновой результат: ... Критические действия по логам отмечены. Требуется проверка преподавателем."`

### Что ИИ не выставляет итоговую оценку

- Отчёт помечен как черновик (`draft=true`, `draft_notice`).
- Автоматического утверждения/финальной оценки/зачёта в коде нет.
- Экзаменационное сообщение от LLM формулируется как `"Разбор сессии (учебный режим). ..."` (engine), а `ScoreReport` — это детерминированный подсчёт по правилам `scoring.py` на основе логов сессии; итоговое решение остаётся за преподавателем (это отражено в тексте notice/summary).

### Связанные дисклеймеры

- Briefing в сессии содержит: `"Режим: учебная симуляция, не для реальной клинической практики."`
- Vision endpoint возвращает `disclaimer="Пояснение ИИ. Не диагноз. Решение принимает специалист."` и флаги `provisional=true`, `requires_verification=true`.

---

## Ограничения текущей версии

- **Нет auth/RBAC/ownership:** все endpoint'ы анонимны; ресурсная область не проверяется.
- **Нет rate limit / anti-abuse:** в коде не реализовано.
- **Формат ошибок:** только FastAPI default `{"detail": ...}` (строка, объект или список ошибок валидации). Коды `401/403/409/429/503` backend явно не возвращает.
- **Сессии в памяти:** потеря при перезапуске; нет TTL/cleanup; нет версионирования состояния; возможны гонки при параллельных запросах к одной сессии (мутация record вне lock).
- **Scoring детерминированный по подстрокам:** keyword-matching (`substring in`) по объединённому тексту сообщений студента; нет evidence-ссылок на конкретные сообщения/действия; возможны false positive/false negative.
- **Vision — только mock:** `get_vision_provider()` принимает только `mock`; реальный VQA не подключён. Ответ не анализирует пиксели.
- **LLM — только mock:** `get_llm_provider()` принимает только `mock`.
- **Health:** проверяет БД минимальным запросом и разрешение провайдеров; при недоступности возвращает `200` со статусом `degraded` и полями статуса компонентов. Глубоких проверок очередей/внешних зависимостей нет.
- **CORS:** один origin из настройки `frontend_origin` (по умолчанию `http://localhost:5173`).
- **Нет audit log / request_id / API versioning (`/v1`)**.
- **`/api/health` без response_model** (контракт задаётся только кодом handler'а).

---

## Расхождения с целевым API из ТЗ

Ниже — расхождения фактического кода с целевым/ранее документированным контрактом (`docs/api.md` до перезаписи, требования AGENTS/TЗ, отражённые в `docs/audit/API_INVENTORY.md`).

| Требование / целевой контракт | Текущее состояние (факт) |
|---|---|
| Единый envelope ошибок `{error:{code,message,details}}` | FastAPI default `{"detail": ...}`; кастомных handler'ов нет. |
| `POST /api/sessions` (создание сессии) | Фактически `POST /api/sessions/start` с телом `{case_id}`. |
| `POST /api/sessions/{id}/turn` с `type=message|action` | Фактически два endpoint'а: `/message` (`ChatMessage`) и `/action` (`ActionRequest`). |
| `POST /api/sessions/{id}/complete` + `GET /api/sessions/{id}/debrief` | Фактически завершение и выдача отчёта совмещены в `POST /api/sessions/{id}/debrief` (возвращает `ScoreReport`, не `debrief_id`). |
| Модель сессии с `user_id/mode/state.turn_index/revealed_fact_ids/...` | Фактически `SessionState`: `session_id, case_id, status, started_at, updated_at, messages, actions_taken, red_flags_triggered, available_actions, vitals`. |
| `CasePublic/Case` с `briefing/patient/vitals/disclaimer` как в старом docs | Фактически `CasePublic` содержит `patient_card(PatientCardPublic)`, `learning_goals`, `actions`; нет `briefing/patient/vitals` верхнего уровня. |
| `/api/health` с `app_env/version/timestamp/components` | Фактически `status/service/llm_provider/vision_provider/models_count/mode/edition/clinic_enabled`. |
| `/api/models` как каталог с `integrated_mock/candidate/planned` и полями snake_case из ТЗ | Структура `ModelInfo` совпадает по смыслу с кодом, но набор полей/значений отличается от старого docs (например `modality` literal, `deployment` literal, `source_url` nullable). |
| Auth/RBAC/resource scope на защищённых endpoint'ах | Отсутствует полностью. |
| Владелец/версия/схема состояния сессии | Нет `owner/user_id`, `version`, `state_schema_version`, audit. |
| ScoreReport с evidence/привязкой к событиям | `ScoreItem` содержит только `criterion/max_points/points/passed/comment`; evidence нет. |
| Ошибки 401/403 по контракту | Используются: 401 (нет сессии), 403 (нет прав или CSRF), 404 (объект недоступен), 400/409/413/415/422/500 по ситуации. |

---

## Примеры curl (локальный запуск)

Базовый URL: `http://127.0.0.1:8000`

```bash
# Health
curl -s http://127.0.0.1:8000/api/health

# Список кейсов
curl -s http://127.0.0.1:8000/api/cases

# Публичная карточка кейса
curl -s http://127.0.0.1:8000/api/cases/nursing-chest-pain-01

# Старт сессии
curl -s -X POST http://127.0.0.1:8000/api/sessions/start \
  -H "Content-Type: application/json" \
  -d '{"case_id":"nursing-chest-pain-01"}'

# Получить состояние сессии (подставить SESSION_ID)
curl -s http://127.0.0.1:8000/api/sessions/<SESSION_ID>

# Отправить сообщение студента
curl -s -X POST http://127.0.0.1:8000/api/sessions/<SESSION_ID>/message \
  -H "Content-Type: application/json" \
  -d '{"role":"student","content":"Здравствуйте, где именно болит и как давно?"}'

# Зафиксировать действие
curl -s -X POST http://127.0.0.1:8000/api/sessions/<SESSION_ID>/action \
  -H "Content-Type: application/json" \
  -d '{"action_id":"measure_vitals","note":"Проверяю давление и сатурацию"}'

# Завершить сессию и получить черновой разбор
curl -s -X POST http://127.0.0.1:8000/api/sessions/<SESSION_ID>/debrief

# Реестр моделей
curl -s http://127.0.0.1:8000/api/models

# Vision-анализ (multipart/form-data)
curl -s -X POST http://127.0.0.1:8000/api/vision/analyze \
  -F "file=@./sample.jpg;type=image/jpeg" \
  -F "question=Есть ли признаки тревоги на изображении?"
```
