import type { ReactNode } from "react";

import "./LandingFeatures.css";

type Feature = {
  num: string;
  title: string;
  text: string;
  icon: ReactNode;
};

const ICON_PROPS = {
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const,
  focusable: "false" as const,
};

const FEATURES: Feature[] = [
  {
    num: "01",
    title: "Виртуальный пациент",
    text: "Диалог с виртуальным пациентом, уточняющие вопросы и сбор анамнеза в учебном сценарии.",
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M12 12a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5Z" />
        <path d="M6.5 19.25c0-2.9 2.46-4.75 5.5-4.75s5.5 1.85 5.5 4.75" />
        <path d="M17.5 8.5h2a1 1 0 0 1 1 1v2.2a1 1 0 0 1-1 1h-1l-1.3 1.3V12.7" />
      </svg>
    ),
  },
  {
    num: "02",
    title: "Красные флаги",
    text: "Проверка действий на пропущенные тревожные признаки; подсказка появляется как учебный сигнал, а не диагноз.",
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M6 20V4" />
        <path d="M6 5h8.5l-1.5 3 1.5 3H6" />
        <path d="M14.5 14.5 17 17l3.5-3.5" />
        <path d="M14 17.5h7" />
      </svg>
    ),
  },
  {
    num: "03",
    title: "Чек-лист и разбор",
    text: "Итоговая оценка по критериям, комментарии и черновик разбора; решение остаётся за преподавателем.",
    icon: (
      <svg {...ICON_PROPS}>
        <rect x="5" y="3.5" width="14" height="17" rx="1.5" />
        <path d="m8.5 9 1.2 1.2L12 7.8" />
        <path d="M13.5 9H16" />
        <path d="m8.5 13 1.2 1.2 2.3-2.4" />
        <path d="M13.5 13H16" />
        <path d="M8.5 17H12" />
      </svg>
    ),
  },
  {
    num: "04",
    title: "Атлас: 2D и 3D",
    text: "Учебные анатомические пластины с атрибуцией и 3D-схемы; 2D-пластина остаётся запасным вариантом.",
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M12 3 4.5 7 12 11l7.5-4L12 3Z" />
        <path d="m4.5 12 7.5 4 7.5-4" />
        <path d="m4.5 16.5 7.5 4 7.5-4" />
        <path d="M4.5 7v9.5M19.5 7v9.5" />
      </svg>
    ),
  },
  {
    num: "05",
    title: "Реестр моделей",
    text: "Кандидаты и интегрированные mock-компоненты с ограничениями и статусом; веса не скачиваются из браузера.",
    icon: (
      <svg {...ICON_PROPS}>
        <ellipse cx="12" cy="6" rx="6.5" ry="2.5" />
        <path d="M5.5 6v4c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5V6" />
        <path d="M5.5 10v4c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5v-4" />
      </svg>
    ),
  },
  {
    num: "06",
    title: "Локальный контур",
    text: "Работа без облачных вызовов: сессии и аудит в локальной БД, разграничение ролей, HttpOnly-cookie и CSRF-защита.",
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M12 3 19 6v5c0 4.2-2.9 7.4-7 9-4.1-1.6-7-4.8-7-9V6l7-3Z" />
        <path d="M9.25 12 11 13.75 14.9 9.8" />
      </svg>
    ),
  },
];

export default function LandingFeatures() {
  return (
    <section
      id="features"
      className="mkt-section"
      aria-labelledby="lp-features-title"
    >
      <div className="mkt-container">
        <div className="mkt-section-head">
          <div className="mkt-section-head__text">
            <p className="mkt-kicker">Возможности</p>
            <h2 id="lp-features-title" className="mkt-title">
              Одна платформа — от жалобы до разбора
            </h2>
            <p className="mkt-lead">
              Учебные инструменты для практики и проверки навыков в одном
              локальном контуре, без облачных зависимостей.
            </p>
          </div>
        </div>

        <ul className="mkt-grid lp-features__grid">
          {FEATURES.map((feature) => (
            <li key={feature.num} className="lp-features__item">
              <article className="lp-features__card">
                <div className="lp-features__card-top">
                  <span className="lp-features__num mkt-mono" aria-hidden="true">
                    {feature.num}
                  </span>
                  <span className="lp-features__icon">{feature.icon}</span>
                </div>
                <h3 className="lp-features__title">{feature.title}</h3>
                <p className="lp-features__text">{feature.text}</p>
              </article>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
