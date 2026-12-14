import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { DEMO_MODE, login } from "../auth/session";
import type { AuthUser } from "../auth/session";
import { Button } from "../components/ui/Button";
import { Callout } from "../components/ui/Callout";
import { Field } from "../components/ui/Field";
import "./Login.css";

type LoginProps = {
  onLoggedIn?: (user: AuthUser) => void;
};

function safeReturnTo(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (!value.startsWith("/")) return null;
  if (value.startsWith("//")) return null;
  return value;
}

export default function Login({ onLoggedIn }: LoginProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const errorRef = useRef<HTMLDivElement | null>(null);

  const returnTo =
    safeReturnTo((location.state as { from?: unknown } | null)?.from) ??
    "/cases";

  useEffect(() => {
    if (error) {
      errorRef.current?.focus();
    }
  }, [error]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (DEMO_MODE || submitting) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Введите email и пароль.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const user = await login(trimmedEmail, password);
      onLoggedIn?.(user);
      navigate(returnTo, { replace: true });
    } catch (reason) {
      const message =
        reason instanceof Error && reason.message
          ? reason.message
          : "Не удалось выполнить вход. Попробуйте снова.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-page__inner">
        <header className="login-page__header">
          <p className="kicker login-page__kicker">ПРАКТИКУМ / ДОСТУП</p>
          <h1 className="login-page__title">Вход</h1>
          <p className="login-page__lead">
            Локальная учётная запись вуза. Данные учётной записи не покидают контур учебной
            системы.
          </p>
        </header>

        <div className="login-card" aria-labelledby="login-form-title">
          <div className="login-card__head">
            <div>
              <p className="login-card__eyebrow">Аутентификация</p>
              <h2 id="login-form-title" className="login-card__title">
                Войдите в систему
              </h2>
            </div>
            <p className="login-card__meta">LOCAL ONLY</p>
          </div>

          {DEMO_MODE ? (
            <Callout tone="warning" title="Вход недоступен в демо-режиме">
              <p className="login-callout__text">
                Это публичная демонстрация без серверной аутентификации. Доступные учебные
                материалы можно открыть в каталоге кейсов.
              </p>
              <p className="login-callout__actions">
                <Link className="login-inline-link" to="/cases">
                  Перейти в каталог кейсов
                </Link>
              </p>
            </Callout>
          ) : null}

          {error ? (
            <div
              ref={errorRef}
              className="login-error"
              role="alert"
              tabIndex={-1}
              aria-live="assertive"
            >
              <p className="login-error__title">Не удалось войти</p>
              <p className="login-error__text">{error}</p>
            </div>
          ) : null}

          <form className="login-form" onSubmit={handleSubmit} noValidate>
            <Field label="Email" htmlFor="login-email">
              <input
                id="login-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="name@university.ru"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={DEMO_MODE || submitting}
                aria-invalid={error ? true : undefined}
                required
              />
            </Field>

            <Field label="Пароль" htmlFor="login-password">
              <input
                id="login-password"
                name="password"
                type="password"
                autoComplete="current-password"
                placeholder="Введите пароль"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={DEMO_MODE || submitting}
                aria-invalid={error ? true : undefined}
                required
              />
            </Field>

            <div className="login-form__actions">
              <Button
                type="submit"
                variant="primary"
                loading={submitting}
                disabled={DEMO_MODE}
                block
              >
                Войти
              </Button>
            </div>

            <p className="login-form__note">
              Для доступа используйте учётную запись, выданную учебным заведением. Восстановление
              пароля выполняет администратор.
            </p>
          </form>
        </div>

        <p className="login-page__disclaimer" role="note">
          <span className="login-page__disclaimer-label">Учебная симуляция.</span> Не медицинское
          изделие. Система не ставит диагнозы и не назначает лечение. Решение принимает
          преподаватель.
        </p>
      </div>
    </div>
  );
}
