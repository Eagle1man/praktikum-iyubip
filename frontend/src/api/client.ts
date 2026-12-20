// Единый типизированный API-клиент «ПрактикУМ».
// В демо-режиме (VITE_DEMO_MODE=true) те же функции обслуживает src/api/demo.ts,
// поэтому компоненты не знают, откуда приходят данные.

import type {
  CasePublic,
  CaseSummary,
  DocumentationPayload,
  DocumentParseResult,
  DocumentSet,
  DocumentSetApprove,
  DocumentSetCreate,
  DocumentSetSummary,
  DocumentSetUpdate,
  HealthStatus,
  ModelInfo,
  ScoreReport,
  SessionState,
  VisionResult,
} from "../types";
import * as demo from "./demo";
import * as documentDemo from "./documentDemo";

export const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === "true";

const API_BASE = "/api";
const REQUEST_TIMEOUT_MS = 20_000;

export class ApiError extends Error {
  readonly status: number;
  readonly requestId?: string;
  readonly details?: unknown;

  constructor(
    message: string,
    options: { status?: number; requestId?: string; details?: unknown; cause?: unknown } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = options.status ?? 0;
    this.requestId = options.requestId;
    this.details = options.details;
    if (options.cause !== undefined) {
      // lib ES2020 не знает ErrorOptions, поэтому cause задаём вручную.
      (this as Error & { cause?: unknown }).cause = options.cause;
    }
  }
}

/** Читает cookie по имени. Нужен для CSRF-токена, который намеренно доступен JS. */
function readCookie(name: string): string | null {
  const prefix = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const item = part.trim();
    if (item.startsWith(prefix)) {
      return decodeURIComponent(item.slice(prefix.length));
    }
  }
  return null;
}

function defaultMessageForStatus(status: number): string {  if (status === 400 || status === 422) {
    return "Сервер отклонил данные запроса. Проверьте введённые значения.";
  }
  if (status === 401 || status === 403) {
    return "Нет доступа к этому действию.";
  }
  if (status === 404) {
    return "Запрошенная запись не найдена.";
  }
  if (status === 429) {
    return "Слишком много запросов. Подождите немного и повторите.";
  }
  if (status >= 500) {
    return "Внутренняя ошибка сервера. Попробуйте ещё раз или сообщите преподавателю.";
  }
  return `Ошибка сервера (${status}).`;
}

interface ParsedError {
  message?: string;
  requestId?: string;
}

