import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState, SectionHeader } from "../components/ui";
import { DIAGRAMS, DIAGRAM_CATEGORIES } from "../explain/diagrams";
import type { DiagramCategory, DiagramDoc } from "../explain/types";
import "./ExplainPages.css";

type CategoryFilter = "all" | DiagramCategory;

function pluralRu(value: number, one: string, few: string, many: string): string {
  const abs = Math.abs(value) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last > 1 && last < 5) return few;
  if (last === 1) return one;
  return many;
}

function pointWord(count: number): string {
  return pluralRu(count, "точка", "точки", "точек");
}

function stepWord(count: number): string {
  return pluralRu(count, "шаг", "шага", "шагов");
}

function categoryLabel(id: DiagramCategory): string {
  return DIAGRAM_CATEGORIES.find((item) => item.id === id)?.label ?? id;
}

function statusLabel(status: DiagramDoc["reviewStatus"]): string {
  return status === "approved" ? "Проверено" : "Требует проверки";
}

function statusToneClass(status: DiagramDoc["reviewStatus"]): string {
  return status === "approved" ? "is-approved" : "is-review";
}

function matchesQuery(doc: DiagramDoc, query: string): boolean {
  if (!query) return true;
  const haystack = `${doc.title} ${doc.subtitle}`.toLowerCase();
  return haystack.includes(query);
}

function CategoryGlyph({ category }: { category: DiagramCategory }) {
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    vectorEffect: "non-scaling-stroke" as const,
  };

  return (
    <svg viewBox="0 0 160 120" aria-hidden="true" focusable="false">
      <g stroke="var(--line-2)" strokeWidth="0.8" vectorEffect="non-scaling-stroke">
        <line x1="10" y1="108" x2="150" y2="108" />
        <line x1="10" y1="108" x2="10" y2="12" />
      </g>
      <g stroke="var(--line-3)" strokeWidth="0.6" strokeDasharray="3 3" vectorEffect="non-scaling-stroke">
        <line x1="80" y1="14" x2="80" y2="104" />
        <line x1="14" y1="60" x2="146" y2="60" />
      </g>

      {category === "nursing" && (
        <g {...common}>
          <path d="M80 96 C56 80 34 64 34 44 C34 30 45 22 58 22 C68 22 76 28 80 36 C84 28 92 22 102 22 C115 22 126 30 126 44 C126 64 104 80 80 96 Z" stroke="var(--primary)" />
          <path d="M52 48 L64 48 L70 36 L80 66 L90 44 L96 52 L110 52" stroke="var(--line-3)" />
          <circle cx="58" cy="44" r="2" fill="var(--primary)" stroke="none" />
          <circle cx="102" cy="44" r="2" fill="var(--primary)" stroke="none" />
        </g>
      )}

      {category === "dentistry" && (
        <g {...common}>
          <path d="M52 30 C40 30 34 42 34 56 C34 72 40 78 46 92 C50 100 56 100 60 90 C64 80 68 76 80 76 C92 76 96 80 100 90 C104 100 110 100 114 92 C120 78 126 72 126 56 C126 42 120 30 108 30 C98 30 90 36 80 40 C70 36 62 30 52 30 Z" stroke="var(--primary)" />
          <path d="M48 52 C58 46 70 44 80 44 C90 44 102 46 112 52" stroke="var(--line-3)" />
          <line x1="80" y1="40" x2="80" y2="76" stroke="var(--line-3)" />
          <path d="M60 92 L58 104 M100 92 L102 104" stroke="var(--line-3)" />
        </g>
      )}

      {category === "obstetrics" && (
        <g {...common}>
          <path d="M46 28 C34 40 30 58 38 76 C44 90 58 98 74 100" stroke="var(--primary)" />
          <path d="M114 28 C126 40 130 58 122 76 C116 90 102 98 86 100" stroke="var(--primary)" />
          <path d="M74 100 L74 84 L80 78 L86 84 L86 100" stroke="var(--line-3)" />
          <line x1="80" y1="28" x2="80" y2="72" stroke="var(--line-3)" />
          <line x1="56" y1="60" x2="104" y2="60" stroke="var(--line-3)" />
          <circle cx="80" cy="60" r="3" fill="var(--primary)" stroke="none" />
        </g>
      )}

      {category === "pharmacy" && (
        <g {...common}>
          <rect x="38" y="22" width="84" height="78" rx="1" stroke="var(--primary)" />
          <line x1="38" y1="40" x2="122" y2="40" stroke="var(--line-3)" />
          <line x1="50" y1="54" x2="96" y2="54" stroke="var(--line-3)" />
          <line x1="50" y1="66" x2="110" y2="66" stroke="var(--line-3)" />
          <line x1="50" y1="78" x2="104" y2="78" stroke="var(--line-3)" />
          <line x1="50" y1="90" x2="82" y2="90" stroke="var(--line-3)" />
          <rect x="100" y="50" width="12" height="16" stroke="var(--primary)" />
          <path d="M106 54 L106 62 M102 58 L110 58" stroke="var(--primary)" strokeWidth="1" />
        </g>
      )}

      {category === "platform" && (
        <g {...common}>
          <rect x="20" y="46" width="28" height="28" rx="1" stroke="var(--primary)" />
          <rect x="66" y="46" width="28" height="28" rx="1" stroke="var(--line-3)" />
          <rect x="112" y="46" width="28" height="28" rx="1" stroke="var(--line-3)" />
          <path d="M48 60 L66 60 M56 56 L66 60 L56 64" stroke="var(--primary)" />
          <path d="M94 60 L112 60 M102 56 L112 60 L102 64" stroke="var(--primary)" />
          <line x1="34" y1="88" x2="126" y2="88" stroke="var(--line-2)" />
          <circle cx="34" cy="88" r="2" fill="var(--primary)" stroke="none" />
          <circle cx="80" cy="88" r="2" fill="var(--line-3)" stroke="none" />
          <circle cx="126" cy="88" r="2" fill="var(--line-3)" stroke="none" />
        </g>
      )}
    </svg>
  );
}

