# FRONTEND ACCEPTANCE — факт-проверка (T0.0)

> **Исторический срез T0.0 сохранён ниже без переписывания.** Актуальное состояние на 2026-12-27 зафиксировано в разделе «Актуальное состояние (дополнение)» в конце файла.

Дата проверки: 2026-12-10 (локальная среда).
Репозиторий: `D:\praktikum-iyubip`, ветка `feat/redesign-engineering`.
Ограничение: код/конфиги/контент не менялись; менялся только этот отчёт. Артефакты сборки в `frontend/dist` появились/обновились в ходе проверок (см. раздел 2/3).

## Область проверки

Прочитано (по задаче): `AGENTS.md`, `frontend/DESIGN_CONTRACT.md`, `frontend/package.json`, `frontend/vite.config.ts`, `docs/PROJECT_OVERVIEW.md` (§14 «Контракты, которые нельзя ломать», §17 «Чек-лист анализа новой функции»).

Примечание по ТЗ: в репозитории не найден отдельный документ с буквальным названием «ТЗ» и нумерацией 14.1/14.6. В `docs/PROJECT_OVERVIEW.md` есть §14 (пункты 1–8) и §17; в `docs/audit/TEST_BASELINE.md` есть ссылка на «ТЗ (раздел 14.1 / контекст)». Фактические требования §14/§17 из PROJECT_OVERVIEW учтены ниже; пункты «14.1/14.6» как отдельные подпункты ТЗ — не подтверждены отдельным файлом (не проверено по первоисточнику ТЗ).

## 1. TypeScript (`npx tsc --noEmit`)

Команда (PowerShell): `cd frontend; npx tsc --noEmit 2>&1; Write-Output "EXIT_CODE=$LASTEXITCODE"`

Результат:
- Exit code: `0`
- Ошибок/вывода компилятора: нет (пустой вывод, только код выхода).

Окружение: Node `v24.14.0`, npm `11.9.0`.

## 2. Обычная сборка (`npm run build`)

Команда: `cd frontend; npm run build` (вывод сохранён в temp, exit code проверен).
- Exit code: `0`
- Время (по выводу Vite): `built in 15.49s` (повторная сборка после первого прогона; первый прогон в этой сессии с `Measure-Command` занял 86.18 с суммарно, включая `tsc`+`vite`).
- Предупреждения: есть предупреждения CSS-minify от esbuild (сборка не упала):

```
▲ [WARNING] Expected identifier but found whitespace [css-syntax-error]
    <stdin>:2:12:
      2 │    Зоны: верхняя панель, контекст, чат ...
▲ [WARNING] Unexpected "/" [css-syntax-error]
    <stdin>:2:86:
      2 │ ...ь, контекст, чат и действия/хроника. */
```

Источник предупреждения подтверждён по исходнику: `frontend/src/pages/CaseSession.css`, строки 1–2 содержат битый комментарий (строка 2 — текст без открывающего `/*`, но с закрывающим `*/`).

Таблица чанков (реальный вывод Vite):

