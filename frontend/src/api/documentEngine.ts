import generatedRules from "./generated-pipeline-rules.json";
import type {
  DocumentDraftForm,
  DocumentFieldStatus,
  DocumentParseMatch,
  DocumentParseResult,
  DocumentRecord,
  DocumentSet,
  DocumentSetUpdate,
  PipelineRecordField,
  PipelineRules,
  PipelineTemplate,
  PipelineTemplateField,
} from "../types";

export const PIPELINE_RULES = generatedRules as unknown as PipelineRules;

function getRuleField(key: string): PipelineRecordField | undefined {
  return PIPELINE_RULES.record_fields.find((field) => field.key === key);
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function isRealDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2100) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function normalizeDateInput(value: string): string | null {
  const raw = value.trim();
  if (!raw) return null;

  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    return isRealDate(year, month, day) ? toIsoDate(year, month, day) : null;
  }

  const dmyMatch = raw.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    return isRealDate(year, month, day) ? toIsoDate(year, month, day) : null;
  }

  return null;
}

export function formatDateRu(iso: string): string {
  const normalized = normalizeDateInput(iso);
  if (!normalized) return iso;
  const [year, month, day] = normalized.split("-");
  return `${day}.${month}.${year}`;
}

export function formatDateTimeRu(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const day = pad2(date.getDate());
  const month = pad2(date.getMonth() + 1);
  const year = date.getFullYear();
  const hours = pad2(date.getHours());
  const minutes = pad2(date.getMinutes());
  return `${day}.${month}.${year}, ${hours}:${minutes}`;
}

function maxLenForField(key: string): number {
  if (key === "event_date") return 32;
  if (key === "age" || key === "series" || key === "dose") return 120;
  if (key === "patient_label" || key === "specialist") return 200;
  return 300;
}

export function getRecordDefaults(): DocumentRecord {
  const record: DocumentRecord = {};
  for (const field of PIPELINE_RULES.record_fields) {
    if (field.key === "event_type") {
      record[field.key] = field.options?.find((option) => option.trim() !== "") ?? "";
    } else if (field.key === "sex") {
      record[field.key] = "";
    } else {
      record[field.key] = "";
    }
  }
  return record;
}

export function validateDocumentRecord(record: DocumentRecord): {
  errors: Record<string, string>;
  normalized: DocumentRecord;
} {
  const errors: Record<string, string> = {};
  const normalized: DocumentRecord = {};

  for (const field of PIPELINE_RULES.record_fields) {
    const rawValue = String(record[field.key] ?? "").trim();
    let value = rawValue;
    const maxLen = maxLenForField(field.key);

    if (field.key === "event_date") {
      if (rawValue) {
        const iso = normalizeDateInput(rawValue);
        if (!iso) {
          errors[field.key] = "Укажите корректную дату в формате ГГГГ-ММ-ДД или ДД.ММ.ГГГГ.";
        } else {
          value = iso;
        }
      } else if (field.required) {
        errors[field.key] = "Укажите корректную дату в формате ГГГГ-ММ-ДД или ДД.ММ.ГГГГ.";
      } else {
        value = "";
      }
    } else if (field.type === "select") {
      const options = field.options ?? [];
      if (rawValue && !options.includes(rawValue)) {
        errors[field.key] = "Выберите значение из списка.";
      } else if (!rawValue && field.required) {
        errors[field.key] = "Выберите значение из списка.";
      } else {
        value = rawValue;
      }
    } else {
      if (!rawValue && field.required) {
        errors[field.key] = "Заполните обязательное поле.";
      } else {
        value = rawValue;
      }
    }

    if (!errors[field.key] && value && value.length > maxLen) {
      errors[field.key] = `Слишком длинное значение (макс. ${maxLen} символов).`;
    }

    if (!(field.key in errors)) {
      normalized[field.key] = value;
    } else {
      // Keep a normalized-ish value for stable downstream handling.
      normalized[field.key] = field.key === "event_date" ? (normalizeDateInput(rawValue) ?? "") : rawValue;
    }
  }

  return { errors, normalized };
}

