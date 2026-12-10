// Реестр 3D-моделей.
//
// Важно: здесь НЕЛЬЗЯ статически импортировать модели. Модели тянут three.js,
// и тогда весь 3D-код попадает в чанк страницы — он скачивался бы даже при
// просмотре обычной 2D-пластины. Поэтому модели подгружаются динамически:
// three.js и геометрия приходят только при выборе режима «3D».

import type { Model3D } from "./types";

/** Пластины, у которых есть 3D-модель. Лёгкий список без зависимостей. */
export const MODEL3D_PLATES: readonly string[] = ["tooth", "heart"];

/** Есть ли у пластины 3D-версия. */
export function hasModel3D(plateId: string): boolean {
  return MODEL3D_PLATES.includes(plateId);
}

/**
 * Загружает модель по идентификатору пластины.
 *
 * Возвращает `null`, если для пластины 3D не предусмотрен — вызывающий код
 * должен остаться на 2D-версии.
 */
export async function loadModel3D(plateId: string): Promise<Model3D | null> {
  if (plateId === "tooth") {
    const module = await import("./models/tooth");
    return module.toothModel;
  }
  if (plateId === "heart") {
    const module = await import("./models/heart");
    return module.heartModel;
  }
  return null;
}