| Файл | Raw | Gzip |
|---|---:|---:|
| `dist/index.html` | 2.45 kB | 0.67 kB |
| `dist/assets/NotFound-BSIZ6BX6.css` | 7.35 kB | 1.88 kB |
| `dist/assets/Compare-CzaQ_PTm.css` | 7.83 kB | 1.73 kB |
| `dist/assets/Vision-C97JuW92.css` | 9.92 kB | 2.16 kB |
| `dist/assets/Debrief-C2o0Jggw.css` | 10.32 kB | 2.21 kB |
| `dist/assets/Models-Bh3G5hdW.css` | 12.18 kB | 2.31 kB |
| `dist/assets/Landing-CK0-mxG8.css` | 12.46 kB | 2.83 kB |
| `dist/assets/ExplainPages--ca9REHM.css` | 12.69 kB | 2.31 kB |
| `dist/assets/CaseSession-DgGOIyE9.css` | 14.58 kB | 3.20 kB |
| `dist/assets/CaseLibrary-Cjpmm8uL.css` | 15.55 kB | 3.22 kB |
| `dist/assets/index-DWQ-RD4y.css` | 64.36 kB | 12.12 kB |
| `dist/assets/Card-DenAfXfk.js` | 0.28 kB | 0.22 kB |
| `dist/assets/Skeleton-ff_2uTsE.js` | 0.39 kB | 0.29 kB |
| `dist/assets/EmptyState-DH-teZXh.js` | 0.42 kB | 0.24 kB |
| `dist/assets/Callout-wf3cEDbN.js` | 0.48 kB | 0.27 kB |
| `dist/assets/Stat-Cvf0Tt5a.js` | 0.50 kB | 0.28 kB |
| `dist/assets/SectionHeader-DnjCPhNg.js` | 0.57 kB | 0.29 kB |
| `dist/assets/Field-C55fJmIR.js` | 0.87 kB | 0.50 kB |
| `dist/assets/AsyncState-nLmMhgcx.js` | 1.05 kB | 0.62 kB |
| `dist/assets/Reveal-xMGP1Miz.js` | 1.21 kB | 0.62 kB |
| `dist/assets/Badge-DBclgalr.js` | 3.30 kB | 1.75 kB |
| `dist/assets/NotFound-DBgGGlih.js` | 5.14 kB | 1.72 kB |
| `dist/assets/Compare-DfzgKOdC.js` | 9.54 kB | 4.06 kB |
| `dist/assets/ExplainIndex-FshW2ACi.js` | 9.85 kB | 3.54 kB |
| `dist/assets/Vision-BvNHQBlJ.js` | 10.31 kB | 3.97 kB |
| `dist/assets/Debrief-DRqqmy9e.js` | 13.10 kB | 4.24 kB |
| `dist/assets/Models-COf1Nq5k.js` | 14.53 kB | 4.13 kB |
| `dist/assets/CaseLibrary-CwYXCTuV.js` | 15.46 kB | 4.27 kB |
| `dist/assets/ExplainDetail-Bzi7krzd.js` | 16.29 kB | 5.40 kB |
| `dist/assets/Landing-C3Fi3NDS.js` | 16.81 kB | 5.35 kB |
| `dist/assets/CaseSession-COAbRL1u.js` | 16.96 kB | 5.58 kB |
| `dist/assets/ExplainPages-BEexyUKn.js` | 51.33 kB | 16.85 kB |
| `dist/assets/index-B1kIFtj4.js` (entry) | 188.32 kB | 61.49 kB |

## 3. Demo-сборка (`VITE_DEMO_MODE=true`)

Команды (PowerShell):
- `$env:VITE_DEMO_MODE="true"; npm run build ...; $code=$LASTEXITCODE; Remove-Item Env:VITE_DEMO_MODE -ErrorAction SilentlyContinue`
- Переменная после сборки очищена: `DEMO_VAR=` (пусто), exit code сборки `0`.

Результат:
- Exit code: `0`
- Время (по выводу Vite): `built in 28.85s`
- Те же 2 предупреждения CSS-minify (`CaseSession.css`, битый комментарий) — повторяются.

Таблица чанков (реальный вывод Vite, demo):

