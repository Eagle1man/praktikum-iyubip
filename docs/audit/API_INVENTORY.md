# API Inventory (T0.0)

> **Исторический срез T0.0 (2026-12-09). Не источник текущей истины.** После этого среза внедрены auth/RBAC/CSRF, персистентность, `/api/documents/*`, `/api/documentation`, health-поля `llm_status/vision_status/database` и др. Актуальное состояние см. `docs/architecture.md`, `docs/api.md`, `docs/P1_STATUS.md`.

**Статус:** фактическая инвентаризация (as-is)  
**Дата:** 2026-12-09  
**Основание ТЗ:** `C:\Users\diorl\AppData\Local\Temp\opencode\uploads\8c8b0e2b-765c-45e8-9849-c5c52babc33f\AGENTS (1).md` (разделы 0, 2.2, 4, 14.2)  
**Область аудита:** `backend/app/main.py`, `backend/app/api/*.py`, `backend/app/models/schemas.py`, `backend/app/services/case_engine.py`, `backend/app/services/scoring.py`, `backend/app/providers/*.py`, `frontend/src/api/client.ts`, `frontend/src/types.ts`, `docs/api.md`

Примечание: изменения в код не вносились; сборки/тесты не запускались. Инвентаризация основана на чтении исходников.

---

## 1. Маршруты (фактические)

Регистрация роутеров: `backend/app/main.py` (`create_app`, префикс `/api`, теги `health/cases/sessions/models/vision`; CORS: `allow_origins=[settings.frontend_origin]` из `backend/app/config.py`, `allow_credentials=True`, `allow_methods=["*"]`, `allow_headers=["*"]`).

| Метод | Путь | Тег | Request DTO / вход | Response DTO / выход | Фактические ошибки/коды | Публичность (as-is) |
|---|---|---|---|---|---|---|
| GET | `/api/health` | health | нет | `dict[str, object]` (не Pydantic response_model). Поля: `status`, `service`, `llm_provider`, `vision_provider`, `models_count`, `mode`, `edition`, `clinic_enabled` (`backend/app/api/health.py`) | Ошибок/валидации нет; всегда 200 при успешном вызове фабрик провайдеров. При невалидном `llm_provider`/`vision_provider` исключение из фабрики всплывёт как 500 (FastAPI default), но штатный путь — mock. | Анонимный (нет auth dependency) |
| GET | `/api/cases` | cases | нет | `list[CaseSummary]` (`response_model=list[CaseSummary]`, `backend/app/api/cases.py`) | Явных `HTTPException` нет; 200 + `[]` при пустом каталоге (`case_store.list_cases`). | Анонимный |
| GET | `/api/cases/{case_id}` | cases | path `case_id: str` | `CasePublic` (`response_model=CasePublic`) | `404` если кейс не найден: `HTTPException(status_code=404, detail=f"Кейс {case_id!r} не найден")`. Формат тела — FastAPI default `{"detail": ...}`. | Анонимный |
| POST | `/api/sessions/start` | sessions | `SessionStartRequest` (JSON body) | `SessionState` (`response_model=SessionState`, `backend/app/api/sessions.py`) | `404` если `case_id` не найден: ловит `ValueError` из `engine.start_session` -> `HTTPException(404, detail=str(exc))`. `422` — стандартная валидация Pydantic/FastAPI (неявно). | Анонимный |
| GET | `/api/sessions/{session_id}` | sessions | path `session_id: str` | `SessionState` | `404` если сессия не найдена: ловит `KeyError` -> `HTTPException(404, detail=str(exc))`. | Анонимный |
| POST | `/api/sessions/{session_id}/message` | sessions | path `session_id`, body `ChatMessage` | `SessionState` | `404` при неизвестной сессии (`KeyError`); `400` при бизнес-ошибке (`ValueError`, напр. сессия в debrief: "Сессия уже завершена, отправка сообщений невозможна"). `422` при невалидном теле (pydantic). | Анонимный |
| POST | `/api/sessions/{session_id}/action` | sessions | path `session_id`, body `ActionRequest` | `SessionState` | `404` при неизвестной сессии (`KeyError`); `400` при бизнес-ошибке (`ValueError`: сессия завершена / действие не найдено в кейсе). `422` при невалидном теле. | Анонимный |
| POST | `/api/sessions/{session_id}/debrief` | sessions | path `session_id` | `ScoreReport` (`response_model=ScoreReport`) | `404` при неизвестной сессии (`KeyError`); `400` при `ValueError` из engine; `500` если кейс сессии не найден в store (`HTTPException(500, detail="Кейс сессии не найден")`). | Анонимный |
| GET | `/api/models` | models | нет | `list[ModelInfo]` | Явных ошибок нет; 200. | Анонимный |
| POST | `/api/vision/analyze` | vision | `multipart/form-data`: `file` (UploadFile, required), `question` (Form str, required) | `VisionResult` (`response_model=VisionResult`, `backend/app/api/vision.py`) | `415` неподдерживаемый MIME (`image/jpeg|png|webp`); `422` пустой вопрос / вопрос длиннее 500 символов; `400` пустой файл; `413` файл больше 5 МБ (`MAX_IMAGE_BYTES=5*1024*1024`, проверка чтением `MAX_IMAGE_BYTES+1`). `422` также от FastAPI при отсутствии обязательных полей формы. | Анонимный |

