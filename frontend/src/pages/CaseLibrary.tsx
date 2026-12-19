import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { listCases } from "../api/client";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Field } from "../components/ui/Field";
import { Segmented } from "../components/ui/Segmented";
import { Reveal } from "../motion/Reveal";
import { difficultyLabel, specialtyLabel } from "../constants";
import type { CaseSummary } from "../types";
import "./CaseLibrary.css";

type ViewMode = "grid" | "list";

const LEARNING_STEPS = [
  {
    id: "scenario",
    step: "01",
    title: "Сценарий",
    description: "Жалоба и учебный кейс",
  },
  {
    id: "questions",
    step: "02",
    title: "Вопросы",
    description: "Сбор анамнеза и уточнения",
  },
  {
    id: "actions",
    step: "03",
    title: "Действия",
    description: "Назначения и наблюдение",
  },
  {
    id: "debrief",
    step: "04",
    title: "Разбор",
    description: "Чек-лист, красные флаги и черновик разбора",
  },
] as const;

const SPECIALTY_CODE: Record<string, string> = {
  nursing: "34.02.01",
  dentistry: "31.02.02",
  obstetrics: "31.02.06",
  pharmacy: "33.02.01",
};

function specialtyCode(value: string): string {
  return SPECIALTY_CODE[value] ?? value.toUpperCase();
}

function difficultyTone(value: string): "success" | "accent" | "danger" | "neutral" {
  const v = value.toLowerCase();
  if (v.includes("лег") || v.includes("easy") || v.includes("баз") || v.includes("basic")) {
    return "success";
  }
  if (v.includes("сред") || v.includes("medium") || v.includes("intermediate")) return "accent";
  if (v.includes("слож") || v.includes("hard") || v.includes("выс") || v.includes("advanced")) {
    return "danger";
  }
  return "neutral";
}

function ClockIcon() {
  return (
    <svg className="case-card__meta-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="7.25" stroke="currentColor" strokeWidth="1.5" />
      <path d="M12 8v4l2.5 1.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg className="case-card__arrow-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 12h14m-6-5 5 5-5 5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="6.25" stroke="currentColor" strokeWidth="1.5" />
      <path d="m16 16 4.2 4.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
    </svg>
  );
}

function GridIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
    </svg>
  );
}

