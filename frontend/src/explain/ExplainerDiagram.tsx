import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { DiagramDoc, DiagramPath, DiagramPoint, DiagramTone } from "./types";

interface Props {
  doc: DiagramDoc;
}

interface ViewState {
  scale: number;
  x: number;
  y: number;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
}

const MIN_SCALE = 0.75;
const MAX_SCALE = 2.5;
const SCALE_STEP = 0.15;
const GRID_SIZE = 40;
const BALLOON_OFFSET_X = 28;
const BALLOON_OFFSET_Y = -26;

const TONE_CLASS: Record<DiagramTone, string> = {
  primary: "diagram-tone--primary",
  accent: "diagram-tone--accent",
  info: "diagram-tone--info",
  danger: "diagram-tone--danger",
  muted: "diagram-tone--muted",
  success: "diagram-tone--success",
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function toneClass(tone: DiagramTone | undefined): string {
  return TONE_CLASS[tone ?? "muted"];
}

function pathClass(path: DiagramPath): string {
  const classes = ["explain-path", toneClass(path.tone)];
  if (path.fill) classes.push("is-fill");
  if (path.dashed) classes.push("is-dashed");
  return classes.join(" ");
}

function pointTone(point: DiagramPoint): DiagramTone {
  return point.tone ?? "primary";
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select";
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (event: MediaQueryListEvent) => {
      setReduced(event.matches);
    };
    setReduced(media.matches);
    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    }
    media.addListener(onChange);
    return () => media.removeListener(onChange);
  }, []);

  return reduced;
}

