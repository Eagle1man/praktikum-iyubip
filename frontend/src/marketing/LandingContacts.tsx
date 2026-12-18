import { Link } from "react-router-dom";
import { DISCLAIMER } from "../constants";
import "./LandingContacts.css";

export default function LandingContacts() {
  return (
    <section
      id="contacts"
      className="mkt-section lp-contacts"
      aria-labelledby="lp-contacts-title"
    >
      <div className="mkt-container">
        <div className="lp-contacts__banner">
          <div className="lp-contacts__main">
            <p className="mkt-kicker">Начать работу</p>
            <h2 id="lp-contacts-title" className="mkt-title lp-contacts__title">
              Покажем платформу на учебных сценариях
            </h2>
            <p className="lp-contacts__lead">
              Откройте демо в браузере: кейсы, атлас и разбор доступны без
              установки. Для пилота в колледже или организации — напишите нам.
            </p>

            <div className="lp-contacts__actions">
              <Link className="mkt-btn mkt-btn--primary mkt-btn--lg" to="/cases">
                Открыть демо
              </Link>
              <Link
                className="mkt-btn mkt-btn--secondary mkt-btn--lg"
                to="/for-hospitals"
              >
                Для организаций
              </Link>
              <a
                className="mkt-btn mkt-btn--quiet mkt-btn--lg"
                href="https://github.com/Eagle1man/praktikum-iyubip"
                target="_blank"
                rel="noopener noreferrer"
              >
                GitHub проекта
                <span className="lp-contacts__ext" aria-hidden="true">
                  ↗
                </span>
              </a>
            </div>

            <p className="lp-contacts__promise">
              <span className="lp-contacts__promise-dot" aria-hidden="true" />
              ИИ готовит черновик. Решение принимает преподаватель.
            </p>
          </div>

          <aside className="lp-contacts__aside" aria-label="Контакты и примечания">
            <div className="lp-contacts__info-block">
              <p className="lp-contacts__info-label">Контакты</p>
              <ul className="lp-contacts__list">
                <li className="lp-contacts__list-item">
                  <span className="lp-contacts__list-term">Связь и вопросы пилота</span>
                  <span className="lp-contacts__list-value">
                    <a
                      className="lp-contacts__link"
                      href="https://github.com/Eagle1man/praktikum-iyubip/issues"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      GitHub Issues проекта
                    </a>
                  </span>
                </li>
                <li className="lp-contacts__list-item">
                  <span className="lp-contacts__list-term">
                    Официальные контакты, реквизиты и почта колледжа
                  </span>
                  <span className="lp-contacts__list-value lp-contacts__list-value--muted">
                    <span className="lp-contacts__check-badge">ТРЕБУЕТ ПРОВЕРКИ</span>
                    <span className="lp-contacts__muted-note">
                      уточняются владельцем перед публикацией
                    </span>
                  </span>
                </li>
                <li className="lp-contacts__list-item">
                  <span className="lp-contacts__list-term">Данные демо</span>
                  <span className="lp-contacts__list-value">
                    Только синтетические учебные данные.
                  </span>
                </li>
              </ul>
            </div>

            <div className="lp-contacts__disclaimer" role="note">
              <p className="lp-contacts__disclaimer-label">Важное примечание</p>
              <p className="lp-contacts__disclaimer-text">{DISCLAIMER}</p>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
