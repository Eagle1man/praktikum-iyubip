import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "./cx";

export interface TabItem {
  id: string;
  label: ReactNode;
  count?: number;
}

export interface TabsProps {
  items: TabItem[];
  value: string;
  onChange: (id: string) => void;
  variant?: "underline" | "pill";
  ariaLabel: string;
  className?: string;
}

export function Tabs({
  items,
  value,
  onChange,
  variant = "underline",
  ariaLabel,
  className,
}: TabsProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  function focusAt(index: number): void {
    const item = items[index];
    const node = refs.current[index];
    if (!item || !node) return;
    node.focus();
    onChange(item.id);
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    if (items.length === 0) return;
    const last = items.length - 1;
    let next = index;

    switch (event.key) {
      case "ArrowRight":
        next = index >= last ? 0 : index + 1;
        break;
      case "ArrowLeft":
        next = index <= 0 ? last : index - 1;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = last;
        break;
      default:
        return;
    }

    event.preventDefault();
    focusAt(next);
  }

  return (
    <div className={cx("tabs", `tabs--${variant}`, className)} role="tablist" aria-label={ariaLabel}>
      {items.map((item, index) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            className={cx("tabs__tab", selected && "tabs__tab--active")}
            onClick={() => onChange(item.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            <span className="tabs__label">{item.label}</span>
            {typeof item.count === "number" ? <span className="tabs__count mono">{item.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
