# Контракт редизайна «ПрактикУМ» — инженерный лист (исходный baseline)

> **Актуализация UI v2 «Клиническая бумага» (2026-12-19).** Владелец пересмотрел
> визуальное направление рабочего пространства: вместо тёмного «инженерного листа»
> платформа переведена на светлую клиническую тему (тёплая бумага, белые карточки,
> глубокий teal, серифные заголовки, горизонтальная SaaS-шапка). Актуальные токены —
> `src/styles/tokens.css`, база — `src/styles/base.css`, бриф и карта страниц —
> `UI_V2.md` и `docs/UI_V2.md`. Разделы 0 и 2 ниже сохранены как исторический
> baseline; остальные правила (доступность, тексты, отсутствие зависимостей,
> «ИИ — черновик, решает человек») действуют без изменений.

Документ обязателен для всех субагентов редизайна. Он фиксирует файлы, API компонентов,
токены и правила, чтобы 20+ агентов писали совместимый код без конфликтов.

## 0. Визуальное направление

**«Инженерный лист» + клиническая точность.** Тёмный технический интерфейс, как чертёж
прибора: почти чёрный фон, тонкие линии-волоски, сетка, моноширинные подписи,
нумерованные выноски (drafting balloons), маленькие точные SVG-схемы, ноль «глянца».

Референсы (только идеи, код не копировать):
- Factoria explain pages — цепочка этапов, панель стадий, dark technical palette, 0 radius.
- Inkworks — «инженерный лист»: контурные схемы, выноски, подписи в две колонки, фазы.
- Animation Handbook — только принципы движения (CSS/JS, без зависимостей, reduced-motion).

Запрещено: фиолетовые градиенты, «glassmorphism», скруглённые до 16px карточки, emoji
вместо иконок, шрифты с CDN, любые внешние зависимости и сетевые запросы.

## 1. Жёсткие правила

1. Не менять: `src/api/client.ts`, `src/types.ts`, `src/api/demo.ts`, `src/main.tsx`,
   `vite.config.ts`, `package.json`. API-контракт и demo-режим остаются как есть.
2. Никаких новых npm-зависимостей. Только `react`, `react-dom`, `react-router-dom`.
3. Все тексты интерфейса — по-русски. Код и идентификаторы — по-английски.
4. Не выдумывать клинические факты, дозировки, нормы. Схемы и тексты — учебные,
   с пометкой «ТРЕБУЕТ ПРОВЕРКИ ПРЕПОДАВАТЕЛЕМ» и статусом проверки.
5. Каждая страница сохраняет юридический дисклеймер через общий Layout.
6. Доступность: focus-visible, aria-*, клавиатура, `prefers-reduced-motion`.
7. Мобильная версия обязательна: 360px, 768px, 1024px, 1440px.
8. Стили — только через токены. Никаких «магических» цветов в компонентах.
9. Не коммитить, не пушить, не запускать `npm install` и `npm run build`
   (сборку делает координатор). Можно `npx tsc --noEmit` только если все импорты уже существуют.
10. Трогать только файлы, выданные задачей. Чужие файлы — только чтение.

## 2. Токены (`src/styles/tokens.css`, владелец: A1)

