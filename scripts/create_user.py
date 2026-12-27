r"""CLI-скрипт создания/обновления локального пользователя Практикума.

Зачем отдельный скрипт, а не "создать руками в БД":
- пароль хешируется тем же алгоритмом, что и приложение (scrypt из core.security);
- не нужно держать открытый SQL-доступ к рабочей БД;
- один и тот же сценарий работает на локальной машине и на стенде.

Запуск (из корня репозитория):
    backend\.venv\Scripts\python.exe scripts/create_user.py ^
        --email user@example.org --name "Имя Фамилия" --role student --password "..."

Пароль передаётся через --password или запрашивается интерактивно (getpass).
Скрипт не печатает пароль и хеш.
"""

from __future__ import annotations

import argparse
import asyncio
import getpass
import re
import sys
from pathlib import Path

# Скрипт может запускаться из любой директории: путь к backend вычисляется
# относительно расположения файла, а не текущего рабочего каталога.
SCRIPT_PATH = Path(__file__).resolve()
REPO_ROOT = SCRIPT_PATH.parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.security import hash_password  # noqa: E402
from app.db.session import dispose_engine, get_session_factory, init_db  # noqa: E402
from app.repositories.users import UserRepository  # noqa: E402

ALLOWED_ROLES: tuple[str, ...] = ("student", "teacher", "methodist", "admin")
# Простая проверка формата email: достаточно для CLI-валидации, не RFC 5322.
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="create_user",
        description="Создать или обновить локального пользователя Практикума.",
    )
    parser.add_argument(
        "--email",
        required=True,
        help="Email пользователя (нормализуется к lower-case).",
    )
    parser.add_argument(
        "--name",
        "--display-name",
        dest="display_name",
        required=True,
        help="Отображаемое имя пользователя.",
    )
    parser.add_argument(
        "--role",
        required=True,
        choices=ALLOWED_ROLES,
        help="Роль пользователя.",
    )
    parser.add_argument(
        "--password",
        default=None,
        help=(
            "Пароль. Если не передан, будет запрошен интерактивно через getpass "
            "(когда пароль нужен)."
        ),
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Если пользователь уже существует: обновить имя/роль/активность.",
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


def _validate_email(email: str) -> str | None:
    if not email:
        return "Ошибка: --email не может быть пустым."
    if len(email) > 320:
        return "Ошибка: --email слишком длинный (максимум 320 символов)."
    if not _EMAIL_RE.match(email):
        return "Ошибка: --email имеет недопустимый формат."
    return None


def _validate_password(password: str) -> str | None:
    if not password:
        return "Ошибка: пароль не может быть пустым."
    if len(password) < 8:
        return "Ошибка: пароль должен содержать не менее 8 символов."
    if len(password) > 256:
        return "Ошибка: пароль слишком длинный (максимум 256 символов)."
    return None


def _resolve_password(*, password_arg: str | None, prompt: str) -> str:
    """Возвращает пароль из аргумента или запрашивает через getpass.

    Пароль не печатается и не возвращается в сообщениях об ошибках.
    """
    if password_arg is not None:
        password = password_arg
    else:
        try:
            password = getpass.getpass(prompt)
        except (EOFError, KeyboardInterrupt):
            print("Ошибка: пароль не введён (нет интерактивного ввода).", file=sys.stderr)
            raise SystemExit(2) from None
    error = _validate_password(password)
    if error:
        print(error, file=sys.stderr)
        raise SystemExit(2)
    return password


async def _run(args: argparse.Namespace) -> int:
    email = str(args.email).strip().lower()
    display_name = str(args.display_name).strip()
    role = str(args.role).strip().lower()
    password_arg: str | None = args.password
    force: bool = bool(args.force)
    reset_password: bool = bool(args.reset_password)

    email_error = _validate_email(email)
    if email_error:
        print(email_error, file=sys.stderr)
        return 2
    if not display_name:
        print("Ошибка: --name/--display-name не может быть пустым.", file=sys.stderr)
        return 2
    if len(display_name) > 200:
        print(
            "Ошибка: --name/--display-name слишком длинный (максимум 200 символов).",
            file=sys.stderr,
        )
        return 2
    if role not in ALLOWED_ROLES:
        print(
            f"Ошибка: недопустимая роль '{args.role}'. "
            f"Допустимые значения: {', '.join(ALLOWED_ROLES)}.",
            file=sys.stderr,
        )
        return 2
    if reset_password and not force:
        print(
            "Ошибка: --reset-password используется только вместе с --force "
            "для существующего пользователя.",
            file=sys.stderr,
        )
        return 2
    if password_arg is not None:
        password_error = _validate_password(password_arg)
        if password_error:
            print(password_error, file=sys.stderr)
            return 2

    # init_db() создаёт отсутствующие таблицы, чтобы скрипт был самодостаточным.
    await init_db()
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
    try:
        return asyncio.run(_run(args))
    except KeyboardInterrupt:
        print("Прервано пользователем.", file=sys.stderr)
        return 130


if __name__ == "__main__":
    raise SystemExit(main())
