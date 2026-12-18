import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { ReactElement } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { DEMO_MODE } from "../api/client";
import type { AuthUser } from "../auth/session";
import { APP_NAME, DISCLAIMER } from "../constants";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import { PageTransition, ScrollProgress } from "../motion";
import { KeyboardShortcuts } from "./ShortcutsHelp";
import { UserMenu } from "./UserMenu";
import "./shell.css";

/** Пункт меню навигации. Заголовок говорит назначение, чтобы не тащить дубликацию. */
interface NavItem {
  to: string;
  label: string;
  end: boolean;
  icon: (props: IconProps) => JSX.Element;
}

interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

interface IconProps {
  className?: string;
}

/** Векторные иконки для inline SVG-иконок: общий стиль, 20x20, stroke по currentColor. */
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

/* Иконки нарисованы вручную (простая геометрия), чтобы не подключать зависимости. */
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
      <rect x="3" y="4" width="7" height="7" rx="0.8" />
      <rect x="14" y="4" width="7" height="7" rx="0.8" />
      <rect x="3" y="14" width="7" height="6" rx="0.8" />
      <rect x="14" y="14" width="7" height="6" rx="0.8" />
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

function IconShield({ className }: IconProps): ReactElement {
  return (
    <svg {...iconBase} className={className} width={18} height={18}>
      <path d="M12 3 19 6v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3Z" />
      <path d="M9 12.2 11 14l4-4.5" />
    </svg>
  );
}

/** Иконка подсказки по горячим клавишам. Текстовый символ читается скринридером через aria-label кнопки. */
function IconHelp({ className }: IconProps): ReactElement {
  return (
    <svg {...iconBase} className={className}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.5 9a2.6 2.6 0 0 1 5 1c0 1.7-1.7 2.2-2.3 3.2-.2.3-.2.7-.2 1.3" />
      <circle cx="12" cy="17" r="0.7" fill="currentColor" stroke="none" />
    </svg>
  );
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: "learning",
    label: "Обучение",
    items: [
      { to: "/", label: "Главная", end: true, icon: IconHome },
      { to: "/cases", label: "Кейсы", end: false, icon: IconCases },
      { to: "/explain", label: "Атлас", end: false, icon: IconAtlas },
    ],
  },
  {
    id: "tools",
    label: "Инструменты",
    items: [
      { to: "/models", label: "Модели", end: false, icon: IconModels },
      { to: "/vision", label: "Визуализация", end: false, icon: IconVision },
      { to: "/compare", label: "Сравнение", end: false, icon: IconCompare },
    ],
  },
];

/** Контекстный заголовок верхней полосы по текущему маршруту. */
function getSectionLabel(pathname: string): string {
  if (pathname === "/") return "Рабочее пространство";
  if (pathname === "/cases" || pathname === "/cases/" || pathname === "/app" || pathname === "/app/") return "Кейсы";
  if (pathname.startsWith("/cases/")) return "Учебный кейс";
  if (pathname.startsWith("/sessions/") && pathname.endsWith("/debrief")) return "Разбор";
  if (pathname.startsWith("/sessions/")) return "Сессия";
  if (pathname === "/models" || pathname.startsWith("/models/")) return "Модели";
  if (pathname === "/explain" || pathname === "/explain/") return "Атлас";
  if (pathname.startsWith("/explain/")) return "Атлас";
  if (pathname === "/vision" || pathname.startsWith("/vision/")) return "Визуализация";
  if (pathname === "/compare" || pathname.startsWith("/compare/")) return "Сравнение";
  if (pathname === "/for-hospitals" || pathname.startsWith("/for-hospitals/")) return "Для организаций";
  return "Рабочее пространство";
}

const FOR_ORGS_LABEL = "\u0414\u043b\u044f \u043e\u0440\u0433\u0430\u043d\u0438\u0437\u0430\u0446\u0438\u0439";