| Файл | Raw | Gzip |
|---|---:|---:|
| `dist/index.html` | 2.45 kB | 0.67 kB |
| `dist/assets/NotFound-BSIZ6BX6.css` | 7.35 kB | 1.88 kB |
| `dist/assets/Compare-CzaQ_PTm.css` | 7.83 kB | 1.73 kB |
| `dist/assets/Vision-C97JuW92.css` | 9.92 kB | 2.16 kB |
| `dist/assets/Debrief-C2o0Jggw.css` | 10.32 kB | 2.21 kB |
| `dist/assets/Models-Bh3G5hdW.css` | 12.18 kB | 2.31 kB |
| `dist/assets/Landing-CK0-mxG8.css` | 12.46 kB | 2.83 kB |
| `dist/assets/ExplainPages--ca9REHM.css` | 12.69 kB | 2.31 kB |
| `dist/assets/CaseSession-DgGOIyE9.css` | 14.58 kB | 3.20 kB |
| `dist/assets/CaseLibrary-Cjpmm8uL.css` | 15.55 kB | 3.22 kB |
| `dist/assets/index-DWQ-RD4y.css` | 64.36 kB | 12.12 kB |
| `dist/assets/Card-2CmK8eX-.js` | 0.28 kB | 0.22 kB |
| `dist/assets/Skeleton-BS47Da9P.js` | 0.39 kB | 0.29 kB |
| `dist/assets/EmptyState-CyayGw23.js` | 0.42 kB | 0.24 kB |
| `dist/assets/Callout-Conx3B7f.js` | 0.48 kB | 0.27 kB |
| `dist/assets/Stat-sie3CbO0.js` | 0.50 kB | 0.27 kB |
| `dist/assets/SectionHeader-COe1AFkY.js` | 0.57 kB | 0.29 kB |
| `dist/assets/Field-Ba6hHorj.js` | 0.87 kB | 0.50 kB |
| `dist/assets/AsyncState-wn2Npzqo.js` | 1.05 kB | 0.62 kB |
| `dist/assets/Reveal-Co44tfdT.js` | 1.21 kB | 0.62 kB |
| `dist/assets/NotFound-DFgxKz2N.js` | 5.14 kB | 1.72 kB |
| `dist/assets/Compare-DpDjJuVd.js` | 9.54 kB | 4.05 kB |
| `dist/assets/ExplainIndex-yZW2t-v2.js` | 9.85 kB | 3.54 kB |
| `dist/assets/Vision-BnYvM7lJ.js` | 10.29 kB | 3.96 kB |
| `dist/assets/Debrief--QS3tSiZ.js` | 13.10 kB | 4.24 kB |
| `dist/assets/Models-D5i4GjSa.js` | 14.53 kB | 4.13 kB |
| `dist/assets/CaseLibrary-MxAMh0QE.js` | 15.46 kB | 4.27 kB |
| `dist/assets/ExplainDetail-BrTNaKcm.js` | 16.29 kB | 5.40 kB |
| `dist/assets/Landing-R2WWudTn.js` | 16.81 kB | 5.35 kB |
| `dist/assets/CaseSession-BjBs-vpD.js` | 17.11 kB | 5.67 kB |
| `dist/assets/Badge-BxacoMwg.js` | 32.82 kB | 12.92 kB |
| `dist/assets/ExplainPages-BEexyUKn.js` | 51.33 kB | 16.85 kB |
| `dist/assets/index-KjBlvMjR.js` (entry) | 188.36 kB | 61.52 kB |

Наблюдение: в demo-сборке заметно вырос `Badge-*.js` (3.30 kB → 32.82 kB raw) и немного `CaseSession` (16.96 → 17.11 kB raw); entry почти идентичен.

## 4. Проверка demo-сборки на внешние сетевые обращения

Проверка выполнена Python-скриптом (UTF-8) по `frontend/dist/assets/*.js` (состояние dist на момент проверки = demo-сборка, подтверждено наличием `index-KjBlvMjR.js`).
Шаблон: `https?://` (исключая `w3.org`/`xmlns`).

Найдено 8 совпадений, **все классифицированы как данные/ссылки UI, не runtime-вызовы**:

| Файл | URL | Классификация |
|---|---|---|
| `Badge-BxacoMwg.js` | `https://huggingface.co/google` | данные (`source_url` в реестре моделей) |
| `Badge-BxacoMwg.js` | `https://huggingface.co/google` | данные (`source_url`) |
| `Badge-BxacoMwg.js` | `https://huggingface.co/OpenMed/Qwen3.5-2B-MedVL` | данные (`source_url`) |
| `Badge-BxacoMwg.js` | `https://huggingface.co/BAAI/bge-m3` | данные (`source_url`) |
| `Badge-BxacoMwg.js` | `https://github.com/SYSTRAN/faster-whisper` | данные (`source_url`) |
| `Badge-BxacoMwg.js` | `https://github.com/snakers4/silero-models` | данные (`source_url`) |
| `index-KjBlvMjR.js` | `https://reactjs.org/docs/error-decoder.html?invariant=` | строка сообщения об ошибке React runtime (не сетевой вызов приложения) |
| `index-KjBlvMjR.js` | `https://github.com/Eagle1man/praktikum-iyubip` | ссылка в UI (footer), не API-вызов |

`http://` (не https) совпадений: 0. Вызовов `fetch`/XHR/WebSocket к внешним доменам по этому grep-признаку не обнаружено. (Проверка ограничена строковым поиском URL-литералов в JS-бандле; динамически собираемые URL не анализировались.)

## 5. Аудит CSS (className в TSX ↔ селекторы в CSS)

Метод: Python-скрипт (UTF-8). Собраны строковые className-токены из `frontend/src/**/*.tsx` (литералы/шаблонные строки, статические части) и селекторы классов из `frontend/src/**/*.css`.
Ограничение метода: динамические классы (`cs-msg--${role}`, `cases-callout--${tone}` и т.п.) дают ложные «не определён/не используется»; результат ниже — факт скрипта + ручная проверка ключевых случаев.

