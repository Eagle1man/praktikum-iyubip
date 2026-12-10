import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

export interface StatProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  label: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  hint?: ReactNode;
  tone?: "primary" | "accent" | "info" | "danger" | "muted" | "success";
  mono?: boolean;
}

export function Stat({
  label,
  value,
  unit,
  hint,
  tone = "primary",
  mono = true,
  className,
  ...props
}: StatProps) {
  return (
    <div className={cx("stat", `stat--${tone}`, className)} {...props}>
      <div className="stat__label">{label}</div>
      <div className={cx("stat__value", mono && "mono")}>
        <span className="stat__number">{value}</span>
        {unit ? <span className="stat__unit">{unit}</span> : null}
      </div>
      {hint ? <div className="stat__hint">{hint}</div> : null}
    </div>
  );
}
