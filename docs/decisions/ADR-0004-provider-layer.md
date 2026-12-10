# ADR-0004: Provider layer, нормализованный контракт и offline-enforcement

- Статус: предложен (решение зафиксировано как спецификация; код не менялся в рамках T0.3)
- Дата решения: 2026-12-10
- Связь: ТЗ §7 (контент-фабрика/изоляция), §8 (provider layer и локальные модели), §14.4 (тесты недопустимых утечек); AGENTS.md (ограничения «только локально», mock-first, модель не источник истины)
- Контур: `D:\praktikum-iyubip`, ветка `feat/redesign-engineering`

## Context

### Факт baseline (по коду и аудиту)

1. **Только mock-провайдеры.** Реальные LLM/Vision-адаптеры не подключены. `backend/app/providers/factory.py` и `backend/app/providers/vision_factory.py` принимают только `mock`, иначе `ValueError` с явным сообщением. `MockLLMProvider` (`backend/app/providers/mock.py`) детерминированный, rule-based. `MockVisionProvider` (`backend/app/providers/vision_mock.py`) не анализирует изображение, строит шаблонный ответ по тексту вопроса.
2. **Реальных сетевых вызовов нет.** В `backend/app` не найдено `httpx`/`requests`/`urllib`/`socket`/`aiohttp`/`openai`/`anthropic`/WebSocket-вызовов (аудит `docs/audit/SECURITY_AND_LICENSES.md`, §1.2). Frontend делает только same-origin `fetch` на `/api` (`frontend/src/api/client.ts`).
3. **`httpx` есть в зависимостях, но не используется.** `backend/pyproject.toml` содержит `httpx>=0.27.0`; в runtime-коде backend импортов/вызовов нет. Это лишняя supply-chain поверхность.
4. **Нет таймаутов, retry, circuit breaker, cancellation.** Контракты `LLMProvider` (`backend/app/providers/base.py`) и `VisionProvider` (`backend/app/providers/vision_base.py`) синхронные, возвращают `str`/`VisionAnswer` без статуса, latency, timeout и классификации ошибок.
5. **Нет `OFFLINE_RUNTIME`.** `backend/app/config.py` не содержит флага offline-режима, allowlist локальных endpoint'ов, политики deny-by-default. Есть только `frontend_origin` (localhost CORS) и dev-proxy Vite на localhost.
6. **Нет allowlist локальных эндпоинтов.** В конфиге нет `LOCAL_MODEL_ENDPOINTS_ALLOWLIST`/эквивалента; реальных интеграций Ollama/vLLM в runtime нет (только примеры в `.env.example`: `OLLAMA_BASE_URL`, `OLLAMA_MODEL`).
7. **Нет теста сетевой изоляции.** В `backend/tests/` нет проверок egress/offline policy (аудит §6, §11).
8. **Vision ограничен, но контракт неполный.** `POST /api/vision/analyze` (`backend/app/api/vision.py`) проверяет MIME (`image/jpeg|png|webp`), размер (5 МБ, чтение `MAX_IMAGE_BYTES + 1`), пустой файл/вопрос, длину вопроса (500). Файл читается в память, на диск не сохраняется. Ответ помечается `provisional=true`, `requires_verification=true`, содержит `disclaimer` и `limitations`. Но нет нормализованного статуса провайдера, latency, model revision/hash, correlation id, явного запрета логирования содержимого на уровне контракта.
9. **Реестр моделей — каталог метаданных, не доказательство готовности.** `backend/app/services/model_registry.py` содержит кандидатов/`planned`/`integrated_mock` с `license_note` и `limitations_ru`; `source_url` — только данные, не вызов. `GET /api/models` отдаёт список как есть. Поля `revision/hash`, `benchmark`, `last_tested_at`, `endpoint type`, `quantization`, `context` в схеме отсутствуют.
10. **Правило проекта.** AGENTS.md: без сетевых запросов к облачным LLM; модели — взаимозаменяемые компоненты; mock-first; ответы модели не источник фактов; ИИ не ставит диагноз и не принимает финальное клиническое решение.

