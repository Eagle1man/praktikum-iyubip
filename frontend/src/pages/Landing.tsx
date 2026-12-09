import { Link } from "react-router-dom";
import { APP_NAME, APP_SUBTITLE, SPECIALTIES } from "../constants";

const MODES = [
  {
    title: "Учиться",
    text: "Библиотека учебных кейсов, брифинг, цели обучения и теоретические подсказки без скрытых фактов.",
    badge: "Campus",
  },
  {
    title: "Практиковать",
    text: "Симуляция с виртуальным пациентом: диалог, действия в кабинете, витальные показатели и черновик разбора.",
    badge: "Campus",
  },
  {
    title: "Работать в больнице",
    text: "Будущий контур Clinic для клинических сценариев. Сейчас выключен: персональные данные пациентов в учебном контуре запрещены.",
    badge: "Clinic · выключено",
  },
];

const MODEL_HIGHLIGHTS = [
  {
    name: "MedGemma 2 26B",
    role: "Сервер on-prem",
    text: "Сложные диалоги пациента и подготовка черновика разбора.",
  },
  {
    name: "MedGemma 2 E4B",
    role: "Ноутбук / edge",
    text: "Лёгкая версия для офлайн-практики на слабом железе.",
  },
  {
    name: "Qwen-MedVL · QVAC VisionPsy2",
    role: "Vision, вспомогательно",
    text: "Предварительные ответы по учебным изображениям. Не диагноз.",
  },
  {
    name: "BGE-M3",
    role: "RAG",
    text: "Поиск по утверждённым учебным материалам на русском и английском.",
  },
  {
    name: "faster-whisper · Silero TTS",
    role: "Речь",
    text: "Распознавание речи студента и озвучка пациента. Опционально.",
  },
];

const WHY_LOCAL = [
  {
    title: "Данные не уходят в облако",
    text: "Учебные диалоги и материалы остаются в контуре колледжа. Только синтетические данные.",
  },
  {
    title: "Работа офлайн",
    text: "Класс может работать без интернета: модели и кейсы разворачиваются локально.",
  },
  {
    title: "On-prem",
    text: "Развёртывание на своём сервере или ноутбуках под контролем организации.",
  },
];

const COMPARE_PREVIEW = [
  {
    name: "Яндекс Медицина",
    them: "Онлайн-сервисы и консультации для пациентов.",
    us: "Учебная практика студента с виртуальным пациентом.",
  },
  {
    name: "SberMed AI",
    them: "Клинические ИИ-сервисы для реального контура диагностики.",
    us: "Не ставит диагнозы: тренирует и готовит черновик разбора.",
  },
  {
    name: "Body Interact / SimX",
    them: "Зарубежные симуляционные платформы с готовой библиотекой.",
    us: "Локальная русскоязычная платформа под Медицинский колледж ИУБИП.",
  },
  {
    name: "RUМЕДИУС",
    them: "Симуляционные и образовательные решения на рынке РФ.",
    us: "Открытое локальное ядро, контроль преподавателя, ИУБИП.",
  },
];

