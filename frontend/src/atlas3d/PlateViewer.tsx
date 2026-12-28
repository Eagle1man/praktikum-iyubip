import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AtlasPlate3D } from "../atlas/AtlasPlate3D";
import type { AtlasEntry } from "../atlas/types";
import { hasModel3D, loadModel3D } from "./registry";
import type { Model3D } from "./types";
import "./plate-mode.css";

// three.js весит сотни килобайт, поэтому 3D-часть грузится только при выборе
// режима «3D». Пока чанк качается, показываем заглушку, а не пустое место.
const AtlasViewer3D = lazy(() =>
  import("./AtlasViewer3D").then((module) => ({ default: module.AtlasViewer3D })),
);

interface PlateViewerProps {
  entry: AtlasEntry;
}

interface ModelState {
  model: Model3D | null;
  loading: boolean;
  failed: boolean;
}

/**
 * Переключатель «2D-пластина / 3D-модель» для страницы атласа.
 *
 * 2D остаётся режимом по умолчанию: он легче, печатается и работает везде.
 * Если WebGL недоступен, компонент сообщает об этом и возвращает 2D.
 */
export function PlateViewer({ entry }: PlateViewerProps) {
  const supported = hasModel3D(entry.id);
  // ?view=3d открывает 3D сразу: удобно для ссылки на модель и для проверки.
  const [searchParams] = useSearchParams();
  const wants3d = searchParams.get("view") === "3d";
  const [mode, setMode] = useState<"2d" | "3d">(supported && wants3d ? "3d" : "2d");
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [state, setState] = useState<ModelState>({ model: null, loading: false, failed: false });
  // Какую пластину уже начали грузить. Ref, а не state: иначе эффект
  // перезапускается от собственного setState и отменяет незавершённую загрузку.
  const loadStartedFor = useRef<string | null>(null);

  useEffect(() => {
    if (mode !== "3d") return;
    if (loadStartedFor.current === entry.id) return;
    loadStartedFor.current = entry.id;

    let alive = true;
    setState({ model: null, loading: true, failed: false });
    loadModel3D(entry.id)
      .then((model) => {
        if (!alive) return;
        // Если модель не найдена, сбрасываем отметку, чтобы можно было повторить попытку.
        if (model === null) {
          loadStartedFor.current = null;
        }
        setState({ model, loading: false, failed: model === null });
      })
      .catch(() => {
        if (!alive) return;
        loadStartedFor.current = null;
        setState({ model: null, loading: false, failed: true });
      });

    return () => {
      alive = false;
    };
  }, [mode, entry.id]);

  if (!supported) {
    return <AtlasPlate3D entry={entry} />;
  }

  return (
    <div className="plate-mode">
      <div className="plate-mode__switch" role="group" aria-label="Режим просмотра пластины">
        <button
          type="button"
          className={`plate-mode__btn${mode === "2d" ? " is-active" : ""}`}
          aria-pressed={mode === "2d"}
          onClick={() => setMode("2d")}
        >
          2D-пластина
        </button>
        <button
          type="button"
          className={`plate-mode__btn${mode === "3d" ? " is-active" : ""}`}
          aria-pressed={mode === "3d"}
          disabled={webglUnavailable}
          title={webglUnavailable ? "На этом устройстве 3D недоступен" : undefined}
          onClick={() => setMode("3d")}
        >
          3D-модель
        </button>
      </div>

      {mode === "3d" ? (
        state.model ? (
          <Suspense
            fallback={
              <p className="plate-mode__loading" role="status">
                Загрузка 3D-просмотрщика…
              </p>
            }
          >
            <AtlasViewer3D
              model={state.model}
              onUnavailable={() => {
                setWebglUnavailable(true);
                setMode("2d");
              }}
            />
          </Suspense>
        ) : state.failed ? (
          <>
            <p className="plate-mode__loading" role="status">
              3D-модель недоступна. Показана 2D-пластина.
            </p>
            <AtlasPlate3D entry={entry} />
          </>
        ) : (
          <p className="plate-mode__loading" role="status">
            Загрузка 3D-модели…
          </p>
        )
      ) : (
        <AtlasPlate3D entry={entry} />
      )}
    </div>
  );
}