**Итого эндпоинтов:** 9 (3 GET + 4 POST + 1 GET + 1 POST в доменах health/cases/sessions/models/vision).

**Глобальные свойства (as-is):**
- Формат ошибок: FastAPI default (`{"detail": ...}`), не единый envelope `{error:{code,message,details}}` из `docs/api.md` (раздел «Общие принципы/Формат ошибок»). Кастомных exception handler'ов в `main.py` нет.
- Аутентификация/авторизация: отсутствует полностью (нет middleware/dependency/security scheme). Любой клиент с доступом к origin может вызвать любой endpoint.
- Версионирование API: отсутствует (нет `/v1`, только `/api`).
- Rate limiting / request_id / audit: отсутствуют.

---

## 2. DTO (Pydantic, `backend/app/models/schemas.py`)

### 2.1. Перечень моделей и поля

| Модель | Поля (тип, обязательность/дефолт) |
|---|---|
| `ChatMessage` | `role: Literal["student","patient","tutor","system","examiner"]` (req); `content: str` (req, `min_length=1`) |
| `CaseSummary` | `case_id: str` (req); `title: str`; `specialty: str`; `difficulty: str`; `duration_min: int`; `short_description: str` |
| `CaseAction` | `action_id: str`; `label: str`; `description: str` |
| `CaseChecklistItem` | `id: str`; `criterion: str`; `max_points: int` (`ge=1`); `critical: bool = False` |
| `CaseRedFlag` | `id: str`; `trigger: str`; `description: str` |
| `CaseDetail` (extends `CaseSummary`) | наследует поля `CaseSummary` + `patient_card: dict[str, object]`; `learning_goals: list[str]`; `fact_sheet: dict[str, object]`; `red_flags: list[CaseRedFlag]`; `checklist: list[CaseChecklistItem]`; `actions: list[CaseAction]`; `tutor_hints: list[str]` |
| `PatientCardPublic` | `name: str`; `age: int | str`; `sex: str`; `setting: str`; `complaint: str`; `vitals_on_arrival: dict[str, str] = {}` |
| `CasePublic` | `case_id`, `title`, `specialty`, `difficulty`, `duration_min`, `short_description` (str/int, req); `patient_card: PatientCardPublic`; `learning_goals: list[str]`; `actions: list[CaseAction]` |
| `SessionStartRequest` | `case_id: str` (req) |
| `ActionRequest` | `action_id: str` (req); `note: str | None = None` |
| `SessionActionLog` | `action_id: str`; `label: str`; `performed_at: datetime`; `note: str | None = None` |
| `RedFlagEvent` | `flag_id: str`; `description: str`; `detected_at: datetime`; `source: str` |
| `SessionState` | `session_id: str`; `case_id: str`; `status: Literal["briefing","active","debrief"]`; `started_at: datetime`; `updated_at: datetime`; `messages: list[ChatMessage]`; `actions_taken: list[SessionActionLog]`; `red_flags_triggered: list[RedFlagEvent]`; `available_actions: list[CaseAction] = []`; `vitals: dict[str, str] = {}` |
| `ScoreItem` | `criterion: str`; `max_points: int`; `points: int`; `passed: bool`; `comment: str` |
| `ScoreReport` | `session_id: str`; `case_id: str`; `total_points: int`; `max_points: int`; `items: list[ScoreItem]`; `summary: str`; `draft: bool = True`; `draft_notice: str = "Черновик: требует проверки преподавателем."`; `generated_at: datetime = now(UTC)` (default_factory) |
| `ModelInfo` | `id,name,vendor,role,description_ru,limitations_ru,license_note: str`; `modality: Literal[text,vision,embedding,asr,tts]`; `deployment: Literal[server,edge,cpu,device]`; `local: bool`; `status: Literal[integrated_mock,candidate,planned]`; `source_url: str | None = None` |
| `VisionResult` | `provider: str`; `model: str`; `answer: str`; `provisional: bool = True`; `requires_verification: bool = True`; `disclaimer: str = "Предварительный ответ ИИ. Требует проверки специалистом."`; `limitations: list[str] = []` |
| `VisionAnswer` (provider DTO, `providers/vision_base.py`) | `answer: str`; `model: str`; `limitations: list[str] = []` (не API response, внутренний контракт провайдера) |

