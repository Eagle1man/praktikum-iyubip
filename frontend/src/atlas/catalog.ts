// Каталог атласа: связывает проверенные данные об источнике (manifest.json)
// с тем, как пластина показывается в интерфейсе.
//
// Правила:
// 1. Лицензия, автор и ссылка берутся только из manifest.json — не переписываются руками.
// 2. Поле `note` описывает, что реально видно на пластине. Если что-то не проверено —
//    так и пишем, а не додумываем анатомию.

import manifest from "./manifest.json";
import type { AtlasEntry, AtlasProvenance, AtlasSystemId } from "./types";

const SYSTEM_LABELS: Record<AtlasSystemId, string> = {
  circulation: "Кровообращение",
  respiration: "Дыхание",
  digestion: "Пищеварение",
  nervous: "Нервная система",
  dental: "Стоматология",
  musculoskeletal: "Опорно-двигательный аппарат",
};

interface CatalogMeta {
  systemId: AtlasSystemId;
  mode: "inline" | "image";
  note: string;
  limitations: string[];
  keywords: string[];
}

const META: Record<string, CatalogMeta> = {
  heart: {
    systemId: "circulation",
    mode: "inline",
    note: "Продольный разрез сердца с подписями на русском: камеры, клапаны, магистральные сосуды. Синим показаны сосуды венозной системы, красным — артериальной.",
    limitations: [
      "Учебная схема, а не операционное поле: пропорции упрощены.",
      "Не показаны венечные артерии и проводящая система.",
    ],
    keywords: [
      "сердце", "предсердие", "желудочек", "клапан", "аорта", "полая вена",
      "митральный", "трёхстворчатый", "лёгочные артерии", "лёгочные вены",
    ],
  },
  tooth: {
    systemId: "dental",
    mode: "inline",
    note: "Продольный разрез зуба: эмаль, дентин, пульпа, периодонт, корневой канал, кость челюсти.",
    limitations: [
      "Показан многокорневой зуб; у резцов и клыков один корень.",
      "Толщина тканей передана схематично.",
    ],
    keywords: [
      "зуб", "эмаль", "дентин", "пульпа", "периодонт", "корень", "коронка",
      "канал", "десна", "цемент", "фиссура",
    ],
  },
  larynx: {
    systemId: "respiration",
    mode: "inline",
    note: "Гортань, наружный вид: хрящи, связки и наружные мышцы. Подписи на русском.",
    limitations: [
      "Наружный вид: голосовые складки и полость гортани не показаны.",
      "Показан один ракурс.",
    ],
    keywords: [
      "гортань", "щитовидный хрящ", "перстневидный", "надгортанник", "трахея",
      "связка", "мышца", "подъязычная кость",
    ],
  },
  brain: {
    systemId: "nervous",
    mode: "inline",
    note: "Доли полушария большого мозга, латеральная поверхность.",
    limitations: [
      "Показаны только доли, без извилин и борозд.",
      "Одно полушарие, один ракурс.",
    ],
    keywords: [
      "мозг", "лобная доля", "теменная доля", "височная доля", "затылочная доля",
      "полушарие",
    ],
  },
  abdomen: {
    systemId: "digestion",
    mode: "inline",
    note: "Топография органов брюшной полости (пластина из атласа Грея, подписи переведены на русский).",
    limitations: [
      "Классическая гравюра 1918 года: не отражает индивидуальную изменчивость.",
      "Подписи даны к органам, видимым на пластине; часть органов скрыта.",
    ],
    keywords: [
      "брюшная полость", "желудок", "печень", "селезёнка", "кишечник",
      "топография", "органы",
    ],
  },
  pelvis: {
    systemId: "musculoskeletal",
    mode: "image",
    note: "Связки таза в трёх проекциях: спереди, сзади и сбоку. Пластина без подписей — название проекции указано над изображением.",
    limitations: [
      "Пластина не подписана: названия отдельных связок на изображении не указаны.",
      "Показан таз взрослого; половые и возрастные различия не отражены.",
    ],
    keywords: ["таз", "связки таза", "подвздошная", "крестец", "лобковая", "седалищная"],
  },
  skeleton: {
    systemId: "musculoskeletal",
    mode: "image",
    note: "Скелет человека, вид спереди, с подписями на русском: отделы позвоночника, кости черепа, пояса верхних и нижних конечностей.",
    limitations: [
      "Вид спереди: задняя поверхность не показана.",
      "Подписи встроены в изображение, по отдельным костям кликнуть нельзя.",
    ],
    keywords: [
      "скелет", "череп", "позвоночник", "ребра", "грудина", "ключица", "лопатка",
      "плечевая", "локтевая", "лучевая", "бедренная", "большеберцовая", "малоберцовая",
    ],
  },
};

function toEntry(p: AtlasProvenance): AtlasEntry | null {
  const meta = META[p.id];
  if (!meta) return null;
  return {
    ...p,
    systemId: meta.systemId,
    systemLabel: SYSTEM_LABELS[meta.systemId],
    mode: meta.mode,
    note: meta.note,
    limitations: meta.limitations,
    keywords: meta.keywords,
  };
}

const built = (manifest as AtlasProvenance[])
  .map(toEntry)
  .filter((entry): entry is AtlasEntry => entry !== null);

export const ATLAS: AtlasEntry[] = built;

export const ATLAS_SYSTEMS: { id: AtlasSystemId; label: string }[] = (
  Object.keys(SYSTEM_LABELS) as AtlasSystemId[]
).map((id) => ({ id, label: SYSTEM_LABELS[id] }));

export function getAtlasEntry(slug: string): AtlasEntry | undefined {
  return ATLAS.find((entry) => entry.id === slug);
}

/** Поиск по названию, системе и ключевым словам. Возвращает true, если запрос пуст. */
export function matchesAtlas(entry: AtlasEntry, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    entry.title,
    entry.description,
    entry.systemLabel,
    ...entry.keywords,
  ].join(" ").toLowerCase();
  return haystack.includes(q);
}