### Проблема

Текущий baseline безопасен тем, что реальных вызовов нет. При подключении первого реального локального адаптера (Ollama/vLLM/локальный vision runtime) без контракта и offline-enforcement появятся риски: утечка данных дела/изображения во внешний endpoint, зависания без timeout, скрытые retry, немаркированная деградация, принятие невалидного/неструктурированного ответа модели за факт.

## Decision

### 1. Целевой контракт провайдера (спецификация)

Все провайдеры (LLM, Vision, Embedding, ASR, TTS — по мере появления) возвращают нормализованный DTO. Бизнес-логика и API не интерпретируют сырой ответ модели напрямую.

Предлагаемая схема (Pydantic, спецификация для реализации в отдельном workstream; имена полей — ориентир):

```python
from typing import Literal, Generic, TypeVar
from pydantic import BaseModel, Field

ProviderStatus = Literal["success", "degraded", "timeout", "unavailable", "invalid_output"]
Modality = Literal["text", "vision", "embedding", "asr", "tts"]

class ProviderMeta(BaseModel):
    provider_id: str                 # напр. "mock", "ollama", "vllm" — фактическое значение из конфига
    model_id: str                    # идентификатор модели из конфига/реестра
    model_revision: str | None = None  # digest/hash/revision, если runtime его отдаёт; иначе None
    modality: Modality
    latency_ms: int | None = Field(default=None, ge=0)
    local_only: bool = True          # должно быть True в offline runtime
    endpoint: str | None = None      # только redacted/типизированное значение (напр. "loopback"), НЕ полный URL с секретами

class ProviderWarning(BaseModel):
    code: str                        # machine-readable, напр. "schema_fallback", "partial_output"
    message_ru: str                  # короткое русское описание для UI/лога

T = TypeVar("T")

class ProviderResult(BaseModel, Generic[T]):
    status: ProviderStatus
    meta: ProviderMeta
    data: T | None = None            # None при timeout/unavailable/invalid_output
    warnings: list[ProviderWarning] = Field(default_factory=list)
    provisional: bool = True         # по умолчанию True; снимается только явно проверенным пайплайном
    requires_verification: bool = True
    error_code: str | None = None    # machine-readable, без стека/PII
    error_message_safe: str | None = None  # безопасное сообщение для UI
```

Правила контракта:

- `success` — ответ получен и прошёл валидацию схемы/use-case.
- `degraded` — ответ получен, но с оговорками (fallback, частичный результат, не пройден quality gate, mock вместо real). `data` может быть, но `provisional` и `requires_verification` остаются `true`.
- `timeout` — превышен таймаут; `data=null`.
- `unavailable` — провайдер/модель/endpoint недоступен, circuit breaker открыт, или конфигурация запрещает вызов; `data=null`.
- `invalid_output` — ответ получен, но не прошёл schema/бизнес-валидацию; сырой ответ не отдаётся в UI и не логируется целиком; `data=null`.
- Любой ответ модели в учебном/клиническом контексте по умолчанию `provisional=true`, `requires_verification=true`. Снятие флага — отдельное продуктовое/юридическое решение, не автоматическое.
- DTO не содержит ПДн, полного промпта, полного текста диалога, изображения, секретов, полного URL с токеном.
- `endpoint` в meta не должен раскрывать секреты; допустимо значение вида `loopback:ollama` или `local-runtime`. Полный base URL — только в конфиге/секрет-хранилище, не в DTO ответа.

### 2. Политика вызовов

