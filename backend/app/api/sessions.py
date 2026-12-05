from fastapi import APIRouter, Depends, HTTPException

from app.config import Settings, get_settings
from app.models.schemas import (
    ActionRequest,
    ChatMessage,
    ScoreReport,
    SessionStartRequest,
    SessionState,
)
from app.providers.base import LLMProvider
from app.providers.factory import get_llm_provider
from app.services.case_engine import get_engine
from app.services.case_store import get_case
from app.services.scoring import score_session

router = APIRouter()


def _provider(settings: Settings = Depends(get_settings)) -> LLMProvider:
    return get_llm_provider(settings)


@router.post("/sessions/start", response_model=SessionState)
def start_session(
    payload: SessionStartRequest,
    settings: Settings = Depends(get_settings),
) -> SessionState:
    """Запустить новую сессию по кейсу."""
    # Проверяем провайдера заранее, чтобы ошибка конфигурации была явной.
    get_llm_provider(settings)
    engine = get_engine()
    try:
        return engine.start_session(payload.case_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/sessions/{session_id}", response_model=SessionState)
def get_session(session_id: str) -> SessionState:
    """Получить текущее состояние сессии."""
    engine = get_engine()
    try:
        return engine.get_session(session_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/sessions/{session_id}/message", response_model=SessionState)
def post_message(
    session_id: str,
    message: ChatMessage,
    provider: LLMProvider = Depends(_provider),
) -> SessionState:
    """Отправить сообщение студента и получить ответ пациента."""
    engine = get_engine()
    try:
        return engine.post_message(session_id, message, provider)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/sessions/{session_id}/action", response_model=SessionState)
def post_action(session_id: str, action: ActionRequest) -> SessionState:
    """Зафиксировать действие студента (измерение, вызов врача и т.д.)."""
    engine = get_engine()
    try:
        return engine.post_action(session_id, action)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/sessions/{session_id}/debrief", response_model=ScoreReport)
def debrief_session(
    session_id: str,
    provider: LLMProvider = Depends(_provider),
) -> ScoreReport:
    """Завершить сессию и получить черновую оценку."""
    engine = get_engine()
    try:
        state = engine.debrief(session_id, provider)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    case = get_case(state.case_id)
    if case is None:
        raise HTTPException(status_code=500, detail="Кейс сессии не найден")
    return score_session(state, case)