export function ExplainerDiagram({ doc }: Props) {
  const uid = useId();
  const reducedMotion = usePrefersReducedMotion();
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const initialLayers = useMemo(
    () => doc.layers.map((layer) => layer.id),
    [doc.layers],
  );

  const [visibleLayerIds, setVisibleLayerIds] = useState<string[]>(initialLayers);
  const [selectedPointId, setSelectedPointId] = useState<string | null>(
    doc.points[0]?.id ?? null,
  );
  const [activeStepIndex, setActiveStepIndex] = useState<number>(-1);
  const [view, setView] = useState<ViewState>({ scale: 1, x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);

  const visibleLayerSet = useMemo(
    () => new Set(visibleLayerIds),
    [visibleLayerIds],
  );

  const activeStep = activeStepIndex >= 0 ? doc.steps[activeStepIndex] : undefined;
  const focusSet = useMemo(
    () => new Set(activeStep?.focus ?? []),
    [activeStep],
  );

  const visiblePoints = useMemo(
    () =>
      doc.points.filter(
        (point) => !point.layer || visibleLayerSet.has(point.layer),
      ),
    [doc.points, visibleLayerSet],
  );

  const visiblePointIds = useMemo(
    () => new Set(visiblePoints.map((point) => point.id)),
    [visiblePoints],
  );

  const effectiveSelectedPointId =
    selectedPointId && visiblePointIds.has(selectedPointId)
      ? selectedPointId
      : visiblePoints[0]?.id ?? null;

  const selectedPoint = useMemo(
    () => visiblePoints.find((point) => point.id === effectiveSelectedPointId) ?? null,
    [visiblePoints, effectiveSelectedPointId],
  );

  const pointIndexById = useMemo(() => {
    const map = new Map<string, number>();
    visiblePoints.forEach((point, index) => {
      map.set(point.id, index + 1);
    });
    return map;
  }, [visiblePoints]);

  const gridLines = useMemo(() => {
    const verticals: number[] = [];
    const horizontals: number[] = [];
    for (let x = 0; x <= doc.viewBox.w; x += GRID_SIZE) verticals.push(x);
    for (let y = 0; y <= doc.viewBox.h; y += GRID_SIZE) horizontals.push(y);
    return { verticals, horizontals };
  }, [doc.viewBox.h, doc.viewBox.w]);

  const statusLabel =
    doc.reviewStatus === "approved"
      ? "Проверено преподавателем"
      : "ТРЕБУЕТ ПРОВЕРКИ ПРЕПОДАВАТЕЛЕМ";

  const statusTone =
    doc.reviewStatus === "approved" ? "is-approved" : "is-review";

  const motionClass = reducedMotion ? "is-reduced-motion" : "is-animated";

  function resetView() {
    setView({ scale: 1, x: 0, y: 0 });
  }

  function zoomBy(delta: number) {
    setView((current) => ({
      ...current,
      scale: clamp(Number((current.scale + delta).toFixed(2)), MIN_SCALE, MAX_SCALE),
    }));
  }

  useEffect(() => {
    const node = viewportRef.current;
    if (!node) return;

    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const delta = event.deltaY < 0 ? SCALE_STEP : -SCALE_STEP;
      setView((current) => ({
        ...current,
        scale: clamp(Number((current.scale + delta).toFixed(2)), MIN_SCALE, MAX_SCALE),
      }));
    };

    node.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      node.removeEventListener("wheel", onWheel);
    };
  }, []);

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const target = event.target;
    if (target instanceof HTMLElement && target.closest("button, a, input")) {
      return;
    }
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: view.x,
      originY: view.y,
    };
    setIsPanning(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    setView((current) => ({ ...current, x: drag.originX + dx, y: drag.originY + dy }));
  }

  function handlePointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setIsPanning(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function handleViewportKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (isTypingTarget(event.target)) return;
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      zoomBy(SCALE_STEP);
    } else if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      zoomBy(-SCALE_STEP);
    } else if (event.key === "0") {
      event.preventDefault();
      resetView();
    }
  }

  function toggleLayer(layerId: string) {
    setVisibleLayerIds((current) => {
      if (current.includes(layerId)) {
        if (current.length === 1) return current;
        return current.filter((id) => id !== layerId);
      }
      return [...current, layerId];
    });
  }

  function selectPoint(pointId: string) {
    setSelectedPointId(pointId);
  }

  function goToStep(nextIndex: number) {
    const clampedIndex = clamp(nextIndex, -1, doc.steps.length - 1);
    setActiveStepIndex(clampedIndex);
    const nextStep = clampedIndex >= 0 ? doc.steps[clampedIndex] : undefined;
    if (nextStep?.focus?.length) {
      const firstFocus = nextStep.focus.find((id) => visiblePointIds.has(id));
      if (firstFocus) setSelectedPointId(firstFocus);
    }
  }

  function resetSteps() {
    setActiveStepIndex(-1);
    setSelectedPointId(visiblePoints[0]?.id ?? null);
  }

  const svgTitleId = `${uid}-title`;
  const svgDescId = `${uid}-desc`;

  return (
    <section className={`explain-diagram ${motionClass}`}>
      <header className="explain-diagram__header">
        <div className="explain-diagram__heading">
          <p className="explain-kicker">{doc.category} / {doc.specialtyLabel}</p>
          <h2 className="explain-diagram__title">{doc.title}</h2>
          <p className="explain-diagram__subtitle">{doc.subtitle}</p>
          <p className="explain-diagram__version">Версия: {doc.version}</p>
        </div>
        <div className={`explain-status ${statusTone}`} role="status" aria-live="polite">
          <span className="explain-status__label">{statusLabel}</span>
          <p className="explain-status__note">{doc.reviewNote}</p>
        </div>
      </header>

      <div className="explain-diagram__layout">
        <div className="explain-canvas-panel">
          <div className="explain-toolbar" aria-label="Управление схемой">
            <div className="explain-toolbar__group">
              <span className="explain-toolbar__label">Масштаб</span>
              <button
                type="button"
                className="explain-btn"
                onClick={() => zoomBy(SCALE_STEP)}
                aria-label="Увеличить масштаб схемы"
              >
                +
              </button>
              <button
                type="button"
                className="explain-btn"
                onClick={() => zoomBy(-SCALE_STEP)}
                aria-label="Уменьшить масштаб схемы"
              >
                −
              </button>
              <button
                type="button"
                className="explain-btn"
                onClick={resetView}
                aria-label="Сбросить масштаб и положение схемы"
              >
                Сброс
              </button>
              <span className="explain-toolbar__value" aria-live="polite">
                {Math.round(view.scale * 100)}%
              </span>
            </div>
            <p className="explain-toolbar__hint">
              Перетаскивайте схему мышью. Колесо мыши с Ctrl увеличивает или уменьшает масштаб.
              Клавиши: +, −, 0.
            </p>
          </div>

          <div
            ref={viewportRef}
            className={`explain-viewport ${isPanning ? "is-panning" : ""}`}
            tabIndex={0}
            role="group"
            aria-label={`Интерактивная схема: ${doc.title}`}
            aria-describedby={`${uid}-viewport-help`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            onPointerLeave={handlePointerEnd}
            onKeyDown={handleViewportKeyDown}
          >
            <span id={`${uid}-viewport-help`} className="sr-only">
              Используйте кнопки масштаба или клавиши плюс, минус и ноль. Для перемещения
              перетащите схему мышью.
            </span>
            <svg
              className="explain-svg"
              viewBox={`0 0 ${doc.viewBox.w} ${doc.viewBox.h}`}
              role="img"
              aria-labelledby={svgTitleId}
              aria-describedby={svgDescId}
            >
              <title id={svgTitleId}>{doc.title}</title>
              <desc id={svgDescId}>{doc.subtitle}</desc>
              <defs>
                <pattern
                  id={`${uid}-grid`}
                  width={GRID_SIZE}
                  height={GRID_SIZE}
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d={`M ${GRID_SIZE} 0 L 0 0 0 ${GRID_SIZE}`}
                    fill="none"
                    className="explain-grid__pattern"
                  />
                </pattern>
              </defs>

              <g
                className="explain-svg__scene"
                transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}
                style={{ transformOrigin: "center center" }}
              >
                <rect
                  x={0}
                  y={0}
                  width={doc.viewBox.w}
                  height={doc.viewBox.h}
                  className="explain-canvas-bg"
                />
                <rect
                  x={0}
                  y={0}
                  width={doc.viewBox.w}
                  height={doc.viewBox.h}
                  fill={`url(#${uid}-grid)`}
                  className="explain-grid"
                />

                {gridLines.verticals.map((x) => (
                  <g key={`vx-${x}`}>
                    <line
                      x1={x}
                      y1={0}
                      x2={x}
                      y2={8}
                      className="explain-tick"
                    />
                    <line
                      x1={x}
                      y1={doc.viewBox.h}
                      x2={x}
                      y2={doc.viewBox.h - 8}
                      className="explain-tick"
                    />
                    {x % 80 === 0 && (
                      <text x={x + 2} y={16} className="explain-tick-label">
                        {x}
                      </text>
                    )}
                  </g>
                ))}
                {gridLines.horizontals.map((y) => (
                  <g key={`hy-${y}`}>
                    <line
                      x1={0}
                      y1={y}
                      x2={8}
                      y2={y}
                      className="explain-tick"
                    />
                    <line
                      x1={doc.viewBox.w}
                      y1={y}
                      x2={doc.viewBox.w - 8}
                      y2={y}
                      className="explain-tick"
                    />
                    {y % 80 === 0 && (
                      <text x={4} y={y - 4} className="explain-tick-label">
                        {y}
                      </text>
                    )}
                  </g>
                ))}

                <rect
                  x={8}
                  y={8}
                  width={doc.viewBox.w - 16}
                  height={doc.viewBox.h - 16}
                  className="explain-frame"
                />

                {doc.layers.map((layer) => {
                  const active = visibleLayerSet.has(layer.id);
                  return (
                    <g
                      key={layer.id}
                      className={`explain-layer ${active ? "is-visible" : "is-hidden"}`}
                      aria-hidden={!active}
                    >
                      {layer.paths.map((path, index) => (
                        <path
                          key={`${layer.id}-${index}`}
                          d={path.d}
                          className={pathClass(path)}
                          style={{ strokeWidth: path.width ?? 1.4 }}
                          vectorEffect="non-scaling-stroke"
                        />
                      ))}
                    </g>
                  );
                })}

                {visiblePoints.map((point) => {
                  const index = pointIndexById.get(point.id) ?? 0;
                  const selected = point.id === effectiveSelectedPointId;
                  const mutedByStep = focusSet.size > 0 && !focusSet.has(point.id);
                  const anchorX = point.x + BALLOON_OFFSET_X;
                  const anchorY = point.y + BALLOON_OFFSET_Y;
                  const label = point.short ?? point.label;
                  const pointClasses = [
                    "explain-point",
                    toneClass(pointTone(point)),
                    selected ? "is-selected" : "",
                    mutedByStep ? "is-muted" : "",
                  ]
                    .filter(Boolean)
                    .join(" ");

                  return (
                    <g key={point.id} className={pointClasses}>
                      <line
                        x1={point.x}
                        y1={point.y}
                        x2={anchorX}
                        y2={anchorY}
                        className="explain-callout-line"
                        vectorEffect="non-scaling-stroke"
                      />
                      <circle
                        cx={point.x}
                        cy={point.y}
                        r={3}
                        className="explain-point__dot"
                      />
                      <foreignObject
                        x={anchorX - 16}
                        y={anchorY - 16}
                        width={220}
                        height={56}
                        className="explain-point__fo"
                      >
                        <div className="explain-point__label-wrap">
                          <button
                            type="button"
                            className={`explain-point__button ${selected ? "is-selected" : ""}`}
                            aria-label={`Точка ${index}: ${point.label}`}
                            aria-pressed={selected}
                            onClick={() => selectPoint(point.id)}
                          >
                            <span className="explain-point__num">{index}</span>
                            <span className="explain-point__text">{label}</span>
                          </button>
                        </div>
                      </foreignObject>
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>

          <div className="explain-legend" aria-label="Легенда">
            <span className="explain-legend__title">Легенда</span>
            <ul className="explain-legend__list">
              {doc.legend.map((item) => (
                <li key={`${item.label}-${item.tone}`} className="explain-legend__item">
                  <span
                    className={`explain-legend__swatch ${toneClass(item.tone)}`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <aside className="explain-side" aria-label="Панель разбора схемы">
          <section className="explain-panel">
            <h3 className="explain-panel__title">Выбранная точка</h3>
            <div className="explain-panel__body" aria-live="polite">
              {selectedPoint ? (
                <div className="explain-detail-card">
                  <p className="explain-detail-card__eyebrow">
                    Точка {pointIndexById.get(selectedPoint.id) ?? "—"}
                  </p>
                  <p className="explain-detail-card__label">{selectedPoint.label}</p>
                  <p className="explain-detail-card__description">
                    {selectedPoint.description}
                  </p>
                  {selectedPoint.requiresReview && (
                    <p className="explain-detail-card__review">ТРЕБУЕТ ПРОВЕРКИ</p>
                  )}
                </div>
              ) : (
                <p className="explain-panel__placeholder">
                  Выберите точку на схеме или шаг разбора.
                </p>
              )}
            </div>
          </section>

          <section className="explain-panel">
            <div className="explain-panel__head">
              <h3 className="explain-panel__title">Слои</h3>
              <p className="explain-panel__meta">
                Включено: {visibleLayerIds.length} из {doc.layers.length}
              </p>
            </div>
            <div className="explain-layers" role="group" aria-label="Слои схемы">
              {doc.layers.map((layer) => {
                const active = visibleLayerSet.has(layer.id);
                return (
                  <button
                    key={layer.id}
                    type="button"
                    className={`explain-layer-toggle ${active ? "is-active" : ""}`}
                    aria-pressed={active}
                    aria-label={`Слой: ${layer.label}`}
                    onClick={() => toggleLayer(layer.id)}
                  >
                    <span className="explain-layer-toggle__name">{layer.label}</span>
                    {layer.hint && (
                      <span className="explain-layer-toggle__hint">{layer.hint}</span>
                    )}
                  </button>
                );
              })}
            </div>
            <p className="explain-panel__note">Минимум один слой всегда остается включённым.</p>
          </section>

          <section className="explain-panel">
            <div className="explain-panel__head">
              <h3 className="explain-panel__title">Пошаговый разбор</h3>
              <p className="explain-panel__meta">
                {activeStepIndex >= 0
                  ? `${activeStepIndex + 1} / ${doc.steps.length}`
                  : `0 / ${doc.steps.length}`}
              </p>
            </div>
            {activeStep ? (
              <div className="explain-step" aria-live="polite">
                <p className="explain-step__title">{activeStep.title}</p>
                <p className="explain-step__text">{activeStep.text}</p>
              </div>
            ) : (
              <p className="explain-panel__placeholder">
                Нажмите «Далее», чтобы пройти схему по шагам.
              </p>
            )}
            <div className="explain-step-controls">
              <button
                type="button"
                className="explain-btn"
                onClick={() => goToStep(activeStepIndex - 1)}
                disabled={activeStepIndex <= 0}
                aria-label="Предыдущий шаг разбора"
              >
                Назад
              </button>
              <button
                type="button"
                className="explain-btn explain-btn--primary"
                onClick={() => goToStep(activeStepIndex + 1)}
                disabled={activeStepIndex >= doc.steps.length - 1}
                aria-label="Следующий шаг разбора"
              >
                Далее
              </button>
              <button
                type="button"
                className="explain-btn"
                onClick={resetSteps}
                aria-label="Сбросить пошаговый разбор"
              >
                Сброс
              </button>
            </div>
          </section>
        </aside>
      </div>

      <div className="explain-meta-grid">
        <section className="explain-panel">
          <h3 className="explain-panel__title">Ограничения</h3>
          <ul className="explain-list">
            {doc.limitations.map((item, index) => (
              <li key={`${index}-${item}`}>{item}</li>
            ))}
          </ul>
        </section>

        <section className="explain-panel">
          <h3 className="explain-panel__title">Источники</h3>
          <ul className="explain-sources">
            {doc.sources.map((source, index) => (
              <li key={`${index}-${source.label}`} className="explain-sources__item">
                <span className="explain-sources__label">
                  {source.url ? (
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="explain-link"
                    >
                      {source.label}
                    </a>
                  ) : (
                    source.label
                  )}
                </span>
                {source.note && <span className="explain-sources__note">{source.note}</span>}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <p className="explain-disclaimer" role="note">
        Учебная схема. Не для диагностики. ТРЕБУЕТ ПРОВЕРКИ ПРЕПОДАВАТЕЛЕМ.
      </p>
    </section>
  );
}
