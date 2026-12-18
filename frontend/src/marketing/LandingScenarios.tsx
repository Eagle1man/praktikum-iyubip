import { Link } from "react-router-dom";
import type { CaseSummary } from "../types";
import { specialtyLabel, difficultyLabel, SPECIALTIES } from "../constants";
import "./LandingScenarios.css";

interface LandingScenariosProps {
  cases: CaseSummary[];
  loading: boolean;
  error: string | null;
}

export default function LandingScenarios({ cases, loading, error }: LandingScenariosProps) {
  const visibleCases = cases.slice(0, 6);

  return (
    <section id="scenarios" className="mkt-section" aria-labelledby="lp-scenarios-title">
      <div className="mkt-container">
        <div className="mkt-section-head">
          <div className="mkt-section-head__text">
            <p className="mkt-kicker">Сценарии</p>
            <h2 id="lp-scenarios-title" className="mkt-title">
              Учебные сценарии по специальностям
            </h2>
            <p className="mkt-lead">
              Готовые клинические ситуации для отработки решений в диалоге с пациентом.
              Каждый сценарий открывается в тренажёре и заканчивается разбором.
            </p>
          </div>
          <Link to="/cases" className="mkt-btn mkt-btn--quiet mkt-btn--sm">
            Все кейсы
          </Link>
        </div>

        {loading ? (
          <div className="lp-scenarios__status">
            <div className="lp-scenarios__grid" aria-hidden="true">
              {[0, 1, 2].map((index) => (
                <div key={index} className="lp-scenarios-card lp-scenarios-card--skeleton">
                  <div className="lp-scenarios-skeleton lp-scenarios-skeleton--badge" />
                  <div className="lp-scenarios-skeleton lp-scenarios-skeleton--title" />
                  <div className="lp-scenarios-skeleton lp-scenarios-skeleton--line" />
                  <div className="lp-scenarios-skeleton lp-scenarios-skeleton--line lp-scenarios-skeleton--short" />
                  <div className="lp-scenarios-skeleton lp-scenarios-skeleton--meta" />
                </div>
              ))}
            </div>
            <span className="sr-only">Загрузка сценариев</span>
          </div>
        ) : error ? (
          <div className="lp-scenarios__error" role="status">
            <p className="lp-scenarios__error-kicker">Библиотека кейсов временно недоступна</p>
            <p className="lp-scenarios__error-text">{error}</p>
            <Link to="/cases" className="mkt-btn mkt-btn--quiet mkt-btn--sm lp-scenarios__error-link">
              Открыть библиотеку кейсов
            </Link>
          </div>
        ) : visibleCases.length > 0 ? (
          <div className="lp-scenarios__grid">
            {visibleCases.map((caseItem) => (
              <article key={caseItem.case_id} className="lp-scenarios-card">
                <div className="lp-scenarios-card__top">
                  <span className="mkt-badge mkt-badge--accent">{specialtyLabel(caseItem.specialty)}</span>
                </div>
                <h3 className="lp-scenarios-card__title">
                  <Link to={`/cases/${caseItem.case_id}`} className="lp-scenarios-card__link">
                    {caseItem.title}
                  </Link>
                </h3>
                <p className="lp-scenarios-card__desc">{caseItem.short_description}</p>
                <div className="lp-scenarios-card__meta">
                  <span className="lp-scenarios-card__meta-item">{difficultyLabel(caseItem.difficulty)}</span>
                  <span className="lp-scenarios-card__meta-dot" aria-hidden="true" />
                  <span className="lp-scenarios-card__meta-item">{caseItem.duration_min} мин</span>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="lp-scenarios__empty">
            <div className="lp-scenarios__grid">
              {SPECIALTIES.map((specialty) => (
                <article key={specialty.code} className="lp-scenarios-card lp-scenarios-card--placeholder">
                  <div className="lp-scenarios-card__top">
                    <span className="mkt-badge">{specialty.code}</span>
                  </div>
                  <h3 className="lp-scenarios-card__title lp-scenarios-card__title--static">
                    {specialty.title}
                  </h3>
                  <p className="lp-scenarios-card__desc">
                    Сценарии по этой специальности будут доступны в библиотеке кейсов.
                  </p>
                </article>
              ))}
            </div>
            <p className="lp-scenarios__empty-note">Кейсы появятся после подключения backend.</p>
          </div>
        )}
      </div>
    </section>
  );
}
