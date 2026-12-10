import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { fetchMe, logout } from "../auth/session";
import type { AuthUser } from "../auth/session";
import "./user-menu.css";

const ROLE_LABELS: Record<AuthUser["role"], string> = {
  student: "Студент",
  teacher: "Преподаватель",
  methodist: "Методист",
  admin: "Администратор",
};

function roleLabel(role: AuthUser["role"]): string {
  return ROLE_LABELS[role];
}

function displayName(user: AuthUser): string {
  const name = user.display_name.trim();
  return name.length > 0 ? name : user.email;
}

function LogoutIcon(): ReactElement {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="M16 17l5-5-5-5" />
      <path d="M21 12H9" />
    </svg>
  );
}

/**
 * Компактное меню пользователя для шапки.
 * Показывает, кто вошёл в систему, и даёт выйти. В демо-режиме (fetchMe возвращает null)
 * не рендерится, чтобы не показывать ложное состояние авторизации.
 */
export function UserMenu(): JSX.Element | null {
  const navigate = useNavigate();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState<boolean>(false);

  useEffect(() => {
    let active = true;

    const load = async (): Promise<void> => {
      try {
        const me = await fetchMe();
        if (!active) return;
        setUser(me);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void load();

    return () => {
      active = false;
    };
  }, []);

  const handleLogout = async (): Promise<void> => {
    if (loggingOut) return;
    setLogoutError(null);
    setLoggingOut(true);

    try {
      await logout();
      navigate("/login", { replace: true });
    } catch {
      // Ошибку выхода показываем явно: молчаливый сбой оставляет пользователя в неопределённом состоянии.
      setLogoutError("Не удалось выйти. Попробуйте ещё раз.");
      setLoggingOut(false);
    }
  };

  if (loading) {
    // Резервируем место под кнопку, чтобы шапка не прыгала при загрузке.
    return <div className="user-menu user-menu--placeholder" aria-hidden="true" />;
  }

  if (!user) {
    return null;
  }

  return (
    <div className="user-menu">
      <div className="user-menu__identity">
        <span className="user-menu__name" title={displayName(user)}>
          {displayName(user)}
        </span>
        <span className="user-menu__role">{roleLabel(user.role)}</span>
      </div>

      <button
        type="button"
        className="user-menu__logout"
        onClick={() => void handleLogout()}
        disabled={loggingOut}
        aria-label="Выйти из аккаунта"
        aria-busy={loggingOut}
        title="Выйти"
      >
        <LogoutIcon />
        <span className="user-menu__logout-text">Выйти</span>
      </button>

      {logoutError ? (
        <p className="user-menu__error" role="status" aria-live="polite">
          {logoutError}
        </p>
      ) : null}
    </div>
  );
}
