from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[2]
ENV_FILE = PROJECT_ROOT.parent / ".env"


class Settings(BaseSettings):
    """Настройки приложения. Значения берутся из .env в корне проекта или из окружения."""

    model_config = SettingsConfigDict(
        env_file=ENV_FILE if ENV_FILE.exists() else None,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Praktikum IYuBIP Backend"
    llm_provider: str = "mock"
    vision_provider: str = "mock"
    embedding_provider: str = "mock"
    frontend_origin: str = "http://localhost:5173"
    debug: bool = False
    app_edition: str = "campus"
    clinic_feature_enabled: bool = False

    # Персистентность. По умолчанию файл рядом с репозиторием, чтобы запуск
    # из любой рабочей директории использовал одну и ту же базу.
    database_url: str = f"sqlite+aiosqlite:///{(PROJECT_ROOT / 'data' / 'praktikum.db').as_posix()}"

    # Аутентификация. HttpOnly-cookie с непрозрачным токеном, серверная сессия.
    auth_cookie_secure: bool = False
    auth_session_ttl_hours: int = 12

    # Rate limit для POST /api/auth/login (защита от brute-force).
    # Значения "в минуту" — мягкие дефолты, чтобы не ломать обычный сценарий.
    auth_login_rate_limit_per_minute: int = 10
    auth_login_rate_limit_per_email_per_minute: int = 5


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
