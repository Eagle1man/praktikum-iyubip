import { useEffect, useRef, useState, type RefObject } from "react";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

interface UseRevealOptions {
  threshold?: number;
  once?: boolean;
}

interface UseRevealResult<T extends HTMLElement> {
  ref: RefObject<T>;
  shown: boolean;
}

/**
 * Отслеживает появление элемента во viewport.
 * При reduced-motion сразу отмечает элемент как показанный, чтобы контент не зависал скрытым.
 */
export function useReveal<T extends HTMLElement>(
  options: UseRevealOptions = {},
): UseRevealResult<T> {
  const { threshold = 0.15, once = true } = options;
  const ref = useRef<T>(null);
  const prefersReducedMotion = usePrefersReducedMotion();
  const [shown, setShown] = useState<boolean>(prefersReducedMotion);

  useEffect(() => {
    // При reduced-motion не запускаем наблюдение: контент должен быть виден сразу.
    if (prefersReducedMotion) {
      setShown(true);
      return;
    }

    const element = ref.current;
    if (!element) {
      return;
    }

    // Если IntersectionObserver недоступен, показываем контент без анимации.
    if (typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) {
          return;
        }
        if (entry.isIntersecting) {
          setShown(true);
          if (once) {
            observer.unobserve(entry.target);
          }
        } else if (!once) {
          // Позволяет проигрывать появление повторно, когда once выключен.
          setShown(false);
        }
      },
      { threshold },
    );

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [threshold, once, prefersReducedMotion]);

  return { ref, shown };
}