function buildSourceNoteForFilled(sourceKey: string, transform: PipelineTemplateField["transform"]): string {
  const sourceField = getRuleField(sourceKey);
  const label = sourceField?.label ?? sourceKey;
  if (transform === "date_ru" || transform === "year_ru") {
    return `Заполнено из записи: «${label}»; преобразование автоматическое`;
  }
  return `Заполнено из записи: «${label}»`;
}

function transformDateRu(iso: string): string | null {
  const normalized = normalizeDateInput(iso);
  if (!normalized) return null;
  return formatDateRu(normalized);
}

function transformYearRu(iso: string): string | null {
  const normalized = normalizeDateInput(iso);
  if (!normalized) return null;
  return `${normalized.slice(0, 4)} г.`;
}

function joinSeriesDose(record: DocumentRecord): string {
  const series = String(record.series ?? "").trim();
  const dose = String(record.dose ?? "").trim();
  if (series && dose) return `${series} / ${dose}`;
  if (series) return series;
  if (dose) return dose;
  return "";
}

function buildTemplateField(field: PipelineTemplateField, record: DocumentRecord): DocumentDraftForm["fields"][number] {
  const base = {
    key: field.key,
    label: field.label,
    required: Boolean(field.required),
    human_checked: false,
    comment: "",
  };

  if (field.fixed_value !== undefined) {
    const fixedValue = String(field.fixed_value ?? "");
    // Пустое fixed-значение не должно считаться заполненным (паритет с backend).
    const requiresVerification =
      field.fixed_status === "requires_verification" || !fixedValue.trim();
    const status: DocumentFieldStatus = requiresVerification ? "requires_verification" : "filled";
    return {
      ...base,
      value: fixedValue,
      status,
      source_note: requiresVerification
        ? "Фиксированная учебная отметка; ТРЕБУЕТ ПРОВЕРКИ"
        : "Фиксированное учебное значение",
    };
  }

  if (field.transform === "join_series_dose") {
    const joined = joinSeriesDose(record);
    if (!joined) {
      return {
        ...base,
        value: "",
        status: "requires_verification",
        source_note: "Не указано в записи — заполняет и проверяет специалист",
      };
    }
    return {
      ...base,
      value: joined,
      status: "filled",
      source_note: "Заполнено из записи: «Серия / партия (учебно)» + «Доза / количество (условно, без клинической рекомендации)»",
    };
  }

  const source = field.source ?? "";
  const raw = source ? String(record[source] ?? "").trim() : "";
  if (!source || !raw) {
    return {
      ...base,
      value: "",
      status: "requires_verification",
      source_note: "Не указано в записи — заполняет и проверяет специалист",
    };
  }

  if (field.transform === "date_ru") {
    const transformed = transformDateRu(raw);
    if (!transformed) {
      return {
        ...base,
        value: raw,
        status: "requires_verification",
        source_note: "Не удалось преобразовать поле — ТРЕБУЕТ ПРОВЕРКИ",
      };
    }
    return {
      ...base,
      value: transformed,
      status: "filled",
      source_note: buildSourceNoteForFilled(source, field.transform),
    };
  }

  if (field.transform === "year_ru") {
    const transformed = transformYearRu(raw);
    if (!transformed) {
      return {
        ...base,
        value: raw,
        status: "requires_verification",
        source_note: "Не удалось преобразовать поле — ТРЕБУЕТ ПРОВЕРКИ",
      };
    }
    return {
      ...base,
      value: transformed,
      status: "filled",
      source_note: buildSourceNoteForFilled(source, field.transform),
    };
  }

  // Неизвестное преобразование из изменённых правил не пропускаем как filled:
  // безопаснее отдать значение на проверку специалистом.
  const rawTransform: string = String(field.transform ?? "");
  if (rawTransform !== "") {
    return {
      ...base,
      value: raw,
      status: "requires_verification",
      source_note: "Неизвестное преобразование поля — ТРЕБУЕТ ПРОВЕРКИ",
    };
  }

  return {
    ...base,
    value: raw,
    status: "filled",
    source_note: buildSourceNoteForFilled(source, field.transform),
  };
}

