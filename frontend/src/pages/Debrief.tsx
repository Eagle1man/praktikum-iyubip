import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getCase, getDebrief, getSession } from "../api/client";
import { EmptyState, ErrorState, LoadingState } from "../components/AsyncState";
import { formatDateTime, formatTime } from "../constants";
import type { ScoreReport, SessionState } from "../types";

interface LoadResult {
  report: ScoreReport;
  session: SessionState | null;
  caseTitle: string | null;
}

interface TimelineEntry {
  key: string;
  time: string;
  label: string;
  kind: "action" | "red_flag";
}

export default function Debrief() {
  const { id: sessionId } = useParams<{ id: string }>();
  const [report, setReport] = useState<ScoreReport | null>(null);
  const [session, setSession] = useState<SessionState | null>(null);
  const [caseTitle, setCaseTitle] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  // Один POST /debrief на ключ (sessionId, retry) даже в StrictMode.
  const loadCacheRef = useRef<{
    key: string;
    promise: Promise<LoadResult>;
  } | null>(null);

  useEffect(() => {
    if (!sessionId) {
      setError("Не указан идентификатор сессии.");
      setLoading(false);
      return;
    }
    const key = `${sessionId}:${retryKey}`;
    if (!loadCacheRef.current || loadCacheRef.current.key !== key) {
      loadCacheRef.current = {
        key,
        promise: (async (): Promise<LoadResult> => {
          const reportData = await getDebrief(sessionId);
          const [sessionResult, caseResult] = await Promise.allSettled([
            getSession(sessionId),
            getCase(reportData.case_id),
          ]);
          return {
            report: reportData,
            session:
              sessionResult.status === "fulfilled" ? sessionResult.value : null,
            caseTitle:
              caseResult.status === "fulfilled" ? caseResult.value.title : null,
          };
        })(),
      };
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    loadCacheRef.current.promise
      .then((data) => {
        if (cancelled) return;
        setReport(data.report);
        setSession(data.session);
        setCaseTitle(data.caseTitle);
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setError(
          reason instanceof Error
            ? reason.message
            : "Не удалось загрузить разбор сессии.",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [sessionId, retryKey]);

  const timeline = useMemo<TimelineEntry[]>(() => {
    if (!session) return [];
    const entries: TimelineEntry[] = [
      ...session.actions_taken.map((action) => ({
        key: `action-${action.action_id}-${action.performed_at}`,
        time: action.performed_at,
        label: action.label,
        kind: "action" as const,
      })),
      ...session.red_flags_triggered.map((flag) => ({
        key: `flag-${flag.flag_id}-${flag.detected_at}`,
        time: flag.detected_at,
        label: flag.description,
        kind: "red_flag" as const,
      })),
    ];
    return entries.sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
  }, [session]);

  if (loading) {
    return (
      <div className="page">
        <LoadingState label="Формируем черновик разбора…" />
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="page">
        <ErrorState
          title="Не удалось получить разбор"
          message={error ?? "Сервер вернул пустой ответ."}
          hint="Разбор формируется после завершения учебной сессии. Если сессия ещё активна, вернитесь к кейсу и завершите её. Или включите демо-режим."
          onRetry={() => setRetryKey((key) => key + 1)}
        >
          <Link to="/cases" className="btn btn-secondary">
            К библиотеке кейсов
          </Link>
        </ErrorState>
      </div>
    );
  }

  const percent =
    report.max_points > 0
      ? Math.round((report.total_points / report.max_points) * 100)
      : 0;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <p className="eyebrow">Разбор сессии</p>
          <h1>{caseTitle ? `Разбор: ${caseTitle}` : "Разбор кейса"}</h1>
          <p className="page-lead">
            Черновик результатов учебной сессии помогает увидеть сильные стороны и
            зоны роста. Это не итоговая оценка.
          </p>
        </div>
        <div className="header-actions">
          <Link to="/cases" className="btn btn-secondary">
            К библиотеке кейсов
          </Link>
        </div>
      </div>

      <div className="notice notice-warning notice-strong">
        <strong>Черновик. Требует проверки преподавателем.</strong>{" "}
        {report.draft_notice}
      </div>

      <div className="debrief-summary">
        <section className="card debrief-total" aria-labelledby="total-title">
          <h2 id="total-title">Черновой балл</h2>
          <p className="debrief-total__value">
            {report.total_points} <span>/ {report.max_points}</span>
          </p>
          <div
            className="progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={report.max_points}
            aria-valuenow={report.total_points}
            aria-label="Черновой балл демо-разбора"
          >
            <span className="progress__bar" style={{ width: `${percent}%` }} />
          </div>
          <p className="hint">
            {percent}% демо-чеклиста. Не итоговая оценка: её выставляет преподаватель.
          </p>
          <p className="hint">
            Сформировано: {formatDateTime(report.generated_at)}
          </p>
        </section>

        <section className="card" aria-labelledby="summary-title">
          <div className="panel-header">
            <h2 id="summary-title">Краткий итог</h2>
            <span className="badge badge-muted">
              {report.draft ? "черновик ИИ" : "проверено"}
            </span>
          </div>
          <p className="summary-text">{report.summary}</p>
          <p className="disclaimer-inline">
            Сессия: {report.session_id} · Кейс: {report.case_id}
          </p>
        </section>
      </div>

      <div className="debrief-layout">
        <section className="card" aria-labelledby="items-title">
          <div className="panel-header">
            <h2 id="items-title">Черновик оценки по критериям</h2>
            <span className="badge badge-muted">{report.items.length} пунктов</span>
          </div>

          {report.items.length === 0 ? (
            <EmptyState
              title="Критерии не переданы"
              message="Сервер не вернул пункты оценки. Разбор требует ручной проверки преподавателем."
            />
          ) : (
            <div className="score-list">
              {report.items.map((item, index) => (
                <div
                  key={`${item.criterion}-${index}`}
                  className={`score-item ${item.passed ? "score-ok" : "score-missed"}`}
                >
                  <div className="score-item__header">
                    <span className="score-item__criterion">{item.criterion}</span>
                    <span
                      className={`score-badge ${item.passed ? "score-ok" : "score-missed"}`}
                    >
                      {item.passed ? "Засчитано" : "Не засчитано"} · {item.points}/
                      {item.max_points}
                    </span>
                  </div>
                  {item.comment && (
                    <p className="score-item__comment">{item.comment}</p>
                  )}
                  {item.evidence && (
                    <p className="score-item__evidence">
                      <span className="label">Основание:</span> {item.evidence}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          <p className="disclaimer-inline">
            Любой пункт может быть изменён преподавателем после проверки исходной
            сессии.
          </p>
        </section>

        <section className="card" aria-labelledby="timeline-title">
          <div className="panel-header">
            <h2 id="timeline-title">Таймлайн сессии</h2>
            <span className="badge badge-muted">{timeline.length} событий</span>
          </div>

          {timeline.length === 0 ? (
            <p className="muted">
              События не загружены или в сессии не было действий и красных флагов.
            </p>
          ) : (
            <ol className="timeline">
              {timeline.map((event) => (
                <li
                  key={event.key}
                  className={`timeline-item timeline-${event.kind}`}
                >
                  <div className="timeline-meta">
                    <span className="timeline-time">{formatTime(event.time)}</span>
                    <span className="timeline-kind">
                      {event.kind === "action" ? "Действие" : "Красный флаг"}
                    </span>
                  </div>
                  <div className="timeline-label">{event.label}</div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <section className="card card-muted">
        <h2>Что дальше</h2>
        <ul className="plain-list">
          <li>Обсудите с преподавателем спорные пункты и пропущенные действия.</li>
          <li>При необходимости повторите кейс и сравните ход решений.</li>
          <li>
            Помните: симулятор — для тренировки, а не для реальных клинических
            решений.
          </li>
        </ul>
      </section>
    </div>
  );
}
