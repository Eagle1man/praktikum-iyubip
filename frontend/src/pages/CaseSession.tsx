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
import { Badge, Button, Callout, Kbd, Timeline } from "../components/ui";
import type { TimelineItem } from "../components/ui";
import { formatTime } from "../constants";
import { useElapsedTime } from "../hooks/useElapsedTime";
import type {
  CaseAction,
  CasePublic,
  SessionState,
  Vitals,
} from "../types";
import "./CaseSession.css";

const ROLE_LABELS: Record<string, string> = {
  student: "Студент",
  patient: "Пациент",
  system: "Система",
  tutor: "Наставник",
  examiner: "Экзаменатор",
};

const STATUS_LABELS: Record<string, string> = {
  briefing: "Брифинг",
  active: "Активна",
  debrief: "Разбор",
};

const STATUS_TONE: Record<string, "info" | "primary" | "accent" | "muted"> = {
  briefing: "info",
  active: "primary",
  debrief: "accent",
};

interface VitalDef {
  key: keyof Vitals;
  label: string;
  unit: string;
  min: number;
  max: number;
}

const VITAL_DEFS: VitalDef[] = [
  { key: "hr", label: "ЧСС", unit: "уд/мин", min: 40, max: 160 },
  { key: "spo2", label: "SpO2", unit: "%", min: 80, max: 100 },
  { key: "rr", label: "ЧД", unit: "/мин", min: 8, max: 40 },
  { key: "temperature", label: "Темп.", unit: "°C", min: 34, max: 41 },
  { key: "bp", label: "АД", unit: "", min: 0, max: 0 },
];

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
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return null;
}

