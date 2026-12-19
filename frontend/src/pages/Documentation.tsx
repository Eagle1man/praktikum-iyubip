import { useEffect, useMemo, useState } from "react";
import { getDocumentation } from "../api/client";
import type {
  DocumentationClass,
  DocumentationPayload,
  DocumentationSetting,
} from "../types";
import {
  Badge,
  Callout,
  Card,
  EmptyState,
  SectionHeader,
  Skeleton,
} from "../components/ui";
import "./Documentation.css";

const DEFAULT_DISCLAIMER =
  "Учебная симуляция. Не медицинское изделие. Не является медицинской рекомендацией. Все данные и выводы требуют проверки специалистом.";

const SETTING_LABELS: Record<DocumentationSetting | "all", string> = {
  all: "Все условия",
  inpatient: "Стационар",
  outpatient: "Амбулатория / ЭМК",
  preventive: "Диспансеризация",
  children: "Дети",
  emergency: "Скорая помощь",
  primary_care: "ФАП / первичное звено",
  statistics: "Статистика / отчётность",
};

const CLASS_LABELS: Record<DocumentationClass | "all", string> = {
  all: "Все классы",
  A: "Класс A",
  B: "Класс B",
  C: "Класс C",
};

const SETTING_OPTIONS: Array<DocumentationSetting | "all"> = [
  "all",
  "inpatient",
  "outpatient",
  "preventive",
  "children",
  "emergency",
  "primary_care",
  "statistics",
];

const CLASS_OPTIONS: Array<DocumentationClass | "all"> = ["all", "A", "B", "C"];

function settingLabel(setting: DocumentationSetting): string {
  return SETTING_LABELS[setting] ?? setting;
}

function classTone(cls: DocumentationClass): "accent" | "info" | "muted" {
  if (cls === "A") return "accent";
  if (cls === "B") return "info";
  return "muted";
}

function decisionTone(decision: string): "accent" | "info" | "neutral" {
  if (decision === "code") return "accent";
  if (decision === "model") return "info";
  return "neutral";
}

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