export function buildDraftForms(record: DocumentRecord): DocumentDraftForm[] {
  return PIPELINE_RULES.templates.map((template: PipelineTemplate) => ({
    id: template.id,
    code: template.code,
    title: template.title,
    note: template.note,
    reviewed: false,
    fields: template.fields.map((field) => buildTemplateField(field, record)),
  }));
}

export function formsToUpdate(forms: DocumentDraftForm[]): DocumentSetUpdate {
  return {
    forms: forms.map((form) => ({
      id: form.id,
      reviewed: form.reviewed,
      fields: form.fields.map((field) => ({
        key: field.key,
        value: field.value,
        human_checked: field.human_checked,
        comment: field.comment,
      })),
    })),
  };
}

export function computeDraftStatus(forms: DocumentDraftForm[]): "draft" | "reviewed" {
  return forms.length > 0 && forms.every((form) => form.reviewed) ? "reviewed" : "draft";
}

export function getApprovalIssues(
  forms: DocumentDraftForm[],
  signerName: string,
  signerRole: string,
  confirm: boolean,
): string[] {
  const issues: string[] = [];
  if (!signerName.trim()) issues.push("Укажите ФИО/идентификатор специалиста.");
  if (!signerRole.trim()) issues.push("Укажите роль/должность специалиста.");
  if (!confirm) issues.push("Подтвердите проверку перед подписью (автоматическая подпись запрещена).");

  for (const form of forms) {
    if (!form.reviewed) {
      issues.push(`Форма «${form.code}» не отмечена как проверенная.`);
    }
    for (const field of form.fields) {
      const valueEmpty = field.value.trim() === "";
      const needsCheck = field.status === "requires_verification" || valueEmpty;
      if (needsCheck && !field.human_checked) {
        issues.push(`Форма «${form.code}»: поле «${field.label}» требует проверки специалиста.`);
      }
      if (valueEmpty && !field.comment.trim()) {
        issues.push(`Форма «${form.code}»: для пустого поля «${field.label}» нужен комментарий.`);
      }
    }
  }

  return issues;
}

function clampText(value: string, maxLen: number): string {
  if (value.length <= maxLen) return value;
  return value.slice(0, maxLen).trim();
}

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function makeEvidence(sourceText: string, index: number, length: number): string {
  const start = Math.max(0, index - 40);
  const end = Math.min(sourceText.length, index + length + 80);
  const snippet = sourceText.slice(start, end);
  return clampText(collapseWhitespace(snippet), 200);
}

function cleanExtractedValue(value: string, maxLen: number): string {
  const cleaned = value.trim().replace(/[.;,\s]+$/g, "").trim();
  return clampText(cleaned, maxLen);
}

function addMatch(
  suggested: DocumentRecord,
  matches: DocumentParseMatch[],
  key: string,
  value: string,
  evidence: string,
): void {
  if (!value || suggested[key]) return;
  const field = getRuleField(key);
  suggested[key] = value;
  matches.push({
    key,
    label: field?.label ?? key,
    value,
    evidence: clampText(collapseWhitespace(evidence), 200),
  });
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === delimiter) {
      result.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  result.push(current);
  return result.map((item) => item.trim());
}

function tryParseJsonRecord(
  text: string,
  warnings: string[],
): { suggested: DocumentRecord; matches: DocumentParseMatch[] } | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  const obj = parsed as Record<string, unknown>;
  const suggested: DocumentRecord = {};
  const matches: DocumentParseMatch[] = [];
  const knownKeys = new Set(PIPELINE_RULES.record_fields.map((field) => field.key));

  for (const field of PIPELINE_RULES.record_fields) {
    if (!(field.key in obj)) continue;
    const raw = obj[field.key];
    if (typeof raw !== "string" && typeof raw !== "number" && typeof raw !== "boolean") continue;
    let value = clampText(String(raw).trim(), maxLenForField(field.key));
    if (!value) continue;

    if (field.key === "event_date") {
      const normalized = normalizeDateInput(value);
      if (!normalized) {
        warnings.push("Поле event_date в JSON не распознано как дата — заполните дату вручную.");
        continue;
      }
      value = normalized;
    } else if (field.type === "select") {
      const options = field.options ?? [];
      if (!options.includes(value)) {
        continue;
      }
    }

    addMatch(suggested, matches, field.key, value, `JSON-поле "${field.key}"`);
  }

  // Ignore unknown keys silently (spec: known keys only). knownKeys kept for clarity.
  void knownKeys;
  return matches.length > 0 ? { suggested, matches } : { suggested: {}, matches: [] };
}

