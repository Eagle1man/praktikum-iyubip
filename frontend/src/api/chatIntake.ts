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

function trimCandidate(value: string, mode: "generic" | "patient" | "vaccine" = "generic"): string {
  const stops = [STOP_BASE];
  // В значении пациента слова «пациент»/«учебный» — часть идентификатора,
  // а в названии препарата слово «препарат» — часть названия.
  if (mode !== "vaccine") stops.push("препарат");
  if (mode !== "patient") stops.push("пациент", "учебн");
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
  let out = value.trim();
  out = out.replace(/^учебн(?:ый|ого|ому|ым|ая|ой)\s+/i, "учебный ");
  out = out.replace(/(^|\s)пациент(?:у|а|ом|ы|ов)(?![\wа-яё])/i, "$1пациент");
  out = out.replace(/(^|\s)реб[её]н(?:ок|ку|ка)(?![\wа-яё])/i, "$1ребёнок");
  return out;
}

function isGenericPatient(value: string): boolean {
  return /^(?:учебный\s+)?(?:пациент|ребёнок)$/i.test(value.trim());
}

function looksLikeFullName(value: string): boolean {
  if (/^учебн/i.test(value)) return false;
  const words = value.split(/\s+/).filter((word) => /^[А-ЯЁ][а-яё-]+$/.test(word));
  return words.length >= 2;
}

function findPersonalData(text: string): boolean {
  return (
    /\b\d{11}\b/.test(text) ||
    /\b\d{3}-\d{3}-\d{3}[ -]?\d{2}\b/.test(text) ||
    /(?:полис|снилс|паспорт|инн|телефон|мобильн\w*)\s*(?:№|номер|[:—-])?\s*[A-Za-zА-Яа-я0-9]/i.test(text)
  );
}

interface DateHit {
  iso: string;
  index: number;
  isBirth: boolean;
  relative: boolean;
}

function findDates(text: string, now: Date): { hits: DateHit[]; partialWithoutYear: boolean } {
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
    hit.isBirth = /рожд/.test(before);
  }

  const partialWithoutYear =
    hits.length === 0 &&
    /\d{1,2}\s+(?:январ[яь]|феврал[яь]|март[а]?|апрел[яь]|ма[яй]|июн[яь]|июл[яь]|август[а]?|сентябр[яь]|октябр[яь]|ноябр[яь]|декабр[яь])(?![\wа-яё])/i.test(
      text,
    );

  return { hits, partialWithoutYear };
}