### 2.2. Скрытые/чувствительные поля кейса (не должны попадать клиенту)

| Поле `CaseDetail` | Статус в API | Как реализовано |
|---|---|---|
| `fact_sheet` | Не отдаётся | `CasePublic` не содержит поле; преобразование через `case_store.to_public()` (`backend/app/services/case_store.py`) — allowlist-сборка `CasePublic(...)` явным перечислением полей. |
| `checklist` | Не отдаётся | Аналогично, отсутствует в `CasePublic`. |
| `tutor_hints` | Не отдаётся | Аналогично. |
| `red_flags` (скрытые триггеры/описания) | Не отдаются напрямую | Отсутствуют в `CasePublic`. Но **факт срабатывания** отдаётся в `SessionState.red_flags_triggered: list[RedFlagEvent]` (содержит `flag_id`, `description`, `detected_at`, `source`) — см. риск в п.9. |
| `patient_card` (полный) | Отдаётся частично | `CasePublic.patient_card: PatientCardPublic` (только `name, age, sex, setting, complaint, vitals_on_arrival`); исходный `CaseDetail.patient_card` — `dict[str, object]` (может содержать лишнее, но публичная модель ограничена полями). |

Дополнительно: `GET /api/cases/{case_id}` возвращает `get_public_case()` (явный public DTO). `list_cases()` возвращает `CaseSummary` (без чувствительных полей). Прямого endpoint, возвращающего `CaseDetail`, нет.

---

## 3. Сессии (жизненный цикл)

Источник: `backend/app/services/case_engine.py`, `backend/app/api/sessions.py`.

### 3.1. Жизненный цикл
1. **start** (`POST /api/sessions/start`): создаёт `SessionRecord` в памяти, `status="briefing"`, генерирует `session_id=uuid4()`, добавляет 2 сообщения (`system` — briefing с vitals/целями/дисклеймером обучения, `patient` — фиксированная жалоба). Возвращает `SessionState`.
2. **message** (`POST /api/sessions/{session_id}/message`): запрещено если `status=="debrief"` (400). Если `briefing` -> переводит в `active`. Добавляет сообщение студента, детектит red flags по тексту, вызывает `provider.generate(messages, context)`, добавляет ответ `patient`, обновляет `updated_at`.
3. **action** (`POST /api/sessions/{session_id}/action`): запрещено если `debrief` (400). Если `briefing` -> `active`. Проверяет, что `action_id` есть в `case.actions` (иначе 400). Дедупликация: действие с тем же `action_id` повторно не добавляется в `actions_taken`, но системное сообщение и детект red flags всё равно выполняются. Добавляет `system`-сообщение о действии.
4. **debrief** (`POST /api/sessions/{session_id}/debrief`): если статус не `debrief`, вызывает `provider.generate` с `role="examiner"`, добавляет сообщение `examiner`, ставит `status="debrief"`, обновляет `updated_at`; затем считает `score_session(state, case)` и возвращает `ScoreReport`. Повторный вызов на уже завершённой сессии: не генерирует повторно summary, но пересчитывает score по текущему состоянию (идемпотентность частичная).
5. **get** (`GET /api/sessions/{session_id}`): отдаёт текущее состояние.

### 3.2. Хранение состояния
- In-memory singleton: `CaseEngine._sessions: dict[str, SessionRecord]` + `threading.Lock` (`get_engine()` возвращает глобальный `_engine`; `reset_engine()` пересоздаёт). Файл: `case_engine.py`.
- Персистентного хранилища сессий/БД нет (БД в проекте есть на уровне моделей/репозиториев, но session engine её не использует).

### 3.3. Перезапуск / устойчивость
- При перезапуске процесса все сессии теряются (память процесса).
- `reset_engine()` используется для тестов (сбрасывает singleton).

