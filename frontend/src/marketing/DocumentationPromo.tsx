import { Link } from "react-router-dom";

import "./DocumentationPromo.css";

const LAYERS = [
  {
    num: "01",
    title: "Запись или файл → 5 форм",
    text: "Загрузите TXT, MD, CSV, JSON или DOCX (PDF — при наличии текстового слоя) либо заполните одну учебную запись. Система соберёт черновики 5 связанных форм.",
  },
  {
    num: "02",
    title: "Правила вместо догадок",
    text: "Поля заполняются детерминированно по правилам маппинга. Пустые и спорные значения помечаются «ТРЕБУЕТ ПРОВЕРКИ» — без выдуманных фактов.",
  },
  {
    num: "03",
    title: "Человек проверяет и подписывает",
    text: "Специалист правит поля, отмечает проверку и ставит явную подпись. Автоподпись запрещена; решение остаётся за человеком.",
  },
  {
    num: "04",
    title: "Локально и на ВМ",
    text: "На ВМ данные хранятся в backend и SQLite, в статическом демо — в браузере. Облако и обязательная GPU не нужны, данные не покидают контур.",
  },
] as const;

const CHAIN = ["Файл или запись", "Разбор по правилам", "Черновики 5 форм", "Проверка", "Подпись / экспорт"] as const;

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
        <title id="lp-docpromo-chain-title">Рабочий путь подготовки документов</title>
        <desc id="lp-docpromo-chain-desc">
          Схема из пяти шагов: файл или учебная запись, разбор по правилам, черновики 5 форм, проверка специалистом и подпись с экспортом.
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
        <title id="lp-docpromo-chain-title-mobile">Рабочий путь подготовки документов</title>
        <desc id="lp-docpromo-chain-desc-mobile">
          Схема из пяти шагов по вертикали: файл или учебная запись, разбор по правилам, черновики 5 форм, проверка специалистом и подпись с экспортом.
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
        Рабочая схема: система собирает черновики по правилам, а финальное решение, проверка и подпись — за специалистом.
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
            <p className="mkt-kicker">Рабочий стол документов</p>
            <h2 id="lp-docpromo-title" className="mkt-title">
              Автоматизация медицинской документации
            </h2>
            <p className="mkt-lead">
              Загрузите учебный документ или заполните одну запись — система по правилам
              соберёт черновики 5 связанных форм. Проверьте и исправьте поля, подтвердите
              и подпишите как специалист, распечатайте или экспортируйте HTML.
            </p>
            <p className="lp-docpromo__lead-note">
              Работает локально: на ВМ — backend и SQLite, в статическом демо — прямо в
              браузере. Облако и обязательная GPU не нужны. Данные не покидают контур.
            </p>
          </div>
          <Link className="mkt-btn mkt-btn--primary lp-docpromo__cta" to="/documentation">
            Открыть рабочий стол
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
            учебные; официальные наименования и реквизиты форм требуют проверки. ИИ-черновик
            не является готовым документом и не подписывается автоматически.
          </p>
        </div>
      </div>
    </section>
  );
}
