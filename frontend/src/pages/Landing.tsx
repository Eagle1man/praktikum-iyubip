import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getModels, listCases } from "../api/client";
import { Badge, Callout, Card, SectionHeader, Skeleton, Stat, buttonClass } from "../components/ui";
import { Reveal } from "../motion";
import { APP_NAME, APP_SUBTITLE, SPECIALTIES, specialtyLabel } from "../constants";
import type { CaseSummary, ModelInfo } from "../types";
import "./Landing.css";

const CHAIN = [
  { n: "01", title: "Кейс", text: "Учебная ситуация и цель" },
  { n: "02", title: "Брифинг", text: "Роль, вводные, ограничения" },
  { n: "03", title: "Диалог", text: "Общение и сбор анамнеза" },
  { n: "04", title: "Действия", text: "Осмотр, назначения, решения" },
  { n: "05", title: "Разбор", text: "Оценка и разбор ошибок" },
] as const;

const PRINCIPLES = [
  {
    n: "P1",
    title: "Данные не уходят в облако",
    text: "Кейсы и диалоги обрабатываются в контуре колледжа. Внешние API не используются.",
  },
  {
    n: "P2",
    title: "Работа офлайн",
    text: "Демо-режим и учебные сценарии доступны без интернета и без внешних сервисов.",
  },
  {
    n: "P3",
    title: "On-prem",
    text: "Развёртывание на своих серверах: контроль данных, версий и доступа.",
  },
  {
    n: "P4",
    title: "ИИ не ставит оценку",
    text: "Система формирует черновик и подсказки. Решение и оценка остаются за преподавателем.",
  },
] as const;

const METRICS = [
  { label: "Кейсов в демо", value: "3", tone: "primary" as const },
  { label: "Моделей в реестре", value: "5", tone: "info" as const },
  { label: "Специальностей", value: "4", tone: "accent" as const },
  { label: "Этапов сценария", value: "5", tone: "primary" as const },
  { label: "Облачных вызовов", value: "0", tone: "muted" as const },
];

function specialtyIcon(specialty: string) {
  // Простая декоративная SVG-иконка по специальности.
  const common = {
    width: 28,
    height: 28,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.4,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };
  switch (specialty) {
    case "nursing":
      return (
        <svg {...common}>
          <path d="M12 20s-7-4.4-7-9.2A4.2 4.2 0 0 1 12 8a4.2 4.2 0 0 1 7 2.8C19 15.6 12 20 12 20Z" />
          <path d="M9 11h6M12 8v6" />
        </svg>
      );
    case "dentistry":
      return (
        <svg {...common}>
          <path d="M7 4c-1.7 0-3 1.8-3 4 0 3 .8 4.2 1.4 6.2.4 1.4.6 4 1.8 4 1 0 1.2-2.2 1.8-3.6.3-.8.8-1.2 1.5-1.2s1.2.4 1.5 1.2c.6 1.4.8 3.6 1.8 3.6 1.2 0 1.4-2.6 1.8-4 .6-2 1.4-3.2 1.4-6.2 0-2.2-1.3-4-3-4-1 0-1.8.5-2.5 1.2C9.8 4.5 9 4 8 4Z" />
        </svg>
      );
    case "pharmacy":
      return (
        <svg {...common}>
          <path d="M8 3h8l-1 4v9a3 3 0 0 1-6 0V7L8 3Z" />
          <path d="M9 10h6M12 7v6" />
        </svg>
      );
    case "obstetrics":
      return (
        <svg {...common}>
          <circle cx="12" cy="8" r="3.2" />
          <path d="M7 20c0-3 2.2-5.2 5-5.2s5 2.2 5 5.2" />
          <path d="M12 6.5v3M10.5 8h3" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="7" />
          <path d="M8 12h8M12 8v8" />
        </svg>
      );
  }
}