### 3.4. Владелец / версия / конкурентность
- **Владелец (user_id/tenant)**: отсутствует. `SessionStartRequest` содержит только `case_id`. `SessionState` не содержит owner/user.
- **Версия/optimistic concurrency**: отсутствует (`version`/`state_schema_version`/token нет; есть только `updated_at`).
- **Конкурентность**: есть `threading.Lock` на чтение/запись словаря сессий (`_get_record`, `start_session`); но сама мутация записи (append messages/actions, смена статуса) выполняется вне lock после получения ссылки на record -> при параллельных запросах к одной сессии возможны гонки (lost update/дубли сообщений/неконсистентный статус).
- **TTL/cleanup**: отсутствует.

### 3.5. Доступ к сессии
- Любой, кто знает `session_id` (UUID), может читать/писать/завершать сессию. Проверки владения нет.

---

## 4. Скоринг (`backend/app/services/scoring.py`)

### 4.1. Формирование `ScoreReport`
- Вход: `SessionState`, `CaseDetail` (полный кейс из store).
- Для каждого `CaseChecklistItem` из `case.checklist` вычисляется `ScoreItem`:
  - `action_ok`: любой `action_id` из `_ACTION_RULES[criterion.id]` присутствует в `state.actions_taken`.
  - `keyword_ok`: любое ключевое слово из `_KEYWORD_RULES[criterion.id]` найдено в объединённом тексте сообщений студента (`role=="student"`, lowercased, `substring in`).
  - `passed = action_ok or keyword_ok`.
  - Баллы: если `passed and action_ok and keyword_ok` -> `max_points`; если `passed` но только один сигнал -> `max(1, max_points-1)` при `max_points>1`, иначе `1`; если не passed -> `0`.
  - `comment` — фиксированный русский текст по одному из 3 исходов.
- `total_points/max_points` суммируются; `percent = round((total/max_total)*100)` (0 при `max_total==0`).
- `critical_missed`: критерии, где `critical==true` и `passed==false` (сверка через `zip(items, case.checklist, strict=True)`).
- `summary`: две ветки (есть/нет критических пропусков) с числовым итогом и дисклеймером проверки преподавателем.
- `draft=True`, `draft_notice="Черновик: требует проверки преподавателем."`, `generated_at=now(UTC)` (дефолты модели; в коде также передаются явно).

### 4.2. Поля draft / notice
- `ScoreReport.draft: bool = True` (дефолт в схеме и явно задаётся в `score_session`).
- `ScoreReport.draft_notice: str = "Черновик: требует проверки преподавателем."` (дефолт и явно задаётся).

### 4.3. Правила
- `_ACTION_RULES` (8 критериев): `c_abc->[assess_abc]`, `c_vitals->[measure_vitals]`, `c_pain->[pain_assessment]`, `c_ecg->[obtain_ecg]`, `c_doctor->[call_doctor]`, `c_oxygen_position->[oxygen_position]`, `c_history->[take_history]`, `c_communication->[calm_patient]`.
- `_KEYWORD_RULES` (8 критериев): словари ключевых подстрок по тем же id (например `c_vitals` включает `давлен`, `пульс`, `сатурац`, `spo2`, `ад`, `чдд`, `витальн`; `c_doctor` включает `врач`, `вызов`, `сообщ`, `позвон`, `sbar` и т.д.).

### 4.4. Где возможны ложные срабатывания / ограничения
- Подстрочный матч (`keyword in student_text`) без границ слов/морфологии: возможны ложные positives (напр. короткие токены/совпадения внутри других слов) и false negatives (другая форма слова не в списке).
- Текст студента агрегируется одной строкой за всю сессию — нет привязки к ходу/контексту, нет доказательства конкретной цитатой (в `ScoreItem` нет `evidence`, только `comment`).
- Любое совпадение action OR keyword засчитывает критерий (даже без clinically meaningful контекста).
- Дедупликация действий в сессии по `action_id` есть, но scoring смотрит только на факт наличия.
- Нет штрафов за опасные действия, нет учёта порядка/времени, нет привязки к red flags/витальным/исходу.
- `ScoreReport` не содержит ссылок на события/сообщения (нет трассируемости evidence -> message/action).
- Повторный debrief пересчитывает отчёт, но не сохраняет/не версионирует его; история отчётов отсутствует.

---

## 5. Vision (`backend/app/api/vision.py`, `backend/app/providers/vision_*`)

