import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { Callout } from "../components/ui";
import { PIPELINE_RULES } from "../api/documentEngine";
import DocumentationReference from "./DocumentationReference";
import DocumentationWorkspace from "./DocumentationWorkspace";
import "./Documentation.css";

type DocTab = "workspace" | "reference";

const TABS: { id: DocTab; label: string }[] = [
  { id: "workspace", label: "Рабочий стол" },
  { id: "reference", label: "Справочник" },
];

const SOURCE_NOTE_FALLBACK =
  "Составлено по входному учебному конспекту; ненормативный источник.";

const DISCLAIMER_FALLBACK =
  "Учебный макет. Не медицинское изделие. Не является медицинской рекомендацией. Все значимые выводы требуют проверки специалистом.";

export default function Documentation() {
  const [activeTab, setActiveTab] = useState<DocTab>("workspace");
  const tabRefs = useRef<Record<DocTab, HTMLButtonElement | null>>({
    workspace: null,
    reference: null,
  });

  const disclaimer = PIPELINE_RULES.disclaimer?.trim() || DISCLAIMER_FALLBACK;

  function focusTab(next: DocTab) {
    tabRefs.current[next]?.focus();
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = TABS.length - 1;
    let nextIndex: number | null = null;

    if (event.key === "ArrowRight") nextIndex = index === last ? 0 : index + 1;
    else if (event.key === "ArrowLeft") nextIndex = index === 0 ? last : index - 1;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = last;

    if (nextIndex === null) return;
    event.preventDefault();
    const nextTab = TABS[nextIndex].id;
    setActiveTab(nextTab);
    focusTab(nextTab);
  }

  return (
    <div className="doc-page">
      <header className="doc-hero">
        <div className="doc-hero__main">
          <p className="kicker doc-hero__eyebrow">Слой 5 · Учебный модуль</p>
          <h1 className="doc-hero__title">Автоматизация медицинской документации</h1>
          <p className="doc-hero__lead">
            Рабочий стол для подготовки черновиков учебных форм по записи и
            справочник по принципам автоматизации. Решение принимает
            специалист, а не система.
          </p>
          <p className="doc-hero__note">
            <span className="doc-hero__note-dot" aria-hidden="true" />
            <span>Учебная симуляция · Не медицинское изделие · ТРЕБУЕТ ПРОВЕРКИ</span>
          </p>
        </div>
        <div className="doc-hero__meta" aria-label="Статус модуля">
          <span className="doc-hero__meta-label">Режим</span>
          <span className="doc-hero__meta-value">Учебный макет</span>
          <span className="doc-hero__meta-sub">локальный / API</span>
        </div>
      </header>

      <Callout tone="warning" title="Дисклеймер">
        <p className="doc-callout__text">{disclaimer}</p>
        <p className="doc-callout__source">{SOURCE_NOTE_FALLBACK}</p>
      </Callout>

      <div className="doc-tabs-shell">
        <div className="doc-tabs" role="tablist" aria-label="Разделы модуля документации">
          {TABS.map((tab, index) => {
            const selected = activeTab === tab.id;
            const tabId = `doc-tab-${tab.id}`;
            const panelId = `doc-panel-${tab.id}`;
            return (
              <button
                key={tab.id}
                ref={(node) => {
                  tabRefs.current[tab.id] = node;
                }}
                type="button"
                role="tab"
                id={tabId}
                aria-selected={selected}
                aria-controls={panelId}
                tabIndex={selected ? 0 : -1}
                className={`doc-tab${selected ? " is-active" : ""}`}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(event) => onTabKeyDown(event, index)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <p className="doc-tabs__hint">
          «Рабочий стол» формирует черновики 5 форм по учебной записи или
          загруженному файлу. «Справочник» — принципы и каталог из 55 форм
          (ТРЕБУЕТ ПРОВЕРКИ). Финальное решение принимает специалист.
        </p>
      </div>

      {/* Не размонтируем панели при переключении вкладок: так сохраняются несохранённые правки
          и состояние чата на рабочем столе, а подтверждение пользователю не требуется. */}
      <div
        role="tabpanel"
        id="doc-panel-workspace"
        aria-labelledby="doc-tab-workspace"
        className="doc-tabpanel"
        hidden={activeTab !== "workspace"}
      >
        <DocumentationWorkspace />
      </div>

      <div
        role="tabpanel"
        id="doc-panel-reference"
        aria-labelledby="doc-tab-reference"
        className="doc-tabpanel"
        hidden={activeTab !== "reference"}
      >
        <DocumentationReference />
      </div>
    </div>
  );
}