function tryParseCsvRecord(
  text: string,
  warnings: string[],
): { suggested: DocumentRecord; matches: DocumentParseMatch[] } | null {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== "");
  if (lines.length < 2) return null;

  const first = lines[0];
  const delimiter = first.includes(";") && !first.includes(",") ? ";" : (first.includes(",") ? "," : null);
  if (!delimiter) return null;

  const headers = parseCsvLine(first, delimiter).map((h) => h.trim());
  const knownFieldKeys = PIPELINE_RULES.record_fields.map((field) => field.key);
  const knownCount = headers.filter((h) => knownFieldKeys.includes(h)).length;
  if (knownCount < 2) return null;

  const values = parseCsvLine(lines[1], delimiter);
  const suggested: DocumentRecord = {};
  const matches: DocumentParseMatch[] = [];

  headers.forEach((header, index) => {
    if (!knownFieldKeys.includes(header)) return;
    const field = getRuleField(header);
    if (!field) return;
    let value = clampText(String(values[index] ?? "").trim(), maxLenForField(header));
    if (!value) return;

    if (header === "event_date") {
      const normalized = normalizeDateInput(value);
      if (!normalized) {
        warnings.push("Поле event_date в CSV не распознано как дата — заполните дату вручную.");
        return;
      }
      value = normalized;
    } else if (field.type === "select") {
      const options = field.options ?? [];
      if (!options.includes(value)) return;
    }

    addMatch(suggested, matches, header, value, `CSV-колонка "${header}"`);
  });

  const nonEmptyDataLines = lines.slice(1).filter((line) => line.trim() !== "").length;
  if (nonEmptyDataLines > 1) {
    warnings.push("CSV содержит несколько строк — разобрана первая запись; остальные внесите вручную или сформируйте отдельные комплекты.");
  }

  return { suggested, matches };
}

