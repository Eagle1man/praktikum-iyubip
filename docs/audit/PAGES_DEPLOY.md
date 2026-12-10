# Аудит деплоя GitHub Pages (demo)

Дата проверки: 2026-06-10  
Ветка: `feat/redesign-engineering` (рабочее дерево грязное; изменения в рамках задачи — только этот отчёт и `frontend/public/404.html`)  
Коммиты/push не выполнялись.

## 1. Что проверялось

Файлы (только чтение, кроме явно разрешённого создания 404.html):
- `.github/workflows/pages.yml`
- `frontend/vite.config.ts`
- `frontend/package.json`
- `frontend/index.html`
- `frontend/public/*`
- `frontend/src/App.tsx`, `frontend/src/main.tsx`, `frontend/src/components/Layout.tsx`
- `frontend/src/api/client.ts` (проверка demo-режима на сетевые вызовы)
- `README.md`

## 2. Роутер и база (факты)

- Роутер: `BrowserRouter` из `react-router-dom` (`frontend/src/main.tsx:4,27`).
- `HashRouter` / `createBrowserRouter` не используются (`rg` по `frontend/src` — совпадений нет).
- Базовый путь берётся из Vite: `const baseUrl = import.meta.env.BASE_URL;` и нормализуется в `basename` для `BrowserRouter` (`frontend/src/main.tsx:22-24`). Для корня (`/`) basename остаётся `/`, для подкаталога хвостовой `/` отрезается (`/praktikum-iyubip`).
- Vite `base` задаётся из `VITE_BASE_PATH` с дефолтом `/`: `base: env.VITE_BASE_PATH || "/"` (`frontend/vite.config.ts:26`).
- Для GitHub Pages CI передаёт `VITE_BASE_PATH=/praktikum-iyubip/` (`.github/workflows/pages.yml:35`).
- Маршруты (`frontend/src/App.tsx`): `/`, `/app`, `/cases`, `/cases/:id`, `/sessions/:id/debrief`, `/explain`, `/explain/:slug`, `/models`, `/vision`, `/compare`, `*` (NotFound). Все маршруты относительные, вложены в `<Route element={<Layout />}>` — совместимо с basename.

## 3. Абсолютные `/...` пути: проверка на ломание при деплое в `/praktikum-iyubip/`

Команда проверки:

