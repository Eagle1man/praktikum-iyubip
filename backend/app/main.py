from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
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
    app = FastAPI(title=settings.app_name, version="0.1.0", lifespan=lifespan)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.frontend_origin],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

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
