import "./LandingHow.css";

const STEPS = [
  {
    n: "01",
    title: "Жалоба",
    text: "Учебный кейс и жалоба пациента — исходная ситуация и цель разбора.",
  },
  {
    n: "02",
    title: "Уточнения",
    text: "Анамнез, осмотр и назначения для уточнения картины.",
  },
  {
    n: "03",
    title: "Гипотеза",
    text: "Формулировка гипотезы и план дальнейших действий.",
  },
  {
    n: "04",
    title: "Активности",
    text: "Действия, наблюдение и назначения в ходе сценария.",
  },
  {
    n: "05",
    title: "Разбор",
    text: "Дебрифинг и разбор ошибок по итогам сценария.",
  },
] as const;

export default function LandingHow() {
  return (
    <section
      id="how"
      className="mkt-section mkt-section--paper lp-how"
      aria-labelledby="lp-how-title"
    >
      <div className="mkt-container">
        <div className="mkt-section-head lp-how__head">
          <div className="mkt-section-head__text">
            <p className="mkt-kicker">Как это работает</p>
            <h2 id="lp-how-title" className="mkt-title">
              Пять шагов учебного разбора
            </h2>
            <p className="mkt-lead">
              Сценарий ведёт студента от первой жалобы до разбора решений. Каждый
              шаг фиксирует ход рассуждения и остаётся видимым для проверки.
            </p>
          </div>
          <span className="mkt-index" aria-hidden="true">
            01–05
          </span>
        </div>

        <ol className="lp-how__steps" aria-label="Шаги учебного разбора">
          {STEPS.map((step) => (
            <li key={step.n} className="lp-how__step">
              <div className="lp-how__step-top" aria-hidden="true">
                <span className="lp-how__num">{step.n}</span>
                <span className="lp-how__line" />
              </div>
              <p className="lp-how__eyebrow">Шаг {step.n}</p>
              <h3 className="lp-how__step-title">{step.title}</h3>
              <p className="lp-how__step-text">{step.text}</p>
            </li>
          ))}
        </ol>

        <aside className="lp-how__note" aria-label="Роль преподавателя и ИИ">
          <span className="lp-how__note-mark" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 3v4" />
              <path d="M12 17v4" />
              <path d="M3 12h4" />
              <path d="M17 12h4" />
              <circle cx="12" cy="12" r="3.25" />
            </svg>
          </span>
          <p className="lp-how__note-text">
            <span className="lp-how__note-label">Важно: </span>
            ИИ готовит черновик разбора и подсказки. Преподаватель проверяет и
            принимает решение.
          </p>
        </aside>
      </div>
    </section>
  );
}
