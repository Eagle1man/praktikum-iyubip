import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createScene } from "./engine";
import type { Model3D, ProjectedAnchor, SceneHandle } from "./types";
import "./atlas-viewer-3d.css";

interface AtlasViewer3DProps {
  model: Model3D;
  /** Вызывается, если WebGL недоступен: родитель покажет 2D-пластину. */
  onUnavailable?: () => void;
}

interface LabelLayout {
  id: string;
  x: number;
  y: number;
  visible: boolean;
}

function layoutsEqual(a: LabelLayout[], b: LabelLayout[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const A = a[i];
    const B = b[i];
    // Округление до пикселя, чтобы не перерисовывать React на каждый субпиксельный сдвиг.
    if (
      A.id !== B.id ||
      A.visible !== B.visible ||
      Math.round(A.x) !== Math.round(B.x) ||
      Math.round(A.y) !== Math.round(B.y)
    ) {
      return false;
    }
  }
  return true;
}

export function AtlasViewer3D({ model, onUnavailable }: AtlasViewer3DProps): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<SceneHandle | null>(null);
  const rafRef = useRef<number | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const layoutRef = useRef<LabelLayout[]>([]);
  const onUnavailableRef = useRef(onUnavailable);
  onUnavailableRef.current = onUnavailable;

  const [unavailable, setUnavailable] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [cutaway, setCutaway] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [labelLayout, setLabelLayout] = useState<LabelLayout[]>([]);
  const [anchorDots, setAnchorDots] = useState<ProjectedAnchor[]>([]);
  const [sceneTick, setSceneTick] = useState(0);

  // Синхронизация ref с состоянием, чтобы rAF-цикл видел актуальный выбор
  // без пересоздания сцены.
  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  // Отслеживаем системную настройку уменьшения движения.
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  // При смене модели сбрасываем локальное состояние интерфейса.
  useEffect(() => {
    setActiveId(null);
    activeIdRef.current = null;
    setCutaway(false);
    setAutoRotate(false);
    setLabelLayout([]);
    layoutRef.current = [];
    setAnchorDots([]);
  }, [model.id]);

  // Создание/пересоздание сцены. При ошибке (нет WebGL) сообщаем родителю.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;
    setUnavailable(false);

    try {
      const handle = createScene(canvas, model, { reducedMotion });
      if (disposed) {
        handle.dispose();
        return;
      }
      handleRef.current = handle;
      // Начальное состояние сцены после (пере)создания.
      handle.setCutaway(false);
      handle.setAutoRotate(false);
      setCutaway(false);
      setAutoRotate(false);
      setActiveId(null);
      activeIdRef.current = null;
      // Сигналим rAF-циклу, что сцена готова (важно при headless/virtual-time).
      setSceneTick((n) => n + 1);
    } catch (error) {
      // Причина отказа важна для диагностики на конкретном устройстве:
      // «нет WebGL» и «сломалась модель» требуют разных действий.
      console.error("Не удалось создать 3D-сцену:", error);
      handleRef.current = null;
      setUnavailable(true);
      onUnavailableRef.current?.();
      return;
    }

    return () => {
      disposed = true;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      const handle = handleRef.current;
      handleRef.current = null;
      if (handle) {
        handle.dispose();
      }
    };
  }, [model, reducedMotion]);

  // rAF-цикл: проецирует якоря и применяет DOM-подписи без гонок.
  useEffect(() => {
    if (unavailable) return;

    const tick = () => {
      const handle = handleRef.current;
      const wrap = wrapRef.current;
      if (handle && wrap) {
        const projected = handle.projectAnchors();
        const width = wrap.clientWidth;
        const height = wrap.clientHeight;

        // Видимые точки: перед камерой и с конечными экранными координатами.
        // Грубая отсечка "обратной стороны" — только через visible из проекции
        // (z в NDC), чтобы не скрыть всё на пограничных ракурсах.
        const visible = projected.filter(
          (point) =>
            point.visible &&
            Number.isFinite(point.x) &&
            Number.isFinite(point.y) &&
            point.x >= -40 &&
            point.x <= width + 40 &&
            point.y >= -40 &&
            point.y <= height + 40,
        );

        // Детерминированная раскладка без наложений: сортировка по Y,
        // минимальный вертикальный шаг 26px, затем прижатие к границам.
        const sorted = [...visible].sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
        const minY = 14;
        const maxY = Math.max(minY, height - 14);
        const step = 26;
        const placed: LabelLayout[] = [];

        let nextY = minY;
        for (const point of sorted) {
          const y = Math.min(maxY, Math.max(nextY, point.y));
          // Подпись рисуется справа от якоря (+10px transform), поэтому
          // прижимаем X, чтобы текст не уходил за правый край контейнера.
          const maxLabelX = Math.max(0, width - 160);
          const x = Math.max(0, Math.min(point.x, maxLabelX));
          placed.push({ id: point.id, x, y, visible: true });
          nextY = y + step;
        }

        // Если нижние подписи упёрлись в край, поджимаем вверх одним проходом.
        let overflow = 0;
        if (placed.length > 0) {
          const last = placed[placed.length - 1];
          overflow = Math.max(0, last.y - maxY);
        }
        const nextLayout: LabelLayout[] =
          overflow > 0
            ? placed.map((item) => ({ ...item, y: Math.max(minY, item.y - overflow) }))
            : placed;

        // Обновляем состояние только при реальном изменении, чтобы не дёргать React.
        if (!layoutsEqual(layoutRef.current, nextLayout)) {
          layoutRef.current = nextLayout;
          setLabelLayout(nextLayout);
        }

        // Точки-якоря обновляем тоже по изменению (округление по пикселю).
        setAnchorDots((prev) => {
          if (prev.length !== projected.length) return projected;
          for (let i = 0; i < prev.length; i += 1) {
            const A = prev[i];
            const B = projected[i];
            if (
              A.id !== B.id ||
              A.visible !== B.visible ||
              Math.round(A.x) !== Math.round(B.x) ||
              Math.round(A.y) !== Math.round(B.y)
            ) {
              return projected;
            }
          }
          return prev;
        });
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    // Сразу делаем один проход, чтобы подписи появились даже если rAF
    // задерживается (headless/virtual-time) или сцена только что создалась.
    tick();
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [unavailable, model.id, sceneTick]);

  const selectAnchor = useCallback((id: string | null) => {
    setActiveId(id);
    activeIdRef.current = id;
    handleRef.current?.setActiveAnchor(id);
  }, []);

  const handleLabelClick = useCallback(
    (id: string) => {
      selectAnchor(id);
    },
    [selectAnchor],
  );

  const handleListClick = useCallback(
    (id: string) => {
      // Повторный клик снимает выбор.
      const next = activeIdRef.current === id ? null : id;
      selectAnchor(next);
    },
    [selectAnchor],
  );

  const onToggleCutaway = useCallback(() => {
    setCutaway((prev) => {
      const next = !prev;
      handleRef.current?.setCutaway(next);
      return next;
    });
  }, []);

  const onToggleAutoRotate = useCallback(() => {
    if (reducedMotion) return;
    setAutoRotate((prev) => {
      const next = !prev;
      handleRef.current?.setAutoRotate(next);
      return next;
    });
  }, [reducedMotion]);

  const onReset = useCallback(() => {
    handleRef.current?.resetView();
    handleRef.current?.setCutaway(false);
    handleRef.current?.setAutoRotate(false);
    setCutaway(false);
    setAutoRotate(false);
    // Выбор подписи оставляем: пользователю удобнее не терять контекст.
  }, []);

  // Если автовращение было включено, а пользователь включил reduced-motion,
  // останавливаем его и в сцене, и в UI.
  useEffect(() => {
    if (reducedMotion && autoRotate) {
      setAutoRotate(false);
      handleRef.current?.setAutoRotate(false);
    }
  }, [reducedMotion, autoRotate]);

  const activeAnchor = useMemo(
    () => model.anchors.find((a) => a.id === activeId) ?? null,
    [model.anchors, activeId],
  );

  const visibleIds = useMemo(() => new Set(labelLayout.map((l) => l.id)), [labelLayout]);
  const dotById = useMemo(() => {
    const map = new Map<string, ProjectedAnchor>();
    for (const d of anchorDots) map.set(d.id, d);
    return map;
  }, [anchorDots]);

  if (unavailable) {
    return (
      <div className="atlas-viewer3d" aria-label={model.title}>
        <div className="atlas-viewer3d__meta">
          <span className="atlas-viewer3d__badge">3D-схема · учебная</span>
          <p className="atlas-viewer3d__disclaimer">
            <strong>Стилизованная модель, не данные пациента.</strong> Требует проверки преподавателем.
          </p>
        </div>
        <div className="atlas-viewer3d__fallback" role="status">
          <p className="atlas-viewer3d__fallback-title">3D-просмотр недоступен</p>
          <p>
            В этом браузере не удалось инициализировать WebGL. Показана запасная 2D-пластина
            (если она предусмотрена страницей).
          </p>
        </div>
        {model.limitations.length > 0 && (
          <div className="atlas-viewer3d__limitations">
            <p className="atlas-viewer3d__limitations-title">Ограничения модели</p>
            <ul className="atlas-viewer3d__limitations-list">
              {model.limitations.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="atlas-viewer3d">
      <div className="atlas-viewer3d__meta">
        <span className="atlas-viewer3d__badge">3D-схема · учебная</span>
        <p className="atlas-viewer3d__disclaimer">
          <strong>Стилизованная модель, не данные пациента.</strong> Требует проверки преподавателем.
        </p>
      </div>

      <div className="atlas-viewer3d__toolbar" aria-label="Управление 3D-моделью">
        <div className="atlas-viewer3d__toolbar-group">
          {model.cutaway && (
            <button
              type="button"
              className={`atlas-viewer3d__btn${cutaway ? " is-pressed" : ""}`}
              aria-pressed={cutaway}
              aria-label="Показать разрез модели"
              onClick={onToggleCutaway}
            >
              Разрез
            </button>
          )}
          <button
            type="button"
            className={`atlas-viewer3d__btn${autoRotate ? " is-pressed" : ""}`}
            aria-pressed={autoRotate}
            aria-label="Автовращение модели"
            onClick={onToggleAutoRotate}
            disabled={reducedMotion}
            title={reducedMotion ? "Автовращение недоступно при включённом уменьшении движения" : undefined}
          >
            Автовращение
          </button>
          <button
            type="button"
            className="atlas-viewer3d__btn"
            aria-label="Сбросить положение камеры"
            onClick={onReset}
          >
            Сброс
          </button>
        </div>
        <p className="atlas-viewer3d__hint">
          Один палец — вращение, два — масштаб. Мышь: перетаскивание — вращение, колесо — масштаб.
        </p>
      </div>

      <div className="atlas-viewer3d__layout">
        <div className="atlas-viewer3d__stage">
          <div className="atlas-viewer3d__canvas-wrap" ref={wrapRef}>
            <canvas
              ref={canvasRef}
              className="atlas-viewer3d__canvas"
              role="img"
              aria-label={`${model.title}. Интерактивная 3D-схема.`}
              tabIndex={0}
            />
            <div className="atlas-viewer3d__overlay">
              {anchorDots.map((dot) => {
                const isActive = dot.id === activeId;
                const isVisible = dot.visible;
                return (
                  <span
                    key={`dot-${dot.id}`}
                    aria-hidden="true"
                    className={[
                      "atlas-viewer3d__anchor-dot",
                      isActive ? "is-active" : "",
                      !isVisible ? "is-hidden" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    style={{ left: `${dot.x}px`, top: `${dot.y}px` }}
                  />
                );
              })}
              {labelLayout.map((item) => {
                const isActive = item.id === activeId;
                const dot = dotById.get(item.id);
                const anchorX = dot ? dot.x : item.x;
                const anchorY = dot ? dot.y : item.y;
                // Линия-выноска: от точки якоря до левого края подписи.
                // Подпись сдвинута CSS-transform на +10px, поэтому целимся в (item.x + 10, item.y).
                const labelEdgeX = item.x + 10;
                const labelEdgeY = item.y;
                return (
                  <span key={`leader-${item.id}`}>
                    <svg
                      aria-hidden="true"
                      className={[
                        "atlas-viewer3d__leader-line",
                        isActive ? "is-active" : "",
                        !item.visible ? "is-hidden" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      style={{
                        position: "absolute",
                        left: 0,
                        top: 0,
                        width: "100%",
                        height: "100%",
                        overflow: "visible",
                        pointerEvents: "none",
                      }}
                    >
                      <line
                        x1={anchorX}
                        y1={anchorY}
                        x2={labelEdgeX}
                        y2={labelEdgeY}
                        stroke={isActive ? "var(--primary)" : "var(--line-3)"}
                        strokeWidth={isActive ? 1.5 : 1}
                      />
                    </svg>
                    <button
                      type="button"
                      className={[
                        "atlas-viewer3d__label",
                        isActive ? "is-active" : "",
                        !item.visible ? "is-hidden" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      style={{ left: `${item.x}px`, top: `${item.y}px` }}
                      onClick={() => handleLabelClick(item.id)}
                      aria-pressed={isActive}
                      aria-label={model.anchors.find((a) => a.id === item.id)?.label ?? item.id}
                    >
                      <span className="atlas-viewer3d__label-dot" aria-hidden="true" />
                      <span className="atlas-viewer3d__label-text">
                        {model.anchors.find((a) => a.id === item.id)?.label ?? item.id}
                      </span>
                    </button>
                  </span>
                );
              })}
            </div>
          </div>
          <p className="atlas-viewer3d__canvas-hint">
            Перетаскивайте для поворота. Колёсико — масштаб. Кнопки — сброс/автовращение/разрез.
          </p>
        </div>

        <aside className="atlas-viewer3d__side" aria-label="Подписи к модели">
          <div className="atlas-viewer3d__side-head">
            <p className="atlas-viewer3d__side-title">Подписи</p>
            <span className="atlas-viewer3d__side-count">{model.anchors.length}</span>
          </div>
          <ul className="atlas-viewer3d__list">
            {model.anchors.map((anchor, index) => {
              const isActive = anchor.id === activeId;
              const isVisible = visibleIds.has(anchor.id);
              return (
                <li key={anchor.id}>
                  <button
                    type="button"
                    className={`atlas-viewer3d__list-item${isActive ? " is-active" : ""}`}
                    onClick={() => handleListClick(anchor.id)}
                    aria-pressed={isActive}
                    aria-label={`${anchor.label}${!isVisible ? " (сейчас скрыта на виде)" : ""}`}
                  >
                    <span className="atlas-viewer3d__list-num">{index + 1}.</span>
                    <span className="atlas-viewer3d__list-name">{anchor.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {activeAnchor ? (
            <div className="atlas-viewer3d__details" aria-live="polite">
              <p className="atlas-viewer3d__details-title">{activeAnchor.label}</p>
              <p className="atlas-viewer3d__details-text">{activeAnchor.description}</p>
              {activeAnchor.requiresReview && (
                <p className="atlas-viewer3d__details-text">
                  <strong>Требует проверки преподавателем.</strong>
                </p>
              )}
            </div>
          ) : (
            <p className="atlas-viewer3d__details-empty">
              Выберите подпись на модели или в списке, чтобы увидеть пояснение.
            </p>
          )}
        </aside>
      </div>

      {model.limitations.length > 0 && (
        <div className="atlas-viewer3d__limitations">
          <p className="atlas-viewer3d__limitations-title">Ограничения модели</p>
          <ul className="atlas-viewer3d__limitations-list">
            {model.limitations.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
