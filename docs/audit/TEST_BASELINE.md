# TEST_BASELINE (T0.0)

> **Исторический срез T0.0 сохранён ниже без переписывания.** Актуальное состояние на 2026-12-27 зафиксировано в разделе «Актуальное состояние (дополнение)» в конце файла.

Дата фиксации: 2026-12-10 (локальный запуск).
Репозиторий: `D:\praktikum-iyubip`, ветка `feat/redesign-engineering`, HEAD `10efbee`.
Рабочее дерево на момент проверки: грязное (есть незакоммиченные изменения пользователя/других задач) — **не трогалось**. Изменения в рамках T0.0: только этот файл.

## 1. Среда / версии

| Компонент | Команда | Результат |
|---|---|---|
| Python (system) | `py --version` | `Python 3.14.3` |
| Node.js | `node --version` | `v24.14.0` |
| npm | `npm --version` | `11.9.0` |
| Python в backend venv | `backend\.venv\Scripts\python.exe --version` | `Python 3.14.3` |

Примечание: в README/TЗ встречается команда `python -m pytest ...`; фактически проверка запускалась через venv (`backend\.venv\Scripts\python.exe -m pytest -q`), т.к. зависимости установлены в venv.

## 2. Итоговая таблица (команда → результат → exit code)

| Команда (фактическая) | Результат | Exit code |
|---|---|---:|
| `cd backend; .\.venv\Scripts\python.exe -m pytest -q` | **29 passed, 2 warnings in 5.49s** (полный набор). Warnings: `PytestDeprecationWarning` про `asyncio_default_fixture_loop_scope` (pytest-asyncio); `DeprecationWarning` opentelemetry `_logs` из fastapi; `StarletteDeprecationWarning` про `httpx` testclient. | 0 |
| `cd frontend; npx tsc --noEmit` | Успешно, ошибок нет. | 0 |
| `cd frontend; npm run build` (`tsc --noEmit && vite build`) | Успешно. `vite v5.4.21`, 100 modules transformed, **built in 16.53s**. Есть предупреждения минификации CSS (см. детали). | 0 |
| `cd frontend; $env:VITE_DEMO_MODE='true'; npm run build` (затем env удалён) | Успешно. `vite v5.4.21`, 100 modules transformed, **built in 14.38s**. Те же CSS warnings. Отличия от обычной сборки — в хэшах/составе чанков demo-ветки (`Badge` крупнее: 32.82 kB vs 3.30 kB; `CaseSession` чуть больше: 17.11 kB vs 16.96 kB; entry `index` 188.36 kB vs 188.32 kB). | 0 |
| `cd D:\praktikum-iyubip; python scripts/validate_content.py` | **FAIL (ожидаемо по смыслу проверки формата)**. Сводка: `OK: 6 файлов, ошибок 74, предупреждений 36`. 3 кейса в skeleton-формате (`id/level/briefing/patient/script_hints`, actions `id`, red_flags строками) не проходят канонический валидатор; 3 чек-листа без `max_points`. | 1 |
| `cd D:\praktikum-iyubip; node scripts/render_atlas.mjs` | Успешно. `esbuild: 0.21.5`, источник `frontend/src/explain/diagrams/index.ts`, **схем найдено: 6**, создано SVG: 6 (`heart,lungs,tooth,pelvis,prescription,platform`), XML parse OK для всех, предупреждений/проблем: 0. | 0 |

## 3. Детали запусков

### 3.1 Backend tests (pytest)

Команда:
```powershell
cd D:\praktikum-iyubip\backend
.\.venv\Scripts\python.exe -m pytest -q
```

Наблюдаемый вывод (хвост):
```text
.............................                                            [100%]
============================== warnings summary ===============================
.venv\Lib\site-packages\fastapi\telemetry\_api.py:10
  ... DeprecationWarning: The opentelemetry._logs module is deprecated since version 1.46.0 ...
.venv\Lib\site-packages\fastapi\testclient.py:1
  ... StarletteDeprecationWarning: Using `httpx` with `starlette.testclient` is deprecated; install `httpx2` instead.
-- Docs: https://docs.pytest.org/en/stable/how-to/capture-warnings.html
29 passed, 2 warnings in 5.49s
```