Итоги скрипта:
- TSX файлов: 35, CSS файлов: 18
- Уникальных className-токенов в TSX: 868
- Уникальных определённых CSS-классов: 959
- Используется, но не определено (по скрипту): 39
- Определено, но не используется (по скрипту): 130

### 5.1 Используется, но не определён (проверено вручную)

Реальные проблемы (не артефакты парсинга):
- `btn-primary` — используется в `frontend/src/pages/Compare.tsx:272` (`className="btn btn-primary"`), в CSS определён `btn--primary` (`frontend/src/components/ui/ui.css:65`), но не `btn-primary`. Кнопка не получит primary-стиль.
- `btn-secondary` — используется в `frontend/src/pages/CaseSession.tsx:254`, `frontend/src/pages/Compare.tsx:275` (`btn btn-secondary`), в CSS определён `btn--secondary` (`ui.css:76`), но не `btn-secondary`.
- `cases-head__main` — `frontend/src/pages/CaseLibrary.tsx:299`, определения в `CaseLibrary.css` нет.
- `cases-callout__content` — `frontend/src/pages/CaseLibrary.tsx:415`, определения нет (есть `cases-callout__icon/bar/body`, но не `__content`).
- `compare-lose__body` — `frontend/src/pages/Compare.tsx:230`, определения в `Compare.css` нет.
- `cs-chat-meta` — `frontend/src/pages/CaseSession.tsx:513`, определения в `CaseSession.css` нет (есть `cs-chat-meta__count`).
- `debrief-comment-cell` — `frontend/src/pages/Debrief.tsx:271`, определения нет (есть `debrief-comment-cell__muted`).
- `debrief-score-cell` — `frontend/src/pages/Debrief.tsx:248`, определения нет (есть `debrief-score-cell__inner`).
- `explain-detail-card` (базовый) — `frontend/src/explain/ExplainerDiagram.tsx:564`, базового правила нет (есть только `__eyebrow/__label/__description/__review`).
- `explain-grid` (базовый) — `frontend/src/explain/ExplainerDiagram.tsx:405`, базового правила нет (есть `explain-grid__pattern`).
- `explain-step` (базовый) — `frontend/src/explain/ExplainerDiagram.tsx:624`, собственного правила нет (упоминается только в селекторе print в `styles/print.css:436`).
- `is-visible` — `frontend/src/explain/ExplainerDiagram.tsx:198`, определения в CSS не найдено.
- `is-missed` / `is-passed` — `frontend/src/pages/Debrief.tsx:294`, определений нет.
- `models-hero__eyebrow/lead/title` — `frontend/src/pages/Models.tsx:217/222/228`, определений нет.
- `models-loading` (базовый) — `frontend/src/pages/Models.tsx:316`, определения нет (есть `models-loading__grid`).
- `tabs__label` — `frontend/src/components/ui/Tabs.tsx:81`, определения в `ui.css` нет.
- `vision-form` (базовый) — `frontend/src/pages/Vision.tsx:196`, определения нет (есть `vision-form__body`).
- `vision-result__limitations` — `frontend/src/pages/Vision.tsx:393`, определения нет.

Артефакты парсинга (не считать дефектом CSS): `,`, `.filter(Boolean)`, `.join(`, `:`, `?`, `]`, `all`, `busy`, `file`, `ghost`, `lg`, `sm`, `primary`, `secondary`, `muted`, `page`, `cases-callout--`, `cs-msg--` (динамические/фрагменты выражений).

### 5.2 Определено, но не используется (примеры; только количество + примеры)

Количество (по скрипту): 130. Значительная часть — ложные срабатывания из-за динамической сборки имён (`btn--primary/secondary`, `badge--*`, `cs-msg--system/examiner/...`, `diagram-tone--*`, `card--*`, `callout--*` и т.п.). Примеры из отчёта скрипта: `badge--accent`, `badge--danger`, `btn--primary`, `btn--secondary`, `callout--warning`, `cs-msg--examiner`, `diagram-tone--primary`, `explain-card__link`, `explain-filters`, `route-fallback__eyebrow` (и др.). Требует ручной верификации перед удалением.

## 6. Аудит кодировки (UTF-8, mojibake)

Метод: Python-скрипт (`encoding='utf-8'`), проверка файлов `frontend/src/**`, `frontend/index.html`, `frontend/public/**`.

