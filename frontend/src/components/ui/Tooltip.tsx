import {
  cloneElement,
  useId,
  useState,
  type FocusEvent,
  type HTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { cx } from "./cx";

export interface TooltipProps extends Omit<HTMLAttributes<HTMLSpanElement>, "content" | "children"> {
  content: ReactNode;
  children: ReactElement;
  side?: "top" | "bottom";
}

interface TriggerProps {
  "aria-describedby"?: string;
  onFocus?: (event: FocusEvent<HTMLElement>) => void;
  onBlur?: (event: FocusEvent<HTMLElement>) => void;
  onMouseEnter?: (event: MouseEvent<HTMLElement>) => void;
  onMouseLeave?: (event: MouseEvent<HTMLElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
}

function mergeDescribedBy(existing: string | undefined, extra: string): string {
  return existing ? `${existing} ${extra}` : extra;
}

export function Tooltip({ content, children, side = "top", className, ...props }: TooltipProps) {
  const id = useId();
  const [open, setOpen] = useState(false);

  const child = children as ReactElement<TriggerProps>;
  const trigger = cloneElement(child, {
    // Связь держим постоянной, чтобы screen reader мог обнаружить описание до показа.
    "aria-describedby": mergeDescribedBy(child.props["aria-describedby"], id),
    onFocus: (event: FocusEvent<HTMLElement>) => {
      child.props.onFocus?.(event);
      setOpen(true);
    },
    onBlur: (event: FocusEvent<HTMLElement>) => {
      child.props.onBlur?.(event);
      setOpen(false);
    },
    onMouseEnter: (event: MouseEvent<HTMLElement>) => {
      child.props.onMouseEnter?.(event);
      setOpen(true);
    },
    onMouseLeave: (event: MouseEvent<HTMLElement>) => {
      child.props.onMouseLeave?.(event);
      setOpen(false);
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      child.props.onKeyDown?.(event);
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
      }
    },
  });

  return (
    <span className={cx("tooltip", `tooltip--${side}`, className)} {...props}>
      {trigger}
      <span id={id} role="tooltip" className={cx("tooltip__bubble", open && "tooltip__bubble--open")} aria-hidden={!open}>
        {content}
      </span>
    </span>
  );
}