| Параметр | Решение | Примечание |
|---|---|---|
| Таймаут | Обязательный на каждый вызов. Значение из конфига (`LLM_TIMEOUT_SECONDS`, `VISION_TIMEOUT_SECONDS`, `EMBEDDING_TIMEOUT_SECONDS`); дефолты консервативные. Отсутствие таймаута в real-адаптере — дефект. | Конкретные дефолты подобрать по benchmark; до benchmark — документировать как «требует проверки». |
| Retry | Только для идемпотентных операций (например, healthcheck/получение метаданных модели, embedding одного текста при безопасной семантике). Ограничение: не более N попыток (рекомендуемо 2–3 суммарно), с backoff+jitter. | Генерация LLM/vision не ретраится автоматически без явной idempotency-политики и marker'а безопасности. |
| Неидемпотентные/опасные повторы | Запрещены по умолчанию. | Особенно для операций, которые могут дублировать побочные эффекты; для LLM — избегать скрытого удвоения стоимости/latency. |
| Cancellation | Поддерживать отмену по таймауту/отмене запроса клиента; не оставлять «висящие» фоновые вызовы без контроля. | Реализация зависит от адаптера; mock должен быть совместим. |
| Circuit breaker | На провайдер/endpoint: после порога ошибок переход в `open`, быстрый отказ со статусом `unavailable`/`degraded`, периодический half-open probe. | Порог/окно — конфигурируемые; до нагрузочного теста значения помечаются «требует проверки». |
| Классификация ошибок | Сетевые/таймаут/5xx/невалидный JSON/невалидная схема/политика offline маппятся в нормализованный `status` + `error_code`. | Стек и сырые тела ответов не уходят клиенту. |
| Детерминизм mock | Mock не делает сеть, не читает внешнее состояние, не зависит от текущего времени (кроме явно переданного clock в тестах), выдаёт одинаковый результат для одинакового входа. | Текущий `MockLLMProvider`/`MockVisionProvider` уже близки к этому; зафиксировать тестом. |
| Structured output | Для критических use-case — schema-constrained output + отдельная валидация DTO. Parse/schema failure → `invalid_output`, не «угадывание». | Соответствует ТЗ §8.1, §8.2. |

### 3. Offline enforcement

Цель: runtime колледжа не делает внешних сетевых вызовов и не загружает веса/модели сам.

| Мера | Решение |
|---|---|
| Флаг | `OFFLINE_RUNTIME` (bool, **default `true`**). В `.env.example` явно указывать `OFFLINE_RUNTIME=true`. |
| Deny-by-default | При `OFFLINE_RUNTIME=true` любой исходящий HTTP(S)/WS вызов провайдера разрешён только на loopback/явный allowlist. Всё остальное — отказ до выполнения запроса со статусом `unavailable`, `error_code="offline_egress_blocked"`. |
| Allowlist | `LOCAL_MODEL_ENDPOINTS_ALLOWLIST` — список разрешённых origin'ов (схема+host+port), только локальные. Допустимые host'ы по умолчанию: `127.0.0.1`, `localhost`, `::1`. Непустой non-loopback host в allowlist в offline-режиме запрещён (ошибка конфигурации при старте). |
| Единая точка контроля | Один фабричный метод создания HTTP-клиента/transport (например, `build_runtime_http_client(...)` в отдельном модуле infra/provider). Прямое создание `httpx.Client`/`httpx.AsyncClient` в адаптерах запрещается code-review правилом и проверяется тестом/линтом. |
| Проверка адреса | Проверять не только строку URL, но и резолвнутый адрес (защита от DNS rebinding/имен, указывающих наружу). Если проверка резолва невозможна — fail closed. |
| Запрет автозагрузки весов | Никаких `from_pretrained`/скачиваний/checkpoint pull при старте runtime. Путь к весам/модели — только локальный, предварительно проверенный (существует, checksum/manifest проверен отдельным процессом поставки). Отсутствие локального артефакта → `unavailable`, не загрузка. |
| Demo/CI | В demo/mock режиме сетевых вызовов нет вообще; тест сетевой изоляции запускается в CI. |
| Логи | Логировать только факт блокировки (error_code, provider_id, тип назначения `loopback/non-local`), без полного URL с секретами и без пользовательских данных. |

Как тестировать без сети (спецификация):

