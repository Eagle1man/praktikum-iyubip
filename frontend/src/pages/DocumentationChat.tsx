import { useEffect, useRef, useState } from "react";
import { PIPELINE_RULES } from "../api/documentEngine";
import { chatWelcome, respondToChat, type ChatReply } from "../api/chatIntake";
import type { DocumentRecord } from "../types";

export interface ChatEntry {
  id: string;
  role: "user" | "assistant";
  text: string;
  warnings: string[];
}

interface DocumentationChatProps {
  record: DocumentRecord;
  disabled: boolean;
  /** false, когда комплект уже сформирован: чат не запускает генерацию молча. */
  canAutoGenerate: boolean;
  /** Применяет ответ ассистента к записи/комплекту; возвращает доп. реплику или null. */
  onReply: (reply: ChatReply) => Promise<string | null>;
}

let entryCounter = 0;

function nextEntryId(role: ChatEntry["role"]): string {
  entryCounter += 1;
  return `${role}-${Date.now()}-${entryCounter}`;
}

function welcomeEntry(): ChatEntry {
  return {
    id: "welcome",
    role: "assistant",
    text: chatWelcome(PIPELINE_RULES),
    warnings: [],
  };
}

export default function DocumentationChat({
  record,
  disabled,
  canAutoGenerate,
  onReply,
}: DocumentationChatProps) {
  const chat = PIPELINE_RULES.chat;
  const [entries, setEntries] = useState<ChatEntry[]>(() => [welcomeEntry()]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const logRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const isNearBottomRef = useRef(true);
  const wasBusyRef = useRef(false);
  // Синхронный guard: state busy обновляется асинхронно, поэтому ref блокирует повторный send до ре-рендера.
  const sendInFlightRef = useRef(false);
  // mountedRef выставляется в true на каждом setup: StrictMode делает mount → cleanup → mount,
  // и без восстановления флаг остался бы false после первого цикла.
  const mountedRef = useRef(true);
  const focusRafRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (focusRafRef.current !== null) {
        window.cancelAnimationFrame(focusRafRef.current);
        focusRafRef.current = null;
      }
    };
  }, []);

  function updateNearBottom() {
    const node = logRef.current;
    if (!node) return;
    isNearBottomRef.current = node.scrollHeight - node.scrollTop - node.clientHeight <= 48;
  }

  useEffect(() => {
    const node = logRef.current;
    if (!node) return;
    const last = entries[entries.length - 1];
    const shouldStick = isNearBottomRef.current || last?.role === "user";
    if (shouldStick) {
      node.scrollTop = node.scrollHeight;
      isNearBottomRef.current = true;
    }
  }, [entries]);

  useEffect(() => {
    if (wasBusyRef.current && !busy && !disabled) {
      inputRef.current?.focus();
    }
    wasBusyRef.current = busy;
  }, [busy, disabled]);

  const locked = disabled || busy;
  const showDisabledHint = disabled && !busy;
  const inputDescribedBy = showDisabledHint
    ? "docws-chat-input-hint docws-chat-disabled-hint"
    : "docws-chat-input-hint";

  async function send(rawText: string) {
    const text = rawText.trim();
    if (!text || locked || sendInFlightRef.current) return;
    sendInFlightRef.current = true;
    isNearBottomRef.current = true;
    setInput("");
    setEntries((prev) => [...prev, { id: nextEntryId("user"), role: "user", text, warnings: [] }]);
    setBusy(true);
    try {
      const reply = respondToChat({
        text,
        record,
        rules: PIPELINE_RULES,
        now: new Date(),
        canAutoGenerate,
      });
      setEntries((prev) => [
        ...prev,
        { id: nextEntryId("assistant"), role: "assistant", text: reply.text, warnings: reply.warnings },
      ]);
      const followUp = await onReply(reply);
      if (!mountedRef.current) return;
      if (followUp) {
        setEntries((prev) => [
          ...prev,
          { id: nextEntryId("assistant"), role: "assistant", text: followUp, warnings: [] },
        ]);
      }
    } catch {
      if (!mountedRef.current) return;
      setEntries((prev) => [
        ...prev,
        {
          id: nextEntryId("assistant"),
          role: "assistant",
          text: "Не удалось обработать сообщение. Попробуйте сформулировать иначе или заполните запись в форме ниже.",
          warnings: [],
        },
      ]);
    } finally {
      sendInFlightRef.current = false;
      if (mountedRef.current) {
        setBusy(false);
      }
    }
  }

  function handleResetDialogue() {
    if (locked || sendInFlightRef.current) return;
    isNearBottomRef.current = true;
    setEntries([welcomeEntry()]);
    setInput("");
    if (focusRafRef.current !== null) window.cancelAnimationFrame(focusRafRef.current);
    focusRafRef.current = window.requestAnimationFrame(() => {
      focusRafRef.current = null;
      if (mountedRef.current && !disabled) inputRef.current?.focus();
    });
  }

  return (
    <section className="docws-chat" aria-labelledby="docws-chat-title">
      <div className="docws-chat__head">
        <div className="docws-chat__head-main">
          <p className="docws-step">Ассистент</p>
          <h4 className="docws-chat__title" id="docws-chat-title">
            {chat?.assistant_title ?? "Ассистент по правилам (локально)"}
          </h4>
          <p className="docws-hint docws-chat__note">
            {chat?.rules_note ??
              "Ассистент работает локально по детерминированным правилам, без облачных LLM. Он не выдумывает факты и не подписывает документы."}
          </p>
        </div>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          id="docws-chat-reset"
          onClick={handleResetDialogue}
          disabled={locked}
        >
          Сбросить диалог
        </button>
      </div>

      <div
        className="docws-chat__log"
        id="docws-chat-log"
        ref={logRef}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label="Диалог с ассистентом"
        aria-busy={busy}
        tabIndex={0}
        onScroll={updateNearBottom}
      >
        {entries.map((entry) => (
          <div
            key={entry.id}
            className={`docws-chat__msg docws-chat__msg--${entry.role}`}
            data-chat-role={entry.role}
          >
            <span className="docws-chat__author">{entry.role === "user" ? "Вы" : "Ассистент"}</span>
            <p className="docws-chat__bubble">{entry.text}</p>
            {entry.warnings.length > 0 ? (
              <ul className="docws-chat__warnings" aria-label="Предупреждения ассистента">
                {entry.warnings.map((warning, index) => (
                  <li className="docws-chat__warning" key={index}>
                    {warning}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ))}
        {busy ? (
          <p className="docws-chat__pending">
            Ассистент обрабатывает сообщение…
          </p>
        ) : null}
      </div>

      {showDisabledHint ? (
        <p className="docws-chat__disabled-hint" id="docws-chat-disabled-hint" role="note">
          Ассистент недоступен, пока выполняется операция или рабочий стол заблокирован. При необходимости войдите в систему.
        </p>
      ) : null}

      <form
        className="docws-chat__composer"
        onSubmit={(event) => {
          event.preventDefault();
          void send(input);
        }}
      >
        <label className="docws-label" htmlFor="docws-chat-input">
          Сообщение ассистенту
        </label>
        <textarea
          id="docws-chat-input"
          ref={inputRef}
          className="docws-input docws-chat__input"
          rows={2}
          value={input}
          placeholder={
            chat?.input_placeholder ??
            "Например: прививка от гриппа учебному пациенту-01 15.01.2026, специалист — медсестра прививочного кабинета"
          }
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send(input);
            }
          }}
          disabled={locked}
          aria-describedby={inputDescribedBy}
        />
        <div className="docws-chat__composer-row">
          <button
            type="submit"
            className="btn btn--primary btn--sm"
            id="docws-chat-send"
            disabled={locked || !input.trim()}
          >
            {busy ? "Обрабатываю…" : "Отправить"}
          </button>
          <p className="docws-hint docws-chat__input-hint" id="docws-chat-input-hint">
            Enter — отправить, Shift+Enter — новая строка. Вводите только учебные или обезличенные данные: ассистент
            не подписывает комплект и не подставляет дозировки.
          </p>
        </div>
      </form>

      {chat && chat.quick_prompts.length > 0 ? (
        <div className="docws-chat__suggestions" id="docws-chat-suggestions" aria-label="Быстрые запросы">
          <span className="docws-chat__suggestions-label">Быстрые запросы:</span>
          {chat.quick_prompts.map((prompt) => (
            <button
              key={prompt.label}
              type="button"
              className="docws-chat__chip"
              onClick={() => void send(prompt.text)}
              disabled={locked}
            >
              {prompt.label}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}
