import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

export interface CalloutProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  tone?: "info" | "warning" | "danger" | "success" | "neutral";
  title?: ReactNode;
  icon?: ReactNode;
  children?: ReactNode;
}

export function Callout({
  tone = "neutral",
  title,
  icon,
  className,
  children,
  ...props
}: CalloutProps) {
  return (
    <aside className={cx("callout", `callout--${tone}`, className)} role="note" {...props}>
      {icon ? <div className="callout__icon" aria-hidden="true">{icon}</div> : null}
      <div className="callout__content">
        {title ? <div className="callout__title">{title}</div> : null}
        <div className="callout__body">{children}</div>
      </div>
    </aside>
  );
}
