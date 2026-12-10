import { Children, cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";
import { cx } from "./cx";

export interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}

interface DescribedControlProps {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
}

function mergeDescribedBy(existing: string | undefined, extra: string): string {
  return existing ? `${existing} ${extra}` : extra;
}

export function Field({ label, hint, error, htmlFor, children, className }: FieldProps) {
  const generatedId = useId();
  const controlId = htmlFor ?? `field-${generatedId}`;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ");

  let enhancedChildren = children;
  // Связываем подпись/описание с единственным контролом, если он передан напрямую.
  if (describedBy || !htmlFor) {
    const items = Children.toArray(children);
    if (items.length === 1 && isValidElement(items[0])) {
      const child = items[0] as ReactElement<DescribedControlProps>;
      const nextProps: DescribedControlProps = {};
      if (!child.props.id && !htmlFor) nextProps.id = controlId;
      if (describedBy) nextProps["aria-describedby"] = mergeDescribedBy(child.props["aria-describedby"], describedBy);
      if (error) nextProps["aria-invalid"] = true;
      enhancedChildren = cloneElement(child, nextProps);
    }
  }

  return (
    <div className={cx("field", error ? "field--error" : undefined, className)}>
      <label className="field__label" htmlFor={htmlFor ?? controlId}>
        {label}
      </label>
      <div className="field__control">{enhancedChildren}</div>
      {error ? (
        <p className="field__error" id={errorId} role="alert">
          {error}
        </p>
      ) : null}
      {hint ? (
        <p className="field__hint" id={hintId}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
