import type { ReactNode } from "react";
import { Button } from "./ui/Button";
import { Callout } from "./ui/Callout";
import { EmptyState as UIEmptyState } from "./ui/EmptyState";
import { Skeleton } from "./ui/Skeleton";

// Совместимый слой: старые страницы импортируют LoadingState/ErrorState/EmptyState.
// Реализация переведена на новый UI-кит, чтобы состояния не зависели от старых CSS-классов.

interface LoadingStateProps {
  label?: string;
}

export function LoadingState({ label = "Загрузка…" }: LoadingStateProps) {
  return (
    <div className="async-state" role="status" aria-live="polite">
      <Skeleton lines={4} height={18} />
      <p className="async-state__label">{label}</p>
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  message?: string;
  hint?: string;
  onRetry?: () => void;
  children?: ReactNode;
}

export function ErrorState({
  title = "Не удалось загрузить данные",
  message,
  hint = "Запустите backend или включите демо-режим (VITE_DEMO_MODE=true).",
  onRetry,
  children,
}: ErrorStateProps) {
  return (
    <Callout tone="danger" title={title} className="async-state" role="alert">
      {message ? <p>{message}</p> : null}
      {hint ? <p className="async-state__hint">{hint}</p> : null}
      {(onRetry || children) && (
        <div className="async-state__actions">
          {onRetry ? (
            <Button variant="secondary" onClick={onRetry}>
              Повторить
            </Button>
          ) : null}
          {children}
        </div>
      )}
    </Callout>
  );
}

interface EmptyStateProps {
  title: string;
  message?: string;
  children?: ReactNode;
}

export function EmptyState({ title, message, children }: EmptyStateProps) {
  return (
    <UIEmptyState
      title={title}
      text={message}
      action={children ? <div className="async-state__actions">{children}</div> : undefined}
    />
  );
}