export default function Landing() {
  return (
    <div className="page landing">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero__content">
          <p className="eyebrow">Медицинский колледж ИУБИП · учебный контур Campus</p>
          <h1 id="hero-title" className="hero__title">
            {APP_NAME}
          </h1>
          <p className="hero__subtitle">{APP_SUBTITLE}</p>
          <p className="hero__lead">
            Виртуальные пациенты, практические действия и разбор. ИИ тренирует и
            готовит черновик, преподаватель проверяет и принимает решение.
          </p>
          <div className="hero__actions">
            <Link to="/cases" className="btn btn-primary btn-lg">
              Открыть демо
            </Link>
            <Link to="/cases" className="btn btn-secondary btn-lg">
              Библиотека кейсов
            </Link>
          </div>
          <p className="hero__meta">
            Локально · без облака · только синтетические данные
          </p>
        </div>
        <aside className="hero__panel" aria-label="Главный принцип">
          <p className="hero__panel-label">Главный принцип</p>
          <p className="hero__panel-quote">
            ИИ тренирует и готовит разбор. Преподаватель проверяет и принимает
            решение.
          </p>
          <ul className="hero__panel-list">
            <li>Не медицинское изделие</li>
            <li>Не заменяет специалиста</li>
            <li>Только учебные данные</li>
          </ul>
        </aside>
      </section>

      <section className="section" aria-labelledby="modes-title">
        <div className="section__header">
          <h2 id="modes-title">Три режима</h2>
          <p className="section__lead">
            Сейчас в MVP работают учебные сценарии. Клинический контур остаётся
            выключенным.
          </p>
        </div>
        <div className="grid grid-3">
          {MODES.map((mode) => (
            <article key={mode.title} className="card mode-card">
              <div className="mode-card__top">
                <h3>{mode.title}</h3>
                <span
                  className={`badge ${mode.badge.startsWith("Clinic") ? "badge-muted" : ""}`}
                >
                  {mode.badge}
                </span>
              </div>
              <p>{mode.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="section" aria-labelledby="models-title">
        <div className="section__header section__header--row">
          <div>
            <h2 id="models-title">Несколько локальных нейросетей</h2>
            <p className="section__lead">
              Один шлюз, разные модели под разные задачи. Список моделей можно
              посмотреть в реестре.
            </p>
          </div>
          <Link to="/models" className="btn btn-secondary">
            Реестр моделей
          </Link>
        </div>
        <div className="grid grid-model-highlights">
          {MODEL_HIGHLIGHTS.map((model) => (
            <article key={model.name} className="card model-highlight">
              <p className="model-highlight__role">{model.role}</p>
              <h3>{model.name}</h3>
              <p>{model.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="section" aria-labelledby="local-title">
        <div className="section__header">
          <h2 id="local-title">Почему локально</h2>
        </div>
        <div className="grid grid-3">
          {WHY_LOCAL.map((item) => (
            <article key={item.title} className="card why-card">
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="section" aria-labelledby="compare-title">
        <div className="section__header section__header--row">
          <div>
            <h2 id="compare-title">Сравнение с конкурентами</h2>
            <p className="section__lead">
              Коротко о позиционировании. Развёрнутая таблица — на отдельной странице.
            </p>
          </div>
          <Link to="/compare" className="btn btn-secondary">
            Развёрнутое сравнение
          </Link>
        </div>
        <div className="table-wrapper">
          <table className="compare-table">
            <caption className="sr-only">
              Сравнение ПрактикУМ с другими продуктами
            </caption>
            <thead>
              <tr>
                <th scope="col">Продукт</th>
                <th scope="col">Их фокус</th>
                <th scope="col">ПрактикУМ</th>
              </tr>
            </thead>
            <tbody>
              {COMPARE_PREVIEW.map((row) => (
                <tr key={row.name}>
                  <th scope="row">{row.name}</th>
                  <td>{row.them}</td>
                  <td>{row.us}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section" aria-labelledby="specialties-title">
        <div className="section__header">
          <h2 id="specialties-title">Специальности ИУБИП</h2>
          <p className="section__lead">
            Учебные кейсы готовятся под четыре направления колледжа.
          </p>
        </div>
        <ul className="specialty-list">
          {SPECIALTIES.map((specialty) => (
            <li key={specialty.code} className="specialty-item">
              <span className="specialty-item__code">{specialty.code}</span>
              <span className="specialty-item__title">{specialty.title}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="cta" aria-labelledby="cta-title">
        <div>
          <h2 id="cta-title">Попробуйте учебный сценарий</h2>
          <p>
            В демо-режиме всё работает без сервера. В полном режиме нужен запущенный
            backend.
          </p>
        </div>
        <div className="hero__actions">
          <Link to="/cases" className="btn btn-primary btn-lg">
            Открыть демо
          </Link>
          <Link to="/cases" className="btn btn-secondary btn-lg">
            Библиотека кейсов
          </Link>
        </div>
      </section>
    </div>
  );
}
