import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PLATE_MARKUP, PLATE_URL } from "./assets";
import type { AtlasEntry, AtlasView } from "./types";
import "./atlas-plate-3d.css";

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;
const ZOOM_STEP = 0.25;
const MAX_TILT = 7;

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

interface AtlasPlate3DProps {
  entry: AtlasEntry;
}

/**
 * Просмотрщик анатомической пластины с 2.5D-подачей.
 *
 * Плоское SVG/изображение поворачивается в 3D по указателю, чтобы пластина
 * читалась как физическая вклейка, но подписи и масштабирование остаются
 * плоскими и точными (как в обычном просмотрщике).
 */
/**
 * Текст подписи из SVG.
 *
 * В исходных пластинах длинные подписи разбиты на несколько <tspan> для переноса
 * строки. textContent склеивает их без пробела («Левая общаясонная артерия»),
 * поэтому собираем построчно и соединяем пробелом.
 */
function readLabelText(node: SVGTextElement): string {
  const parts = Array.from(node.querySelectorAll("tspan"))
    .map((span) => (span.textContent ?? "").trim())
    .filter(Boolean);
  const raw = parts.length > 1 ? parts.join(" ") : (node.textContent ?? "");
  return raw.replace(/\s+/g, " ").trim();
}

export function AtlasPlate3D({ entry }: AtlasPlate3DProps) {  const views: AtlasView[] = useMemo(
    () =>
      entry.views && entry.views.length > 0
        ? entry.views
        : [{ id: entry.id, title: entry.title, file: entry.file, pageUrl: entry.pageUrl }],
    [entry],
  );

  const [viewId, setViewId] = useState(views[0].id);
  const view = views.find((item) => item.id === viewId) ?? views[0];

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState<number | null>(null);
  const [labels, setLabels] = useState<string[]>([]);
  const [reducedMotion, setReducedMotion] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  const labelNodes = useRef<SVGTextElement[]>([]);
  const dragState = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    panX: number;
    panY: number;
  } | null>(null);

  const markup = PLATE_MARKUP[view.file];
  const imageUrl = PLATE_URL[view.file];
  const isInline = entry.mode === "inline" && Boolean(markup);

  // Отслеживаем системную настройку, чтобы не навязывать движение пользователю.
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  // Сброс масштаба и сбор подписей при смене пластины/проекции.
  useEffect(() => {
    setActive(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });

    const stage = stageRef.current;
    if (!stage) {
      setLabels([]);
      labelNodes.current = [];
      return;
    }

    const svg = stage.querySelector("svg");
    if (!svg) {
      setLabels([]);
      labelNodes.current = [];
      return;
    }

    // getClientRects() отсекает <switch>-варианты, которые браузер не отрисовал,
    // поэтому в список попадают только реально видимые подписи текущей проекции.
    const visible = Array.from(svg.querySelectorAll("text")).filter(
      (node) => node.getClientRects().length > 0 && (node.textContent ?? "").trim().length > 0,
    ) as SVGTextElement[];

    labelNodes.current = visible;
    setLabels(visible.map(readLabelText));
  }, [view.file, isInline]);

  // Подсветка выбранной подписи делается классом, чтобы не трогать исходный SVG.
  useEffect(() => {
    labelNodes.current.forEach((node, index) => {
      node.classList.toggle("atlas-label--active", index === active);
    });
  }, [active, labels]);

  // Масштаб по колесу только с Ctrl/Cmd, иначе страница теряет обычную прокрутку.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      setZoom((current) => clampZoom(Number((current * factor).toFixed(3))));
    };

    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, []);

  const applyTilt = useCallback((rotateX: number, rotateY: number) => {
    const tilt = tiltRef.current;
    if (!tilt) return;
    tilt.style.transform = `rotateX(${rotateX}deg) rotateY(${rotateY}deg) translateZ(0)`;
  }, []);

  const resetTilt = useCallback(() => {
    applyTilt(0, 0);
  }, [applyTilt]);

  // При включённой настройке reduced-motion сразу фиксируем нейтральное положение.
  useEffect(() => {
    if (reducedMotion) resetTilt();
  }, [reducedMotion, resetTilt]);

  const reset = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setActive(null);
  }, []);

  const onTiltPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion || dragState.current) return;
    if (event.pointerType !== "mouse") return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const relativeX = (event.clientX - rect.left) / rect.width;
    const relativeY = (event.clientY - rect.top) / rect.height;
    const rotateY = (relativeX - 0.5) * MAX_TILT * 2;
    const rotateX = (0.5 - relativeY) * MAX_TILT * 2;
    applyTilt(rotateX, rotateY);
  };

  const onTiltPointerLeave = () => {
    if (!reducedMotion) resetTilt();
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1) return;
    dragState.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      panX: pan.x,
      panY: pan.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragState.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setPan({
      x: drag.panX + (event.clientX - drag.startX),
      y: drag.panY + (event.clientY - drag.startY),
    });
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragState.current?.pointerId === event.pointerId) {
      dragState.current = null;
    }
  };

  const onStageClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!isInline) return;
    const target = event.target as Element;
    const textNode = target.closest("text");
    if (!textNode) {
      setActive(null);
      return;
    }
    const index = labelNodes.current.indexOf(textNode as SVGTextElement);
    if (index >= 0) setActive(index);
  };

  return (
    <div className="atlas-plate3d">
      {views.length > 1 && (
        <div className="atlas-plate3d__views" role="group" aria-label="Проекция">
          {views.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`atlas-plate3d__view${item.id === view.id ? " is-active" : ""}`}
              aria-pressed={item.id === view.id}
              onClick={() => setViewId(item.id)}
            >
              {item.title}
            </button>
          ))}
        </div>
      )}

      <div className="atlas-plate3d__toolbar">
        <span className="atlas-plate3d__toolbar-label">Масштаб</span>
        <div className="atlas-plate3d__zoom" role="group" aria-label="Масштаб изображения">
          <button
            type="button"
            onClick={() => setZoom((z) => clampZoom(Number((z - ZOOM_STEP).toFixed(2))))}
            disabled={zoom <= MIN_ZOOM}
            aria-label="Уменьшить масштаб"
          >
            −
          </button>
          <output className="atlas-plate3d__zoom-value mono" aria-live="polite">
            {Math.round(zoom * 100)}%
          </output>
          <button
            type="button"
            onClick={() => setZoom((z) => clampZoom(Number((z + ZOOM_STEP).toFixed(2))))}
            disabled={zoom >= MAX_ZOOM}
            aria-label="Увеличить масштаб"
          >
            +
          </button>
          <button type="button" onClick={reset} className="atlas-plate3d__reset">
            Сброс
          </button>
        </div>
        <p className="atlas-plate3d__hint">
          {entry.mode === "inline"
            ? "Нажмите на подпись, чтобы выделить её. Перетаскивание — при увеличении."
            : "Масштабирование доступно. Подписи доступны в виде списка."}
        </p>
      </div>

      <div className="atlas-plate3d__layout">
        <div className="atlas-plate3d__perspective" onPointerMove={onTiltPointerMove} onPointerLeave={onTiltPointerLeave}>
          <div ref={tiltRef} className="atlas-plate3d__tilt">
            <div
              ref={stageRef}
              className={`atlas-plate3d__stage${active !== null ? " is-focused" : ""}${zoom > 1 ? " is-zoomed" : ""}`}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onClick={onStageClick}
              role="img"
              aria-label={`${entry.title}. ${view.title}`}
            >
              <div
                className="atlas-plate3d__canvas"
                style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
              >
                {isInline ? (
                  <div className="atlas-plate3d__svg" dangerouslySetInnerHTML={{ __html: markup }} />
                ) : (
                  <img className="atlas-plate3d__img" src={imageUrl} alt={`${entry.title}. ${view.title}`} />
                )}
              </div>
            </div>
            <div className="atlas-plate3d__glare" aria-hidden="true" />
          </div>
        </div>

        <aside className="atlas-plate3d__side" aria-label="Подписи на пластине">
          <div className="atlas-plate3d__side-head">
            <h3 className="atlas-plate3d__side-title">Подписи пластины</h3>
            <span className="atlas-plate3d__side-count mono">{labels.length}</span>
          </div>

          {labels.length > 0 ? (
            <ol className="atlas-plate3d__list">
              {labels.map((label, index) => (
                <li key={`${label}-${index}`}>
                  <button
                    type="button"
                    className={`atlas-plate3d__list-item${index === active ? " is-active" : ""}`}
                    onClick={() => setActive(index === active ? null : index)}
                  >
                    <span className="atlas-plate3d__list-num mono">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span>{label}</span>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="atlas-plate3d__side-empty">
              Отдельных подписей в этой пластине нет — названия показаны в виде списка
              слева или в изображении.
            </p>
          )}

          <p className="atlas-plate3d__side-note">{entry.note}</p>
        </aside>
      </div>

      <footer className="atlas-plate3d__credit">
        <p className="atlas-plate3d__credit-main">
          Автор: {entry.author || "Автор не указан"} · {entry.license}
        </p>
        <p className="atlas-plate3d__credit-links">
          <a href={entry.pageUrl} target="_blank" rel="noreferrer noopener">
            Страница файла
          </a>
          <span aria-hidden="true"> · </span>
          <a href={entry.licenseUrl} target="_blank" rel="noreferrer noopener">
            Условия лицензии
          </a>
        </p>
        <p className="atlas-plate3d__credit-note">Файл поставляется без изменений.</p>
      </footer>
    </div>
  );
}