export default function ExplainIndex() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");

  const stats = useMemo(() => {
    const diagrams = DIAGRAMS.length;
    const points = DIAGRAMS.reduce((sum, doc) => sum + doc.points.length, 0);
    const steps = DIAGRAMS.reduce((sum, doc) => sum + doc.steps.length, 0);
    return { diagrams, points, steps };
  }, []);

  const normalizedQuery = query.trim().toLowerCase();

  const filtered = useMemo(() => {
    return DIAGRAMS.filter((doc) => {
      if (category !== "all" && doc.category !== category) return false;
      return matchesQuery(doc, normalizedQuery);
    });
  }, [category, normalizedQuery]);

  const hasActiveFilters = category !== "all" || normalizedQuery.length > 0;

  function resetFilters() {
    setQuery("");
    setCategory("all");
  }

  return (
    <div className="explain-index">
      <header className="explain-index__hero">
        <div className="explain-index__hero-main">
          <p className="kicker">АТЛАС · УЧЕБНЫЕ СХЕМЫ</p>
          <h1 className="explain-index__title">Атлас строения</h1>
          <p className="explain-index__lead">
            Небольшие интерактивные схемы: слои, выноски, пошаговый разбор. Учебные,
            упрощённые, требуют проверки преподавателем.
          </p>
        </div>
        <dl className="explain-index__stats" aria-label="Сводка по атласу">
          <div className="explain-index__stat">
            <dt>Схем</dt>
            <dd>{stats.diagrams}</dd>
          </div>
          <div className="explain-index__stat">
            <dt>Точек</dt>
            <dd>{stats.points}</dd>
          </div>
          <div className="explain-index__stat">
            <dt>Шагов</dt>
            <dd>{stats.steps}</dd>
          </div>
        </dl>
      </header>

      <section className="explain-index__controls" aria-label="Поиск и фильтры">
        <div className="explain-index__controls-top">
          <label className="explain-index__search">
            <span className="explain-index__label">Поиск по атласу</span>
            <input
              type="search"
              className="explain-index__input"
              placeholder="Название или подзаголовок"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <div className="explain-index__meta">
            <p className="explain-index__count" aria-live="polite">
              Показано: {filtered.length} / {DIAGRAMS.length}
            </p>
            {hasActiveFilters && (
              <button type="button" className="explain-index__reset" onClick={resetFilters}>
                Сбросить
              </button>
            )}
          </div>
        </div>

        <div className="explain-index__filters">
          <span className="explain-index__filters-label" id="explain-category-label">
            Категория
          </span>
          <div
            className="explain-index__chips"
            role="group"
            aria-labelledby="explain-category-label"
          >
            <button
              type="button"
              className={`explain-index__chip${category === "all" ? " is-active" : ""}`}
              aria-pressed={category === "all"}
              onClick={() => setCategory("all")}
            >
              Все
            </button>
            {DIAGRAM_CATEGORIES.map((item) => {
              const active = category === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`explain-index__chip${active ? " is-active" : ""}`}
                  aria-pressed={active}
                  onClick={() => setCategory(item.id)}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {filtered.length === 0 ? (
        <EmptyState
          title="Ничего не найдено"
          text="По текущему запросу схем нет. Измените запрос или сбросьте фильтры."
          action={
            <button type="button" className="explain-index__reset" onClick={resetFilters}>
              Сбросить фильтры
            </button>
          }
        />
      ) : (
        <ul className="explain-index__grid" aria-label="Список схем">
          {filtered.map((doc) => (
            <li key={doc.slug} className="explain-index__grid-item">
              <Link
                to={`/explain/${encodeURIComponent(doc.slug)}`}
                className="explain-card"
                aria-label={`Открыть схему: ${doc.title}`}
              >
                <div className="explain-card__thumb">
                  <CategoryGlyph category={doc.category} />
                </div>
                <div className="explain-card__body">
                  <p className="explain-card__category">{categoryLabel(doc.category)}</p>
                  <h2 className="explain-card__title">{doc.title}</h2>
                  <p className="explain-card__subtitle">{doc.subtitle}</p>
                  <div className="explain-card__footer">
                    <p className="explain-card__meta">
                      <span className="mono">{doc.points.length}</span> {pointWord(doc.points.length)}
                      {" · "}
                      <span className="mono">{doc.steps.length}</span> {stepWord(doc.steps.length)}
                    </p>
                    <span className={`explain-status-badge ${statusToneClass(doc.reviewStatus)}`}>
                      {statusLabel(doc.reviewStatus)}
                    </span>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <section className="explain-index__guide" aria-labelledby="explain-guide-title">
        <SectionHeader
          id="explain-guide-title"
          eyebrow="Навигация по схеме"
          title="Как читать схему"
          lead="Каждая схема — учебный разбор: сначала ориентир по слоям, затем точки и шаги."
          align="left"
        />
        <div className="explain-index__guide-grid">
          <article className="explain-index__guide-item">
            <span className="explain-index__guide-num">01</span>
            <h3>Слои</h3>
            <p>
              Включайте и выключайте слои, чтобы отделить контур, ориентиры и подписи.
              Минимум один слой остаётся активным.
            </p>
          </article>
          <article className="explain-index__guide-item">
            <span className="explain-index__guide-num">02</span>
            <h3>Выноски</h3>
            <p>
              Нумерованные выноски на схеме связаны с пояснениями. Нажмите на точку, чтобы
              прочитать описание и контекст.
            </p>
          </article>
          <article className="explain-index__guide-item">
            <span className="explain-index__guide-num">03</span>
            <h3>Шаги</h3>
            <p>
              Пошаговый разбор ведёт по схеме в логическом порядке и подсвечивает нужные
              точки. Можно вернуться на любой шаг.
            </p>
          </article>
        </div>
        <p className="explain-index__warning" role="note">
          <strong>Важно.</strong> Учебная симуляция, не медицинское изделие. Схемы предназначены для обучения и не заменяют атлас, клинический протокол или проверку преподавателем. Решение принимает преподаватель/квалифицированный специалист.
        </p>
      </section>
    </div>
  );
}