- Файлов проверено: 81.
- Невалидный UTF-8: не обнаружен.
- Символ замены U+FFFD: не обнаружен.
- Mojibake-паттерны (`Ð/â€/Ã/Â` в типичных артефактах): не обнаружены.
- Подозрительные последовательности `??` (признак потери кириллицы): обнаружены в 4 файлах исходников + их копиях в `dist`.

| Файл | `??` (кол-во) | Кириллица найдена | Статус |
|---|---:|---:|---|
| `frontend/index.html` | 300 | нет (0) | **повреждён**: meta/title/тексты заменены на `?` |
| `frontend/public/og.svg` | 76 | нет (0) | **повреждён**: aria-label/текст SVG заменены на `?` |
| `frontend/public/site.webmanifest` | 88 | нет (0) | **повреждён**: name/short_name/description заменены на `?` |
| `frontend/public/favicon.svg` | 5 | нет (0) | **повреждён**: aria-label заменён на `?` |
| `frontend/dist/index.html`, `dist/og.svg`, `dist/favicon.svg` | 76/18/1 runs | нет | отражают повреждённый source |

Пример (факт, из `frontend/index.html`): `content="[повреждённый текст] ..."` вместо русского описания.

Файлы `frontend/src/**` с `??`: совпадения соответствуют легитимному оператору nullish coalescing (`??`) в TS/TSX (проверено по контексту); кириллица в исходниках `src` читается как UTF-8.

## 7. Дизайн-контракт — факты по коду

### 7.1 Юридический дисклеймер на всех страницах
- `frontend/src/components/Layout.tsx:5` импортирует `DISCLAIMER` из `../constants`; рендерит в футере (`:364`), плюс предупреждение в шапке (`:342-358`, `role="note"`).
- `frontend/src/App.tsx:26-38` — все маршруты вложены в `<Route element={<Layout />}>` (включая `*` NotFound).
- Текст дисклеймера (`frontend/src/constants.ts`): «Учебная симуляция. Не медицинское изделие. Не заменяет врача/специалиста. Решение принимает преподаватель.»
- Статус: **ok** (глобально через Layout).

### 7.2 Цветовые литералы в страничных CSS (только `var(--...)`)
Проверка `frontend/src/pages/*.css` на hex/rgb(a)/hsl(a) литералы (вне комментариев):
- `CaseLibrary.css` — **нарушение** (13 совпадений, rgba).
- `CaseSession.css` — **нарушение** (14 совпадений, rgba + `#ffb4aa`).
- `Compare.css` — **нарушение** (7 совпадений, rgba + `#121c24`).
- `Debrief.css` — **нарушение** (33+ совпадений, включая `#fff/#000/#222/#444/#666/#f2f2f2` в print-блоке).
- `ExplainPages.css` — **нарушение** (11 совпадений, hex + rgba; при этом есть fallback вида `var(--primary, #3fd9be)` — литерал всё равно присутствует).
- `Landing.css` — **нарушение** (7 совпадений, rgba).
- `Models.css` — **нарушение** (7 совпадений, rgba).
- `NotFound.css` — **нарушение** (10 совпадений, rgba).
- `Vision.css` — **нарушение** (3 совпадения, rgba).
Итого: **0/9 страничных CSS без цветовых литералов**.

### 7.3 Радиусы (нулевые/почти нулевые)
- Токены (`frontend/src/styles/tokens.css:67-70`): `--r-0:0px; --r-1:2px; --r-2:4px; --r-3:6px; --r-pill:999px`.
- Поиск `border-radius > 8px` (кроме pill/999px/50%) по всем `frontend/src/**/*.css`: совпадений не найдено.
- Статус: **ok** (по факту значений).

### 7.4 Моно-метки
- Глобальный класс `.mono` и токен `--font-mono` определены (`styles/tokens.css:58`, `styles/base.css:222-225`).
- `kicker` использует mono (`styles/base.css:227-235`).
- Статус: **ok** (механизм присутствует; визуальная оценка не выполнялась).

### 7.5 Прочие контрактные ограничения (факт)
- Новые npm-зависимости: не обнаружены (`package.json` — только react/react-dom/react-router-dom + vite/ts/types). **ok**.
- `src/api/client.ts`, `src/types.ts`, `src/api/demo.ts`, `src/main.tsx`, `vite.config.ts`, `package.json` — в списке изменённых/неотслеживаемых `git status` не фигурируют. **ok** (не менялись в редизайне по видимости статуса).
- Внешние шрифты/CDN в `index.html`/`src`: сетевых URL на шрифты не найдено; используются системные fallback (`Inter/Segoe UI/...`, `JetBrains Mono/Cascadia Mono/Consolas`). **ok**.
- Emoji как иконки: не проверялось полнотекстовым семантическим анализом; по grep очевидных emoji-паттернов целенаправленно не искал. **не проверено**.

