import { Link, useParams } from "react-router-dom";
import { EmptyState } from "../components/ui";
import { ExplainerDiagram } from "../explain/ExplainerDiagram";
import { DIAGRAMS, DIAGRAM_CATEGORIES, getDiagram } from "../explain/diagrams";
import type { DiagramCategory, DiagramDoc } from "../explain/types";
import "./ExplainPages.css";

function pluralRu(value: number, one: string, few: string, many: string): string {
  const abs = Math.abs(value) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last > 1 && last < 5) return few;
  if (last === 1) return one;
  return many;
}

function pointWord(count: number): string {
  return pluralRu(count, "точка", "точки", "точек");
}

function stepWord(count: number): string {
  return pluralRu(count, "шаг", "шага", "шагов");
}

function categoryLabel(id: DiagramCategory): string {
  return DIAGRAM_CATEGORIES.find((item) => item.id === id)?.label ?? id;
}

function getRelated(doc: DiagramDoc): DiagramDoc[] {
  const sameCategory = DIAGRAMS.filter(
    (item) => item.category === doc.category && item.slug !== doc.slug,
  );
  const others = DIAGRAMS.filter((item) => item.slug !== doc.slug);
  const pool =
    sameCategory.length >= 2
      ? sameCategory
      : [...sameCategory, ...others.filter((item) => item.category !== doc.category)];
  const picked: DiagramDoc[] = [];
  const seen = new Set<string>();
  for (const item of pool) {
    if (seen.has(item.slug)) continue;
    seen.add(item.slug);
    picked.push(item);
    if (picked.length === 2) break;
  }
  return picked;
}

function NotFoundState({ slug }: { slug: string | undefined }) {
  return (
    <div className="explain-detail">
      <div className="explain-detail__topbar">
        <Link to="/explain" className="explain-detail__back">
          <span className="explain-detail__back-arrow" aria-hidden="true">←</span>
          <span>К атласу схем</span>
        </Link>
      </div>
      <div className="explain-detail__not-found">
        <EmptyState
          title="Схема не найдена"
          text={
            slug
              ? `В атласе нет схемы с именем «${slug}». Проверьте ссылку или выберите схему из атласа.`
              : "Имя схемы не указано. Выберите схему из атласа."
          }
          action={
            <Link to="/explain" className="explain-detail__back">
              <span className="explain-detail__back-arrow" aria-hidden="true">←</span>
              <span>К атласу схем</span>
            </Link>
          }
        />
      </div>
    </div>
  );
}

export default function ExplainDetail() {
  const { slug } = useParams<{ slug: string }>();
  const doc = slug ? getDiagram(slug) : undefined;

  if (!doc) {
    return <NotFoundState slug={slug} />;
  }

  const related = getRelated(doc);

  return (
    <div className="explain-detail">
      <div className="explain-detail__topbar">
        <nav className="explain-detail__crumbs" aria-label="Хлебные крошки">
          <Link to="/explain" className="explain-detail__crumb-link">
            Атлас
          </Link>
          <span className="explain-detail__crumb-sep" aria-hidden="true">/</span>
          <span className="explain-detail__crumb-current">{categoryLabel(doc.category)}</span>
          <span className="explain-detail__crumb-sep" aria-hidden="true">/</span>
          <span className="explain-detail__crumb-current" aria-current="page">
            {doc.title}
          </span>
        </nav>

        <Link to="/explain" className="explain-detail__back">
          <span className="explain-detail__back-arrow" aria-hidden="true">←</span>
          <span>К атласу схем</span>
        </Link>
      </div>

      <ExplainerDiagram doc={doc} />

      {related.length > 0 && (
        <section className="explain-detail__related" aria-labelledby="related-diagrams-title">
          <h2 id="related-diagrams-title" className="explain-detail__related-title">
            Другие схемы
          </h2>
          <p className="explain-detail__related-lead">
            Ещё материалы по разделу «{categoryLabel(doc.category)}» и соседние разделы атласа.
          </p>
          <ul className="explain-detail__related-grid">
            {related.map((item) => (
              <li key={item.slug} className="explain-detail__related-item">
                <Link
                  to={`/explain/${encodeURIComponent(item.slug)}`}
                  className="explain-detail__related-link"
                >
                  <p className="explain-detail__related-label">{categoryLabel(item.category)}</p>
                  <p className="explain-detail__related-name">{item.title}</p>
                  <p className="explain-detail__related-desc">{item.subtitle}</p>
                  <p className="explain-detail__related-meta">
                    <span className="mono">{item.points.length}</span> {pointWord(item.points.length)}
                    {" · "}
                    <span className="mono">{item.steps.length}</span> {stepWord(item.steps.length)}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
