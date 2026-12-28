from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.deps import get_current_user, get_owned_session
from app.db.models import UserRow
from app.db.session import get_db
from app.models.schemas import (
    ActionRequest,
    ChatMessage,
    ScoreReport,
    SessionStartRequest,
    SessionState,
)
from app.providers.base import LLMProvider
from app.providers.factory import get_llm_provider
from app.repositories.audit import AuditRepository
from app.repositories.sessions import SessionRepository
from app.services.case_engine import CaseEngine
from app.services.case_store import get_case
from app.services.scoring import score_session

router = APIRouter()

SessionIdPath = Annotated[
    str,
    Path(min_length=1, max_length=100, description="Идентификатор сессии"),
]


def _provider(settings: Settings = Depends(get_settings)) -> LLMProvider:
    return get_llm_provider(settings)


def _client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def _raise_for_engine_value_error(exc: ValueError) -> None:
    """Преобразует ValueError движка в контролируемый HTTP-ответ.

    Бизнес-ошибки (сессия завершена, действие не найдено) остаются 400.
    Рассинхрон «сессия есть, а кейс удалён из контента» не должен быть 500.
    """
    message = str(exc)
    if message.startswith("Кейс ") and message.endswith(" не найден"):
        raise HTTPException(
            status_code=404, detail="Связанный кейс для сессии не найден"
        ) from None
    raise HTTPException(status_code=400, detail=message) from exc


async def _audit(
    db: AsyncSession,
    user: UserRow,
    request: Request,
    event_type: str,
    object_id: str | None,
) -> None:
    """Записать событие сессии. Тексты сообщений и содержимое кейса не пишем."""
    await AuditRepository(db).add(
        actor_id=user.id,
        actor_role=user.role,
        event_type=event_type,
        object_type="session",
        object_id=object_id,
        ip=_client_ip(request),
    )


@router.post("/sessions/start", response_model=SessionState)
async def start_session(
    payload: SessionStartRequest,
    request: Request,
    settings: Settings = Depends(get_settings),
    user: UserRow = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SessionState:
    """Запустить новую сессию по кейсу. Сессия принадлежит текущему пользователю."""
    # Проверяем провайдера заранее, чтобы ошибка конфигурации была явной.
    get_llm_provider(settings)
    engine = CaseEngine(db)
    try:
        state = await engine.start_session(payload.case_id, user.id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    await _audit(db, user, request, "session.start", state.session_id)
    return state


@router.get("/sessions/{session_id}", response_model=SessionState)
async def get_session(
    session_id: SessionIdPath,
    user: UserRow = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SessionState:
    """Текущее состояние сессии. Чужая сессия недоступна."""
    await get_owned_session(session_id, user, db)
    try:
        return await CaseEngine(db).get_session(session_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError:
        # Кейс удалён/переименован после создания сессии: не 500, но и не успех.
        raise HTTPException(
            status_code=404, detail="Связанный кейс для сессии не найден"
        ) from None


@router.post("/sessions/{session_id}/message", response_model=SessionState)
async def post_message(
    session_id: SessionIdPath,
    message: ChatMessage,
    request: Request,
    provider: LLMProvider = Depends(_provider),
    user: UserRow = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SessionState:
    """Отправить сообщение студента и получить ответ пациента."""
    await get_owned_session(session_id, user, db)
    try:
        state = await CaseEngine(db).post_message(session_id, message, provider)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        _raise_for_engine_value_error(exc)
    await _audit(db, user, request, "session.message", session_id)
    return state


@router.post("/sessions/{session_id}/action", response_model=SessionState)
async def post_action(
    session_id: SessionIdPath,
    action: ActionRequest,
    request: Request,
    user: UserRow = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SessionState:
    """Зафиксировать действие студента (измерение, вызов врача и т.д.)."""
    await get_owned_session(session_id, user, db)
    try:
        state = await CaseEngine(db).post_action(session_id, action)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        _raise_for_engine_value_error(exc)
    await _audit(db, user, request, "session.action", session_id)
    return state


@router.post("/sessions/{session_id}/debrief", response_model=ScoreReport)
async def debrief_session(
    session_id: SessionIdPath,
    request: Request,
    provider: LLMProvider = Depends(_provider),
    user: UserRow = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ScoreReport:
    """Завершить сессию и получить черновую оценку."""
    await get_owned_session(session_id, user, db)
    engine = CaseEngine(db)
    try:
        state = await engine.debrief(session_id, provider)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        _raise_for_engine_value_error(exc)

    case = get_case(state.case_id)
    if case is None:
        # Кейс мог быть удалён после debrief: отдаём контролируемую ошибку без 500.
        raise HTTPException(status_code=404, detail="Связанный кейс для сессии не найден")

    report = score_session(state, case)
    # Отчёт — часть состояния сессии: сохраняем, чтобы он пережил перезапуск
    # и был доступен преподавателю без повторного расчёта.
    await SessionRepository(db).save_score_report(
        session_id, report.model_dump(mode="json")
    )
    await AuditRepository(db).add(
        actor_id=user.id,
        actor_role=user.role,
        event_type="session.debrief",
        object_type="session",
        object_id=session_id,
        ip=_client_ip(request),
        meta={"max_points": report.max_points, "total_points": report.total_points},
    )
    return report
