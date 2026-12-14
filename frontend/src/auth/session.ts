export interface AuthUser {
  id: string;
  email: string;
  display_name: string;
  role: "student" | "teacher" | "methodist" | "admin";
  is_active: boolean;
}

export const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === "true";
const CSRF_COOKIE = "praktikum_csrf";
const CSRF_HEADER = "X-CSRF-Token";

export function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  // Cookie value may be percent-encoded; decode safely per pair.
  const prefix = `${name}=`;
  const parts = document.cookie ? document.cookie.split("; ") : [];
  for (const part of parts) {
    if (!part.startsWith(prefix)) continue;
    const raw = part.slice(prefix.length);
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}

export function csrfHeaders(): Record<string, string> {
  const token = readCookie(CSRF_COOKIE);
  if (!token) return {};
  return { [CSRF_HEADER]: token };
}

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (typeof payload === "string" && payload.trim()) return payload;
  if (!payload || typeof payload !== "object") return fallback;
  const record = payload as Record<string, unknown>;
  const detail = record.detail;
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object") {
          const entry = item as Record<string, unknown>;
          if (typeof entry.msg === "string") return entry.msg;
        }
        return null;
      })
      .filter((value): value is string => Boolean(value));
    if (messages.length > 0) return messages.join("; ");
  }
  if (typeof record.message === "string" && record.message.trim()) {
    return record.message;
  }
  return fallback;
}

async function readJsonSafe(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export async function login(email: string, password: string): Promise<AuthUser> {
  if (DEMO_MODE) {
    throw new Error("В демо-режиме вход недоступен");
  }

  let response: Response;
  try {
    response = await fetch("/api/auth/login", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...csrfHeaders(),
      },
      body: JSON.stringify({ email, password }),
    });
  } catch {
    throw new Error("Не удалось связаться с сервером. Проверьте подключение и попробуйте снова.");
  }

  if (!response.ok) {
    const payload = await readJsonSafe(response);
    const fallback =
      response.status === 401
        ? "Неверный email или пароль."
        : response.status === 403
          ? "Доступ запрещён."
          : response.status >= 500
            ? "Внутренняя ошибка сервера. Попробуйте позже."
            : "Не удалось выполнить вход.";
    throw new Error(extractErrorMessage(payload, fallback));
  }

  return (await response.json()) as AuthUser;
}

export async function logout(): Promise<void> {
  if (DEMO_MODE) {
    return;
  }

  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...csrfHeaders(),
      },
    });
  } catch {
    // Logout is best-effort: local UI state is cleared by the caller anyway.
  }
}

export async function fetchMe(): Promise<AuthUser | null> {
  if (DEMO_MODE) {
    return null;
  }

  let response: Response;
  try {
    response = await fetch("/api/auth/me", {
      method: "GET",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...csrfHeaders(),
      },
    });
  } catch {
    // Network error: treat as unauthenticated so the UI can show the login form.
    return null;
  }

  if (response.status === 401) {
    return null;
  }

  if (!response.ok) {
    return null;
  }

  return (await response.json()) as AuthUser;
}