1. **Unit: allowlist/validator.** Табличные тесты: `http://127.0.0.1:11434` разрешён; `http://localhost:8001` разрешён; `https://api.example.com` запрещён; `http://169.254.169.254` запрещён; hostname, резолвящийся в публичный IP, запрещён (через mock resolver).
2. **Unit: фабрика HTTP-клиента.** При `OFFLINE_RUNTIME=true` клиент не выполняет запрос к non-allowlisted host; выбрасывает типизированную ошибку/возвращает `unavailable`.
3. **Integration: провайдеры.** Mock-провайдер не открывает сокет; real-адаптер с non-local URL в offline mode возвращает `unavailable` без реального соединения.
4. **Egress guard test.** Monkeypatch/socket-level запрет: любой `socket.connect`/HTTP transport вне loopback в тесте падает; прогон ключевых сценариев (health, session turn, vision analyze mock, model registry) не триггерит запрет.
5. **Config test.** `OFFLINE_RUNTIME` по умолчанию `true`; `.env.example` содержит `OFFLINE_RUNTIME=true`; невалидный allowlist отклоняется при старте.
6. **Static guard.** Тест/grep-проверка: в `backend/app` нет прямых импортов `httpx`/`requests` вне разрешённого infra-модуля клиента (когда появится).

### 4. Vision

Существующее поведение сохраняем и усиливаем контрактом.

| Аспект | Решение |
|---|---|
| Входные лимиты | MIME allowlist: `image/jpeg`, `image/png`, `image/webp` (415 иначе). Размер: ≤ 5 МБ (413). Вопрос: непустой, ≤ 500 символов (422). Пустой файл: 400. Лимиты конфигурируемы константами/настройками, но дефолты безопасные. |
| Обработка | Только в памяти (`bytes`); не сохранять на диск; не писать во временные файлы без явной DPIA/решения. Не передавать изображение в логи, метрики, трассировки, промпт-дампы. |
| Логирование | Логируются только безопасные метаданные: provider_id, model_id, status, latency_ms, mime_type, size_bytes, error_code, correlation/request id. Запрещено: bytes/пиксели, base64, полный вопрос, если он может содержать ПДн (по умолчанию вопрос не логировать; при необходимости — только длина/хэш в диагностическом режиме по отдельному решению). |
| Ответ | Всегда `provisional=true`, `requires_verification=true`, с `disclaimer` на русском. `limitations` не пустые для mock и для любого невалидированного real-адаптера. |
| Семантика | Ответ — предварительная учебная подсказка, не диагноз, не интерпретация реального снимка, не клиническое решение. UI показывает предупреждение до/рядом с ответом. |
| Реальный адаптер | До появления проверенного адаптера `VISION_PROVIDER=real` (или иное имя) должен давать явную ошибку `provider_not_implemented`/`unavailable`, а не тихий fallback на mock (соответствует ТЗ §8.4). |
| DICOM/PDF/архивы | Не поддерживаются в текущем срезе; любое расширение — отдельный security review (magic bytes, декомпрессия, PII/PHI, размер). |

### 5. Реестр моделей

Расширение `ModelInfo` (спецификация, без реализации в этом ADR-файле кода репозитория):

| Поле | Назначение |
|---|---|
| `id`, `name`, `vendor`, `modality`, `role` | Уже есть; сохраняем. |
| `deployment` / `endpoint_type` | `local`/`server`/`edge`/`cpu`/`device`; уточнить единый словарь. |
| `status` | `planned | available | tested | restricted | disabled | integrated_mock` (привести к словарю ТЗ §8.5; текущий `candidate` маппить на `planned/available` по факту проверки — требует отдельного решения). |
| `model_revision` / `weights_digest` | Хэш/revision локального артефакта, если подключён; иначе `null`. |
| `license_note` | Уже есть; только фактическая проверенная формулировка. |
| `license_verified_at` / `license_verified_by` | Дата и роль проверяющего; `null`, если не проверено. |
| `source_url` | Только ссылка-метаданные, **не вызов**, не автозагрузка. |
| `local_artifact_path` | Локальный путь/идентификатор артефакта; не URL загрузки. |
| `size_ram_vram` | Требования к памяти; «требует проверки», если не измерено. |
| `context_window`, `quantization` | Технические ограничения; `null`/«требует проверки». |
| `benchmark_ru`, `latency_p50_p95`, `last_tested_at` | Результаты benchmark; до прогона — `null`/«не тестировалось». |
| `allowed_use_cases` / `restricted_use_cases` | Где модель разрешена/запрещена (например, не examiner до quality gate — уже в notes). |

