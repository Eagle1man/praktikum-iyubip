// Разбор свободного сообщения чата в учебную запись и ответы ассистента.
//
// Контур LOCAL ONLY: здесь нет обращений к сети и нет облачных LLM. Ассистент
// работает по детерминированным правилам, поэтому его ответы воспроизводимы и
// проверяемы, а на ВМ и в статическом демо используется один и тот же код.
//
// Принципы:
//   * не выдумывать факты: чего нет в сообщении, того нет и в записи;
//   * не подставлять дозировки, нормы и «похожие» значения;
//   * персональные данные не извлекаются: при признаках ПДн поля идентификации
//     пропускаются, а пользователь получает предупреждение;
//   * подпись и клинические решения — только за человеком.
import { normalizeDateInput, validateDocumentRecord } from "./documentEngine";
import type { DocumentRecord, PipelineRecordField, PipelineRules } from "../types";

export type ChatAction = "none" | "generate" | "example" | "reset";

export interface ChatReply {
  text: string;
  warnings: string[];
  action: ChatAction;
  /** Только новые/изменённые значения (нормализованные). */
  patch: DocumentRecord;
  /** Запись после применения patch. */
  merged: DocumentRecord;
  ready: boolean;
  missing: string[];
  updatedLabels: string[];
  hasNewValues: boolean;
  /** Поля, очищенные командой пользователя. */
  clearedFields: string[];
}

export interface ChatRequest {
  text: string;
  record: DocumentRecord;
  rules: PipelineRules;
  now?: Date;
  /** Можно ли сформировать комплект автоматически (нет открытого комплекта). */
  canAutoGenerate?: boolean;
}

const MONTHS: Array<[string, number]> = [
  ["январ", 1],
  ["феврал", 2],
  ["март", 3],
  ["апрел", 4],
  ["июн", 6],
  ["июл", 7],
  ["август", 8],
  ["сентябр", 9],
  ["октябр", 10],
  ["ноябр", 11],
  ["декабр", 12],
  ["ма", 5],
];

