import { useEffect, useState } from "react";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

interface UseCountUpOptions {
  duration?: number;
  decimals?: number;
}

function easeOutCubic(progress: number): number {
  return 1 - Math.pow(1 - progress, 3);
}

/**
 * Анимирует число от 0 до target при монтировании.
 * При reduced-motion возвращает целевое значение сразу.
 */
export function useCountUp(
  target: number,
  options: UseCountUpOptions = {},
): number {
  const { duration = 1200, decimals = 0 } = options;
  const prefersReducedMotion = usePrefersReducedMotion();
  const [value, setValue] = useState<number>(prefersReducedMotion ? target : 0);

  useEffect(() => {
    // При reduced-motion или нулевой длительности не запускаем rAF-цикл.
    if (prefersReducedMotion || duration <= 0) {
      setValue(target);
      return;
    }

    let frameId = 0;
    let startTime: number | null = null;

    const tick = (timestamp: number): void => {
      if (startTime === null) {
        startTime = timestamp;
      }

      const elapsed = timestamp - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = easeOutCubic(progress);
      const next = target * eased;
      const factor = Math.pow(10, decimals);

      // Округление до заданной точности, чтобы не получать «дрожащие» длинные дроби.
      setValue(Math.round(next * factor) / factor);

      if (progress < 1) {
        frameId = window.requestAnimationFrame(tick);
      } else {
        // Фиксируем точное целевое значение в конце, чтобы не зависеть от округления.
        setValue(target);
      }
    };

    frameId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [target, duration, decimals, prefersReducedMotion]);

  return value;
}
