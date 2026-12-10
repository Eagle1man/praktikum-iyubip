"""Тесты разграничения доступа (RBAC) для сессий.

Покрывают контракт P1 разделы 3.2, 3.5, 5.8.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable

from fastapi.testclient import TestClient

from app.db.models import UserRow
from app.db.session import get_session_factory
from app.repositories.users import UserRepository

# Валидный case_id из content/cases/nursing-chest-pain-01.json.
CASE_ID = "nursing-chest-pain-01"
# Реальный action_id из того же кейса, чтобы запрос действия проходил валидацию схемы.
ACTION_ID = "assess_abc"


def _csrf_headers(client: TestClient) -> dict[str, str]:
    """Достаёт CSRF-токен из cookie для double-submit заголовка."""
    token = client.cookies.get("praktikum_csrf")
    assert token, "CSRF-cookie praktikum_csrf должна быть установлена после входа"
    return {"X-CSRF-Token": token}


def _start_session(client: TestClient, case_id: str = CASE_ID):
    """Создаёт сессию через API и возвращает response."""
    return client.post(
        "/api/sessions/start",
        json={"case_id": case_id},
        headers=_csrf_headers(client),
    )


async def test_student_cannot_read_foreign_session_returns_404(
    auth_client: Callable[..., Awaitable[TestClient]],
) -> None:
    # Чужая сессия не должна раскрываться: отвечаем 404, а не 403.
    owner = await auth_client(role="student", email="owner@example.org")
    intruder = await auth_client(role="student", email="intruder@example.org")

    started = _start_session(owner)
    assert started.status_code == 200, started.text
    session_id = started.json()["session_id"]

    response = intruder.get(f"/api/sessions/{session_id}")

    assert response.status_code == 404


async def test_student_cannot_send_message_or_action_to_foreign_session(
    auth_client: Callable[..., Awaitable[TestClient]],
) -> None:
    # Попытка записи в чужую сессию запрещена и не должна менять состояние.
    owner = await auth_client(role="student", email="owner2@example.org")
    intruder = await auth_client(role="student", email="intruder2@example.org")

    started = _start_session(owner)
    assert started.status_code == 200, started.text
    session_id = started.json()["session_id"]

    before = owner.get(f"/api/sessions/{session_id}")
    assert before.status_code == 200, before.text
    before_state = before.json()

    msg = intruder.post(
        f"/api/sessions/{session_id}/message",
        json={"role": "student", "content": "Попытка написать в чужую сессию"},
        headers=_csrf_headers(intruder),
    )
    action = intruder.post(
        f"/api/sessions/{session_id}/action",
        json={"action_id": ACTION_ID, "note": "Попытка чужого действия"},
        headers=_csrf_headers(intruder),
    )

    assert msg.status_code == 404
    assert action.status_code == 404

    after = owner.get(f"/api/sessions/{session_id}")
    assert after.status_code == 200, after.text
    after_state = after.json()
    # Состояние сессии владельца не должно измениться после чужих попыток.
    assert len(after_state["messages"]) == len(before_state["messages"])
    assert len(after_state["actions_taken"]) == len(before_state["actions_taken"])


async def test_student_cannot_start_session_for_unknown_case(
    auth_client: Callable[..., Awaitable[TestClient]],
) -> None:
    # Несуществующий кейс не должен создавать сессию или раскрывать детали.
    client = await auth_client(role="student", email="starter@example.org")

    response = _start_session(client, case_id="no-such-case-999")

    assert response.status_code == 404


async def test_teacher_can_view_only_linked_student_session(
    auth_client: Callable[..., Awaitable[TestClient]],
    seed_user: Callable[..., Awaitable[UserRow]],
) -> None:
    # Преподаватель видит сессию студента только при наличии связи teacher_students.
    student = await auth_client(role="student", email="linked-student@example.org")
    linked_teacher = await auth_client(role="teacher", email="linked-teacher@example.org")
    stranger_teacher = await auth_client(role="teacher", email="stranger-teacher@example.org")

    # Получаем id пользователей из /me, чтобы связать их в БД.
    student_me = student.get("/api/auth/me")
    teacher_me = linked_teacher.get("/api/auth/me")
    assert student_me.status_code == 200
    assert teacher_me.status_code == 200
    student_id = student_me.json()["id"]
    teacher_id = teacher_me.json()["id"]

    async with get_session_factory()() as db:
        await UserRepository(db).link_teacher_student(teacher_id, student_id)
        await db.commit()

    started = _start_session(student)
    assert started.status_code == 200, started.text
    session_id = started.json()["session_id"]

    linked_response = linked_teacher.get(f"/api/sessions/{session_id}")
    stranger_response = stranger_teacher.get(f"/api/sessions/{session_id}")

    assert linked_response.status_code == 200
    assert stranger_response.status_code == 404


async def test_methodist_cannot_access_student_sessions(
    auth_client: Callable[..., Awaitable[TestClient]],
) -> None:
    # Методист не имеет доступа к сессиям студентов по контракту P1.
    student = await auth_client(role="student", email="methodist-case-student@example.org")
    methodist = await auth_client(role="methodist", email="methodist@example.org")

    started = _start_session(student)
    assert started.status_code == 200, started.text
    session_id = started.json()["session_id"]

    response = methodist.get(f"/api/sessions/{session_id}")

    assert response.status_code == 404


async def test_admin_can_read_any_session(
    auth_client: Callable[..., Awaitable[TestClient]],
) -> None:
    # Админ имеет полный доступ на чтение сессий для поддержки/разбора инцидентов.
    student = await auth_client(role="student", email="admin-case-student@example.org")
    admin = await auth_client(role="admin", email="admin@example.org")

    started = _start_session(student)
    assert started.status_code == 200, started.text
    session_id = started.json()["session_id"]

    response = admin.get(f"/api/sessions/{session_id}")

    assert response.status_code == 200
    body = response.json()
    assert body["session_id"] == session_id
    assert body["case_id"] == CASE_ID