// Разделитель «поле: значение» или «поле — значение». Дефис без пробелов
// разделителем не считается: «пациент-01» — это идентификатор, а не значение.
const SEP = "(?:\\s*[:—–]\\s*|\\s+-\\s+)";

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function makeIso(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function monthFromWord(word: string): number | null {
  const lower = word.toLowerCase();
  for (const [stem, month] of MONTHS) {
    if (lower.startsWith(stem)) return month;
  }
  return null;
}

function overlaps(used: Array<[number, number]>, start: number, end: number): boolean {
  return used.some(([from, to]) => start < to && end > from);
}

function formatRu(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}.${month}.${year}`;
}

function collapse(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

const STOP_BASE =
  "на(?=\\s|$)|от(?=\\s|$)|против(?=\\s|$)|прививк|вакцин|серия|доз|специалист|медсестр|врач|фельдшер|дата|возраст|пол(?=\\s|$)|сегодня|вчера|провести|сделать";

function trimCandidate(
  value: string,
  mode: "generic" | "patient" | "vaccine" | "specialist" = "generic",
): string {
  let stops: string[];
  if (mode === "specialist") {
    // В роли специалиста «учебная», «по вакцинации», «по прививкам» — часть
    // роли, поэтому общий список стоп-слов здесь не подходит.
    stops = [
      "специалист|исполнитель|дата|возраст|серия|доз|сегодня|вчера|провести|сделать|пациент|препарат|пол(?=\\s|$)",
    ];
  } else {
    stops = [STOP_BASE];
    // В значении пациента слова «пациент»/«учебный» — часть идентификатора,
    // а в названии препарата слово «препарат» — часть названия.
    if (mode !== "vaccine") stops.push("препарат");
    if (mode !== "patient") stops.push("пациент", "учебн");
  }
  const stopPattern = new RegExp(`\\s+(?:${stops.join("|")})`, "i");
  let out = collapse(value).replace(/^[«"']+|[»"']+$/g, "");
  out = out.split(stopPattern)[0];
  out = out.replace(/\b\d{1,2}[./]\d{1,2}[./]\d{4}\b.*$/, "");
  out = out.replace(/\b\d{4}-\d{2}-\d{2}\b.*$/, "");
  out = out.replace(/[.,;:]+$/g, "");
  return collapse(out);
}

function firstGroup(text: string, patterns: RegExp[]): string | null {
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    const value = match?.[1];
    if (value && value.trim()) return value.trim();
  }
  return null;
}

function normalizePatient(value: string): string {
  let out = collapse(value);
  // Нормализуем падежные формы служебных слов в именительном.
  out = out.replace(/(^|\s)пациент(?:а|у|ом|е|ке|ку|ки|кой|ка)?(?![\wа-яёА-ЯЁ])/gi, "$1пациент");
  out = out.replace(/(^|\s)реб[её]н(?:ок|ка|ку|ком|ке)(?![\wа-яёА-ЯЁ])/gi, "$1ребёнок");
  out = out.replace(/(^|\s)больн(?:ой|ого|ому|ым|ом|ая|ую)(?![\wа-яёА-ЯЁ])/gi, "$1пациент");
  // Маркер "учебный ..." приводим к аккуратному виду.
  out = out.replace(/(^|\s)учебн(?:ый|ого|ому|ым|ом|ая|ую|ое)\s+/gi, "$1учебный ");
  // Склеиваем "учебный пациент-05" / "учебный ребёнок-01" в канонический вид.
  out = out.replace(/\bучебный\s+пациент\s*[-–—]?\s*(\d+)\b/gi, "учебный пациент-$1");
  out = out.replace(/\bучебный\s+ребёнок\s*[-–—]?\s*(\d+)\b/gi, "учебный ребёнок-$1");
  // "пациент учебный пациент-05" -> "учебный пациент-05"
  out = out.replace(/\bпациент\s+(учебный\s+(?:пациент|ребёнок)\s*[-–—]?\s*\d+)\b/gi, "$1");
  out = out.replace(/\bребёнок\s+(учебный\s+(?:пациент|ребёнок)\s*[-–—]?\s*\d+)\b/gi, "$1");
  // Убираем одиночное служебное слово в начале, если дальше есть реальный идентификатор.
  out = out.replace(/^(?:пациент|ребёнок)\s+(?=\S)/i, (m0) => {
    const rest = out.slice(out.indexOf(m0) + m0.length).trim();
    return isGenericPatient(rest) ? m0 : "";
  });
  return collapse(out);
}

function isGenericPatient(value: string): boolean {
  const v = collapse(value).toLowerCase();
  if (!v) return true;
  // Одиночные обобщённые слова.
  if (/^(?:пациент|пациентка|ребёнок|ребенок|больной|больная)$/.test(v)) return true;
  // "учебный пациент/ребёнок" без номера/идентификатора.
  if (/^учебный\s+(?:пациент|ребёнок|ребенок)$/.test(v)) return true;
  // Явные заглушки вместо идентификатора.
  if (/^(?:без\s+(?:номера|идентификатора|id)|неизвестн[оа]?|не\s+указан[оа]?|нет|отсутствует)$/i.test(v)) return true;
  return false;
}

function looksLikeFullName(value: string): boolean {
  if (/^учебн/i.test(value)) return false;
  const words = value.split(/\s+/).filter((word) => /^[А-ЯЁ][а-яё-]+$/.test(word));
  return words.length >= 2;
}

function looksLikeSpecialistRealName(value: string): boolean {
  // "Иванов Иван" (два слова с заглавной), "врач Иванова" / "медсестра Петрова"
  // (роль + фамилия) или одиночная фамилия после метки «специалист: Сидоров».
  if (looksLikeFullName(value)) return true;
  const trimmed = value.trim();
  if (/^учебн/i.test(trimmed)) return false;
  const firstWord = trimmed.split(/\s+/)[0] ?? "";
  if (
    /^[А-ЯЁ][а-яё-]+(?:ов|ев|ёв|ин|ын|ов[аыу]?|ев[аыу]?|ин[аыу]?|ын[аыу]?|ск(?:ая|ий|ой)|цк(?:ая|ий|ой)|ко|ук|юк|енко|чук|ян)$/u.test(
      firstWord,
    )
  ) {
    return true;
  }
  const m = /^(?:врач|медсестр[аы]|фельдшер|акушерк[аи]|фармацевт|специалист)(?:[-\s]+[а-яё-]+)*\s+([А-ЯЁ][а-яё-]{1,})(?:\s+[А-ЯЁ][а-яё-]{1,})?$/u.exec(trimmed);
  if (!m) return false;
  const tail = m[1].toLowerCase();
  // Не считаем именем, если хвост — это обычное описание роли, а не фамилия.
  const roleWords = new Set([
    "прививочного", "прививочный", "процедурного", "процедурный", "учебный", "учебная",
    "дежурный", "дежурная", "кабинета", "отделения", "общей", "участковый", "участковая",
    "педиатр", "терапевт", "хирург", "анестезист",
  ]);
  if (roleWords.has(tail)) return false;
  return true;
}

function findPersonalData(text: string): boolean {
  // Длинные числовые последовательности считаем ПДн, кроме явных учебных
  // реквизитов препарата: серия/доза/номер препарата могут быть длинными.
  for (const match of text.matchAll(/\b\d{10,12}\b/g)) {
    const index = match.index ?? 0;
    const before = text.slice(Math.max(0, index - 28), index).toLowerCase();
    if (/(?:серия|партия|доза|дозировка|препарат|вакцина|прививка|контрольный\s+номер)\s*(?:[:—–-]\s*)?$/i.test(before)) {
      continue;
    }
    return true;
  }
  return (
    /\b\d{3}-\d{3}-\d{3}[ -]?\d{2}\b/.test(text) ||
    /(?:\+7|8)[\s\-()]*\d{3}[\s\-()]*\d{3}[\s\-()]*\d{2}[\s\-()]*\d{2}\b/.test(text) ||
    // Паспорт: серия и номер, записанные двумя группами.
    /\b\d{4}\s+\d{6}\b/.test(text) ||
    // Ключевое слово имеет смысл только вместе с реальным значением-цифрой.
    /(?:полис|снилс|паспорт|инн|телефон|мобильн[а-яё]*|тел\.?)\s*(?:№|номер|[:—–-])?\s*\+?\d/i.test(text)
  );
}

interface DateHit {
  iso: string;
  index: number;
  isBirth: boolean;
  relative: boolean;
}

function findDates(text: string, now: Date): { hits: DateHit[]; partialWithoutYear: boolean; shortYearDate: boolean } {
  const hits: DateHit[] = [];
  const used: Array<[number, number]> = [];

  for (const match of text.matchAll(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g)) {
    const iso = makeIso(Number(match[1]), Number(match[2]), Number(match[3]));
    if (!iso || match.index === undefined) continue;
    hits.push({ iso, index: match.index, isBirth: false, relative: false });
    used.push([match.index, match.index + match[0].length]);
  }

  for (const match of text.matchAll(/\b(\d{1,2})[./](\d{1,2})[./](\d{4})\b/g)) {
    if (match.index === undefined || overlaps(used, match.index, match.index + match[0].length)) continue;
    const iso = makeIso(Number(match[3]), Number(match[2]), Number(match[1]));
    if (!iso) continue;
    hits.push({ iso, index: match.index, isBirth: false, relative: false });
    used.push([match.index, match.index + match[0].length]);
  }

  for (const match of text.matchAll(
    /\b(\d{1,2})\s+(январ[яь]|феврал[яь]|март[а]?|апрел[яь]|ма[яй]|июн[яь]|июл[яь]|август[а]?|сентябр[яь]|октябр[яь]|ноябр[яь]|декабр[яь])\s+(\d{4})\b/gi,
  )) {
    if (match.index === undefined || overlaps(used, match.index, match.index + match[0].length)) continue;
    const month = monthFromWord(match[2]);
    const iso = month ? makeIso(Number(match[3]), month, Number(match[1])) : null;
    if (!iso) continue;
    hits.push({ iso, index: match.index, isBirth: false, relative: false });
    used.push([match.index, match.index + match[0].length]);
  }

  if (hits.length === 0) {
    const relative = /(?:^|[^\wа-яё])(сегодня|вчера)(?![\wа-яё])/i.exec(text);
    if (relative?.index !== undefined) {
      const word = relative[1];
      const wordIndex = relative.index + relative[0].indexOf(word);
      const date = new Date(now.getTime());
      if (/вчера/i.test(word)) date.setDate(date.getDate() - 1);
      const iso = makeIso(date.getFullYear(), date.getMonth() + 1, date.getDate());
      if (iso) {
        hits.push({ iso, index: wordIndex, isBirth: false, relative: true });
      }
    }
  }

  for (const hit of hits) {
    const before = text.slice(Math.max(0, hit.index - 24), hit.index).toLowerCase();
    hit.isBirth = /рожд|родил/.test(before);
  }

  const partialWithoutYear =
    hits.length === 0 &&
    /\d{1,2}\s+(?:январ[ья]|феврал[ья]|март[а]?|апрел[ья]|ма[йя]|июн[ья]|июл[ья]|август[а]?|сентябр[ья]|октябр[ья]|ноябр[ья]|декабр[ья])(?![\wа-яёА-ЯЁ])/i.test(
      text,
    );

  // Двузначный год (15.01.26). 4-значный уже распознан выше.
  const shortYearDate =
    hits.length === 0 &&
    /\b\d{1,2}[./]\d{1,2}[./](\d{2})\b(?!\d)/.test(text);

  return { hits, partialWithoutYear, shortYearDate };
}

function extractPatch(text: string, now: Date, clearedKeys: Set<string>): {
  patch: DocumentRecord;
  warnings: string[];
  notes: string[];
  partialDate: boolean;
  shortYearDate: boolean;
  skipIdentity: boolean;
  birthDateDetected: boolean;
  realNameDetected: boolean;
  relativeDate: boolean;
} {
  const patch: DocumentRecord = {};
  const warnings: string[] = [];
  const notes: string[] = [];
  const skipIdentity = findPersonalData(text);
  let realNameDetected = false;

  const { hits, partialWithoutYear, shortYearDate } = findDates(text, now);
  const birthHit = hits.find((hit) => hit.isBirth);
  const eventHit = hits.find((hit) => !hit.isBirth);
  if (eventHit && !clearedKeys.has("event_date")) {
    patch.event_date = eventHit.iso;
    notes.push(
      eventHit.relative
        ? `дата события — ${formatRu(eventHit.iso)} (по слову «сегодня/вчера», проверьте)`
        : `дата события — ${formatRu(eventHit.iso)}`,
    );
    if (hits.filter((hit) => !hit.isBirth).length > 1) {
      warnings.push("В сообщении несколько дат — взята первая. Проверьте дату события.");
    }
  }
  // Дата рождения — персональные данные, поэтому в поле возраста её не
  // переносим: пользователь получает предупреждение и может указать возраст.
  const birthDateDetected = Boolean(birthHit);
  if (birthHit) {
    warnings.push(
      "Дата рождения — персональные данные: не извлекаю её в запись. Укажите возраст, например «7 лет».",
    );
  }

  const patientRole = "(?:пациент(?:а|у|ом|е|ке|ку|ки|кой|ка)?|реб[её]н(?:ок|ка|ку|ком|ке)|больн(?:ой|ого|ому|ым|ом|ая|ую))";
  const patientSep = "(?:\\s*[:–—-]\\s*|\\s+теперь\\s+|\\s+это\\s+|\\s+)";
  const patientId = "((?:учебн(?:ый|ого|ому|ым|ом|ая|ую|ое)\\s+)?(?:пациент(?:а|у|ом|е|ке|ку|ки|кой|ка)?|реб[её]н(?:ок|ка|ку|ком|ке))\\s*[-–—№]?\\s*\\d+[A-Za-zА-Яа-яЁё0-9\\-/]*)";
  const patientIdFree = "((?:учебн(?:ый|ого|ому|ым|ом|ая|ую|ое)\\s+)(?:пациент(?:а|у|ом|е|ке|ку|ки|кой|ка)?|реб[её]н(?:ок|ка|ку|ком|ке))\\s*[-–—№]?\\s*\\d+[A-Za-zА-Яа-яЁё0-9\\-/]*)";
  const patientLabeled = firstGroup(text, [
    new RegExp(`${patientRole}${patientSep}${patientId}`, "i"),
    new RegExp(`(?:учебн(?:ый|ого|ому|ым|ом|ая|ую|ое)\\s+)?${patientRole}\\s*(?:[-–—№]\\s*\\d+\\s*)?${SEP}([^,;.\\n]{2,80})`, "i"),
  ]);
  const patientFree = firstGroup(text, [
    new RegExp(patientIdFree, "i"),
    new RegExp(`\\b${patientId}\\b`, "i"),
  ]);
  const patientRaw = patientLabeled ?? patientFree;
  if (patientRaw && !skipIdentity && !clearedKeys.has("patient_label")) {
    const value = normalizePatient(trimCandidate(patientRaw, "patient"));
    if (value && !isGenericPatient(value)) {
      if (looksLikeFullName(value)) {
        realNameDetected = true;
        warnings.push(
          "Похоже на реальные ФИО. Для учебной записи используйте идентификатор вида «учебный пациент-01»; значение не записано.",
        );
      } else {
        patch.patient_label = value;
        notes.push(`Пациент — ${value}`);
      }
    }
  }
  if (!patch.patient_label && !skipIdentity && !clearedKeys.has("patient_label")) {
    const nameLike = firstGroup(text, [
      new RegExp(`${patientRole}${patientSep}([А-ЯЁ][а-яё]+(?:\\s+[А-ЯЁ][а-яё]+){1,2})(?=[\\s,;.]|$)`, "i"),
    ]);
    if (nameLike) {
      const value = collapse(nameLike);
      if (looksLikeFullName(value) && !isGenericPatient(value)) {
        realNameDetected = true;
        warnings.push(
          "Похоже на реальные ФИО. Для учебной записи используйте идентификатор вида «учебный пациент-01»; значение не записано.",
        );
      }
    }
  }

  const vaccineLabeled = firstGroup(text, [
    new RegExp(
      `(?:препарат|вакцина|мибп|иммунобиологическ[а-яё]*\\s+препарат)\\s*(?:№\\s*\\d+\\s*)?(?:[:—–]\\s*|[-–—]\\s+|«\\s*)?([^,;\\n»]{2,80})`,
      "i",
    ),
  ]);
  const vaccineFrom = firstGroup(text, [
    /(?:прививк[а-яё]*|вакцинац[а-яё]*|вакцин[а-яё]*)\s+(?:от|против)\s+([^,;\n]{2,80})/i,
  ]);
  const vaccineShort = firstGroup(text, [
    new RegExp(`прививк[а-яё]*\\s*[:—–]\\s*([^,;.\\n]{2,60})`, "i"),
  ]);
  let vaccine: string | null = null;
  if (vaccineLabeled) {
    const candidate = trimCandidate(vaccineLabeled, "vaccine");
    // «вакцина без дозы» / «препарат не указан» — это не название препарата.
    if (candidate && !/^(?:без|не)(?:\s|$)/i.test(candidate)) {
      // «вакцина от гриппа 15.01.2026» → capture даёт «от гриппа»; сохраняем
      // слово «вакцина», чтобы название читалось как в сообщении.
      vaccine = /^(?:от|против)(?:\s|$)/i.test(candidate) ? `вакцина ${candidate}` : candidate;
    }
  } else if (vaccineFrom) {
    vaccine = `прививка от ${trimCandidate(vaccineFrom, "vaccine")}`;
  } else if (vaccineShort) {
    const candidate = trimCandidate(vaccineShort, "vaccine");
    if (!/^(?:учебн|пациент|дата|препарат|серия|доза|специалист|медсестр|врач)/i.test(candidate)) {
      vaccine = candidate;
    }
  }
  if (vaccine && vaccine.length >= 2 && !clearedKeys.has("vaccine_name")) {
    patch.vaccine_name = vaccine;
    notes.push(`препарат/прививка — ${vaccine}`);
  }

  const series = firstGroup(text, [
    /(?:серия|партия|контрольный\s+номер)\s*(?:[:—–]\s*|[-–—]\s+)?([A-Za-zА-Яа-яЁё0-9][A-Za-zА-Яа-яЁё0-9\-/]{0,39})/i,
  ]);
  if (series && !clearedKeys.has("series")) {
    patch.series = trimCandidate(series);
    notes.push(`серия — ${patch.series}`);
  }

  const dose = firstGroup(text, [
    /(?:доза|дозировка)\s*(?:[:—–]\s*|[-–—]\s+)?(\d+(?:[.,]\d+)?(?:\s*(?:мл|мг|мкг|г|ед|ме|доз[аы]))?|[^,;.\n]{1,40})/i,
  ]);
  if (dose && !clearedKeys.has("dose")) {
    patch.dose = trimCandidate(dose);
    notes.push(`доза — ${patch.dose}`);
  }

  const specialistRole =
    "(?:врач(?:[-\\s]+[а-яё]+){0,4}|медсестр[аы](?:[-\\s]+[а-яё]+){0,4}|фельдшер(?:[-\\s]+[а-яё]+){0,4}|акушерк[аи](?:[-\\s]+[а-яё]+){0,4}|фармацевт(?:[-\\s]+[а-яё]+){0,4}|провизор(?:[-\\s]+[а-яё]+){0,4}|терапевт(?:[-\\s]+[а-яё]+){0,4}|педиатр(?:[-\\s]+[а-яё]+){0,4}|хирург(?:[-\\s]+[а-яё]+){0,4}|невролог(?:[-\\s]+[а-яё]+){0,4}|кардиолог(?:[-\\s]+[а-яё]+){0,4}|стоматолог(?:[-\\s]+[а-яё]+){0,4}|офтальмолог(?:[-\\s]+[а-яё]+){0,4}|оториноларинголог(?:[-\\s]+[а-яё]+){0,4}|гинеколог(?:[-\\s]+[а-яё]+){0,4}|акушер-гинеколог(?:[-\\s]+[а-яё]+){0,4}|эндокринолог(?:[-\\s]+[а-яё]+){0,4}|дерматолог(?:[-\\s]+[а-яё]+){0,4}|психиатр(?:[-\\s]+[а-яё]+){0,4}|фтизиатр(?:[-\\s]+[а-яё]+){0,4}|эпидемиолог(?:[-\\s]+[а-яё]+){0,4}|анестезиолог(?:[-\\s]+[а-яё]+){0,4}|реаниматолог(?:[-\\s]+[а-яё]+){0,4}|дежурант(?:[-\\s]+[а-яё]+){0,4})";
  const specialistLabeled = firstGroup(text, [
    new RegExp(
      `(?:специалист|исполнитель|должность|врач|медицинск(?:ая|ий)\\s+сестр[аы]|медсестр[аы]|фельдшер)\\s*(?:[:–—]\\s*|[-–—]\\s+)([^,;.\\n]{2,80})`,
      "i",
    ),
    // "специалист медсестра" / "специалист врач-педиатр" (без разделителя, но роль известна)
    new RegExp(`(?:специалист|исполнитель)\\s+(${specialistRole})`, "i"),
  ]);
  const specialistFree = firstGroup(text, [
    new RegExp(`(${specialistRole})`, "i"),
  ]);
  const specialistRaw = specialistLabeled ?? specialistFree;
  if (specialistRaw && !skipIdentity && !clearedKeys.has("specialist")) {
    let value = trimCandidate(specialistRaw, "specialist").replace(/\s+(?:и|или|а|но|с|по|на)$/i, "");
    // Нормализуем регистр первой буквы роли, не ломая остальное.
    value = value.replace(/^(врач|медсестр[аы]|фельдшер|акушерк[аи]|фармацевт)/i, (m) => m.toLowerCase());
    // Канонизируем "медицинская сестра" -> "медсестра" в начале, если дальше нет уточнения.
    value = value.replace(/^медицинская\s+сестра\b/i, "медсестра");
    value = value.replace(/^медицинский\s+фельдшер\b/i, "фельдшер");
    value = collapse(value);
    if (value.length >= 2 && !/^(?:специалист|исполнитель)$/i.test(value)) {
      if (looksLikeSpecialistRealName(value)) {
        realNameDetected = true;
        warnings.push(
          "Похоже на реальные ФИО специалиста. Используйте учебную роль, например «медсестра прививочного кабинета»; значение не записано.",
        );
      } else {
        patch.specialist = value;
        notes.push(`Специалист — ${value}`);
      }
    }
  }

  if (!patch.specialist && !skipIdentity && !clearedKeys.has("specialist")) {
    const nameLike = firstGroup(text, [
      /(?:специалист|исполнитель|врач|медсестра|фельдшер|ответственный)\s*[:—\-]?\s*([А-ЯЁ][а-яё]+(?:\s+[А-ЯЁ][а-яё]+){1,2})(?=[\s,;.]|$)/i,
    ]);
    if (nameLike) {
      const value = collapse(nameLike);
      if (looksLikeFullName(value) || looksLikeSpecialistRealName(value)) {
        realNameDetected = true;
        warnings.push(
          "Похоже на реальные ФИО специалиста. Используйте учебную роль, например «медсестра прививочного кабинета»; значение не записано.",
        );
      }
    }
  }

  const age = firstGroup(text, [
    /\b(\d{1,2}\s*(?:лет|год(?:а|ов)?|мес(?:яцев|яца)?))(?![\wа-яё])/i,
  ]);
  if (age && !patch.age && !clearedKeys.has("age")) {
    patch.age = collapse(age);
    notes.push(`возраст — ${patch.age}`);
  }

  const sexRaw = firstGroup(text, [
    /(?:^|[^\wа-яё])(женский|мужской|женщина|мужчина|девочка|мальчик)(?![\wа-яё])/i,
  ]);
  if (sexRaw && !clearedKeys.has("sex")) {
    const lower = sexRaw.toLowerCase();
    patch.sex = /женщ|девочк|женск/.test(lower) ? "женский" : "мужской";
    notes.push(`пол — ${patch.sex}`);
  }

  if (!clearedKeys.has("event_type")) {
    if (/(привив|вакцин|иммуниз|иммунопрофил)/i.test(text)) {
      // Если команда очистки относится к другому полю, слово «прививка/вакцина»
      // может быть частью команды («прививка без дозы»): не меняем тип события
      // без распознанного препарата.
      if (clearedKeys.size === 0 || Boolean(vaccine)) {
        patch.event_type = "Профилактическая прививка";
      }
    } else if (/(осмотр|наблюден|диспансер)/i.test(text)) {
      patch.event_type = "Осмотр/наблюдение";
    }
  }

  if (skipIdentity) {
    warnings.push(
      "В сообщении есть признаки персональных данных (номер документа, телефона и т.п.). Идентификационные поля (пациент, специалист) не извлекаются; остальные учебные поля разобраны только из явно указанных слов. Используйте только учебные/обезличенные данные.",
    );
  }
  if (partialWithoutYear) {
    warnings.push("Дата указана без года. Год не добавляется автоматически: укажите полный год, например 15.01.2026.");
  }
  if (shortYearDate) {
    warnings.push("Год указан двумя цифрами — укажите полный год, например 15.01.2026.");
  }

  return {
    patch,
    warnings,
    notes,
    partialDate: partialWithoutYear || shortYearDate,
    shortYearDate,
    skipIdentity,
    birthDateDetected,
    realNameDetected,
    relativeDate: Boolean(eventHit?.relative),
  };
}

interface ClearHit {
  key: string;
  label: string;
}

function extractClears(text: string): ClearHit[] {
  // Команды очистки: "убери серию", "удали дозу", "очисти возраст", "без серии", "доза не нужна"
  // ВАЖНО: \b в JS не работает с кириллицей, поэтому используем lookaround по кириллице.
  const B = "(?<![а-яёА-ЯЁ])";
  const E = "(?![а-яёА-ЯЁ])";
  // Отрицание не считается командой: «не уберите серию», «не удалите дозу».
  const positiveText = text.replace(
    /(?<![а-яёА-ЯЁ])не\s+(?:убер[а-яё]*|удал[а-яё]*|очист[а-яё]*|сброс[а-яё]*|убра[а-яё]*|без(?=\s))/gi,
    " ",
  );
  const verbSource =
    "убер(?:и|ите|ть)|удал(?:и|ите|ить)|очист(?:и|ите|ить)|сброс(?:ь|ьте|ить)|убрать|удалить|очистить|сбросить";
  const verbRe = new RegExp(`${B}(?:${verbSource})${E}`, "i");
  const verbMatch = verbRe.exec(positiveText);
  const hasBez = new RegExp(`${B}без\\s+`, "i").test(positiveText);
  const hasNeNuzhna = /не\s+нужн[аоы]/i.test(positiveText);
  if (!verbMatch && !hasBez && !hasNeNuzhna) return [];

  // Хвост после глагола очистки до конца предложения или противопоставления
  // «а/но»: «очисти серию и дозу» очистит оба поля, а «убери серию, а дату
  // оставь» — только серию. «без серии и дозы» даёт хвост после «без».
  let verbTail = "";
  if (verbMatch && verbMatch.index !== undefined) {
    const rest = positiveText.slice(verbMatch.index + verbMatch[0].length);
    verbTail = rest.split(/[.;\n]|,\s*(?:а|но)(?![а-яё])/i)[0] ?? "";
  }
  let bezTail = "";
  const bezMatch = new RegExp(`${B}без${E}\\s+([^.;\\n]+)`, "i").exec(positiveText);
  if (bezMatch?.[1]) bezTail = bezMatch[1];

  const fieldPatterns: Array<{ key: string; label: string; pattern: RegExp }> = [
    { key: "event_date", label: "Дата события", pattern: /(?:дат[уаые]\s+события|событи[еяю]\s+даты|дат[уаые](?!\s+рождения))/i },
    { key: "patient_label", label: "Пациент", pattern: /(?:пациент[аоуе]?|реб[её]н(?:ок|ка|ку|ком|ке)|идентификатор(?:\s+пациента)?)/i },
    { key: "age", label: "Возраст/дата рождения", pattern: /(?:возраст|дат[уаые]\s+рождения|рождени[еяю])/i },
    { key: "sex", label: "Пол", pattern: /(?<![а-яёА-ЯЁ])пол(?![а-яёА-ЯЁ])/i },
    { key: "event_type", label: "Тип события", pattern: /(?:тип\s+события|событи[еяю](?!\s+даты))/i },
    { key: "vaccine_name", label: "Препарат/вакцина", pattern: /(?:препарат|вакцин[уаые]|прививк[уаие])/i },
    { key: "series", label: "Серия/партия", pattern: /(?:сери[юяие]|парти[юяие])/i },
    { key: "dose", label: "Доза/дозировка", pattern: /(?:доз[уаые]|дозировк[уаие])/i },
    { key: "specialist", label: "Специалист/исполнитель", pattern: /(?:специалист[аоуе]?|исполнител[ьяею]|врач[ауеом]?|медсестр[уыае]|роль)/i },
  ];

  const hits: ClearHit[] = [];
  for (const field of fieldPatterns) {
    const p = field.pattern.source;
    const inVerbTail = verbTail ? new RegExp(`(?:${p})`, "i").test(verbTail) : false;
    const inBezTail = bezTail ? new RegExp(`(?:${p})`, "i").test(bezTail) : false;
    const neNuzhna = new RegExp(`(?:${p})\\s+не\\s+нужн[аоы]`, "i").test(positiveText);
    if (inVerbTail || inBezTail || neNuzhna) hits.push({ key: field.key, label: field.label });
  }

  const seen = new Set<string>();
  return hits.filter((h) => (seen.has(h.key) ? false : (seen.add(h.key), true)));
}

function detectFormCodes(text: string, rules: PipelineRules): { supported: string[]; unsupported: string[] } {
  const supportedNumbers = new Set<string>();
  for (const template of rules.templates) {
    const match = /^(\d{2,3})\s*\/\s*у/i.exec(template.code);
    if (match) supportedNumbers.add(String(Number(match[1])));
  }

  const supported: string[] = [];
  const unsupported: string[] = [];
  for (const match of text.matchAll(/\b(\d{2,3})\s*[/\-]\s*у(?![\wа-яё])/gi)) {
    const code = match[0].trim();
    const number = String(Number(match[1]));
    if (supportedNumbers.has(number)) {
      if (!supported.includes(code)) supported.push(code);
    } else if (!unsupported.includes(code)) {
      unsupported.push(code);
    }
  }
  if (/форма\s*(?:№|N|#)?\s*5\b/i.test(text) && !supported.includes("форма № 5")) {
    supported.push("форма № 5");
  }
  if (/журнал\s+мибп/i.test(text) && !supported.includes("журнал МИБП")) {
    supported.push("журнал МИБП");
  }
  return { supported, unsupported };
}

function requiredFieldHint(field: PipelineRecordField): string {
  if (field.key === "event_date") return "дата 15.01.2026";
  if (field.key === "patient_label") return "пациент учебный пациент-01";
  if (field.key === "vaccine_name") return "препарат «Учебный препарат А»";
  if (field.key === "specialist") return "специалист — медсестра прививочного кабинета";
  return `${field.label.toLowerCase()} ${field.example ?? ""}`.trim();
}

function listTemplates(rules: PipelineRules): string {
  return rules.templates.map((template) => `• ${template.code} — ${template.title}`).join("\n");
}

function listRequiredFields(rules: PipelineRules): string {
  return rules.record_fields
    .filter((field) => field.required)
    .map((field) => `• ${field.label} — например: ${field.example ?? field.placeholder ?? "учебное значение"}`)
    .join("\n");
}

function welcomeText(rules: PipelineRules): string {
  const chat = rules.chat;
  if (!chat) {
    return "Опишите учебную запись: дату, пациента, препарат и специалиста. Ассистент соберёт черновики 5 форм.";
  }
  return `${chat.intro}\n${chat.rules_note}`;
}

export function chatWelcome(rules: PipelineRules): string {
  return welcomeText(rules);
}

export function respondToChat(request: ChatRequest): ChatReply {
  const { text, record, rules } = request;
  const now = request.now ?? new Date();
  const canAutoGenerate = request.canAutoGenerate ?? true;
  const cleanText = collapse(text);
  const chat = rules.chat;

  const asksReset =
    /(?:^|\s)(?:начн[и]?\s+заново|нов(?:ая|ый)\s+запись)(?:\s|$)/i.test(cleanText) ||
    (/^(?:сброс[ь]?|очист[иь]?|очистить|сбросить)(?:\s+(?:всё|все|запись|форму|поля|данные))?$/i.test(cleanText));
  const asksExample = /(?:^|\s)(?:пример|образец|подстав[а-яё]*\s+пример|заполни\s+пример)(?:\s|$)/i.test(cleanText);
  const asksSign = /(?:подпиши[а-яё]*|автоматическ[а-яё]*\s+подпис[а-яё]*|подпишите\s+за\s+меня)/i.test(cleanText);
  const asksForms = /(?:какие\s+(?:формы|шаблоны)|список\s+(?:форм|шаблонов)|доступные\s+(?:формы|шаблоны))/i.test(
    cleanText,
  );
  const asksHelp = /(?:что\s+(?:нужно\s+)?(?:указать|заполнить|ввести)|какие\s+поля|что\s+писать|помощь|помоги)/i.test(
    cleanText,
  );
  const asksGenerate = /(?:сформируй[а-яё]*|сформировать|сгенерируй[а-яё]*|готовь|сделай\s+(?:комплект|черновик))/i.test(
    cleanText,
  );
  const asksClinical = /(?:какую\s+доз|сколько\s+(?:вводить|ставить|капать)|как\s+лечить|лечение|клиническ\w*\s+рекоменд|поставь\s+диагноз)/i.test(
    cleanText,
  );
  const greeting = /^(?:привет|здравствуйте|добрый\s+(?:день|вечер)|hi|hello)[!.,\s]*$/i.test(cleanText);

  const clears = extractClears(cleanText);
  const clearedKeys = new Set(clears.map((item) => item.key));
  const clearedLabels = clears.map((item) => item.label);
  const extraction = extractPatch(cleanText, now, clearedKeys);
  const patch = extraction.patch;
  const formMentions = detectFormCodes(cleanText, rules);

  // Очистка выигрывает у случайно извлечённого значения в том же сообщении.
  for (const key of clearedKeys) {
    delete patch[key];
  }

  const mergedBase: DocumentRecord = { ...record, ...patch };
  for (const key of clearedKeys) {
    mergedBase[key] = "";
  }
  const { errors, normalized } = validateDocumentRecord(mergedBase);
  const cleanPatch: DocumentRecord = {};
  for (const key of Object.keys(patch)) {
    const value = normalized[key] ?? patch[key] ?? "";
    if (value.trim()) cleanPatch[key] = value;
  }
  const merged: DocumentRecord = { ...record, ...cleanPatch };
  for (const key of clearedKeys) {
    merged[key] = "";
  }
  const hasNewValues = Object.keys(cleanPatch).length > 0 || clearedKeys.size > 0;
  const missingFields = rules.record_fields.filter((field) => {
    if (!field.required) return false;
    if (clearedKeys.has(field.key)) return !String(merged[field.key] ?? "").trim();
    return errors[field.key] || !String(normalized[field.key] ?? merged[field.key] ?? "").trim();
  });
  const missing = missingFields.map((field) => field.label);
  const updatedLabels = [
    ...rules.record_fields
      .filter((field) => Object.prototype.hasOwnProperty.call(cleanPatch, field.key))
      .map((field) => field.label),
    ...clearedLabels.filter((label) => !rules.record_fields.some((f) => f.label === label && Object.prototype.hasOwnProperty.call(cleanPatch, f.key))),
  ];

  // Одинаковые предупреждения из разных веток разбора не дублируем в ответе.
  const warnings: string[] = [...new Set(extraction.warnings)];
  const parts: string[] = [];

  if (formMentions.unsupported.length > 0) {
    warnings.push(
      `Форм ${formMentions.unsupported.join(", ")} нет в учебном каталоге. Добавление шаблона ТРЕБУЕТ ПРОВЕРКИ по первоисточнику.`,
    );
    parts.push(
      `Шаблона ${formMentions.unsupported.join(", ")} в учебном каталоге нет. Доступны:\n${listTemplates(rules)}\n${chat?.catalog_note ?? ""}`,
    );
  } else if (formMentions.supported.length > 0 && !hasNewValues) {
    parts.push(
      `${formMentions.supported.join(", ")} входит в комплект связанных форм:\n${listTemplates(rules)}\n${chat?.catalog_note ?? ""}`,
    );
  }

  if (asksClinical) {
    parts.push(
      "Дозировки, схемы лечения и клинические рекомендации не подставляю: это ТРЕБУЕТ ПРОВЕРКИ специалистом. В запись попадут только те данные, которые вы указали сами.",
    );
  }
  if (asksSign) {
    parts.push(
      "Автоматическая подпись запрещена. Комплект подписывает человек после проверки полей: отметьте каждую форму как проверенную и подтвердите подпись в блоке «Проверка и подпись специалиста».",
    );
  }
  if (asksForms) {
    parts.push(`В учебном каталоге 5 форм:\n${listTemplates(rules)}\n${chat?.catalog_note ?? ""}`);
  }
  if (asksHelp) {
    parts.push(`Для комплекта нужны обязательные поля:\n${listRequiredFields(rules)}`);
  }
  if (greeting) {
    parts.push(welcomeText(rules));
  }

    if (clearedLabels.length > 0) {
    parts.push(`Очистил поля: ${clearedLabels.join(", ")}.`);
  }
  if (extraction.notes.length > 0) {
    parts.push(`Заполнил из сообщения:\n${extraction.notes.map((note) => `• ${note}`).join("\n")}`);
  }

  const dateField = rules.record_fields.find((field) => field.key === "event_date");
  const existingEventDate = String(merged.event_date ?? "").trim();
  // Дата без года или с двузначным годом не применяется. Если в записи уже
  // есть валидная дата, не пишем «Не хватает: Дата события»: сообщаем, что
  // дата не изменена, и не запускаем генерацию до полной даты.
  const dateNotApplied = extraction.partialDate && Boolean(existingEventDate);
  if (extraction.partialDate && !missingFields.some((field) => field.key === "event_date") && !existingEventDate) {
    if (dateField) missing.push(dateField.label);
  }
  if (dateNotApplied) {
    parts.push("Дата события не изменена: укажите полную дату, например 15.01.2026.");
  }
  // Готовность считается после обработки даты без года: иначе при уже
  // заполненной дате и сообщении «15 января» ответ одновременно просил бы
  // указать дату и утверждал, что запись полная.
  const ready = missing.length === 0 && Object.keys(errors).length === 0;

  let action: ChatAction = "none";
  // Автоформирование молча не запускаем: при признаках ПДн (включая дату
  // рождения), запросе формы вне каталога, относительной дате и очистке полей
  // сначала нужно, чтобы человек увидел предупреждение и отдельным действием
  // подтвердил формирование.
  const suspiciousPii = extraction.skipIdentity || extraction.birthDateDetected || extraction.realNameDetected;
  const hardBlocked = suspiciousPii || formMentions.unsupported.length > 0;
  const autoBlocked =
    hardBlocked || clearedKeys.size > 0 || dateNotApplied || (extraction.relativeDate && !asksGenerate);
  if (asksReset) {
    action = "reset";
    parts.push("Очистил запись и черновики. Опишите новую учебную запись.");
  } else if (asksExample) {
    action = "example";
    parts.push("Подставил учебный пример. Проверьте поля и сформируйте черновики.");
  } else if (ready && !hardBlocked && canAutoGenerate && (asksGenerate || (hasNewValues && !autoBlocked))) {
    action = "generate";
    parts.push("Запись полная — формирую черновики 5 форм. Дальше проверьте поля и подпишите вручную.");
  }

  if (!asksReset && !asksExample) {
    if (missing.length > 0 && (hasNewValues || asksGenerate || asksHelp || extraction.partialDate)) {
      const firstMissing = missingFields[0];
      const hint = firstMissing ? requiredFieldHint(firstMissing) : "дата 15.01.2026";
      parts.push(`Не хватает: ${missing.join(", ")}. Например: «${hint}».`);
    } else if (!ready && asksGenerate) {
      parts.push("Для формирования нужны обязательные поля записи.");
    }
    if (ready && action === "none" && !asksForms && !asksHelp && !asksSign && !asksClinical) {
      if (suspiciousPii) {
        parts.push(
          asksGenerate
            ? "Черновики не формирую, пока вы не проверите предупреждение о персональных данных. Если данные обезличены, напишите «сформируй» ещё раз отдельным сообщением или нажмите «Сформировать черновики»."
            : "Из-за предупреждения о персональных данных (или похожих на реальные ФИО) черновики автоматически не формирую. Проверьте запись; если данные обезличены, напишите «сформируй» ещё раз отдельным сообщением или нажмите «Сформировать черновики».",
        );
      } else if (formMentions.unsupported.length > 0) {
        parts.push(
          "Запрос формы вне каталога не запускает формирование комплекта. Если нужны 5 форм учебного каталога, нажмите «Сформировать черновики» или напишите «сформируй» отдельным сообщением.",
        );
      } else if (dateNotApplied) {
        // Пояснение уже добавлено выше — не дублируем «Запись полная».
      } else if (extraction.relativeDate) {
        parts.push(
          "Дата события рассчитана по слову «сегодня/вчера» — проверьте её. Затем нажмите «Сформировать черновики» или напишите «сформируй».",
        );
      } else {
        parts.push(
          canAutoGenerate
            ? "Запись полная. Нажмите «Сформировать черновики» — или напишите «сформируй»."
            : "Запись обновлена. Нажмите «Сформировать черновики», чтобы собрать комплект заново.",
        );
      }
    }
    if (!ready && hasNewValues && missing.length === 0) {
      parts.push("Проверьте значения полей: есть ошибки формата.");
    }
  }

  if (parts.length === 0) {
    parts.push(
      `Не нашёл в сообщении полей записи. Напишите, например: «прививка от гриппа учебному пациенту-01 15.01.2026, специалист — медсестра прививочного кабинета».`,
    );
    if (missing.length > 0) {
      parts.push(`Обязательные поля: ${missing.join(", ")}.`);
    }
  }

  return {
    text: parts.join("\n\n"),
    warnings,
    action,
    patch: cleanPatch,
    merged,
    ready,
    missing,
    updatedLabels,
    hasNewValues,
    clearedFields: clearedLabels,
  };
}

/** Значение даты из сообщения в ISO — для проверок и подсветки. */
export function chatDateToIso(value: string): string | null {
  return normalizeDateInput(value);
}

export { listTemplates as chatTemplateList };
