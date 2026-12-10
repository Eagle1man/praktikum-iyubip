import { Link } from "react-router-dom";
import "./Compare.css";

type MatrixRow = {
  product: string;
  focus: string;
  strength: string;
  difference: string;
  isOurs?: boolean;
  note?: string;
};

const MATRIX: MatrixRow[] = [
  {
    product: "Яндекс Медицина",
    note: "med.ya.ru",
    focus: "Цифровые сервисы и ИИ для здравоохранения",
    strength:
      "RAG с цитатами, медицинские калькуляторы, голосовой протокол, SaaS/On-Prem, ориентация на 152-ФЗ",
    difference:
      "Клинический инструмент для врачей и клиник, а не учебная симуляция практических действий студента.",
  },
  {
    product: "SberMed AI",
    note: "sbermed.ai",
    focus: "Клинический ИИ (лучевая диагностика, ассистенты)",
    strength:
      "Продукты для клиники (КТ, маммография, рентген), MDDC-интегратор, On-Prem, ISO 13485",
    difference:
      "Фокус на диагностике и клиническом контуре; не платформа для отработки навыков и учебного разбора кейса.",
  },
  {
    product: "Body Interact",
    focus: "Виртуальные пациенты для медобразования",
    strength: "Готовые сценарии, интерактивность, международная практика",
    difference:
      "Зарубежный коммерческий продукт (английский язык, облако/десктоп); слабая привязка к российской программе колледжа.",
  },
  {
    product: "SimX",
    focus: "VR/экранная симуляция клинических сценариев",
    strength: "Погружение, командные сценарии",
    difference:
      "Дорогая VR-инфраструктура и сложность локального развёртывания; не про учебный контур колледжа.",
  },
  {
    product: "Laerdal",
    focus: "Манекены и симуляционное оборудование",
    strength: "Физическая реалистичность, признанная школа",
    difference:
      "Оборудование и помещения; не ИИ-разбор диалога и документации, дорого масштабировать.",
  },
  {
    product: "RUМЕДИУС",
    focus: "Российские образовательные тренажёры",
    strength: "Русский язык, российский контекст",
    difference:
      "Публичных подтверждённых данных по функциям и кейсам мало; конкретные возможности требуют проверки у вендора.",
  },
  {
    product: "Osmosis",
    focus: "Образовательный контент (видео, карточки)",
    strength: "Качественный контент, удобство повторения",
    difference:
      "Пассивное обучение: нет сессии с пациентом, действий и оценки по чек-листу.",
  },
  {
    product: "ПрактикУМ",
    isOurs: true,
    focus: "Учебный симулятор практики для медколледжа",
    strength:
      "Локально/офлайн, русский UI, привязка к программе колледжа, преподаватель в контуре (human-in-the-loop)",
    difference:
      "Учебный контур: кейс → действия → черновик разбора. Синтетические данные, без диагностики и назначений.",
  },
];

const POSITIONING = [
  {
    title: "Локально и офлайн",
    text: "Работает на ноутбуке или локальном сервере внутри колледжа. Внешние AI API не требуются; данные учебных сессий не уходят в облако. Это ограничение по развёртыванию, а не claim о качестве модели.",
  },
  {
    title: "Экспертиза ИУБИП",
    text: "Кейсы и чек-листы предполагают разработку вместе с методистами и практикующими специалистами колледжа, под конкретную программу и площадки практики. Это ориентир, а не уже завершённая экспертиза.",
  },
  {
    title: "Поддержка в Ростове-на-Дону",
    text: "Команда и заказчик находятся в одном городе: проще согласовывать пилот, собирать обратную связь и поддерживать установку на месте. Не означает промышленную поддержку 24/7.",
  },
];

const WE_LOSE = [
  {
    title: "Нет собственной библиотеки сценариев",
    text: "У продуктов вроде Body Interact — сотни готовых сценариев. У ПрактикУМ сейчас 3 учебных кейса-каркаса; полноценная библиотека требует методической работы.",
  },
  {
    title: "Нет клинической валидации",
    text: "Кейсы и оценки не проходили клиническую экспертизу и не подтверждены исследованиями. Перед учебным использованием нужен пилот и ревью специалистов.",
  },
  {
    title: "Реальные AI-модели ещё не подключены",
    text: "В текущем контуре ответы и разбор формируются детерминированным mock-движком. Интеграция локальных моделей (Ollama/llama.cpp и др.) запланирована, но не завершена.",
  },
  {
    title: "Нет промышленной эксплуатации и поддержки 24/7",
    text: "Нет LMS/SSO, мониторинга, SLA и выделенной службы поддержки. Это учебный MVP, а не промышленная платформа.",
  },
];

const WE_DO_NOT_CLAIM = [
  "Не медицинское изделие и не система поддержки принятия врачебных решений.",
  "Не ставит диагнозы и не назначает лечение; не используется для реальных пациентов.",
  "Не заменяет преподавателя: итоговую оценку и решение принимает человек.",
  "Не заявляем превосходство в клинической диагностике, радиологии или назначениях — это другая задача и другой класс продуктов.",
];

