import type { ReactNode } from "react";
import { cx } from "./cx";

export interface SegmentedOption {
  value: string;
  label: ReactNode;
}

export interface SegmentedProps {
  options: SegmentedOption[];
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
}

export function Segmented({ options, value, onChange, ariaLabel, className }: SegmentedProps) {
  return (
    <div className={cx("segmented", className)} role="group" aria-label={ariaLabel}>
      {options.map((option) => {
        const pressed = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            className={cx("segmented__option", pressed && "segmented__option--active")}
            aria-pressed={pressed}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
