import { Link } from "react-router-dom";
import "./ForHospitals.css";

const GITHUB_ISSUES_URL =
  "https://github.com/Eagle1man/praktikum-iyubip/issues";

const WORKING_NOW = [
  {
    title: "Учебные кейсы и диалог",
    text: "Сценарии с виртуальным пациентом: студент задаёт вопросы и собирает анамнез в безопасной учебной среде.",
  },
  {
    title: "Чек-лист и черновик разбора",
    text: "Структурированный чек-лист, красные флаги и черновик разбора по итогам сессии — для обсуждения с преподавателем.",
  },
  {
    title: "Атлас: 2D-пластины и 3D-схемы",
    text: "Учебные анатомические материалы: пластины и интерактивные 3D-схемы для опоры на визуальный контекст.",
  },
  {
    title: "Локальный контур и роли",
    text: "SQLite, роли student/teacher/methodist/admin, серверные сессии (HttpOnly-cookie + CSRF), аудит входов и действий.",
  },
] as const;

const MOCK_CHECKLIST = [
  "Анамнез собран — проверить полноту по учебной цели",
  "Красные флаги: проверить, не пропущены ли важные вопросы",
  "План действий — сверить с ожидаемым порядком шагов",
  "Формулировки — уточнить и подтвердить со специалистом",
] as const;

const TRUST_ITEMS = [
  {
    title: "Локальное хранение и обработка",
    text: "Данные и обработка остаются в контуре организации. Облачные LLM-вызовы не используются.",
  },
  {
    title: "Синтетические учебные данные",
    text: "Сценарии и материалы учебные и синтетические, без реальных персональных данных пациентов.",
  },
  {
    title: "Роли и владение сессией",
    text: "Разграничение доступа по ролям; доступ к чужой сессии запрещён (ответ 404).",
  },
  {
    title: "Защита учётных записей",
    text: "Пароли хранятся через scrypt; серверные сессии и CSRF-защита для изменений состояния.",
  },
  {
    title: "Журнал аудита",
    text: "Фиксация входов и действий в журнале аудита. Пароли в журнал не записываются.",
  },
  {
    title: "Ограничения и этические рамки",
    text: "Не медицинское изделие. Лицензии и соответствие требованиям — ТРЕБУЕТ ПРОВЕРКИ.",
  },
] as const;

const ACCESSIBILITY_ITEMS = [
  "Клавиатурная навигация по интерфейсу",
  "Видимый фокус на интерактивных элементах",
  "Контрастная и спокойная светлая тема",
  "Поддержка prefers-reduced-motion (без навязанных анимаций)",
  "Адаптивная вёрстка для разных экранов",
] as const;

const ROADMAP_DONE = [
  "P1: сохранение сессий, вход и роли, единый контент",
  "3D-атлас (учебные схемы)",
  "Профиль мощностей и runbook бэкапа",
] as const;

const ROADMAP_PLANNED = [
  "Группы и курсы",
  "Интеграции с учебным контуром организации",
  "Расширение банка кейсов",
  "Пилот в организации",
] as const;

