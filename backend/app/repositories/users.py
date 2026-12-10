from __future__ import annotations

from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import TeacherStudentRow, UserRow


class UserRepository:
    """Доступ к пользователям и связям преподаватель-студент.

    Репозиторий не делает commit: транзакцией управляет get_db.
    """

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def get(self, user_id: str) -> UserRow | None:
        """Вернуть пользователя по id или None."""
        return await self._db.get(UserRow, user_id)

    async def get_by_email(self, email: str) -> UserRow | None:
        """Найти пользователя по email.

        Email нормализуется в lower-case, потому что в БД хранится каноническая
        форма и уникальность должна работать независимо от регистра ввода.
        """
        normalized = email.strip().lower()
        result = await self._db.execute(select(UserRow).where(UserRow.email == normalized))
        return result.scalar_one_or_none()

    async def create(
        self,
        *,
        email: str,
        display_name: str,
        role: str,
        password_hash: str,
    ) -> UserRow:
        """Создать пользователя с каноническим email.

        id и created_at задаются здесь, чтобы вызывающий код не дублировал
        технические детали хранения и чтобы не требовался flush ради id.
        """
        row = UserRow(
            id=str(uuid4()),
            email=email.strip().lower(),
            display_name=display_name,
            role=role,
            password_hash=password_hash,
            is_active=True,
            created_at=datetime.now(UTC),
        )
        self._db.add(row)
        return row

    async def set_active(self, user_id: str, active: bool) -> None:
        """Включить или отключить учётную запись.

        Деактивация используется как быстрый отзыв доступа без удаления истории.
        """
        row = await self.get(user_id)
        if row is None:
            return
        row.is_active = active

    async def set_role(self, user_id: str, role: str) -> None:
        """Сменить роль пользователя."""
        row = await self.get(user_id)
        if row is None:
            return
        row.role = role

    async def link_teacher_student(self, teacher_id: str, student_id: str) -> None:
        """Связать преподавателя и студента, если связь ещё не создана.

        Проверка существования избегает ошибки уникального PK при повторном
        назначении без использования диалект-специфичного upsert.
        """
        existing = await self._db.execute(
            select(TeacherStudentRow).where(
                TeacherStudentRow.teacher_id == teacher_id,
                TeacherStudentRow.student_id == student_id,
            )
        )
        if existing.scalar_one_or_none() is not None:
            return
        self._db.add(TeacherStudentRow(teacher_id=teacher_id, student_id=student_id))

    async def teacher_can_view(self, teacher_id: str, student_id: str) -> bool:
        """Проверить, привязан ли студент к преподавателю.

        Это минимальная проверка доступа для роли teacher в P1.
        """
        result = await self._db.execute(
            select(TeacherStudentRow.teacher_id).where(
                TeacherStudentRow.teacher_id == teacher_id,
                TeacherStudentRow.student_id == student_id,
            )
        )
        return result.scalar_one_or_none() is not None
