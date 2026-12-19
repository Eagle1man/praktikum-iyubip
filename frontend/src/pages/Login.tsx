import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { DEMO_MODE, login } from "../auth/session";
import type { AuthUser } from "../auth/session";
import { Button } from "../components/ui/Button";
import { Field } from "../components/ui/Field";
import { APP_NAME, DISCLAIMER } from "../constants";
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

function ShieldIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3 19 6v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3Z" />
      <path d="M9 12.2 11 14l4-4.5" />
    </svg>
  );
}

function DataIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M4 10h16M10 10v10" />
    </svg>
  );
}

function DraftIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 3h9l4 4v14H6Z" />
      <path d="M15 3v4h4" />
      <path d="M9 12h7M9 16h5" />
    </svg>
  );
}

const INTRO_POINTS = [
  {
    icon: <ShieldIcon />,
    title: "Локальный контур",
    text: "Данные и учебные сессии остаются внутри контура организации, без облачных вызовов LLM.",
  },
  {
    icon: <DataIcon />,
    title: "Синтетические данные",
    text: "В учебных кейсах нет реальных пациентов — только синтетические клинические ситуации.",
  },
  {
    icon: <DraftIcon />,
    title: "Черновик и разбор",
    text: "ИИ готовит черновик; итоговую оценку и решение принимает преподаватель или специалист.",
  },
] as const;

export default function Login({ onLoggedIn }: LoginProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const errorRef = useRef<HTMLDivElement | null>(null);

  const returnTo =
    safeReturnTo((location.state as { from?: unknown } | null)?.from) ?? "/cases";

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
      setError("Укажите email и пароль.");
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
        <aside className="login-intro" aria-label="О платформе">
          <Link to="/" className="login-brand" aria-label={`${APP_NAME} — на главную`}>
            <span className="login-brand__mark" aria-hidden="true">
              ПУ
            </span>
            <span className="login-brand__text">
              <span className="login-brand__name">{APP_NAME}</span>
              <span className="login-brand__sub">медицинский колледж ИУБиП</span>
            </span>
          </Link>

          <div className="login-intro__body">
            <p className="kicker login-intro__kicker">Учебная платформа · локальный контур</p>
            <h1 className="login-intro__title display">
              Практика клинических решений без риска для пациента
            </h1>
            <p className="login-intro__lead">
              Виртуальный пациент, учебный атлас и разбор каждого действия. ИИ готовит
              черновик — преподаватель проверяет и принимает решение.
            </p>

            <ul className="login-intro__points">
              {INTRO_POINTS.map((point) => (
                <li key={point.title} className="login-intro__point">
                  <span className="login-intro__point-icon" aria-hidden="true">
                    {point.icon}
                  </span>
                  <span className="login-intro__point-body">
                    <strong>{point.title}</strong>
                    <span>{point.text}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <p className="login-intro__disclaimer">{DISCLAIMER}</p>
        </aside>

        <main className="login-panel">
          <div className="login-panel__top">
            <Link to="/" className="login-panel__back">
              ← На главную
            </Link>
          </div>

          <section className="login-card" aria-labelledby="login-form-title">
            <div className="login-card__head">
              <div>
                <p className="login-card__eyebrow">Учётная запись</p>
                <h2 id="login-form-title" className="login-card__title">
                  Вход в систему
                </h2>
              </div>
              <p className="login-card__meta">LOCAL ONLY</p>
            </div>

            {DEMO_MODE ? (
              <div className="login-demo-note" role="note">
                <p className="login-demo-note__title">Вход отключён в демо-режиме</p>
                <p className="login-demo-note__text">
                  Для публичного демо авторизация не требуется. Откройте учебные кейсы и
                  посмотрите, как устроен тренажёр.
                </p>
                <Link className="login-demo-note__link" to="/cases">
                  Перейти к учебным кейсам →
                </Link>
              </div>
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
                Для доступа используйте учётную запись, выданную учебным заведением.
                Восстановление пароля выполняет администратор.
              </p>
            </form>
          </section>

          <p className="login-panel__foot">{DISCLAIMER}</p>
        </main>
      </div>
    </div>
  );
}