export default function ForHospitals() {
  return (
    <div className="hosp-page">
      <section className="mkt-section mkt-section--flush hosp-hero" aria-labelledby="hosp-hero-title">
        <div className="mkt-container hosp-hero__inner">
          <div className="hosp-hero__content">
            <p className="mkt-badge mkt-badge--warm hosp-hero__badge">
              <span className="hosp-dot" aria-hidden="true" />
              Будущее направление · для организаций
            </p>
            <p className="mkt-kicker">Организациям</p>
            <h1 id="hosp-hero-title" className="mkt-title hosp-hero__title">
              ПрактикУМ для медицинских организаций и колледжей
            </h1>
            <p className="mkt-lead hosp-hero__lead">
              Локальная учебная платформа для отработки клинических сценариев.
              Разворачивается в контуре организации, без облачных вызовов; ИИ
              готовит черновик, решение принимает специалист.
            </p>
            <div className="hosp-hero__actions">
              <Link to="/cases" className="mkt-btn mkt-btn--primary mkt-btn--lg">
                Открыть демо
              </Link>
              <Link to="/explain" className="mkt-btn mkt-btn--secondary mkt-btn--lg">
                Посмотреть разбор
              </Link>
              <a
                href={GITHUB_ISSUES_URL}
                className="mkt-btn mkt-btn--quiet mkt-btn--lg"
                target="_blank"
                rel="noopener noreferrer"
              >
                Связаться через GitHub
                <span className="hosp-ext" aria-hidden="true">↗</span>
              </a>
            </div>
            <p className="hosp-hero__note">
              Учебная симуляция. Не медицинское изделие.
            </p>
          </div>

          <div className="hosp-hero__aside" aria-label="Кратко о контуре">
            <div className="hosp-aside-card">
              <p className="hosp-aside-card__label mkt-mono">Контур развёртывания</p>
              <ul className="hosp-aside-card__list">
                <li>
                  <span className="hosp-aside-card__key">Размещение</span>
                  <span className="hosp-aside-card__val">локально, в контуре организации</span>
                </li>
                <li>
                  <span className="hosp-aside-card__key">Облачные LLM</span>
                  <span className="hosp-aside-card__val">не используются</span>
                </li>
                <li>
                  <span className="hosp-aside-card__key">Роль ИИ</span>
                  <span className="hosp-aside-card__val">черновик для проверки человеком</span>
                </li>
                <li>
                  <span className="hosp-aside-card__key">Статус</span>
                  <span className="hosp-aside-card__val">учебная симуляция, в разработке</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="mkt-section mkt-section--paper" aria-labelledby="hosp-now-title">
        <div className="mkt-container">
          <div className="mkt-section-head">
            <div className="mkt-section-head__text">
              <p className="mkt-kicker">Текущее состояние</p>
              <h2 id="hosp-now-title" className="mkt-title">Что уже работает</h2>
              <p className="mkt-lead">
                Функции, которые уже реализованы в текущем проекте и доступны в демонстрационном контуре.
              </p>
            </div>
            <span className="mkt-index" aria-hidden="true">01 / 04</span>
          </div>

          <div className="hosp-grid hosp-grid--4">
            {WORKING_NOW.map((item, index) => (
              <article key={item.title} className="hosp-card">
                <p className="hosp-card__num mkt-mono" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </p>
                <h3 className="hosp-card__title">{item.title}</h3>
                <p className="hosp-card__text">{item.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="mkt-section" aria-labelledby="hosp-demo-title">
        <div className="mkt-container">
          <div className="mkt-section-head">
            <div className="mkt-section-head__text">
              <p className="mkt-kicker">Демонстрация</p>
              <h2 id="hosp-demo-title" className="mkt-title">Демонстрация ИИ-ассистента</h2>
              <p className="mkt-lead">
                Пример того, как может выглядеть черновик разбора. Это статичная демонстрация формата,
                а не результат реального клинического анализа.
              </p>
            </div>
            <span className="mkt-index" aria-hidden="true">02 / 04</span>
          </div>

          <div className="hosp-demo" role="region" aria-label="Пример черновика разбора">
            <div className="hosp-demo__header">
              <div>
                <p className="hosp-demo__eyebrow mkt-mono">Черновик разбора · учебный сценарий</p>
                <p className="hosp-demo__subtitle">Структура обратной связи для преподавателя</p>
              </div>
              <p className="hosp-demo__status">
                <span className="hosp-demo__status-dot" aria-hidden="true" />
                ТРЕБУЕТ ПРОВЕРКИ специалистом
              </p>
            </div>

            <div className="hosp-demo__body">
              <p className="hosp-demo__block-title">Пункты для проверки</p>
              <ul className="hosp-demo__list">
                {MOCK_CHECKLIST.map((item) => (
                  <li key={item} className="hosp-demo__item">
                    <span className="hosp-demo__marker" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                        <rect x="1.5" y="1.5" width="13" height="13" rx="1" stroke="currentColor" />
                        <path d="M4.5 8h7" stroke="currentColor" strokeLinecap="round" />
                      </svg>
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="hosp-demo__footer">
              <p className="hosp-demo__disclaimer">
                ИИ готовит черновик. Решение принимает преподаватель или специалист. Это не диагноз.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="mkt-section mkt-section--paper" aria-labelledby="hosp-trust-title">
        <div className="mkt-container">
          <div className="mkt-section-head">
            <div className="mkt-section-head__text">
              <p className="mkt-kicker">Доверие</p>
              <h2 id="hosp-trust-title" className="mkt-title">Доверие и безопасность</h2>
              <p className="mkt-lead">
                Базовые принципы развёртывания и работы с данными в учебном контуре.
              </p>
            </div>
            <span className="mkt-index" aria-hidden="true">03 / 04</span>
          </div>

          <div className="hosp-grid hosp-grid--3">
            {TRUST_ITEMS.map((item) => (
              <article key={item.title} className="hosp-card hosp-card--line">
                <h3 className="hosp-card__title">{item.title}</h3>
                <p className="hosp-card__text">{item.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="mkt-section" aria-labelledby="hosp-access-title">
        <div className="mkt-container">
          <div className="mkt-section-head">
            <div className="mkt-section-head__text">
              <p className="mkt-kicker">Доступность</p>
              <h2 id="hosp-access-title" className="mkt-title">Доступность</h2>
              <p className="mkt-lead">
                Интерфейс проектируется с учётом базовых практик доступности. Это рабочие ориентиры, а не формальное заключение.
              </p>
            </div>
          </div>

          <div className="hosp-access">
            <ul className="hosp-checklist">
              {ACCESSIBILITY_ITEMS.map((item) => (
                <li key={item} className="hosp-checklist__item">
                  <span className="hosp-checklist__mark" aria-hidden="true">✓</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <p className="hosp-note hosp-note--inline" role="note">
              <span className="hosp-note__label">ТРЕБУЕТ ПРОВЕРКИ</span>
              <span className="hosp-note__text">
                Формальная сертификация доступности и юридический статус — ТРЕБУЕТ ПРОВЕРКИ.
              </span>
            </p>
          </div>
        </div>
      </section>

      <section className="mkt-section mkt-section--deep" aria-labelledby="hosp-roadmap-title">
        <div className="mkt-container">
          <div className="mkt-section-head">
            <div className="mkt-section-head__text">
              <p className="mkt-kicker">План</p>
              <h2 id="hosp-roadmap-title" className="mkt-title">Этапы</h2>
              <p className="mkt-lead">
                Текущее состояние и направления развития. Сроки и состав следующих этапов — ТРЕБУЕТ ПРОВЕРКИ.
              </p>
            </div>
            <span className="mkt-index" aria-hidden="true">04 / 04</span>
          </div>

          <div className="hosp-roadmap">
            <div className="hosp-roadmap__col">
              <h3 className="hosp-roadmap__heading">
                <span className="mkt-badge mkt-badge--accent">Сделано</span>
              </h3>
              <ul className="hosp-roadmap__list">
                {ROADMAP_DONE.map((item) => (
                  <li key={item} className="hosp-roadmap__item hosp-roadmap__item--done">
                    <span className="hosp-roadmap__icon" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                        <circle cx="9" cy="9" r="7.5" stroke="currentColor" />
                        <path d="M6 9.2 8.1 11.3 12.2 7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="hosp-roadmap__col">
              <h3 className="hosp-roadmap__heading">
                <span className="mkt-badge">В планах / ТРЕБУЕТ ПРОВЕРКИ</span>
              </h3>
              <ul className="hosp-roadmap__list">
                {ROADMAP_PLANNED.map((item) => (
                  <li key={item} className="hosp-roadmap__item hosp-roadmap__item--planned">
                    <span className="hosp-roadmap__icon" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                        <circle cx="9" cy="9" r="7.5" stroke="currentColor" />
                        <circle cx="9" cy="9" r="1.5" fill="currentColor" />
                      </svg>
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="mkt-section hosp-cta" aria-labelledby="hosp-cta-title">
        <div className="mkt-container hosp-cta__inner">
          <div className="hosp-cta__text">
            <p className="mkt-kicker">Следующий шаг</p>
            <h2 id="hosp-cta-title" className="mkt-title">Обсудить пилот для вашей организации</h2>
            <p className="mkt-lead">
              ПрактикУМ — учебная симуляция, разворачиваемая в локальном контуре. Если вы хотите обсудить пилот
              или задать вопрос по развёртыванию, напишите через GitHub Issues проекта.
            </p>
            <p className="hosp-cta__contact" role="note">
              Официальные контакты организации — ТРЕБУЕТ ПРОВЕРКИ.
            </p>
          </div>
          <div className="hosp-cta__actions">
            <a
              href={GITHUB_ISSUES_URL}
              className="mkt-btn mkt-btn--primary mkt-btn--lg"
              target="_blank"
              rel="noopener noreferrer"
            >
              Обсудить пилот
              <span className="hosp-ext" aria-hidden="true">↗</span>
            </a>
            <Link to="/cases" className="mkt-btn mkt-btn--secondary mkt-btn--lg">
              Открыть демо
            </Link>
            <Link to="/" className="mkt-btn mkt-btn--quiet mkt-btn--lg">
              На главную
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
