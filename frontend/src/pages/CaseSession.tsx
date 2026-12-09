import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  DEMO_MODE,
  getCase,
  sendAction,
  sendMessage,
  startSession,
} from "../api/client";
import { ErrorState, LoadingState } from "../components/AsyncState";
import { formatTime } from "../constants";
import { useElapsedTime } from "../hooks/useElapsedTime";
import type {
  CaseAction,
  CasePublic,
  SessionState,
  Vitals,
} from "../types";

const ROLE_LABELS: Record<string, string> = {
  student: "Вы (студент)",
  patient: "Пациент",
  system: "Система",
  tutor: "Наставник",
  examiner: "Экзаменатор",
};

const STATUS_LABELS: Record<string, string> = {
  briefing: "Брифинг",
  active: "Сессия активна",
  debrief: "Сессия завершена",
};

const VITAL_LABELS: Record<string, string> = {
  bp: "АД",
  hr: "Пульс",
  rr: "ЧД",
  spo2: "SpO2",
  temperature: "Температура",
};

interface InitData {
  detail: CasePublic;
  session: SessionState;
}

interface SessionEvent {
  key: string;
  time: string;
  label: string;
  kind: "action" | "red_flag";
}

function asText(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value;
  if (typeof value === "number") return String(value);
  return null;
}

function vitalsEntries(vitals?: Vitals): Array<[string, string]> {
  if (!vitals) return [];
  return Object.entries(vitals)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => [VITAL_LABELS[key] ?? key, String(value)]);
}

