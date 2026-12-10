import { useEffect, useState } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

/**
 * Подписка на системную настройку reduced-motion.
 * Возвращает true, если пользователь просит уменьшить анимацию.
 */
export function usePrefersReducedMotion(): boolean {
  // SSR/не-браузерная среда: не трогаем window, считаем что анимацию уменьшать не просили.
  const getInitial = (): boolean => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    return window.matchMedia(QUERY).matches;
  };

  const [prefers, setPrefers] = useState<boolean>(getInitial);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }

    const media = window.matchMedia(QUERY);
    const onChange = (event: MediaQueryListEvent): void => {
      setPrefers(event.matches);
    };

    // Синхронизация на случай, если значение изменилось между рендером и эффектом.
    setPrefers(media.matches);

    // Поддержка старых браузеров, где есть только addListener/removeListener.
    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", onChange);
      return () => {
        media.removeEventListener("change", onChange);
      };
    }

    media.addListener(onChange);
    return () => {
      media.removeListener(onChange);
    };
  }, []);

  return prefers;
}
