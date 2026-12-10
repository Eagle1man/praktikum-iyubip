import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

export interface MeterProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  value: number;
  max: number;
  tone?: "primary" | "accent" | "info" | "danger" | "success";
  label?: ReactNode;
  showValue?: boolean;
  size?: "sm" | "md";
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function Meter({
  value,
  max,
  tone = "primary",
  label,
  showValue = false,
  size = "md",
  className,
  ...props
}: MeterProps) {
  const safeMax = max > 0 ? max : 1;
  const safeValue = clamp(value, 0, safeMax);
  const percent = (safeValue / safeMax) * 100;
  const valueText = `${Math.round(safeValue)} / ${Math.round(safeMax)}`;

  return (
    <div className={cx("meter", `meter--${tone}`, `meter--${size}`, className)} {...props}>
      {(label || showValue) && (
        <div className="meter__header">
          {label ? <div className="meter__label">{label}</div> : <span />}
          {showValue ? <div className="meter__value mono">{valueText}</div> : null}
        </div>
      )}
      <div
        className="meter__track"
        role="progressbar"
        aria-valuenow={Math.round(safeValue)}
        aria-valuemin={0}
        aria-valuemax={Math.round(safeMax)}
        aria-valuetext={valueText}
        aria-label={typeof label === "string" ? label : undefined}
      >
        <div className="meter__fill" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
