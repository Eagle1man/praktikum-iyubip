import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { ReactElement } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { DEMO_MODE } from "../api/client";
import type { AuthUser } from "../auth/session";
import { APP_NAME, DISCLAIMER } from "../constants";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import { PageTransition } from "../motion";
import { KeyboardShortcuts } from "./ShortcutsHelp";
import { UserMenu } from "./UserMenu";
import "./shell.css";

/**
 * Оболочка рабочего пространства (UI v2 «Клиническая бумага»).
 *
 * Светлая горизонтальная шапка вместо тёмной боковой рейки: бренд, разделы,
 * статус локального контура и пользователь. Мобильная навигация — выдвижной
 * drawer с прежней focus-ловушкой, Escape и возвратом фокуса.
 */

interface NavItem {
  to: string;
  label: string;
  end: boolean;
  icon: (props: IconProps) => JSX.Element;
}

interface IconProps {
  className?: string;
}

/** Векторные иконки (20×20, stroke по currentColor) — без внешних библиотек. */
const iconBase = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const,
  focusable: "false" as const,
};

function IconHome({ className }: IconProps): ReactElement {
  return (
    <svg {...iconBase} className={className}>
      <path d="M4 10.5 12 4l8 6.5" />
      <path d="M6.5 9.8V20h11V9.8" />
      <path d="M10 20v-5h4v5" />
    </svg>
  );
}

function IconCases({ className }: IconProps): ReactElement {
  return (
    <svg {...iconBase} className={className}>
      <rect x="3" y="4" width="7" height="7" rx="1" />
      <rect x="14" y="4" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="6" rx="1" />
      <rect x="14" y="14" width="7" height="6" rx="1" />
    </svg>
  );
}

function IconAtlas({ className }: IconProps): ReactElement {
  return (
    <svg {...iconBase} className={className}>
      <circle cx="12" cy="12" r="7.5" />
      <path d="M4.5 12h15" />
      <path d="M12 4.5c2.5 2.2 3.8 4.8 3.8 7.5S14.5 17.3 12 19.5c-2.5-2.2-3.8-4.8-3.8-7.5S9.5 6.7 12 4.5Z" />
    </svg>
  );
}

function IconModels({ className }: IconProps): ReactElement {
  return (
    <svg {...iconBase} className={className}>
      <path d="M12 3 20 7.5 12 12 4 7.5 12 3Z" />
      <path d="M4 7.5V16.5L12 21l8-4.5V7.5" />
      <path d="M12 12v9" />
    </svg>
  );
}

function IconVision({ className }: IconProps): ReactElement {
  return (
    <svg {...iconBase} className={className}>
      <path d="M2.5 12s3.2-5.5 9.5-5.5 9.5 5.5 9.5 5.5-3.2 5.5-9.5 5.5-9.5-5.5-9.5-5.5Z" />
      <circle cx="12" cy="12" r="2.7" />
    </svg>
  );
}

function IconCompare({ className }: IconProps): ReactElement {
  return (
    <svg {...iconBase} className={className}>
      <path d="M7 5v14" />
      <path d="M17 5v14" />
      <path d="M4 8h6" />
      <path d="M14 16h6" />
      <path d="M10 8 8 6 10 4" />
      <path d="M14 16l2 2-2 2" />
    </svg>
  );
}

function IconMenu({ className }: IconProps): ReactElement {
  return (
    <svg {...iconBase} className={className}>
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </svg>
  );
}

function IconClose({ className }: IconProps): ReactElement {
  return (
    <svg {...iconBase} className={className}>
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </svg>
  );
}

function IconHelp({ className }: IconProps): ReactElement {
  return (
    <svg {...iconBase} className={className}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.5 9a2.6 2.6 0 0 1 5 1c0 1.7-1.7 2.2-2.3 3.2-.2.3-.2.7-.2 1.3" />
      <circle cx="12" cy="17" r="0.7" fill="currentColor" stroke="none" />
    </svg>
  );
}

function IconDocumentation({ className }: IconProps): ReactElement {
  return (
    <svg {...iconBase} className={className}>
      <path d="M7 3.75h7L19.25 9v9.25a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-12.5a2 2 0 0 1 2-2Z" />
      <path d="M14 3.75V9h5.25" />
      <path d="M8.5 13h7" />
      <path d="M8.5 16.5h5" />
    </svg>
  );
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Главная", end: true, icon: IconHome },
  { to: "/cases", label: "Кейсы", end: false, icon: IconCases },
  { to: "/explain", label: "Атлас", end: false, icon: IconAtlas },
  { to: "/models", label: "Модели", end: false, icon: IconModels },
  { to: "/vision", label: "Визуализация", end: false, icon: IconVision },
  { to: "/compare", label: "Сравнение", end: false, icon: IconCompare },
  { to: "/documentation", label: "Документация", end: false, icon: IconDocumentation },
];