/** Селектор фокуса: элемент для поиска-первого focus trap внутри drawer. */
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

  // Ссылки нужны для возврата фокуса на кнопку меню и для trap внутри drawer.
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
    // При открытии подсказки закрываем мобильное меню, чтобы не было двух оверлеев и конфликта Esc.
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

  // Возврат фокуса на кнопку открытия после закрытия меню.
  useEffect(() => {
    if (wasOpenRef.current && !menuOpen) {
      menuButtonRef.current?.focus();
    }
    wasOpenRef.current = menuOpen;
  }, [menuOpen]);

  // При открытии переносим фокус внутрь drawer (на кнопку закрытия — предсказуемо).
  useEffect(() => {
    if (!menuOpen) return;
    closeButtonRef.current?.focus();
  }, [menuOpen]);

  // Блокируем прокрутку body, чтобы фон не скроллился под открытым drawer.
  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [menuOpen]);

  // Закрытие по Escape + простой focus trap (Tab/Shift+Tab цикл внутри drawer).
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
      ).filter((el) => !el.hasAttribute("disabled") && el.tabIndex !== -1);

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

      {/* Левая панель: постоянная навигация для десктопа. */}
      <aside className="shell-rail" aria-label="Основная панель">
        <BrandHome />

                <nav className="shell-nav" aria-label="Основная навигация">
          {NAV_GROUPS.map((group) => (
            <div key={group.id} className="shell-nav__group">
              <p className="shell-nav__group-label">{group.label}</p>
              {group.items.map((item) => (
                <RailNavLink key={item.to} item={item} />
              ))}
            </div>
          ))}
        </nav>

        <div className="shell-rail__foot">
          <Link className="shell-rail__org-link" to="/for-hospitals">
            {FOR_ORGS_LABEL}
          </Link>
          <button
            type="button"
            className="shell-shortcuts-btn"
            aria-label="Горячие клавиши"
            aria-haspopup="dialog"
            aria-expanded={shortcutsOpen}
            title="Горячие клавиши (?)"
            onClick={openShortcuts}
          >
            <IconHelp className="shell-shortcuts-btn__icon" />
            <span className="shell-shortcuts-btn__label">Клавиши</span>
            <span className="shell-shortcuts-btn__hint" aria-hidden="true">?</span>
          </button>
          <ModeBadge />
          <NetworkStatus online={online} />
          <p className="shell-version">v0.1 - Campus</p>
        </div>
      </aside>

      <div className="shell-main-wrap">
        {/* Мобильная верхняя панель: логотип + кнопка меню. */}
        <div className="shell-mobile-bar">
          <Link to="/" className="shell-mobile-brand" aria-label={`${APP_NAME} - на главную`}>
            <span className="shell-mobile-brand__mark" aria-hidden="true">
              ПУ
            </span>
            <span className="shell-mobile-brand__name">{APP_NAME}</span>
          </Link>

          <button
            ref={menuButtonRef}
            type="button"
            className="shell-menu-btn"
            aria-label={menuOpen ? "Закрыть меню" : "Открыть меню"}
            aria-expanded={menuOpen}
            aria-controls="shell-mobile-drawer"
            onClick={openMenu}
          >
            <IconMenu className="shell-menu-btn__icon" />
          </button>
        </div>

        {/* Верхняя контекстная полоса: только контекст, чтобы не конкурировать с контентом. */}
        <div className="shell-topbar" aria-label="Контекст страницы">
          <div className="shell-topbar__context">
            <p className="shell-topbar__section">{getSectionLabel(location.pathname)}</p>
            <p className="shell-topbar__sub">CAMPUS / Локальный контур</p>
          </div>
          <div className="shell-topbar__right">
            <UserMenu user={user} authReady={authReady} onLogout={onLogout} />
            <ScrollProgress />
          </div>
        </div>

        <div className="shell-banners">
          {!online && (
            <div className="offline-banner" role="status" aria-live="polite">
              <strong>Нет сети.</strong>{" "}
              {DEMO_MODE
                ? "Демо-режим работает без интернета: ответы берутся из локальных данных."
                : "Проверь соединение, пока нет доступа к сети."}
            </div>
          )}

          <div className="global-warning global-warning--calm" role="note">
            <span className="global-warning__icon" aria-hidden="true">
              <IconShield />
            </span>
            <p>
              <strong>Учебная симуляция.</strong> Не является медицинской помощью. Не ставит
              диагноз и не назначает лечение. Решения принимает человек.
            </p>
          </div>
        </div>

        <main id="main-content" className="shell-content" tabIndex={-1}>
          <PageTransition>
            <Outlet />
          </PageTransition>
        </main>

        <footer className="shell-footer">
          <p>
            {APP_NAME} - учебный симулятор клинических решений для отработки
            медицинских сценариев.
          </p>
          <p className="shell-footer__disclaimer">{DISCLAIMER}</p>
          <nav className="shell-footer__links" aria-label="Ссылки в подвале">
            <Link className="shell-footer__link" to="/models">
              Модели
            </Link>
                        <Link className="shell-footer__link" to="/compare">
              Сравнение
            </Link>
            <Link className="shell-footer__link" to="/for-hospitals">
              {FOR_ORGS_LABEL}
            </Link>
            <a
              className="shell-footer__link"
              href="https://github.com/Eagle1man/praktikum-iyubip"
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub
            </a>
          </nav>
        </footer>
      </div>

      {/* Оверлей drawer: клик по панели закрывает меню. */}
      <div
        className={`shell-drawer-overlay${menuOpen ? " is-open" : ""}`}
        aria-hidden="true"
        onClick={closeMenu}
      />

      {/* Мобильный drawer: навигация и выходящие панели. */}
      <aside
        id="shell-mobile-drawer"
        ref={drawerRef}
        className={`shell-drawer${menuOpen ? " is-open" : ""}`}
        aria-label="Мобильное меню"
        aria-hidden={!menuOpen}
        aria-labelledby={drawerTitleId}
      >
        <div className="shell-drawer__head">
          <p className="shell-drawer__title" id={drawerTitleId}>
            Навигация
          </p>
          <button
            ref={closeButtonRef}
            type="button"
            className="shell-menu-btn"
            aria-label="Закрыть меню"
            onClick={closeMenu}
          >
            <IconClose className="shell-menu-btn__icon" />
          </button>
        </div>

        <nav className="shell-nav" aria-label="Основная навигация">
          {NAV_GROUPS.map((group) => (
            <div key={group.id} className="shell-nav__group">
              <p className="shell-nav__group-label">{group.label}</p>
              {group.items.map((item) => (
                <RailNavLink key={item.to} item={item} onNavigate={closeMenu} />
              ))}
            </div>
          ))}
        </nav>

        <div className="shell-drawer__foot">
          <Link className="shell-rail__org-link" to="/for-hospitals" onClick={closeMenu}>
            {FOR_ORGS_LABEL}
          </Link>
          <button
            type="button"
            className="shell-shortcuts-btn"
            aria-label="Горячие клавиши"
            aria-haspopup="dialog"
            aria-expanded={shortcutsOpen}
            title="Горячие клавиши (?)"
            onClick={openShortcuts}
          >
            <IconHelp className="shell-shortcuts-btn__icon" />
            <span className="shell-shortcuts-btn__label">Клавиши</span>
            <span className="shell-shortcuts-btn__hint" aria-hidden="true">?</span>
          </button>
          <ModeBadge />
          <NetworkStatus online={online} />
          <p className="shell-version">v0.1 - Campus</p>
        </div>
      </aside>
    </div>
  );
}