/** Декоративная миниатюра 96×72 по специальности. */
function SpecialtyIllustration({ specialty }: { specialty: string }) {
  const common = {
    className: "case-card__illus",
    width: 96,
    height: 72,
    viewBox: "0 0 96 72",
    fill: "none",
    "aria-hidden": true as const,
    focusable: "false" as const,
  };
  const stroke = "var(--card-line, var(--line-3))";
  const accent = "var(--card-ink, var(--primary))";
  const soft = "var(--card-soft, var(--primary-soft))";

  if (specialty === "nursing") {
    // сердце + пульс
    return (
      <svg {...common}>
        <path d="M10 58h76" stroke="var(--line-1)" strokeWidth="1" />
        <path
          d="M48 54c-2-2-14-10-18-18-3-6-1-14 5-18 5-3 10-2 13 2 3-4 8-5 13-2 6 4 8 12 5 18-4 8-16 16-18 18Z"
          stroke={stroke}
          strokeWidth="1.4"
        />
        <path
          d="M48 54c-2-2-14-10-18-18-3-6-1-14 5-18 5-3 10-2 13 2 3-4 8-5 13-2 6 4 8 12 5 18-4 8-16 16-18 18Z"
          fill={soft}
        />
        <path d="M20 36h10l4-8 6 16 5-12 4 4h27" stroke={accent} strokeWidth="1.4" strokeLinecap="square" />
        <circle cx="48" cy="34" r="2" fill={accent} />
      </svg>
    );
  }
  if (specialty === "dentistry") {
    // зуб
    return (
      <svg {...common}>
        <path d="M10 58h76" stroke="var(--line-1)" strokeWidth="1" />
        <path
          d="M34 18c-6 0-10 5-10 12 0 9 4 12 6 22 1 4 3 6 5 6s4-4 5-8c1-3 2-5 4-5s3 2 4 5c1 4 3 8 5 8s4-2 5-6c2-10 6-13 6-22 0-7-4-12-10-12-3 0-6 1-8 4-2-3-5-4-8-4Z"
          stroke={stroke}
          strokeWidth="1.4"
          fill={soft}
        />
        <path d="M38 28h4m8 0h4" stroke={accent} strokeWidth="1.4" strokeLinecap="square" />
        <path d="M44 44v6" stroke={accent} strokeWidth="1.2" strokeLinecap="square" />
      </svg>
    );
  }
  if (specialty === "pharmacy") {
    // капсула
    return (
      <svg {...common}>
        <path d="M10 58h76" stroke="var(--line-1)" strokeWidth="1" />
        <g transform="rotate(-30 48 36)">
          <path d="M34 24h14a10 10 0 0 1 0 20H34a10 10 0 0 1 0-20Z" stroke={stroke} strokeWidth="1.4" fill={soft} />
          <path d="M48 24v20" stroke={stroke} strokeWidth="1.4" />
          <path d="M34 24h14a10 10 0 0 1 0 20H48V24H34Z" fill={soft} />
        </g>
        <path d="M66 18h6m-3-3v6" stroke={accent} strokeWidth="1.2" strokeLinecap="square" />
        <circle cx="24" cy="48" r="2" stroke={accent} strokeWidth="1" />
      </svg>
    );
  }
  // obstetrics / default: контур таза
  return (
    <svg {...common}>
      <path d="M10 58h76" stroke="var(--line-1)" strokeWidth="1" />
      <path
        d="M28 20c-4 2-8 8-8 16 0 10 8 18 18 20l4 2 4-2c10-2 18-10 18-20 0-8-4-14-8-16"
        stroke={stroke}
        strokeWidth="1.4"
      />
      <path d="M30 24c4 4 10 6 18 6s14-2 18-6" stroke={stroke} strokeWidth="1.2" />
      <path d="M42 56V38m8 18V38" stroke={stroke} strokeWidth="1.2" />
      <ellipse cx="48" cy="38" rx="8" ry="6" stroke={accent} strokeWidth="1.4" fill={soft} />
      <path d="M48 32v12M42 38h12" stroke={accent} strokeWidth="1" strokeLinecap="square" />
    </svg>
  );
}

function SkeletonCard() {
  return (
    <div className="case-card case-card--skeleton" aria-hidden="true">
      <div className="skel skel--line skel--w40" />
      <div className="skel skel--title" />
      <div className="skel skel--line" />
      <div className="skel skel--line skel--w70" />
      <div className="skel skel--line skel--w30 skel--mt" />
    </div>
  );
}

function LocalEmptyState({
  title,
  message,
  action,
}: {
  title: string;
  message: string;
  action?: ReactNode;
}) {
  return (
    <div className="cases-empty" role="status">
      <div className="cases-empty__icon" aria-hidden="true">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
          <path d="M5 6h14M7 10h10M9 14h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
          <rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </div>
      <p className="cases-empty__title">{title}</p>
      <p className="cases-empty__text">{message}</p>
      {action ? <div className="cases-empty__action">{action}</div> : null}
    </div>
  );
}

function LocalCallout({
  tone,
  title,
  children,
}: {
  tone: "danger" | "info";
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className={`cases-callout cases-callout--${tone}`} role={tone === "danger" ? "alert" : "status"}>
      <div className="cases-callout__bar" aria-hidden="true" />
      <div className="cases-callout__body">
        <p className="cases-callout__title">{title}</p>
        {children ? <div className="cases-callout__content">{children}</div> : null}
      </div>
    </div>
  );
}