export default function CaseSession() {
  const { id: caseId } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [detail, setDetail] = useState<CasePublic | null>(null);
  const [session, setSession] = useState<SessionState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [messageText, setMessageText] = useState("");
  const [sending, setSending] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);

  // Кэш запуска сессии на ключ (caseId, retry): StrictMode не создаёт две сессии.
  const initCacheRef = useRef<{ key: string; promise: Promise<InitData> } | null>(
    null,
  );
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const elapsed = useElapsedTime(session?.started_at);

  useEffect(() => {
    if (!caseId) {
      setError("Не указан идентификатор кейса.");
      setLoading(false);
      return;
    }
    const key = `${caseId}:${retryKey}`;
    if (!initCacheRef.current || initCacheRef.current.key !== key) {
      initCacheRef.current = {
        key,
        promise: (async () => {
          const caseDetail = await getCase(caseId);
          const sessionState = await startSession(caseId);
          return { detail: caseDetail, session: sessionState };
        })(),
      };
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    initCacheRef.current.promise
      .then((data) => {
        if (cancelled) return;
        setDetail(data.detail);
        setSession(data.session);
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setError(
          reason instanceof Error
            ? reason.message
            : "Не удалось запустить учебную сессию.",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [caseId, retryKey]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [session?.messages.length]);

  const events = useMemo<SessionEvent[]>(() => {
    if (!session) return [];
    const list: SessionEvent[] = [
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
    return list.sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
  }, [session]);

  const submitMessage = async () => {
    const text = messageText.trim();
    if (!text || !session || sending || session.status === "debrief") return;

    setSending(true);
    setError(null);
    try {
      const next = await sendMessage(session.session_id, text);
      setSession(next);
      setMessageText("");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Не удалось отправить сообщение.",
      );
    } finally {
      setSending(false);
    }
  };

  const handleSendMessage = (event: FormEvent) => {
    event.preventDefault();
    void submitMessage();
  };

  const handleAction = async (action: CaseAction) => {
    if (!session || actionBusy || session.status === "debrief") return;
    setActionBusy(action.action_id);
    setError(null);
    try {
      const next = await sendAction(session.session_id, action.action_id);
      setSession(next);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Не удалось выполнить действие.",
      );
    } finally {
      setActionBusy(null);
    }
  };

  const handleFinish = () => {
    if (!session) return;
    navigate(`/sessions/${encodeURIComponent(session.session_id)}/debrief`);
  };

  if (loading) {
    return (
      <div className="page">
        <LoadingState label="Загружаем кейс и запускаем сессию…" />
      </div>
    );
  }

  if (error && !session) {
    return (
      <div className="page">
        <ErrorState
          title="Не удалось открыть кейс"
          message={error}
          onRetry={() => setRetryKey((key) => key + 1)}
        >
          <Link to="/cases" className="btn btn-secondary">
            К библиотеке кейсов
          </Link>
        </ErrorState>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="page">
        <ErrorState title="Сессия не создана" message="Сервер вернул пустой ответ." />
      </div>
    );
  }

  const actions = session.available_actions ?? detail?.actions ?? [];
  const takenIds = new Set(session.actions_taken.map((item) => item.action_id));
  const isFinished = session.status === "debrief";
  const vitalRows = vitalsEntries(session.vitals);
  const patientCard = detail?.patient_card ?? {};

  const patientFields = (
    [
      ["Возраст", asText(patientCard.age) ?? ""],
      ["Пол", asText(patientCard.sex) ?? ""],
      ["Место", asText(patientCard.setting) ?? ""],
      ["Жалоба", asText(patientCard.complaint) ?? ""],
    ] as Array<[string, string]>
  ).filter(([, value]) => value !== "");

  return (
    <div className="page">
      <div className="page-header page-header--compact">
        <div>
          <p className="eyebrow">Учебная сессия</p>
          <h1>{detail?.title ?? "Кейс"}</h1>
          <p className="page-lead">
            {detail?.short_description ??
              "Общайтесь с пациентом и выполняйте действия по сценарию."}
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-secondary" onClick={() => navigate("/cases")}>
            К списку кейсов
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleFinish}
            disabled={isFinished}
          >
            {isFinished ? "Разбор готов" : "Завершить и получить разбор"}
          </button>
        </div>
      </div>

      <div className="session-meta" role="status">
        <span className={`session-status status-${session.status}`}>
          {STATUS_LABELS[session.status] ?? session.status}
        </span>
        <span className="session-meta__item">Сессия: {session.session_id}</span>
        <span className="session-meta__item">Кейс: {session.case_id}</span>
        <span className="session-meta__item">Время: {elapsed}</span>
      </div>

      <div className="notice notice-warning">
        <strong>Учебная симуляция.</strong> Это тренировка на синтетическом кейсе, а
        не реальный приём. Не используйте результат как медицинское решение. Итог
        принимает преподаватель.
      </div>

      {DEMO_MODE && (
        <div className="notice notice-info">
          <strong>Демо-режим.</strong> Диалог и действия обрабатываются локальными
          фикстурами без backend. Сессии хранятся в памяти вкладки.
        </div>
      )}

      {error && (
        <div className="notice notice-error" role="alert">
          {error}
        </div>
      )}

      <div className="session-layout">
        <section className="card chat-panel" aria-labelledby="chat-title">
          <div className="panel-header">
            <h2 id="chat-title">Диалог с пациентом</h2>
            <span className="hint">{session.messages.length} сообщений</span>
          </div>

          <div className="messages" aria-live="polite">
            {session.messages.map((message, index) => (
              <div
                key={`${message.role}-${index}`}
                className={`message message-${message.role}`}
              >
                <div className="message__meta">
                  <span className="message__role">
                    {ROLE_LABELS[message.role] ?? message.role}
                  </span>
                </div>
                <div className="message__text">{message.content}</div>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          <form className="message-form" onSubmit={handleSendMessage}>
            <label className="sr-only" htmlFor="message-input">
              Сообщение пациенту
            </label>
            <textarea
              id="message-input"
              className="message-input"
              rows={3}
              placeholder="Введите вопрос или реплику для пациента…"
              value={messageText}
              onChange={(event) => setMessageText(event.target.value)}
              disabled={isFinished || sending}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void submitMessage();
                }
              }}
            />
            <div className="message-form__actions">
              <span className="hint">Enter — отправить, Shift+Enter — новая строка</span>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isFinished || sending || !messageText.trim()}
              >
                {sending ? "Отправка…" : "Отправить"}
              </button>
            </div>
          </form>
        </section>

        <aside className="side-panel">
          <section className="card" aria-labelledby="vitals-title">
            <div className="panel-header">
              <h2 id="vitals-title">Показатели</h2>
              <span className="badge badge-muted">только просмотр</span>
            </div>
            {vitalRows.length === 0 ? (
              <p className="muted">
                Показатели появятся после измерения (в этом кейсе они могут не
                оцениваться).
              </p>
            ) : (
              <ul className="vitals-list">
                {vitalRows.map(([label, value]) => (
                  <li key={label} className="vital-item">
                    <span className="vital-name">{label}</span>
                    <span className="vital-value">{value}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card" aria-labelledby="actions-title">
            <div className="panel-header">
              <h2 id="actions-title">Действия</h2>
              <span className="badge badge-muted">
                {takenIds.size}/{actions.length}
              </span>
            </div>
            {actions.length === 0 ? (
              <p className="muted">Доступные действия появятся по ходу сценария.</p>
            ) : (
              <div className="actions-list">
                {actions.map((action) => {
                  const taken = takenIds.has(action.action_id);
                  return (
                    <button
                      key={action.action_id}
                      type="button"
                      className={`action-item${taken ? " action-item--done" : ""}`}
                      onClick={() => void handleAction(action)}
                      disabled={isFinished || actionBusy !== null || taken}
                    >
                      <span className="action-item__label">
                        {actionBusy === action.action_id
                          ? "Выполняется…"
                          : taken
                            ? `✓ ${action.label}`
                            : action.label}
                      </span>
                      <span className="action-item__desc">{action.description}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="card" aria-labelledby="flags-title">
            <div className="panel-header">
              <h2 id="flags-title">Красные флаги</h2>
              <span className="badge badge-muted">
                {session.red_flags_triggered.length}
              </span>
            </div>
            {session.red_flags_triggered.length === 0 ? (
              <p className="muted">Пока не зафиксированы.</p>
            ) : (
              <ul className="flag-list">
                {session.red_flags_triggered.map((flag) => (
                  <li key={`${flag.flag_id}-${flag.detected_at}`} className="flag-item">
                    <strong>{flag.description}</strong>
                    <span className="flag-item__meta">
                      {formatTime(flag.detected_at)} · источник: {flag.source}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card" aria-labelledby="events-title">
            <div className="panel-header">
              <h2 id="events-title">События</h2>
              <span className="badge badge-muted">{events.length}</span>
            </div>
            {events.length === 0 ? (
              <p className="muted">Действия и флаги появятся здесь.</p>
            ) : (
              <ol className="event-list">
                {events.map((event) => (
                  <li key={event.key} className={`event-item event-${event.kind}`}>
                    <span className="event-item__time">{formatTime(event.time)}</span>
                    <span className="event-item__label">{event.label}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {detail && (
            <section className="card card-muted" aria-labelledby="about-title">
              <div className="panel-header">
                <h2 id="about-title">О кейсе</h2>
              </div>
              {patientFields.length > 0 && (
                <dl className="meta-list">
                  {patientFields.map(([label, value]) => (
                    <div key={label} className="meta-row">
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {detail.learning_goals.length > 0 && (
                <>
                  <h3 className="subheading">Цели обучения</h3>
                  <ul className="hint-list">
                    {detail.learning_goals.map((goal) => (
                      <li key={goal}>{goal}</li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