Правила:

- Наличие карточки в реестре ≠ «модель подключена». Статус `integrated_mock` — только для внутреннего mock. Реальная модель становится `available/tested` только после прохождения проверки лицензии, локальной доступности, benchmark и review.
- Лицензия и `source_url` — данные для человека/процесса; runtime не ходит по `source_url`.
- Для MedGemma/Qwen/QVAC/BGE/faster-whisper/Silero — не выдумывать лицензию, версию, веса, benchmark-цифры. Использовать существующие пометки «требует проверки»/«Apache-2.0 по публичным данным; проверить» только в той форме, в которой они уже подтверждены в `docs/MODELS.md` и реестре; остальное помечать «требует проверки».
- `GET /api/models` должен отдавать честный статус; UI не должен показывать «подключено», если статус `candidate/planned`.

### 6. Пути деградации (UI/контракт)

| Статус | Поведение backend | Поведение UI | Чего не делать |
|---|---|---|---|
| `success` | Валидный DTO, данные есть. | Показать ответ с обычным предупреждением «предварительно, требует проверки специалистом». | Не показывать как диагноз/факт. |
| `degraded` | DTO с `data` или безопасным fallback; warnings заполнены. | Явный баннер/бейдж «Режим деградации / предварительный ответ»; показать `warnings.message_ru`; сохранить действие «проверить преподавателем/специалистом». | Не маскировать под нормальный ответ; не повышать уверенность. |
| `timeout` | `data=null`, `error_code="provider_timeout"`. | Понятное сообщение: «Модель не ответила вовремя. Попробуйте ещё раз или продолжите без подсказки ИИ». | Не показывать частичный сырой вывод; не ретраить молча бесконечно. |
| `unavailable` | `data=null`, `error_code` (`offline_egress_blocked`, `provider_not_configured`, `provider_not_implemented`, `circuit_open`, `model_missing`). | Сообщение: «ИИ-подсказка временно недоступна». Для offline-block — без технических деталей атакующему, но с безопасным кодом для поддержки. | Не переключаться тихо на внешний сервис; не делать автозагрузку. |
| `invalid_output` | `data=null`, сырой ответ отброшен. | Сообщение: «Ответ модели не прошёл проверку формата. Результат не показан». | Не показывать сырой невалидный текст как медицинский ответ. |

Дополнительно:

- В UI всегда видим дисклеймер об учебном/предварительном характере для AI-ответов.
- Для vision-ответа дисклеймер показывается рядом с результатом, не только в футере.
- Любая деградация логируется как техническое событие (без ПДн/сырого контента) для аудита.
- При деградации критических функций (экзаменатор/оценка) продуктовый режим должен быть ограничен согласно AGENTS.md: «ИИ отключается, остаётся только обратная связь» — конкретный переключатель/политика фиксируется в отдельном ADR по quality gate.

## Consequences

### Положительные

- Единый контракт делает деградацию явной и тестируемой.
- Offline-enforcement снижает риск случайной утечки данных при подключении реального адаптера.
- Реестр перестаёт выглядеть «списком подключённых моделей», а становится честным каталогом статусов.
- Vision получает формализованные границы безопасности без изменения текущего UX-смысла.

### Негативные / стоимость

