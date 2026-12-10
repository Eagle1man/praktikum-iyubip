import { Link, useParams } from "react-router-dom";
import { EmptyState } from "../components/ui";
import { ATLAS, getAtlasEntry } from "../atlas/catalog";
import { AtlasArticle } from "../atlas/AtlasArticle";
import { AtlasFacts } from "../atlas/AtlasFacts";
import { AtlasPlate3D } from "../atlas/AtlasPlate3D";
import type { AtlasEntry } from "../atlas/types";
import { ExplainerDiagram } from "../explain/ExplainerDiagram";
import { getDiagram } from "../explain/diagrams";
import "./ExplainPages.css";

function pickRelated(entry: AtlasEntry): AtlasEntry[] {
  const sameSystem = ATLAS.filter(
    (item) => item.systemId === entry.systemId && item.id !== entry.id,
  );
  const rest = ATLAS.filter((item) => item.id !== entry.id && item.systemId !== entry.systemId);
  return [...sameSystem, ...rest].slice(0, 3);
}

function Crumbs({ current }: { current: string }) {
  return (
    <div className="explain-detail__topbar">
      <nav className="explain-detail__crumbs" aria-label="Хлебные крошки">
        <Link to="/explain" className="explain-detail__crumb-link">
          Атлас
        </Link>
        <span className="explain-detail__crumb-sep" aria-hidden="true">/</span>
        <span className="explain-detail__crumb-current" aria-current="page">
          {current}
        </span>
      </nav>
      <Link to="/explain" className="explain-detail__back">
        <span className="explain-detail__back-arrow" aria-hidden="true">←</span>
        <span>К атласу</span>
      </Link>
    </div>
  );
}

function NotFoundState({ slug }: { slug: string | undefined }) {
  return (
    <div className="explain-detail">
      <Crumbs current="не найдено" />
      <div className="explain-detail__not-found">
        <EmptyState
          title="Материал не найден"
          text={
            slug
              ? `В атласе нет пластины с именем «${slug}». Проверьте ссылку или выберите пластину из каталога.`
              : "Имя пластины не указано. Выберите пластину из каталога."
          }
          action={
            <Link to="/explain" className="explain-detail__back">
              <span className="explain-detail__back-arrow" aria-hidden="true">←</span>
              <span>К атласу</span>
            </Link>
          }
        />
      </div>
    </div>
  );
}

export default function ExplainDetail() {
  const { slug } = useParams<{ slug: string }>();

  const atlasEntry = slug ? getAtlasEntry(slug) : undefined;
  if (atlasEntry) {
    return (
      <div className="explain-detail">
        <Crumbs current={atlasEntry.title} />
        <AtlasArticle entry={atlasEntry} others={pickRelated(atlasEntry)}>
          <AtlasPlate3D entry={atlasEntry} />
        </AtlasArticle>
        <AtlasFacts entry={atlasEntry} />
      </div>
    );
  }

  const diagram = slug ? getDiagram(slug) : undefined;
  if (diagram) {
    return (
      <div className="explain-detail">
        <Crumbs current={diagram.title} />
        <ExplainerDiagram doc={diagram} />
      </div>
    );
  }

  return <NotFoundState slug={slug} />;
}