function parseNumeric(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const match = value.match(/-?\d+(?:[.,]\d+)?/);
    if (!match) return null;
    const n = Number.parseFloat(match[0].replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function vitalPercent(value: unknown, def: VitalDef): number | null {
  if (def.max <= def.min) return null;
  const n = parseNumeric(value);
  if (n === null) return null;
  const pct = ((n - def.min) / (def.max - def.min)) * 100;
  return Math.max(0, Math.min(100, pct));
}

function roleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role;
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

  // Кэш инициализации (caseId, retryKey) и защита от двойного запуска в StrictMode.
  const initCacheRef = useRef<{ key: string; promise: Promise<InitData> } | null>(
    null,
  );
  const messagesRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const elapsed = useElapsedTime(session?.started_at);

  useEffect(() => {
    if (!caseId) {
      setError("Не передан идентификатор кейса.");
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
    // Прокручиваем только ленту диалога, а не окно: иначе на мобильном
    // страница «прыгает» вниз при загрузке и скрывает шапку/пациента.
    const list = messagesRef.current;
    if (!list) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    list.scrollTo({ top: list.scrollHeight, behavior: reduce ? "auto" : "smooth" });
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
      composerRef.current?.focus();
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
      <div className="cs-page">
        <LoadingState label="Загружаем кейс и запускаем сессию..." />
      </div>
    );
  }

  if (error && !session) {
    return (
      <div className="cs-page">
        <ErrorState
          title="Не удалось открыть сессию"
          message={error}
          onRetry={() => setRetryKey((key) => key + 1)}
        >
          <Link to="/cases" className="btn btn--secondary">
            К списку кейсов
          </Link>
        </ErrorState>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="cs-page">
        <ErrorState title="Сессия не найдена" message="Сессия ещё не была создана." />
      </div>
    );
  }

  const actions = session.available_actions ?? detail?.actions ?? [];
  const takenIds = new Set(session.actions_taken.map((item) => item.action_id));
  const isFinished = session.status === "debrief";
  const patientCard = detail?.patient_card ?? {};
  const patientName = asText(patientCard.name);
  const patientMeta = [
    asText(patientCard.age) ? `Возраст: ${asText(patientCard.age)}` : null,
    asText(patientCard.sex) ? `Пол: ${asText(patientCard.sex)}` : null,
    asText(patientCard.setting) ? `Место: ${asText(patientCard.setting)}` : null,
  ].filter((v): v is string => Boolean(v));
  const complaint = asText(patientCard.complaint);

  const vitalItems = VITAL_DEFS.map((def) => {
    const raw = session.vitals?.[def.key];
    if (raw === undefined || raw === null || raw === "") return null;
    const value = String(raw);
    const pct = vitalPercent(raw, def);
    return { ...def, value, pct };
  }).filter((v): v is VitalDef & { value: string; pct: number | null } => Boolean(v));

  const timelineItems: TimelineItem[] = events.map((event) => ({
    id: event.key,
    title: event.label,
    meta: formatTime(event.time),
    tone: event.kind === "red_flag" ? "danger" : "primary",
  }));

  const redFlagCount = session.red_flags_triggered.length;

  return (
    <div className="cs-page">
      <header className="cs-topbar" aria-label="Панель сессии">
        <div className="cs-topbar__left">
          <button
            type="button"
            className="cs-back"
            onClick={() => navigate("/cases")}
            aria-label="Вернуться к списку кейсов"
          >
            <svg className="cs-back__icon" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M10 3 5 8l5 5" stroke="currentColor" strokeWidth="1.2" />
            </svg>
            <span className="cs-back__label">Кейсы</span>
          </button>
          <div className="cs-topbar__heading">
            <p className="kicker cs-topbar__eyebrow">Учебная сессия</p>
            <h1 className="cs-topbar__title">{detail?.title ?? "Кейс"}</h1>
            <p className="cs-topbar__ids mono">
              <span className="cs-topbar__id">session: {session.session_id}</span>
              <span className="cs-topbar__sep" aria-hidden="true">/</span>
              <span className="cs-topbar__id">case: {session.case_id}</span>
            </p>
          </div>
        </div>

        <div className="cs-topbar__right">
          <div className="cs-topbar__status">
            <span className="cs-topbar__status-label">Статус</span>
            <Badge
              tone={STATUS_TONE[session.status] ?? "muted"}
              variant="soft"
              mono
              aria-label={`Статус сессии: ${STATUS_LABELS[session.status] ?? session.status}`}
            >
              {STATUS_LABELS[session.status] ?? session.status}
            </Badge>
          </div>
          <div className="cs-timer" aria-label={`Время сессии: ${elapsed}`}>
            <span className="cs-timer__label">Время</span>
            <span className="cs-timer__value mono" aria-live="off">{elapsed}</span>
          </div>
          <Button
            variant="primary"
            size="md"
            onClick={handleFinish}
            disabled={isFinished}
            aria-label={isFinished ? "Сессия завершена, разбор открыт" : "Завершить сессию и перейти к разбору"}
          >
            {isFinished ? "Разбор открыт" : "Завершить и разбор"}
          </Button>
        </div>
      </header>

      <div className="cs-notices" aria-label="Уведомления">
        <Callout tone="warning" title="Учебная симуляция">
          Учебная симуляция, не медицинское изделие. Тренировочная среда: не является медицинской рекомендацией, диагностикой или планом лечения. Решение принимает преподаватель/клинический руководитель.
        </Callout>
        {DEMO_MODE && (
          <Callout tone="info" title="Демо-режим">
            Диалог и действия обрабатываются локальным демо-движком без backend. Поведение ограничено сценарием кейса.
          </Callout>
        )}
        {error && (
          <div className="cs-alert" role="alert">
            <span className="cs-alert__dot" aria-hidden="true" />
            <div className="cs-alert__body">
              <span className="cs-alert__title">Ошибка</span>
              <span className="cs-alert__text">{error}</span>
            </div>
          </div>
        )}
      </div>

      <div className="cs-workspace">
        <aside className="cs-col cs-col--left" aria-label="Данные пациента и монитор">
          <section className="cs-panel" aria-labelledby="patient-title">
            <div className="cs-panel__head">
              <div>
                <p className="kicker">Пациент</p>
                <h2 id="patient-title" className="cs-panel__title">
                  {patientName ?? "Карточка пациента"}
                </h2>
              </div>
              <span className="cs-panel__index mono" aria-hidden="true">01</span>
            </div>
            <div className="cs-panel__body">
              {patientMeta.length > 0 ? (
                <dl className="cs-meta">
                  {patientMeta.map((line) => {
                    const [label, ...rest] = line.split(": ");
                    return (
                      <div key={line} className="cs-meta__row">
                        <dt>{label}</dt>
                        <dd>{rest.join(": ")}</dd>
                      </div>
                    );
                  })}
                </dl>
              ) : (
                <p className="cs-muted">Демографические данные не указаны.</p>
              )}
              {complaint && (
                <div className="cs-complaint">
                  <span className="cs-complaint__label">Жалоба</span>
                  <p className="cs-complaint__text">{complaint}</p>
                </div>
              )}
            </div>
          </section>

          <section className="cs-panel" aria-labelledby="vitals-title">
            <div className="cs-panel__head">
              <div>
                <p className="kicker">Монитор</p>
                <h2 id="vitals-title" className="cs-panel__title">Витальные показатели</h2>
              </div>
              <span className="cs-panel__index mono" aria-hidden="true">02</span>
            </div>
            <div className="cs-panel__body">
              {vitalItems.length === 0 ? (
                <p className="cs-muted">
                  Показатели пока не переданы. Они появятся, если сценарий кейса их предоставляет.
                </p>
              ) : (
                <ul className="cs-vitals" aria-label="Показатели">
                  {vitalItems.map((item) => (
                    <li key={item.key} className="cs-vital">
                      <div className="cs-vital__row">
                        <span className="cs-vital__label">{item.label}</span>
                        <span className="cs-vital__value mono">
                          {item.value}
                          {item.unit ? <span className="cs-vital__unit"> {item.unit}</span> : null}
                        </span>
                      </div>
                      {item.pct !== null ? (
                        <div className="cs-vital__track" aria-hidden="true">
                          <span className="cs-vital__fill" style={{ width: `${item.pct}%` }} />
                        </div>
                      ) : (
                        <div className="cs-vital__track cs-vital__track--plain" aria-hidden="true">
                          <span className="cs-vital__pulse" />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="cs-panel" aria-labelledby="goals-title">
            <div className="cs-panel__head">
              <div>
                <p className="kicker">Обучение</p>
                <h2 id="goals-title" className="cs-panel__title">Цели сессии</h2>
              </div>
              <span className="cs-panel__index mono" aria-hidden="true">03</span>
            </div>
            <div className="cs-panel__body">
              {detail && detail.learning_goals.length > 0 ? (
                <ul className="cs-goals">
                  {detail.learning_goals.map((goal, index) => (
                    <li key={goal} className="cs-goals__item">
                      <span className="cs-goals__num mono">{String(index + 1).padStart(2, "0")}</span>
                      <span className="cs-goals__text">{goal}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="cs-muted">Цели обучения для этого кейса не указаны.</p>
              )}
            </div>
          </section>

          <section className="cs-panel cs-panel--danger" aria-labelledby="flags-title">
            <div className="cs-panel__head">
              <div>
                <p className="kicker">Безопасность</p>
                <h2 id="flags-title" className="cs-panel__title">Красные флаги</h2>
              </div>
              <Badge tone={redFlagCount > 0 ? "danger" : "muted"} variant={redFlagCount > 0 ? "soft" : "outline"} mono>
                {redFlagCount}
              </Badge>
            </div>
            <div className="cs-panel__body">
              {redFlagCount === 0 ? (
                <p className="cs-muted">Пока не зафиксированы.</p>
              ) : (
                <ul className="cs-flags">
                  {session.red_flags_triggered.map((flag) => (
                    <li key={`${flag.flag_id}-${flag.detected_at}`} className="cs-flags__item">
                      <span className="cs-flags__marker" aria-hidden="true" />
                      <div className="cs-flags__content">
                        <span className="cs-flags__desc">{flag.description}</span>
                        <span className="cs-flags__meta mono">
                          {formatTime(flag.detected_at)} · {flag.source}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </aside>

        <section className="cs-col cs-col--center" aria-labelledby="chat-title">
          <div className="cs-panel cs-panel--chat">
            <div className="cs-panel__head cs-panel__head--chat">
              <div>
                <p className="kicker">Диалог</p>
                <h2 id="chat-title" className="cs-panel__title">Диалог с пациентом</h2>
              </div>
              <div className="cs-chat-meta">
                <span className="cs-chat-meta__count mono">{session.messages.length} сообщ.</span>
              </div>
            </div>

            <div
              ref={messagesRef}
              className="cs-messages"
              role="log"
              aria-live="polite"
              aria-label="Лента сообщений"
              aria-relevant="additions"
              tabIndex={0}
            >
              {session.messages.length === 0 ? (
                <div className="cs-messages__empty">
                  <p className="cs-muted">Сообщений пока нет. Напишите вопрос пациенту.</p>
                </div>
              ) : (
                session.messages.map((message, index) => {
                  const role = message.role;
                  const isStudent = role === "student";
                  const isPatient = role === "patient";
                  const side = isStudent ? "out" : isPatient ? "in" : "sys";
                  return (
                    <div
                      key={`${role}-${index}`}
                      className={`cs-msg cs-msg--${side} cs-msg--${role}`}
                    >
                      <div className="cs-msg__meta">
                        <span className="cs-msg__role">{roleLabel(role)}</span>
                        {isStudent && (
                          <span className="cs-msg__time mono" aria-label="Время сессии">{elapsed}</span>
                        )}
                      </div>
                      <div className="cs-msg__bubble">
                        <p className="cs-msg__text">{message.content}</p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="cs-composer-wrap">
              {isFinished ? (
                <div className="cs-finished" role="status">
                  <div className="cs-finished__text">
                    <span className="cs-finished__title">Сессия завершена</span>
                    <span className="cs-finished__hint">Диалог закрыт. Откройте разбор результатов.</span>
                  </div>
                  <Button variant="primary" size="md" onClick={handleFinish}>
                    Открыть разбор
                  </Button>
                </div>
              ) : (
                <form className="cs-composer" onSubmit={handleSendMessage}>
                  <label className="sr-only" htmlFor="cs-message-input">
                    Сообщение пациенту
                  </label>
                  <textarea
                    id="cs-message-input"
                    ref={composerRef}
                    className="cs-composer__input"
                    rows={3}
                    placeholder="Введите вопрос или реплику пациенту..."
                    value={messageText}
                    onChange={(event) => setMessageText(event.target.value)}
                    disabled={isFinished || sending}
                    aria-label="Сообщение пациенту"
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        void submitMessage();
                      }
                    }}
                  />
                  <div className="cs-composer__bar">
                    <span className="cs-composer__hint">
                      <Kbd>Enter</Kbd> отправить
                      <span className="cs-composer__hint-sep" aria-hidden="true">·</span>
                      <Kbd>Shift</Kbd>+<Kbd>Enter</Kbd> новая строка
                    </span>
                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      loading={sending}
                      disabled={isFinished || sending || !messageText.trim()}
                      aria-label="Отправить сообщение"
                    >
                      Отправить
                    </Button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </section>

        <aside className="cs-col cs-col--right" aria-label="Действия и события">
          <section className="cs-panel" aria-labelledby="actions-title">
            <div className="cs-panel__head">
              <div>
                <p className="kicker">Чек-лист</p>
                <h2 id="actions-title" className="cs-panel__title">Действия</h2>
              </div>
              <Badge tone="muted" variant="outline" mono>
                {takenIds.size}/{actions.length}
              </Badge>
            </div>
            <div className="cs-panel__body cs-panel__body--flush">
              {actions.length === 0 ? (
                <p className="cs-muted cs-muted--pad">Для этого кейса действия не заданы.</p>
              ) : (
                <ul className="cs-actions" aria-label="Список действий">
                  {actions.map((action, index) => {
                    const taken = takenIds.has(action.action_id);
                    const busy = actionBusy === action.action_id;
                    return (
                      <li key={action.action_id} className="cs-actions__item">
                        <button
                          type="button"
                          className={`cs-action${taken ? " is-done" : ""}${busy ? " is-busy" : ""}`}
                          onClick={() => void handleAction(action)}
                          disabled={isFinished || actionBusy !== null || taken}
                          aria-pressed={taken}
                          aria-label={`${action.label}${taken ? ", выполнено" : ""}`}
                        >
                          <span className="cs-action__index mono" aria-hidden="true">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <span className="cs-action__body">
                            <span className="cs-action__label">
                              {busy ? "Выполняется..." : action.label}
                            </span>
                            {action.description ? (
                              <span className="cs-action__desc">{action.description}</span>
                            ) : null}
                          </span>
                          <span className={`cs-action__mark${taken ? " is-done" : ""}`} aria-hidden="true">
                            {taken ? (
                              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                                <path d="M2.5 7.5 5.5 10.5l6-7" stroke="currentColor" strokeWidth="1.2" />
                              </svg>
                            ) : (
                              <span className="cs-action__mark-dot" />
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>

          <section className="cs-panel" aria-labelledby="events-title">
            <div className="cs-panel__head">
              <div>
                <p className="kicker">Журнал</p>
                <h2 id="events-title" className="cs-panel__title">События</h2>
              </div>
              <Badge tone="muted" variant="outline" mono>{events.length}</Badge>
            </div>
            <div className="cs-panel__body">
              {events.length === 0 ? (
                <p className="cs-muted">Событий пока нет. Выполните действие или дождитесь ответа системы.</p>
              ) : (
                <Timeline items={timelineItems} className="cs-timeline" aria-label="События сессии" />
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