/** Разбирает типичные форматы ошибок FastAPI/Pydantic в одно сообщение. */
function parseErrorPayload(payload: unknown): ParsedError {
  if (typeof payload === "string") {
    return { message: payload };
  }
  if (!payload || typeof payload !== "object") {
    return {};
  }
  const record = payload as Record<string, unknown>;
  const requestId =
    typeof record.request_id === "string"
      ? record.request_id
      : typeof record.requestId === "string"
        ? record.requestId
        : undefined;

  const detail = record.detail;
  if (typeof detail === "string") {
    return { message: detail, requestId };
  }
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object") {
          const entry = item as Record<string, unknown>;
          const msg = typeof entry.msg === "string" ? entry.msg : undefined;
          const loc = Array.isArray(entry.loc)
            ? entry.loc.filter((part) => typeof part === "string").join(".")
            : undefined;
          if (msg) return loc ? `${loc}: ${msg}` : msg;
        }
        return undefined;
      })
      .filter((value): value is string => Boolean(value));
    if (messages.length > 0) {
      return { message: messages.join("; "), requestId };
    }
  }
  if (typeof record.message === "string") {
    return { message: record.message, requestId };
  }
  if (typeof record.error === "string") {
    return { message: record.error, requestId };
  }
  return { requestId };
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  // Cookie-аутентификация: без credentials браузер не отправит сессионную cookie.
  // CSRF-токен читаем из cookie и дублируем заголовком (double-submit).
  const method = (options.method ?? "GET").toUpperCase();
  const headers = new Headers(options.headers);
  if (method !== "GET" && method !== "HEAD") {
    const csrf = readCookie("praktikum_csrf");
    if (csrf) headers.set("X-CSRF-Token", csrf);
  }

  try {
    let response: Response;
    try {
      response = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers,
        credentials: "include",
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new ApiError(
          "Сервер не ответил вовремя. Проверьте backend и повторите запрос.",
          { status: 0, cause: error },
        );
      }
      throw new ApiError(
        "Не удалось связаться с сервером. Запустите backend или включите демо-режим.",
        { status: 0, cause: error },
      );
    }

    if (!response.ok) {
      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        // Ответ не JSON (например, HTML-страница прокси) — используем статус.
      }
      const parsed = parseErrorPayload(payload);
      throw new ApiError(parsed.message ?? defaultMessageForStatus(response.status), {
        status: response.status,
        requestId: parsed.requestId,
        details: payload,
      });
    }

    if (response.status === 204) {
      return undefined as T;
    }
    return (await response.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

function jsonOptions(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

// ---------------------------------------------------------------------------
// Публичные функции. В демо-режиме делегируют в demo.ts.
// ---------------------------------------------------------------------------

export async function getHealth(): Promise<HealthStatus> {
  if (DEMO_MODE) return demo.getHealth();
  return request<HealthStatus>("/health");
}

export async function listCases(): Promise<CaseSummary[]> {
  if (DEMO_MODE) return demo.listCases();
  return request<CaseSummary[]>("/cases");
}

export async function getCase(caseId: string): Promise<CasePublic> {
  if (DEMO_MODE) return demo.getCase(caseId);
  return request<CasePublic>(`/cases/${encodeURIComponent(caseId)}`);
}

export async function startSession(caseId: string): Promise<SessionState> {
  if (DEMO_MODE) return demo.startSession(caseId);
  return request<SessionState>(
    "/sessions/start",
    jsonOptions("POST", { case_id: caseId }),
  );
}

export async function getSession(sessionId: string): Promise<SessionState> {
  if (DEMO_MODE) return demo.getSession(sessionId);
  return request<SessionState>(`/sessions/${encodeURIComponent(sessionId)}`);
}

export async function sendMessage(
  sessionId: string,
  text: string,
): Promise<SessionState> {
  if (DEMO_MODE) return demo.sendMessage(sessionId, text);
  return request<SessionState>(
    `/sessions/${encodeURIComponent(sessionId)}/message`,
    jsonOptions("POST", { role: "student", content: text }),
  );
}

export async function sendAction(
  sessionId: string,
  actionId: string,
  note?: string,
): Promise<SessionState> {
  if (DEMO_MODE) return demo.sendAction(sessionId, actionId, note);
  return request<SessionState>(
    `/sessions/${encodeURIComponent(sessionId)}/action`,
    jsonOptions("POST", { action_id: actionId, note: note ?? null }),
  );
}

export async function getDebrief(sessionId: string): Promise<ScoreReport> {
  if (DEMO_MODE) return demo.getDebrief(sessionId);
  return request<ScoreReport>(
    `/sessions/${encodeURIComponent(sessionId)}/debrief`,
    { method: "POST" },
  );
}

export async function getModels(): Promise<ModelInfo[]> {
  if (DEMO_MODE) return demo.getModels();
  return request<ModelInfo[]>("/models");
}

export async function analyzeImage(
  file: File,
  question: string,
): Promise<VisionResult> {
  if (DEMO_MODE) return demo.analyzeImage(file, question);

  const form = new FormData();
  form.append("file", file);
  form.append("question", question);
  // Content-Type для multipart выставляет браузер (boundary обязателен).
  return request<VisionResult>("/vision/analyze", {
    method: "POST",
    body: form,
  });
}

export async function getDocumentation(): Promise<DocumentationPayload> {
  if (DEMO_MODE) return demo.getDocumentation();
  return request<DocumentationPayload>("/documentation");
}

function parseContentDispositionFilename(
  header: string | null,
  fallbackFilename: string,
): string {
  if (!header) return fallbackFilename;
  // Supports: filename="..." or filename*=UTF-8''... or filename=...
  const utf8Match = header.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/^"(.*)"$/, "$1"));
    } catch {
      return utf8Match[1].trim().replace(/^"(.*)"$/, "$1");
    }
  }
  const simpleMatch = header.match(/filename\s*=\s*"?([^";]+)"?/i);
  if (simpleMatch?.[1]) {
    return simpleMatch[1].trim();
  }
  return fallbackFilename;
}

