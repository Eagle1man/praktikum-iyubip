import { useEffect, useMemo, useState, type ReactNode } from "react";
import { getModels } from "../api/client";
import type { ModelInfo } from "../types";
import {
  Badge,
  Callout,
  Card,
  EmptyState,
  Modal,
  Skeleton,
} from "../components/ui";
import "./Models.css";

type ModalityKey = "all" | "text" | "vision" | "embedding" | "asr" | "tts";
type DeploymentKey = "all" | "server" | "edge" | "cpu" | "device";
type StatusKey = "all" | "integrated_mock" | "candidate" | "planned";
type SortKey = "registry" | "name" | "status";
type CopyState = "idle" | "copied" | "error";

const MODALITY_FILTERS: { key: ModalityKey; label: string }[] = [
  { key: "all", label: "Все" },
  { key: "text", label: "text" },
  { key: "vision", label: "vision" },
  { key: "embedding", label: "embedding" },
  { key: "asr", label: "asr" },
  { key: "tts", label: "tts" },
];

const DEPLOYMENT_FILTERS: { key: DeploymentKey; label: string }[] = [
  { key: "all", label: "Все" },
  { key: "server", label: "server" },
  { key: "edge", label: "edge" },
  { key: "cpu", label: "cpu" },
  { key: "device", label: "device" },
];

const STATUS_FILTERS: { key: StatusKey; label: string }[] = [
  { key: "all", label: "Все" },
  { key: "integrated_mock", label: "integrated_mock" },
  { key: "candidate", label: "candidate" },
  { key: "planned", label: "planned" },
];

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "registry", label: "По реестру" },
  { key: "name", label: "По имени" },
  { key: "status", label: "По статусу" },
];

const STATUS_ORDER: Record<string, number> = {
  integrated_mock: 0,
  candidate: 1,
  planned: 2,
};

const DEPLOYMENT_LABEL: Record<string, string> = {
  server: "Сервер",
  edge: "Edge",
  cpu: "CPU",
  device: "Устройство",
};

function statusTone(status: string): "accent" | "info" | "muted" {
  if (status === "integrated_mock") return "accent";
  if (status === "candidate") return "info";
  return "muted";
}

function statusLabel(status: string): string {
  if (status === "integrated_mock") return "integrated_mock";
  if (status === "candidate") return "candidate";
  if (status === "planned") return "planned";
  return status;
}

function matchesSearch(model: ModelInfo, query: string): boolean {
  if (!query) return true;
  const haystack = [
    model.name,
    model.vendor,
    model.id,
    model.role,
    model.description_ru,
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(query);
}

function deploymentIcon(deployment: string): ReactNode {
  const common = {
    width: 14,
    height: 14,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };
  switch (deployment) {
    case "server":
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="6" rx="0" />
          <rect x="3" y="14" width="18" height="6" rx="0" />
          <line x1="7" y1="7" x2="7.01" y2="7" />
          <line x1="7" y1="17" x2="7.01" y2="17" />
        </svg>
      );
    case "edge":
      return (
        <svg {...common}>
          <rect x="7" y="7" width="10" height="10" rx="0" />
          <line x1="12" y1="2" x2="12" y2="7" />
          <line x1="12" y1="17" x2="12" y2="22" />
          <line x1="2" y1="12" x2="7" y2="12" />
          <line x1="17" y1="12" x2="22" y2="12" />
        </svg>
      );
    case "cpu":
      return (
        <svg {...common}>
          <rect x="6" y="6" width="12" height="12" rx="0" />
          <rect x="9" y="9" width="6" height="6" rx="0" />
          <line x1="9" y1="2" x2="9" y2="6" />
          <line x1="15" y1="2" x2="15" y2="6" />
          <line x1="9" y1="18" x2="9" y2="22" />
          <line x1="15" y1="18" x2="15" y2="22" />
          <line x1="2" y1="9" x2="6" y2="9" />
          <line x1="2" y1="15" x2="6" y2="15" />
          <line x1="18" y1="9" x2="22" y2="9" />
          <line x1="18" y1="15" x2="22" y2="15" />
        </svg>
      );
    case "device":
      return (
        <svg {...common}>
          <rect x="6" y="3" width="12" height="18" rx="0" />
          <line x1="10" y1="17" x2="14" y2="17" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8" />
          <line x1="4" y1="12" x2="20" y2="12" />
        </svg>
      );
  }
}

function WarningIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <line x1="20" y1="20" x2="16.65" y2="16.65" />
    </svg>
  );
}

export default function Models() {
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [modalityFilter, setModalityFilter] = useState<ModalityKey>("all");
  const [deploymentFilter, setDeploymentFilter] = useState<DeploymentKey>("all");
  const [statusFilter, setStatusFilter] = useState<StatusKey>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("registry");
  const [selectedModel, setSelectedModel] = useState<ModelInfo | null>(null);
  const [copyState, setCopyState] = useState<CopyState>("idle");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const data = await getModels();
        if (!cancelled) setModels(data);
      } catch (reason) {
        if (!cancelled) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Не удалось загрузить реестр моделей.",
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
  }, [retryKey]);

  useEffect(() => {
    setCopyState("idle");
  }, [selectedModel]);

  const normalizedQuery = useMemo(() => searchQuery.trim().toLowerCase(), [searchQuery]);

  const stats = useMemo(() => {
    const total = models.length;
    const local = models.filter((m) => m.local).length;
    const integrated = models.filter((m) => m.status === "integrated_mock").length;
    return { total, local, integrated };
  }, [models]);

  const modalityCounts = useMemo(() => {
    const counts: Record<string, number> = { all: 0 };
    for (const m of models) {
      if (deploymentFilter !== "all" && m.deployment !== deploymentFilter) continue;
      if (statusFilter !== "all" && m.status !== statusFilter) continue;
      if (!matchesSearch(m, normalizedQuery)) continue;
      counts.all += 1;
      counts[m.modality] = (counts[m.modality] ?? 0) + 1;
    }
    return counts;
  }, [models, deploymentFilter, statusFilter, normalizedQuery]);

  const deploymentCounts = useMemo(() => {
    const counts: Record<string, number> = { all: 0 };
    for (const m of models) {
      if (modalityFilter !== "all" && m.modality !== modalityFilter) continue;
      if (statusFilter !== "all" && m.status !== statusFilter) continue;
      if (!matchesSearch(m, normalizedQuery)) continue;
      counts.all += 1;
      counts[m.deployment] = (counts[m.deployment] ?? 0) + 1;
    }
    return counts;
  }, [models, modalityFilter, statusFilter, normalizedQuery]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { all: 0 };
    for (const m of models) {
      if (modalityFilter !== "all" && m.modality !== modalityFilter) continue;
      if (deploymentFilter !== "all" && m.deployment !== deploymentFilter) continue;
      if (!matchesSearch(m, normalizedQuery)) continue;
      counts.all += 1;
      counts[m.status] = (counts[m.status] ?? 0) + 1;
    }
    return counts;
  }, [models, modalityFilter, deploymentFilter, normalizedQuery]);

  const filtered = useMemo(() => {
    const base = models.filter((m) => {
      if (modalityFilter !== "all" && m.modality !== modalityFilter) return false;
      if (deploymentFilter !== "all" && m.deployment !== deploymentFilter) return false;
      if (statusFilter !== "all" && m.status !== statusFilter) return false;
      if (!matchesSearch(m, normalizedQuery)) return false;
      return true;
    });

    if (sortBy === "name") {
      return [...base].sort((a, b) => a.name.localeCompare(b.name, "ru"));
    }
    if (sortBy === "status") {
      return [...base].sort((a, b) => {
        const da = STATUS_ORDER[a.status] ?? 9;
        const db = STATUS_ORDER[b.status] ?? 9;
        if (da !== db) return da - db;
        return a.name.localeCompare(b.name, "ru");
      });
    }
    return base;
  }, [models, modalityFilter, deploymentFilter, statusFilter, normalizedQuery, sortBy]);

  const deploymentGroups = useMemo(() => {
    const order: DeploymentKey[] = ["server", "edge", "cpu", "device"];
    return order
      .map((key) => ({
        key,
        label: DEPLOYMENT_LABEL[key] ?? key,
        items: filtered.filter((m) => m.deployment === key),
      }))
      .filter((g) => g.items.length > 0);
  }, [filtered]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    modalityFilter !== "all" ||
    deploymentFilter !== "all" ||
    statusFilter !== "all" ||
    sortBy !== "registry";

  function resetFilters() {
    setSearchQuery("");
    setModalityFilter("all");
    setDeploymentFilter("all");
    setStatusFilter("all");
    setSortBy("registry");
  }

  async function handleCopyId(id: string) {
    try {
      if (!navigator.clipboard?.writeText) {
        setCopyState("error");
        return;
      }
      await navigator.clipboard.writeText(id);
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }
  }

  return (
    <div className="models-page">
      <header className="models-hero">
        <div className="models-hero__main">
          <p className="kicker models-hero__eyebrow">РЕЕСТР</p>
          <h1 className="models-hero__title">Локальные модели</h1>
          <p className="models-hero__lead">
            Модели — взаимозаменяемые компоненты. Ни одна не является источником истины.
          </p>
        </div>
        <dl className="models-stats" aria-label="Сводка по реестру">
          <div className="models-stats__item">
            <dt className="models-stats__label">Всего</dt>
            <dd className="models-stats__value mono">{stats.total}</dd>
          </div>
          <div className="models-stats__item">
            <dt className="models-stats__label">Локальных</dt>
            <dd className="models-stats__value mono">{stats.local}</dd>
          </div>
          <div className="models-stats__item">
            <dt className="models-stats__label">Интегрированных (mock)</dt>
            <dd className="models-stats__value mono">{stats.integrated}</dd>
          </div>
        </dl>
      </header>

      <Callout tone="info" title="Статусы моделей">
        <ul className="models-status-list">
          <li>
            <span className="mono models-status-list__code">integrated_mock</span>
            <span className="models-status-list__sep" aria-hidden="true">—</span>
            <span>работает mock-провайдер без весов.</span>
          </li>
          <li>
            <span className="mono models-status-list__code">candidate</span>
            <span className="models-status-list__sep" aria-hidden="true">—</span>
            <span>кандидат, ждёт проверки лицензии и качества.</span>
          </li>
          <li>
            <span className="mono models-status-list__code">planned</span>
            <span className="models-status-list__sep" aria-hidden="true">—</span>
            <span>план, не подключено.</span>
          </li>
        </ul>
        <p className="models-status-list__note">
          Реальные адаптеры не подключены. Реестр описывает конфигурацию и целевые слоты, а не
          работающие веса.
        </p>
      </Callout>

      <section className="models-filters" aria-label="Фильтры реестра">
        <div className="models-filters__group models-filters__group--search">
          <label className="models-filters__label" htmlFor="models-search">
            <span className="kicker">Поиск</span>
          </label>
          <div className="models-search">
            <span className="models-search__icon">
              <SearchIcon />
            </span>
            <input
              id="models-search"
              type="search"
              className="models-search__input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Название, вендор, ID, роль..."
              aria-label="Поиск по реестру моделей"
              autoComplete="off"
              spellCheck={false}
            />
            {searchQuery !== "" && (
              <button
                type="button"
                className="models-search__clear"
                onClick={() => setSearchQuery("")}
                aria-label="Очистить поиск"
              >
                <span aria-hidden="true">×</span>
              </button>
            )}
          </div>
        </div>

        <div className="models-filters__group">
          <p className="models-filters__label">
            <span className="kicker">Модальность</span>
          </p>
          <div className="models-chips" role="group" aria-label="Фильтр по модальности">
            {MODALITY_FILTERS.map((f) => {
              const count = modalityCounts[f.key] ?? 0;
              const active = modalityFilter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  className={`models-chip${active ? " models-chip--active" : ""}`}
                  aria-pressed={active}
                  onClick={() => setModalityFilter(f.key)}
                >
                  <span className="models-chip__label">{f.label}</span>
                  <span className="models-chip__count mono">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="models-filters__group">
          <p className="models-filters__label">
            <span className="kicker">Размещение</span>
          </p>
          <div className="models-chips" role="group" aria-label="Фильтр по размещению">
            {DEPLOYMENT_FILTERS.map((f) => {
              const count = deploymentCounts[f.key] ?? 0;
              const active = deploymentFilter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  className={`models-chip${active ? " models-chip--active" : ""}`}
                  aria-pressed={active}
                  onClick={() => setDeploymentFilter(f.key)}
                >
                  <span className="models-chip__label">
                    {f.key !== "all" ? DEPLOYMENT_LABEL[f.key] : f.label}
                  </span>
                  <span className="models-chip__count mono">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="models-filters__group">
          <p className="models-filters__label">
            <span className="kicker">Статус</span>
          </p>
          <div className="models-chips" role="group" aria-label="Фильтр по статусу">
            {STATUS_FILTERS.map((f) => {
              const count = statusCounts[f.key] ?? 0;
              const active = statusFilter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  className={`models-chip${active ? " models-chip--active" : ""}`}
                  aria-pressed={active}
                  onClick={() => setStatusFilter(f.key)}
                >
                  <span className="models-chip__label">{f.label}</span>
                  <span className="models-chip__count mono">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="models-filters__group">
          <label className="models-filters__label" htmlFor="models-sort">
            <span className="kicker">Сортировка</span>
          </label>
          <div className="models-sort">
            <select
              id="models-sort"
              className="models-sort__select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              aria-label="Сортировка моделей"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>
            <span className="models-sort__arrow" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </span>
          </div>
        </div>
      </section>

      {!loading && !error && models.length > 0 && (
        <div className="models-results-bar" aria-live="polite">
          <p className="models-results-bar__count">
            Показано <span className="mono">{filtered.length}</span> из{" "}
            <span className="mono">{models.length}</span>
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              className="models-results-bar__reset"
              onClick={resetFilters}
            >
              Сбросить фильтры
            </button>
          )}
        </div>
      )}

      {loading && (
        <div className="models-loading" role="status" aria-live="polite" aria-label="Загрузка реестра">
          <div className="models-loading__grid">
            {Array.from({ length: 4 }).map((_, i) => (
              <div className="models-skeleton-card" key={i}>
                <Skeleton lines={1} height={12} width="40%" />
                <Skeleton lines={1} height={22} width="70%" />
                <Skeleton lines={1} height={12} width="35%" />
                <Skeleton lines={3} height={12} />
              </div>
            ))}
          </div>
          <span className="sr-only">Загрузка реестра моделей</span>
        </div>
      )}

      {!loading && error && (
        <Callout tone="danger" title="Не удалось загрузить реестр">
          <p className="models-error__message">{error}</p>
          <p className="models-error__hint">
            Проверьте, что backend запущен и endpoint <span className="mono">/api/models</span>{" "}
            доступен.
          </p>
          <button
            type="button"
            className="models-retry"
            onClick={() => setRetryKey((k) => k + 1)}
          >
            Повторить запрос
          </button>
        </Callout>
      )}

      {!loading && !error && models.length === 0 && (
        <EmptyState
          title="Реестр пуст"
          text="Backend не вернул ни одной модели. В демо-режиме список задаётся на стороне API."
        />
      )}

      {!loading && !error && models.length > 0 && filtered.length === 0 && (
        <EmptyState
          title="Ничего не найдено"
          text="По выбранным фильтрам и поисковому запросу моделей нет. Измените условия или сбросьте фильтры."
          action={
            <button
              type="button"
              className="models-retry"
              onClick={resetFilters}
            >
              Сбросить фильтры
            </button>
          }
        />
      )}

      {!loading && !error && filtered.length > 0 && (
        <ul className="models-grid" aria-label="Список моделей">
          {filtered.map((model) => (
            <li key={model.id} className="models-grid__item">
              <Card as="article" className="model-card" padded>
                <div className="model-card__top">
                  <span className="model-card__id mono">{model.id}</span>
                  <div className="model-card__badges">
                    <Badge tone={statusTone(model.status)} variant="soft" mono>
                      {statusLabel(model.status)}
                    </Badge>
                    <Badge tone="neutral" variant="outline" mono>
                      {model.modality}
                    </Badge>
                  </div>
                </div>

                <h2 className="model-card__name">
                  <button
                    type="button"
                    className="model-card__name-button"
                    onClick={() => setSelectedModel(model)}
                    aria-label={`Подробнее о модели ${model.name}`}
                  >
                    {model.name}
                  </button>
                </h2>
                <p className="model-card__vendor">{model.vendor}</p>

                <p className="model-card__role">
                  <span className="model-card__role-label">Роль</span>
                  <span className="model-card__role-value">{model.role}</span>
                </p>

                <p className="model-card__description">{model.description_ru}</p>

                <div className="model-card__limitations">
                  <div className="model-card__limitations-head">
                    <span className="model-card__limitations-icon">
                      <WarningIcon />
                    </span>
                    <span className="model-card__limitations-title">Ограничения</span>
                  </div>
                  <p className="model-card__limitations-text">{model.limitations_ru}</p>
                </div>

                <dl className="model-card__meta">
                  <div className="model-card__meta-row">
                    <dt>Размещение</dt>
                    <dd>
                      <span className="model-card__deploy">
                        <span className="model-card__deploy-icon">
                          {deploymentIcon(model.deployment)}
                        </span>
                        <span>{DEPLOYMENT_LABEL[model.deployment] ?? model.deployment}</span>
                        <span className="model-card__deploy-code mono">{model.deployment}</span>
                      </span>
                    </dd>
                  </div>
                  <div className="model-card__meta-row">
                    <dt>Локальность</dt>
                    <dd>
                      <span className={model.local ? "model-card__local" : "model-card__remote"}>
                        {model.local ? "локально" : "внешне"}
                      </span>
                    </dd>
                  </div>
                  <div className="model-card__meta-row">
                    <dt>Лицензия</dt>
                    <dd className="mono model-card__license">{model.license_note}</dd>
                  </div>
                </dl>

                <div className="model-card__footer">
                  {model.source_url ? (
                    <a
                      href={model.source_url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="model-card__source"
                    >
                      <span>Источник модели</span>
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M7 17 17 7" />
                        <path d="M7 7h10v10" />
                      </svg>
                      <span className="sr-only">(открывается в новой вкладке)</span>
                    </a>
                  ) : (
                    <span className="model-card__source model-card__source--empty">
                      Источник не указан
                    </span>
                  )}
                  <button
                    type="button"
                    className="model-card__details-btn"
                    onClick={() => setSelectedModel(model)}
                    aria-label={`Открыть подробности о модели ${model.name}`}
                  >
                    Подробнее
                  </button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <section className="models-deployments" aria-labelledby="deployments-title">
        <div className="models-deployments__head">
          <p className="kicker">Профиль развёртывания</p>
          <h2 className="models-deployments__title" id="deployments-title">
            Размещение
          </h2>
          <p className="models-deployments__lead">
            Группировка по контуру исполнения. Показывает, какие модели рассчитаны на сервер, edge,
            локальный CPU или устройство.
          </p>
        </div>

        {!loading && !error && filtered.length > 0 ? (
          <>
            <div className="models-deployments__table-wrap">
              <table className="table models-deployments__table">
                <thead>
                  <tr>
                    <th scope="col">Контур</th>
                    <th scope="col">Модели</th>
                    <th scope="col" className="models-deployments__count-col">
                      Кол-во
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {deploymentGroups.map((group) => (
                    <tr key={group.key}>
                      <th scope="row" className="models-deployments__group-cell">
                        <span className="models-deployments__group-name">
                          <span className="models-deployments__group-icon">
                            {deploymentIcon(group.key)}
                          </span>
                          <span>{group.label}</span>
                          <span className="models-deployments__group-code mono">{group.key}</span>
                        </span>
                      </th>
                      <td>
                        <ul className="models-deployments__model-list">
                          {group.items.map((m) => (
                            <li key={m.id} className="models-deployments__model-item">
                              <span className="mono models-deployments__model-id">{m.id}</span>
                              <span className="models-deployments__model-name">{m.name}</span>
                              <span className="models-deployments__model-modality mono">
                                {m.modality}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="models-deployments__count-cell mono">{group.items.length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="models-deployments__cards" aria-label="Размещение по контурам">
              {deploymentGroups.map((group) => (
                <article className="models-deployments__card" key={group.key}>
                  <header className="models-deployments__card-head">
                    <span className="models-deployments__group-icon">
                      {deploymentIcon(group.key)}
                    </span>
                    <h3 className="models-deployments__card-title">{group.label}</h3>
                    <span className="models-deployments__group-code mono">{group.key}</span>
                    <span className="models-deployments__card-count mono">{group.items.length}</span>
                  </header>
                  <ul className="models-deployments__model-list">
                    {group.items.map((m) => (
                      <li key={m.id} className="models-deployments__model-item">
                        <span className="mono models-deployments__model-id">{m.id}</span>
                        <span className="models-deployments__model-name">{m.name}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </>
        ) : (
          !loading &&
          !error && (
            <p className="models-deployments__empty">
              Нет данных для группировки. Измените фильтры или дождитесь загрузки реестра.
            </p>
          )
        )}
      </section>

      <p className="models-footnote">
        <span className="models-footnote__marker mono" aria-hidden="true">
          //
        </span>
        <span>Требования к железу — в документации репозитория.</span>
      </p>

      <Modal
        open={selectedModel !== null}
        onClose={() => setSelectedModel(null)}
        title={selectedModel ? selectedModel.name : "Модель"}
        size="lg"
        footer={
          selectedModel ? (
            <div className="models-modal__footer">
              <button
                type="button"
                className="models-modal__copy-btn"
                onClick={() => void handleCopyId(selectedModel.id)}
                aria-label={`Скопировать ID модели ${selectedModel.id}`}
              >
                Скопировать ID
              </button>
              <span className="models-modal__copy-status" role="status" aria-live="polite">
                {copyState === "copied" && "ID скопирован"}
                {copyState === "error" && "Не удалось скопировать"}
              </span>
            </div>
          ) : undefined
        }
      >
        {selectedModel && (
          <div className="models-modal">
            <Callout tone="info">
              <p className="models-modal__note">
                Учебный реестр. Модель не подключена, если статус не integrated_mock.
              </p>
            </Callout>

            <dl className="models-modal__details">
              <div className="models-modal__detail">
                <dt>ID</dt>
                <dd className="mono">{selectedModel.id}</dd>
              </div>
              <div className="models-modal__detail">
                <dt>Название</dt>
                <dd>{selectedModel.name}</dd>
              </div>
              <div className="models-modal__detail">
                <dt>Вендор</dt>
                <dd>{selectedModel.vendor}</dd>
              </div>
              <div className="models-modal__detail">
                <dt>Статус</dt>
                <dd>
                  <Badge tone={statusTone(selectedModel.status)} variant="soft" mono>
                    {statusLabel(selectedModel.status)}
                  </Badge>
                </dd>
              </div>
              <div className="models-modal__detail">
                <dt>Модальность</dt>
                <dd className="mono">{selectedModel.modality}</dd>
              </div>
              <div className="models-modal__detail">
                <dt>Роль</dt>
                <dd>{selectedModel.role}</dd>
              </div>
              <div className="models-modal__detail">
                <dt>Размещение</dt>
                <dd>
                  <span className="model-card__deploy">
                    <span className="model-card__deploy-icon">
                      {deploymentIcon(selectedModel.deployment)}
                    </span>
                    <span>{DEPLOYMENT_LABEL[selectedModel.deployment] ?? selectedModel.deployment}</span>
                    <span className="model-card__deploy-code mono">{selectedModel.deployment}</span>
                  </span>
                </dd>
              </div>
              <div className="models-modal__detail">
                <dt>Локальность</dt>
                <dd>
                  <span className={selectedModel.local ? "model-card__local" : "model-card__remote"}>
                    {selectedModel.local ? "локально" : "внешне"}
                  </span>
                </dd>
              </div>
              <div className="models-modal__detail">
                <dt>Лицензия</dt>
                <dd className="mono models-modal__license">{selectedModel.license_note}</dd>
              </div>
              <div className="models-modal__detail models-modal__detail--full">
                <dt>Описание</dt>
                <dd>{selectedModel.description_ru}</dd>
              </div>
              <div className="models-modal__detail models-modal__detail--full">
                <dt>Ограничения</dt>
                <dd>{selectedModel.limitations_ru}</dd>
              </div>
              <div className="models-modal__detail models-modal__detail--full">
                <dt>Источник</dt>
                <dd>
                  {selectedModel.source_url ? (
                    <a
                      href={selectedModel.source_url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="model-card__source"
                    >
                      <span>{selectedModel.source_url}</span>
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M7 17 17 7" />
                        <path d="M7 7h10v10" />
                      </svg>
                      <span className="sr-only">(открывается в новой вкладке)</span>
                    </a>
                  ) : (
                    <span className="model-card__source model-card__source--empty">
                      Источник не указан
                    </span>
                  )}
                </dd>
              </div>
            </dl>

            <div className="models-modal__connect">
              <p className="models-modal__connect-title">Как подключить локально</p>
              <p className="models-modal__connect-text">
                Веса не скачиваются из браузера и не входят в репозиторий. Подключение выполняет
                администратор локального контура по docs/MODELS.md после проверки лицензии, языка и
                ресурсов.
              </p>
              <p className="models-modal__connect-note">
                Статус интеграции и готовность к использованию: ТРЕБУЕТ ПРОВЕРКИ для моделей, не
                помеченных как integrated_mock.
              </p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
