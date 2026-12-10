import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: "neutral" | "primary" | "accent" | "info" | "success" | "danger" | "muted";
  variant?: "soft" | "outline" | "solid";
  mono?: boolean;
  children?: ReactNode;
}

export function Badge({
  tone = "neutral",
  variant = "soft",
  mono = false,
  className,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cx("badge", `badge--${tone}`, `badge--${variant}`, mono && "badge--mono", className)}
      {...props}
    >
      {children}
    </span>
  );
}
