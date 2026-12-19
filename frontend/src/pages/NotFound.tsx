import { Link } from "react-router-dom";
import { buttonClass } from "../components/ui";
import "./NotFound.css";

const DESTINATIONS = [
  { n: "01", label: "Кейсы", to: "/cases", note: "клинические сценарии" },
  { n: "02", label: "Атлас", to: "/explain", note: "интерактивные схемы" },
  { n: "03", label: "Модели", to: "/models", note: "локальные AI-модели" },
  { n: "04", label: "Сравнение", to: "/compare", note: "платформа и аналоги" },
] as const;

/**
 * Страница 404 в светлой теме «Клиническая бумага».
 *
 * Вместо тёмной «схемы-чертежа» — спокойный редакционный разворот:
 * крупный номер, понятный следующий шаг и четыре направления.
 */
export default function NotFound() {
  return (
    <div className="page not-found nf-page">
      <div className="nf-page__inner">
        <section className="nf-hero" aria-labelledby="not-found-title">
          <div className="nf-hero__main">
            <p className="kicker nf-hero__eyebrow">Ошибка навигации</p>
            <h1 id="not-found-title" className="nf-hero__title display">
              Страница не найдена
            </h1>
            <p className="nf-hero__text">
              Возможно, ссылка устарела или в адресе опечатка. Проверьте адрес или
              перейдите в один из рабочих разделов.
            </p>
            <div className="nf-hero__actions">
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

          <div className="nf-hero__mark" aria-hidden="true">
            <span className="nf-hero__code display">404</span>
            <span className="nf-hero__mark-line" />
            <span className="nf-hero__mark-caption mono">маршрут не найден</span>
          </div>
        </section>

        <nav className="nf-next" aria-labelledby="nf-next-title">
          <h2 id="nf-next-title" className="nf-next__title">
            Куда можно перейти
          </h2>
          <ul className="nf-next__list">
            {DESTINATIONS.map((item) => (
              <li key={item.to} className="nf-next__item">
                <Link to={item.to} className="nf-next__link">
                  <span className="nf-next__n mono" aria-hidden="true">
                    {item.n}
                  </span>
                  <span className="nf-next__body">
                    <span className="nf-next__label">{item.label}</span>
                    <span className="nf-next__note">{item.note}</span>
                  </span>
                  <span className="nf-next__arrow" aria-hidden="true">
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