## 8. Доступность и мобильность (факты по коду)

Положительные факты:
- Skip-link: `frontend/src/components/Layout.tsx:267-269` (`<a className="skip-link" href="#main-content">`).
- Landmark/семантика: `main id="main-content"`, `aside aria-label`, `nav aria-label`, `footer`, `role="status"`, `role="note"`.
- Focus-visible: глобально в `styles/base.css:131` + точечно в `shell.css`, `explain.css`, страницах (CaseSession/Vision/NotFound/CaseLibrary/Models/ExplainPages/Debrief).
- `prefers-reduced-motion`: обработка в `styles/base.css` (2 места), `motion/motion.css`, `motion/usePrefersReducedMotion.ts`, `explain/ExplainerDiagram.tsx` (JS + media query), CSS страниц (Vision/NotFound/CaseSession/CaseLibrary/Compare/Models/ExplainPages/Debrief).
- Drawer: состояние `menuOpen`, `aria-expanded`, `aria-controls`, `aria-haspopup`, overlay, Escape + focus trap, возврат фокуса на кнопку (`Layout.tsx:156-261, 313-333, 384-454`).
- Клавиатура в Explainer: кнопки/управление слоями/точками/шагами имеют `aria-label`/`aria-pressed`/`aria-current` (`ExplainerDiagram.tsx`).
- Мобильные контрольные точки в CSS: media queries присутствуют (например 520/640/760/900/980/1100/1180/1280px в разных файлах); есть явные tap-target >=44px в base/pages/components.

Ограничения/риски (факты):
- Минимальные размеры тапа подтверждены точечно (44px найдено в base/shell/pages), но **не доказано** для всех интерактивных элементов (полный инвентарный обход не делался).
- Реальная работа drawer/клавиатуры/скринридера в браузере **не проверялась** (только статический анализ кода).
- Контраст цветов не измерялся инструментально. **не проверено**.
- `Vision.tsx`/формы: есть aria-label/role=status местами; полнота label/описаний для всех контролов не подтверждена полным проходом.

## 9. Итоговая таблица

| Требование | Статус | Файл/доказательство |
|---|---|---|
| `npx tsc --noEmit` проходит | ok | `frontend/`, exit code 0 |
| `npm run build` проходит | ok (с предупреждениями) | exit code 0; 2 CSS-minify warnings |
| `VITE_DEMO_MODE=true npm run build` проходит | ok (с предупреждениями) | exit code 0; env очищен после прогона |
| Demo-сборка без внешних сетевых вызовов | ok (по URL-литералам) | 8 совпадений `https://` — все данные/UI/React error string; `http://` = 0 |
| Дисклеймер на всех страницах | ok | `frontend/src/components/Layout.tsx`, `frontend/src/constants.ts`, `frontend/src/App.tsx` |
| Цветовые литералы отсутствуют в страничных CSS | **нарушение** | все 9 файлов `frontend/src/pages/*.css` содержат hex/rgba |
| Нулевые/почти нулевые радиусы | ok | `frontend/src/styles/tokens.css` (`0/2/4/6/999px`), поиск >8px пуст |
| Моно-метки | ok | `styles/tokens.css`, `styles/base.css` (`.mono`, `.kicker`) |
| Focus-visible | ok | `styles/base.css`, `shell.css`, `explain.css`, страницы |
| `prefers-reduced-motion` | ok | `styles/base.css`, `motion/*`, `ExplainerDiagram.tsx`, CSS страниц |
| Drawer доступен с клавиатуры / aria | ok (по коду) | `Layout.tsx` (focus trap, Escape, aria-expanded/controls) |
| Минимальные размеры тапа | ok (точечно) | `min-height:44px` в base/shell/pages; полный инвентарь не делался |
| Кодировка UTF-8 без mojibake | **нарушение** | `frontend/index.html`, `frontend/public/favicon.svg`, `frontend/public/og.svg`, `frontend/public/site.webmanifest` (кириллица заменена на `?`) |
| CSS без битых конструкций | **нарушение** | `frontend/src/pages/CaseSession.css:1-2` (осиротевший `*/`, warning при сборке) |
| Согласованность className ↔ CSS | **нарушение** | `btn-primary/btn-secondary` и др. (см. §5.1) |
| Контракт «не менять api/types/demo/main/vite.config/package.json» | ok (по git status) | файлы отсутствуют в изменённых |
| Новые npm-зависимости | ok | `frontend/package.json` |

