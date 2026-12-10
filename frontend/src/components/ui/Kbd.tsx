import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

export interface KbdProps extends HTMLAttributes<HTMLElement> {
  children?: ReactNode;
}

export function Kbd({ className, children, ...props }: KbdProps) {
  return (
    <kbd className={cx("kbd", className)} {...props}>
      {children}
    </kbd>
  );
}
