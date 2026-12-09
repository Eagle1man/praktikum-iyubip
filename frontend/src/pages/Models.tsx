import { useEffect, useMemo, useState } from "react";
import { getModels } from "../api/client";
import { EmptyState, ErrorState, LoadingState } from "../components/AsyncState";
import type { ModelInfo } from "../types";

const GROUP_ORDER = ["Текст", "Изображения", "Эмбеддинги", "Речь"] as const;

function modalityGroup(model: ModelInfo): string {
  const value = `${model.modality} ${model.role}`.toLowerCase();
  if (/(изображ|vision|vqa|снимк)/.test(value)) return "Изображения";
  if (/(эмбед|embedding|rag)/.test(value)) return "Эмбеддинги";
  if (/(речь|asr|tts|голос|распозна|озвуч)/.test(value)) return "Речь";
  return "Текст";
}

export default function Models() {
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [filter, setFilter] = useState<string>("all");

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

  const groups = useMemo(() => {
    const present = new Set(models.map(modalityGroup));
    return GROUP_ORDER.filter((group) => present.has(group));
  }, [models]);

  const filtered = useMemo(
    () =>
      filter === "all"
        ? models
        : models.filter((model) => modalityGroup(model) === filter),
    [models, filter],
  );

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <p className="eyebrow">AI-контур</p>
          <h1>Реестр моделей</h1>
          <p className="page-lead">
            Какие локальные нейросети использует платформа и для чего. Все модели
            подключаются через шлюз провайдера на backend, а не напрямую из
            интерфейса.
          </p>
        </div>
      </div>

      <div className="notice notice-warning">
        <strong>Демонстрационный реестр.</strong> Статусы, характеристики и лицензии
        требуют проверки перед пилотом: ничего не считается подтверждённым без
        бенчмарка и юридической проверки.
      </div>

      {loading && <LoadingState label="Загружаем реестр моделей…" />}

      {!loading && error && (
        <ErrorState
          title="Не удалось загрузить реестр моделей"
          message={error}
          hint="Endpoint /api/models может быть ещё не развёрнут. Запустите backend или включите демо-режим."
          onRetry={() => setRetryKey((key) => key + 1)}
        />
      )}

      {!loading && !error && models.length === 0 && (
        <EmptyState
          title="Реестр пуст"
          message="Backend не вернул ни одной модели. В демо-режиме реестр встроен в сборку."
        />
      )}

      {!loading && !error && models.length > 0 && (
        <>
          <div className="filter-chips" role="group" aria-label="Фильтр по типу модели">
            <button
              type="button"
              className={`chip${filter === "all" ? " chip--active" : ""}`}
              aria-pressed={filter === "all"}
              onClick={() => setFilter("all")}
            >
              Все ({models.length})
            </button>
            {groups.map((group) => (
              <button
                key={group}
                type="button"
                className={`chip${filter === group ? " chip--active" : ""}`}
                aria-pressed={filter === group}
                onClick={() => setFilter(group)}
              >
                {group} ({models.filter((model) => modalityGroup(model) === group).length})
              </button>
            ))}
          </div>

          <div className="grid grid-2">
            {filtered.map((model) => (
              <article key={model.id} className="card model-card">
                <div className="model-card__top">
                  <div>
                    <h2>{model.name}</h2>
                    <p className="model-card__vendor">
                      {model.vendor} · {model.modality}
                    </p>
                  </div>
                  <span className={`badge ${model.local ? "" : "badge-muted"}`}>
                    {model.local ? "Локально" : "Облако"}
                  </span>
                </div>

                <p className="model-card__role">{model.role}</p>

                <dl className="meta-list">
                  <div className="meta-row">
                    <dt>Развёртывание</dt>
                    <dd>{model.deployment}</dd>
                  </div>
                  <div className="meta-row">
                    <dt>Статус</dt>
                    <dd>{model.status}</dd>
                  </div>
                </dl>

                <p className="model-card__description">{model.description_ru}</p>

                <div className="model-card__block">
                  <strong>Ограничения</strong>
                  <p>{model.limitations_ru}</p>
                </div>

                <p className="model-card__license">
                  <strong>Лицензия:</strong> {model.license_note}
                </p>

                {model.source_url ? (
                  <a
                    href={model.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="model-card__source"
                  >
                    Официальный источник ↗
                  </a>
                ) : (
                  <span className="muted">Источник не указан</span>
                )}
              </article>
            ))}
          </div>
        </>
      )}

      <section className="info-block">
        <h2>Как это устроено</h2>
        <ul className="plain-list">
          <li>Модель вызывается только через provider interface на backend.</li>
          <li>Модель и провайдер выбираются конфигурацией (.env), а не кодом UI.</li>
          <li>
            Если модель недоступна, система деградирует безопасно: сессия не теряется.
          </li>
          <li>
            Ни одна модель не выставляет итоговую оценку и не заменяет преподавателя.
          </li>
        </ul>
      </section>
    </div>
  );
}