### 5.1. Контракт
- Endpoint: `POST /api/vision/analyze`, multipart/form-data.
- Вход: `file` (UploadFile, required), `question` (Form str, required).
- Выход: `VisionResult` (`provider`, `model`, `answer`, `provisional=true`, `requires_verification=true`, `disclaimer`, `limitations`).
- Обработка: читает файл в память (`await file.read(MAX_IMAGE_BYTES+1)`), вызывает `provider.answer_about_image(image, mime_type, question, context={"source":"vision_api"})`, маппит `VisionAnswer` в `VisionResult`.

### 5.2. Ограничения / валидация (фактические)
- Разрешённые MIME: `image/jpeg`, `image/png`, `image/webp` (`ALLOWED_IMAGE_TYPES`), иначе `415`.
- Пустой вопрос после `strip()` -> `422`; длина > 500 символов (`MAX_QUESTION_LENGTH`) -> `422`.
- Пустой файл -> `400`.
- Размер файла > 5 МБ (`MAX_IMAGE_BYTES = 5*1024*1024`) -> `413`.
- Изображение не сохраняется на диск и не логируется содержимым (передаётся только в provider).

### 5.3. `provisional` / `requires_verification`
- Жёстко выставляются в API-ответе: `VisionResult` формируется с дефолтами модели (`provisional=True`, `requires_verification=True`, `disclaimer="Предварительный ответ ИИ. Требует проверки специалистом."`) — см. `schemas.py` и возврат в `vision.py`.
- Провайдер (`VisionAnswer`) не управляет этими флагами; API не берёт их от провайдера.
- Mock-провайдер (`vision_mock.py`) всегда возвращает шаблонный текст с пометкой `[Учебный mock-ответ, не диагноз]` и фиксированный список `limitations` (3 пункта), `model="vision-mock"`.

### 5.4. Провайдеры vision
- Фабрика `get_vision_provider` (`providers/vision_factory.py`): принимает только `vision_provider=="mock"`, иначе `ValueError`.
- Реальный провайдер отсутствует (только mock).

---

## 6. Модели / health

### 6.1. `GET /api/health`
- Реализация: `backend/app/api/health.py`.
- Возвращает plain dict (не schema): `status="ok"` (константа), `service="praktikum-backend"`, `llm_provider=provider.name`, `vision_provider=vision.name`, `models_count=len(MODEL_REGISTRY)`, `mode=settings.llm_provider`, `edition=settings.app_edition`, `clinic_enabled=settings.clinic_feature_enabled`.
- Фактически проверяет только то, что фабрики провайдеров отрабатывают; БД/хранилище/очереди/внешние зависимости не проверяются. Поля `degraded/error/components/timestamp/version` из `docs/api.md` отсутствуют.

### 6.2. `GET /api/models`
- Реализация: `backend/app/api/models.py` -> `services/model_registry.list_models()`.
- Возвращает статический `MODEL_REGISTRY` (список `ModelInfo`, 9 записей) из `backend/app/services/model_registry.py`.
- Статусы в реестре: `candidate` (7), `planned` (2: faster-whisper, silero-tts), `integrated_mock` (1: vision-mock). Поле `status` — информативный каталог, не health-check реальной доступности.

### 6.3. Конфигурация (фактическая)
- `backend/app/config.py`: `app_name`, `llm_provider` (default `mock`), `vision_provider` (default `mock`), `frontend_origin` (`http://localhost:5173`), `debug` (False), `app_edition` (`campus`), `clinic_feature_enabled` (False). Источник: env/`.env` (`extra="ignore"`, pydantic-settings).

---

## 7. Auth / RBAC (фактическое состояние)

- **Auth:** отсутствует. Нет endpoint'ов login/logout/refresh/me, нет токенов/сессий пользователя, нет паролей/identity-модели.
- **RBAC:** отсутствует. Нет ролей, зависимостей проверки доступа, scope/ownership проверок.
- **Сессии симулятора:** не привязаны к пользователю (см. п.3.4).
- **CORS:** ограничен `frontend_origin` из настроек (по умолчанию один origin), но это не auth.

### Эндпоинты, которые станут защищёнными по ТЗ (минимум)

Основание: AGENTS.md §0.4 (запрет раскрывать скрытые поля/ответы/ключи; audit; offline/безопасность), §4.1 (скрытые поля кейса только backend), §4.2 (ScoreReport не авто-оценка), §6.2 (RBAC+resource scope на backend), §6.3 (audit log), §6.4 (персональные данные), §14.2 (contract/security tests на auth/RBAC/resource scope).

