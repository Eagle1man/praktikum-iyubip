import { Component, type ErrorInfo, type ReactNode } from "react";

type ChunkErrorBoundaryProps = {
  children: ReactNode;
};

type ChunkErrorBoundaryState = {
  hasError: boolean;
  isChunkError: boolean;
};

/**
 * Проверяем, похожа ли ошибка на сбой загрузки ленивого чанка.
 * Это нужно, чтобы отличить обрыв сети/устаревший деплой от обычной ошибки рендера
 * и показать пользователю понятное действие (обновить страницу), а не «белый экран».
 */
function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  const name = error.name.toLowerCase();
  return (
    name === "chunkloaderror" ||
    message.includes("loading chunk") ||
    message.includes("failed to fetch dynamically imported module") ||
    message.includes("importing a module script failed") ||
    message.includes("error loading dynamically imported module")
  );
}

/**
 * Error boundary для ленивых маршрутов.
 * Функциональный boundary в React невозможен, поэтому используем минимальный классовый.
 */
export class ChunkErrorBoundary extends Component<ChunkErrorBoundaryProps, ChunkErrorBoundaryState> {
  public state: ChunkErrorBoundaryState = { hasError: false, isChunkError: false };

  public static getDerivedStateFromError(error: unknown): ChunkErrorBoundaryState {
    return { hasError: true, isChunkError: isChunkLoadError(error) };
  }

  public componentDidCatch(error: unknown, info: ErrorInfo): void {
    // Логируем в консоль для диагностики; UI остаётся управляемым.
    console.error("Ошибка при загрузке маршрута:", error, info);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  public render(): ReactNode {
    if (!this.state.hasError) return this.props.children;

    const title = this.state.isChunkError
      ? "Не удалось загрузить раздел"
      : "Раздел не открылся";
    const text = this.state.isChunkError
      ? "Не получилось скачать часть приложения. Обычно это обрыв сети или новая версия сайта. Обновите страницу, чтобы попробовать снова."
      : "Произошла ошибка при отображении раздела. Обновление страницы часто помогает.";

    return (
      <div className="route-fallback route-fallback--error" role="alert" aria-live="assertive">
        <div className="route-fallback__inner">
          <p className="route-fallback__eyebrow">Ошибка загрузки</p>
          <h2 className="route-fallback__title">{title}</h2>
          <p className="route-fallback__text">{text}</p>
          <button type="button" className="route-fallback__button" onClick={this.handleReload}>
            Обновить страницу
          </button>
        </div>
      </div>
    );
  }
}

/**
 * Лёгкий fallback для Suspense при ленивой загрузке страниц.
 * Фиксированная минимальная высота и «скелетон» сеткой уменьшают скачок макета,
 * пока грузится чанк маршрута.
 */
export function RouteFallback() {
  return (
    <div className="route-fallback" role="status" aria-live="polite" aria-busy="true">
      <div className="route-fallback__inner">
        <p className="route-fallback__eyebrow">ПрактикУМ</p>
        <p className="route-fallback__label">Загрузка раздела…</p>
        <div className="route-fallback__skeleton" aria-hidden="true">
          <div className="route-fallback__bar route-fallback__bar--title" />
          <div className="route-fallback__bar route-fallback__bar--lead" />
          <div className="route-fallback__grid">
            <div className="route-fallback__card" />
            <div className="route-fallback__card" />
            <div className="route-fallback__card" />
          </div>
        </div>
      </div>
    </div>
  );
}
