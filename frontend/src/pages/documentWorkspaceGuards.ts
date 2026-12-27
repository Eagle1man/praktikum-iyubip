import type { DocumentSourceKind } from "../types";

/**
 * Источник данных для генерации нового комплекта.
 * Provenance задаётся только явным действием пользователя в текущей сессии
 * (загрузка файла), чтобы открытие старого комплекта или ручное заполнение
 * не подменяли источник молча.
 */
export interface GenerationSource {
  kind: DocumentSourceKind;
  filename: string | null;
  text: string | null;
}

/** Ручной ввод — значение по умолчанию и безопасный fallback. */
export const MANUAL_GENERATION_SOURCE: GenerationSource = {
  kind: "manual",
  filename: null,
  text: null,
};

function manualSource(): GenerationSource {
  // Возвращаем копию: константа по умолчанию не должна мутироваться вызывающим кодом.
  return { kind: "manual", filename: null, text: null };
}

function hasFilename(filename: string | null): filename is string {
  return typeof filename === "string" && filename.trim().length > 0;
}

/**
 * После открытия существующего комплекта источник генерации сбрасывается.
 * Старый комплект мог быть создан из файла, но это не делает файл источником
 * нового комплекта в текущей сессии.
 */
export function sourceAfterOpenSet(): GenerationSource {
  return manualSource();
}

/**
 * Явная загрузка файла в текущей сессии — единственное место, где provenance
 * становится upload. Пустое имя файла трактуем как отсутствие файла.
 */
export function sourceAfterFileUpload(
  filename: string | null,
  text: string | null,
): GenerationSource {
  if (!hasFilename(filename)) {
    return manualSource();
  }
  return { kind: "upload", filename, text: text ?? null };
}

/**
 * Нормализация внешнего/сохранённого значения: upload без имени файла
 * считается некорректным и сводится к ручному источнику.
 */
export function normaliseGenerationSource(source: GenerationSource): GenerationSource {
  if (source.kind !== "upload" || !hasFilename(source.filename)) {
    return manualSource();
  }
  return { kind: "upload", filename: source.filename, text: source.text ?? null };
}

/**
 * Guard для асинхронных запросов (latest-wins).
 * Нужен, чтобы поздний ответ старого запроса (список/открытие/разбор файла)
 * не перетёр свежее состояние, выбранное пользователем.
 */
export interface RequestGuard {
  begin(): number;
  isLatest(token: number): boolean;
  invalidate(): void;
}

export function createRequestGuard(): RequestGuard {
  // Монотонный счётчик: каждый begin/invalidate делает предыдущие токены устаревшими.
  let counter = 0;
  return {
    begin(): number {
      counter += 1;
      return counter;
    },
    isLatest(token: number): boolean {
      return token > 0 && token === counter;
    },
    invalidate(): void {
      // Инвалидация без выдачи токена: все ранее выданные токены становятся неактуальными.
      counter += 1;
    },
  };
}