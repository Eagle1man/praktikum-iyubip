import { Link } from "react-router-dom";

import "./DocumentationPromo.css";

const LAYERS = [
  {
    num: "01",
    title: "Одна запись — комплект форм",
    text: "Врач оформляет приём один раз; система помогает собрать черновики связанных документов (примеры форм — ТРЕБУЕТ ПРОВЕРКИ).",
  },
  {
    num: "02",
    title: "Пять слоёв автоматизации",
    text: "Сбор → структурирование → справочники → генерация → контроль. Каждый слой можно проверить отдельно.",
  },
  {
    num: "03",
    title: "Код вместо модели, где достаточно правил",
    text: "Форматы, коды и проверки делает код; языковая модель — только там, где нужен текстовый черновик.",
  },
  {
    num: "04",
    title: "Человек — финальный редактор и подпись",
    text: "ИИ готовит черновик, но решение, правка и подпись остаются за специалистом. Автоподписи нет.",
  },
] as const;

const CHAIN = ["Запись приёма", "Структура", "Справочники", "Черновики форм", "Проверка"] as const;

function ChainIllustration() {
  return (
    <figure className="lp-docpromo__figure">
      <svg
        className="lp-docpromo__svg lp-docpromo__svg--desktop"
        viewBox="0 0 920 180"
        role="img"
        aria-labelledby="lp-docpromo-chain-title lp-docpromo-chain-desc"
        preserveAspectRatio="xMidYMid meet"
      >
        <title id="lp-docpromo-chain-title">Цепочка подготовки медицинской документации</title>
        <desc id="lp-docpromo-chain-desc">
          Схема из пяти шагов: запись приёма, структурирование данных, справочники, черновики форм и проверка человеком.
        </desc>
        <defs>
          <marker id="lp-docpromo-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
            <path d="M0,0.5 L8,4 L0,7.5 Z" fill="#b9b7aa" />
          </marker>
        </defs>

        {/* connector line */}
        <line
          x1="70"
          y1="74"
          x2="850"
          y2="74"
          className="lp-docpromo__svg-line"
          markerEnd="url(#lp-docpromo-arrow)"
          aria-hidden="true"
        />

        {CHAIN.map((label, index) => {
          const x = 90 + index * 175;
          const isLast = index === CHAIN.length - 1;
          return (
            <g key={label} transform={`translate(${x}, 74)`}>
              <circle
                r="28"
                className={isLast ? "lp-docpromo__svg-node lp-docpromo__svg-node--accent" : "lp-docpromo__svg-node"}
              />
              <text className="lp-docpromo__svg-num" textAnchor="middle" dy="5" aria-hidden="true">
                {`0${index + 1}`}
              </text>
              <text className="lp-docpromo__svg-label" textAnchor="middle" y="54">
                {label}
              </text>
            </g>
          );
        })}

        {/* human sign-off badge */}
        <g transform="translate(835, 132)">
          <rect x="-95" y="-14" width="150" height="28" rx="2" className="lp-docpromo__svg-badge" />
          <text className="lp-docpromo__svg-badge-text" textAnchor="middle" x="-20" dy="5">
            подпись человека
          </text>
        </g>
      </svg>

      <svg
        className="lp-docpromo__svg lp-docpromo__svg--mobile"
        viewBox="0 0 340 430"
        role="img"
        aria-labelledby="lp-docpromo-chain-title-mobile lp-docpromo-chain-desc-mobile"
        preserveAspectRatio="xMinYMin meet"
      >
        <title id="lp-docpromo-chain-title-mobile">Цепочка подготовки медицинской документации</title>
        <desc id="lp-docpromo-chain-desc-mobile">
          Схема из пяти шагов по вертикали: запись приёма, структурирование данных, справочники, черновики форм и проверка человеком.
        </desc>
        <defs>
          <marker id="lp-docpromo-arrow-m" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
            <path d="M0,0.5 L8,4 L0,7.5 Z" fill="#b9b7aa" />
          </marker>
        </defs>

        {/* vertical connector line */}
        <line
          x1="44"
          y1="28"
          x2="44"
          y2="340"
          className="lp-docpromo__svg-line"
          markerEnd="url(#lp-docpromo-arrow-m)"
          aria-hidden="true"
        />

        {CHAIN.map((label, index) => {
          const y = 40 + index * 72;
          const isLast = index === CHAIN.length - 1;
          return (
            <g key={label} transform={`translate(44, ${y})`}>
              <circle
                r="24"
                className={isLast ? "lp-docpromo__svg-node lp-docpromo__svg-node--accent" : "lp-docpromo__svg-node"}
              />
              <text className="lp-docpromo__svg-num" textAnchor="middle" dy="5" aria-hidden="true">
                {`0${index + 1}`}
              </text>
              <text className="lp-docpromo__svg-label" x="40" y="5" textAnchor="start">
                {label}
              </text>
            </g>
          );
        })}

        {/* human sign-off badge */}
        <g transform="translate(170, 404)">
          <rect x="-120" y="-16" width="240" height="32" rx="2" className="lp-docpromo__svg-badge" />
          <text className="lp-docpromo__svg-badge-text" textAnchor="middle" dy="5">
            подпись человека
          </text>
        </g>
      </svg>
      <figcaption className="lp-docpromo__figcaption">
        Учебная схема: ИИ помогает на шагах черновика, финальное действие — за специалистом.
      </figcaption>
    </figure>
  );
}

