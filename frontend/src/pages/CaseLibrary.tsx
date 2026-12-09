import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { DEMO_MODE, getHealth, listCases } from "../api/client";
import { EmptyState, ErrorState, LoadingState } from "../components/AsyncState";
import { specialtyLabel } from "../constants";
import type { CaseSummary, HealthStatus } from "../types";

export default function CaseLibrary() {
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [specialty, setSpecialty] = useState("all");
  const [query, setQuery] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      const [healthResult, casesResult] = await Promise.allSettled([
        getHealth(),
        listCases(),
      ]);
      if (cancelled) return;

      if (healthResult.status === "fulfilled") {
        setHealth(healthResult.value);
      } else {
        setHealth(null);
      }

      if (casesResult.status === "fulfilled") {
        setCases(casesResult.value);
      } else {
        const reason = casesResult.reason;
        setError(
          reason instanceof Error
            ? reason.message
            : "Не удалось загрузить список учебных кейсов.",
        );
      }
      setLoading(false);
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const specialties = useMemo(
    () => Array.from(new Set(cases.map((item) => item.specialty))).sort(),
    [cases],
  );

  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return cases.filter((item) => {
      if (specialty !== "all" && item.specialty !== specialty) return false;
      if (!normalizedQuery) return true;
      const haystack =
        `${item.title} ${item.short_description} ${item.specialty} ${item.difficulty}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [cases, specialty, query]);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <p className="eyebrow">Учебный тренажёр</p>
          <h1>Библиотека кейсов</h1>
          <p className="page-lead">
            Выберите синтетический кейс. Система разыграет сценарий с виртуальным
            пациентом и подготовит черновик разбора. Итоговую оценку подтверждает
            преподаватель.
          </p>
        </div>
        {health && (
          <div className="status-pill" title="Состояние сервера">
            <span className="status-dot" aria-hidden="true" />
            {DEMO_MODE ? "Демо-режим" : `Сервер: ${health.status === "ok" ? "доступен" : health.status}`}
            {health.mode ? ` · режим: ${health.mode}` : ""}
          </div>
        )}
      </div>

      {DEMO_MODE && (
        <div className="notice notice-info">
          <strong>Демо-режим.</strong> Кейсы, диалог и разбор работают на локальных
          фикстурах без backend. Это учебная демонстрация интерфейса, а не реальная
          оценка.
        </div>
      )}

      {loading && <LoadingState label="Загружаем учебные кейсы…" />}

      {!loading && error && (
        <ErrorState
          title="Не удалось загрузить кейсы"
          message={error}
          onRetry={() => setReloadKey((key) => key + 1)}
        />
      )}

      {!loading && !error && cases.length === 0 && (
        <EmptyState
          title="Кейсы пока не загружены"
          message="Когда backend вернёт учебные кейсы, они появятся здесь. В демо-режиме набор кейсов уже встроен в сборку."
        />
      )}

      {!loading && !error && cases.length > 0 && (
        <>
          <div className="toolbar">
            <div className="filter-chips" role="group" aria-label="Фильтр по специальности">
              <button
                type="button"
                className={`chip${specialty === "all" ? " chip--active" : ""}`}
                aria-pressed={specialty === "all"}
                onClick={() => setSpecialty("all")}
              >
                Все специальности
              </button>
              {specialties.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`chip${specialty === item ? " chip--active" : ""}`}
                  aria-pressed={specialty === item}
                  onClick={() => setSpecialty(item)}
                >
                  {specialtyLabel(item)}
                </button>
              ))}
            </div>
            <label className="search-field">
              <span className="sr-only">Поиск по кейсам</span>
              <input
                type="search"
                placeholder="Поиск по названию или описанию…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title="Ничего не найдено"
              message="Попробуйте другую специальность или очистите поиск."
            >
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setSpecialty("all");
                  setQuery("");
                }}
              >
                Сбросить фильтры
              </button>
            </EmptyState>
          ) : (
            <div className="cases-grid">
              {filtered.map((item) => (
                <article key={item.case_id} className="card case-card">
                  <div className="case-card__top">
                    <span className="badge">{specialtyLabel(item.specialty)}</span>
                    <span className="badge badge-muted">{item.difficulty}</span>
                    {item.difficulty.toLowerCase().includes("каркас") && (
                      <span className="badge badge-warning">Требует контента</span>
                    )}
                  </div>
                  <h2 className="case-card__title">{item.title}</h2>
                  <p className="case-card__desc">{item.short_description}</p>
                  <div className="case-card__meta">
                    <span>⏱ {item.duration_min} мин</span>
                    <span>ID: {item.case_id}</span>
                  </div>
                  <div className="case-card__actions">
                    <Link
                      to={`/cases/${encodeURIComponent(item.case_id)}`}
                      className="btn btn-primary"
                    >
                      Начать тренировку
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      <section className="info-block">
        <h2>Как проходит тренировка</h2>
        <ol className="steps">
          <li>Прочитайте брифинг и цели кейса.</li>
          <li>Общайтесь с виртуальным пациентом и выполняйте действия.</li>
          <li>Завершите сессию и получите черновик разбора.</li>
          <li>Обсудите результат с преподавателем — он подтверждает оценку.</li>
        </ol>
      </section>
    </div>
  );
}
