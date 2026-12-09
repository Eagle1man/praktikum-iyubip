import { Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import Landing from "./pages/Landing";
import CaseLibrary from "./pages/CaseLibrary";
import CaseSession from "./pages/CaseSession";
import Debrief from "./pages/Debrief";
import Models from "./pages/Models";
import Vision from "./pages/Vision";
import Compare from "./pages/Compare";
import NotFound from "./pages/NotFound";

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Landing />} />
        <Route path="/app" element={<CaseLibrary />} />
        <Route path="/cases" element={<CaseLibrary />} />
        <Route path="/cases/:id" element={<CaseSession />} />
        <Route path="/sessions/:id/debrief" element={<Debrief />} />
        <Route path="/models" element={<Models />} />
        <Route path="/vision" element={<Vision />} />
        <Route path="/compare" element={<Compare />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
