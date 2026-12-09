import type { ReactNode } from "react";

interface LoadingStateProps {
  label?: string;
}

export function LoadingState({ label = "Загрузка…" }: LoadingStateProps) {
  return (
    <div className="async-state" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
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
    <div className="card card-error" role="alert">
      <strong>{title}</strong>
      {message && <p>{message}</p>}
      {hint && <p className="hint">{hint}</p>}
      <div className="state-actions">
        {onRetry && (
          <button type="button" className="btn btn-secondary" onClick={onRetry}>
            Повторить
          </button>
        )}
        {children}
      </div>
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  message?: string;
  children?: ReactNode;
}

export function EmptyState({ title, message, children }: EmptyStateProps) {
  return (
    <div className="card card-muted">
      <strong>{title}</strong>
      {message && <p>{message}</p>}
      {children}
    </div>
  );
}
