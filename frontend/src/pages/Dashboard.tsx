import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getHealth, listCases } from "../api/client";
import type { CaseSummary, HealthStatus } from "../types";

const specialtyLabels: Record<string, string> = {
  nursing: "Сестринское дело",
  dentistry: "Стоматология",
  pharmacy: "Фармацевтика",
};

function formatSpecialty(value: string, label?: string): string {
  if (label) return label;
  return specialtyLabels[value] ?? value;
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [startingCaseId, setStartingCaseId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [healthResult, casesResult] = await Promise.allSettled([
          getHealth(),
          listCases(),
        ]);

        if (cancelled) return;

        if (healthResult.status === "fulfilled") {
          setHealth(healthResult.value);
        }

        if (casesResult.status === "fulfilled") {
          setCases(casesResult.value);
        } else {
          const reason = casesResult.reason;
          setError(
            reason instanceof Error
              ? reason.message
              : "Не удалось загрузить список кейсов.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleStart = (caseId: string) => {
    setStartingCaseId(caseId);
    navigate(`/cases/${encodeURIComponent(caseId)}`);
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <p className="eyebrow">Учебный тренажёр</p>
          <h1>Клинические кейсы</h1>
          <p className="page-lead">
            Выберите учебный кейс для тренировки. Система разыграет сценарий и подготовит
            черновик разбора — итоговую оценку подтверждает преподаватель.
          </p>
        </div>
        {health && (
          <div className="status-pill" title="Состояние сервера">
            <span className="status-dot" aria-hidden="true" />
            Сервер: {health.status === "ok" ? "доступен" : health.status}
            {health.mode ? ` · режим: ${health.mode}` : ""}
          </div>
        )}
      </div>

      {loading && <div className="card card-muted">Загрузка кейсов…</div>}

      {error && (
        <div className="card card-error" role="alert">
          <strong>Не удалось загрузить данные.</strong>
          <p>{error}</p>
          <p className="hint">
            Убедитесь, что backend запущен (по умолчанию порт 8000), и обновите страницу.
          </p>
        </div>
      )}

      {!loading && !error && cases.length === 0 && (
        <div className="card card-muted">
          <strong>Кейсы пока не загружены.</strong>
          <p>
            Когда backend вернёт список учебных кейсов, они появятся здесь. В демо-режиме
            можно добавить синтетические кейсы на стороне сервера.
          </p>
        </div>
      )}

      {!loading && cases.length > 0 && (
        <div className="cases-grid">
          {cases.map((caseItem) => (
            <article key={caseItem.id} className="card case-card">
              <div className="case-card__top">
                <span className="badge">
                  {formatSpecialty(caseItem.specialty, caseItem.specialty_label)}
                </span>
                {caseItem.difficulty && (
                  <span className="badge badge-muted">{caseItem.difficulty}</span>
                )}
              </div>
              <h2 className="case-card__title">{caseItem.title}</h2>
              {caseItem.description && (
                <p className="case-card__desc">{caseItem.description}</p>
              )}
              <div className="case-card__meta">
                {caseItem.duration_minutes ? (
                  <span>⏱ {caseItem.duration_minutes} мин</span>
                ) : (
                  <span>Учебная сессия</span>
                )}
              </div>
              <div className="case-card__actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleStart(caseItem.id)}
                  disabled={startingCaseId === caseItem.id}
                >
                  {startingCaseId === caseItem.id ? "Открываем…" : "Начать"}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <section className="info-block">
        <h2>Как проходит тренировка</h2>
        <ol className="steps">
          <li>Прочитайте брифинг и роль в кейсе.</li>
          <li>Общайтесь с виртуальным пациентом и выполняйте действия.</li>
          <li>Завершите сессию и получите черновик разбора.</li>
          <li>Обсудите результат с преподавателем — он подтверждает оценку.</li>
        </ol>
      </section>
    </div>
  );
}