function runRegexExtraction(
  text: string,
  suggested: DocumentRecord,
  matches: DocumentParseMatch[],
): void {
  const source = text;

  const datePattern = "(\\d{1,2}[./]\\d{1,2}[./]\\d{4}|\\d{4}-\\d{2}-\\d{2})";
  const patterns: Array<{
    key: string;
    regex: RegExp;
    post?: (value: string) => string | null;
    maxLen?: number;
  }> = [
    {
      key: "event_date",
      regex: new RegExp(`(?:Дата(?:\\s+(?:события|прививки|вакцинации|осмотра))?)\\s*[:—–-]?\\s*${datePattern}`, "i"),
      post: (value) => normalizeDateInput(value),
      maxLen: 32,
    },
    {
      key: "patient_label",
      regex: /(?:Пациент|ФИО|Реб[её]нок|Больной)\s*[:—–-]\s*([^\n;]{1,120})/i,
      maxLen: 200,
    },
    {
      key: "age",
      regex: /(?:Возраст|Дата\s+рождения|Год\s+рождения)\s*[:—–-]\s*([^\n;]{1,80})/i,
      maxLen: 120,
    },
    {
      key: "sex",
      regex: /(?:^|\n|\s)Пол\s*[:—–-]\s*(женск\w*|мужск\w*)/i,
      post: (value) => {
        const lower = value.trim().toLowerCase();
        if (lower.startsWith("женск")) return "женский";
        if (lower.startsWith("мужск")) return "мужской";
        return null;
      },
      maxLen: 20,
    },
    {
      key: "vaccine_name",
      regex: /(?:Препарат|Вакцина|Прививка(?:\s+против)?|Наименование\s+прививки|Вид\s+(?:профилактической\s+)?прививки|Наименование\s+МИБП)\s*[:—–-]\s*([^\n;]{1,120})/i,
      maxLen: 200,
    },
    {
      key: "series",
      regex: /(?:Серия(?:\s*\/\s*партия)?|Партия|Контрольный\s+номер)\s*[:—–-]?\s*([A-Za-zА-Яа-яЁё0-9][A-Za-zА-Яа-яЁё0-9\-/]{0,39})/i,
      maxLen: 120,
    },
    {
      key: "dose",
      regex: /(?:Доза|Дозировка|Количество)\s*[:—–-]\s*([^\n;]{1,80})/i,
      maxLen: 120,
    },
    {
      key: "specialist",
      regex: /(?:Специалист|Исполнитель|Врач|Медсестра|Медицинская\s+сестра|Ответственный)\s*[:—–-]\s*([^\n;]{1,120})/i,
      maxLen: 200,
    },
  ];

  for (const pattern of patterns) {
    if (suggested[pattern.key]) continue;
    const match = pattern.regex.exec(source);
    if (!match || match.index === undefined) continue;
    const rawValue = match[1] ?? "";
    let value = cleanExtractedValue(rawValue, pattern.maxLen ?? maxLenForField(pattern.key));
    if (!value) continue;
    if (pattern.post) {
      const transformed = pattern.post(value);
      if (!transformed) continue;
      value = transformed;
    }
    const evidence = makeEvidence(source, match.index, match[0].length);
    addMatch(suggested, matches, pattern.key, value, evidence);
  }

  if (!suggested.event_type) {
    const lower = source.toLowerCase();
    if (/(прививк|вакцин|иммуниз|иммунопрофил)/i.test(lower)) {
      addMatch(suggested, matches, "event_type", "Профилактическая прививка", "Обнаружено ключевое слово о прививке/вакцинации в тексте.");
    } else if (/(осмотр|наблюден|диспансер)/i.test(lower)) {
      addMatch(suggested, matches, "event_type", "Осмотр/наблюдение", "Обнаружено ключевое слово об осмотре/наблюдении в тексте.");
    }
  }
}

