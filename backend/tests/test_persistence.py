from __future__ import annotations

from collections.abc import Awaitable, Callable

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.db.models import ActionRow, MessageRow, ScoreReportRow, SessionRow
from app.db.session import dispose_engine, get_session_factory, init_db
from app.main import create_app

# Реальный case_id из контента (content/cases/nursing-chest-pain-01.json).
# Берём существующий кейс, чтобы тест проверял рабочий сценарий, а не фиктивный ID.
CASE_ID = "nursing-chest-pain-01"
MISSING_CASE_ID = "no-such-case-999"


def _csrf_headers(client: TestClient) -> dict[str, str]:
    """Сформировать заголовок CSRF из cookie double-submit.

    Эндпоинты изменения состояния требуют X-CSRF-Token, совпадающий с cookie.
    """
    token = client.cookies.get("praktikum_csrf")
    if not token:
        return {}
    return {"X-CSRF-Token": token}


def _start_session(client: TestClient, case_id: str = CASE_ID) -> dict[str, object]:
    """Запустить сессию через API и вернуть тело ответа."""
    response = client.post(
        "/api/sessions/start",
        json={"case_id": case_id},
        headers=_csrf_headers(client),
    )
    assert response.status_code == 200, response.text
    return response.json()


def _post_message(client: TestClient, session_id: str, text: str) -> dict[str, object]:
    """Отправить сообщение студента через API."""
    response = client.post(
        f"/api/sessions/{session_id}/message",
        json={"role": "student", "content": text},
        headers=_csrf_headers(client),
    )
    assert response.status_code == 200, response.text
    return response.json()


def _post_action(
    client: TestClient, session_id: str, action_id: str, note: str | None = None
) -> dict[str, object]:
    """Зафиксировать действие студента через API."""
    payload: dict[str, object] = {"action_id": action_id}
    if note is not None:
        payload["note"] = note
    response = client.post(
        f"/api/sessions/{session_id}/action",
        json=payload,
        headers=_csrf_headers(client),
    )
    assert response.status_code == 200, response.text
    return response.json()


@pytest.mark.asyncio
async def test_session_survives_restart(
    auth_client: Callable[..., Awaitable[TestClient]],
) -> None:
    """Сессия переживает перезапуск процесса (dispose/init) и остаётся доступной.

    Это главный тест P1: состояние хранится в БД, а не в памяти процесса.
    """
    client = await auth_client()
    started = _start_session(client)
    session_id = str(started["session_id"])

    # Имитация перезапуска backend: сбрасываем движок/фабрику и поднимаем заново.
    # Файл SQLite тот же (tmp_path из фикстуры _db), поэтому данные должны сохраниться.
    await dispose_engine()
    await init_db()

    # Новый HTTP-клиент = новый процесс с точки зрения приложения, но те же cookie.
    restarted = TestClient(create_app())
    restarted.cookies.update(dict(client.cookies))

    response = restarted.get(f"/api/sessions/{session_id}")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["session_id"] == session_id
    assert body["case_id"] == CASE_ID


@pytest.mark.asyncio
async def test_messages_persist_in_order_and_seq_is_monotonic(
    auth_client: Callable[..., Awaitable[TestClient]],
) -> None:
    """Сообщения сохраняются в БД и возвращаются в исходном порядке.

    Дополнительно проверяем seq в таблице: он должен строго возрастать,
    иначе восстановление диалога после перезапуска будет недетерминированным.
    """
    client = await auth_client()
    started = _start_session(client)
    session_id = str(started["session_id"])

    first_text = "Здравствуйте, опишите боль подробнее."
    second_text = "Понял, сейчас измерю давление."
    _post_message(client, session_id, first_text)
    _post_message(client, session_id, second_text)

    response = client.get(f"/api/sessions/{session_id}")
    assert response.status_code == 200, response.text
    messages = response.json()["messages"]
    contents = [m["content"] for m in messages]

    # Порядок важен: брифинг/приветствие были первыми, затем сообщения студента
    # и ответы пациента в том порядке, как они отправлялись.
    assert contents.index(first_text) < contents.index(second_text)

    student_messages = [m for m in messages if m["role"] == "student"]
    assert [m["content"] for m in student_messages] == [first_text, second_text]

    async with get_session_factory()() as db:
        rows = list(
            (
                await db.execute(
                    select(MessageRow.seq)
                    .where(MessageRow.session_id == session_id)
                    .order_by(MessageRow.seq.asc())
                )
            )
            .scalars()
            .all()
        )

    assert rows == sorted(rows)
    assert len(rows) == len(set(rows)), "seq должен быть уникальным в рамках сессии"
    assert rows[0] == 1
    assert rows == list(range(1, len(rows) + 1))