export default function CaseLibrary() {
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [specialty, setSpecialty] = useState("all");
  const [difficulty, setDifficulty] = useState("all");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<ViewMode>("grid");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const data = await listCases();
        if (cancelled) return;
        setCases(data);
      } catch (reason) {
        if (cancelled) return;
        setError(reason instanceof Error ? reason.message : "Не удалось загрузить учебные кейсы.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const specialties = useMemo(
    () => Array.from(new Set(cases.map((item) => item.specialty))),
    [cases],
  );

  const difficulties = useMemo(
    () => Array.from(new Set(cases.map((item) => item.difficulty))),
    [cases],
  );

  const specialtyCounts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const counts: Record<string, number> = {};
    for (const item of cases) {
      if (difficulty !== "all" && item.difficulty !== difficulty) continue;
      if (q) {
        const hay = `${item.title} ${item.short_description}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      counts[item.specialty] = (counts[item.specialty] ?? 0) + 1;
    }
    return counts;
  }, [cases, difficulty, query]);

  const difficultyCounts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const counts: Record<string, number> = {};
    for (const item of cases) {
      if (specialty !== "all" && item.specialty !== specialty) continue;
      if (q) {
        const hay = `${item.title} ${item.short_description}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      counts[item.difficulty] = (counts[item.difficulty] ?? 0) + 1;
    }
    return counts;
  }, [cases, specialty, query]);

  const totalForSpecialty = useMemo(
    () => Object.values(specialtyCounts).reduce((sum, value) => sum + value, 0),
    [specialtyCounts],
  );
  const totalForDifficulty = useMemo(
    () => Object.values(difficultyCounts).reduce((sum, value) => sum + value, 0),
    [difficultyCounts],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cases.filter((item) => {
      if (specialty !== "all" && item.specialty !== specialty) return false;
      if (difficulty !== "all" && item.difficulty !== difficulty) return false;
      if (!q) return true;
      const hay = `${item.title} ${item.short_description}`.toLowerCase();
      return hay.includes(q);
    });
  }, [cases, specialty, difficulty, query]);

  const hasActiveFilters = specialty !== "all" || difficulty !== "all" || query.trim().length > 0;

  function resetFilters() {
    setSpecialty("all");
    setDifficulty("all");
    setQuery("");
  }

  const totalSpecialties = new Set(cases.map((c) => c.specialty)).size;

  return (
    <div className="page cases-page">
      <header className="cases-head">
        <div className="cases-head__main">
          <p className="kicker cases-head__kicker">БИБЛИОТЕКА</p>
          <h1 className="cases-head__title">Учебные кейсы</h1>
          <p className="cases-head__lead">
            Практические сценарии для отработки клинических решений. Выберите кейс, пройдите симуляцию
            и разберите результат.
          </p>
        </div>
        <div className="cases-head__stats" aria-label="Сводка по библиотеке">
          <div className="cases-head__stat">
            <span className="cases-head__stat-value mono">{String(cases.length).padStart(2, "0")}</span>
            <span className="cases-head__stat-label">кейсов</span>
          </div>
          <div className="cases-head__stat">
            <span className="cases-head__stat-value mono">{String(totalSpecialties).padStart(2, "0")}</span>
            <span className="cases-head__stat-label">специальностей</span>
          </div>
        </div>
      </header>

      <section className="cases-route" aria-labelledby="cases-route-title">
        <div className="cases-route__head">
          <div className="cases-route__intro">
            <p className="kicker cases-route__kicker">УЧЕБНЫЙ МАРШРУТ</p>
            <h2 id="cases-route-title" className="cases-route__title">Как проходит кейс</h2>
            <p className="cases-route__lead">
              От первого вопроса до разбора: каждый шаг фиксирует учебное решение, а не готовый клинический вердикт.
            </p>
          </div>
          <p className="cases-route__note">
            <span className="cases-route__note-label">Важно</span>
            <span className="cases-route__note-text">
              ИИ готовит черновик разбора — итоговое решение принимает преподаватель.
            </span>
          </p>
        </div>
        <ol className="cases-route__steps">
          {LEARNING_STEPS.map((step) => (
            <li key={step.id} className="cases-route__step">
              <span className="cases-route__step-num mono" aria-hidden="true">
                {step.step}
              </span>
              <div className="cases-route__step-body">
                <p className="cases-route__step-title">
                  <span className="sr-only">Шаг {step.step}: </span>
                  {step.title}
                </p>
                <p className="cases-route__step-desc">{step.description}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="cases-filters" aria-label="Фильтры каталога">
        <div className="cases-filters__row">
          <div className="cases-filters__search">
            <Field label="Поиск по кейсам" htmlFor="case-search">
              <div className="cases-search">
                <span className="cases-search__icon">
                  <SearchIcon />
                </span>
                <input
                  id="case-search"
                  type="search"
                  className="cases-search__input"
                  placeholder="Название или описание"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Поиск по названию и описанию"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
            </Field>
          </div>

          <div className="cases-filters__view">
            <span className="cases-filters__label">Вид</span>
            <Segmented
              ariaLabel="Переключатель вида"
              value={view}
              onChange={(v) => setView(v as ViewMode)}
              options={[
                {
                  value: "grid",
                  label: (
                    <span className="cases-view-option">
                      <GridIcon />
                      <span className="sr-only">Плитка</span>
                    </span>
                  ),
                },
                {
                  value: "list",
                  label: (
                    <span className="cases-view-option">
                      <ListIcon />
                      <span className="sr-only">Список</span>
                    </span>
                  ),
                },
              ]}
            />
          </div>
        </div>

        <div className="cases-filters__row cases-filters__row--secondary">
          <div className="cases-filters__group">
            <span className="cases-filters__label" id="filter-spec-label">Специальность</span>
            <div className="cases-chips" role="group" aria-labelledby="filter-spec-label">
              <button
                type="button"
                className={`cases-chip${specialty === "all" ? " is-active" : ""}`}
                aria-pressed={specialty === "all"}
                onClick={() => setSpecialty("all")}
              >
                <span className="cases-chip__dot" aria-hidden="true" />
                <span className="cases-chip__label">Все</span>
                <span className="cases-chip__count mono">{totalForSpecialty}</span>
              </button>
              {specialties.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`cases-chip${specialty === item ? " is-active" : ""}`}
                  aria-pressed={specialty === item}
                  onClick={() => setSpecialty(item)}
                >
                  <span className="cases-chip__dot" aria-hidden="true" />
                  <span className="cases-chip__label">{specialtyLabel(item)}</span>
                  <span className="cases-chip__count mono">{specialtyCounts[item] ?? 0}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="cases-filters__divider" aria-hidden="true" />

          <div className="cases-filters__group">
            <span className="cases-filters__label" id="filter-diff-label">Сложность</span>
            <div className="cases-chips" role="group" aria-labelledby="filter-diff-label">
              <button
                type="button"
                className={`cases-chip${difficulty === "all" ? " is-active" : ""}`}
                aria-pressed={difficulty === "all"}
                onClick={() => setDifficulty("all")}
              >
                <span className="cases-chip__dot" aria-hidden="true" />
                <span className="cases-chip__label">Все</span>
                <span className="cases-chip__count mono">{totalForDifficulty}</span>
              </button>
              {difficulties.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`cases-chip${difficulty === item ? " is-active" : ""}`}
                  aria-pressed={difficulty === item}
                  onClick={() => setDifficulty(item)}
                >
                  <span className="cases-chip__dot" aria-hidden="true" />
                  <span className="cases-chip__label">{difficultyLabel(item)}</span>
                  <span className="cases-chip__count mono">{difficultyCounts[item] ?? 0}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <div className="cases-meta" aria-live="polite">
        <p className="cases-meta__count">
          <span className="cases-meta__label">Найдено</span>
          <span className="cases-meta__value mono">
            {filtered.length} из {cases.length}
          </span>
        </p>
        {hasActiveFilters ? (
          <Button variant="ghost" size="sm" onClick={resetFilters} className="cases-meta__reset">
            Сбросить фильтры
          </Button>
        ) : (
          <span className="cases-meta__hint">Показаны все доступные кейсы</span>
        )}
      </div>

      {loading && (
        <div className="cases-grid" aria-label="Загрузка кейсов" aria-busy="true">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      )}

      {!loading && error && (
        <LocalCallout tone="danger" title="Не удалось загрузить кейсы">
          <p className="cases-callout__message">{error}</p>
          <div className="cases-callout__actions">
            <Button variant="secondary" size="sm" onClick={() => setReloadKey((k) => k + 1)}>
              Повторить
            </Button>
          </div>
        </LocalCallout>
      )}

      {!loading && !error && cases.length === 0 && (
        <LocalEmptyState
          title="Кейсы пока не загружены"
          message="Библиотека пуста. Когда кейсы появятся, они будут отображены здесь."
        />
      )}

      {!loading && !error && cases.length > 0 && filtered.length === 0 && (
        <LocalEmptyState
          title="Ничего не найдено"
          message="По текущим фильтрам и запросу подходящих кейсов нет. Попробуйте изменить условия поиска."
          action={
            <Button variant="secondary" size="sm" onClick={resetFilters}>
              Сбросить фильтры
            </Button>
          }
        />
      )}

      {!loading && !error && filtered.length > 0 && view === "grid" && (
        <ul className="cases-grid" aria-label="Список кейсов">
          {filtered.map((item, index) => (
            <Reveal key={item.case_id} as="li" delay={Math.min(index, 8) * 60} className="cases-grid__item">
              <Link
                to={`/cases/${encodeURIComponent(item.case_id)}`}
                className="case-card"
                data-specialty={item.specialty}
              >
                <div className="case-card__top">
                  <span className="case-card__code mono">{specialtyCode(item.specialty)}</span>
                  <Badge tone={difficultyTone(item.difficulty)} variant="outline" mono>
                    {difficultyLabel(item.difficulty)}
                  </Badge>
                </div>
                <div className="case-card__body">
                  <div className="case-card__visual">
                    <SpecialtyIllustration specialty={item.specialty} />
                  </div>
                  <div className="case-card__content">
                    <p className="case-card__specialty">{specialtyLabel(item.specialty)}</p>
                    <h2 className="case-card__title">{item.title}</h2>
                    <p className="case-card__desc">{item.short_description}</p>
                  </div>
                </div>
                <div className="case-card__footer">
                  <div className="case-card__meta-group">
                    <span className="case-card__meta">
                      <ClockIcon />
                      <span className="mono">{item.duration_min}</span>
                      <span className="case-card__meta-unit">мин</span>
                    </span>
                    <span className="case-card__route" aria-label="Учебный маршрут: 4 шага, разбор с преподавателем">
                      <span className="case-card__route-dot" aria-hidden="true" />
                      <span className="case-card__route-text">4 шага · разбор с преподавателем</span>
                    </span>
                  </div>
                  <span className="case-card__cta" aria-hidden="true">
                    <span className="case-card__cta-text">Открыть</span>
                    <ArrowIcon />
                  </span>
                </div>
              </Link>
            </Reveal>
          ))}
        </ul>
      )}

      {!loading && !error && filtered.length > 0 && view === "list" && (
        <div className="cases-list-wrap">
          <div className="cases-list" role="table" aria-label="Список кейсов">
            <div className="cases-list__head" role="rowgroup">
              <div className="cases-list__row cases-list__row--head" role="row">
                <span className="cases-list__cell cases-list__cell--code" role="columnheader">Код</span>
                <span className="cases-list__cell cases-list__cell--title" role="columnheader">Кейс</span>
                <span className="cases-list__cell cases-list__cell--spec" role="columnheader">Специальность</span>
                <span className="cases-list__cell cases-list__cell--diff" role="columnheader">Сложность</span>
                <span className="cases-list__cell cases-list__cell--time" role="columnheader">Время</span>
                <span className="cases-list__cell cases-list__cell--arrow" role="columnheader">
                  <span className="sr-only">Открыть</span>
                </span>
              </div>
            </div>
            <ul className="cases-list__body" role="rowgroup">
              {filtered.map((item, index) => (
                <Reveal key={item.case_id} as="li" delay={Math.min(index, 8) * 40} className="cases-list__item">
                  <Link
                    to={`/cases/${encodeURIComponent(item.case_id)}`}
                    className="cases-list__row cases-list__row--link"
                    role="row"
                    data-specialty={item.specialty}
                  >
                    <span className="cases-list__cell cases-list__cell--code mono" role="cell">
                      {specialtyCode(item.specialty)}
                    </span>
                    <span className="cases-list__cell cases-list__cell--title" role="cell">
                      <span className="cases-list__title">{item.title}</span>
                      <span className="cases-list__desc">{item.short_description}</span>
                    </span>
                    <span className="cases-list__cell cases-list__cell--spec" role="cell">
                      <span className="cases-list__spec-label">{specialtyLabel(item.specialty)}</span>
                    </span>
                    <span className="cases-list__cell cases-list__cell--diff" role="cell">
                      <Badge tone={difficultyTone(item.difficulty)} variant="outline" mono>
                        {difficultyLabel(item.difficulty)}
                      </Badge>
                    </span>
                    <span className="cases-list__cell cases-list__cell--time mono" role="cell">
                      <ClockIcon />
                      <span>{item.duration_min} мин</span>
                    </span>
                    <span className="cases-list__cell cases-list__cell--arrow" role="cell" aria-hidden="true">
                      <ArrowIcon />
                    </span>
                  </Link>
                </Reveal>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