function HeroSchematic() {
  return (
    <div className="hero-schematic">
      <svg
        className="hero-schematic__svg"
        viewBox="0 0 640 420"
        role="img"
        aria-label="Схема маршрутизации учебного сценария: студент, FastAPI, провайдеры LLM, Vision и RAG, черновик, преподаватель"
      >
        <defs>
          <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
            <path d="M 32 0 L 0 0 0 32" fill="none" stroke="currentColor" strokeWidth="0.6" />
          </pattern>
          <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 1 1 L 9 5 L 1 9" fill="none" stroke="currentColor" strokeWidth="1.2" />
          </marker>
        </defs>

        {/* координатная сетка */}
        <rect x="0" y="0" width="640" height="420" fill="url(#grid)" className="schematic-grid" />

        {/* угловые засечки */}
        <g className="schematic-corners">
          <path d="M24 56 L24 24 L56 24" />
          <path d="M584 24 L616 24 L616 56" />
          <path d="M24 364 L24 396 L56 396" />
          <path d="M616 364 L616 396 L584 396" />
        </g>

        {/* рамка чертежа */}
        <rect x="24" y="24" width="592" height="372" rx="0" className="schematic-frame" />

        {/* подписи */}
        <text x="40" y="48" className="schematic-label schematic-label--dim">СХЕМА / ROUTING-01</text>
        <text x="40" y="384" className="schematic-label schematic-label--dim">LOCAL CONTOUR · NO CLOUD</text>
        <text x="600" y="384" textAnchor="end" className="schematic-label schematic-label--dim">REV A</text>

        {/* основная горизонтальная шина */}
        <line x1="90" y1="170" x2="550" y2="170" className="schematic-bus" markerEnd="url(#arrow)" />

        {/* ветки к провайдерам */}
        <line x1="300" y1="170" x2="300" y2="100" className="schematic-line" />
        <line x1="300" y1="100" x2="360" y2="100" className="schematic-line" markerEnd="url(#arrow)" />
        <line x1="300" y1="170" x2="360" y2="170" className="schematic-line" />
        <line x1="300" y1="170" x2="300" y2="240" className="schematic-line" />
        <line x1="300" y1="240" x2="360" y2="240" className="schematic-line" markerEnd="url(#arrow)" />

        {/* узел: Студент */}
        <g transform="translate(60,140)">
          <rect x="0" y="0" width="90" height="60" className="schematic-node" />
          <text x="45" y="26" textAnchor="middle" className="schematic-node__title">Студент</text>
          <text x="45" y="44" textAnchor="middle" className="schematic-node__sub">роль / ввод</text>
        </g>

        {/* узел: FastAPI */}
        <g transform="translate(190,140)">
          <rect x="0" y="0" width="90" height="60" className="schematic-node schematic-node--primary" />
          <text x="45" y="26" textAnchor="middle" className="schematic-node__title">FastAPI</text>
          <text x="45" y="44" textAnchor="middle" className="schematic-node__sub">оркестрация</text>
        </g>

        {/* провайдеры */}
        <g transform="translate(360,76)">
          <rect x="0" y="0" width="96" height="48" className="schematic-node schematic-node--soft" />
          <text x="48" y="22" textAnchor="middle" className="schematic-node__title">LLM</text>
          <text x="48" y="38" textAnchor="middle" className="schematic-node__sub">диалог</text>
        </g>
        <g transform="translate(360,146)">
          <rect x="0" y="0" width="96" height="48" className="schematic-node schematic-node--soft" />
          <text x="48" y="22" textAnchor="middle" className="schematic-node__title">Vision</text>
          <text x="48" y="38" textAnchor="middle" className="schematic-node__sub">снимки</text>
        </g>
        <g transform="translate(360,216)">
          <rect x="0" y="0" width="96" height="48" className="schematic-node schematic-node--soft" />
          <text x="48" y="22" textAnchor="middle" className="schematic-node__title">RAG</text>
          <text x="48" y="38" textAnchor="middle" className="schematic-node__sub">атлас</text>
        </g>

        {/* выход: черновик */}
        <line x1="456" y1="170" x2="490" y2="170" className="schematic-line" />
        <g transform="translate(490,140)">
          <rect x="0" y="0" width="90" height="60" className="schematic-node schematic-node--accent" />
          <text x="45" y="26" textAnchor="middle" className="schematic-node__title">Черновик</text>
          <text x="45" y="44" textAnchor="middle" className="schematic-node__sub">на проверку</text>
        </g>

        {/* преподаватель */}
        <line x1="535" y1="200" x2="535" y2="290" className="schematic-line schematic-line--dashed" />
        <line x1="535" y1="290" x2="470" y2="290" className="schematic-line schematic-line--dashed" markerEnd="url(#arrow)" />
        <g transform="translate(360,266)">
          <rect x="0" y="0" width="110" height="48" className="schematic-node" />
          <text x="55" y="22" textAnchor="middle" className="schematic-node__title">Преподаватель</text>
          <text x="55" y="38" textAnchor="middle" className="schematic-node__sub">решение</text>
        </g>

        {/* бегущая точка по основной шине (SMIL не используем) */}
        <circle r="4" className="schematic-runner schematic-runner--bus" />
        <circle r="3" className="schematic-runner schematic-runner--loop" />

        {/* пульсирующие узлы */}
        <circle cx="235" cy="170" r="10" className="schematic-pulse" />
        <circle cx="535" cy="170" r="10" className="schematic-pulse schematic-pulse--delay" />

        {/* ЭКГ-линия */}
        <g transform="translate(40,340)">
          <polyline
            className="schematic-ecg"
            points="0,20 60,20 80,20 92,20 100,4 108,36 116,20 140,20 200,20 220,20 232,20 240,4 248,36 256,20 280,20 340,20 360,20 372,20 380,4 388,36 396,20 420,20 480,20 500,20 512,20 520,4 528,36 536,20 560,20"
          />
          <polyline
            className="schematic-ecg schematic-ecg--pulse"
            points="0,20 60,20 80,20 92,20 100,4 108,36 116,20 140,20 200,20 220,20 232,20 240,4 248,36 256,20 280,20 340,20 360,20 372,20 380,4 388,36 396,20 420,20 480,20 500,20 512,20 520,4 528,36 536,20 560,20"
          />
        </g>
      </svg>
      <p className="hero-schematic__caption mono">
        Схема контура: запрос студента проходит через FastAPI к локальным провайдерам; итог — черновик для преподавателя.
      </p>
    </div>
  );
}

