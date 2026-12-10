import { useEffect, useState } from "react";

/**
 * Тонкая полоса прогресса чтения документа.
 * Обновляется на scroll/resize через rAF, чтобы не раскладывать лишнюю работу на каждый событие.
 */
export function ScrollProgress() {
  const [progress, setProgress] = useState<number>(0);

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    let frameId = 0;

    const measure = (): void => {
      frameId = 0;
      const doc = document.documentElement;
      const scrollTop = window.scrollY || doc.scrollTop;
      const scrollable = doc.scrollHeight - doc.clientHeight;

      if (scrollable <= 0) {
        setProgress(100);
        return;
      }

      const next = Math.min(100, Math.max(0, (scrollTop / scrollable) * 100));
      setProgress(Math.round(next));
    };

    const onScrollOrResize = (): void => {
      // Схлопываем серию событий в один кадр.
      if (frameId !== 0) {
        return;
      }
      frameId = window.requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener("scroll", onScrollOrResize, { passive: true });
    window.addEventListener("resize", onScrollOrResize);

    return () => {
      window.removeEventListener("scroll", onScrollOrResize);
      window.removeEventListener("resize", onScrollOrResize);
      if (frameId !== 0) {
        window.cancelAnimationFrame(frameId);
      }
    };
  }, []);

  return (
    <div
      className="scroll-progress"
      role="progressbar"
      aria-label="Прогресс страницы"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={progress}
    >
      <div style={{ width: `${progress}%` }} />
    </div>
  );
}