Также в выводе присутствует предупреждение pytest-asyncio:
`PytestDeprecationWarning: The configuration option "asyncio_default_fixture_loop_scope" is unset.`

Итог: **29 passed, 0 failed, 0 skipped, 2 warnings (+1 pytest-asyncio deprecation notice), exit code 0**.

Файлы тестов (фактически в `backend/tests/`): `conftest.py`, `test_case_engine.py`, `test_case_public.py`, `test_health.py`, `test_mock_provider.py`, `test_model_registry.py`, `test_scoring.py`, `test_vision.py`, `__init__.py` (8 тестовых модулей).

### 3.2 Frontend typecheck

Команда:
```powershell
cd D:\praktikum-iyubip\frontend
npx tsc --noEmit
```
Результат: без вывода ошибок, `EXIT:0`.

### 3.3 Frontend build (обычная)

Команда:
```powershell
cd D:\praktikum-iyubip\frontend
npm run build
```

Ключевые строки:
```text
> praktikum-frontend@0.1.0 build
> tsc --noEmit && vite build
vite v5.4.21 building for production...
✓ 100 modules transformed.
✓ built in 16.53s
```

Предупреждения (реальные, из сборки): `warnings when minifying css` — `Expected identifier but found whitespace [css-syntax-error]` / `Unexpected "/"` около строки с русским текстом `Зоны: верхняя панель, контекст, чат и действия/хроника. */` (минификатор CSS). Сборка завершилась успешно (exit 0).

Размеры (из вывода сборки):
- Entry HTML: `dist/index.html` — 2.45 kB (gzip 0.67 kB)
- Entry JS: `assets/index-B1kIFtj4.js` — **188.32 kB** (gzip 61.49 kB)
- Entry CSS: `assets/index-DWQ-RD4y.css` — **64.36 kB** (gzip 12.12 kB)
- Крупные страницы/чанки: `ExplainPages-BEexyUKn.js` 51.33 kB (gzip 16.85), `Landing-C3Fi3NDS.js` 16.81 kB (5.35), `CaseSession-COAbRL1u.js` 16.96 kB (5.58), `ExplainDetail-Bzi7krzd.js` 16.29 kB (5.40), `CaseLibrary-CwYXCTuV.js` 15.46 kB (4.27), `Models-COf1Nq5k.js` 14.53 kB (4.13), `Debrief-DRqqmy9e.js` 13.10 kB (4.24), `Vision-BvNHQBlJ.js` 10.31 kB (3.97), `Compare-DfzgKOdC.js` 9.54 kB (4.06).

### 3.4 Frontend build (demo, VITE_DEMO_MODE=true)

Команда (фактическая, т.к. скрипта `build:demo` нет):
```powershell
cd D:\praktikum-iyubip\frontend
$env:VITE_DEMO_MODE='true'; npm run build
# после: Remove-Item Env:\VITE_DEMO_MODE
```

Результат: **exit 0**, `vite v5.4.21`, 100 modules transformed, **built in 14.38s**. Те же CSS warnings.

Размеры (demo):
- Entry HTML: `dist/index.html` — 2.45 kB (gzip 0.67 kB)
- Entry JS: `assets/index-KjBlvMjR.js` — **188.36 kB** (gzip 61.52 kB)
- Entry CSS: `assets/index-DWQ-RD4y.css` — **64.36 kB** (gzip 12.12 kB)
- Отличия от обычной сборки (наблюдаемые): `Badge-BxacoMwg.js` **32.82 kB** (gzip 12.92) вместо `Badge-DBclgalr.js` 3.30 kB; `CaseSession-BjBs-vpD.js` 17.11 kB вместо 16.96 kB; хэши большинства чанков отличаются (ожидаемо при другом режиме). Крупные page-чанки по размеру сопоставимы (`ExplainPages` 51.33 kB тот же).

### 3.5 Валидация контента

Команда:
```powershell
cd D:\praktikum-iyubip
python scripts/validate_content.py
```

Ключевой итог (реальный вывод):
```text
=== Валидация контента ===
Корень: D:\praktikum-iyubip
Файлов кейсов: 3
Файлов чек-листов: 3
...
=== Итог ===
OK: 6 файлов, ошибок 74, предупреждений 36
Статус: FAIL (есть ошибки)
```

