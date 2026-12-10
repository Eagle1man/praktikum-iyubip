import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

export interface SectionHeaderProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  eyebrow?: ReactNode;
  title: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  id?: string;
  align?: "left" | "center";
}

export function SectionHeader({
  eyebrow,
  title,
  lead,
  actions,
  id,
  align = "left",
  className,
  ...props
}: SectionHeaderProps) {
  return (
    <div
      className={cx("section-header", `section-header--${align}`, className)}
      {...props}
    >
      <div className="section-header__main">
        {eyebrow ? <p className="kicker section-header__eyebrow">{eyebrow}</p> : null}
        <h2 className="section-header__title" id={id}>
          {title}
        </h2>
        {lead ? <p className="section-header__lead">{lead}</p> : null}
      </div>
      {actions ? <div className="section-header__actions">{actions}</div> : null}
    </div>
  );
}
