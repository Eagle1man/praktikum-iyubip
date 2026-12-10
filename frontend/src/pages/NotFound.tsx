import { Link } from "react-router-dom";
import { buttonClass } from "../components/ui";
import "./NotFound.css";

const DESTINATIONS = [
  { n: "01", label: "Кейсы", to: "/cases", note: "клинические сценарии" },
  { n: "02", label: "Атлас", to: "/explain", note: "интерактивные схемы" },
  { n: "03", label: "Модели", to: "/models", note: "локальные AI-модели" },
  { n: "04", label: "Сравнение", to: "/compare", note: "платформа и аналоги" },
] as const;

export default function NotFound() {
  return (
    <div className="page not-found">
      <div className="container not-found__inner">
        <section className="not-found__sheet" aria-labelledby="not-found-title">
          <div className="not-found__sheet-bar" aria-hidden="true">
            <span className="not-found__sheet-cell">ПРАКТИКУМ</span>
            <span className="not-found__sheet-cell">ЛИСТ: 404</span>
            <span className="not-found__sheet-cell">СТАТУС: МАРШРУТ ОТСУТСТВУЕТ</span>
          </div>

          <div className="not-found__drawing">
            <span className="not-found__tick not-found__tick--tl" aria-hidden="true" />
            <span className="not-found__tick not-found__tick--tr" aria-hidden="true" />
            <span className="not-found__tick not-found__tick--bl" aria-hidden="true" />
            <span className="not-found__tick not-found__tick--br" aria-hidden="true" />

            <div className="not-found__grid" aria-hidden="true" />

            <svg
              className="not-found__route"
              viewBox="0 0 720 260"
              role="img"
              aria-label="Схема: запрошенный маршрут не найден"
              focusable="false"
            >
              <defs>
                <pattern id="nf-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <line x1="0" y1="0" x2="0" y2="8" className="not-found__svg-hatch-line" />
                </pattern>
              </defs>

              {/* базовая ось маршрута */}
              <line x1="40" y1="170" x2="680" y2="170" className="not-found__svg-axis" />
              <line x1="80" y1="150" x2="80" y2="190" className="not-found__svg-tick" />
              <line x1="640" y1="150" x2="640" y2="190" className="not-found__svg-tick" />

              {/* узел "откуда" */}
              <circle cx="80" cy="170" r="5" className="not-found__svg-node" />
              <text x="80" y="210" className="not-found__svg-label not-found__svg-label--dim" textAnchor="middle">
                ЗАПРОС
              </text>

              {/* оборванный маршрут */}
              <path d="M 80 170 L 260 170 L 320 110 L 420 110" className="not-found__svg-route" />
              <circle cx="420" cy="110" r="4" className="not-found__svg-node not-found__svg-node--hollow" />

              {/* зона разрыва */}
              <rect x="452" y="70" width="96" height="96" className="not-found__svg-break-zone" />
              <rect x="452" y="70" width="96" height="96" className="not-found__svg-break-hatch" />
              <line x1="452" y1="70" x2="548" y2="166" className="not-found__svg-break-x" />
              <line x1="548" y1="70" x2="452" y2="166" className="not-found__svg-break-x" />

              {/* целевая точка (не достигнута) */}
              <circle cx="640" cy="170" r="5" className="not-found__svg-node not-found__svg-node--ghost" />
              <text x="640" y="210" className="not-found__svg-label not-found__svg-label--dim" textAnchor="middle">
                СТРАНИЦА
              </text>

              {/* выноска */}
              <line x1="500" y1="70" x2="500" y2="38" className="not-found__svg-leader" />
              <line x1="500" y1="38" x2="620" y2="38" className="not-found__svg-leader" />
              <circle cx="500" cy="70" r="2" className="not-found__svg-node" />
              <text x="506" y="32" className="not-found__svg-label not-found__svg-label--accent">
                МАРШРУТ НЕ НАЙДЕН
              </text>

              {/* координатные метки */}
              <text x="40" y="24" className="not-found__svg-coord">A-01</text>
              <text x="680" y="24" className="not-found__svg-coord" textAnchor="end">REF. 404</text>
            </svg>

            <p className="not-found__code" aria-hidden="true">
              <span className="not-found__code-digits">404</span>
            </p>
          </div>

          <div className="not-found__body">
            <p className="kicker not-found__eyebrow">ОШИБКА НАВИГАЦИИ</p>
            <h1 id="not-found-title" className="not-found__title">
              Страница не найдена
            </h1>
            <p className="not-found__text">
              Возможно, ссылка устарела или в адресе опечатка. Проверьте адрес или
              перейдите в один из рабочих разделов.
            </p>

            <div className="not-found__actions">
              <Link to="/" className={buttonClass({ variant: "primary", size: "lg" })}>
                На главную
              </Link>
              <Link to="/cases" className={buttonClass({ variant: "secondary", size: "lg" })}>
                Библиотека кейсов
              </Link>
              <Link to="/explain" className={buttonClass({ variant: "ghost", size: "lg" })}>
                Атлас строения
              </Link>
            </div>
          </div>
        </section>

        <nav className="not-found__nav" aria-label="Куда можно перейти">
          <div className="not-found__nav-head">
            <span className="kicker">КУДА МОЖНО ПЕРЕЙТИ</span>
            <span className="not-found__nav-rule" aria-hidden="true" />
          </div>
          <ul className="not-found__nav-list">
            {DESTINATIONS.map((item) => (
              <li key={item.to} className="not-found__nav-item">
                <Link to={item.to} className="not-found__nav-link">
                  <span className="not-found__nav-n mono" aria-hidden="true">
                    {item.n}
                  </span>
                  <span className="not-found__nav-label">{item.label}</span>
                  <span className="not-found__nav-note">{item.note}</span>
                  <span className="not-found__nav-arrow" aria-hidden="true">
                    →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}
