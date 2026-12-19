import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { listCases } from "../api/client";
import type { CaseSummary } from "../types";
import LandingHero from "../marketing/LandingHero";
import LandingPreview from "../marketing/LandingPreview";
import LandingFeatures from "../marketing/LandingFeatures";
import LandingHow from "../marketing/LandingHow";
import LandingScenarios from "../marketing/LandingScenarios";
import DocumentationPromo from "../marketing/DocumentationPromo";
import LandingAudience from "../marketing/LandingAudience";
import LandingContacts from "../marketing/LandingContacts";
import "./Landing.css";

export default function Landing() {
  const location = useLocation();
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const data = await listCases();
        if (!cancelled) {
          setCases(data);
          setError(null);
        }
      } catch (reason) {
        if (!cancelled) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Не удалось загрузить учебные кейсы.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!location.hash) {
      return;
    }

    const targetId = location.hash.slice(1);
    if (!targetId) {
      return;
    }

    const element = document.getElementById(targetId);
    if (!element) {
      return;
    }

    element.scrollIntoView({ block: "start" });
  }, [location.hash]);

  return (
    <div className="landing-page">
      <LandingHero />
      <LandingPreview />
      <LandingFeatures />
      <LandingHow />
      <LandingScenarios cases={cases} loading={loading} error={error} />
      <DocumentationPromo />
      <LandingAudience />
      <LandingContacts />
    </div>
  );
}
