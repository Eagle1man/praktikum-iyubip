import type { ComponentPropsWithoutRef, ElementType, ReactNode } from "react";
import { cx } from "./cx";

type CardTag = "div" | "section" | "article" | "li";

type CardOwnProps<T extends CardTag> = {
  as?: T;
  tone?: "default" | "raised" | "flat";
  interactive?: boolean;
  padded?: boolean;
  className?: string;
  children?: ReactNode;
};

export type CardProps<T extends CardTag = "div"> = CardOwnProps<T> &
  Omit<ComponentPropsWithoutRef<T>, keyof CardOwnProps<T> | "as">;

export function Card<T extends CardTag = "div">({
  as,
  tone = "default",
  interactive = false,
  padded = true,
  className,
  children,
  ...props
}: CardProps<T>) {
  const Tag = (as ?? "div") as ElementType;
  return (
    <Tag
      className={cx(
        "card",
        `card--${tone}`,
        interactive && "card--interactive",
        padded && "card--padded",
        className,
      )}
      {...props}
    >
      {children}
    </Tag>
  );
}
