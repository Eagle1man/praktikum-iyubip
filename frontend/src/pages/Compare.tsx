import { Link } from "react-router-dom";

const COMPETITORS = [
  {
    name: "Яндекс Медицина",
    field: "Цифровые сервисы здоровья",
    them:
      "Потребительские онлайн-сервисы и телемедицинские консультации; ИИ-помощники в цифровых продуктах здравоохранения.",
    us:
      "Учебный симулятор практических действий студента колледжа: виртуальный пациент, действия, черновик разбора.",
  },
  {
    name: "SberMed AI",
    field: "Клинический ИИ",
    them:
      "Клинические ИИ-сервисы для диагностики и поддержки врача в реальном контуре здравоохранения.",
    us:
      "Не диагностирует и не назначает лечение. Тренирует студента и готовит черновик разбора для преподавателя.",
  },
  {
    name: "Body Interact",
    field: "Виртуальные пациенты",
    them:
      "Интерактивные виртуальные пациенты для обучения с собственным контентом и коммерческой лицензией.",
    us:
      "Локальная установка, русский язык, содержание под Медицинский колледж ИУБИП, контроль преподавателя.",
  },
  {
    name: "SimX",
    field: "Медицинская симуляция / VR",
    them:
      "VR- и экранные клинические сценарии для медицинского образования и командных тренировок.",
    us:
      "Без VR: браузерный интерфейс, текст, локальные модели и работа в классе без интернета.",
  },
  {
    name: "RUМЕДИУС",
    field: "Медицинские тренажёры РФ",
    them:
      "Российские образовательные и симуляционные решения; конкретные функции требуют проверки у вендора.",
    us:
      "Открытое локальное ядро, прозрачная архитектура и адаптация под учебный контур колледжа.",
  },
];

const CRITERIA = [
  {
    criterion: "Где работают данные",
    them: "Чаще облачные сервисы или подписка",
    us: "On-prem: локальный сервер или ноутбуки, без внешних AI API",
  },
  {
    criterion: "Работа без интернета",
    them: "Обычно требует подключения",
    us: "Да, офлайн-класс на локальных моделях",
  },
  {
    criterion: "Назначение",
    them: "Клиническая помощь, диагностика или общее медобразование",
    us: "Только учебный Campus MVP для колледжа ИУБИП",
  },
  {
    criterion: "Кто принимает итоговое решение",
    them: "Врач, сервис или экзаменационная комиссия",
    us: "Преподаватель: ИИ готовит черновик разбора",
  },
  {
    criterion: "Данные",
    them: "Зависит от продукта: бывают реальные пациентские данные",
    us: "Только синтетические учебные данные",
  },
  {
    criterion: "Русский язык",
    them: "Различается: от русскоязычных сервисов до англоязычных симуляторов",
    us: "Русский UI; качество русских ответов моделей проверяется отдельно",
  },
  {
    criterion: "Контроль и развёртывание",
    them: "Проприетарные платформы с лицензиями",
    us: "Локальное ядро под контролем колледжа, конфигурация через .env",
  },
];

export default function Compare() {
  return (
    <div className="page">
      <div className="page-header">
        <div>
          <p className="eyebrow">Позиционирование</p>
          <h1>Сравнение с конкурентами</h1>
          <p className="page-lead">
            «ПрактикУМ» — не замена врачу и не диагностический сервис. Это учебная
            платформа для практической подготовки в колледже: локально, по-русски,
            с преподавателем в контуре решения.
          </p>
        </div>
        <div className="header-actions">
          <Link to="/cases" className="btn btn-primary">
            Открыть демо
          </Link>
        </div>
      </div>

      <div className="notice notice-info">
        <strong>Честное замечание.</strong> Сравнение носит учебно-демонстрационный
        характер и основано на публичных описаниях продуктов. У конкурентов другие
        задачи и сильные стороны; конкретные функции и цены нужно проверять у
        вендоров. Мы не утверждаем, что кто-то «хуже».
      </div>

      <section className="section" aria-labelledby="who-title">
        <div className="section__header">
          <h2 id="who-title">Кто есть на рынке</h2>
        </div>
        <div className="table-wrapper">
          <table className="compare-table">
            <caption className="sr-only">
              Сравнение ПрактикУМ с продуктами рынка
            </caption>
            <thead>
              <tr>
                <th scope="col">Продукт</th>
                <th scope="col">Их подход</th>
                <th scope="col">ПрактикУМ</th>
              </tr>
            </thead>
            <tbody>
              {COMPETITORS.map((row) => (
                <tr key={row.name}>
                  <th scope="row">
                    <span className="compare-name">{row.name}</span>
                    <span className="compare-field">{row.field}</span>
                  </th>
                  <td>{row.them}</td>
                  <td>{row.us}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section" aria-labelledby="criteria-title">
        <div className="section__header">
          <h2 id="criteria-title">По каким критериям сравниваем</h2>
          <p className="section__lead">
            «Они» здесь — обобщение по рынку, а не конкретный вендор.
          </p>
        </div>
        <div className="table-wrapper">
          <table className="compare-table">
            <thead>
              <tr>
                <th scope="col">Критерий</th>
                <th scope="col">Они</th>
                <th scope="col">Мы</th>
              </tr>
            </thead>
            <tbody>
              {CRITERIA.map((row) => (
                <tr key={row.criterion}>
                  <th scope="row">{row.criterion}</th>
                  <td>{row.them}</td>
                  <td className="compare-us">{row.us}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section" aria-labelledby="why-title">
        <div className="section__header">
          <h2 id="why-title">Почему это имеет значение для колледжа</h2>
        </div>
        <div className="grid grid-3">
          <article className="card">
            <h3>Данные под контролем</h3>
            <p>
              Учебные диалоги не уходят в облако, а модели работают на своём
              оборудовании.
            </p>
          </article>
          <article className="card">
            <h3>Фокус на практике</h3>
            <p>
              Не чат «обо всём», а кейс с пациентом, действиями и разбором по
              критериям.
            </p>
          </article>
          <article className="card">
            <h3>Человек решает</h3>
            <p>
              ИИ готовит черновик; преподаватель проверяет, корректирует и
              утверждает.
            </p>
          </article>
        </div>
      </section>
    </div>
  );
}
