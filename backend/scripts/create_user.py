from __future__ import annotations

import argparse
import asyncio
import getpass
import sys
from pathlib import Path

# Поддержка запуска как `python scripts/create_user.py` из backend/.
BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.security import hash_password  # noqa: E402
from app.db.session import dispose_engine, get_session_factory  # noqa: E402
from app.repositories.users import UserRepository  # noqa: E402

ALLOWED_ROLES: tuple[str, ...] = ("student", "teacher", "methodist", "admin")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="create_user",
        description="Создать или обновить локального пользователя Praktikum.",
    )
    parser.add_argument(
        "--email",
        required=True,
        help="Email пользователя (нормализуется к lower-case).",
    )
    parser.add_argument(
        "--password",
        default=None,
        help=(
            "Пароль. Если не передан, будет запрошен безопасно через getpass "
            "(когда пароль нужен)."
        ),
    )
    parser.add_argument(
        "--role",
        required=True,
        choices=ALLOWED_ROLES,
        help="Роль пользователя.",
    )
    parser.add_argument(
        "--display-name",
        required=True,
        help="Отображаемое имя пользователя.",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Если пользователь уже существует: обновить роль/имя/активность.",
    )
    parser.add_argument(
        "--reset-password",
        action="store_true",
        help=(
            "Вместе с --force: также заменить пароль "
            "(требует --password или интерактивный ввод)."
        ),
    )
    return parser


def _resolve_password(*, password_arg: str | None, prompt: str) -> str:
    """Возвращает пароль из аргумента или запрашивает через getpass.

    Пароль не печатается и не возвращается в сообщениях об ошибках.
    """
    if password_arg is not None:
        password = password_arg
    else:
        password = getpass.getpass(prompt)
    if not password:
        print("Ошибка: пароль не может быть пустым.", file=sys.stderr)
        raise SystemExit(2)
    return password


async def _run(args: argparse.Namespace) -> int:
    email = str(args.email).strip().lower()
    display_name = str(args.display_name).strip()
    role = str(args.role)
    password_arg: str | None = args.password
    force: bool = bool(args.force)
    reset_password: bool = bool(args.reset_password)

    if not email:
        print("Ошибка: --email не может быть пустым.", file=sys.stderr)
        return 2
    if not display_name:
        print("Ошибка: --display-name не может быть пустым.", file=sys.stderr)
        return 2

    if reset_password and not force:
        print(
            "Ошибка: --reset-password используется только вместе с --force "
            "для существующего пользователя.",
            file=sys.stderr,
        )
        return 2

    session_factory = get_session_factory()
    try:
        async with session_factory() as session:
            repo = UserRepository(session)
            existing = await repo.get_by_email(email)

            if existing is None:
                if reset_password:
                    print(
                        "Предупреждение: --reset-password игнорируется при создании "
                        "нового пользователя (пароль задаётся в любом случае)."
                    )
                password = _resolve_password(
                    password_arg=password_arg,
                    prompt="Пароль нового пользователя: ",
                )
                created = await repo.create(
                    email=email,
                    display_name=display_name,
                    role=role,
                    password_hash=hash_password(password),
                )
                await session.commit()
                print("Пользователь создан.")
                print(f"  id: {created.id}")
                print(f"  email: {created.email}")
                print(f"  display_name: {created.display_name}")
                print(f"  role: {created.role}")
                print(f"  is_active: {created.is_active}")
                return 0

            # Пользователь уже существует.
            if not force:
                print(
                    "Пользователь уже существует: "
                    f"email={existing.email}, id={existing.id}, role={existing.role}. "
                    "Изменения не внесены (используйте --force для обновления).",
                    file=sys.stderr,
                )
                return 1

            changes: list[str] = []
            if existing.display_name != display_name:
                existing.display_name = display_name
                changes.append("display_name")
            if existing.role != role:
                existing.role = role
                changes.append("role")
            if not existing.is_active:
                existing.is_active = True
                changes.append("is_active")

            password_changed = False
            if reset_password:
                password = _resolve_password(
                    password_arg=password_arg,
                    prompt="Новый пароль пользователя: ",
                )
                existing.password_hash = hash_password(password)
                password_changed = True
                changes.append("password")
            elif password_arg is not None:
                # Безопасный дефолт: не менять пароль без явного --reset-password.
                print(
                    "Предупреждение: --password передан без --reset-password, "
                    "пароль НЕ изменён.",
                    file=sys.stderr,
                )

            await session.commit()

            print("Пользователь обновлён (--force).")
            print(f"  id: {existing.id}")
            print(f"  email: {existing.email}")
            print(f"  display_name: {existing.display_name}")
            print(f"  role: {existing.role}")
            print(f"  is_active: {existing.is_active}")
            print(f"  password_changed: {'yes' if password_changed else 'no'}")
            if changes:
                print(f"  changed_fields: {', '.join(changes)}")
            else:
                print("  changed_fields: (нет изменений)")
            return 0
    finally:
        await dispose_engine()


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return asyncio.run(_run(args))


if __name__ == "__main__":
    raise SystemExit(main())