```css
:root {
  /* Фон и поверхности */
  --bg-0: #070c10; --bg-1: #0b1219; --bg-2: #101a22; --bg-3: #16232d;
  --surface-1: #0e1720; --surface-2: #13202a; --surface-3: #1a2b36;
  /* Линии */
  --line-1: #1e2e3a; --line-2: #2a3f4e; --line-3: #3a5568;
  --grid: rgba(58, 85, 104, 0.22);
  /* Текст */
  --ink-1: #e8f1f6; --ink-2: #a9beca; --ink-3: #6f8898; --ink-4: #4a6070;
  /* Акценты */
  --primary: #3fd9be; --primary-strong: #7cf0da; --primary-soft: rgba(63, 217, 190, 0.12);
  --primary-ink: #04231f;
  --accent: #f2b24c; --accent-soft: rgba(242, 178, 76, 0.12); --accent-ink: #2a1c04;
  --info: #6fc3ff; --info-soft: rgba(111, 195, 255, 0.12);
  --danger: #ff6b5a; --danger-soft: rgba(255, 107, 90, 0.12);
  --success: #6ee7a0; --success-soft: rgba(110, 231, 160, 0.12);
  --warning: #f2b24c; --warning-soft: rgba(242, 178, 76, 0.12);
  /* Типографика */
  --font-sans: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
  --font-mono: "JetBrains Mono", "Cascadia Mono", Consolas, "SFMono-Regular", monospace;
  --fs-2xs: 10px; --fs-xs: 11px; --fs-sm: 12px; --fs-md: 14px; --fs-lg: 16px;
  --fs-xl: 19px; --fs-2xl: 24px; --fs-3xl: 30px; --fs-4xl: 38px; --fs-5xl: 52px;
  --lh-tight: 1.12; --lh-snug: 1.3; --lh-normal: 1.55;
  --ls-tight: -0.02em; --ls-wide: 0.08em;
  /* Отступы (шаг 4px) */
  --sp-1: 4px; --sp-2: 8px; --sp-3: 12px; --sp-4: 16px; --sp-5: 20px;
  --sp-6: 24px; --sp-7: 32px; --sp-8: 40px; --sp-9: 56px; --sp-10: 72px; --sp-11: 96px;
  /* Радиусы: инженерный лист — почти ноль */
  --r-0: 0px; --r-1: 2px; --r-2: 4px; --r-3: 6px; --r-pill: 999px;
  /* Тени и свечения */
  --shadow-1: 0 1px 0 rgba(255,255,255,0.03) inset, 0 8px 24px rgba(0,0,0,0.35);
  --shadow-2: 0 20px 60px rgba(0,0,0,0.45);
  --glow-primary: 0 0 0 1px rgba(63,217,190,0.25), 0 0 24px rgba(63,217,190,0.14);
  /* Движение */
  --dur-1: 120ms; --dur-2: 200ms; --dur-3: 320ms; --dur-4: 560ms;
  --ease-out: cubic-bezier(0.16, 1, 0.3, 1);
  --ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
  /* Раскладка */
  --w-max: 1320px; --w-narrow: 760px; --h-header: 60px; --w-rail: 236px;
  --z-header: 40; --z-popover: 60; --z-modal: 80;
}
```

`src/styles/base.css` — сброс, `html/body`, фоновый чертёж (`--grid` + radial glow),
типографика, ссылки, `::selection`, скроллбары, утилиты:

```css
.container { width: min(100% - 2*var(--sp-6), var(--w-max)); margin-inline: auto; }
.stack { display:flex; flex-direction:column; gap: var(--sp-4); }
.row { display:flex; align-items:center; gap: var(--sp-3); flex-wrap:wrap; }
.grid { display:grid; gap: var(--sp-4); }
.sr-only { position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap; }
.mono { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
.kicker { font: 600 var(--fs-xs)/1 var(--font-mono); letter-spacing: var(--ls-wide); text-transform: uppercase; color: var(--ink-3); }
.hairline { border: 1px solid var(--line-1); }
.prose p { color: var(--ink-2); line-height: var(--lh-normal); max-width: 72ch; }
.table { width:100%; border-collapse: collapse; font-size: var(--fs-md); }
.table th, .table td { border-bottom: 1px solid var(--line-1); padding: var(--sp-3) var(--sp-4); text-align:left; vertical-align: top; }
.table thead th { font: 600 var(--fs-xs)/1.2 var(--font-mono); letter-spacing: var(--ls-wide); text-transform: uppercase; color: var(--ink-3); }
```

`src/styles.css` — только агрегатор:

```css
@import "./styles/tokens.css";
@import "./styles/base.css";
@import "./motion/motion.css";
@import "./components/ui/ui.css";
@import "./components/shell.css";
@import "./explain/explain.css";
```

Каждая страница импортирует свой `./<Page>.css` из TSX.

## 3. Движение (`src/motion/`, владелец: A2)

```ts
// index.ts
export { Reveal } from "./Reveal";            // props: { children, delay?: number, as?: "div"|"section"|"li"|"article", className? }
export { useReveal } from "./useReveal";      // <T extends HTMLElement>(options?: { threshold?: number; once?: boolean }) => { ref, shown }
export { useCountUp } from "./useCountUp";    // (target: number, options?: { duration?: number; decimals?: number }) => number
export { PageTransition } from "./PageTransition"; // props: { children } — key by useLocation().key
export { ScrollProgress } from "./ScrollProgress"; // без props
export { usePrefersReducedMotion } from "./usePrefersReducedMotion"; // () => boolean
```

Правила: `IntersectionObserver` с отпиской; при reduced-motion — сразу `shown`, без
анимации и без счетчиков; анимации только `transform`/`opacity`; никаких таймеров без cleanup.

## 4. UI-кит (`src/components/ui/`, владелец: A3)

`index.ts` реэкспортирует всё перечисленное. Все компоненты — функции, типизированные,
с `className` merge, без внешних зависимостей. Стили — `ui.css`.