Суть ошибок: все 3 кейса (`dentistry-syncope.json`, `nursing-chest-pain.json`, `pharmacy-prescription-error.json`) в skeleton-формате — отсутствуют канонические поля (`case_id`, `difficulty`, `short_description`, `patient_card`, `learning_goals`, `checklist`, `tutor_hints`), actions используют `id` вместо `action_id`, `red_flags` — строки вместо объектов `{id,trigger,description}`. Все 3 чек-листа (`*.checklist.json`) без `max_points` у пунктов (предупреждения). Exit code **1** (ожидаемо при FAIL).

### 3.6 Рендер атласа

Команда:
```powershell
cd D:\praktikum-iyubip
node scripts/render_atlas.mjs
```

Ключевой итог:
```text
[render_atlas] esbuild: 0.21.5
[render_atlas] источник: D:\praktikum-iyubip\frontend\src\explain\diagrams\index.ts
[render_atlas] схем найдено: 6
=== Отчёт render_atlas ===
Создано SVG: 6
Каталог: D:\praktikum-iyubip\docs\atlas-preview
- heart.svg / lungs.svg / tooth.svg / pelvis.svg / prescription.svg / platform.svg  [OK], XML: xml.etree.ElementTree: OK, предупреждений: нет
Итого предупреждений/проблем: 0
```
Exit code **0**.

## 4. Наличие Docker / CI / скриптов

| Элемент | Факт |
|---|---|
| `.github/workflows/*` | Есть только `.github/workflows/pages.yml` (GitHub Pages). Других workflow нет. |
| `docker-compose*` | Не найдено в репозитории. |
| `Dockerfile*` | Не найдено в репозитории (попадания только внутри `frontend/node_modules`). |
| `scripts/` | `install.ps1`, `start.ps1`, `health.ps1`, `validate_content.py`, `render_atlas.mjs`, `build_overview_html.py`. |
| Frontend tests (vitest/jest/playwright/cypress) | Не обнаружено (нет конфигов/зависимостей/тестовых файлов в `frontend/src`; `package.json` без test-скриптов). |
| Backend tests | Есть, pytest (`backend/tests`, 8 модулей). |

## 5. Расхождения с командами из ТЗ

| В ТЗ (раздел 14.1 / контекст) | Факт в репозитории | Комментарий |
|---|---|---|
| `cd backend && python -m pytest -q` | Работает через venv: `.\.venv\Scripts\python.exe -m pytest -q` (зависимости в venv). | На машине есть `py`/venv python 3.14.3; системный `python` не проверялся отдельно. |
| `cd frontend && npx tsc --noEmit` | Совпадает. | OK. |
| `cd frontend && npm run build` | Совпадает (`tsc --noEmit && vite build`). | OK. |
| `cd frontend && npm run build:demo` | **Скрипта `build:demo` в `frontend/package.json` нет.** Есть только `dev/build/preview`. | Фактическая demo-сборка: `$env:VITE_DEMO_MODE='true'; npm run build` (режим поддерживается кодом/`vite.config.ts` через env). |
| `python scripts/validate_content.py` | Совпадает (запускался из корня). | OK (скрипт есть). |
| `node scripts/render_atlas.mjs` | Совпадает. | OK. |
| `npm run lint` / test scripts (ожидаемо для quality gates) | В `frontend/package.json` нет `lint`, `test`, `build:demo`. | Расхождение с типовым ожиданием ТЗ/quality gates. |
| `install.ps1`/`start.ps1` в README | Скрипты существуют (`scripts/install.ps1`, `start.ps1`, `health.ps1`). | Не запускались в T0.0 (кроме чтения); старт сервисов не требовался. |

## 6. Известные пропуски (по факту отсутствия артефактов)

Перечислено по факту наблюдения в репозитории (не реализовано/не найдено):

