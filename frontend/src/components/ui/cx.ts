export type ClassValue = string | false | null | undefined;

/** Склеивает классы без внешних зависимостей. */
export function cx(...values: ClassValue[]): string {
  let out = "";
  for (const value of values) {
    if (!value) continue;
    out = out ? `${out} ${value}` : value;
  }
  return out;
}
