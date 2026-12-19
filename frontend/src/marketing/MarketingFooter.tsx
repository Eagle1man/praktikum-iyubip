import { Link } from "react-router-dom";
import { APP_NAME, DISCLAIMER } from "../constants";
import "./marketing-footer.css";

const PLATFORM_LINKS = [
  { label: "Кейсы", to: "/cases" },
  { label: "Атлас", to: "/explain" },
  { label: "Модели", to: "/models" },
  { label: "Сравнение", to: "/compare" },
  { label: "Документация", to: "/documentation" },
] as const;

const PROJECT_LINKS = [
  { label: "Для организаций", to: "/for-hospitals", external: false },
  {
    label: "GitHub",
    to: "https://github.com/Eagle1man/praktikum-iyubip",
    external: true,
  },
  {
    label: "GitHub Issues",
    to: "https://github.com/Eagle1man/praktikum-iyubip/issues",
    external: true,
  },
] as const;

export default function MarketingFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="mkt-footer" aria-label="Подвал сайта">
      <div className="mkt-container mkt-footer__inner">
        <div className="mkt-footer__grid">
          <div className="mkt-footer__brand">
            <div className="mkt-footer__brand-lockup">
              <span className="mkt-footer__mark" aria-hidden="true">
                ПУ
              </span>
              <span className="mkt-footer__brand-name">{APP_NAME}</span>
            </div>
            <p className="mkt-footer__tagline">
              Локальная платформа практической подготовки медицинских
              специалистов. Учебные данные синтетические.
            </p>
            <p className="mkt-footer__badge">
              <span className="mkt-footer__badge-dot" aria-hidden="true" />
              Локальный контур · без облака
            </p>
          </div>

          <nav className="mkt-footer__col" aria-label="Платформа">
            <h2 className="mkt-footer__heading">Платформа</h2>
            <ul className="mkt-footer__list">
              {PLATFORM_LINKS.map((item) => (
                <li key={item.to}>
                  <Link className="mkt-footer__link" to={item.to}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav className="mkt-footer__col" aria-label="Проект">
            <h2 className="mkt-footer__heading">Проект</h2>
            <ul className="mkt-footer__list">
              {PROJECT_LINKS.map((item) => (
                <li key={item.to}>
                  {item.external ? (
                    <a
                      className="mkt-footer__link"
                      href={item.to}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {item.label}
                      <span className="mkt-footer__ext" aria-hidden="true">
                        {" "}
                        ↗
                      </span>
                    </a>
                  ) : (
                    <Link className="mkt-footer__link" to={item.to}>
                      {item.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>

          <div className="mkt-footer__col">
            <h2 className="mkt-footer__heading">Контакты</h2>
            <ul className="mkt-footer__list">
              <li>
                <a
                  className="mkt-footer__link"
                  href="https://github.com/Eagle1man/praktikum-iyubip/issues"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Связь и пилот — GitHub Issues
                  <span className="mkt-footer__ext" aria-hidden="true">
                    {" "}
                    ↗
                  </span>
                </a>
              </li>
            </ul>
            <p className="mkt-footer__note">
              Официальные контакты и реквизиты —{" "}
              <span className="mkt-footer__note-mark">ТРЕБУЕТ ПРОВЕРКИ</span>
            </p>
          </div>
        </div>

        <div className="mkt-footer__bottom">
          <p className="mkt-footer__copy">
            © {year} {APP_NAME}
          </p>
          <p className="mkt-footer__disclaimer">{DISCLAIMER}</p>
          <p className="mkt-footer__synthetic">
            Демо использует только синтетические данные.
          </p>
        </div>
      </div>
    </footer>
  );
}