- **Auth/RBAC**: нет тестов/модулей auth, RBAC, JWT, logout/revocation, resource-scope enforcement (в `backend/tests` только case/health/mock/model_registry/scoring/vision/public).
- **RAG**: нет тестов/кода RAG, retrieval, citations, no-context ответа, vector store.
- **Agent**: нет тестов/кода agent orchestration, tool whitelist/schema validation.
- **Content packs / import / licensing**: нет валидаторов/тестов на content pack manifest/checksum/signature/import, zip-slip, attribution registry (есть только `scripts/validate_content.py` для кейсов/чек-листов формата skeleton/canonical).
- **Offline egress**: нет тестов/механизмов запрета внешнего egress (кроме demo-концепта); нет сетевых policy/контейнерных проверок.
- **Contract tests по ТЗ 14.2**: отсутствует `backend/tests/test_contracts.py` и перечисленные контракты (draft ScoreReport/AI outputs, Vision provisional invariants на уровне контрактного набора, exercise answer key leak checks, RAG/agent/license/offline/demo no-network и др.). Есть только частичные тесты (`test_case_public.py`, `test_vision.py` и др.).
- **Frontend tests/E2E**: нет vitest/jest/playwright/cypress, нет component/E2E/security тестов.
- **DB/migrations**: нет Alembic/SQLAlchemy моделей/репозиториев в видимой структуре backend (MVP in-memory/mock-подход по факту тестов/кода); персистентность сессий не подтверждена тестами.
- **CI quality gates**: только `pages.yml`; нет CI для pytest/tsc/build/validate_content/render_atlas/contract tests.
- **Docker**: нет Dockerfile/docker-compose.
- **Demo parity / no-network automated checks**: не автоматизированы.

## 7. Ограничения фиксации

- Тяжёлые/долгие интеграционные стенды не запускались (их нет в репозитории). Запущены только команды, перечисленные в задаче + базовые проверки наличия артефактов.
- Сетевые/внешние сервисы не требовались; реальные LLM/embedding/ASR/TTS не проверялись (в проекте mock-провайдеры).
- Временные артефакты сборки появились в `frontend/dist/` (результат `npm run build`) — не коммитить/не удалялось в рамках отчёта; `backend/.pytest_cache` может обновляться pytest.
- Незакоммиченные изменения пользователя не откатывались и не включались в отчёт как сделанные в T0.0.

## Актуальное состояние (дополнение, 2026-12-27)

- **Ветка/коммит:** `feat/full-readiness`, `ab5fec4` (волна 4; ранее `d69ec33`), рабочее дерево после коммитов чистое.
- **Backend:** `cd backend; .\.venv\Scripts\python.exe -m pytest -q` → **192 passed, 1 skipped, 2 warnings** (193 теста собрано; warnings — deprecation из зависимостей, не из кода проекта). `ruff check app tests scripts migrations` и `mypy app` — чисто.
- **Frontend:** `tsc --noEmit` — OK; demo-сборка (`VITE_DEMO_MODE=true`, `VITE_BASE_PATH=/`) — OK (manualChunks: отдельные `atlas`/`three`/`react-vendor`/`vendor`); `node scripts/check_3d_bundle.mjs` — PASS (3D/atlas-чанки в лимите, внешних загрузок нет).
- **Контент/атлас:** `python scripts/validate_documentation.py` → PASS (55 форм, 6 файлов, 5 шаблонов); `validate_content.py` → PASS (3/3 кейса); `validate_atlas.py` → PASS (7 записей); `sync_demo_documentation.mjs --check` и `sync_demo_content.mjs --check` → OK.
- **Кодировка:** `node scripts/check_text_encoding.mjs` → OK (235 файлов, маркеры не найдены).
- **Guard'ы рабочего стола:** `node scripts/check_workspace_guards.mjs` → 32/32 OK.
- **Чат-интейк:** `node scripts/check_chat_intake.mjs` → 149/149 OK.
- **E2E на свежей demo-сборке (preview :4194):** `node scripts/check_documents_workspace.mjs --base http://127.0.0.1:4194 --no-shots` → **184/184 OK**; `node scripts/check_landing.mjs --base http://127.0.0.1:4194 --no-shots` → **67/67 OK**.
- **Требует ручной проверки:** скринридер/клавиатура, узкие экраны 320/360 px и контраст на реальном рендере; реальный запуск install/start/health/stop на чистой машине; реальная LLM/GPU (mock-only).
- **Исторический контекст:** числа и наблюдения T0.0 выше относятся к 2026-12-10 (`10efbee`, `feat/redesign-engineering`) и сохранены как срез.
