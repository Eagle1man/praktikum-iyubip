import { Link } from "react-router-dom";
import "./LandingHero.css";

const TRUST_CHIPS = [
  "Локальный контур",
  "Без облачных вызовов",
  "Синтетические данные",
  "Решение за преподавателем",
] as const;

const CASE_STEPS = ["Жалоба", "Вопросы", "Действия", "Разбор"] as const;

/**
 * Hero-блок лендинга «ПрактикУМ».
 * Показывает суть продукта и ведёт в демо/атлас, не обещая клинических решений.
 */
export default function LandingHero() {
  return (
    <section className="mkt-section mkt-section--flush lh-hero" aria-labelledby="lh-hero-title">
      <div className="mkt-container lh-hero__inner">
        <div className="lh-hero__content">
          <p className="mkt-kicker">Практическая подготовка медицинских специалистов</p>

          <h1 id="lh-hero-title" className="lh-hero__title">
            Клинические решения отрабатываются до пациента
          </h1>

          <p className="mkt-lead lh-hero__lead">
            Виртуальный пациент, учебный атлас и разбор каждого действия. ИИ готовит
            черновик — преподаватель проверяет и принимает решение.
          </p>

          <div className="lh-hero__actions">
            <Link className="mkt-btn mkt-btn--primary mkt-btn--lg" to="/cases">
              Открыть демо-платформу
            </Link>
            <Link className="mkt-btn mkt-btn--secondary mkt-btn--lg" to="/explain">
              Посмотреть атлас
            </Link>
            <a className="mkt-btn mkt-btn--quiet mkt-btn--lg" href="#how">
              Как это работает
            </a>
          </div>

          <ul className="lh-hero__chips" aria-label="Принципы работы платформы">
            {TRUST_CHIPS.map((chip) => (
              <li key={chip} className="lh-hero__chip">
                <span className="lh-hero__chip-dot" aria-hidden="true" />
                {chip}
              </li>
            ))}
          </ul>

          <p className="lh-hero__note">
            <span className="lh-hero__note-mark" aria-hidden="true">
              *
            </span>
            Учебная симуляция. Не медицинское изделие.
          </p>
        </div>

        <div className="lh-hero__visual">
          <figure
            className="lh-case-sheet"
            aria-label="Схема учебного листа кейса: шаги от жалобы до разбора, черновик ИИ помечен как требующий проверки, решение остаётся за преподавателем"
          >
            <div className="lh-case-sheet__top">
              <span className="lh-case-sheet__label">КЕЙС · УЧЕБНЫЙ</span>
              <span className="lh-case-sheet__meta">Схема интерфейса</span>
            </div>

            <div className="lh-case-sheet__body">
              <div className="lh-case-sheet__heading" aria-hidden="true">
                <span className="lh-case-sheet__line lh-case-sheet__line--title" />
                <span className="lh-case-sheet__line lh-case-sheet__line--short" />
              </div>

              <div className="lh-case-sheet__steps" aria-label="Этапы учебного кейса">
                {CASE_STEPS.map((step, index) => (
                  <span key={step} className="lh-case-sheet__step">
                    <span className="lh-case-sheet__step-num" aria-hidden="true">
                      0{index + 1}
                    </span>
                    <span className="lh-case-sheet__step-name">{step}</span>
                  </span>
                ))}
              </div>

              <div className="lh-case-sheet__grid" aria-hidden="true">
                <div className="lh-case-sheet__field">
                  <span className="lh-case-sheet__field-label" />
                  <span className="lh-case-sheet__line lh-case-sheet__line--long" />
                  <span className="lh-case-sheet__line lh-case-sheet__line--mid" />
                </div>
                <div className="lh-case-sheet__field">
                  <span className="lh-case-sheet__field-label" />
                  <span className="lh-case-sheet__line lh-case-sheet__line--mid" />
                  <span className="lh-case-sheet__line lh-case-sheet__line--long" />
                </div>
              </div>

              <div className="lh-case-sheet__draft">
                <div className="lh-case-sheet__draft-head">
                  <span className="lh-case-sheet__draft-title">Черновик ИИ</span>
                  <span className="lh-case-sheet__draft-badge">ТРЕБУЕТ ПРОВЕРКИ</span>
                </div>
                <div className="lh-case-sheet__draft-lines" aria-hidden="true">
                  <span className="lh-case-sheet__line lh-case-sheet__line--long" />
                  <span className="lh-case-sheet__line lh-case-sheet__line--mid" />
                  <span className="lh-case-sheet__line lh-case-sheet__line--short" />
                </div>
              </div>
            </div>

            <div className="lh-case-sheet__footer">
              <span className="lh-case-sheet__synthetic">Схема интерфейса · синтетические данные</span>
              <span className="lh-case-sheet__stamp">решение — преподаватель</span>
            </div>
          </figure>
        </div>
      </div>
    </section>
  );
}