- Потребуется рефакторинг интерфейсов провайдеров и адаптеров API (отдельный workstream).
- Нужны миграции схемы/типов frontend для нормализованных статусов.
- Circuit breaker и строгая schema-валидация добавляют код и тестовую нагрузку.
- Без реального локального runtime часть полей (`revision/hash`, latency benchmark) останется `null`/«требует проверки».

## Alternatives

| Альтернатива | Почему не выбрана сейчас |
|---|---|
| Оставить текущие простые интерфейсы (`str` / `VisionAnswer`) и добавить real-адаптер напрямую | Скрывает ошибки, не даёт единой деградации, усложняет offline-контроль и тестирование. |
| Глобальный сетевой firewall на ОС без контракта в приложении | Полезно как защита в глубину, но не заменяет явную политику приложения, нормализованные ошибки и тесты. |
| Автоматический fallback с local на внешний API при недоступности local | Запрещено политикой проекта и ТЗ (offline/local-only, отсутствие облачных LLM). |
| Считать любой ответ модели `success`, если текст получен | Опасно: `invalid_output` и деградация станут незаметными для пользователя. |

## Follow-up

1. **ADR/реализация provider DTO + adapters** — ввести `ProviderResult`, обновить `LLMProvider`/`VisionProvider`, адаптировать `sessions`/`vision` API.
2. **ADR/реализация offline HTTP client** — единый фабричный клиент, allowlist, `OFFLINE_RUNTIME` в config/.env.example.
3. **Тесты сетевой изоляции** — unit + integration + static guard (см. раздел 8 ниже).
4. **Расширение `ModelInfo`** — статусы по ТЗ §8.5, revision/hash, benchmark fields; UI-метки «не подключена/требует проверки».
5. **Benchmark harness** — `docs/benchmarks/<model_id>.md` и fixtures до выбора real-модели.
6. **Quality gate ADR** — когда отключать AI-оценку/подсказки при плохих метриках.
7. **Security review для DICOM/PDF/архивов** — до расширения upload surface.

## 8. Тесты (спецификация) и команды

Тесты ниже — спецификация для реализации; текущий код не менялся.

| # | Тест | Тип | Что проверяет |
|---|---|---|---|
| 1 | `test_offline_runtime_default_true` | unit/config | `Settings().offline_runtime` (будущее поле) по умолчанию `True`; env override работает явно. |
| 2 | `test_env_example_has_offline_runtime_true` | static/config | `.env.example` содержит `OFFLINE_RUNTIME=true` и allowlist-переменные. |
| 3 | `test_allowlist_accepts_loopback_only` | unit | Разрешены `127.0.0.1`, `localhost`, `::1`; non-local (`https://example.com`, `169.254.169.254`, RFC1918 при запрете) отклоняются. |
| 4 | `test_allowlist_rejects_dns_rebinding` | unit | Hostname, резолвящийся в non-loopback IP, блокируется (resolver замокан). |
| 5 | `test_http_factory_blocks_non_allowlisted_egress` | unit | При `OFFLINE_RUNTIME=true` фабрика клиента/transport не делает реальный запрос наружу и возвращает типизированную ошибку. |
| 6 | `test_no_direct_http_client_imports_outside_infra` | static | В `backend/app` нет прямых `import httpx/requests/urllib` вне разрешённого infra-модуля. |
| 7 | `test_mock_llm_provider_is_deterministic_and_network_free` | unit | Одинаковый ввод → одинаковый вывод; socket/connect не вызывается (monkeypatch). |
| 8 | `test_mock_vision_provider_is_deterministic_and_network_free` | unit | Одинаковый ввод → одинаковый `VisionAnswer`; socket/connect не вызывается. |
| 9 | `test_provider_result_status_contract` | unit/schema | DTO принимает только `success|degraded|timeout|unavailable|invalid_output`; обязательные поля валидируются. |
| 10 | `test_invalid_model_output_maps_to_invalid_output` | unit | Невалидный JSON/схема от адаптера → `invalid_output`, `data=null`, без утечки сырого ответа. |
| 11 | `test_timeout_maps_to_timeout_status` | unit/integration | Таймаут клиента → `timeout`, безопасный `error_code`, без stack trace в ответе API. |
| 12 | `test_vision_upload_limits_and_no_disk_write` | integration | MIME/size/question limits работают; файл не появляется на диске; ответ содержит `provisional` и `requires_verification`. |
| 13 | `test_vision_response_has_no_raw_image_or_pii_fields` | integration | Сериализованный ответ не содержит bytes/base64/внутренних путей; соответствует allowlist полей. |
| 14 | `test_models_registry_marks_non_mock_as_not_integrated` | unit/integration | Элементы `candidate/planned` не отдаются как подключённые/готовые; обязательные поля присутствуют. |
| 15 | `test_egress_guard_blocks_real_socket_connect` | integration | Глобальный guard на `socket.connect` в тесте: типовые endpoint'ы (`/api/health`, `/api/models`, mock session/vision) не создают внешних соединений. |