| Endpoint (as-is) | Целевой доступ по ТЗ | Необходимые проверки при появлении auth |
|---|---|---|
| `GET /api/health` | Публичный/технический (допустимо ограничить детализацию) | Не раскрывать внутренние детали вне доверенной зоны; rate limit. |
| `GET /api/models` | Аутентифицированный пользователь (минимум) / публичный каталог без чувствительных данных | AuthN; при появлении админ-метаданных — RBAC. |
| `GET /api/cases` | Аутентифицированный студент/преподаватель/admin в своём scope | AuthN + RBAC + resource scope (назначенные кейсы/курс/группа). |
| `GET /api/cases/{case_id}` | Аутентифицированный, только назначенный/доступный кейс | AuthN + RBAC + scope (assignment/enrollment); запрет доступа по чужому ID. |
| `POST /api/sessions/start` | Аутентифицированный студент (или разрешённая роль) | AuthN + RBAC; проверка доступа к `case_id`; привязка owner=user_id из principal (не из body). |
| `GET /api/sessions/{session_id}` | Только владелец сессии / преподаватель курса / admin по scope | AuthN + ownership/resource-scope check; 404/403 без утечки существования по политике. |
| `POST /api/sessions/{session_id}/message` | Только владелец активной сессии (студент) | AuthN + ownership + проверка статуса/версии; audit. |
| `POST /api/sessions/{session_id}/action` | Только владелец активной сессии | AuthN + ownership + проверка статуса/версии; audit. |
| `POST /api/sessions/{session_id}/debrief` | Владелец сессии; чтение отчёта — владелец/преподаватель/admin по scope | AuthN + ownership/scope; фиксация автора/события в audit. |
| `POST /api/vision/analyze` | Аутентифицированный пользователь с разрешённой ролью/фичей | AuthN + RBAC + feature flag; лимиты размера/частоты; audit без содержимого изображения. |

Будущие endpoint'ы по ТЗ (отсутствуют сейчас, но потребуют защиты): auth (`/api/auth/*`), teacher/admin/case-management, exercises (в т.ч. скрытый answer key), library/RAG/agent, pharma/icd/atlas, voice, attribution, export — все под AuthN+RBAC+resource scope + audit (AGENTS.md §6.2-6.4, §4.1/4.5, §14.2).

---

## 8. Frontend-клиент (соответствие фактическому API)

Источник: `frontend/src/api/client.ts`, `frontend/src/types.ts`.

| Frontend вызов | Фактический backend endpoint | Соответствие |
|---|---|---|
| `getHealth()` -> `GET /health` | `GET /api/health` | Совпадает по пути/методу. Тип `HealthStatus` в TS шире/опциональнее фактического ответа (`vision_provider/models_count/edition/clinic_enabled` optional) — совместимо. |
| `listCases()` -> `GET /cases` | `GET /api/cases` | Совпадает. `CaseSummary` совпадает по полям. |
| `getCase()` -> `GET /cases/{id}` | `GET /api/cases/{case_id}` | Совпадает. |
| `startSession()` -> `POST /sessions/start` body `{case_id}` | `POST /api/sessions/start`, `SessionStartRequest.case_id` | Совпадает. |
| `getSession()` -> `GET /sessions/{id}` | `GET /api/sessions/{session_id}` | Совпадает. |
| `sendMessage()` -> `POST /sessions/{id}/message` body `{role:"student", content:text}` | `POST .../message`, `ChatMessage` | Совпадает по форме. Backend принимает любой `role` из Literal (включая student) — клиент шлёт `student`, ок. |
| `sendAction()` -> `POST /sessions/{id}/action` body `{action_id, note: note??null}` | `POST .../action`, `ActionRequest` | Совпадает. |
| `getDebrief()` -> `POST /sessions/{id}/debrief` | `POST .../debrief` | Совпадает. |
| `getModels()` -> `GET /models` | `GET /api/models` | Совпадает. |
| `analyzeImage()` -> `POST /vision/analyze` multipart `file`, `question` | `POST /api/vision/analyze` | Совпадает по именам полей и transport. |