/** В шапке «Главная» не дублируется: на неё ведёт бренд. */
const HEADER_ITEMS = NAV_ITEMS.filter((item) => item.to !== "/");

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

type LayoutProps = {
  user: AuthUser | null;
  authReady: boolean;
  onLogout: () => Promise<void>;
};

export default function Layout({ user, authReady, onLogout }: LayoutProps): ReactElement {
  const online = useOnlineStatus();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);

  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef<boolean>(false);
  const drawerTitleId = useId();

  const closeMenu = useCallback((): void => {
    setMenuOpen(false);
  }, []);

  const openMenu = useCallback((): void => {
    setMenuOpen(true);
  }, []);

  const handleShortcutsOpenChange = useCallback((next: boolean): void => {
    setShortcutsOpen(next);
    if (next) {
      setMenuOpen(false);
    }
  }, []);

  const openShortcuts = useCallback((): void => {
    handleShortcutsOpenChange(true);
  }, [handleShortcutsOpenChange]);

  // Закрываем меню и окно подсказок при переходе на другой маршрут.
  useEffect(() => {
    setMenuOpen(false);
    setShortcutsOpen(false);
  }, [location.key]);

  // Возврат фокуса на кнопку меню после закрытия drawer.
  useEffect(() => {
    if (wasOpenRef.current && !menuOpen) {
      menuButtonRef.current?.focus();
    }
    wasOpenRef.current = menuOpen;
  }, [menuOpen]);

  // При открытии переносим фокус на кнопку закрытия — предсказуемое начало ловушки.
  useEffect(() => {
    if (!menuOpen) return;
    closeButtonRef.current?.focus();
  }, [menuOpen]);

  // Блокируем прокрутку страницы под открытым drawer.
  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [menuOpen]);

  // Escape закрывает drawer; Tab/Shift+Tab циклически ходят по фокусируемым элементам.
  useEffect(() => {
    if (!menuOpen) return;

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMenuOpen(false);
        return;
      }

      if (event.key !== "Tab") return;

      const container = drawerRef.current;
      if (!container) return;

      const focusable = Array.from(
        container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter((element) => !element.hasAttribute("disabled") && element.tabIndex !== -1);

      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || !container.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Перейти к содержимому
      </a>

      <KeyboardShortcuts open={shortcutsOpen} onOpenChange={handleShortcutsOpenChange} />

      <header className="app-header">
        <div className="app-header__inner">
          <BrandHome />

          <nav className="app-nav" aria-label="Основная навигация">
            {HEADER_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `app-nav__link${isActive ? " is-active" : ""}`}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="app-header__tools">
            <ModeBadge />
            <button
              type="button"
              className="app-tool-btn"
              aria-label="Горячие клавиши"
              aria-haspopup="dialog"
              aria-expanded={shortcutsOpen}
              title="Горячие клавиши (?)"
              onClick={openShortcuts}
            >
              <IconHelp className="app-tool-btn__icon" />
              <span className="app-tool-btn__label">Клавиши</span>
            </button>
            <UserMenu user={user} authReady={authReady} onLogout={onLogout} />
            <button
              ref={menuButtonRef}
              type="button"
              className="app-menu-btn"
              aria-label={menuOpen ? "Закрыть меню" : "Открыть меню"}
              aria-expanded={menuOpen}
              aria-controls="shell-mobile-drawer"
              onClick={openMenu}
            >
              <IconMenu className="app-menu-btn__icon" />
            </button>
          </div>
        </div>
      </header>

      <div className="app-utility">
        <div className="app-utility__inner">
          <p className="app-utility__context mono">
            CAMPUS <span aria-hidden="true">·</span> локальный контур
          </p>
          <NetworkStatus online={online} />
        </div>
      </div>

      <div className="app-notice" role="note">
        <div className="app-notice__inner">
          <span className="app-notice__dot" aria-hidden="true" />
          <p>
            <strong>Учебная симуляция.</strong> Не является медицинской помощью. Не ставит
            диагноз и не назначает лечение. Решение принимает человек.
          </p>
        </div>
      </div>

      {!online && (
        <div className="app-banners">
          <p className="offline-banner" role="status" aria-live="polite">
            <strong>Нет сети.</strong>{" "}
            {DEMO_MODE
              ? "Демо-режим работает без интернета: ответы берутся из локальных данных."
              : "Проверьте соединение — доступ к сети сейчас отсутствует."}
          </p>
        </div>
      )}

      <main id="main-content" className="app-main" tabIndex={-1}>
        <div className="app-main__inner">
          <PageTransition>
            <Outlet />
          </PageTransition>
        </div>
      </main>

      <footer className="app-footer">
        <div className="app-footer__inner">
          <div className="app-footer__brand">
            <span className="app-footer__mark" aria-hidden="true">
              ПУ
            </span>
            <div className="app-footer__about">
              <p className="app-footer__name">{APP_NAME}</p>
              <p className="app-footer__note">{DISCLAIMER}</p>
            </div>
          </div>
          <nav className="app-footer__links" aria-label="Ссылки в подвале">
            <Link className="app-footer__link" to="/models">
              Модели
            </Link>
            <Link className="app-footer__link" to="/compare">
              Сравнение
            </Link>
            <Link className="app-footer__link" to="/for-hospitals">
              Для организаций
            </Link>
            <a
              className="app-footer__link"
              href="https://github.com/Eagle1man/praktikum-iyubip"
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub
            </a>
          </nav>
        </div>
      </footer>

      <div
        className={`app-drawer-overlay${menuOpen ? " is-open" : ""}`}
        aria-hidden="true"
        onClick={closeMenu}
      />

      <aside
        id="shell-mobile-drawer"
        ref={drawerRef}
        className={`app-drawer${menuOpen ? " is-open" : ""}`}
        aria-label="Мобильное меню"
        aria-hidden={!menuOpen}
        aria-labelledby={drawerTitleId}
      >
        <div className="app-drawer__head">
          <p className="app-drawer__title" id={drawerTitleId}>
            Навигация
          </p>
          <button
            ref={closeButtonRef}
            type="button"
            className="app-menu-btn app-menu-btn--close"
            aria-label="Закрыть меню"
            onClick={closeMenu}
          >
            <IconClose className="app-menu-btn__icon" />
          </button>
        </div>

        <nav className="app-drawer__nav" aria-label="Мобильная навигация">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={closeMenu}
                className={({ isActive }) =>
                  `app-drawer__link${isActive ? " is-active" : ""}`
                }
              >
                <Icon className="app-drawer__icon" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="app-drawer__foot">
          <Link className="app-drawer__org-link" to="/for-hospitals" onClick={closeMenu}>
            Для организаций <span aria-hidden="true">→</span>
          </Link>
          <button
            type="button"
            className="app-tool-btn app-tool-btn--drawer"
            aria-label="Горячие клавиши"
            aria-haspopup="dialog"
            aria-expanded={shortcutsOpen}
            onClick={openShortcuts}
          >
            <IconHelp className="app-tool-btn__icon" />
            <span>Горячие клавиши</span>
          </button>
          <div className="app-drawer__status">
            <ModeBadge />
            <NetworkStatus online={online} />
          </div>
          <p className="app-drawer__disclaimer">{DISCLAIMER}</p>
        </div>
      </aside>
    </div>
  );
}