```ts
Button: { variant?: "primary"|"secondary"|"ghost"|"danger"|"quiet"; size?: "sm"|"md"|"lg";
          block?: boolean; loading?: boolean; iconLeft?: ReactNode; iconRight?: ReactNode } & ButtonHTMLAttributes
Badge: { tone?: "neutral"|"primary"|"accent"|"info"|"success"|"danger"|"muted";
         variant?: "soft"|"outline"|"solid"; mono?: boolean } + children
Card: { as?: "div"|"section"|"article"|"li"; tone?: "default"|"raised"|"flat";
        interactive?: boolean; padded?: boolean }
Panel: { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; footer?: ReactNode;
         dense?: boolean; tone?: "default"|"raised"|"flat"; children; className? }
SectionHeader: { eyebrow?: ReactNode; title: ReactNode; lead?: ReactNode; actions?: ReactNode;
                 id?: string; align?: "left"|"center" }
Stat: { label: ReactNode; value: ReactNode; unit?: ReactNode; hint?: ReactNode;
        tone?: "primary"|"accent"|"info"|"danger"|"muted"; mono?: boolean }
Meter: { value: number; max: number; tone?: "primary"|"accent"|"info"|"danger"|"success";
         label?: ReactNode; showValue?: boolean; size?: "sm"|"md" }
ProgressRing: { value: number; max: number; size?: number; stroke?: number; label?: ReactNode;
                tone?: "primary"|"accent"|"info"|"danger" }
Tabs: { items: {id: string; label: ReactNode; count?: number}[]; value: string;
        onChange: (id: string) => void; variant?: "underline"|"pill"; ariaLabel: string }
Segmented: { options: {value: string; label: ReactNode}[]; value: string;
             onChange: (v: string) => void; ariaLabel: string }
Field: { label: ReactNode; hint?: ReactNode; error?: ReactNode; htmlFor?: string; children }
Modal: { open: boolean; onClose: () => void; title: ReactNode; children; footer?: ReactNode;
         size?: "sm"|"md"|"lg" }
Tooltip: { content: ReactNode; children: ReactElement; side?: "top"|"bottom" }
Skeleton: { lines?: number; height?: number; width?: string }
EmptyState: { title: ReactNode; text?: ReactNode; action?: ReactNode; icon?: ReactNode }
Timeline: { items: {id: string; title: ReactNode; text?: ReactNode; meta?: ReactNode;
           tone?: "primary"|"accent"|"info"|"danger"|"muted"; active?: boolean}[] }
Steps: { steps: {id: string; label: ReactNode; status: "done"|"active"|"todo"}[] }
Callout: { tone?: "info"|"warning"|"danger"|"success"|"neutral"; title?: ReactNode;
           icon?: ReactNode; children }
Kbd: { children }
```

Требования: `Button` с `loading` ставит `aria-busy` и блокирует повторный клик;
`Modal` — focus trap, `Esc`, `role="dialog" aria-modal`; `Tabs` — `role="tablist"`,
клавиши ←/→; `Tooltip` — `aria-describedby` и показ по focus; `Timeline`/`Steps` — списки.

## 5. Движок схем (`src/explain/`, владелец: A4)

```ts
// types.ts
export type DiagramTone = "primary" | "accent" | "info" | "danger" | "muted" | "success";
export interface DiagramPath {
  d: string;                    // SVG path в системе viewBox
  tone?: DiagramTone;           // цвет обводки/заливки через currentColor
  fill?: boolean;               // заливка полупрозрачным тоном
  dashed?: boolean;
  width?: number;
}
export interface DiagramLayer { id: string; label: string; hint?: string; paths: DiagramPath[] }
export interface DiagramPoint {
  id: string; x: number; y: number;      // координаты в viewBox
  label: string; short?: string;
  description: string;
  tone?: DiagramTone;
  layer?: string;               // к какому слою относится
  requiresReview?: boolean;
}
export interface DiagramStep { id: string; title: string; text: string; focus?: string[] } // focus = id точек
export interface DiagramSource { label: string; note?: string; url?: string }
export interface DiagramDoc {
  slug: string; title: string; subtitle: string;
  category: "nursing" | "dentistry" | "obstetrics" | "pharmacy" | "platform";
  specialtyLabel: string;
  version: string;
  reviewStatus: "requires_review" | "approved";
  reviewNote: string;
  viewBox: { w: number; h: number };
  legend: { label: string; tone: DiagramTone }[];
  layers: DiagramLayer[];
  points: DiagramPoint[];
  steps: DiagramStep[];
  sources: DiagramSource[];
  limitations: string[];
}
```

```tsx
// ExplainerDiagram.tsx
export function ExplainerDiagram({ doc }: { doc: DiagramDoc }): JSX.Element
```

