import { useEffect, useState } from "react";

/**
 * Секундный таймер учебной сессии от started_at.
 * Возвращает строку MM:SS (или HH:MM:SS после часа).
 */
export function useElapsedTime(startedAt?: string): string {
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!startedAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  if (!startedAt) return "00:00";
  const start = Date.parse(startedAt);
  if (Number.isNaN(start)) return "00:00";

  const totalSeconds = Math.max(0, Math.floor((now - start) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");

  return hours > 0
    ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
    : `${pad(minutes)}:${pad(seconds)}`;
}
