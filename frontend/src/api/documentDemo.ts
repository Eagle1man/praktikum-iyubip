import type {
  DocumentParseResult,
  DocumentRecord,
  DocumentSet,
  DocumentSetApprove,
  DocumentSetCreate,
  DocumentSetSummary,
  DocumentSetUpdate,
} from "../types";
import {
  PIPELINE_RULES,
  buildDraftForms,
  buildExportHtml,
  computeDraftStatus,
  formatDateRu,
  getApprovalIssues,
  parseTextInput,
  validateDocumentRecord,
} from "./documentEngine";

const STORAGE_KEY = "praktikum.documentSets.v1";

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function readStorage(): DocumentSet[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed as DocumentSet[];
  } catch {
    return [];
  }
}

function writeStorage(items: DocumentSet[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    throw new Error(
      "Не удалось сохранить данные в локальном хранилище браузера (возможно, оно переполнено или отключено).",
    );
  }
}

function toSummary(set: DocumentSet): DocumentSetSummary {
  return {
    id: set.id,
    title: set.title,
    status: set.status,
    source_kind: set.source_kind,
    source_filename: set.source_filename,
    created_at: set.created_at,
    updated_at: set.updated_at,
    approved_at: set.approved_at,
    approved_by_name: set.approved_by_name,
    forms_count: set.forms.length,
    patient_label: String(set.record.patient_label ?? ""),
    event_date: String(set.record.event_date ?? ""),
  };
}

function cloneSet(set: DocumentSet): DocumentSet {
  return JSON.parse(JSON.stringify(set)) as DocumentSet;
}

function getStoredById(id: string): DocumentSet {
  const items = readStorage();
  const found = items.find((item) => item.id === id);
  if (!found) {
    throw new Error("Комплект документов не найден.");
  }
  return found;
}

function normalizeFilename(name: string): string {
  const parts = name.split(/[\\/]/);
  return parts[parts.length - 1] || name;
}

function ensureUploadFileAllowed(file: File): string {
  const filename = normalizeFilename(file.name || "upload.txt");
  const ext = (filename.split(".").pop() ?? "").toLowerCase();
  const maxUploadBytes = PIPELINE_RULES.limits.max_upload_bytes ?? 1048576;

  if (file.size > maxUploadBytes) {
    throw new Error("Файл больше 1 МБ. Уменьшите файл или введите данные вручную.");
  }
  if (file.size === 0) {
    throw new Error("Файл пуст.");
  }

  const supportedTextExt = new Set(["txt", "md", "markdown", "csv", "json"]);
  if (supportedTextExt.has(ext)) return ext;
  if (ext === "docx" || ext === "pdf") {
    throw new Error(
      "В статическом демо разбор DOCX/PDF недоступен — он работает на ВМ с backend. Введите данные вручную или загрузите TXT/MD/CSV/JSON.",
    );
  }
  throw new Error(
    "Формат файла не поддерживается. Доступны: TXT, MD, CSV, JSON (в демо); на ВМ также DOCX/PDF.",
  );
}

export async function parseDocumentFile(file: File): Promise<DocumentParseResult> {
  const filename = normalizeFilename(file.name || "upload.txt");
  const ext = ensureUploadFileAllowed(file);
  // Паритет с backend (_decode_text_bytes): сначала строгий UTF-8, затем CP1251.
  // file.text() всегда декодирует как UTF-8 и превращает CP1251 в символы замены.
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    try {
      text = new TextDecoder("windows-1251").decode(bytes);
    } catch {
      throw new Error(
        "Не удалось прочитать текст файла (неподдерживаемая кодировка UTF-8 или CP1251).",
      );
    }
  }
  return parseTextInput(filename, ext, text);
}

export async function listDocumentSets(): Promise<DocumentSetSummary[]> {
  const items = readStorage();
  return items
    .slice()
    .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))
    .map(toSummary);
}

export async function getDocumentSet(id: string): Promise<DocumentSet> {
  return cloneSet(getStoredById(id));
}

function normalizeRecordInput(record: DocumentRecord): DocumentRecord {
  const { errors, normalized } = validateDocumentRecord(record);
  if (Object.keys(errors).length > 0) {
    const first = Object.values(errors).slice(0, 3).join("; ");
    throw new Error(`Проверьте запись: ${first}`);
  }
  return normalized;
}

function buildTitle(payload: DocumentSetCreate, normalized: DocumentRecord): string {
  const explicit = payload.title?.trim();
  if (explicit) return clampTitle(explicit);
  const dateLabel = normalized.event_date ? formatDateRu(normalized.event_date) : "без даты";
  const patient = normalized.patient_label || "учебный пациент";
  return clampTitle(`Комплект от ${dateLabel} — ${patient}`);
}

function clampTitle(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "Учебный комплект документов";
  return trimmed.length > 200 ? trimmed.slice(0, 200).trim() : trimmed;
}