async function requestTextExport(
  path: string,
  fallbackFilename: string,
): Promise<{ filename: string; html: string }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    let response: Response;
    try {
      response = await fetch(`${API_BASE}${path}`, {
        method: "GET",
        credentials: "include",
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new ApiError(
          "Сервер не ответил вовремя. Проверьте backend и повторите запрос.",
          { status: 0, cause: error },
        );
      }
      throw new ApiError(
        "Не удалось связаться с сервером. Запустите backend или включите демо-режим.",
        { status: 0, cause: error },
      );
    }

    if (!response.ok) {
      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        // Non-JSON error response.
      }
      const parsed = parseErrorPayload(payload);
      throw new ApiError(parsed.message ?? defaultMessageForStatus(response.status), {
        status: response.status,
        requestId: parsed.requestId,
        details: payload,
      });
    }

    const filename = parseContentDispositionFilename(
      response.headers.get("Content-Disposition"),
      fallbackFilename,
    );
    const html = await response.text();
    return { filename, html };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function parseDocumentFile(file: File): Promise<DocumentParseResult> {
  if (DEMO_MODE) return documentDemo.parseDocumentFile(file);
  const form = new FormData();
  form.append("file", file);
  return request<DocumentParseResult>("/documents/parse", {
    method: "POST",
    body: form,
  });
}

export async function listDocumentSets(): Promise<DocumentSetSummary[]> {
  if (DEMO_MODE) return documentDemo.listDocumentSets();
  const payload = await request<{ items: DocumentSetSummary[] }>("/documents/sets");
  return payload.items;
}

export async function getDocumentSet(id: string): Promise<DocumentSet> {
  if (DEMO_MODE) return documentDemo.getDocumentSet(id);
  return request<DocumentSet>(`/documents/sets/${encodeURIComponent(id)}`);
}

export async function createDocumentSet(payload: DocumentSetCreate): Promise<DocumentSet> {
  if (DEMO_MODE) return documentDemo.createDocumentSet(payload);
  return request<DocumentSet>("/documents/sets", jsonOptions("POST", payload));
}

export async function updateDocumentSet(
  id: string,
  payload: DocumentSetUpdate,
): Promise<DocumentSet> {
  if (DEMO_MODE) return documentDemo.updateDocumentSet(id, payload);
  return request<DocumentSet>(
    `/documents/sets/${encodeURIComponent(id)}`,
    jsonOptions("PATCH", payload),
  );
}

export async function approveDocumentSet(
  id: string,
  payload: DocumentSetApprove,
): Promise<DocumentSet> {
  if (DEMO_MODE) return documentDemo.approveDocumentSet(id, payload);
  return request<DocumentSet>(
    `/documents/sets/${encodeURIComponent(id)}/approve`,
    jsonOptions("POST", payload),
  );
}

export async function exportDocumentSet(
  id: string,
): Promise<{ filename: string; html: string }> {
  if (DEMO_MODE) return documentDemo.exportDocumentSet(id);
  return requestTextExport(
    `/documents/sets/${encodeURIComponent(id)}/export`,
    `document-set-${id}.html`,
  );
}
