import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

export interface StepItem {
  id: string;
  label: ReactNode;
  status: "done" | "active" | "todo";
}

export interface StepsProps extends Omit<HTMLAttributes<HTMLOListElement>, "children"> {
  steps: StepItem[];
}

export function Steps({ steps, className, ...props }: StepsProps) {
  return (
    <ol className={cx("steps", className)} {...props}>
      {steps.map((step, index) => (
        <li key={step.id} className={cx("steps__item", `steps__item--${step.status}`)}>
          <span className="steps__marker" aria-hidden="true">
            <span className="steps__number">{index + 1}</span>
          </span>
          <span className="steps__label">{step.label}</span>
          {index < steps.length - 1 ? <span className="steps__line" aria-hidden="true" /> : null}
        </li>
      ))}
    </ol>
  );
}
