import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import Layout from "./components/Layout";
import PublicShell from "./marketing/PublicShell";
import { ChunkErrorBoundary, RouteFallback } from "./components/RouteFallback";
import { DEMO_MODE, fetchMe, logout } from "./auth/session";
import type { AuthUser } from "./auth/session";

// Ленивая загрузка страниц: каждый маршрут попадает в отдельный чанк,
// чтобы стартовый бандл не тащил тяжёлые экраны (CaseSession, Debrief и др.).
const Landing = lazy(() => import("./pages/Landing"));
const ForHospitals = lazy(() => import("./pages/ForHospitals"));
const CaseLibrary = lazy(() => import("./pages/CaseLibrary"));
const CaseSession = lazy(() => import("./pages/CaseSession"));
const Debrief = lazy(() => import("./pages/Debrief"));
const Models = lazy(() => import("./pages/Models"));
const Vision = lazy(() => import("./pages/Vision"));
const Compare = lazy(() => import("./pages/Compare"));
const Documentation = lazy(() => import("./pages/Documentation"));
const ExplainIndex = lazy(() => import("./pages/ExplainIndex"));
const ExplainDetail = lazy(() => import("./pages/ExplainDetail"));
const Login = lazy(() => import("./pages/Login"));
const NotFound = lazy(() => import("./pages/NotFound"));

type AuthStatus = "loading" | "ready";

function RequireAuth({
  user,
  authStatus,
}: {
  user: AuthUser | null;
  authStatus: AuthStatus;
}) {
  const location = useLocation();

  // В демо-режиме авторизация не требуется: страницы работают на локальных данных.
  if (DEMO_MODE) return <Outlet />;

  if (authStatus === "loading") {
    return <RouteFallback />;
  }

  if (!user) {
    const from = location.pathname + location.search + location.hash;
    return <Navigate to="/login" replace state={{ from }} />;
  }

  return <Outlet />;
}

function LoginGate({
  user,
  authStatus,
  onLoggedIn,
}: {
  user: AuthUser | null;
  authStatus: AuthStatus;
  onLoggedIn: (nextUser: AuthUser) => void;
}) {
  if (DEMO_MODE) {
    return <Login onLoggedIn={onLoggedIn} />;
  }

  // Пока проверяем сессию, показываем нейтральную загрузку, а не форму входа.
  if (authStatus === "loading") {
    return <RouteFallback />;
  }

  if (user) {
    return <Navigate to="/cases" replace />;
  }

  return <Login onLoggedIn={onLoggedIn} />;
}

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus>(
    DEMO_MODE ? "ready" : "loading",
  );

  useEffect(() => {
    if (DEMO_MODE) {
      return;
    }

    let active = true;
    const load = async (): Promise<void> => {
      try {
        const me = await fetchMe();
        if (!active) return;
        setUser(me);
      } finally {
        if (active) {
          setAuthStatus("ready");
        }
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, []);

  const handleLoggedIn = useCallback((nextUser: AuthUser): void => {
    setUser(nextUser);
    setAuthStatus("ready");
  }, []);

  const handleLogout = useCallback(async (): Promise<void> => {
    await logout();
    setUser(null);
  }, []);

  return (
    // Error boundary ловит сбой загрузки чанка (например, обрыв сети после деплоя),
    // а Suspense показывает скелетон, пока чанк маршрута скачивается.
    <ChunkErrorBoundary>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          {/* Вход вне общего Layout: это точка входа, а не раздел платформы. */}
          <Route
            path="/login"
            element={
              <LoginGate
                user={user}
                authStatus={authStatus}
                onLoggedIn={handleLoggedIn}
              />
            }
          />

          {/* Публичные маркетинговые страницы — вне продуктового Layout. */}
          <Route
            path="/"
            element={
              <PublicShell>
                <Landing />
              </PublicShell>
            }
          />
          <Route
            path="/for-hospitals"
            element={
              <PublicShell>
                <ForHospitals />
              </PublicShell>
            }
          />

          <Route
            element={
              <Layout
                user={user}
                authReady={authStatus === "ready"}
                onLogout={handleLogout}
              />
            }
          >
            <Route path="/explain" element={<ExplainIndex />} />
            <Route path="/explain/:slug" element={<ExplainDetail />} />
            <Route path="/models" element={<Models />} />
            <Route path="/vision" element={<Vision />} />
            <Route path="/compare" element={<Compare />} />
            <Route path="/documentation" element={<Documentation />} />

            <Route element={<RequireAuth user={user} authStatus={authStatus} />}>
              <Route path="/app" element={<CaseLibrary />} />
              <Route path="/cases" element={<CaseLibrary />} />
              <Route path="/cases/:id" element={<CaseSession />} />
              <Route path="/sessions/:id/debrief" element={<Debrief />} />
            </Route>

            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
    </ChunkErrorBoundary>
  );
}
