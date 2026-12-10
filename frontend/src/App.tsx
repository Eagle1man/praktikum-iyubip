import { Suspense, lazy } from "react";
import { Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import { ChunkErrorBoundary, RouteFallback } from "./components/RouteFallback";

// Ленивая загрузка страниц: каждый маршрут попадает в отдельный чанк,
// чтобы стартовый бандл не тащил тяжёлые экраны (CaseSession, Debrief и др.).
const Landing = lazy(() => import("./pages/Landing"));
const CaseLibrary = lazy(() => import("./pages/CaseLibrary"));
const CaseSession = lazy(() => import("./pages/CaseSession"));
const Debrief = lazy(() => import("./pages/Debrief"));
const Models = lazy(() => import("./pages/Models"));
const Vision = lazy(() => import("./pages/Vision"));
const Compare = lazy(() => import("./pages/Compare"));
const ExplainIndex = lazy(() => import("./pages/ExplainIndex"));
const ExplainDetail = lazy(() => import("./pages/ExplainDetail"));
const Login = lazy(() => import("./pages/Login"));
const NotFound = lazy(() => import("./pages/NotFound"));

export default function App() {
  return (
    // Error boundary ловит сбой загрузки чанка (например, обрыв сети после деплоя),
    // а Suspense показывает скелетон, пока чанк маршрута скачивается.
    <ChunkErrorBoundary>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          {/* Вход вне общего Layout: это точка входа, а не раздел платформы. */}
          <Route path="/login" element={<Login />} />
          <Route element={<Layout />}>
            <Route index element={<Landing />} />
            <Route path="/app" element={<CaseLibrary />} />
            <Route path="/cases" element={<CaseLibrary />} />
            <Route path="/cases/:id" element={<CaseSession />} />
            <Route path="/sessions/:id/debrief" element={<Debrief />} />
            <Route path="/explain" element={<ExplainIndex />} />
            <Route path="/explain/:slug" element={<ExplainDetail />} />
            <Route path="/models" element={<Models />} />
            <Route path="/vision" element={<Vision />} />
            <Route path="/compare" element={<Compare />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
    </ChunkErrorBoundary>
  );
}
