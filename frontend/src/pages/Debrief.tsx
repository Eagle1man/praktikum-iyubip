import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getCase, getDebrief, getSession } from "../api/client";
import { EmptyState, ErrorState, LoadingState } from "../components/AsyncState";
import { Badge } from "../components/ui/Badge";
import { Button, buttonClass } from "../components/ui/Button";
import { Meter } from "../components/ui/Meter";
import { Panel } from "../components/ui/Panel";
import { ProgressRing } from "../components/ui/ProgressRing";
import { SectionHeader } from "../components/ui/SectionHeader";
import { Stat } from "../components/ui/Stat";
import type { ScoreReport, SessionState } from "../types";
import "./Debrief.css";

interface LoadResult {
  report: ScoreReport;
  session: SessionState | null;
  caseTitle: string | null;
}

function scoreTone(percent: number): "danger" | "accent" | "success" {
  if (percent < 50) return "danger";
  if (percent < 75) return "accent";
  return "success";
}

function formatDateTimeRu(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("ru-RU");
}

export default function Debrief() {
  const { id: sessionId } = useParams<{ id: string }>();
  const [report, setReport] = useState<ScoreReport | null>(null);
  const [session, setSession] = useState<SessionState | null>(null);
  const [caseTitle, setCaseTitle] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  // Один POST /debrief на пару (sessionId, retry) даже в StrictMode.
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

  const percent = useMemo(() => {
    if (!report || report.max_points <= 0) return 0;
    return Math.round((report.total_points / report.max_points) * 100);
  }, [report]);

  const tone = scoreTone(percent);

  if (loading) {
    return (
      <div className="debrief-page">
        <LoadingState label="Загружаем черновик разбора…" />
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="debrief-page">
        <ErrorState
          title="Не удалось получить разбор"
          message={error ?? "Сервер не вернул данные разбора."}
          hint="Проверьте соединение с сервером или повторите запрос. Если сессия ещё идёт, вернитесь в библиотеку кейсов."
          onRetry={() => setRetryKey((key) => key + 1)}
        >
          <Link to="/cases" className={buttonClass({ variant: "secondary" })}>
            К кейсам
          </Link>
        </ErrorState>
      </div>
    );
  }

  const metaLine = `${report.session_id} · ${report.case_id} · ${formatDateTimeRu(report.generated_at)}`;

  return (
    <div className="debrief-page">
      <header className="debrief-header">
        <div className="debrief-header__main">
          <p className="kicker debrief-kicker">РАЗБОР СЕССИИ · ЧЕРНОВИК</p>
          <h1 className="debrief-title">Черновик разбора</h1>
          {caseTitle ? <p className="debrief-case-title">{caseTitle}</p> : null}
          <p className="debrief-meta mono" aria-label="Идентификаторы и время формирования">
            {metaLine}
          </p>
        </div>
        <div className="debrief-actions">
          <Link to="/cases" className={buttonClass({ variant: "secondary" })}>
            К кейсам
          </Link>
          <div className="debrief-actions__print">
            <Button type="button" variant="secondary" onClick={() => window.print()}>
              Сохранить PDF
            </Button>
            <p className="debrief-print-hint">Откроется диалог печати — выберите «Сохранить как PDF».</p>
          </div>
        </div>
      </header>

            {report.draft ? (
        <div className="debrief-callout debrief-callout--warning" role="note" aria-label="Статус черновика">
          <div className="debrief-callout__marker" aria-hidden="true" />
          <div className="debrief-callout__body">
            <p className="debrief-callout__title">Черновик · учебная симуляция</p>
            <p className="debrief-callout__text">
              Учебная симуляция, не медицинское изделие. Оценка сформирована автоматически и не является итоговой. Итоговое решение принимает преподаватель.
              {report.draft_notice ? ` ${report.draft_notice}` : ""}
            </p>
          </div>
        </div>
      ) : (
        <div className="debrief-callout debrief-callout--neutral" role="status" aria-label="Статус проверки">
          <div className="debrief-callout__marker" aria-hidden="true" />
          <div className="debrief-callout__body">
            <p className="debrief-callout__title">Проверено преподавателем</p>
            <p className="debrief-callout__text">
              Учебная симуляция, не медицинское изделие. Черновик разбора сверен или подтверждён; итоговое решение по оценке принимает преподаватель.
            </p>
          </div>
        </div>
      )}

      <section className="debrief-summary" aria-labelledby="debrief-summary-title">
        <div className="debrief-summary__ring-card">
          <p className="kicker debrief-block-label" id="debrief-summary-title">Сводка</p>
          <div className="debrief-ring-wrap">
            <ProgressRing
              value={report.total_points}
              max={report.max_points}
              size={180}
              stroke={8}
              tone={tone}
              label={`${percent}%`}
              aria-label={`Итоговый балл: ${report.total_points} из ${report.max_points}, ${percent} процентов`}
            />
          </div>
          <p className="debrief-ring-note">
            <span className="debrief-ring-note__mark" aria-hidden="true">—</span>
            <span>Ориентир, не итоговая оценка</span>
          </p>
        </div>

        <div className="debrief-summary__details">
          <div className="debrief-stats">
            <Stat label="Баллы" value={report.total_points} tone={tone} />
            <Stat label="Максимум" value={report.max_points} tone="muted" />
            <Stat label="Критериев" value={report.items.length} tone="info" />
            <Stat label="Доля" value={percent} unit="%" tone={tone} />
          </div>
          <div className="debrief-summary-text">
            <p className="debrief-summary-text__label">Краткий итог</p>
            <p className="debrief-summary-text__body">{report.summary}</p>
          </div>
        </div>
      </section>

      <Panel
        className="debrief-criteria-panel"
        title="Критерии"
        subtitle="Каждый пункт — ориентир для разбора, а не автоматическое решение."
        actions={
          <Badge tone="muted" variant="outline" mono>
            {report.items.length} шт.
          </Badge>
        }
      >
        {report.items.length === 0 ? (
          <EmptyState
            title="Критерии не сформированы"
            message="Сервер не вернул критерии оценки. Разбор нужно проверить вручную."
          />
        ) : (
          <>
            <div className="debrief-table-wrap">
              <table className="table debrief-table">
                <caption className="sr-only">Оценка по критериям сессии</caption>
                <thead>
                  <tr>
                    <th scope="col" className="debrief-col-criterion">Критерий</th>
                    <th scope="col" className="debrief-col-score">Балл</th>
                    <th scope="col" className="debrief-col-status">Статус</th>
                    <th scope="col" className="debrief-col-comment">Комментарий</th>
                  </tr>
                </thead>
                <tbody>
                  {report.items.map((item, index) => (
                    <tr key={`${item.criterion}-${index}`} className="debrief-row">
                      <th scope="row" className="debrief-criterion-cell">
                        <span className="debrief-criterion-name">{item.criterion}</span>
                      </th>
                      <td className="debrief-score-cell">
                        <div className="debrief-score-cell__inner">
                          <Meter
                            value={item.points}
                            max={item.max_points}
                            tone={item.passed ? "success" : "danger"}
                            size="sm"
                            label={`Балл по критерию: ${item.criterion}`}
                            className="debrief-meter"
                          />
                          <span className="debrief-score-value mono">
                            {item.points} / {item.max_points}
                          </span>
                        </div>
                      </td>
                      <td className="debrief-status-cell">
                        <Badge
                          tone={item.passed ? "success" : "danger"}
                          variant="soft"
                        >
                          {item.passed ? "зачтено" : "не зачтено"}
                        </Badge>
                      </td>
                      <td className="debrief-comment-cell">
                        {item.comment ? (
                          <p className="debrief-comment">{item.comment}</p>
                        ) : (
                          <p className="debrief-comment debrief-comment--empty">—</p>
                        )}
                        {item.evidence ? (
                          <p className="debrief-evidence mono">
                            <span className="debrief-evidence__label">основание: </span>
                            {item.evidence}
                          </p>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="debrief-criteria-cards" aria-label="Оценка по критериям">
              {report.items.map((item, index) => (
                <article
                  key={`${item.criterion}-${index}`}
                  className={`debrief-criterion-card ${item.passed ? "is-passed" : "is-missed"}`}
                >
                  <div className="debrief-criterion-card__top">
                    <h3 className="debrief-criterion-card__title">{item.criterion}</h3>
                    <Badge tone={item.passed ? "success" : "danger"} variant="soft">
                      {item.passed ? "зачтено" : "не зачтено"}
                    </Badge>
                  </div>
                  <div className="debrief-criterion-card__score">
                    <Meter
                      value={item.points}
                      max={item.max_points}
                      tone={item.passed ? "success" : "danger"}
                      size="sm"
                      label={`Балл по критерию: ${item.criterion}`}
                    />
                    <span className="debrief-score-value mono">
                      {item.points} / {item.max_points}
                    </span>
                  </div>
                  {item.comment ? (
                    <p className="debrief-comment">{item.comment}</p>
                  ) : (
                    <p className="debrief-comment debrief-comment--empty">Комментарий отсутствует.</p>
                  )}
                  {item.evidence ? (
                    <p className="debrief-evidence mono">
                      <span className="debrief-evidence__label">основание: </span>
                      {item.evidence}
                    </p>
                  ) : null}
                </article>
              ))}
            </div>
          </>
        )}
      </Panel>

      <section className="debrief-explain" aria-labelledby="debrief-explain-title">
        <SectionHeader
          eyebrow="Справка"
          title="Как читать разбор"
          lead="Разбор помогает увидеть ход решения. Он не заменяет проверку преподавателя."
          id="debrief-explain-title"
        />
        <ol className="debrief-explain-list">
          <li className="debrief-explain-item">
            <span className="debrief-explain-num mono" aria-hidden="true">01</span>
            <div className="debrief-explain-body">
              <p className="debrief-explain-heading">Баллы ориентировочные</p>
              <p className="debrief-explain-text">
                Процент и сумма баллов показывают предварительный итог. Они помогают быстро увидеть сильные и слабые места, но не являются итоговой оценкой.
              </p>
            </div>
          </li>
          <li className="debrief-explain-item">
            <span className="debrief-explain-num mono" aria-hidden="true">02</span>
            <div className="debrief-explain-body">
              <p className="debrief-explain-heading">Критерий связан с действием</p>
              <p className="debrief-explain-text">
                Каждый критерий опирается на действие или реплику в сессии. Если у пункта есть основание, оно указано под комментарием.
              </p>
            </div>
          </li>
          <li className="debrief-explain-item">
            <span className="debrief-explain-num mono" aria-hidden="true">03</span>
            <div className="debrief-explain-body">
              <p className="debrief-explain-heading">Решение принимает преподаватель</p>
              <p className="debrief-explain-text">
                Окончательное решение по оценке, зачёту и замечаниям принимает преподаватель. При сомнении опирайтесь на материалы кейса и запись сессии.
              </p>
            </div>
          </li>
        </ol>
      </section>

      <footer className="debrief-footer-note">
        <p className="debrief-footer-note__text">
          <span className="mono">session:</span> {report.session_id}
          <span className="debrief-footer-note__sep" aria-hidden="true"> / </span>
          <span className="mono">case:</span> {report.case_id}
          {session ? (
            <>
              <span className="debrief-footer-note__sep" aria-hidden="true"> / </span>
              <span className="mono">status:</span> {session.status}
            </>
          ) : null}
        </p>
      </footer>
    </div>
  );
}
