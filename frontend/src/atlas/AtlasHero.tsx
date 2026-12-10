import { useMemo } from "react";
import type { AtlasEntry } from "./types";
import "./atlas-hero.css";

interface AtlasHeroProps {
  entries: AtlasEntry[];
}

interface HeroMetric {
  value: number;
  label: string;
  // Пояснение для aria-label: числа без контекста плохо читаются скринридером.
  ariaLabel: string;
}

export function AtlasHero({ entries }: AtlasHeroProps) {
  const metrics = useMemo<HeroMetric[]>(() => {
    // Число пластин — количество записей атласа (каждая запись = одна пластина).
    const plates = entries.length;
    // Число подписей — сумма labelCount по всем пластинам (сколько анатомических меток размечено).
    const labels = entries.reduce((sum, entry) => sum + entry.labelCount, 0);
    // Число систем — уникальные systemId (сколько систем организма представлено).
    const systems = new Set(entries.map((entry) => entry.systemId)).size;
    // Число лицензий — уникальные значения license (сколько разных лицензий у источников).
    const licenses = new Set(entries.map((entry) => entry.license)).size;

    return [
      { value: plates, label: "Пластин", ariaLabel: `${plates} пластин` },
      { value: labels, label: "Подписей", ariaLabel: `${labels} подписей` },
      { value: systems, label: "Систем", ariaLabel: `${systems} систем` },
      { value: licenses, label: "Лицензий", ariaLabel: `${licenses} лицензий` },
    ];
  }, [entries]);

  return (
    <section className="atlas-hero" aria-label="Анатомический атлас">
      {/* Декоративная рамка: угловые засечки и вертикальные риски, как на чертеже. */}
      <svg
        className="atlas-hero__frame"
        viewBox="0 0 1200 420"
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        {/* Угловые засечки (левый верх, правый верх, правый низ, левый низ). */}
        <polyline className="atlas-hero__tick" points="0,28 0,0 28,0" />
        <polyline className="atlas-hero__tick" points="1172,0 1200,0 1200,28" />
        <polyline className="atlas-hero__tick" points="1200,392 1200,420 1172,420" />
        <polyline className="atlas-hero__tick" points="28,420 0,420 0,392" />
        {/* Вертикальные риски по верхнему краю — координатная шкала листа. */}
        <line className="atlas-hero__riser" x1="240" y1="0" x2="240" y2="14" />
        <line className="atlas-hero__riser" x1="480" y1="0" x2="480" y2="10" />
        <line className="atlas-hero__riser" x1="720" y1="0" x2="720" y2="14" />
        <line className="atlas-hero__riser" x1="960" y1="0" x2="960" y2="10" />
        {/* Малые риски снизу для симметрии чертёжного поля. */}
        <line className="atlas-hero__riser" x1="240" y1="420" x2="240" y2="408" />
        <line className="atlas-hero__riser" x1="480" y1="420" x2="480" y2="412" />
        <line className="atlas-hero__riser" x1="720" y1="420" x2="720" y2="408" />
        <line className="atlas-hero__riser" x1="960" y1="420" x2="960" y2="412" />
      </svg>

      <div className="atlas-hero__inner">
        <div className="atlas-hero__main">
          <p className="atlas-hero__eyebrow">
            <span className="atlas-hero__eyebrow-line" aria-hidden="true" />
            <span className="atlas-hero__eyebrow-text">АТЛАС · ОТКРЫТЫЕ ИСТОЧНИКИ</span>
          </p>

          <h1 className="atlas-hero__title">Анатомический атлас</h1>

          <p className="atlas-hero__lead">
            Реальные медицинские иллюстрации из открытых источников (Wikimedia
            Commons) с указанием авторов и лицензий на каждой пластине. Учебный
            материал, не медицинское изделие.
          </p>
        </div>

        <div className="atlas-hero__accent" aria-hidden="true">
          {/* Декоративная «линия пульса» — визуальный акцент, не несёт смысла. */}
          <svg
            className="atlas-hero__pulse"
            viewBox="0 0 640 64"
            preserveAspectRatio="none"
            focusable="false"
          >
            <line className="atlas-hero__pulse-base" x1="0" y1="32" x2="640" y2="32" />
            <polyline
              className="atlas-hero__pulse-trace"
              points="0,32 120,32 160,32 190,32 210,10 228,54 246,18 262,32 300,32 340,32 380,32 410,32 430,14 446,50 462,22 478,32 520,32 640,32"
            />
            <circle className="atlas-hero__pulse-dot" cx="210" cy="10" r="2.5" />
            <circle className="atlas-hero__pulse-dot" cx="430" cy="14" r="2.5" />
          </svg>
          <div className="atlas-hero__coord">
            <span>REF A-01</span>
            <span>SYS ANAT</span>
          </div>
        </div>

        <dl className="atlas-hero__metrics" aria-label="Показатели атласа">
          {metrics.map((metric) => (
            <div className="atlas-hero__metric" key={metric.label}>
              <dt className="atlas-hero__metric-label">{metric.label}</dt>
              <dd className="atlas-hero__metric-value" aria-label={metric.ariaLabel}>
                {metric.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