Команды (для этапа реализации, ориентир):

```powershell
cd D:\praktikum-iyubip\backend
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m pytest -q tests/test_provider_contract.py tests/test_offline_policy.py
.\.venv\Scripts\python.exe -m ruff check app tests
.\.venv\Scripts\python.exe -m mypy app
```

Проверка статической изоляции (пример для реализации):

```powershell
cd D:\praktikum-iyubip
rg -n "import httpx|import requests|from httpx|from requests|urllib.request" backend/app
```

Ожидаемый результат после реализации: совпадения только в разрешённом infra-модуле HTTP-клиента (или отсутствуют, если реальный HTTP-адаптер ещё не подключён).

## 9. Открытые вопросы

1. **Какая первая реальная модель и под какой лицензией?** Кандидаты уже перечислены в реестре, но лицензия/веса/допустимое назначение для каждого требуют проверки перед pilot. Решение не принимается в этом ADR.
2. **Какой локальный runtime для LLM:** Ollama или vLLM (или иной)? Зависит от целевого оборудования, лицензии модели, требований к structured output и эксплуатации.
3. **Профиль GPU/CPU/RAM для pilot.** ТЗ содержит гипотезы; фактический профиль «требует проверки» владельцем проекта и benchmark.
4. **Формат revision/hash для локальных весов.** Нужен единый стандарт (например, SHA-256 manifest артефакта) и процесс проверки при поставке.
5. **Политика снятия `provisional`/`requires_verification`.** По умолчанию никогда не снимается автоматически; возможное исключение — только после отдельного юридического/продуктового решения.
6. **Нужна ли подпись manifest для model pack / content pack.** ТЗ §7 упоминает подпись; для доверенного offline import желательно, но текущий статус — «требует проверки/внедрения».
7. **Словарь статусов модели.** В коде сейчас `integrated_mock|candidate|planned`, в ТЗ §8.5 — `planned|available|tested|restricted|disabled`. Нужна нормализация без потери честности.

## References

- `AGENTS.md` (правила проекта: local-only, mock-first, модель не источник истины)
- `docs/audit/SECURITY_AND_LICENSES.md` (факты: нет egress, httpx unused, нет OFFLINE_RUNTIME/egress tests)
- `docs/MODELS.md` (статусы кандидатов, ограничения, лицензии «требует проверки»)
- `docs/decisions/ADR-0001-project-baseline.md` (формат/контекст baseline)
- `backend/app/providers/base.py`, `backend/app/providers/mock.py`, `backend/app/providers/factory.py`
- `backend/app/providers/vision_base.py`, `backend/app/providers/vision_mock.py`, `backend/app/providers/vision_factory.py`
- `backend/app/api/vision.py`, `backend/app/api/models.py`
- `backend/app/services/model_registry.py`
- `backend/app/config.py`, `.env.example`
- ТЗ §7, §8, §14.4 (контент/изоляция, provider layer, тесты утечек)
