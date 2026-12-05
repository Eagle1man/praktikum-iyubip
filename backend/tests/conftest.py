import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import create_app
from app.services.case_engine import reset_engine
from app.services.case_store import clear_case_cache


@pytest.fixture(autouse=True)
def _reset_state(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LLM_PROVIDER", "mock")
    get_settings.cache_clear()
    clear_case_cache()
    reset_engine()
    yield
    reset_engine()
    clear_case_cache()
    get_settings.cache_clear()


@pytest.fixture()
def client() -> TestClient:
    return TestClient(create_app())
