from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import cases, health, models, sessions, vision
from app.config import get_settings


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title=settings.app_name, version="0.1.0")

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.frontend_origin],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health.router, prefix="/api", tags=["health"])
    app.include_router(cases.router, prefix="/api", tags=["cases"])
    app.include_router(sessions.router, prefix="/api", tags=["sessions"])
    app.include_router(models.router, prefix="/api", tags=["models"])
    app.include_router(vision.router, prefix="/api", tags=["vision"])

    return app


app = create_app()
