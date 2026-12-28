from __future__ import annotations

from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api import auth, cases, documentation, documents, health, models, sessions, vision
from app.config import get_settings
from app.core.deps import get_current_user, verify_csrf
from app.db.session import dispose_engine, init_db


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Готовит БД при старте и освобождает соединения при остановке.

    init_db использует create_all: в рабочем контуре схему ведёт Alembic,
    но пустая база не должна ронять первый запуск.
    """
    await init_db()
    yield
    await dispose_engine()


def create_app() -> FastAPI:
    settings = get_settings()
    # debug управляет только отдачей деталей ошибок самим FastAPI/Starlette:
    # в debug-режиме показывается traceback, в обычном — нейтральный ответ 500.
    app = FastAPI(title=settings.app_name, version="0.1.0", lifespan=lifespan, debug=settings.debug)

    # CORS: только конкретный origin. Wildcard с credentials небезопасен и запрещён
    # браузером; при ошибочной конфигурации не подставляем "*".
    frontend_origin = settings.frontend_origin.strip()
    if not frontend_origin or frontend_origin == "*":
        frontend_origin = "http://localhost:5173"

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[frontend_origin],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def add_security_headers(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        """Добавляет базовые защитные заголовки к ответам API.

        Заголовки выбраны консервативно: не ломают SPA/CSRF и локальную сборку,
        но уменьшают риски MIME-sniffing, clickjacking и утечки referrer.
        HSTS намеренно не ставится: локальный контур может работать по HTTP.
        """
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault(
            "Permissions-Policy",
            "camera=(), microphone=(), geolocation=()",
        )
        response.headers.setdefault(
            "Content-Security-Policy",
            "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        )
        response.headers.setdefault("Cache-Control", "no-store")
        return response

    # Публичные маршруты: проверка живости, реестр моделей и вход.
    app.include_router(health.router, prefix="/api", tags=["health"])
    app.include_router(models.router, prefix="/api", tags=["models"])
    app.include_router(documentation.router, prefix="/api", tags=["documentation"])
    app.include_router(auth.router, prefix="/api", tags=["auth"])

    # Всё остальное требует входа. CSRF проверяется на уровне роутера,
    # безопасные методы внутри проверки пропускаются.
    protected = [Depends(get_current_user), Depends(verify_csrf)]
    app.include_router(cases.router, prefix="/api", tags=["cases"], dependencies=protected)
    app.include_router(sessions.router, prefix="/api", tags=["sessions"], dependencies=protected)
    app.include_router(vision.router, prefix="/api", tags=["vision"], dependencies=protected)
    app.include_router(documents.router, prefix="/api", tags=["documents"], dependencies=protected)

    return app


app = create_app()