export default function Documentation() {
  const [data, setData] = useState<DocumentationPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [query, setQuery] = useState("");
  const [settingFilter, setSettingFilter] = useState<DocumentationSetting | "all">("all");
  const [classFilter, setClassFilter] = useState<DocumentationClass | "all">("all");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const payload = await getDocumentation();
        if (!cancelled) setData(payload);
      } catch (reason) {
        if (!cancelled) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Не удалось загрузить модуль документации.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const overview = data?.overview ?? null;
  const forms = data?.forms ?? [];

  const filteredForms = useMemo(() => {
    const q = normalize(query);
    return forms.filter((form) => {
      if (settingFilter !== "all" && form.setting !== settingFilter) return false;
      if (classFilter !== "all" && form.document_class !== classFilter) return false;
      if (q) {
        const hay = `${form.code} ${form.title}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [forms, query, settingFilter, classFilter]);

  const hasActiveFilters = query.trim() !== "" || settingFilter !== "all" || classFilter !== "all";

  function resetFilters() {
    setQuery("");
    setSettingFilter("all");
    setClassFilter("all");
  }

  function toggleForm(id: string) {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  const disclaimer = overview?.meta.disclaimer ?? DEFAULT_DISCLAIMER;

  return (
    <div className="doc-page">
      <header className="doc-hero">
        <div className="doc-hero__main">
          <p className="kicker doc-hero__eyebrow">СЛОЙ 5 · УЧЕБНЫЙ МОДУЛЬ</p>
          <h1 className="doc-hero__title">
            {overview?.meta.title ?? "Автоматизация медицинской документации"}
          </h1>
          <p className="doc-hero__lead">
            {overview?.meta.subtitle ??
              "Как одна учебная клиническая запись превращается в комплект форм — и где граница между кодом, моделью и человеком."}
          </p>
          <p className="doc-hero__note">
            <span className="doc-hero__note-dot" aria-hidden="true" />
            <span>Учебная симуляция · Не медицинское изделие · ТРЕБУЕТ ПРОВЕРКИ</span>
          </p>
        </div>
        <div className="doc-hero__meta" aria-label="Статус модуля">
          <span className="doc-hero__meta-label">режим</span>
          <span className="doc-hero__meta-value">учебный контур</span>
          <span className="doc-hero__meta-sub">локальные данные / API</span>
        </div>
      </header>

      <Callout tone="warning" title="Дисклеймер">
        <p className="doc-callout__text">{disclaimer}</p>
        {overview?.meta.source_note ? (
          <p className="doc-callout__source">{overview.meta.source_note}</p>
        ) : null}
      </Callout>

      {loading && (
        <div className="doc-loading" role="status" aria-live="polite" aria-label="Загрузка модуля">
          <div className="doc-loading__hero">
            <Skeleton lines={1} height={12} width="28%" />
            <Skeleton lines={1} height={34} width="62%" />
            <Skeleton lines={2} height={14} />
          </div>
          <div className="doc-loading__grid">
            {Array.from({ length: 3 }).map((_, i) => (
              <div className="doc-skeleton-card" key={i}>
                <Skeleton lines={1} height={12} width="30%" />
                <Skeleton lines={1} height={20} width="60%" />
                <Skeleton lines={3} height={12} />
              </div>
            ))}
          </div>
          <span className="sr-only">Загрузка данных модуля документации</span>
        </div>
      )}

      {!loading && error && (
        <Callout tone="danger" title="Не удалось загрузить модуль">
          <p className="doc-callout__text">{error}</p>
          <p className="doc-callout__source">
            Проверьте, что backend запущен и endpoint <span className="mono">/api/documentation</span> доступен.
          </p>
          <button
            type="button"
            className="btn btn--secondary doc-retry"
            onClick={() => setReloadKey((k) => k + 1)}
          >
            Повторить
          </button>
        </Callout>
      )}
      {!loading && !error && overview && (
        <>
          {overview.classes.length > 0 && (
            <section className="doc-section" aria-labelledby="doc-classes-title">
              <SectionHeader
                eyebrow="Обзор"
                title="Классы документов"
                lead="Три класса показывают, где автоматизация даёт наибольший эффект и где человек остаётся обязательным звеном."
                id="doc-classes-title"
              />
              <div className="doc-classes">
                {overview.classes.map((item) => (
                  <Card as="article" key={item.id} className="doc-class-card" padded>
                    <div className="doc-class-card__head">
                      <span className="doc-class-card__id mono">Класс {item.id}</span>
                      <Badge tone={classTone(item.id)} variant="soft" mono>
                        {item.id}
                      </Badge>
                    </div>
                    <h3 className="doc-class-card__title">{item.title}</h3>
                    <p className="doc-class-card__summary">{item.summary}</p>
                    <p className="doc-class-card__meta">
                      <span className="doc-class-card__meta-label">Автоматизация</span>
                      <span className="doc-class-card__meta-value">{item.automation}</span>
                    </p>
                    {item.examples.length > 0 && (
                      <div className="doc-class-card__examples" aria-label="Примеры">
                        {item.examples.map((ex) => (
                          <span className="doc-pill mono" key={ex}>
                            {ex}
                          </span>
                        ))}
                      </div>
                    )}
                  </Card>
                ))}
              </div>
            </section>
          )}

          {overview.layers.length > 0 && (
            <section className="doc-section" aria-labelledby="doc-layers-title">
              <SectionHeader
                eyebrow="Архитектура"
                title="Пять слоёв контура"
                lead="От захвата данных до проверки человеком: каждый слой решает свою задачу и имеет границы ответственности."
                id="doc-layers-title"
              />
              <ol className="doc-layers">
                {overview.layers.map((layer) => (
                  <li className="doc-layer" key={layer.n}>
                    <div className="doc-layer__marker" aria-hidden="true">
                      <span className="doc-layer__num mono">{layer.n}</span>
                    </div>
                    <div className="doc-layer__body">
                      <div className="doc-layer__top">
                        <h3 className="doc-layer__title">{layer.title}</h3>
                        {layer.requires_verification && (
                          <span className="doc-verify-tag">ТРЕБУЕТ ПРОВЕРКИ</span>
                        )}
                      </div>
                      <p className="doc-layer__summary">{layer.summary}</p>
                      {layer.points.length > 0 && (
                        <ul className="doc-layer__points">
                          {layer.points.map((point, idx) => (
                            <li key={idx}>{point}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {overview.code_vs_model.length > 0 && (
            <section className="doc-section" aria-labelledby="doc-code-model-title">
              <SectionHeader
                eyebrow="Принцип"
                title="Код vs модель"
                lead="Детерминированный код — там, где нужны воспроизводимость и правила. Модель — там, где нужен язык и вариативность. Гибрид — под контролем человека."
                id="doc-code-model-title"
              />
              <div className="doc-table-wrap" tabIndex={0} role="region" aria-label="Таблица: код или модель" aria-describedby="doc-code-model-note">
                <table className="doc-table doc-table--code-model">
                  <caption className="sr-only">Сравнение задач: код, модель или гибрид</caption>
                  <thead>
                    <tr>
                      <th scope="col">Задача</th>
                      <th scope="col">Решение</th>
                      <th scope="col">Почему</th>
                      <th scope="col">Детали</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.code_vs_model.map((item, idx) => (
                      <tr key={`${item.task}-${idx}`}>
                        <th scope="row" className="doc-table__task">{item.task}</th>
                        <td data-label="Решение">
                          <Badge tone={decisionTone(item.decision)} variant="soft">
                            {item.decision_label}
                          </Badge>
                        </td>
                        <td data-label="Почему">{item.reason}</td>
                        <td data-label="Детали" className="doc-table__detail">{item.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="doc-footnote" id="doc-code-model-note">
                Решение «модель» не означает автономное клиническое действие: результат требует проверки человеком.
              </p>
            </section>
          )}

          {overview.stack.length > 0 && (
            <section className="doc-section" aria-labelledby="doc-stack-title">
              <SectionHeader
                eyebrow="Стек (кандидаты)"
                title="Компоненты контура"
                lead="Перечислены кандидаты из учебного конспекта. Ничто из списка не подключено к продукту и не является установленной зависимостью."
                id="doc-stack-title"
              />
            <div className="doc-stack-notice" role="note">
              <span className="doc-stack-notice__dot" aria-hidden="true" />
              <p>
                <strong>Важно:</strong> все компоненты ниже — <span className="mono">кандидаты</span>, статус подключения —
                <span className="mono"> не подключено</span>. Лицензии и метрики требуют проверки по первоисточникам.
              </p>
            </div>
            <div className="doc-stack-grid">
              {overview.stack.map((item, idx) => (
                <Card as="article" key={`${item.name}-${idx}`} className="doc-stack-card" padded>
                  <div className="doc-stack-card__top">
                    <div className="doc-stack-card__badges">
                      <Badge tone="neutral" variant="outline" mono>
                        {item.category}
                      </Badge>
                      <Badge tone="muted" variant="soft">
                        {item.tier}
                      </Badge>
                    </div>
                    <div className="doc-stack-card__status">
                      <Badge tone="muted" variant="outline">
                        кандидат
                      </Badge>
                      <Badge tone="muted" variant="soft">
                        не подключено
                      </Badge>
                    </div>
                  </div>
                  <h3 className="doc-stack-card__name">{item.name}</h3>
                  <p className="doc-stack-card__role">{item.role}</p>
                  <dl className="doc-stack-card__meta">
                    <div className="doc-stack-card__meta-row">
                      <dt>Размер / ресурс</dt>
                      <dd className="mono">{item.size}</dd>
                    </div>
                    <div className="doc-stack-card__meta-row">
                      <dt>Лицензия</dt>
                      <dd>{item.license_status}</dd>
                    </div>
                  </dl>
                  <p className="doc-stack-card__note">{item.note}</p>
                </Card>
              ))}
            </div>
          </section>
          )}

          {overview.profiles.length > 0 && (
          <section className="doc-section" aria-labelledby="doc-profiles-title">
            <SectionHeader
              eyebrow="Оборудование"
              title="Профили развёртывания"
              lead="Три уровня — от минимального рабочего места до расширенного контура. Реальная применимость зависит от проверенного состава ПО и нагрузки."
              id="doc-profiles-title"
            />
            <div className="doc-profiles">
              {overview.profiles.map((profile) => (
                <Card as="article" key={profile.id} className="doc-profile-card" padded>
                  <div className="doc-profile-card__head">
                    <span className="doc-profile-card__id mono">{profile.id}</span>
                    <Badge tone={profile.id === "minimum" ? "muted" : profile.id === "standard" ? "info" : "accent"} variant="soft">
                      {profile.title}
                    </Badge>
                  </div>
                  <h3 className="doc-profile-card__title">{profile.title}</h3>
                  <p className="doc-profile-card__hardware">
                    <span className="doc-profile-card__label">Оборудование</span>
                    <span>{profile.hardware}</span>
                  </p>
                  <div className="doc-profile-card__works">
                    <p className="doc-profile-card__label">Что реально работает</p>
                    <ul className="doc-bullet-list">
                      {profile.works.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <p className="doc-profile-card__audience">
                    <span className="doc-profile-card__label">Кому подходит</span>
                    <span>{profile.audience}</span>
                  </p>
                </Card>
              ))}
            </div>
          </section>
          )}

          {overview.priorities.length > 0 && (
          <section className="doc-section" aria-labelledby="doc-priorities-title">
            <SectionHeader
              eyebrow="Планирование"
              title="Приоритеты документов (1–10)"
              lead="Порядок внедрения по соотношению пользы и сложности. Приоритеты учебные и требуют валидации на реальном процессе."
              id="doc-priorities-title"
            />
            <div className="doc-table-wrap" tabIndex={0} role="region" aria-label="Таблица приоритетов документов">
              <table className="doc-table doc-table--priorities">
                <caption className="sr-only">Приоритеты внедрения документов</caption>
                <thead>
                  <tr>
                    <th scope="col" className="doc-table__rank-col">№</th>
                    <th scope="col">Документ</th>
                    <th scope="col">Почему в таком порядке</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.priorities.map((item) => (
                    <tr key={item.rank}>
                      <td data-label="№" className="doc-table__rank">
                        <span className="doc-rank mono">{item.rank}</span>
                      </td>
                      <th scope="row" data-label="Документ" className="doc-table__task">
                        {item.document}
                      </th>
                      <td data-label="Почему">{item.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          )}

          {overview.roadmap.length > 0 && (
          <section className="doc-section" aria-labelledby="doc-roadmap-title">
            <SectionHeader
              eyebrow="Дорожная карта"
              title="Пять этапов внедрения"
              lead="Последовательность от пилота до масштабирования. Сроки и состав работ — ориентир, требующий проверки."
              id="doc-roadmap-title"
            />
            <div className="doc-roadmap">
              {overview.roadmap.map((stage, idx) => (
                <article className="doc-roadmap__stage" key={`${stage.stage}-${idx}`}>
                  <div className="doc-roadmap__rail" aria-hidden="true">
                    <span className="doc-roadmap__dot" />
                    {idx < overview.roadmap.length - 1 && <span className="doc-roadmap__line" />}
                  </div>
                  <div className="doc-roadmap__content">
                    <div className="doc-roadmap__head">
                      <p className="doc-roadmap__stage-label mono">{stage.stage}</p>
                      {stage.requires_verification && (
                        <span className="doc-verify-tag">ТРЕБУЕТ ПРОВЕРКИ</span>
                      )}
                    </div>
                    <h3 className="doc-roadmap__title">{stage.title}</h3>
                    <ul className="doc-bullet-list">
                      {stage.items.map((item, itemIdx) => (
                        <li key={itemIdx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </article>
              ))}
            </div>
          </section>
          )}

          {overview.roles.length > 0 && (
          <section className="doc-section" aria-labelledby="doc-roles-title">
            <SectionHeader
              eyebrow="Роли"
              title="Кому и что даёт модуль"
              lead="Пять ролей, для которых автоматизация документации снимает рутину, но не заменяет профессиональное решение."
              id="doc-roles-title"
            />
            <div className="doc-roles">
              {overview.roles.map((role) => (
                <Card as="article" key={role.id} className="doc-role-card" padded>
                  <div className="doc-role-card__head">
                    <span className="doc-role-card__id mono">{role.id}</span>
                  </div>
                  <h3 className="doc-role-card__title">{role.role}</h3>
                  <ul className="doc-bullet-list">
                    {role.points.map((point, idx) => (
                      <li key={idx}>{point}</li>
                    ))}
                  </ul>
                </Card>
              ))}
            </div>
          </section>
          )}

          {overview.risks.length > 0 && (
          <section className="doc-section" aria-labelledby="doc-risks-title">
            <SectionHeader
              eyebrow="Риски"
              title="Риски и меры снижения"
              lead="Каждый риск требует контроля на уровне процесса, а не только на уровне технологии."
              id="doc-risks-title"
            />
            <div className="doc-risks">
              {overview.risks.map((item, idx) => (
                <article className="doc-risk-card" key={idx}>
                  <div className="doc-risk-card__head">
                    <span className="doc-risk-card__index mono">{String(idx + 1).padStart(2, "0")}</span>
                    <h3 className="doc-risk-card__title">{item.risk}</h3>
                  </div>
                  <div className="doc-risk-card__body">
                    <div className="doc-risk-card__block">
                      <p className="doc-risk-card__label">Суть</p>
                      <p className="doc-risk-card__text">{item.essence}</p>
                    </div>
                    <div className="doc-risk-card__block">
                      <p className="doc-risk-card__label">Снижение</p>
                      <p className="doc-risk-card__text">{item.mitigation}</p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
          )}

          {(overview.metrics.source_claims.length > 0 || overview.metrics.recommended.length > 0) && (
          <section className="doc-section" aria-labelledby="doc-metrics-title">
            <SectionHeader
              eyebrow="Метрики"
              title="Как измерять эффект"
              lead="Заявленные в конспекте значения отделены от рекомендуемых метрик для замера «до/после»."
              id="doc-metrics-title"
            />
            <div className="doc-metrics">
              {overview.metrics.source_claims.length > 0 && (
                <Card as="div" className="doc-metrics__block" padded>
                  <div className="doc-metrics__block-head">
                    <h3 className="doc-metrics__title">Заявления из конспекта</h3>
                    <Badge tone="muted" variant="soft">ТРЕБУЕТ ПРОВЕРКИ</Badge>
                  </div>
                  <p className="doc-metrics__hint">
                    Значения ниже приведены по входному учебному конспекту. Это не подтверждённые результаты пилота.
                  </p>
                  <ul className="doc-claims">
                    {overview.metrics.source_claims.map((claim, idx) => (
                      <li className="doc-claim" key={idx}>
                        <div className="doc-claim__main">
                          <span className="doc-claim__label">{claim.label}</span>
                          <span className="doc-claim__value mono">{claim.value}</span>
                        </div>
                        <p className="doc-claim__note">
                          <span className="doc-claim__note-tag">ТРЕБУЕТ ПРОВЕРКИ</span>
                          <span>{claim.note}</span>
                        </p>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}

              {overview.metrics.recommended.length > 0 && (
                <Card as="div" className="doc-metrics__block" padded>
                  <div className="doc-metrics__block-head">
                    <h3 className="doc-metrics__title">Рекомендуемые метрики «до/после»</h3>
                    <Badge tone="info" variant="soft">для пилота</Badge>
                  </div>
                  <p className="doc-metrics__hint">
                    Набор для собственного замера эффекта до внедрения и после. Конкретные пороги задаёт команда внедрения.
                  </p>
                  <ul className="doc-recommended">
                    {overview.metrics.recommended.map((item, idx) => (
                      <li className="doc-recommended__item" key={idx}>
                        <span className="doc-recommended__marker" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>
          </section>
          )}
          {overview.faq.length > 0 && (
            <section className="doc-section" aria-labelledby="doc-faq-title">
              <SectionHeader
                eyebrow="Вопросы"
                title="Частые вопросы"
                lead="Короткие ответы о границах модуля, ответственности и проверке данных."
                id="doc-faq-title"
              />
              <div className="doc-faq">
                {overview.faq.map((item, idx) => (
                  <details className="doc-faq__item" key={idx}>
                    <summary className="doc-faq__question">
                      <span className="doc-faq__question-text">{item.question}</span>
                      <span className="doc-faq__chevron" aria-hidden="true">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                          <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </span>
                    </summary>
                    <div className="doc-faq__answer">
                      <p>{item.answer}</p>
                    </div>
                  </details>
                ))}
              </div>
            </section>
          )}

          {(overview.pipeline.record.length > 0 || overview.pipeline.forms.length > 0) && (
            <section className="doc-section" aria-labelledby="doc-pipeline-title">
              <SectionHeader
                eyebrow="Демонстрационный конвейер"
                title="Одна запись → комплект форм"
                lead="Учебный пример: одна условная запись события питает несколько документов. Значения условные."
                id="doc-pipeline-title"
              />
              <div className="doc-pipeline">
                <div className="doc-pipeline__source">
                  <div className="doc-pipeline__source-head">
                    <p className="doc-pipeline__label">{overview.pipeline.label}</p>
                    <Badge tone="accent" variant="soft">источник</Badge>
                  </div>
                  <p className="doc-pipeline__note">{overview.pipeline.note}</p>
                  {overview.pipeline.record.length > 0 && (
                    <dl className="doc-pipeline__record">
                      {overview.pipeline.record.map((field, idx) => (
                        <div className="doc-pipeline__record-row" key={idx}>
                          <dt>{field.name}</dt>
                          <dd>{field.value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>

                <div className="doc-pipeline__arrow" aria-hidden="true">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
                    <path d="M5 12h14m-6-5 5 5-5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span className="doc-pipeline__arrow-label mono">{overview.pipeline.forms.length} форм</span>
                </div>

                <div className="doc-pipeline__forms" aria-label="Формы, заполняемые из записи">
                  {overview.pipeline.forms.map((form, idx) => (
                    <article className="doc-pipeline__form" key={`${form.code}-${idx}`}>
                      <div className="doc-pipeline__form-head">
                        <span className="doc-pipeline__form-code mono">{form.code}</span>
                        <h3 className="doc-pipeline__form-title">{form.title}</h3>
                      </div>
                      <div className="doc-pipeline__form-fields">
                        <p className="doc-pipeline__form-fields-label">Поля из записи</p>
                        {form.fields.length > 0 ? (
                          <ul className="doc-pipeline__field-list">
                            {form.fields.map((field, fieldIdx) => (
                              <li key={fieldIdx} className="doc-pipeline__field-pill">
                                {field}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="doc-form-card__no-sections">Поля не указаны.</p>
                        )}
                      </div>
                      <p className="doc-pipeline__form-note">{form.note}</p>
                    </article>
                  ))}
                </div>
              </div>
            </section>
          )}
        </>
      )}
      {!loading && !error && data && (
        <section className="doc-section doc-section--catalog" aria-labelledby="doc-catalog-title">
          <SectionHeader
            eyebrow="Каталог форм"
            title="Формы и документы"
            lead="Учебный каталог: где форма применяется, как её можно собирать из данных и что остаётся человеку."
            id="doc-catalog-title"
          />

          <div className="doc-catalog-controls">
            <div className="doc-catalog-controls__search">
              <label className="doc-field-label" htmlFor="doc-form-search">
                Поиск по названию или коду
              </label>
              <div className="doc-search">
                <span className="doc-search__icon" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                    <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.5" />
                    <path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </span>
                <input
                  id="doc-form-search"
                  type="search"
                  className="doc-search__input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Например: 003/у или карта стационарного"
                  aria-label="Поиск формы по названию или коду"
                  autoComplete="off"
                  spellCheck={false}
                />
                {query !== "" && (
                  <button
                    type="button"
                    className="doc-search__clear"
                    onClick={() => setQuery("")}
                    aria-label="Очистить поиск"
                  >
                    <span aria-hidden="true">×</span>
                  </button>
                )}
              </div>
            </div>

            <div className="doc-catalog-controls__filter">
              <label className="doc-field-label" htmlFor="doc-setting-filter">
                Условия применения
              </label>
              <div className="doc-select-wrap">
                <select
                  id="doc-setting-filter"
                  className="doc-select"
                  value={settingFilter}
                  onChange={(e) => setSettingFilter(e.target.value as DocumentationSetting | "all")}
                >
                  {SETTING_OPTIONS.map((value) => (
                    <option key={value} value={value}>
                      {SETTING_LABELS[value]}
                    </option>
                  ))}
                </select>
                <span className="doc-select-wrap__arrow" aria-hidden="true">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                    <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </div>
            </div>

            <div className="doc-catalog-controls__filter">
              <p className="doc-field-label" id="doc-class-filter-label">
                Класс документа
              </p>
              <div className="doc-chips" role="group" aria-labelledby="doc-class-filter-label">
                {CLASS_OPTIONS.map((value) => {
                  const active = classFilter === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      className={`doc-chip${active ? " is-active" : ""}`}
                      aria-pressed={active}
                      onClick={() => setClassFilter(value)}
                    >
                      {CLASS_LABELS[value]}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="doc-catalog-results" aria-live="polite">
            <p className="doc-catalog-results__count">
              Найдено: <span className="mono">{filteredForms.length}</span> из{" "}
              <span className="mono">{forms.length}</span>
            </p>
            {hasActiveFilters && (
              <button type="button" className="doc-link-btn" onClick={resetFilters}>
                Сбросить фильтры
              </button>
            )}
          </div>

          {forms.length === 0 ? (
            <EmptyState
              title="Формы не загружены"
              text="Каталог форм пуст. Проверьте источник данных модуля."
            />
          ) : filteredForms.length === 0 ? (
            <EmptyState
              title="Ничего не найдено"
              text="По выбранным условиям форм нет. Измените запрос или сбросьте фильтры."
              action={
                <button type="button" className="btn btn--secondary" onClick={resetFilters}>
                  Сбросить фильтры
                </button>
              }
            />
          ) : (
            <ul className="doc-form-list" aria-label="Список форм">
              {filteredForms.map((form) => {
                const isOpen = Boolean(expanded[form.id]);
                const sectionsId = `doc-form-sections-${form.id}`;
                return (
                  <li key={form.id} className="doc-form-list__item">
                    <Card as="article" className="doc-form-card" padded>
                      <div className="doc-form-card__top">
                        <div className="doc-form-card__identity">
                          <span className="doc-form-card__code mono">{form.code}</span>
                          <Badge tone={classTone(form.document_class)} variant="soft" mono>
                            {form.document_class}
                          </Badge>
                          <span className="doc-form-card__setting">{settingLabel(form.setting)}</span>
                        </div>
                        {form.requires_verification && (
                          <span className="doc-verify-tag">ТРЕБУЕТ ПРОВЕРКИ</span>
                        )}
                      </div>

                      <h3 className="doc-form-card__title">{form.title}</h3>
                      <p className="doc-form-card__summary">{form.summary}</p>

                      <div className="doc-form-card__cols">
                        <div className="doc-form-card__col">
                          <p className="doc-form-card__col-label">Автоматизация</p>
                          {form.automation.length > 0 ? (
                            <ul className="doc-tag-list">
                              {form.automation.map((item, idx) => (
                                <li key={idx} className="doc-tag-list__item">
                                  {item}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="doc-form-card__no-sections">Не указано в источнике.</p>
                          )}
                        </div>
                        <div className="doc-form-card__col">
                          <p className="doc-form-card__col-label">Остаётся человеку</p>
                          {form.residual_human_work.length > 0 ? (
                            <ul className="doc-tag-list doc-tag-list--human">
                              {form.residual_human_work.map((item, idx) => (
                                <li key={idx} className="doc-tag-list__item">
                                  {item}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="doc-form-card__no-sections">Не указано в источнике.</p>
                          )}
                        </div>
                      </div>

                      <div className="doc-form-card__details">
                        <button
                          type="button"
                          className="doc-details-toggle"
                          aria-expanded={isOpen}
                          aria-controls={sectionsId}
                          onClick={() => toggleForm(form.id)}
                        >
                          <span className="doc-details-toggle__icon" aria-hidden="true">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                              <path
                                d={isOpen ? "M6 14l6-6 6 6" : "M6 10l6 6 6-6"}
                                stroke="currentColor"
                                strokeWidth="1.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </span>
                          <span>{isOpen ? "Скрыть поля" : "Показать поля и источники"}</span>
                          <span className="doc-details-toggle__count mono">
                            {form.sections.length > 0
                              ? `${form.sections.length} разд.`
                              : "нет детализации"}
                          </span>
                        </button>

                        {isOpen && (
                          <div id={sectionsId} className="doc-form-card__sections">
                            {form.sections.length === 0 ? (
                              <p className="doc-form-card__no-sections">
                                Детализация полей в источнике не приведена.
                              </p>
                            ) : (
                              form.sections.map((section, sIdx) => (
                                <div className="doc-form-section" key={`${form.id}-s-${sIdx}`}>
                                  <h4 className="doc-form-section__title">{section.title}</h4>
                                  {section.fields.length > 0 ? (
                                    <div className="doc-table-wrap doc-table-wrap--inner" tabIndex={0} role="region" aria-label={`Поля раздела: ${section.title}`}>
                                      <table className="doc-table doc-table--fields">
                                        <caption className="sr-only">{`Поля раздела: ${section.title}`}</caption>
                                        <thead>
                                          <tr>
                                            <th scope="col">Поле</th>
                                            <th scope="col">Источник</th>
                                            <th scope="col">Техника</th>
                                            <th scope="col">Роль человека</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {section.fields.map((field, fIdx) => (
                                            <tr key={`${form.id}-s-${sIdx}-f-${fIdx}`}>
                                              <th scope="row" data-label="Поле" className="doc-table__task">{field.field}</th>
                                              <td data-label="Источник">{field.source}</td>
                                              <td data-label="Техника">{field.technique}</td>
                                              <td data-label="Роль человека">{field.human_role}</td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  ) : (
                                    <p className="doc-form-card__no-sections">Поля раздела в источнике не приведены.</p>
                                  )}
                                </div>
                              ))
                            )}
                            <p className="doc-form-card__source-note">
                              <span className="doc-form-card__source-label">Источник:</span> {form.source_note}
                            </p>
                          </div>
                        )}
                      </div>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      <footer className="doc-page__footer" aria-label="Примечание к модулю">
        <p className="doc-page__footer-text">
          Учебный материал по входному конспекту; номера форм, приказы, метрики и лицензии требуют проверки по
          первоисточникам. Не медицинское изделие.
        </p>
      </footer>
    </div>
  );
}