```powershell
rg -n "href=`"/|src=`"/|navigate\(|fetch\(|to=`"/" frontend/src frontend/index.html
Select-String -Path frontend/index.html -Pattern 'src='
Select-String -Path frontend/src/**/*.tsx,frontend/src/**/*.ts -Pattern 'href\s*=\s*"/'
```

Результаты (с классификацией):

| Файл:строка | Код | Риск при base `/praktikum-iyubip/` |
|---|---|---|
| `frontend/index.html:46` | `<script type="module" src="/src/main.tsx">` | **Нет риска в сборке.** Это Vite entry-point в исходнике; при `vite build` Vite переписывает на базовый путь (`/praktikum-iyubip/assets/index-*.js`). В dev тоже корректно (dev сервер на корне). |
| `frontend/src/api/client.ts:29` | `const API_BASE = "/api";` | **Потенциальный риск вне demo.** Абсолютный путь от origin (`https://eagle1man.github.io/api`), а не от base приложения. В demo-режиме не используется (см. раздел 6). Для деплоя на Pages, где backend отсутствует, это ограничение задокументировано; реальный HTTP-вызов происходит только в не-demo ветке. |
| `frontend/src/api/client.ts:121` | ``fetch(`${API_BASE}${path}`, ...)`` | **Потенциальный риск вне demo.** Единственный `fetch()` в `src/`. Выполняется только когда `DEMO_MODE === false` (все публичные функции клиента делают early-return в demo). |
| `frontend/src/pages/CaseSession.tsx:235` | ``navigate(`/sessions/${encodeURIComponent(session.session_id)}/debrief`)`` | **Нет риска.** Навигация React Router; `BrowserRouter` с `basename` сам добавляет базу. |
| `frontend/src/pages/CaseSession.tsx:306` | `navigate("/cases")` | **Нет риска.** React Router navigation, basename-aware. |
| `frontend/src/components/ShortcutsHelp.tsx:23-28,130` | `navigate(target)` где target = `"/"`, `"/cases"`, `"/explain"`, `"/models"`, `"/vision"`, `"/compare"` | **Нет риска.** React Router navigation, basename-aware. |
| `frontend/src/components/Layout.tsx:334,337,341-347,...` | `<Link to="/">`, `<NavLink to="/cases">` и т.д. | **Нет риска.** React Router компоненты, basename-aware. |

Отдельно проверено: сырых `<a href="/...">` / `src="/..."` / `action="/..."` в `frontend/src/**/*.{ts,tsx}` нет (команда вернула пусто). `window.location.reload()` есть в `frontend/src/components/RouteFallback.tsx:47` — перезагружает текущий URL, абсолютный путь не хардкодит.

Публичные файлы:
- `frontend/public/site.webmanifest` — `start_url: "."`, `scope: "."`, иконка `favicon.svg` (относительные) — ОК.
- `frontend/public/favicon.svg`, `frontend/public/og.svg` — статические ассеты, отдаются по base.

## 4. Прямой переход на `/praktikum-iyubip/explain/heart` (SPA routing / 404)

### Текущее поведение (как устроено сейчас)

1. **Сборка**: `vite.config.ts` содержит плагин `spaFallbackPlugin()` (`closeBundle`), который копирует `dist/index.html` → `dist/404.html`. Подтверждено локальной сборкой (см. раздел 5): SHA256 у `dist/index.html` и `dist/404.html` совпадают.
2. **CI** (`.github/workflows/pages.yml`, шаг "SPA fallback for GitHub Pages"): дополнительно выполняет `cp dist/index.html dist/404.html` — дублирует тот же эффект.
3. **Runtime на GitHub Pages**: при запросе несуществующего файла (например `/praktikum-iyubip/explain/heart`) Pages отдаёт содержимое `404.html` с HTTP-статусом 404. Поскольку `404.html` — копия `index.html`, браузер загружает JS/CSS (пути с base `/praktikum-iyubip/assets/...`), SPA стартует, `BrowserRouter` читает `window.location.pathname`, отбрасывает basename и матчится на маршрут `/explain/:slug` (`heart`). Страница рендерится.

**Итог:** прямой переход / F5 на вложенном маршруте работает (SPA загружается). Ограничение: HTTP-статус ответа остаётся 404 (для SEO/мониторинга это шум; для demo приемлемо).

### `frontend/public/404.html`

`frontend/public/404.html` **отсутствовал** на момент проверки (в `frontend/public/` были только `favicon.svg`, `og.svg`, `site.webmanifest`).

По задаче создан файл `frontend/public/404.html` с классическим SPA-fallback (сохранение `location.pathname+search+hash` в `sessionStorage`, затем `location.replace(base)`). Внутри файла есть комментарий "Почему этот файл нужен" и пояснение об ограничениях.

**Важное фактическое ограничение:** созданный `public/404.html` **не является тем файлом, который реально попадёт в деплой** при текущей конфигурации:
- Vite копирует `public/404.html` в `dist/404.html`, но затем `spaFallbackPlugin()` (closeBundle) перезаписывает `dist/404.html` копией `dist/index.html`.
- CI после build ещё раз делает `cp dist/index.html dist/404.html`.

Это подтверждено фактом: после локальной сборки `dist/404.html` идентичен `dist/index.html` (см. SHA256 ниже), а не sessionStorage-редиректу из `public/404.html`. Чтобы sessionStorage-схема реально работала, нужно убрать перезапись в плагине/CI **и** добавить восстановление пути в `index.html`/`main.tsx` (это изменение вне разрешённой зоны, не делалось).

Текущее рабочее решение для BrowserRouter — копия `index.html` как `404.html` (уже реализовано в плагине и CI).

## 5. Фактическая demo-сборка (как в CI)

Команда (в точности по CI, с очисткой env после):

```powershell
cd frontend
$env:VITE_DEMO_MODE="true"; $env:VITE_BASE_PATH="/praktikum-iyubip/"; npm run build
Remove-Item Env:VITE_DEMO_MODE -ErrorAction SilentlyContinue
Remove-Item Env:VITE_BASE_PATH -ErrorAction SilentlyContinue
```

Реальный вывод (ключевые строки):

```text
> praktikum-frontend@0.1.0 build
> tsc --noEmit && vite build

vite v5.4.21 building for production...
✓ 100 modules transformed.
dist/index.html                        2.55 kB │ gzip:  0.67 kB
dist/assets/index-DWQ-RD4y.css        64.36 kB │ gzip: 12.12 kB
dist/assets/index-DCaay6XD.js        188.42 kB │ gzip: 61.54 kB
(+ 21 code-split chunk JS/CSS; размеры — в выводе сборки)
✓ built in 14.52s
EXIT_CODE=0
```

Предупреждения: 2 CSS-minify warning (css-syntax-error про `whitespace`/`/` в `<stdin>`). Сборка завершилась успешно (exit code 0).

Проверка `dist` после сборки:

```text
Name             Length
----             ------
assets           (dir)
404.html         2554
favicon.svg      1223
index.html       2554
og.svg           6216
site.webmanifest 578
```

Проверка идентичности 404 и index (SHA256):

```text
index: BE62A9AA9313CB966342AEC969CBCC311DDC3571FCCF53934DD3CDA26D950D22
404:   BE62A9AA9313CB966342AEC969CBCC311DDC3571FCCF53934DD3CDA26D950D22
same:  True
```

Проверка, что в `dist/index.html` нет абсолютных путей без базы:

```powershell
Select-String -Path dist/index.html -Pattern '"/assets/|src="/|href="/'
```

Вывод:

```text
39:<link rel="icon" href="/praktikum-iyubip/favicon.svg" type="image/svg+xml" />
40:<link rel="manifest" href="/praktikum-iyubip/site.webmanifest" />
43:<script type="module" crossorigin src="/praktikum-iyubip/assets/index-DCaay6XD.js"></script>
44:<link rel="stylesheet" crossorigin href="/praktikum-iyubip/assets/index-DWQ-RD4y.css">
```

Голых `/assets/...` или `/src/...` без префикса `/praktikum-iyubip/` нет. `og:url` остаётся абсолютным canonical (`https://eagle1man.github.io/praktikum-iyubip/`) — это намеренно.

Env после сборки очищены: `VITE_DEMO_MODE` и `VITE_BASE_PATH` пустые.

## 6. Demo-режим и отсутствие сетевых вызовов

- `frontend/src/api/client.ts:27`: `export const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === "true";`
- Единственный `fetch` в клиенте: `frontend/src/api/client.ts:121` (`fetch(\`${API_BASE}${path}\`, ...)`) внутри функции `request()`.
- Все публичные API-функции (`getHealth`, `listCases`, `getCase`, `startSession`, `getSession`, `sendMessage`, `sendAction`, `getDebrief`, `getModels`, `analyzeImage`) имеют guard `if (DEMO_MODE) return demo.*(...)` до вызова `request()`.
- `frontend/src/api/demo.ts` не содержит `fetch(` (проверено `Select-String` — совпадений нет).
- Флаг demo прокидывается в CI через `VITE_DEMO_MODE: "true"`.

Вывод: в demo-сборке реальных сетевых вызовов к `/api/...` не выполняется; данные берутся из локального demo-модуля.

## 7. Проверка workflow `.github/workflows/pages.yml`

| Проверка | Факт | Статус |
|---|---|---|
| Триггеры | `push` на `main` + `workflow_dispatch` | ОК |
| Permissions | `contents: read`, `pages: write`, `id-token: write` (минимально нужные для Pages) | ОК |
| Concurrency | group `pages`, `cancel-in-progress: true` | ОК |
| `build_type` | Явно не задан; используется `actions/configure-pages@v5` без параметра `static_site_generator` (дефолтный режим Pages). Для Vite static upload это нормально. | ОК (без явного поля) |
| Артефакт | `actions/upload-pages-artifact@v3` с `path: frontend/dist` | ОК |
| Деплой именно `frontend/dist` | Да, upload берёт `frontend/dist` | ОК |
| Backend-шаги | Отсутствуют (только checkout, setup-node, npm ci, npm run build, cp 404, configure-pages, upload) | ОК |
| Node | `node-version: 20`, cache `npm`, `cache-dependency-path: frontend/package-lock.json` | ОК |
| Рабочая директория | `defaults.run.working-directory: frontend` для run-шагов | ОК |
| Env сборки | `VITE_DEMO_MODE="true"`, `VITE_BASE_PATH="/praktikum-iyubip/"` совпадают с локальной проверкой | ОК |
| SPA fallback | Есть дублирующий шаг `cp dist/index.html dist/404.html` (и ещё плагин в vite.config.ts) | ОК (избыточно, но безопасно) |

## 8. Известные ограничения

- **HTTP 404 на прямых переходах к вложенным маршрутам.** Контент отдаётся (SPA рендерится), но статус ответа 404 — так работает GitHub Pages при отдаче `404.html`. Для поисковиков/мониторов это может выглядеть как ошибка.
- **Схема SPA-fallback: копия `index.html`.** Работает через `spaFallbackPlugin` (`frontend/vite.config.ts:6-15`) и дублирующий шаг CI (`cp dist/index.html dist/404.html`). Вариант с `sessionStorage`-redirect в `public/404.html` оказался мёртвым кодом и **удалён при приёмке** — он всё равно перезаписывался на сборке. Оставлена одна схема, чтобы не было двух конкурирующих механизмов.
- **Backend отсутствует на Pages.** Деплой рассчитан только на demo (`VITE_DEMO_MODE=true`). Не-demo сборка на Pages не сможет ходить в `/api` (абсолютный `/api` от origin).
- **Кэш/CDN GitHub Pages.** После публикации возможна задержка/старый кэш (браузер или CDN). Проверять в приватном окне / с hard refresh.
- **BASE_PATH захардкожен в workflow.** Значение `/praktikum-iyubip/` подходит только для этого репозитория/имени; при переименовании репо нужен пересмотр.
- **`HashRouter` не используется.** Текущая схема зависит от 404-fallback; это нормально, но хрупче, чем hash-routing.
- **CSS minify warnings при сборке.** 2 предупреждения (см. вывод build) — не блокируют сборку, но шумят в логах.

## 9. Чек-лист после публикации

Открыть (в приватном окне, чтобы исключить кэш):

1. `https://eagle1man.github.io/praktikum-iyubip/` — загружается лендинг, без белого экрана, стили/шрифты применены, в консоли нет красных ошибок загрузки ассетов.
2. `https://eagle1man.github.io/praktikum-iyubip/cases` — открывается библиотека кейсов (demo-данные видны).
3. `https://eagle1man.github.io/praktikum-iyubip/explain/heart` — прямой переход на вложенный маршрут: страница объяснения загружается (не "GitHub Pages 404" документ). Допускается HTTP 404 в Network, но контент SPA должен отрисоваться.
4. `https://eagle1man.github.io/praktikum-iyubip/models` и `/compare` — страницы открываются.
5. Обновить (F5) на вложенном маршруте (`/explain/heart`) — страница восстанавливается, не уходит на стандартную 404 GitHub.
6. DevTools → Network: запросы к `/api/*` отсутствуют (demo). Все ассеты грузятся с `/praktikum-iyubip/assets/...` (200).
7. DevTools → Console: нет ошибок "Failed to fetch dynamically imported module" / ошибок чанков.
8. Мобильная ширина: меню/навигация открывается (shell drawer), контент читаем.

## 10. Как откатить

- **Быстрый откат контента:** откатить merge/коммит в `main` (revert через PR), дождаться повторного запуска workflow `Deploy ПрактикУМ demo to GitHub Pages`.
- **Откат workflow:** `git revert <sha>` коммита, меняющего `.github/workflows/pages.yml`, push в `main`.
- **Остановить публикацию:** отключить GitHub Pages в настройках репозитория (Settings → Pages) или удалить workflow (крайняя мера).
- **Локальная проверка перед откатом:** собрать `VITE_DEMO_MODE=true VITE_BASE_PATH=/praktikum-iyubip/ npm run build` и проверить `dist` (команды из раздела 5).

## 11. Файлы, изменённые в рамках этой задачи

- `docs/audit/PAGES_DEPLOY.md` — этот отчёт.
- `frontend/public/404.html` — создавался как sessionStorage-fallback, но при приёмке
  **удалён**: сборка (`vite.config.ts` `spaFallbackPlugin`) и CI (`cp dist/index.html
  dist/404.html`) перезаписывают его копией `index.html`, поэтому файл был мёртвым кодом.
  Действующая схема SPA-fallback — копия `index.html` (см. раздел 8).

Другие файлы не изменялись.
