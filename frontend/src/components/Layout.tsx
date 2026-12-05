import { Link, Outlet } from "react-router-dom";

export default function Layout() {
  return (
    <div className="app">
      <header className="app-header">
        <div className="app-header__inner">
          <Link to="/" className="brand" aria-label="На главную">
            <span className="brand__title">ПрактикУМ</span>
            <span className="brand__subtitle">Медицинский колледж ИУБИП</span>
          </Link>
          <nav className="app-nav">
            <Link to="/" className="nav-link">
              Кейсы
            </Link>
          </nav>
        </div>
      </header>

      <div className="global-warning" role="status" aria-live="polite">
        <strong>Учебная симуляция.</strong> Система не является медицинским изделием, не
        ставит диагнозы и не назначает лечение. Итоговые решения и оценку подтверждает
        преподаватель.
      </div>

      <main className="app-main">
        <Outlet />
      </main>

      <footer className="app-footer">
        ПрактикУМ · учебный симулятор клинической практики · только синтетические данные
      </footer>
    </div>
  );
}
