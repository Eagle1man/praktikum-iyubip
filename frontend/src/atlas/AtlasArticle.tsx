import { Link } from "react-router-dom";
import type { AtlasEntry } from "./types";
import "./atlas-article.css";

export interface AtlasArticleProps {
  entry: AtlasEntry;
  others: AtlasEntry[];
  children?: React.ReactNode;
}

/**
 * Каркас страницы одной анатомической пластины.
 * Почему просмотрщик приходит через children: координатор сам решает, какой режим
 * показа использовать (inline/image), а этот компонент отвечает только за структуру страницы.
 */
export function AtlasArticle(props: AtlasArticleProps): JSX.Element {
  const { entry, others, children } = props;
  const otherPlates = others.slice(0, 3);

  return (
    <article className="atlas-article">
      <header className="atlas-article__header">
        <p className="atlas-article__eyebrow">{entry.systemLabel}</p>

        <div className="atlas-article__title-row">
          <h1 className="atlas-article__title">{entry.title}</h1>
          <a
            className="atlas-article__license"
            href={entry.licenseUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Лицензия изображения: ${entry.license}. Откроется в новой вкладке`}
            title="Лицензия исходного изображения"
          >
            <span className="atlas-article__license-mark" aria-hidden="true">
              ЛИЦЕНЗИЯ
            </span>
            <span>{entry.license}</span>
          </a>
        </div>

        <p className="atlas-article__lead">{entry.description}</p>
      </header>

      {/* Слот для просмотрщика пластины; высоту не фиксируем, чтобы не ломать разные режимы. */}
      <div className="atlas-article__viewer">{children}</div>

      <section className="atlas-article__section" aria-labelledby="atlas-about-title">
        <div className="atlas-article__section-head">
          <p className="atlas-article__section-index" aria-hidden="true">
            01
          </p>
          <h2 id="atlas-about-title" className="atlas-article__section-title">
            Что показано
          </h2>
        </div>
        <div className="atlas-article__section-body">
          <p className="atlas-article__text">{entry.note}</p>
        </div>
      </section>

      <section className="atlas-article__section" aria-labelledby="atlas-limits-title">
        <div className="atlas-article__section-head">
          <p className="atlas-article__section-index" aria-hidden="true">
            02
          </p>
          <h2 id="atlas-limits-title" className="atlas-article__section-title">
            Ограничения
          </h2>
          <p className="atlas-article__section-note">
            Упрощения учебной пластины, о которых важно помнить.
          </p>
        </div>
        <div className="atlas-article__section-body">
          {entry.limitations.length > 0 ? (
            <ul className="atlas-article__limitations">
              {entry.limitations.map((item) => (
                <li key={item} className="atlas-article__limitation">
                  {item}
                </li>
              ))}
            </ul>
          ) : (
            <p className="atlas-article__text">Ограничения для этой пластины не указаны.</p>
          )}
          <p className="atlas-article__warning" role="note">
            <strong>Учебный материал.</strong> Пластина предназначена для обучения и не является
            медицинским изделием, диагностическим инструментом или руководством по лечению.
          </p>
        </div>
      </section>

      <section className="atlas-article__section" aria-labelledby="atlas-terms-title">
        <div className="atlas-article__section-head">
          <p className="atlas-article__section-index" aria-hidden="true">
            03
          </p>
          <h2 id="atlas-terms-title" className="atlas-article__section-title">
            Ключевые структуры
          </h2>
          <p className="atlas-article__section-note">Поисковые термины пластины.</p>
        </div>
        <div className="atlas-article__section-body">
          {entry.keywords.length > 0 ? (
            <ul className="atlas-article__chips" aria-label="Поисковые термины пластины">
              {entry.keywords.map((keyword) => (
                <li key={keyword} className="atlas-article__chip">
                  {keyword}
                </li>
              ))}
            </ul>
          ) : (
            <p className="atlas-article__text">Термины не указаны.</p>
          )}
        </div>
      </section>

      {otherPlates.length > 0 && (
        <section className="atlas-article__section" aria-labelledby="atlas-others-title">
          <div className="atlas-article__section-head">
            <p className="atlas-article__section-index" aria-hidden="true">
              04
            </p>
            <h2 id="atlas-others-title" className="atlas-article__section-title">
              Другие пластины
            </h2>
            <p className="atlas-article__section-note">
              Ещё материалы атласа для сравнения и повторения.
            </p>
          </div>
          <div className="atlas-article__section-body">
            <ul className="atlas-article__others">
              {otherPlates.map((item) => (
                <li key={item.id} className="atlas-article__other-item">
                  <Link
                    className="atlas-article__other-link"
                    to={`/explain/${encodeURIComponent(item.id)}`}
                    aria-label={`Открыть пластину: ${item.title}`}
                  >
                    <p className="atlas-article__other-system">{item.systemLabel}</p>
                    <p className="atlas-article__other-title">{item.title}</p>
                    <p className="atlas-article__other-desc">{item.description}</p>
                    <span className="atlas-article__other-cta" aria-hidden="true">
                      Открыть →
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <footer className="atlas-article__footer">
        <p className="atlas-article__legal">
          <strong>Учебная симуляция.</strong> Материал предназначен для обучения и не является
          медицинским изделием. Клинические решения принимает преподаватель или квалифицированный
          специалист. Источник изображения:{" "}
          <a
            className="atlas-article__source-link"
            href={entry.pageUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Wikimedia Commons
          </a>
          .
        </p>
      </footer>
    </article>
  );
}