@pytest.mark.asyncio
async def test_action_is_idempotent_in_db_but_logged_in_messages(
    auth_client: Callable[..., Awaitable[TestClient]],
) -> None:
    """Повторное действие не дублирует запись в session_actions.

    При этом системное сообщение о выполнении действия записывается каждый раз,
    чтобы в ленте было видно, что студент повторил попытку.
    """
    client = await auth_client()
    started = _start_session(client)
    session_id = str(started["session_id"])

    action_id = "measure_vitals"
    _post_action(client, session_id, action_id)
    _post_action(client, session_id, action_id)

    async with get_session_factory()() as db:
        action_count = int(
            (
                await db.execute(
                    select(func.count())
                    .select_from(ActionRow)
                    .where(
                        ActionRow.session_id == session_id,
                        ActionRow.action_id == action_id,
                    )
                )
            ).scalar_one()
        )
        system_messages = list(
            (
                await db.execute(
                    select(MessageRow.content)
                    .where(
                        MessageRow.session_id == session_id,
                        MessageRow.role == "system",
                    )
                    .order_by(MessageRow.seq.asc())
                )
            )
            .scalars()
            .all()
        )

    # В БД — одна запись действия (идемпотентность), в ленте — два системных сообщения.
    assert action_count == 1
    action_mentions = [msg for msg in system_messages if "Действие выполнено" in msg]
    assert len(action_mentions) == 2


@pytest.mark.asyncio
async def test_status_transitions_and_repeated_debrief_is_not_duplicated(
    auth_client: Callable[..., Awaitable[TestClient]],
) -> None:
    """Статус сессии меняется briefing -> active -> debrief.

    Повторный дебриф не должен создавать второй экзаменационный отчёт/сообщение.
    """
    client = await auth_client()
    started = _start_session(client)
    session_id = str(started["session_id"])
    assert started["status"] == "briefing"

    after_message = _post_message(client, session_id, "Расскажите, что вас беспокоит.")
    assert after_message["status"] == "active"

    first_debrief = client.post(
        f"/api/sessions/{session_id}/debrief",
        headers=_csrf_headers(client),
    )
    assert first_debrief.status_code == 200, first_debrief.text

    after_debrief = client.get(f"/api/sessions/{session_id}")
    assert after_debrief.status_code == 200, after_debrief.text
    assert after_debrief.json()["status"] == "debrief"

    second_debrief = client.post(
        f"/api/sessions/{session_id}/debrief",
        headers=_csrf_headers(client),
    )
    assert second_debrief.status_code == 200, second_debrief.text

    async with get_session_factory()() as db:
        session_row = (
            await db.execute(select(SessionRow).where(SessionRow.id == session_id))
        ).scalar_one()
        examiner_messages = list(
            (
                await db.execute(
                    select(MessageRow.id)
                    .where(
                        MessageRow.session_id == session_id,
                        MessageRow.role == "examiner",
                    )
                    .order_by(MessageRow.seq.asc())
                )
            )
            .scalars()
            .all()
        )
        score_reports = list(
            (
                await db.execute(
                    select(ScoreReportRow.id).where(ScoreReportRow.session_id == session_id)
                )
            )
            .scalars()
            .all()
        )

    assert session_row.status == "debrief"
    # Повторный дебриф не должен добавлять второе сообщение экзаменатора.
    assert len(examiner_messages) == 1
    # Повторный дебриф не должен плодить отчёты в БД (0 или 1 допустимо в зависимости
    # от того, сохраняет ли реализация отчёт; важно отсутствие дубля).
    assert len(score_reports) <= 1


@pytest.mark.asyncio
async def test_debrief_returns_draft_score_report(
    auth_client: Callable[..., Awaitable[TestClient]],
) -> None:
    """Дебриф возвращает черновой отчёт, который нельзя трактовать как финальную оценку."""
    client = await auth_client()
    started = _start_session(client)
    session_id = str(started["session_id"])

    # Минимальная активность, чтобы отчёт строился на непустой сессии.
    _post_message(client, session_id, "Измеряю давление и оцениваю боль.")

    response = client.post(
        f"/api/sessions/{session_id}/debrief",
        headers=_csrf_headers(client),
    )
    assert response.status_code == 200, response.text
    report = response.json()

    # Черновик: решение/оценка не финальная без проверки преподавателем.
    assert report["draft"] is True
    assert isinstance(report["draft_notice"], str)
    assert report["draft_notice"].strip() != ""
    assert report["session_id"] == session_id
    assert report["case_id"] == CASE_ID
    assert report["max_points"] > 0


@pytest.mark.asyncio
async def test_start_session_with_missing_case_returns_404(
    auth_client: Callable[..., Awaitable[TestClient]],
) -> None:
    """Старт сессии по несуществующему кейсу возвращает 404.

    Так мы не создаём "висячие" сессии, привязанные к отсутствующему контенту.
    """
    client = await auth_client()
    response = client.post(
        "/api/sessions/start",
        json={"case_id": MISSING_CASE_ID},
        headers=_csrf_headers(client),
    )

    assert response.status_code == 404
    body = response.json()
    assert "detail" in body

    # Дополнительно убеждаемся, что в БД не появилось сессии с несуществующим case_id.
    async with get_session_factory()() as db:
        rows = list(
            (
                await db.execute(
                    select(SessionRow.id).where(SessionRow.case_id == MISSING_CASE_ID)
                )
            )
            .scalars()
            .all()
        )
    assert rows == []