export default function Compare() {
  return (
    <div className="page compare-page">
      <header className="compare-hero">
        <div className="compare-hero__main">
          <p className="kicker">ПОЗИЦИОНИРОВАНИЕ</p>
          <h1 className="compare-hero__title">Сравнение с другими решениями</h1>
          <p className="compare-hero__lead">
            Мы не заявляем превосходство в диагностике или клинических задачах.
            Ниже — сравнение по фокусу и условиям применения: для какой задачи
            какой инструмент подходит.
          </p>
        </div>
        <div className="compare-hero__meta" aria-label="Источник данных">
          <span className="compare-hero__meta-label">данные</span>
          <span className="compare-hero__meta-value">
            публичные описания продуктов
          </span>
        </div>
      </header>

      <section className="section" aria-labelledby="matrix-title">
        <div className="section__header">
          <p className="kicker">Матрица</p>
          <h2 id="matrix-title">Фокус и условия применения</h2>
          <p className="section__lead">
            Строки — продукты из публичного обзора. Колонка «Где мы отличаемся»
            описывает разницу задачи, а не оценку качества.
          </p>
        </div>

        <div className="compare-matrix-wrap">
          <table className="compare-matrix">
            <caption className="sr-only">
              Сравнение ПрактикУМ с другими решениями по фокусу, сильной стороне
              и отличиям
            </caption>
            <thead>
              <tr>
                <th scope="col" className="compare-matrix__col-product">
                  Продукт
                </th>
                <th scope="col">Фокус</th>
                <th scope="col">Сильная сторона</th>
                <th scope="col">Где мы отличаемся</th>
              </tr>
            </thead>
            <tbody>
              {MATRIX.map((row) => (
                <tr
                  key={row.product}
                  className={row.isOurs ? "compare-matrix__row--ours" : undefined}
                >
                  <th scope="row" className="compare-matrix__product" data-label="Продукт">
                    <span className="compare-matrix__product-name">
                      {row.product}
                      {row.isOurs ? (
                        <span className="compare-matrix__ours-tag">это мы</span>
                      ) : null}
                    </span>
                    {row.note ? (
                      <span className="compare-matrix__product-note">{row.note}</span>
                    ) : null}
                  </th>
                  <td data-label="Фокус">{row.focus}</td>
                  <td data-label="Сильная сторона">{row.strength}</td>
                  <td data-label="Где мы отличаемся">{row.difference}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="compare-matrix__footnote">
          Источники: публичные страницы продуктов и обзор{" "}
          <span className="mono">docs/COMPETITORS.md</span>. Данные могут
          меняться; перед внешним использованием требуется проверка.
        </p>
      </section>

      <section className="section" aria-labelledby="positioning-title">
        <div className="section__header">
          <p className="kicker">Позиционирование</p>
          <h2 id="positioning-title">Наше позиционирование</h2>
          <p className="section__lead">
            Не масштаб и не «лучше всех», а конкретный фокус: учебная практика в
            контуре колледжа.
          </p>
        </div>
        <div className="compare-cards">
          {POSITIONING.map((item) => (
            <article key={item.title} className="compare-card">
              <h3 className="compare-card__title">{item.title}</h3>
              <p className="compare-card__text">{item.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="section" aria-labelledby="lose-title">
        <div className="section__header">
          <p className="kicker">Ограничения</p>
          <h2 id="lose-title">Где мы честно проигрываем</h2>
          <p className="section__lead">
            Эти пункты — не оправдания, а границы текущего состояния проекта.
          </p>
        </div>
        <div className="compare-lose">
          <ul className="compare-lose__list">
            {WE_LOSE.map((item) => (
              <li key={item.title} className="compare-lose__item">
                <span className="compare-lose__marker" aria-hidden="true" />
                <div className="compare-lose__body">
                  <p className="compare-lose__title">{item.title}</p>
                  <p className="compare-lose__text">{item.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section" aria-labelledby="no-claim-title">
        <div className="section__header">
          <p className="kicker">Границы</p>
          <h2 id="no-claim-title">Чего мы не заявляем</h2>
        </div>
        <div className="compare-claims">
          <ul className="compare-claims__list">
            {WE_DO_NOT_CLAIM.map((item) => (
              <li key={item} className="compare-claims__item">
                <span className="compare-claims__mark" aria-hidden="true">
                  —
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="compare-outcome" aria-labelledby="outcome-title">
        <div className="compare-outcome__inner">
          <p className="kicker">Итог</p>
          <h2 id="outcome-title" className="compare-outcome__title">
            Выбор — не «кто лучше», а «для какой задачи».
          </h2>
          <p className="compare-outcome__text">
            Если нужна клиническая диагностика, лучевая ИИ-система или VR-центр —
            это другие инструменты. Если нужен локальный учебный контур для
            отработки практических действий и разбора с преподавателем — для этого
            собирается ПрактикУМ.
          </p>
          <div className="compare-outcome__actions">
            <Link to="/cases" className="btn btn--primary">
              Перейти к кейсам
            </Link>
            <Link to="/explain" className="btn btn--secondary">
              Как устроена платформа
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
