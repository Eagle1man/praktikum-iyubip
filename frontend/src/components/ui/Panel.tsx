import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

export interface PanelProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  dense?: boolean;
  tone?: "default" | "raised" | "flat";
  children?: ReactNode;
}

export function Panel({
  title,
  subtitle,
  actions,
  footer,
  dense = false,
  tone = "default",
  className,
  children,
  ...props
}: PanelProps) {
  const hasHeader = title !== undefined || subtitle !== undefined || actions !== undefined;
  return (
    <section className={cx("panel", `panel--${tone}`, dense && "panel--dense", className)} {...props}>
      {hasHeader && (
        <div className="panel__header">
          <div className="panel__heading">
            {title !== undefined ? <h2 className="panel__title">{title}</h2> : null}
            {subtitle !== undefined ? <p className="panel__subtitle">{subtitle}</p> : null}
          </div>
          {actions !== undefined ? <div className="panel__actions">{actions}</div> : null}
        </div>
      )}
      <div className="panel__body">{children}</div>
      {footer !== undefined ? <div className="panel__footer">{footer}</div> : null}
    </section>
  );
}
