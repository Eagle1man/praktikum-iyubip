"""In-memory rate limit для логина.

Защита от brute-force без внешних сервисов: счётчики в памяти процесса,
ключи по IP и по нормализованному email. Для одного процесса достаточно
asyncio.Lock — состояние не разделяется между воркерами.
"""

from __future__ import annotations

import asyncio
import time
from collections import deque
from collections.abc import Callable

from fastapi import HTTPException, Request

from app.config import Settings, get_settings

_RATE_LIMIT_DETAIL = "Слишком много попыток входа. Попробуйте позже."
_WINDOW_SECONDS = 60.0


class LoginRateLimiter:
    """Скользящее окно попыток логина по IP и по email.

    Лимит <= 0 отключает проверку по соответствующему измерению, чтобы
    при необходимости можно было безопасно выключить одно из правил конфигом.
    """

    def __init__(
        self,
        *,
        per_ip_per_minute: int,
        per_email_per_minute: int,
        window_seconds: float = _WINDOW_SECONDS,
        clock: Callable[[], float] | None = None,
    ) -> None:
        self._per_ip = per_ip_per_minute
        self._per_email = per_email_per_minute
        self._window = window_seconds
        self._clock = clock or time.monotonic
        self._ip_hits: dict[str, deque[float]] = {}
        self._email_hits: dict[str, deque[float]] = {}
        # Lock защищает пару "проверка + запись" от гонки на await-точках.
        self._lock = asyncio.Lock()

    def reset(self) -> None:
        """Сбрасывает накопленные попытки (используется в тестах)."""
        self._ip_hits.clear()
        self._email_hits.clear()

    @property
    def window_seconds(self) -> float:
        return self._window

    async def check(self, *, ip: str | None, email: str) -> None:
        """Проверяет лимиты и фиксирует попытку входа.

        Вызывается до проверки пароля. При превышении бросает 429 с нейтральным
        сообщением (без раскрытия существования пользователя).
        """
        now = self._clock()
        ip_key = (ip or "unknown").strip() or "unknown"
        email_key = email.strip().lower()

        async with self._lock:
            if self._is_limited(self._ip_hits, ip_key, self._per_ip, now):
                raise HTTPException(status_code=429, detail=_RATE_LIMIT_DETAIL)
            if self._is_limited(self._email_hits, email_key, self._per_email, now):
                raise HTTPException(status_code=429, detail=_RATE_LIMIT_DETAIL)
            # Записываем только прошедшую проверку попытку: отклонённые запросы
            # не должны расходовать квоту успешных/легитимных пользователей.
            self._record(self._ip_hits, ip_key, self._per_ip, now)
            self._record(self._email_hits, email_key, self._per_email, now)

    def _is_limited(
        self,
        bucket: dict[str, deque[float]],
        key: str,
        limit: int,
        now: float,
    ) -> bool:
        if limit <= 0:
            return False
        hits = bucket.get(key)
        if hits is None:
            return False
        self._prune(hits, now)
        return len(hits) >= limit

    def _record(
        self,
        bucket: dict[str, deque[float]],
        key: str,
        limit: int,
        now: float,
    ) -> None:
        if limit <= 0:
            return
        hits = bucket.get(key)
        if hits is None:
            hits = deque()
            bucket[key] = hits
        self._prune(hits, now)
        hits.append(now)

    def _prune(self, hits: deque[float], now: float) -> None:
        cutoff = now - self._window
        while hits and hits[0] <= cutoff:
            hits.popleft()
        # Пустые deque оставляем — их немного; удаление не критично.


def build_login_rate_limiter(settings: Settings) -> LoginRateLimiter:
    """Создаёт лимитер из настроек приложения."""
    return LoginRateLimiter(
        per_ip_per_minute=settings.auth_login_rate_limit_per_minute,
        per_email_per_minute=settings.auth_login_rate_limit_per_email_per_minute,
    )


def get_login_rate_limiter(request: Request) -> LoginRateLimiter:
    """Возвращает per-app лимитер логина (создаётся лениво).

    Храним в ``app.state``, чтобы каждый экземпляр приложения (и каждый
    TestClient в тестах) получал изолированный лимитер без правок lifespan/main.
    """
    limiter = getattr(request.app.state, "login_rate_limiter", None)
    if not isinstance(limiter, LoginRateLimiter):
        limiter = build_login_rate_limiter(get_settings())
        request.app.state.login_rate_limiter = limiter
    return limiter
