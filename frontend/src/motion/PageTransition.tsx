import type { ReactNode } from "react";
import { useLocation } from "react-router-dom";

interface PageTransitionProps {
  children: ReactNode;
}

/**
 * Входная анимация контента при смене маршрута.
 * key по location.key заставляет React пересоздать обёртку, чтобы анимация проигрывалась на каждом переходе.
 */
export function PageTransition({ children }: PageTransitionProps) {
  const location = useLocation();

  return (
    <div key={location.key} className="page-transition">
      {children}
    </div>
  );
}