/** Логотип/маркер в панели. Отдельный компонент, чтобы не дублировать разметку. */
function BrandHome(): ReactElement {
  return (
    <Link to="/" className="shell-brand" aria-label={`${APP_NAME} - на главную`}>
      <span className="shell-brand__mark" aria-hidden="true">
        ПУ
      </span>
      <span className="shell-brand__text">
        <span className="shell-brand__name">{APP_NAME}</span>
        <span className="shell-brand__sub">медицинский колледж ИЮБиП</span>
      </span>
    </Link>
  );
}

interface RailNavLinkProps {
  item: NavItem;
  onNavigate?: () => void;
}

/** Пункт навигации. `end` нужен для главной, чтобы она не была активна на всех маршрутах. */
function RailNavLink({ item, onNavigate }: RailNavLinkProps): ReactElement {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        `shell-nav__link${isActive ? " is-active" : ""}`
      }
      onClick={onNavigate}
    >
      <Icon className="shell-nav__icon" />
      <span className="shell-nav__label">{item.label}</span>
    </NavLink>
  );
}

/** Значок режима работы: DEMO (локальные данные) или API (живой backend). */
function ModeBadge(): ReactElement {
  const label = DEMO_MODE ? "DEMO" : "API";
  const modeClass = DEMO_MODE ? "is-demo" : "is-api";
  return (
    <span className={`shell-mode ${modeClass}`} title={DEMO_MODE ? "Работает на локальных данных" : "Работает через API"}>
      {label}
    </span>
  );
}

interface NetworkStatusProps {
  online: boolean;
}

/** Индикатор сети. Цвет точечный, чтобы уточнять в тексте. */
function NetworkStatus({ online }: NetworkStatusProps): ReactElement {
  return (
    <p className="shell-net" aria-label={online ? "Сеть: доступна" : "Сеть: нет подключения"}>
      <span className={`shell-net__dot${online ? "" : " is-offline"}`} aria-hidden="true" />
      <span>{online ? "Онлайн" : "Нет сети"}</span>
    </p>
  );
}


