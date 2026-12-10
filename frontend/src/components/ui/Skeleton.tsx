import type { HTMLAttributes } from "react";
import { cx } from "./cx";

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  lines?: number;
  height?: number;
  width?: string;
}

export function Skeleton({ lines = 1, height = 14, width = "100%", className, style, ...props }: SkeletonProps) {
  const count = Math.max(1, lines);
  return (
    <div className={cx("skeleton", className)} aria-hidden="true" {...props}>
      {Array.from({ length: count }).map((_, index) => {
        // Последняя строка чуть короче, чтобы блок выглядел как текст.
        const lineWidth = count > 1 && index === count - 1 ? "68%" : width;
        return (
          <span
            key={index}
            className="skeleton__line"
            style={{ height, width: lineWidth, ...style }}
          />
        );
      })}
    </div>
  );
}