export function parseTextInput(filename: string, extension: string, text: string): DocumentParseResult {
  const maxChars = PIPELINE_RULES.limits.max_source_chars ?? 20000;
  // BOM снимаем до нормализации, иначе UTF-8-sig из backend и demo расходятся по разбору.
  const normalizedText = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const textLength = normalizedText.length;
  const truncated = textLength > maxChars;
  const extractedText = truncated ? normalizedText.slice(0, maxChars) : normalizedText;
  const warnings: string[] = [];

  const suggested: DocumentRecord = {};
  const matches: DocumentParseMatch[] = [];

  const trimmed = extractedText.trim();
  if (!trimmed) {
    warnings.push("Текст не извлечён из файла — заполните запись вручную.");
  }

  let usedStructured = false;
  const ext = extension.toLowerCase();

  if (trimmed) {
    if (ext === "json") {
      const jsonResult = tryParseJsonRecord(extractedText, warnings);
      if (jsonResult && jsonResult.matches.length > 0) {
        Object.assign(suggested, jsonResult.suggested);
        matches.push(...jsonResult.matches);
        usedStructured = true;
      } else if (jsonResult) {
        // JSON parsed but no known fields
        // fall through to regex
      }
    } else if (ext === "csv") {
      const csvResult = tryParseCsvRecord(extractedText, warnings);
      if (csvResult && (csvResult.matches.length > 0 || csvResult.suggested)) {
        if (csvResult.matches.length > 0) {
          Object.assign(suggested, csvResult.suggested);
          matches.push(...csvResult.matches);
          usedStructured = true;
        }
      }
    }
  }

  if (!usedStructured && trimmed) {
    runRegexExtraction(extractedText, suggested, matches);
  }

  // Ensure matches are ordered by record_fields order and unique by key.
  const matchByKey = new Map(matches.map((match) => [match.key, match]));
  const orderedMatches: DocumentParseMatch[] = [];
  for (const field of PIPELINE_RULES.record_fields) {
    const found = matchByKey.get(field.key);
    if (found && suggested[field.key]) {
      orderedMatches.push(found);
    }
  }

  const missingRequired = PIPELINE_RULES.record_fields
    .filter((field) => field.required && !String(suggested[field.key] ?? "").trim())
    .map((field) => field.label);

  if (trimmed && orderedMatches.length === 0) {
    warnings.push("Поля не распознаны автоматически — проверьте текст и заполните запись вручную.");
  }
  if (orderedMatches.length > 0) {
    warnings.push("Распознанные значения требуют проверки специалистом (ТРЕБУЕТ ПРОВЕРКИ).");
  }
  if (truncated) {
    warnings.push("Текст сокращён до 20000 символов; разбор выполнен по началу документа.");
  }

  return {
    filename,
    extension: ext,
    text_length: textLength,
    extracted_text: extractedText,
    truncated,
    suggested,
    matches: orderedMatches,
    missing_required: missingRequired,
    warnings,
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function statusLabel(status: DocumentSet["status"]): string {
  if (status === "approved") return "ПОДПИСАНО СПЕЦИАЛИСТОМ";
  if (status === "reviewed") return "ПРОВЕРЕНО, НЕ ПОДПИСАНО";
  return "ЧЕРНОВИК";
}

function fieldStatusLabel(status: DocumentFieldStatus): string {
  return status === "requires_verification" ? "ТРЕБУЕТ ПРОВЕРКИ" : "заполнено";
}

export function buildExportHtml(set: DocumentSet): string {
  const sourceLabel =
    set.source_kind === "upload"
      ? `Файл: ${set.source_filename?.trim() || "без имени"}`
      : "Ручной ввод";

  const recordRows = PIPELINE_RULES.record_fields
    .map((field) => {
      const raw = String(set.record[field.key] ?? "").trim();
      const value = raw || "—";
      return `<tr><th>${escapeHtml(field.label)}</th><td>${escapeHtml(value)}</td></tr>`;
    })
    .join("");

  const formsHtml = set.forms
    .map((form) => {
      const rows = form.fields
        .map((field) => {
          const value = field.value.trim() ? field.value : "— (ТРЕБУЕТ ПРОВЕРКИ)";
          const comment = field.comment.trim() ? escapeHtml(field.comment) : "—";
          return `<tr>
  <td>${escapeHtml(field.label)}</td>
  <td>${escapeHtml(value)}</td>
  <td>${escapeHtml(fieldStatusLabel(field.status))}</td>
  <td>${comment}</td>
</tr>`;
        })
        .join("\n");

      return `<section class="form-card">
  <div class="form-head">
    <div class="form-code">${escapeHtml(form.code)}</div>
    <h2>${escapeHtml(form.title)}</h2>
  </div>
  <p class="form-note">${escapeHtml(form.note)}</p>
  <p class="form-note">Статус формы: ${form.reviewed ? "проверена специалистом" : "не проверена"}</p>
  <table class="data-table">
    <thead>
      <tr><th>Поле</th><th>Значение</th><th>Статус</th><th>Комментарий</th></tr>
    </thead>
    <tbody>
${rows}
    </tbody>
  </table>
</section>`;
    })
    .join("\n");

  const signatureBlock = set.status === "approved"
    ? `<div class="signature-grid">
  <div><span class="label">Подписал (ФИО/идентификатор):</span> ${escapeHtml(set.approved_by_name ?? "—")}</div>
  <div><span class="label">Роль/должность:</span> ${escapeHtml(set.approved_by_role ?? "—")}</div>
  <div><span class="label">Дата/время подписи:</span> ${escapeHtml(set.approved_at ? formatDateTimeRu(set.approved_at) : "—")}</div>
  <div><span class="label">Комментарий:</span> ${escapeHtml(set.sign_comment?.trim() || "—")}</div>
</div>`
    : `<div class="signature-grid">
  <div><span class="label">Подписал (ФИО/идентификатор):</span> ________________________________</div>
  <div><span class="label">Роль/должность:</span> ________________________________</div>
  <div><span class="label">Дата/подпись:</span> ________________________________</div>
  <div class="muted">Комплект не подписан в системе. Перед использованием требуется проверка и подпись специалиста.</div>
</div>`;

  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(set.title)} — ПрактикУМ</title>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 24px; font-family: "Segoe UI", Arial, sans-serif; color: #1f2937; background: #f6f7fb; line-height: 1.4; overflow-wrap: break-word; }
    .page { max-width: 980px; margin: 0 auto; background: #ffffff; padding: 28px; border: 1px solid #d9dde7; }
    h1 { margin: 0 0 8px; font-size: 28px; }
    h2 { margin: 0; font-size: 20px; }
    p { margin: 0 0 10px; }
    .muted { color: #5b6472; }
    .banner { border: 1px solid #c9d3e0; background: #f3f6fa; padding: 12px 14px; margin: 14px 0; }
    .banner strong { display: block; margin-bottom: 4px; }
    .status { display: inline-block; padding: 6px 10px; border: 1px solid #9aa6b2; background: #f8fafc; font-weight: 700; margin: 8px 0 16px; }
    .meta { margin: 0 0 18px; padding: 0; list-style: none; }
    .meta li { margin: 4px 0; overflow-wrap: break-word; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; table-layout: fixed; }
    th, td { border: 1px solid #cfd7e3; padding: 8px 10px; vertical-align: top; text-align: left; font-size: 14px; overflow-wrap: anywhere; word-break: break-word; white-space: normal; }
    th { background: #f3f5f8; }
    thead { display: table-header-group; }
    .form-card { margin: 22px 0; page-break-inside: avoid; break-inside: avoid; }
    .form-head { display: flex; gap: 12px; align-items: baseline; margin-bottom: 6px; flex-wrap: wrap; }
    .form-code { font-weight: 700; color: #334155; min-width: 90px; }
    .form-note { color: #5b6472; font-size: 14px; }
    .signature { margin-top: 28px; padding-top: 16px; border-top: 1px solid #cfd7e3; page-break-inside: avoid; break-inside: avoid; }
    .signature-grid { display: grid; gap: 8px; }
    .label { font-weight: 600; }
    @page { size: A4; margin: 14mm 12mm; }
    @media print {
      body { background: #ffffff; padding: 0; }
      .page { border: none; padding: 0; max-width: none; }
      .form-card, .signature { break-inside: avoid; page-break-inside: avoid; }
      tr { break-inside: avoid; page-break-inside: avoid; }
    }
  </style>
</head>
<body>
  <main class="page">
    <h1>ПрактикУМ — учебный комплект документов</h1>
    <p class="muted">Комплект сформирован в учебном конструкторе. Черновик требует проверки специалистом.</p>

    <div class="banner">
      <strong>Дисклеймер</strong>
      <div>${escapeHtml(PIPELINE_RULES.disclaimer)}</div>
      <div>Не медицинское изделие. Автоматическая подпись запрещена.</div>
    </div>

    <div class="status">Статус: ${escapeHtml(statusLabel(set.status))}</div>

    <ul class="meta">
      <li><span class="label">Название комплекта:</span> ${escapeHtml(set.title)}</li>
      <li><span class="label">Идентификатор:</span> ${escapeHtml(set.id)}</li>
      <li><span class="label">Источник:</span> ${escapeHtml(sourceLabel)}</li>
      <li><span class="label">Создан:</span> ${escapeHtml(formatDateTimeRu(set.created_at))}</li>
      <li><span class="label">Обновлён:</span> ${escapeHtml(formatDateTimeRu(set.updated_at))}</li>
    </ul>

    <section>
      <h2>Исходная запись (учебная)</h2>
      <table class="data-table">
        <tbody>
${recordRows}
        </tbody>
      </table>
    </section>

${formsHtml}

    <section class="signature">
      <h2>Проверка и подпись специалиста</h2>
      ${signatureBlock}
    </section>
  </main>
</body>
</html>`;
}
