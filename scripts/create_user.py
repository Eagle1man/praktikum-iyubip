r"""CLI-скрипт создания пользователя для Практикума.

Зачем отдельный скрипт, а не "создать руками в БД":
- пароль хешируется тем же алгоритмом, что и приложение (scrypt из core.security);
- не нужно держать открытый SQL-доступ к рабочей БД;
- один и тот же сценарий работает на локальной машине и на стенде.

Запуск (из корня репозитория):
    backend\.venv\Scripts\python.exe scripts\create_user.py --email a@b.c --name "Имя" --role student

Пароль можно передать через --password; если не передан — скрипт генерирует
случайный и печатает его один раз. Сгенерированный пароль больше нигде не
сохраняется в открытом виде, поэтому его нужно сразу передать пользователю.
"""

from __future__ import annotations

import argparse
import asyncio
import secrets
import sys
from pathlib import Path

# Скрипт может запускаться из корня репозитория или из каталога backend/.
# Добавляем backend в sys.path по расположению файла, а не по текущему cwd,
# чтобы импорт пакета app работал стабильно в обоих случаях.
SCRIPT_PATH = Path(__file__).resolve()
REPO_ROOT = SCRIPT_PATH.parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.security import hash_password  # noqa: E402
from app.db.session import get_session_factory, init_db  # noqa: E402
from app.repositories.users import UserRepository  # noqa: E402

ALLOWED_ROLES = ("student", "teacher", "methodist", "admin")


def _parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Создать пользователя Практикума в локальной БД."
    )
    parser.add_argument("--email", required=True, help="Email пользователя (уникальный).")
    parser.add_argument("--name", required=True, help="Отображаемое имя.")
    parser.add_argument(
        "--role",
        required=True,
        help=f"Роль: {', '.join(ALLOWED_ROLES)}.",
    )
    parser.add_argument(
        "--password",
        default=None,
        help="Пароль. Если не указан, будет сгенерирован случайный.",
    )
    return parser.parse_args(argv)


async def _create_user(*, email: str, name: str, role: str, password: str | None) -> int:
    # init_db() создаёт отсутствующие таблицы, чтобы скрипт был самодостаточным
    # и не требовал отдельного шага миграции/инициализации перед первым запуском.
    await init_db()

    generated = password is None
    actual_password = password if password is not None else secrets.token_urlsafe(12)
    password_hash = hash_password(actual_password)

    factory = get_session_factory()
    async with factory() as db:
        repo = UserRepository(db)
        existing = await repo.get_by_email(email)
        if existing is not None:
            # Не перезаписываем существующего пользователя: это мог бы быть
            # неожиданный сброс пароля/роли. Оператор должен принять решение явно.
            print(
                f"Ошибка: пользователь с email '{email.strip().lower()}' уже существует "
                f"(id={existing.id}, role={existing.role}).",
                file=sys.stderr,
            )
            return 1

        user = await repo.create(
            email=email,
            display_name=name,
            role=role,
            password_hash=password_hash,
        )
        await db.commit()
        # Обновляем объект после commit на случай триггеров/значений по умолчанию БД.
        await db.refresh(user)

    print(f"id: {user.id}")
    print(f"email: {user.email}")
    print(f"role: {user.role}")
    print(f"password_generated: {'yes' if generated else 'no'}")
    if generated:
        # Единственный случай, когда пароль печатается: его не передал оператор,
        # и показать его больше негде. В логах/аудите пароль не фиксируем.
        print(f"password: {actual_password}")
    return 0


def main(argv: list[str] | None = None) -> int:
    args = _parse_args(argv if argv is not None else sys.argv[1:])

    role = args.role.strip().lower()
    if role not in ALLOWED_ROLES:
        print(
            f"Ошибка: недопустимая роль '{args.role}'. "
            f"Допустимые значения: {', '.join(ALLOWED_ROLES)}.",
            file=sys.stderr,
        )
        return 2

    email = args.email.strip()
    name = args.name.strip()
    if not email:
        print("Ошибка: email не должен быть пустым.", file=sys.stderr)
        return 2
    if not name:
        print("Ошибка: name не должен быть пустым.", file=sys.stderr)
        return 2

    try:
        return asyncio.run(
            _create_user(email=email, name=name, role=role, password=args.password)
        )
    except KeyboardInterrupt:
        print("Прервано пользователем.", file=sys.stderr)
        return 130


if __name__ == "__main__":
    raise SystemExit(main())
