import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <div className="page">
      <div className="card not-found">
        <p className="eyebrow">404</p>
        <h1>Страница не найдена</h1>
        <p className="page-lead">
          Возможно, ссылка устарела или в адресе опечатка.
        </p>
        <div className="header-actions">
          <Link to="/" className="btn btn-primary">
            На главную
          </Link>
          <Link to="/cases" className="btn btn-secondary">
            К библиотеке кейсов
          </Link>
        </div>
      </div>
    </div>
  );
}
