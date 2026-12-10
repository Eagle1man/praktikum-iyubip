import { createElement, type CSSProperties, type ReactNode } from "react";
import { useReveal } from "./useReveal";

type RevealTag = "div" | "section" | "article" | "li";

interface RevealProps {
  children: ReactNode;
  delay?: number;
  as?: RevealTag;
  className?: string;
}

/**
 * Обёртка, которая помечает блок как показанный при попадании во viewport.
 * Анимация управляется CSS-классами .reveal / .reveal--shown.
 */
export function Reveal({
  children,
  delay = 0,
  as = "div",
  className,
}: RevealProps) {
  const { ref, shown } = useReveal<HTMLElement>();

  const classes = ["reveal", shown ? "reveal--shown" : "", className ?? ""]
    .filter(Boolean)
    .join(" ");

  const style: CSSProperties | undefined =
    delay > 0 ? { transitionDelay: `${delay}ms` } : undefined;

  // createElement позволяет передать ref на динамический intrinsic-тег без небезопасных кастов.
  return createElement(as, { ref, className: classes, style }, children);
}

