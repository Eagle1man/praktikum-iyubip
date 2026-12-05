import { FormEvent, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { getCase, sendAction, sendMessage, startSession } from "../api/client";
import type { CaseDetail, SessionState } from "../types";

const roleLabels: Record<string, string> = {
  student: "Вы (студент)",
  patient: "Пациент",
  system: "Система",
  mentor: "Наставник",
};

function roleLabel(role: string): string {
  return roleLabels[role] ?? role;
}

export default function CaseSession() {
  const { id: caseId } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [caseDetail, setCaseDetail] = useState<CaseDetail | null>(null);
  const [session, setSession] = useState<SessionState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [messageText, setMessageText] = useState("");
  const [sending, setSending] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);

  const startedRef = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!caseId) {
      setError("Не указан идентификатор кейса.");
      setLoading(false);
      return;
    }
    const id = caseId;
    if (startedRef.current) return;
    startedRef.current = true;

    let cancelled = false;

    async function init() {
      setLoading(true);
      setError(null);
      try {
        // Загружаем карточку кейса и стартуем учебную сессию.
        const [detail, sessionState] = await Promise.all([
          getCase(id),
          startSession(id),
        ]);
        if (cancelled) return;
        setCaseDetail(detail);
        setSession(sessionState);
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "Не удалось запустить кейс.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, [caseId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [session?.messages.length]);

  const submitMessage = async () => {
    const text = messageText.trim();
    if (!text || !session || sending || session.status === "completed") return;

    setSending(true);
    setError(null);
    try {
      const next = await sendMessage(session.id, text);
      setSession(next);
      setMessageText("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось отправить сообщение.");
    } finally {
      setSending(false);
    }
  };

  const handleSendMessage = async (event: FormEvent) => {
    event.preventDefault();
    await submitMessage();
  };

  const handleAction = async (actionId: string) => {
    if (!session || actionBusy || session.status === "completed") return;
    setActionBusy(actionId);
    setError(null);
    try {
      const next = await sendAction(session.id, actionId);
      setSession(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось выполнить действие.");
    } finally {
      setActionBusy(null);
    }
  };

  const handleFinish = () => {
    if (!session) return;
    navigate(`/sessions/${encodeURIComponent(session.id)}/debrief`);
  };

  if (loading) {
    return (
      <div className="page">
        <div className="card card-muted">Загружаем кейс и запускаем сессию…</div>
      </div>
    );
  }

  if (error && !session) {
    return (
      <div className="page">
        <div className="card card-error" role="alert">
          <strong>Не удалось открыть кейс.</strong>
          <p>{error}</p>
          <button type="button" className="btn btn-secondary" onClick={() => navigate("/")}>
            Вернуться к списку кейсов
          </button>
        </div>
      </div>
    );
  }

  const messages = session?.messages ?? [];
  const vitals = session?.vitals ?? [];
  const actions = session?.available_actions ?? [];
  const isCompleted = session?.status === "completed";

  return (
    <div className="page">
      <div className="page-header page-header--compact">
        <div>
          <p className="eyebrow">Учебная сессия</p>
          <h1>{caseDetail?.title ?? session?.case_title ?? "Кейс"}</h1>
          <p className="page-lead">
            {caseDetail?.patient_complaint
              ? `Жалоба пациента: ${caseDetail.patient_complaint}`
              : caseDetail?.description ?? "Общайтесь с пациентом и выполняйте действия по сценарию."}
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-secondary" onClick={() => navigate("/")}>
            К списку кейсов
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleFinish}
            disabled={!session}
          >
            Завершить и получить разбор
          </button>
        </div>
      </div>

      <div className="notice notice-warning">
        <strong>Учебная симуляция.</strong> Это тренировка на синтетическом кейсе, а не
        реальный приём. Не используйте результат как медицинское решение. Итог принимает
        преподаватель.
      </div>

      {error && session && (
        <div className="notice notice-error" role="alert">
          {error}
        </div>
      )}

      <div className="session-layout">
        <section className="card chat-panel">
          <div className="panel-header">
            <h2>Диалог с пациентом</h2>
            <span className={`session-status status-${session?.status ?? "unknown"}`}>
              {isCompleted ? "Сессия завершена" : "Сессия активна"}
            </span>
          </div>

          {caseDetail?.briefing && (
            <div className="briefing">
              <strong>Брифинг:</strong> {caseDetail.briefing}
            </div>
          )}

          <div className="messages" aria-live="polite">
            {messages.length === 0 && (
              <div className="message message-system">
                <div className="message__role">Система</div>
                <div className="message__text">
                  Сессия начата. Поздоровайтесь с пациентом и начните сбор информации.
                </div>
              </div>
            )}
            {messages.map((msg) => (
              <div key={msg.id} className={`message message-${msg.role}`}>
                <div className="message__meta">
                  <span className="message__role">{roleLabel(msg.role)}</span>
                  {msg.timestamp && <span className="message__time">{msg.timestamp}</span>}
                </div>
                <div className="message__text">{msg.text}</div>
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
              onChange={(e) => setMessageText(e.target.value)}
              disabled={!session || isCompleted || sending}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void submitMessage();
                }
              }}
            />
            <div className="message-form__actions">
              <span className="hint">Enter — отправить, Shift+Enter — новая строка</span>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!session || isCompleted || sending || !messageText.trim()}
              >
                {sending ? "Отправка…" : "Отправить"}
              </button>
            </div>
          </form>
        </section>

        <aside className="side-panel">
          <section className="card">
            <div className="panel-header">
              <h2>Показатели</h2>
            </div>
            {vitals.length === 0 ? (
              <p className="muted">Показатели пока недоступны.</p>
            ) : (
              <ul className="vitals-list">
                {vitals.map((vital) => (
                  <li key={vital.name} className="vital-item">
                    <span className="vital-name">{vital.name}</span>
                    <span className="vital-value">
                      {vital.value}
                      {vital.unit ? ` ${vital.unit}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card">
            <div className="panel-header">
              <h2>Действия</h2>
            </div>
            {actions.length === 0 ? (
              <p className="muted">Доступные действия появятся по ходу сценария.</p>
            ) : (
              <div className="actions-list">
                {actions.map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    className="btn btn-action"
                    onClick={() => void handleAction(action.id)}
                    disabled={isCompleted || actionBusy !== null}
                    title={action.description}
                  >
                    {actionBusy === action.id ? "Выполняется…" : action.label}
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="card card-muted">
            <h2>Памятка</h2>
            <ul className="hint-list">
              <li>Уточняйте жалобы, анамнез и обстоятельства.</li>
              <li>Обращайте внимание на «красные флаги».</li>
              <li>Фиксируйте важные действия до завершения сессии.</li>
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
