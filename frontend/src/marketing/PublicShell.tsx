import type { ReactNode } from "react";
import MarketingFooter from "./MarketingFooter";
import MarketingHeader from "./MarketingHeader";
import "./marketing.css";
import "./public-shell.css";

export default function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="mkt-surface mkt-shell">
      <a className="mkt-skip-link" href="#main-content">
        Перейти к содержимому
      </a>
      <MarketingHeader />
      <main id="main-content" className="mkt-shell__main" tabIndex={-1}>
        {children}
      </main>
      <MarketingFooter />
    </div>
  );
}
