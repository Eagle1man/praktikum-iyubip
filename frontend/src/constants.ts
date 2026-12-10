export const APP_NAME = "ПрактикУМ";

export const APP_SUBTITLE =
  "Локальная AI-платформа практической подготовки медицинских специалистов";

// Обязательный юридический дисклеймер (п.70 ТЗ, раздел 12.5).
export const DISCLAIMER =
  "Учебная симуляция. Не медицинское изделие. Не заменяет врача/специалиста. Решение принимает преподаватель.";

// Специальности Медицинского колледжа ИУБИП (раздел 18.1 ТЗ).
export const SPECIALTIES = [
  { code: "34.02.01", title: "Сестринское дело" },
  { code: "31.02.02", title: "Акушерское дело" },
  { code: "31.02.06", title: "Стоматология профилактическая" },
  { code: "33.02.01", title: "Фармация" },
] as const;

// Коды специальностей из content-файлов кейсов -> человекочитаемые названия.
const SPECIALTY_LABELS: Record<string, string> = {
  nursing: "Сестринское дело",
  dentistry: "Стоматология профилактическая",
  pharmacy: "Фармация",
  obstetrics: "Акушерское дело",
};

export function specialtyLabel(value: string): string {
  return SPECIALTY_LABELS[value] ?? value;
}

// Коды сложности из content-файлов -> русские подписи.
// Код хранится в контенте, чтобы фильтры не зависели от языка интерфейса.
const DIFFICULTY_LABELS: Record<string, string> = {
  basic: "Базовый",
  beginner: "Базовый",
  intermediate: "Средний",
  advanced: "Продвинутый",
};

export function difficultyLabel(value: string): string {
  return DIFFICULTY_LABELS[value.toLowerCase()] ?? value;
}

export function formatDateTime(value?: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatTime(value?: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}