### Расхождения/заметки frontend <-> backend
1. **Обработка ошибок:** клиент (`parseErrorPayload`) ожидает FastAPI-style `detail` (string/array) и опционально `request_id/message/error`; backend реально отдаёт только `{"detail": ...}`. Клиент также содержит маппинг на 401/403/429, но backend эти статусы не генерирует.
2. **ScoreItem.evidence:** в TS есть `evidence?: string` (комментарий «если backend отдаст»), в backend `ScoreItem` поля `evidence` нет. Несовместимость в одну сторону безопасна (optional), но evidence фактически не поставляется.
3. **CasePublic.patient_card:** TS — `Record<string, unknown>`, backend — типизированный `PatientCardPublic`. Совместимо, но TS теряет типобезопасность.
4. **SessionState.vitals/available_actions:** TS optional, backend всегда заполняет (`available_actions=[]` default, но engine задаёт; `vitals={}` default). Совместимо.
5. **Demo mode:** клиент поддерживает `VITE_DEMO_MODE` и полностью обходит backend через `src/api/demo.ts` (не сверялся с backend-контрактом в этом аудите, но переключатель есть).
6. **Нет auth-артефактов:** ни токена, ни refresh, ни 401-interceptor с редиректом на login, ни user context.

---

## 9. Расхождения с контрактами ТЗ / целевым требованиям

| Требование ТЗ / ожидание | Текущее состояние (факт) | Риск |
|---|---|---|
| Публичный case DTO не должен содержать `fact_sheet`, `checklist`, `tutor_hints`, скрытые `red_flags`, внутренние ответы/ключи (AGENTS §4.1, §4.5) | `CasePublic` не содержит эти поля; используется allowlist `to_public()` (`case_store.py`). Прямого endpoint на `CaseDetail` нет. | Низкий для текущих endpoint'ов кейсов; риск регрессии при добавлении новых endpoint'ов/полей без contract tests. |
| `SessionState` не должен раскрываться без scope (AGENTS §4.7, §6.2) | `SessionState` отдаётся по любому `session_id` без auth/ownership. В нём есть `red_flags_triggered[].description` (текст описания скрытого red flag) и `available_actions` (публичные действия, ок). | **Высокий**: утечка состояния/прогресса и описаний red flags по угадываемому/утёкшему UUID; нет владельца сессии. |
| Единый формат ошибок, request_id, предсказуемые коды (AGENTS §14.2 подразумевает contract tests на DTO/errors; `docs/api.md` описывает envelope) | Ошибки FastAPI default `{"detail":...}`; коды 400/404/413/415/422/500 используются точечно; 401/403/409/429/503 не реализованы. | Средний: фронт уже частично адаптирован, но контракт нестабилен для будущего auth/RBAC/rate-limit/offline. |
| AuthN/AuthZ/RBAC/resource scope на backend (AGENTS §6.2) | Полностью отсутствует. | **Критический** перед любым не-локальным/demo-мультипользовательским использованием. |
| Audit log для критичных действий (AGENTS §6.3, §14.2) | Отсутствует. | Высокий: невозможно расследовать доступ/изменения/AI-действия. |
| `ScoreReport` draft + draft_notice + evidence-bound + no auto-final (AGENTS §4.2) | `draft=True` и `draft_notice` есть; evidence/ссылки на события отсутствуют; авто-утверждения нет, но и workflow проверки преподавателем отсутствует. | Средний: требование draft соблюдено формально; трассируемость/обоснование слабые. |
| Vision provisional + requires_verification (AGENTS §4.3) | Соблюдено: поля жёстко true в DTO/ответе, дисклеймер есть. | Низкий на текущем mock; риск при реальном провайдере, если логика переедет в провайдер. |
| AI outputs provisional/model_id/config/version (AGENTS §4.4) | Vision: model/provider есть, provisional/disclaimer есть; version/config_id нет. ScoreReport: model_id/config/version нет. Session patient replies: нет метаданных провайдера/trace. | Средний: неполная воспроизводимость/атрибуция AI-выходов. |
| SessionState schema version / concurrency / owner (AGENTS §4.7) | Нет `state_schema_version`, `version`/concurrency token, owner, course/case assignment linkage. | Средний/высокий при переходе к БД и многопользовательской работе (конфликты, миграции состояния). |
| Offline-runtime / no external egress guard (AGENTS §0.4, §6.5) | Явной политики/allowlist/check egress нет; провайдеры фактически локальные mock. CORS открыт только на frontend_origin. | Низкий сейчас (mock), высокий при подключении реальных провайдеров/сетевых зависимостей. |
| Contract tests по AGENTS §14.2 | Наличие тестов в репозитории не проверялось запуском; по коду видны рисковые места (error envelope mismatch, red flags exposure, no auth). | Средний: требуется подтверждение тестами при T0.2+. |
| Документация API (`docs/api.md`) | Сильно расходится с кодом: другие пути (`/turn` вместо `/message`), другой формат сессии/ответов (`SessionPublic.state`, `turn`, `debrief_id`), другой формат health/models/vision, иной error envelope. | **Высокий**: вводит в заблуждение при разработке/интеграции. |

