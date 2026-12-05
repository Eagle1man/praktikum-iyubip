import type {
  CaseDetail,
  CaseSummary,
  HealthStatus,
  ScoreReport,
  SessionState,
} from "../types";

const BASE_URL = "/api";

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: HeadersInit = {
    "Content-Type": "application/json",
    ...(options.headers ?? {}),
  };

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, { ...options, headers });
  } catch {
    throw new Error(
      "Не удалось связаться с сервером. Проверьте, что backend запущен.",
    );
  }

  if (!response.ok) {
    let message = `Ошибка сервера (${response.status})`;
    try {
      const data = (await response.json()) as { detail?: string; message?: string };
      message = data.detail || data.message || message;
    } catch {
      // Ответ не JSON — оставляем сообщение по умолчанию.
    }
    throw new Error(message);
  }

  // Некоторые эндпоинты могут вернуть пустой ответ.
  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export async function getHealth(): Promise<HealthStatus> {
  return request<HealthStatus>("/health");
}

export async function listCases(): Promise<CaseSummary[]> {
  return request<CaseSummary[]>("/cases");
}

export async function getCase(caseId: string): Promise<CaseDetail> {
  return request<CaseDetail>(`/cases/${encodeURIComponent(caseId)}`);
}

export async function startSession(caseId: string): Promise<SessionState> {
  return request<SessionState>("/sessions", {
    method: "POST",
    body: JSON.stringify({ case_id: caseId }),
  });
}

export async function getSession(sessionId: string): Promise<SessionState> {
  return request<SessionState>(`/sessions/${encodeURIComponent(sessionId)}`);
}

export async function sendMessage(
  sessionId: string,
  text: string,
): Promise<SessionState> {
  return request<SessionState>(`/sessions/${encodeURIComponent(sessionId)}/message`, {
    method: "POST",
    body: JSON.stringify({ text }),
  });
}

export async function sendAction(
  sessionId: string,
  actionId: string,
): Promise<SessionState> {
  return request<SessionState>(`/sessions/${encodeURIComponent(sessionId)}/action`, {
    method: "POST",
    body: JSON.stringify({ action_id: actionId }),
  });
}

export async function getDebrief(sessionId: string): Promise<ScoreReport> {
  return request<ScoreReport>(`/sessions/${encodeURIComponent(sessionId)}/debrief`);
}
