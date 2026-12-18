import { useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import "./LandingPreview.css";

type TabId = "case" | "review" | "atlas";

type TabDef = {
  id: TabId;
  label: string;
};

const TABS: TabDef[] = [
  { id: "case", label: "Учебный кейс" },
  { id: "review", label: "Разбор и оценка" },
  { id: "atlas", label: "Атлас 2D/3D" },
];

const CASE_STEPS = ["Жалоба", "Вопросы", "Действия", "Разбор"] as const;

const CHAT_MESSAGES = [
  {
    role: "patient" as const,
    name: "Пациент",
    text: "Здравствуйте, меня беспокоит…",
  },
  {
    role: "student" as const,
    name: "Студент",
    text: "Уточняю детали: когда это началось и что меняется со временем?",
  },
  {
    role: "tutor" as const,
    name: "Тьютор",
    text: "ИИ-черновик: ТРЕБУЕТ ПРОВЕРКИ. Уточните вопросы перед следующим шагом.",
  },
];

const ACTION_CHIPS = ["Уточнить жалобу", "Задать вопрос", "Предложить действие", "Запросить разбор"];

const REVIEW_ITEMS = [
  { label: "Уточнены жалобы и контекст", status: "done" as const },
  { label: "Заданы уточняющие вопросы", status: "done" as const },
  { label: "Предложены действия по шагам", status: "check" as const },
  { label: "Обоснование решения оформлено", status: "check" as const },
];

function statusLabel(status: "done" | "check"): string {
  return status === "done" ? "Выполнено" : "Требует проверки";
}

function statusClass(status: "done" | "check"): string {
  return status === "done" ? "lp-preview__status lp-preview__status--done" : "lp-preview__status lp-preview__status--check";
}

/**
 * Превью интерфейса платформы (схема). Показывает компоновку учебного кейса,
 * разбора и атласа без реальных данных пациентов и без клинических цифр.
 */
export default function LandingPreview() {
  const [activeTab, setActiveTab] = useState<TabId>("case");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const focusTab = (index: number) => {
    const tab = TABS[index];
    if (!tab) return;
    setActiveTab(tab.id);
    tabRefs.current[index]?.focus();
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;

    switch (event.key) {
      case "ArrowRight":
        nextIndex = (index + 1) % TABS.length;
        break;
      case "ArrowLeft":
        nextIndex = (index - 1 + TABS.length) % TABS.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = TABS.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    focusTab(nextIndex);
  };

  return (
    <section
      id="preview"
      className="mkt-section mkt-section--paper"
      aria-labelledby="lp-preview-title"
    >
      <div className="mkt-container">
        <div className="mkt-section-head">
          <div className="mkt-section-head__text">
            <p className="mkt-kicker">Превью платформы</p>
            <h2 id="lp-preview-title" className="mkt-title">
              Как выглядит платформа
            </h2>
            <p className="mkt-lead">
              Схема интерфейса учебной среды: примерный вид кейса, разбора и атласа.
              Это демонстрация компоновки, а не реальные данные пациента.
            </p>
          </div>
          <span className="mkt-index" aria-hidden="true">
            03 / превью
          </span>
        </div>

        <div className="lp-preview__window">
          <div className="lp-preview__window-bar" aria-hidden="true">
            <div className="lp-preview__dots">
              <span className="lp-preview__dot" />
              <span className="lp-preview__dot" />
              <span className="lp-preview__dot" />
            </div>
            <span className="lp-preview__window-title">ПрактикУМ · учебная среда</span>
            <span className="lp-preview__window-meta">схема</span>
          </div>

          <div className="lp-preview__body">
            <div className="lp-preview__tablist" role="tablist" aria-label="Разделы интерфейса">
              {TABS.map((tab, index) => {
                const isActive = tab.id === activeTab;
                return (
                  <button
                    key={tab.id}
                    ref={(node) => {
                      tabRefs.current[index] = node;
                    }}
                    type="button"
                    role="tab"
                    id={`lp-preview-tab-${tab.id}`}
                    aria-selected={isActive}
                    aria-controls={`lp-preview-panel-${tab.id}`}
                    tabIndex={isActive ? 0 : -1}
                    className={`lp-preview__tab${isActive ? " lp-preview__tab--active" : ""}`}
                    onClick={() => setActiveTab(tab.id)}
                    onKeyDown={(event) => handleTabKeyDown(event, index)}
                  >
                    <span className="lp-preview__tab-index" aria-hidden="true">
                      0{index + 1}
                    </span>
                    <span className="lp-preview__tab-label">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="lp-preview__panels">
              <div
                role="tabpanel"
                id="lp-preview-panel-case"
                aria-labelledby="lp-preview-tab-case"
                className="lp-preview__panel"
                hidden={activeTab !== "case"}
              >
                <div className="lp-preview__case-layout">
                  <nav className="lp-preview__steps" aria-label="Шаги учебного кейса">
                    <p className="lp-preview__steps-title">Ход кейса</p>
                    <ol className="lp-preview__steps-list">
                      {CASE_STEPS.map((step, index) => {
                        const isCurrent = index === 1;
                        const isDone = index === 0;
                        return (
                          <li
                            key={step}
                            className={`lp-preview__step${isCurrent ? " lp-preview__step--current" : ""}${isDone ? " lp-preview__step--done" : ""}`}
                          >
                            <span className="lp-preview__step-marker" aria-hidden="true">
                              {index + 1}
                            </span>
                            <span className="lp-preview__step-label">{step}</span>
                            {isCurrent ? (
                              <span className="lp-preview__step-badge">сейчас</span>
                            ) : null}
                          </li>
                        );
                      })}
                    </ol>
                  </nav>

                  <div className="lp-preview__chat" aria-label="Пример диалога в кейсе">
                    <div className="lp-preview__chat-head">
                      <span className="lp-preview__chat-head-title">Диалог по кейсу</span>
                      <span className="mkt-badge mkt-badge--warm">Учебный пример</span>
                    </div>

                    <div className="lp-preview__messages">
                      {CHAT_MESSAGES.map((message) => (
                        <div
                          key={message.name + message.text}
                          className={`lp-preview__message lp-preview__message--${message.role}`}
                        >
                          <p className="lp-preview__message-name">{message.name}</p>
                          <p className="lp-preview__message-text">{message.text}</p>
                        </div>
                      ))}
                    </div>

                    <div className="lp-preview__chips" aria-hidden="true">
                      {ACTION_CHIPS.map((chip) => (
                        <span key={chip} className="lp-preview__chip">
                          {chip}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div
                role="tabpanel"
                id="lp-preview-panel-review"
                aria-labelledby="lp-preview-tab-review"
                className="lp-preview__panel"
                hidden={activeTab !== "review"}
              >
                <div className="lp-preview__review-layout">
                  <div className="lp-preview__review-card">
                    <div className="lp-preview__review-head">
                      <div>
                        <p className="lp-preview__review-kicker">Чек-лист разбора</p>
                        <h3 className="lp-preview__review-title">Критерии прохождения</h3>
                      </div>
                      <span className="mkt-badge">Без числовых баллов</span>
                    </div>

                    <ul className="lp-preview__checklist">
                      {REVIEW_ITEMS.map((item) => (
                        <li key={item.label} className="lp-preview__check-item">
                          <span className="lp-preview__check-icon" aria-hidden="true">
                            {item.status === "done" ? (
                              <svg viewBox="0 0 16 16" width="16" height="16" focusable="false">
                                <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" />
                                <path
                                  d="M5 8.2 7.1 10.2 11 5.8"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="1.2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            ) : (
                              <svg viewBox="0 0 16 16" width="16" height="16" focusable="false">
                                <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" />
                                <path
                                  d="M8 4.8v3.5l2.2 1.3"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="1.2"
                                  strokeLinecap="round"
                                />
                              </svg>
                            )}
                          </span>
                          <span className="lp-preview__check-label">{item.label}</span>
                          <span className={statusClass(item.status)}>{statusLabel(item.status)}</span>
                        </li>
                      ))}
                    </ul>

                    <div className="lp-preview__meter-block">
                      <div className="lp-preview__meter-label-row">
                        <span className="lp-preview__meter-label">Общий ход разбора</span>
                        <span className="lp-preview__meter-note">часть критериев отмечена</span>
                      </div>
                      <div
                        className="lp-preview__meter"
                        role="img"
                        aria-label="Прогресс разбора: часть критериев отмечена, точные значения не показываются"
                      >
                        <span className="lp-preview__meter-fill" />
                      </div>
                      <div className="lp-preview__meter-segments" aria-hidden="true">
                        <span />
                        <span />
                        <span />
                        <span />
                      </div>
                    </div>
                  </div>

                  <div className="lp-preview__review-note" role="note">
                    <p className="lp-preview__review-note-badge">Важно</p>
                    <p className="lp-preview__review-note-text">
                      Черновик разбора · итоговое решение принимает преподаватель.
                    </p>
                    <p className="lp-preview__review-note-sub">
                      Система помогает собрать ход решения и подсказки, но не заменяет проверку человеком.
                    </p>
                  </div>
                </div>
              </div>

              <div
                role="tabpanel"
                id="lp-preview-panel-atlas"
                aria-labelledby="lp-preview-tab-atlas"
                className="lp-preview__panel"
                hidden={activeTab !== "atlas"}
              >
                <div className="lp-preview__atlas-layout">
                  <div className="lp-preview__atlas-visual">
                    <div className="lp-preview__atlas-card">
                      <p className="lp-preview__atlas-card-label">
                        <span className="lp-preview__atlas-swatch lp-preview__atlas-swatch--plane" aria-hidden="true" />
                        2D-пластина
                      </p>
                      <div className="lp-preview__atlas-figure">
                        <svg
                          className="lp-preview__svg"
                          viewBox="0 0 220 220"
                          role="img"
                          aria-label="Схематичный контур учебной пластины"
                          focusable="false"
                        >
                          <defs>
                            <pattern id="lp-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                              <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(24,32,31,0.08)" strokeWidth="1" />
                            </pattern>
                          </defs>
                          <rect x="10" y="10" width="200" height="200" rx="2" fill="url(#lp-grid)" stroke="rgba(24,32,31,0.16)" />
                          <g fill="none" stroke="#0f6258" strokeWidth="1.6" strokeLinejoin="round">
                            <path d="M110 42 C86 42 66 56 62 80 C58 104 64 132 78 156 C88 174 96 186 110 186 C124 186 132 174 142 156 C156 132 162 104 158 80 C154 56 134 42 110 42 Z" fill="rgba(15,98,88,0.06)" />
                            <path d="M82 84 C92 76 100 74 110 80 C120 74 128 76 138 84" />
                            <path d="M110 80 L110 146" strokeDasharray="4 4" stroke="rgba(24,32,31,0.35)" />
                            <path d="M86 132 C96 140 104 144 110 144 C116 144 124 140 134 132" />
                          </g>
                          <g fill="#fbfaf6" stroke="#b56a2c" strokeWidth="1.2">
                            <circle cx="110" cy="80" r="4" />
                            <circle cx="82" cy="112" r="4" />
                            <circle cx="138" cy="112" r="4" />
                            <circle cx="110" cy="152" r="4" />
                          </g>
                          <g fontFamily="'JetBrains Mono', Consolas, monospace" fontSize="9" fill="#465351">
                            <text x="118" y="78">A</text>
                            <text x="68" y="114">B</text>
                            <text x="146" y="114">C</text>
                            <text x="118" y="156">D</text>
                          </g>
                        </svg>
                      </div>
                    </div>

                    <div className="lp-preview__atlas-card lp-preview__atlas-card--secondary">
                      <p className="lp-preview__atlas-card-label">
                        <span className="lp-preview__atlas-swatch lp-preview__atlas-swatch--volume" aria-hidden="true" />
                        3D-схема · учебная
                      </p>
                      <div className="lp-preview__atlas-figure lp-preview__atlas-figure--compact">
                        <svg
                          className="lp-preview__svg lp-preview__svg--small"
                          viewBox="0 0 180 160"
                          role="img"
                          aria-label="Схематичный объёмный учебный объект"
                          focusable="false"
                        >
                          <g fill="none" stroke="#465351" strokeWidth="1.4" strokeLinejoin="round">
                            <path d="M40 58 L90 34 L140 58 L140 112 L90 136 L40 112 Z" fill="rgba(24,32,31,0.02)" />
                            <path d="M40 58 L90 82 L140 58" />
                            <path d="M90 82 L90 136" />
                            <path d="M40 58 L40 112 L90 136 L140 112 L140 58" stroke="rgba(24,32,31,0.2)" />
                          </g>
                          <g fill="none" stroke="#0f6258" strokeWidth="1.2" strokeDasharray="4 3">
                            <path d="M65 70 L90 58 L115 70 L115 98 L90 110 L65 98 Z" />
                          </g>
                          <circle cx="90" cy="84" r="3.5" fill="#b56a2c" />
                        </svg>
                      </div>
                    </div>
                  </div>

                  <div className="lp-preview__atlas-info">
                    <p className="lp-preview__atlas-eyebrow">Навигация по учебной модели</p>
                    <h3 className="lp-preview__atlas-title">Схема для ориентации в материале</h3>
                    <p className="lp-preview__atlas-text">
                      Пластина и объёмная схема помогают связать шаг кейса с наглядным учебным материалом.
                      Подписи и маркеры показывают точки ориентации, а не клиническое заключение.
                    </p>
                    <ul className="lp-preview__atlas-legend">
                      <li className="lp-preview__atlas-legend-item">
                        <span className="lp-preview__legend-dot lp-preview__legend-dot--accent" aria-hidden="true" />
                        Контур учебной пластины
                      </li>
                      <li className="lp-preview__atlas-legend-item">
                        <span className="lp-preview__legend-dot lp-preview__legend-dot--warm" aria-hidden="true" />
                        Ориентиры для обсуждения
                      </li>
                      <li className="lp-preview__atlas-legend-item">
                        <span className="lp-preview__legend-dot lp-preview__legend-dot--neutral" aria-hidden="true" />
                        Вспомогательная сетка
                      </li>
                    </ul>
                    <div className="lp-preview__atlas-actions">
                      <Link className="mkt-btn mkt-btn--primary mkt-btn--sm" to="/explain/tooth?view=3d">
                        Открыть 3D-схему
                      </Link>
                      <Link className="mkt-btn mkt-btn--quiet mkt-btn--sm" to="/explain">
                        Перейти в атлас
                      </Link>
                    </div>
                    <p className="lp-preview__atlas-safe-note">
                      Учебная визуализация. Для реальной практики требуется проверка преподавателем.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <p className="lp-preview__caption">
          Схема интерфейса. Показаны учебные данные; реальные материалы пациентов не используются.
        </p>
      </div>
    </section>
  );
}

