import { Link, NavLink, Outlet } from "react-router-dom";
import { DEMO_MODE } from "../api/client";
import { APP_NAME, DISCLAIMER } from "../constants";
import { useOnlineStatus } from "../hooks/useOnlineStatus";

const NAV_ITEMS = [
  { to: "/", label: "Главная", end: true },
  { to: "/cases", label: "Кейсы", end: false },
  { to: "/models", label: "Модели", end: false },
  { to: "/vision", label: "Изображения", end: false },
  { to: "/compare", label: "Сравнение", end: false },
];

export default function Layout() {
  const online = useOnlineStatus();

  return (
    <div className="app">
      <a className="skip-link" href="#main-content">
        Перейти к содержимому
      </a>

      <header className="app-header">
        <div className="app-header__inner">
          <Link to="/" className="brand" aria-label={`${APP_NAME} — на главную`}>
            <span className="brand__title">{APP_NAME}</span>
            <span className="brand__subtitle">Медицинский колледж ИУБИП</span>
          </Link>

          <nav className="app-nav" aria-label="Основная навигация">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `nav-link${isActive ? " nav-link--active" : ""}`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          {DEMO_MODE && (
            <span className="demo-badge" title="Статическая сборка без backend">
              ДЕМО-РЕЖИМ (без сервера)
            </span>
          )}
        </div>
      </header>

      {!online && (
        <div className="offline-banner" role="status" aria-live="polite">
          <strong>Нет сети.</strong>{" "}
          {DEMO_MODE
            ? "Демо-режим работает без сервера: страницы уже загружены локально."
            : "Запросы к backend не пройдут, пока соединение не восстановится."}
        </div>
      )}

      <div className="global-warning" role="note">
        <strong>Учебная симуляция.</strong> Не медицинское изделие. Не заменяет
        врача/специалиста. Решение принимает преподаватель.
      </div>

      <main id="main-content" className="app-main">
        <Outlet />
      </main>

      <footer className="app-footer">
        <p>
          {APP_NAME} · учебный симулятор клинической практики · только синтетические
          данные
        </p>
        <p className="app-footer__disclaimer">{DISCLAIMER}</p>
      </footer>
    </div>
  );
}