export default function Landing() {
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [casesLoading, setCasesLoading] = useState(true);
  const [casesError, setCasesError] = useState<string | null>(null);

  const [models, setModels] = useState<ModelInfo[]>([]);
  const [modelsLoading, setModelsLoading] = useState(true);
  const [modelsError, setModelsError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await listCases();
        if (active) setCases(data.slice(0, 3));
      } catch (err) {
        if (active) setCasesError(err instanceof Error ? err.message : "Не удалось загрузить кейсы.");
      } finally {
        if (active) setCasesLoading(false);
      }
    })();
    (async () => {
      try {
        const data = await getModels();
        if (active) setModels(data.slice(0, 5));
      } catch (err) {
        if (active) setModelsError(err instanceof Error ? err.message : "Не удалось загрузить реестр моделей.");
      } finally {
        if (active) setModelsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="page landing">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero__content">
          <p className="kicker hero__kicker">
            МЕДИЦИНСКИЙ КОЛЛЕДЖ ИУБИП · УЧЕБНЫЙ КОНТУР CAMPUS
          </p>
          <h1 id="hero-title" className="hero__title">
            {APP_NAME}
          </h1>
          <p className="hero__subtitle">{APP_SUBTITLE}</p>
          <p className="hero__lead">
            Учебный контур, где студент отрабатывает клиническое мышление на
            безопасных сценариях: собрать анамнез, принять решение и разобрать
            ошибки до реальной практики.
          </p>
          <div className="hero__actions">
            <Link to="/cases" className={buttonClass({ variant: "primary", size: "lg" })}>
              Открыть демо
            </Link>
            <Link to="/explain" className={buttonClass({ variant: "secondary", size: "lg" })}>
              Атлас строения
            </Link>
          </div>
          <p className="hero__meta mono">
            <span className="hero__meta-dot" aria-hidden="true" />
            ЛОКАЛЬНО · БЕЗ ОБЛАКА · ТОЛЬКО СИНТЕТИЧЕСКИЕ ДАННЫЕ
          </p>
        </div>
        <div className="hero__visual">
          <HeroSchematic />
        </div>
      </section>

      <Reveal as="section" className="section" aria-labelledby="metrics-title">
        <div className="section__header">
          <p className="kicker">ПОКАЗАТЕЛИ / ОБЗОР</p>
          <h2 id="metrics-title" className="section__title">Контур в цифрах</h2>
        </div>
        <div className="metrics-grid">
          {METRICS.map((m) => (
            <Stat key={m.label} label={m.label} value={m.value} tone={m.tone} />
          ))}
        </div>
      </Reveal>

      <Reveal as="section" className="section" aria-labelledby="chain-title" delay={40}>
        <div className="section__header section__header--row">
          <div>
            <p className="kicker">ПРОЦЕСС / PIPELINE</p>
            <h2 id="chain-title" className="section__title">Как это работает</h2>
            <p className="section__lead">
              Один сценарий проходит по фиксированной цепочке. Каждый шаг оставляет след для разбора.
            </p>
          </div>
          <span className="section__index mono">01–05</span>
        </div>
        <ol className="chain" aria-label="Этапы учебного сценария">
          {CHAIN.map((step, i) => (
            <li key={step.n} className="chain__node">
              <div className="chain__marker">
                <span className="chain__num mono">{step.n}</span>
                {i < CHAIN.length - 1 ? <span className="chain__line" aria-hidden="true" /> : null}
              </div>
              <div className="chain__body">
                <h3 className="chain__title">{step.title}</h3>
                <p className="chain__text">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </Reveal>

      <Reveal as="section" className="section" aria-labelledby="cases-title" delay={80}>
        <SectionHeader
          eyebrow="БИБЛИОТЕКА / КЕЙСЫ"
          id="cases-title"
          title="Учебные кейсы"
          lead="Готовые сценарии для отработки решений. Каждый кейс — отдельная ситуация с брифингом и разбором."
          actions={
            <Link to="/cases" className={buttonClass({ variant: "secondary", size: "sm" })}>
              Все кейсы
            </Link>
          }
        />
        {casesError ? (
          <Callout tone="danger" title="Не удалось загрузить кейсы">
            {casesError}
          </Callout>
        ) : casesLoading ? (
          <div className="cases-grid">
            {Array.from({ length: 3 }).map((_, i) => (
              <Card key={i} className="case-card">
                <Skeleton height={12} width="40%" />
                <div style={{ height: 12 }} />
                <Skeleton height={20} width="80%" />
                <div style={{ height: 8 }} />
                <Skeleton lines={3} />
              </Card>
            ))}
          </div>
        ) : (
          <div className="cases-grid">
            {cases.map((item) => (
              <Link key={item.case_id} to={`/cases/${item.case_id}`} className="case-card-link">
                <Card as="article" interactive className="case-card">
                  <div className="case-card__top">
                    <span className="case-card__icon">{specialtyIcon(item.specialty)}</span>
                    <div className="case-card__badges">
                      <Badge tone="info" variant="outline" mono>
                        {specialtyLabel(item.specialty)}
                      </Badge>
                    </div>
                  </div>
                  <p className="case-card__id mono">{item.case_id}</p>
                  <h3 className="case-card__title">{item.title}</h3>
                  <p className="case-card__desc">{item.short_description}</p>
                  <div className="case-card__footer">
                    <span className="case-card__meta mono">{item.difficulty}</span>
                    <span className="case-card__meta mono">{item.duration_min} мин</span>
                    <span className="case-card__arrow" aria-hidden="true">→</span>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </Reveal>

      <Reveal as="section" className="section" aria-labelledby="models-title" delay={80}>
        <SectionHeader
          eyebrow="РЕЕСТР / МОДЕЛИ"
          id="models-title"
          title="Модели в контуре"
          lead="Какие модели используются и с какими ограничениями. Реестр фиксирует роль каждого компонента."
          actions={
            <Link to="/models" className={buttonClass({ variant: "secondary", size: "sm" })}>
              Весь реестр
            </Link>
          }
        />
        {modelsError ? (
          <Callout tone="warning" title="Реестр недоступен в этом режиме">
            {modelsError} Показ демо-режима продолжается без подключения к серверу моделей.
          </Callout>
        ) : modelsLoading ? (
          <Card className="models-table-wrap">
            <Skeleton lines={5} height={16} />
          </Card>
        ) : (
          <Card className="models-table-wrap" padded={false}>
            <div className="models-table-scroll">
              <table className="table models-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Модель</th>
                    <th>Роль</th>
                    <th>Статус</th>
                    <th>Ограничение</th>
                  </tr>
                </thead>
                <tbody>
                  {models.map((m) => (
                    <tr key={m.id}>
                      <td className="mono models-table__id">{m.id}</td>
                      <td className="models-table__name">{m.name}</td>
                      <td>{m.role}</td>
                      <td>
                        <Badge
                          tone={m.status === "integrated_mock" ? "accent" : m.status === "candidate" ? "info" : "muted"}
                          variant="soft"
                          mono
                        >
                          {m.status}
                        </Badge>
                      </td>
                      <td className="models-table__limit">{m.limitations_ru}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </Reveal>

      <Reveal as="section" className="section" aria-labelledby="principles-title" delay={80}>
        <div className="section__header">
          <p className="kicker">ПРИНЦИПЫ / КОНТУР</p>
          <h2 id="principles-title" className="section__title">Почему локально</h2>
        </div>
        <div className="principles-grid">
          {PRINCIPLES.map((p) => (
            <article key={p.n} className="principle">
              <div className="principle__line" aria-hidden="true" />
              <p className="principle__num mono">{p.n}</p>
              <h3 className="principle__title">{p.title}</h3>
              <p className="principle__text">{p.text}</p>
            </article>
          ))}
        </div>
      </Reveal>

      <Reveal as="section" className="section" aria-labelledby="spec-title" delay={80}>
        <div className="section__header section__header--row">
          <div>
            <p className="kicker">НАПРАВЛЕНИЯ / СПО</p>
            <h2 id="spec-title" className="section__title">Специальности</h2>
            <p className="section__lead">Учебные кейсы сгруппированы по четырём направлениям колледжа.</p>
          </div>
        </div>
        <div className="spec-grid">
          {SPECIALTIES.map((s) => (
            <div key={s.code} className="spec-item">
              <span className="spec-item__code mono">{s.code}</span>
              <span className="spec-item__title">{s.title}</span>
            </div>
          ))}
        </div>
      </Reveal>

      <Reveal as="section" className="cta" aria-labelledby="cta-title" delay={60}>
        <div className="cta__inner">
          <div>
            <p className="kicker">ДЕМО / НАЧАЛО РАБОТЫ</p>
            <h2 id="cta-title" className="cta__title">Попробуйте учебный сценарий</h2>
            <p className="cta__text">
              Откройте кейс, пройдите диалог и получите разбор. В демо-режиме всё работает без сервера.
            </p>
          </div>
          <div className="cta__actions">
            <Link to="/cases" className={buttonClass({ variant: "primary", size: "lg" })}>
              Открыть демо
            </Link>
            <Link to="/compare" className={buttonClass({ variant: "secondary", size: "lg" })}>
              Сравнение
            </Link>
          </div>
        </div>
      </Reveal>

      <p className="landing__footnote mono">
        Демо-режим работает без сервера; реальные модели не подключены, используется mock.
      </p>
    </div>
  );
}