export async function createDocumentSet(payload: DocumentSetCreate): Promise<DocumentSet> {
  const normalized = normalizeRecordInput(payload.record ?? {});
  const forms = buildDraftForms(normalized);
  const timestamp = nowIso();
  const sourceKind = payload.source_kind;
  const sourceFilename =
    sourceKind === "upload" && payload.source_filename ? normalizeFilename(payload.source_filename) : null;
  const sourceText =
    sourceKind === "upload" && payload.source_text
      ? String(payload.source_text).slice(0, PIPELINE_RULES.limits.max_source_chars ?? 20000) || null
      : null;

  const set: DocumentSet = {
    id: makeId(),
    title: buildTitle(payload, normalized),
    status: "draft",
    source_kind: sourceKind,
    source_filename: sourceFilename,
    source_text: sourceText,
    record: normalized,
    forms,
    created_at: timestamp,
    updated_at: timestamp,
    approved_at: null,
    approved_by_name: null,
    approved_by_role: null,
    sign_comment: null,
    version: 1,
  };

  const items = readStorage();
  items.push(set);
  writeStorage(items);
  return cloneSet(set);
}

function sameStringArray(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((value, index) => value === b[index]);
}

function validateUpdateShape(existing: DocumentSet, payload: DocumentSetUpdate): void {
  const existingFormIds = existing.forms.map((form) => form.id);
  const payloadFormIds = payload.forms.map((form) => form.id);
  if (!sameStringArray(existingFormIds, payloadFormIds)) {
    throw new Error("Состав форм или полей не совпадает с черновиком.");
  }

  for (const form of existing.forms) {
    const incoming = payload.forms.find((item) => item.id === form.id);
    if (!incoming) {
      throw new Error("Состав форм или полей не совпадает с черновиком.");
    }
    const existingKeys = form.fields.map((field) => field.key);
    const incomingKeys = incoming.fields.map((field) => field.key);
    if (!sameStringArray(existingKeys, incomingKeys)) {
      throw new Error("Состав форм или полей не совпадает с черновиком.");
    }
    const seen = new Set<string>();
    for (const key of incomingKeys) {
      if (seen.has(key)) {
        throw new Error("Состав форм или полей не совпадает с черновиком.");
      }
      seen.add(key);
    }
  }
}

export async function updateDocumentSet(id: string, payload: DocumentSetUpdate): Promise<DocumentSet> {
  const items = readStorage();
  const index = items.findIndex((item) => item.id === id);
  if (index < 0) {
    throw new Error("Комплект документов не найден.");
  }

  const existing = items[index];
  if (existing.status === "approved") {
    throw new Error("Комплект подписан специалистом; изменения запрещены.");
  }

  validateUpdateShape(existing, payload);

  const nextForms = existing.forms.map((form) => {
    const incomingForm = payload.forms.find((item) => item.id === form.id);
    if (!incomingForm) return form;
    return {
      ...form,
      reviewed: Boolean(incomingForm.reviewed),
      fields: form.fields.map((field) => {
        const incomingField = incomingForm.fields.find((item) => item.key === field.key);
        if (!incomingField) return field;
        return {
          ...field,
          value: String(incomingField.value ?? "").slice(0, 2000),
          human_checked: Boolean(incomingField.human_checked),
          comment: String(incomingField.comment ?? "").slice(0, 2000),
        };
      }),
    };
  });

  const nextTitle =
    payload.title !== undefined ? clampTitle(payload.title) : existing.title;
  if (payload.title !== undefined && !payload.title.trim()) {
    throw new Error("Название комплекта не может быть пустым.");
  }

  const updated: DocumentSet = {
    ...existing,
    title: nextTitle,
    forms: nextForms,
    status: computeDraftStatus(nextForms),
    updated_at: nowIso(),
    version: existing.version + 1,
  };

  items[index] = updated;
  writeStorage(items);
  return cloneSet(updated);
}

export async function approveDocumentSet(id: string, payload: DocumentSetApprove): Promise<DocumentSet> {
  const items = readStorage();
  const index = items.findIndex((item) => item.id === id);
  if (index < 0) {
    throw new Error("Комплект документов не найден.");
  }

  const existing = items[index];
  if (existing.status === "approved") {
    throw new Error("Комплект уже подписан специалистом.");
  }
  if (payload.confirm !== true) {
    throw new Error("Подтверждение специалиста обязательно: автоматическая подпись запрещена.");
  }

  const issues = getApprovalIssues(existing.forms, payload.signer_name, payload.signer_role, true);
  if (issues.length > 0) {
    throw new Error(issues.join(" "));
  }

  const timestamp = nowIso();
  const approved: DocumentSet = {
    ...existing,
    status: "approved",
    approved_at: timestamp,
    approved_by_name: payload.signer_name.trim(),
    approved_by_role: payload.signer_role.trim(),
    sign_comment: payload.comment?.trim() || null,
    updated_at: timestamp,
    version: existing.version + 1,
  };

  items[index] = approved;
  writeStorage(items);
  return cloneSet(approved);
}

export async function exportDocumentSet(id: string): Promise<{ filename: string; html: string }> {
  const set = getStoredById(id);
  return {
    filename: `document-set-${set.id}.html`,
    html: buildExportHtml(set),
  };
}
