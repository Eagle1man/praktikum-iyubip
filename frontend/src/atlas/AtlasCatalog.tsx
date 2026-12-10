import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button, EmptyState } from "../components/ui";
import { ATLAS_SYSTEMS, matchesAtlas } from "./catalog";
import { PLATE_URL } from "./assets";
import type { AtlasEntry, AtlasSystemId } from "./types";
import "./atlas-catalog.css";

type SystemFilter = AtlasSystemId | "all";

export function AtlasCatalog({ entries }: { entries: AtlasEntry[] }) {
  const [query, setQuery] = useState("");
  const [activeSystem, setActiveSystem] = useState<SystemFilter>("all");

  const filtered = useMemo(() => {
    const q = query.trim();
    return entries.filter((entry) => {
      if (activeSystem !== "all" && entry.systemId !== activeSystem) return false;
      return matchesAtlas(entry, q);
    });
  }, [entries, query, activeSystem]);

  const hasFilters = query.trim().length > 0 || activeSystem !== "all";

  const resetFilters = () => {
    setQuery("");
    setActiveSystem("all");
  };

  return (
    <section className="atlas-catalog" aria-labelledby="atlas-catalog-title">
      <header className="atlas-catalog__header">
        <p className="atlas-catalog__eyebrow">Открытые источники</p>
        <h2 id="atlas-catalog-title" className="atlas-catalog__title">
          Анатомический атлас
        </h2>
        <p className="atlas-catalog__lead">
          Реальные открытые медицинские иллюстрации с указанием источника и лицензии. Материалы
          подходят для учебной ориентировки, а не для клинических решений.
        </p>
      </header>

      <div className="atlas-catalog__controls">
        <div className="atlas-catalog__controls-top">
          <label className="atlas-catalog__search">
            <span className="atlas-catalog__label">Поиск по атласу</span>
            <input
              type="search"
              className="atlas-catalog__input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Например: сердце, таз, зуб…"
              autoComplete="off"
              spellCheck={false}
            />
          </label>

          <div className="atlas-catalog__meta">
            <p className="atlas-catalog__count" aria-live="polite">
              Показано: {filtered.length} / {entries.length}
            </p>
            {hasFilters ? (
              <button type="button" className="atlas-catalog__reset" onClick={resetFilters}>
                Сбросить фильтры
              </button>
            ) : null}
          </div>
        </div>

        <div className="atlas-catalog__filters">
          <span className="atlas-catalog__filters-label">Система</span>
          <div className="atlas-catalog__chips" role="group" aria-label="Фильтр по системе">
            <button
              type="button"
              className={`atlas-catalog__chip${activeSystem === "all" ? " is-active" : ""}`}
              aria-pressed={activeSystem === "all"}
              onClick={() => setActiveSystem("all")}
            >
              Все системы
            </button>
            {ATLAS_SYSTEMS.map((system) => {
              const isActive = activeSystem === system.id;
              return (
                <button
                  key={system.id}
                  type="button"
                  className={`atlas-catalog__chip${isActive ? " is-active" : ""}`}
                  aria-pressed={isActive}
                  onClick={() => setActiveSystem(system.id)}
                >
                  {system.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          className="atlas-catalog__empty"
          title="Ничего не найдено"
          text="По выбранным условиям пластин нет. Попробуйте изменить запрос или выбрать другую систему."
          action={
            <Button variant="secondary" size="sm" onClick={resetFilters}>
              Сбросить фильтры
            </Button>
          }
        />
      ) : (
        <ul className="atlas-catalog__grid">
          {filtered.map((entry) => {
            const thumbUrl = PLATE_URL[entry.file];
            const labelsText =
              entry.labelCount > 0
                ? `${entry.labelCount} ${pluralLabels(entry.labelCount)}`
                : "Без подписей";

            return (
              <li key={entry.id} className="atlas-catalog__grid-item">
                <Link
                  to={`/explain/${entry.id}`}
                  className="atlas-catalog__card"
                  aria-label={`Открыть пластину: ${entry.title}`}
                >
                  <div className="atlas-catalog__thumb">
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={entry.title}
                        loading="lazy"
                        className="atlas-catalog__image"
                      />
                    ) : (
                      <span className="atlas-catalog__thumb-fallback" aria-hidden="true">
                        Нет изображения
                      </span>
                    )}
                  </div>

                  <div className="atlas-catalog__body">
                    <p className="atlas-catalog__system">{entry.systemLabel}</p>
                    <h3 className="atlas-catalog__card-title">{entry.title}</h3>

                    <div className="atlas-catalog__card-meta">
                      <span className="atlas-catalog__labels">{labelsText}</span>
                      <Badge
                        tone="neutral"
                        variant="outline"
                        mono
                        className="atlas-catalog__license"
                        title={`Лицензия: ${entry.license}`}
                      >
                        {entry.license}
                      </Badge>
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function pluralLabels(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  // Склонение нужно для читаемого счётчика в карточке.
  if (mod10 === 1 && mod100 !== 11) return "подпись";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "подписи";
  return "подписей";
}
