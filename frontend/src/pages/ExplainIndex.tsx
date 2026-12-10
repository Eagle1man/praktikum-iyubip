import { Link } from "react-router-dom";
import { ATLAS } from "../atlas/catalog";
import { AtlasCatalog } from "../atlas/AtlasCatalog";
import { AtlasCompare } from "../atlas/AtlasCompare";
import { AtlasHero } from "../atlas/AtlasHero";
import { AtlasStructureIndex } from "../atlas/AtlasStructureIndex";
import { DIAGRAMS } from "../explain/diagrams";
import "./ExplainPages.css";

export default function ExplainIndex() {
  return (
    <div className="explain-index">
      <AtlasHero entries={ATLAS} />

      <AtlasCatalog entries={ATLAS} />

      {DIAGRAMS.length > 0 && (
        <section className="explain-index__section" aria-labelledby="explain-schemes-title">
          <div className="explain-index__section-head">
            <p className="kicker">СХЕМЫ</p>
            <h2 id="explain-schemes-title" className="explain-index__section-title">
              Учебные схемы
            </h2>
            <p className="explain-index__section-lead">
              Неанатомические схемы: порядок действий и структура платформы. Это не атлас —
              здесь важна последовательность, а не форма органа.
            </p>
          </div>

          <ul className="explain-index__grid" aria-label="Список схем">
            {DIAGRAMS.map((doc) => (
              <li key={doc.slug} className="explain-index__grid-item">
                <Link
                  to={`/explain/${encodeURIComponent(doc.slug)}`}
                  className="explain-card"
                  aria-label={`Открыть схему: ${doc.title}`}
                >
                  <div className="explain-card__body">
                    <p className="explain-card__category">{doc.specialtyLabel}</p>
                    <h3 className="explain-card__title">{doc.title}</h3>
                    <p className="explain-card__subtitle">{doc.subtitle}</p>
                    <div className="explain-card__footer">
                      <p className="explain-card__meta">
                        <span className="mono">{doc.steps.length}</span> шагов
                      </p>
                      <span className="explain-status-badge is-review">Требует проверки</span>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <AtlasStructureIndex entries={ATLAS} />

      <AtlasCompare entries={ATLAS} />

      <p className="explain-index__warning" role="note">
        <strong>Важно.</strong> Учебный материал, не медицинское изделие. Иллюстрации взяты из
        открытых источников с указанием автора и лицензии; клиническая точность подписей требует
        проверки преподавателем. Решение принимает преподаватель или квалифицированный специалист.
      </p>
    </div>
  );
}