---

## 10. Что отсутствует из целевого API (по ТЗ)

Основание: AGENTS.md §0.2/0.3 (auth/RBAC, audit, API-контракты), §4, §6.2-6.5, §14.2; roadmap WS-0.2+ (упомянуты в ТЗ как обязательные направления).

Отсутствуют (фактически нет в `backend/app/api` и роутерах):

- **Auth / identity:** login/logout/refresh/me, пароль/сессия/JWT, смена/сброс учётных данных, текущий principal.
- **RBAC / admin:** пользователи, роли, группы/курсы, назначения кейсов/сессий, управление доступом.
- **Teacher/review:** список сессий студентов, просмотр трассы по scope, подтверждение/override score, комментарии преподавателя, audit review.
- **Exercises:** каталог/выдача упражнений, попытки, submit, отдельный public DTO без answer key, режимы practice/exam.
- **Library / content:** поиск/выдача учебных материалов, чанки, цитаты, attribution metadata, импорт/версионирование пакетов.
- **Pharma:** справочник/поиск препаратов, карточка препарата, дозировки/ограничения с атрибуцией.
- **ICD / terminology:** поиск кодов/терминов, mapping.
- **RAG:** запрос/ответ с обязательными citations, no-context refusal.
- **Agent / tool orchestration:** tool registry endpoints/инвокации с whitelist, трасса tool calls.
- **Atlas / 3D / media:** ассеты, manifest, сцены/модели, локальная выдача медиа.
- **Voice (ASR/TTS):** загрузка/распознавание речи, синтез, статусы задач.
- **Attribution / licensing:** реестр источников/лицензий, выдача attribution для контента/медиа.
- **Export / reporting:** экспорт отчётов/attempts с audit и redaction policy.
- **Session lifecycle расширенный:** owner-bound list/history, завершение по reason, таймаут, resume, versioned state, события/таймлайн как отдельный контракт.
- **Security/ops:** audit log API (ограниченный), feature flags API/admin, rate limit, health/details для зависимостей, metrics (внутренние).

---

## 11. Краткие выводы

- **Количество фактических эндпоинтов:** 9.
- **3 главных расхождения с ТЗ:**
  1. **Нет Auth/RBAC/resource-scope и audit** (AGENTS §6.2-6.4, §14.2): все 9 endpoint'ов анонимны, сессии не имеют владельца, доступ по ID неконтролируемый.
  2. **Контракт/DTO расходятся с целевой и документированной моделью** (AGENTS §4.1/4.2/4.4/4.7, §14.2; `docs/api.md`): ошибки не в едином envelope, health/vision/sessions/debrief не совпадают с `docs/api.md`, `SessionState` без owner/version/schema_version, `ScoreReport` без evidence/trace/model metadata.
  3. **Скрытые данные кейса в целом защищены, но есть утечка через runtime-состояние**: `fact_sheet/checklist/tutor_hints/red_flags` не отдаются в case public DTO, однако `SessionState.red_flags_triggered[].description` раскрывает описание red flag любому клиенту, знающему `session_id`.
- **DTO, требующие немедленной защиты при появлении auth (в первую очередь):**
  - `SessionState` (содержит историю сообщений, `actions_taken`, `red_flags_triggered.description`, `vitals`, `available_actions`; сейчас без ownership) — защитить ownership/scope на всех `/api/sessions/*`.
  - `ScoreReport` (результат оценки) — ограничить владельцем/преподавателем/admin по scope; не отдавать по произвольному `session_id`.
  - `CaseDetail`/внутренние поля кейса (`fact_sheet`, `checklist`, `tutor_hints`, `red_flags`) — уже скрыты публичным `CasePublic`; при любых новых endpoint'ах сохранить allowlist и запретить прямую выдачу.
  - `ActionRequest.note` / сообщения пользователя (`ChatMessage.content`) — персональные учебные данные; хранить/отдавать только по scope + audit.
  - Vision upload (`file`, `question`) — потенциально чувствительные данные; запретить анонимный доступ, не логировать payload, применять лимиты/rate limit.
  - Ошибки/health (детали провайдеров/конфигурации) — минимизировать раскрытие в не-доверенной среде.

**Ограничение аудита:** проверено статическим чтением кода; runtime-поведение подтверждено по исходникам, но не прогонялось тестами/запросами.