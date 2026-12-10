import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

export interface EmptyStateProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  title: ReactNode;
  text?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
}

export function EmptyState({ title, text, action, icon, className, ...props }: EmptyStateProps) {
  return (
    <div className={cx("empty", className)} {...props}>
      {icon ? <div className="empty__icon" aria-hidden="true">{icon}</div> : null}
      <h3 className="empty__title">{title}</h3>
      {text ? <p className="empty__text">{text}</p> : null}
      {action ? <div className="empty__action">{action}</div> : null}
    </div>
  );
}
