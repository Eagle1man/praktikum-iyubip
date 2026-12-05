import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getDebrief } from "../api/client";
import type { ScoreReport } from "../types";

const statusLabels: Record<string, string> = {
  ok: "Выполнено",
  missed: "Пропущено",
  critical: "Критическая ошибка",
  needs_review: "Требует проверки",
};

const statusClass: Record<string, string> = {
  ok: "score-ok",
  missed: "score-missed",
  critical: "score-critical",
  needs_review: "score-review",
};

const eventKindLabels: Record<string, string> = {
  action: "Действие",
  message: "Сообщение",
  system: "Система",
  critical: "Критическое событие",
};

export default function Debrief() {
  const { id: sessionId } = useParams<{ id: string }>();
  const [report, setReport] = useState<ScoreReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionId) {
      setError("Не указан идентификатор сессии.");
      setLoading(false);
      return;
    }
    const id = sessionId;

    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const data = await getDebrief(id);
        if (!cancelled) setReport(data);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Не удалось загрузить разбор.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  if (loading) {
    return (
      <div className="page">
        <div className="card card-muted">Формируем разбор сессии…</div>
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="page">
        <div className="card card-error" role="alert">
          <strong>Не удалось получить разбор.</strong>
          <p>{error ?? "Ответ сервера пуст."}</p>
          <p className="hint">
            Разбор формируется после завершения учебной сессии. Если сессия ещё активна,
            вернитесь к кейсу и завершите её.
          </p>
          <Link to="/" className="btn btn-secondary">
            К списку кейсов
          </Link>
        </div>
      </div>
    );
  }

  const scoreItems = report.score_items ?? [];
  const timeline = report.timeline ?? [];
  const warnings = report.warnings ?? [];

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <p className="eyebrow">Разбор сессии</p>
          <h1>{report.case_title ? `Разбор: ${report.case_title}` : "Разбор кейса"}</h1>
          <p className="page-lead">
            Ниже — черновик результатов учебной сессии. Он помогает увидеть сильные стороны
            и зоны роста, но не является итоговой оценкой.
          </p>
        </div>
        <div className="header-actions">
          <Link to="/" className="btn btn-secondary">
            К списку кейсов
          </Link>
        </div>
      </div>

      <div className="notice notice-warning notice-strong">
        <strong>Требует проверки преподавателем.</strong> Это черновик оценки, сформированный
        системой автоматически. ИИ не выставляет итоговую оценку. Преподаватель проверяет
        разбор, подтверждает или корректирует результат.
      </div>

      {report.summary && (
        <section className="card">
          <div className="panel-header">
            <h2>Краткий итог</h2>
            <span className="badge badge-muted">
              Статус: {report.status === "draft" ? "черновик" : report.status}
            </span>
          </div>
          <p className="summary-text">{report.summary}</p>
        </section>
      )}

      {warnings.length > 0 && (
        <section className="card card-error">
          <div className="panel-header">
            <h2>Важные замечания</h2>
          </div>
          <ul className="plain-list">
            {warnings.map((warning, index) => (
              <li key={index}>{warning}</li>
            ))}
          </ul>
        </section>
      )}

      <div className="debrief-layout">
        <section className="card">
          <div className="panel-header">
            <h2>Черновик оценки по критериям</h2>
            <span className="badge badge-muted">{scoreItems.length} пунктов</span>
          </div>

          {scoreItems.length === 0 ? (
            <p className="muted">Критерии оценки пока не переданы сервером.</p>
          ) : (
            <div className="score-list">
              {scoreItems.map((item) => (
                <div key={item.id} className={`score-item ${statusClass[item.status] ?? ""}`}>
                  <div className="score-item__header">
                    <span className="score-item__criterion">{item.criterion}</span>
                    <span className={`score-badge ${statusClass[item.status] ?? ""}`}>
                      {statusLabels[item.status] ?? item.status}
                    </span>
                  </div>
                  {item.comment && <p className="score-item__comment">{item.comment}</p>}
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
            Любой пункт может быть изменён преподавателем после проверки исходной сессии.
          </p>
        </section>

        <section className="card">
          <div className="panel-header">
            <h2>Таймлайн сессии</h2>
            <span className="badge badge-muted">{timeline.length} событий</span>
          </div>

          {timeline.length === 0 ? (
            <p className="muted">События сессии пока не переданы сервером.</p>
          ) : (
            <ol className="timeline">
              {timeline.map((event) => (
                <li key={event.id} className={`timeline-item timeline-${event.kind ?? "default"}`}>
                  <div className="timeline-meta">
                    <span className="timeline-time">{event.time ?? "—"}</span>
                    <span className="timeline-kind">
                      {eventKindLabels[event.kind ?? ""] ?? "Событие"}
                    </span>
                  </div>
                  <div className="timeline-label">{event.label}</div>
                  {event.details && <div className="timeline-details">{event.details}</div>}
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
          <li>Помните: симулятор — для тренировки, а не для реальных клинических решений.</li>
        </ul>
      </section>
    </div>
  );
}
