import { Link } from "react-router-dom";
import "./LandingAudience.css";

type AudienceCard = {
  title: string;
  description: string;
  icon: "student" | "teacher" | "methodist" | "college";
  link?: {
    to: string;
    label: string;
  };
};

const audienceCards: AudienceCard[] = [
  {
    title: "Студентам",
    description:
      "Отрабатывать клинические сценарии в безопасной учебной среде: собрать анамнез, задать вопросы, принять решение и увидеть разбор.",
    icon: "student",
  },
  {
    title: "Преподавателям",
    description:
      "Получать черновик разбора и чек-лист по каждому действию студента; итоговую оценку и решение преподаватель принимает сам.",
    icon: "teacher",
  },
  {
    title: "Методистам",
    description:
      "Наполнять банк учебных кейсов по специальностям и проверять, что маршрут студента соответствует программе.",
    icon: "methodist",
  },
  {
    title: "Колледжам и организациям",
    description:
      "Разворачивать платформу в локальном контуре без облачных вызовов; направление для организаций — в разработке.",
    icon: "college",
    link: {
      to: "/for-hospitals",
      label: "Подробнее для организаций",
    },
  },
];

const limitItems = [
  "не ставит диагноз и не назначает лечение;",
  "не заменяет преподавателя, врача или специалиста;",
  "не отправляет учебные материалы в облачные сервисы;",
  "не выдаёт сгенерированный текст за проверенный факт — непроверенное помечается «ТРЕБУЕТ ПРОВЕРКИ».",
];

function AudienceIcon({ kind }: { kind: AudienceCard["icon"] }) {
  const common = {
    width: 28,
    height: 28,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
    focusable: "false" as const,
  };

  switch (kind) {
    case "student":
      return (
        <svg {...common}>
          <path d="M3 8.5 12 4l9 4.5-9 4.5-9-4.5Z" />
          <path d="M7 10.6V14c0 1.7 2.2 3 5 3s5-1.3 5-3v-3.4" />
          <path d="M21 8.5v4" />
        </svg>
      );
    case "teacher":
      return (
        <svg {...common}>
          <path d="M9 5.5h9a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 18 19.5H9" />
          <path d="M4.5 7A1.5 1.5 0 0 1 6 5.5h3v14H6A1.5 1.5 0 0 1 4.5 18V7Z" />
          <path d="m10 11 1.5 1.5L14 10" />
          <path d="M10 15h4" />
        </svg>
      );
    case "methodist":
      return (
        <svg {...common}>
          <path d="M4.5 6.5h10v10h-10z" />
          <path d="M8 4.5h10.5V15" />
          <path d="M7.5 9.5h4" />
          <path d="M7.5 12.5h2.5" />
        </svg>
      );
    case "college":
      return (
        <svg {...common}>
          <path d="M4 9.5 12 4l8 5.5" />
          <path d="M6.5 9.5V18h11V9.5" />
          <path d="M10 18v-4h4v4" />
          <path d="M9 11h.01M15 11h.01" />
        </svg>
      );
  }
}

export default function LandingAudience() {
  return (
    <section
      id="audience"
      className="mkt-section mkt-section--deep"
      aria-labelledby="lp-audience-title"
    >
      <div className="mkt-container">
        <div className="mkt-section-head">
          <div className="mkt-section-head__text">
            <p className="mkt-kicker">Для кого</p>
            <h2 className="mkt-title" id="lp-audience-title">
              Кому подходит платформа
            </h2>
            <p className="mkt-lead">
              «ПрактикУМ» помогает выстраивать учебную практику вокруг сценариев,
              разбора и понятной роли каждого участника процесса.
            </p>
          </div>
        </div>

        <div className="lp-audience__grid">
          {audienceCards.map((card) => (
            <article className="lp-audience__card" key={card.title}>
              <div className="lp-audience__card-top">
                <span className="lp-audience__icon" aria-hidden="true">
                  <AudienceIcon kind={card.icon} />
                </span>
                <h3 className="lp-audience__card-title">{card.title}</h3>
              </div>
              <p className="lp-audience__card-text">{card.description}</p>
              {card.link ? (
                <div className="lp-audience__card-action">
                  <Link
                    className="mkt-btn mkt-btn--quiet mkt-btn--sm lp-audience__link"
                    to={card.link.to}
                  >
                    {card.link.label}
                  </Link>
                </div>
              ) : null}
            </article>
          ))}
        </div>

        <div className="lp-audience__limits" aria-labelledby="lp-audience-limits-title">
          <div className="lp-audience__limits-head">
            <p className="mkt-badge mkt-badge--warm lp-audience__limits-badge">
              Границы ответственности
            </p>
            <h3 className="lp-audience__limits-title" id="lp-audience-limits-title">
              Чего платформа не делает
            </h3>
            <p className="lp-audience__limits-lead">
              Это учебный симулятор. Он поддерживает обучение, но не подменяет
              профессиональное и педагогическое решение.
            </p>
          </div>
          <ul className="lp-audience__limits-list">
            {limitItems.map((item) => (
              <li className="lp-audience__limits-item" key={item}>
                <span className="lp-audience__limits-marker" aria-hidden="true">
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    focusable="false"
                  >
                    <circle cx="12" cy="12" r="8" />
                    <path d="M8.5 8.5 15.5 15.5M15.5 8.5 8.5 15.5" />
                  </svg>
                </span>
                <span className="lp-audience__limits-text">{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