## 3 блокера

1. **Повреждена кодировка пользовательских текстов в публичных файлах**: `frontend/index.html`, `frontend/public/og.svg`, `frontend/public/site.webmanifest`, `frontend/public/favicon.svg` — кириллица заменена на `?` (валидный UTF-8, но контент потерян). Это ломает title/description/OG/manifest для реального UI.
2. **Битый CSS-комментарий в `CaseSession.css`** (`frontend/src/pages/CaseSession.css:1-2`): строка `Зоны: ... */` без открывающего `/*`. Vite/esbuild выдаёт CSS syntax warnings на каждой сборке; поведение минификатора формально не гарантировано.
3. **Несоответствие контракту «стили только через токены» в страничных CSS**: во всех 9 `frontend/src/pages/*.css` есть hardcoded `rgba`/hex (включая цвета ошибок/акцентов/print). Это системное нарушение DESIGN_CONTRACT §1 п.8 и п.7 проверки.

## 5 главных нарушений (кроме блокеров/с пересечением)

1. `btn-primary`/`btn-secondary` используются вместо определённых `btn--primary`/`btn--secondary` (`Compare.tsx:272,275`, `CaseSession.tsx:254`, `ui.css:65,76`) — визуально неверные кнопки.
2. Незадекларированные/несуществующие классы в реальных компонентах (`cases-head__main`, `compare-lose__body`, `cs-chat-meta`, `debrief-score-cell`, `debrief-comment-cell`, `models-hero__*`, `vision-form`, `tabs__label`, `is-visible` и др., см. §5.1) — мёртвые хуки/риск расхождения вёрстки.
3. Демо-бандл содержит данные/ссылки на внешние домены в контенте (HuggingFace/GitHub) — сетевых вызовов нет, но присутствие внешних URL в артефакте требует осознанного решения (сейчас классифицировано как данные/UI-ссылка).
4. Предупреждения сборки игнорируются (build зелёный, но не «чистый»): CSS syntax warnings воспроизводятся стабильно в обычной и demo-сборке.
5. Аудит доступности неполный по runtime: клавиатура/скринридер/реальные тач-таргеты на 360/768/1024/1440 не проверялись в браузере (только статический анализ). Контраст не измерялся.

## Размеры entry-чанка (до/после)

| Состояние | Entry JS | Raw | Gzip |
|---|---|---:|---:|
| До (артефакт в `frontend/dist` на момент начала проверки) | `assets/index-DCaay6XD.js` | 189964 B (185.51 kB) | не измерялся (файл перезаписан сборкой) |
| После — обычная сборка | `dist/assets/index-B1kIFtj4.js` | 188.32 kB | 61.49 kB |
| После — demo-сборка (`VITE_DEMO_MODE=true`) | `dist/assets/index-KjBlvMjR.js` | 188.36 kB | 61.52 kB |

Примечание: «до» — это ранее лежавший артефакт в `dist` (время 2026-12-10 09:06:13, размер 189964 B), не отдельный эталонный бенчмарк «до редизайна». Для честного before/after по редизайну нужен артефакт/замер из базовой ветки.

## Непроверено / ограничения

- Визуальный рендер страниц, фактическая работа drawer/форм/переходов в браузере.
- Lighthouse/контраст/реальная клавиатурная навигация по всем контролам.
- Мобильные брейкпоинты 360/768/1024/1440 — только наличие media queries/min-height в CSS, без прогона в устройстве/эмуляторе.
- Динамически формируемые сетевые URL (проверка только по строковым литералам `http(s)://` в бандле).
- Полный семантический аудит «нет emoji вместо иконок» и «нет выдуманных клинических фактов в UI-текстах».
- Первоисточник «ТЗ 14.1/14.6» как отдельный документ.

---

## 12. Статус исправлений после приёмки (2026-12-10)

Проверка проводилась до исправлений. Ниже — что закрыто и что осталось.