function extractPatch(text: string, now: Date): {
  patch: DocumentRecord;
  warnings: string[];
  notes: string[];
  partialDate: boolean;
  skipIdentity: boolean;
} {
  const patch: DocumentRecord = {};
  const warnings: string[] = [];
  const notes: string[] = [];
  const skipIdentity = findPersonalData(text);

  const { hits, partialWithoutYear } = findDates(text, now);
  const birthHit = hits.find((hit) => hit.isBirth);
  const eventHit = hits.find((hit) => !hit.isBirth);
  if (eventHit) {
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
  if (birthHit) {
    patch.age = `дата рождения: ${formatRu(birthHit.iso)}`;
    notes.push(`возраст/дата рождения — ${formatRu(birthHit.iso)}`);
  }

  const patientLabeled = firstGroup(text, [
    new RegExp(`(?:учебн[а-яё]*\\s+)?пациент[а-яё]*\\s*(?:№\\s*\\d+\\s*)?${SEP}([^,;.\\n]{2,80})`, "i"),
    new RegExp(`(?:реб[её]н(?:ок|ку|ка)|больн[а-яё]*)\\s*(?:№\\s*\\d+\\s*)?${SEP}([^,;.\\n]{2,80})`, "i"),
  ]);
  const patientFree = firstGroup(text, [
    /((?:учебн[а-яё]*\s+)?пациент[а-яё]*(?:\s*[-–—]\s*[A-Za-zА-Яа-яЁё0-9][A-Za-zА-Яа-яЁё0-9\-/]*)?)/i,
    /((?:учебн[а-яё]*\s+)?реб[её]н(?:ок|ку|ка)(?:\s*[-–—]\s*[A-Za-zА-Яа-яЁё0-9][A-Za-zА-Яа-яЁё0-9\-/]*)?)/i,
  ]);
  const patientRaw = patientLabeled ?? patientFree;
  if (patientRaw && !skipIdentity) {
    const value = normalizePatient(trimCandidate(patientRaw, "patient"));
    if (value && !isGenericPatient(value)) {
      patch.patient_label = value;
      notes.push(`пациент — ${value}`);
      if (looksLikeFullName(value)) {
        warnings.push(
          "Похоже на реальные ФИО. Для учебного контура используйте идентификатор вида «учебный пациент-01».",
        );
      }
    }
  }

  const vaccineLabeled = firstGroup(text, [
    new RegExp(`(?:препарат|вакцина|мибп|иммунобиологическ[а-яё]*\\s+препарат)\\s*(?:№\\s*\\d+\\s*)?(?:[:—–]\\s*|[-–—]\\s+|«\\s*)?([^,;.\\n»]{2,80})`, "i"),
  ]);
  const vaccineFrom = firstGroup(text, [
    /(?:прививк[а-яё]*|вакцинац[а-яё]*|вакцин[а-яё]*)\s+(?:от|против)\s+([^,;\n]{2,80})/i,
  ]);
  const vaccineShort = firstGroup(text, [
    new RegExp(`прививк[а-яё]*\\s*[:—–]\\s*([^,;.\\n]{2,60})`, "i"),
  ]);
  let vaccine: string | null = null;
  if (vaccineLabeled) {
    vaccine = trimCandidate(vaccineLabeled, "vaccine");
  } else if (vaccineFrom) {
    vaccine = `прививка от ${trimCandidate(vaccineFrom, "vaccine")}`;
  } else if (vaccineShort) {
    const candidate = trimCandidate(vaccineShort, "vaccine");
    if (!/^(?:учебн|пациент|дата|препарат|серия|доза|специалист|медсестр|врач)/i.test(candidate)) {
      vaccine = candidate;
    }
  }
  if (vaccine && vaccine.length >= 2) {
    patch.vaccine_name = vaccine;
    notes.push(`препарат/прививка — ${vaccine}`);
  }

  const series = firstGroup(text, [
    /(?:серия|партия|контрольный\s+номер)\s*(?:[:—–]\s*|[-–—]\s+)?([A-Za-zА-Яа-яЁё0-9][A-Za-zА-Яа-яЁё0-9\-/]{0,39})/i,
  ]);
  if (series) {
    patch.series = trimCandidate(series);
    notes.push(`серия — ${patch.series}`);
  }

  const dose = firstGroup(text, [
    /(?:доза|дозировка)\s*(?:[:—–]\s*|[-–—]\s+)?(\d+(?:[.,]\d+)?(?:\s*(?:мл|мг|мкг|г|ед|ме|доз[аы]))?|[^,;.\n]{1,40})/i,
  ]);
  if (dose) {
    patch.dose = trimCandidate(dose);
    notes.push(`доза — ${patch.dose}`);
  }

  const specialistLabeled = firstGroup(text, [
    new RegExp(
      `(?:специалист|исполнитель|ответственн[а-яё]*|врач|медсестр[а-яё]*|фельдшер)\\s*(?:[:—–]\\s*|[-–—]\\s+)([^,;.\\n]{2,80})`,
      "i",
    ),
  ]);
  const specialistFree = firstGroup(text, [
    /((?:врач|медсестр[а-яё]*|фельдшер)(?:\s+[а-яё]+){0,4})/i,
  ]);
  const specialistRaw = specialistLabeled ?? specialistFree;
  if (specialistRaw && !skipIdentity) {
    const value = trimCandidate(specialistRaw).replace(/\s+(?:и|или|а|но|с|на|по)$/i, "");
    if (value.length >= 2 && !/^(?:специалист|исполнитель)$/i.test(value)) {
      patch.specialist = value;
      notes.push(`специалист — ${value}`);
      if (looksLikeFullName(value)) {
        warnings.push(
          "Похоже на реальные ФИО специалиста. Используйте учебную роль, например «медсестра прививочного кабинета».",
        );
      }
    }
  }

  const age = firstGroup(text, [
    /\b(\d{1,2}\s*(?:лет|год(?:а|ов)?|мес(?:яцев|яца)?))(?![\wа-яё])/i,
  ]);
  if (age && !patch.age) {
    patch.age = collapse(age);
    notes.push(`возраст — ${patch.age}`);
  }

  const sexRaw = firstGroup(text, [
    /(?:^|[^\wа-яё])(женский|мужской|женщина|мужчина|девочка|мальчик)(?![\wа-яё])/i,
  ]);
  if (sexRaw) {
    const lower = sexRaw.toLowerCase();
    patch.sex = /женщ|девочк|женск/.test(lower) ? "женский" : "мужской";
    notes.push(`пол — ${patch.sex}`);
  }

  if (/(привив|вакцин|иммуниз|иммунопрофил)/i.test(text)) {
    patch.event_type = "Профилактическая прививка";
  } else if (/(осмотр|наблюден|диспансер)/i.test(text)) {
    patch.event_type = "Осмотр/наблюдение";
  }

  if (skipIdentity) {
    warnings.push(
      "В сообщении есть признаки персональных данных (номер документа, телефона и т.п.). Такие значения не извлекаются: используйте только учебные/обезличенные данные.",
    );
  }
  if (partialWithoutYear) {
    warnings.push("Указан день и месяц без года. Год не подставляю — укажите полную дату, например 15.01.2026.");
  }

  return { patch, warnings, notes, partialDate: partialWithoutYear, skipIdentity };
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

  const asksReset = /(?:^|\s)(?:очист[а-яё]*|сброс[а-яё]*|начн[её]м\s+заново|нов(?:ая|ую)\s+запись)(?:\s|$)/i.test(cleanText);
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

  const extraction = extractPatch(cleanText, now);
  const patch = extraction.patch;
  const formMentions = detectFormCodes(cleanText, rules);

  const mergedBase: DocumentRecord = { ...record, ...patch };
  const { errors, normalized } = validateDocumentRecord(mergedBase);
  const cleanPatch: DocumentRecord = {};
  for (const key of Object.keys(patch)) {
    const value = normalized[key] ?? patch[key] ?? "";
    if (value.trim()) cleanPatch[key] = value;
  }
  const merged: DocumentRecord = { ...record, ...cleanPatch };
  const hasNewValues = Object.keys(cleanPatch).length > 0;
  const missingFields = rules.record_fields.filter(
    (field) => field.required && (errors[field.key] || !String(normalized[field.key] ?? "").trim()),
  );
  const missing = missingFields.map((field) => field.label);
  const updatedLabels = rules.record_fields
    .filter((field) => Object.prototype.hasOwnProperty.call(cleanPatch, field.key))
    .map((field) => field.label);

  const warnings: string[] = [...extraction.warnings];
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

  if (extraction.notes.length > 0) {
    parts.push(`Заполнил из сообщения:\n${extraction.notes.map((note) => `• ${note}`).join("\n")}`);
  }

  if (extraction.partialDate && !missingFields.some((field) => field.key === "event_date")) {
    // Дата без года не попала в запись, поэтому явно просим её указать.
    const dateField = rules.record_fields.find((field) => field.key === "event_date");
    if (dateField) missing.push(dateField.label);
  }
  // Готовность считается после обработки даты без года: иначе при уже
  // заполненной дате и сообщении «15 января» ответ одновременно просил бы
  // указать дату и утверждал, что запись полная.
  const ready = missing.length === 0 && Object.keys(errors).length === 0;

  let action: ChatAction = "none";
  // Автоформирование молча не запускаем: при признаках ПДн и при запросе
  // формы вне каталога сначала нужно, чтобы человек увидел предупреждение и
  // сам попросил сформировать комплект.
  const autoBlocked = extraction.skipIdentity || formMentions.unsupported.length > 0;
  if (asksReset) {
    action = "reset";
    parts.push("Очистил запись и черновики. Опишите новую учебную запись.");
  } else if (asksExample) {
    action = "example";
    parts.push("Подставил учебный пример. Проверьте поля и сформируйте черновики.");
  } else if (ready && (asksGenerate || (hasNewValues && canAutoGenerate && !autoBlocked))) {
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
      if (extraction.skipIdentity) {
        parts.push(
          "Из-за предупреждения о персональных данных черновики автоматически не формирую. Проверьте запись и нажмите «Сформировать черновики» или напишите «сформируй».",
        );
      } else if (formMentions.unsupported.length > 0) {
        parts.push(
          "Запрос формы вне каталога не запускает формирование комплекта. Если нужны 5 форм учебного каталога, нажмите «Сформировать черновики» или напишите «сформируй».",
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
  };
}

/** Значение даты из сообщения в ISO — для проверок и подсветки. */
export function chatDateToIso(value: string): string | null {
  return normalizeDateInput(value);
}

export { listTemplates as chatTemplateList };
