import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

export interface ProgressRingProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  value: number;
  max: number;
  size?: number;
  stroke?: number;
  label?: ReactNode;
  tone?: "primary" | "accent" | "info" | "danger" | "success";
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function ProgressRing({
  value,
  max,
  size = 96,
  stroke = 6,
  label,
  tone = "primary",
  className,
  ...props
}: ProgressRingProps) {
  const safeMax = max > 0 ? max : 1;
  const safeValue = clamp(value, 0, safeMax);
  const ratio = safeValue / safeMax;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - ratio);
  const percent = Math.round(ratio * 100);
  const valueText = `${Math.round(safeValue)} / ${Math.round(safeMax)}`;

  return (
    <div
      className={cx("ring", `ring--${tone}`, className)}
      style={{ width: size, height: size }}
      role="progressbar"
      aria-valuenow={Math.round(safeValue)}
      aria-valuemin={0}
      aria-valuemax={Math.round(safeMax)}
      aria-valuetext={valueText}
      aria-label={typeof label === "string" ? label : "Прогресс"}
      {...props}
    >
      <svg className="ring__svg" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          className="ring__track"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
          fill="none"
        />
        <circle
          className="ring__fill"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="ring__center">
        {label !== undefined ? <span className="ring__label">{label}</span> : <span className="ring__label mono">{percent}%</span>}
      </div>
    </div>
  );
}