| Находка | Статус | Что сделано |
|---|---|---|
| Кириллица в `frontend/index.html`, `frontend/public/favicon.svg`, `og.svg`, `site.webmanifest` заменена на `?` | **исправлено** | Текст восстановлен по проверенным источникам (`git show HEAD:frontend/index.html`) и фактам проекта. Повторный скан всех 158 файлов `.ts/.tsx/.css/.html/.svg/.json/.md/.py` — последовательностей `?` `?` `?` в коде и контенте нет |
| Битый CSS-комментарий `pages/CaseSession.css:1-2` | **исправлено** | Комментарий закрыт корректно; предупреждения `css-syntax-error` при сборке исчезли |
| Классы кнопок `btn-primary` / `btn-secondary` вместо `btn--primary` / `btn--secondary` | **исправлено** | `pages/CaseSession.tsx:254`, `pages/Compare.tsx:272,275` |
| 15 классов используются в разметке, но правил нет | **исправлено** | Добавлены базовые правила: `cases-head__main`, `cases-callout__content`, `compare-lose__body`, `cs-chat-meta`, `debrief-score-cell`, `debrief-comment-cell`, `explain-grid`, `explain-detail-card`, `explain-step`, `models-hero__eyebrow/title/lead`, `models-loading`, `tabs__label`, `vision-form`, `vision-result__limitations` |
| Твёрдые цвета (`#hex`) вместо токенов | **исправлено** | 92 вхождения заменены на `var(--token)`; добавлены 5 производных токенов (`--danger-strong`, `--info-deep`, `--success-deep`, `--danger-deep`, `--surface-raised`) |
| `rgba(...)` вместо токенов | **частично, осознанно** | Осталось 74 уникальных alpha-значения. Семантических токенов для произвольных прозрачностей нет; создание 74 токенов ухудшило бы читаемость. Зафиксировано как известное отклонение от «только токены» с планом: ввести шкалу `--alpha-*` при следующей правке палитры |
| Печатные цвета `#000`, `#222`, `#333` в `pages/Debrief.css` | **оставлено намеренно** | Все 32 вхождения внутри `@media print`: печать обязана быть чёрным по белому, токены тёмной темы там неприменимы |
| `frontend/public/404.html` (мёртвый код) | **удалено** | Файл перезаписывался копией `index.html` в `vite.config.ts` и в CI; оставлена одна схема SPA-fallback |

Повторная проверка после исправлений:

- `npx tsc --noEmit` — exit 0;
- `npm run build` — exit 0, предупреждений `css-syntax-error` нет, entry `188.32 kB` (gzip `61.50 kB`);
- demo-сборка (`VITE_DEMO_MODE=true`, `VITE_BASE_PATH=/praktikum-iyubip/`) — exit 0, entry `188.42 kB` (gzip `61.54 kB`);
- `backend: pytest -q` — 36 passed;
- аудит классов: все реальные классы из разметки определены в CSS (остаток отчёта — имена переменных внутри шаблонных строк).

## Актуальное состояние (дополнение, 2026-12-27)

- **Ветка/коммит:** `feat/full-readiness`, `ab5fec4` (волна 4), рабочее дерево после коммитов чистое.
- **Проверки, выполненные в этой сессии:** `node scripts/check_text_encoding.mjs` → OK (235 файлов, маркеры не найдены); `python scripts/validate_documentation.py` → PASS (55 форм, 6 файлов, 5 шаблонов); `validate_content.py` → PASS; `validate_atlas.py` → PASS (7 записей); `sync_demo_documentation.mjs --check` / `sync_demo_content.mjs --check` → OK; `check_workspace_guards.mjs` → 32/32; `check_chat_intake.mjs` → 149/149; `backend pytest -q` → 192 passed, 1 skipped; `tsc --noEmit` → OK; demo-сборка → OK; `check_3d_bundle.mjs` → PASS.
- **Браузерные проверки на свежей demo-сборке (preview :4194):** `check_landing.mjs --no-shots` → 67/67 OK; `check_documents_workspace.mjs --no-shots` → 184/184 OK.
- **Остаётся ручной проверке:** скринридер/клавиатура, ширины 320/360 px и контраст на реальном рендере, WebGL-отсутствие, мобильные жесты.
- **Фактические UI/маршруты на ab5fec4:** светлая тема UI v2 «Клиническая бумага», шапка `.app-header` (не `shell-rail`), публичные маршруты включают `/for-hospitals`, `/documentation`, `/login`; атлас — 7 записей манифеста (`frontend/src/atlas/manifest.json`).
- **Исторический контекст:** находки и числа T0.0 выше относятся к 2026-12-10 и сохранены как срез; часть из них была помечена исправленной в разделе 12.
