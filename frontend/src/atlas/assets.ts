// Импорт пластин атласа.
//
// Два способа нужны намеренно:
// - `?raw` — инлайн-SVG для страницы пластины: только так можно кликать по подписям
//   и подсвечивать структуру (внешний <img> содержимое не отдаёт).
// - `?url` — отдельный файл: миниатюры в каталоге и пластины без подписей.
//
// Инлайним только то, где есть подписи. Таз (три проекции, ~1 МБ) и скелет (~1 МБ)
// отдаются как файлы: у таза подписей нет вовсе, а скелет слишком тяжёл для бандла.

import brainRaw from "./assets/brain.svg?raw";
import abdomenRaw from "./assets/abdomen.svg?raw";
import heartRaw from "./assets/heart.svg?raw";
import larynxRaw from "./assets/larynx.svg?raw";
import toothRaw from "./assets/tooth.svg?raw";

import abdomenUrl from "./assets/abdomen.svg?url";
import brainUrl from "./assets/brain.svg?url";
import heartUrl from "./assets/heart.svg?url";
import larynxUrl from "./assets/larynx.svg?url";
import pelvisUrl from "./assets/pelvis.svg?url";
import pelvisLateralUrl from "./assets/pelvis-lateral.svg?url";
import pelvisPosteriorUrl from "./assets/pelvis-posterior.svg?url";
import skeletonUrl from "./assets/skeleton.svg?url";
import toothUrl from "./assets/tooth.svg?url";

/** Инлайн-разметка пластин. Ключ — имя файла. */
export const PLATE_MARKUP: Record<string, string> = {
  "brain.svg": brainRaw,
  "abdomen.svg": abdomenRaw,
  "heart.svg": heartRaw,
  "larynx.svg": larynxRaw,
  "tooth.svg": toothRaw,
};

/** URL пластин: миниатюры, проекции таза и скелет. */
export const PLATE_URL: Record<string, string> = {
  "brain.svg": brainUrl,
  "abdomen.svg": abdomenUrl,
  "heart.svg": heartUrl,
  "larynx.svg": larynxUrl,
  "pelvis.svg": pelvisUrl,
  "pelvis-lateral.svg": pelvisLateralUrl,
  "pelvis-posterior.svg": pelvisPosteriorUrl,
  "skeleton.svg": skeletonUrl,
  "tooth.svg": toothUrl,
};