/** Бренд-ссылка на публичную главную. */
function BrandHome(): ReactElement {
  return (
    <Link to="/" className="app-brand" aria-label={`${APP_NAME} — на главную`}>
      <span className="app-brand__mark" aria-hidden="true">
        ПУ
      </span>
      <span className="app-brand__text">
        <span className="app-brand__name">{APP_NAME}</span>
        <span className="app-brand__sub">медицинский колледж ИУБиП</span>
      </span>
    </Link>
  );
}

/** Индикатор режима: DEMO (локальные данные) или API (живой backend). */
function ModeBadge(): ReactElement {
  const label = DEMO_MODE ? "DEMO" : "API";
  return (
    <span
      className={`app-mode ${DEMO_MODE ? "is-demo" : "is-api"}`}
      title={
        DEMO_MODE ? "Работает на локальных демо-данных" : "Работает через локальный API"
      }
    >
      <span className="app-mode__dot" aria-hidden="true" />
      {label}
    </span>
  );
}

interface NetworkStatusProps {
  online: boolean;
}

/** Индикатор сети: цветная точка + короткая подпись. */
function NetworkStatus({ online }: NetworkStatusProps): ReactElement {
  return (
    <p
      className={`app-net${online ? "" : " is-offline"}`}
      aria-label={online ? "Сеть: доступна" : "Сеть: нет подключения"}
    >
      <span className="app-net__dot" aria-hidden="true" />
      <span>{online ? "Онлайн" : "Нет сети"}</span>
    </p>
  );
}