export default function DocumentationPromo() {
  return (
    <section
      id="documentation-promo"
      className="mkt-section mkt-section--paper lp-docpromo"
      aria-labelledby="lp-docpromo-title"
    >
      <div className="mkt-container">
        <div className="mkt-section-head lp-docpromo__head">
          <div className="mkt-section-head__text">
            <p className="mkt-kicker">Новый учебный модуль</p>
            <h2 id="lp-docpromo-title" className="mkt-title">
              Автоматизация медицинской документации
            </h2>
            <p className="mkt-lead">
              Учебная симуляция: одна запись приёма помогает собрать комплект связанных форм.
              Пять слоёв автоматизации показывают путь от сбора данных до контроля черновика.
            </p>
            <p className="lp-docpromo__lead-note">
              ИИ готовит черновик — человек проверяет и подписывает. Система не принимает
              клинических решений и не заменяет специалиста.
            </p>
          </div>
          <Link className="mkt-btn mkt-btn--primary lp-docpromo__cta" to="/documentation">
            Открыть модуль
            <span aria-hidden="true"> →</span>
          </Link>
        </div>

        <ChainIllustration />

        <ul className="lp-docpromo__grid" aria-label="Ключевые принципы модуля">
          {LAYERS.map((layer) => (
            <li key={layer.num} className="lp-docpromo__item">
              <article className="lp-docpromo__card">
                <p className="lp-docpromo__num mkt-mono" aria-hidden="true">
                  {layer.num}
                </p>
                <h3 className="lp-docpromo__card-title">{layer.title}</h3>
                <p className="lp-docpromo__card-text">{layer.text}</p>
              </article>
            </li>
          ))}
        </ul>

        <div className="lp-docpromo__disclaimer" role="note" aria-label="Важное ограничение">
          <p className="lp-docpromo__disclaimer-badge">
            <span className="mkt-badge mkt-badge--warm">ТРЕБУЕТ ПРОВЕРКИ</span>
          </p>
          <p className="lp-docpromo__disclaimer-text">
            <strong>Учебная симуляция. Не медицинское изделие.</strong> Примеры форм и полей
            в модуле учебные и требуют проверки специалистом перед любым применением вне
            обучения. ИИ-черновик не является готовым документом и не подписывается автоматически.
          </p>
        </div>
      </div>
    </section>
  );
}
