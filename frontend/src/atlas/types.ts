// Типы анатомического атласа.
// Данные о происхождении и лицензиях лежат в manifest.json (сгенерирован из Wikimedia Commons),
// презентационные данные — в catalog.ts. Смешивать их нельзя: лицензию нельзя «переписать» в UI.

export type AtlasSystemId =
  | "circulation"
  | "respiration"
  | "digestion"
  | "nervous"
  | "dental"
  | "musculoskeletal";

export interface AtlasView {
  id: string;
  title: string;
  file: string;
  pageUrl: string;
}

/** Фактическая запись из manifest.json: только проверяемые данные об источнике. */
export interface AtlasProvenance {
  id: string;
  title: string;
  description: string;
  file: string;
  sourceTitle: string;
  sourceUrl: string;
  pageUrl: string;
  license: string;
  licenseUrl: string;
  author: string;
  attributionRequired: boolean;
  shareAlike: boolean;
  labelCount: number;
  labels: string[];
  views?: AtlasView[];
}

/** Запись каталога: происхождение + то, как пластина показывается в интерфейсе. */
export interface AtlasEntry extends AtlasProvenance {
  systemId: AtlasSystemId;
  systemLabel: string;
  /** Как встраивается пластина: инлайн-SVG (можно кликать подписи) или обычная картинка. */
  mode: "inline" | "image";
  /** Почему выбрана именно эта пластина и что на ней показано — без домыслов. */
  note: string;
  /** Чего на пластине нет или что упрощено. */
  limitations: string[];
  /** Поисковые слова на русском (включая синонимы, которых нет в подписях). */
  keywords: string[];
}
