import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

export interface TimelineItem {
  id: string;
  title: ReactNode;
  text?: ReactNode;
  meta?: ReactNode;
  tone?: "primary" | "accent" | "info" | "danger" | "muted";
  active?: boolean;
}

export interface TimelineProps extends Omit<HTMLAttributes<HTMLOListElement>, "children"> {
  items: TimelineItem[];
}

export function Timeline({ items, className, ...props }: TimelineProps) {
  return (
    <ol className={cx("timeline", className)} {...props}>
      {items.map((item) => (
        <li
          key={item.id}
          className={cx(
            "timeline__item",
            `timeline__item--${item.tone ?? "muted"}`,
            item.active && "timeline__item--active",
          )}
        >
          <div className="timeline__marker" aria-hidden="true">
            <span className="timeline__dot" />
          </div>
          <div className="timeline__content">
            <div className="timeline__head">
              <div className="timeline__title">{item.title}</div>
              {item.meta ? <div className="timeline__meta">{item.meta}</div> : null}
            </div>
            {item.text ? <div className="timeline__text">{item.text}</div> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
