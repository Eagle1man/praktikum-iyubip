import { useEffect, useId, useState } from "react";
import type { ReactElement } from "react";
import { Link, useLocation } from "react-router-dom";
import { APP_NAME } from "../constants";
import "./marketing-header.css";

interface NavAnchor {
  label: string;
  to: string;
}

const ANCHORS: NavAnchor[] = [
  { label: "Возможности", to: "/#features" },
  { label: "Как это работает", to: "/#how" },
  { label: "Сценарии", to: "/#scenarios" },
  { label: "Для кого", to: "/#audience" },
  { label: "Контакты", to: "/#contacts" },
];

const SECONDARY_LINKS: NavAnchor[] = [
  { label: "Атлас", to: "/explain" },
  { label: "Модели", to: "/models" },
  { label: "Документация", to: "/documentation" },
];

function MenuIcon(): ReactElement {
  return (
    <svg
      className="mkt-header__burger-icon"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </svg>
  );
}

function CloseIcon(): ReactElement {
  return (
    <svg
      className="mkt-header__burger-icon"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </svg>
  );
}

export default function MarketingHeader(): ReactElement {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const panelId = useId();

  // Закрываем мобильное меню при переходе на другой маршрут/якорь.
  useEffect(() => {
    setOpen(false);
  }, [location.pathname, location.hash, location.search]);

  // Закрытие по Escape — только когда меню открыто, чтобы не перехватывать клавишу зря.
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const closeMenu = (): void => {
    setOpen(false);
  };

  const toggleMenu = (): void => {
    setOpen((prev) => !prev);
  };

  return (
    <header className="mkt-header">
      <div className="mkt-container mkt-header__inner">
        <Link className="mkt-header__brand" to="/" aria-label={`${APP_NAME} — на главную`}>
          <span className="mkt-header__mark" aria-hidden="true">
            ПУ
          </span>
          <span className="mkt-header__name">{APP_NAME}</span>
        </Link>

        <nav className="mkt-header__nav" aria-label="Разделы лендинга">
          {ANCHORS.map((item) => (
            <Link key={item.to} className="mkt-header__link" to={item.to}>
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="mkt-header__actions">
          <nav className="mkt-header__secondary" aria-label="Дополнительные страницы">
            {SECONDARY_LINKS.map((item) => (
              <Link key={item.to} className="mkt-header__link mkt-header__link--secondary" to={item.to}>
                {item.label}
              </Link>
            ))}
          </nav>

          <Link className="mkt-btn mkt-btn--primary mkt-btn--sm mkt-header__cta" to="/cases">
            Открыть платформу
          </Link>

          <button
            type="button"
            className="mkt-header__burger"
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={open ? "Закрыть меню" : "Открыть меню"}
            onClick={toggleMenu}
          >
            {open ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>
      </div>

      <div
        id={panelId}
        className={`mkt-header__panel${open ? " is-open" : ""}`}
        aria-hidden={!open}
      >
        <nav className="mkt-container mkt-header__panel-inner" aria-label="Мобильное меню">
          <div className="mkt-header__panel-group">
            <p className="mkt-header__panel-label">Разделы</p>
            {ANCHORS.map((item) => (
              <Link
                key={item.to}
                className="mkt-header__panel-link"
                to={item.to}
                onClick={closeMenu}
                tabIndex={open ? 0 : -1}
              >
                {item.label}
              </Link>
            ))}
          </div>
          <div className="mkt-header__panel-group">
            <p className="mkt-header__panel-label">Платформа</p>
            {SECONDARY_LINKS.map((item) => (
              <Link
                key={item.to}
                className="mkt-header__panel-link"
                to={item.to}
                onClick={closeMenu}
                tabIndex={open ? 0 : -1}
              >
                {item.label}
              </Link>
            ))}
          </div>
          <div className="mkt-header__panel-cta">
            <Link
              className="mkt-btn mkt-btn--primary mkt-header__panel-cta-btn"
              to="/cases"
              onClick={closeMenu}
              tabIndex={open ? 0 : -1}
            >
              Открыть платформу
            </Link>
          </div>
        </nav>
      </div>
    </header>
  );
}