Функции: SVG-полотно с сеткой и рамкой-чертежом; слои включаются/выключаются;
выноски — пунктирная линия + круглая «баллонная» метка с номером; клик/Enter по точке
открывает описание в боковой панели; пошаговый проход (назад/вперёд/сброс) подсвечивает
`step.focus`; масштаб +/−/сброс и перетаскивание (pan) с клавиатурной альтернативой;
кнопки доступны с клавиатуры; reduced-motion — без анимации; мобильно — вертикальная
раскладка (схема сверху, панель снизу). В шапке — `reviewStatus` и предупреждение
«Учебная схема. ТРЕБУЕТ ПРОВЕРКИ ПРЕПОДАВАТЕЛЕМ», если не approved.

`explain.css` — только стили движка и страниц `/explain` (страницы используют классы
`.explain-*`, префикс обязателен).

## 6. Оболочка (`src/components/Layout.tsx`, владелец: A5)

Левая вертикальная рейка (десктоп ≥1024px) с навигацией и статусом; сверху — тонкая
полоса прогресса прокрутки и «CAMPUS · LOCAL · MOCK». На мобиле — верхняя панель с
меню-кнопкой (доступной с клавиатуры, `aria-expanded`). Навигация:
`/` Главная, `/cases` Кейсы, `/explain` Атлас, `/models` Модели, `/vision` Изображения,
`/compare` Сравнение. Внизу рейки — бейдж режима (`DEMO` при `DEMO_MODE`) и офлайн-статус.

Обязательно сохранить: skip-link, `id="main-content"`, глобальное предупреждение,
футер с `DISCLAIMER`, `useOnlineStatus`, `DEMO_MODE`.

## 7. Страницы (`src/pages/`, у каждой свой CSS-файл)

Общие требования: `SectionHeader` для секций; сетка/ритм из токенов; данные только из
`../api/client`; состояния загрузки/ошибки/пусто — через `Skeleton`/`Callout`/`EmptyState`;
все интерактивные элементы с клавиатуры; никаких «красивых» выдуманных чисел — только
реальные данные или явно помеченные ориентиры.

- `Landing.tsx` + `Landing.css` — герой с живой SVG-схемой (линия ЭКГ + маршрутизация
  запроса к моделям), полоса метрик, цепочка «как это работает» (5 этапов, как chain),
  превью кейсов (3), реестр моделей (кратко), принципы, специальности, CTA.
- `CaseLibrary.tsx` — поиск, фильтры (специальность/сложность), переключатель вид-сетка,
  карточки с мини-схемой и статусом контента, пустое состояние.
- `CaseSession.tsx` — рабочее место: карта пациента + монитор витальных, диалог,
  доступные действия, таймер, красные флаги, кнопка «Разбор». Сохранить всю логику
  текущей страницы (start/message/action, состояние, ошибки).
- `Debrief.tsx` — черновик разбора: `ProgressRing`, критерии, доказательства, баннер
  «черновик, утверждает преподаватель», печать.
- `Models.tsx` — реестр: фильтры по модальности/размещению, карточки с ограничениями,
  лицензиями, ссылками; честные статусы (`integrated_mock`/`candidate`/`planned`).
- `Vision.tsx` — лаборатория изображений: загрузка, превью, вопрос, результат,
  дисклеймер «предварительный ответ, не диагноз». Сохранить текущую логику.
- `Compare.tsx` — матрица конкурентов, позиционирование, «где честно проигрываем».
- `ExplainIndex.tsx` + `ExplainDetail.tsx` — атлас схем: карточки, фильтр по категории,
  детальная страница с `ExplainerDiagram`.
- `NotFound.tsx` — инженерная 404 с ссылками.

## 8. Схемы (`src/explain/diagrams/`, владельцы: C1–C5)

Один файл = одна схема, экспорт `export const <name>Diagram: DiagramDoc`.
Файлы: `heart.ts`, `tooth.ts`, `pelvis.ts`, `prescription.ts`, `platform.ts`.
Реестр `index.ts` собирает массив и `getDiagram(slug)` — создаётся координатором.

Правила содержания: схема учебная и упрощённая; никаких диагнозов, дозировок и норм;
`reviewStatus: "requires_review"`, `reviewNote` — «Схема упрощена. Проверку и утверждение
выполняет преподаватель профильной дисциплины»; `sources` — только реальные ориентиры
(«Анатомия человека, учебник для СПО — указать издание и страницу», без выдуманных URL);
в `limitations` — «не атлас», «не для диагностики», «пропорции условны».

## 9. Проверка (координатор)

После каждой волны: `cd frontend && npx tsc --noEmit && npm run build`, затем
`VITE_DEMO_MODE=true npm run build`. Пуш — только после зелёной сборки и ревью.
