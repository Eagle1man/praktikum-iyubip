import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cx } from "./cx";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "quiet";
  size?: "sm" | "md" | "lg";
  block?: boolean;
  loading?: boolean;
  iconLeft?: ReactNode;
  iconRight?: ReactNode;
}

export interface ButtonClassOptions {
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  block?: boolean;
  loading?: boolean;
  className?: string;
}

/** Возвращает классы кнопки — для случаев, когда элементом должна быть ссылка. */
export function buttonClass(options: ButtonClassOptions = {}): string {
  const {
    variant = "secondary",
    size = "md",
    block = false,
    loading = false,
    className,
  } = options;
  return cx(
    "btn",
    `btn--${variant}`,
    `btn--${size}`,
    block && "btn--block",
    loading && "btn--loading",
    className,
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "secondary",
    size = "md",
    block = false,
    loading = false,
    iconLeft,
    iconRight,
    className,
    disabled,
    children,
    type = "button",
    ...props
  },
  ref,
) {
  const isDisabled = disabled || loading;

  return (
    <button
      ref={ref}
      type={type}
      className={buttonClass({ variant, size, block, loading, className })}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <span className="btn__spinner" aria-hidden="true" />}
      {!loading && iconLeft ? <span className="btn__icon">{iconLeft}</span> : null}
      <span className="btn__label">{children}</span>
      {iconRight ? <span className="btn__icon">{iconRight}</span> : null}
    </button>
  );
});
