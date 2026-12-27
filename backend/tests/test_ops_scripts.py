from __future__ import annotations

import os
import subprocess
import sys
import tempfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
ROOT_SCRIPT = REPO_ROOT / "scripts" / "create_user.py"
BACKEND_WRAPPER = REPO_ROOT / "backend" / "scripts" / "create_user.py"


def _run_create_user(
    args: list[str],
    *,
    cwd: Path,
    db_path: Path,
    script: Path = ROOT_SCRIPT,
) -> subprocess.CompletedProcess[str]:
    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite+aiosqlite:///{db_path.as_posix()}"
    # Keep output stable and avoid leaking local .env surprises into the test.
    env.pop("ENV_FILE", None)
    return subprocess.run(
        [sys.executable, str(script), *args],
        cwd=str(cwd),
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
    )


def _base_args(*, email: str = "user@example.org", password: str = "StrongPass123!") -> list[str]:
    return [
        "--email",
        email,
        "--name",
        "Test User",
        "--role",
        "student",
        "--password",
        password,
    ]


def test_create_user_creates_user_in_temp_db(tmp_path: Path) -> None:
    db_path = tmp_path / "praktikum.db"
    result = _run_create_user(_base_args(), cwd=REPO_ROOT, db_path=db_path)

    assert result.returncode == 0, result.stdout + "\n" + result.stderr
    assert "Пользователь создан." in result.stdout
    assert "email: user@example.org" in result.stdout
    assert "role: student" in result.stdout
    assert "StrongPass123!" not in result.stdout
    assert "StrongPass123!" not in result.stderr
    assert "password_hash" not in result.stdout.lower()


def test_create_user_duplicate_without_force_fails(tmp_path: Path) -> None:
    db_path = tmp_path / "praktikum.db"
    first = _run_create_user(_base_args(), cwd=REPO_ROOT, db_path=db_path)
    assert first.returncode == 0, first.stdout + "\n" + first.stderr

    second = _run_create_user(_base_args(), cwd=REPO_ROOT, db_path=db_path)
    assert second.returncode == 1
    assert "уже существует" in (second.stdout + second.stderr)
    assert "StrongPass123!" not in second.stdout
    assert "StrongPass123!" not in second.stderr


def test_create_user_force_update_without_password_reset(tmp_path: Path) -> None:
    db_path = tmp_path / "praktikum.db"
    first = _run_create_user(_base_args(), cwd=REPO_ROOT, db_path=db_path)
    assert first.returncode == 0, first.stdout + "\n" + first.stderr

    updated = _run_create_user(
        [
            "--email",
            "user@example.org",
            "--name",
            "Updated Name",
            "--role",
            "teacher",
            "--password",
            "NewPass123!",
            "--force",
        ],
        cwd=REPO_ROOT,
        db_path=db_path,
    )

    assert updated.returncode == 0, updated.stdout + "\n" + updated.stderr
    assert "Пользователь обновлён (--force)." in updated.stdout
    assert "display_name: Updated Name" in updated.stdout
    assert "role: teacher" in updated.stdout
    assert "password_changed: no" in updated.stdout
    assert "пароль НЕ изменён" in (updated.stdout + updated.stderr)
    assert "NewPass123!" not in updated.stdout
    assert "NewPass123!" not in updated.stderr


def test_create_user_force_reset_password(tmp_path: Path) -> None:
    db_path = tmp_path / "praktikum.db"
    first = _run_create_user(_base_args(), cwd=REPO_ROOT, db_path=db_path)
    assert first.returncode == 0, first.stdout + "\n" + first.stderr

    updated = _run_create_user(
        [
            "--email",
            "user@example.org",
            "--name",
            "Test User",
            "--role",
            "student",
            "--password",
            "NewPass123!",
            "--force",
            "--reset-password",
        ],
        cwd=REPO_ROOT,
        db_path=db_path,
    )

    assert updated.returncode == 0, updated.stdout + "\n" + updated.stderr
    assert "password_changed: yes" in updated.stdout
    assert "NewPass123!" not in updated.stdout
    assert "NewPass123!" not in updated.stderr


def test_create_user_rejects_invalid_email(tmp_path: Path) -> None:
    db_path = tmp_path / "praktikum.db"
    result = _run_create_user(
        _base_args(email="not-an-email"),
        cwd=REPO_ROOT,
        db_path=db_path,
    )
    assert result.returncode == 2
    assert "email" in (result.stdout + result.stderr).lower()


def test_create_user_rejects_short_password(tmp_path: Path) -> None:
    db_path = tmp_path / "praktikum.db"
    result = _run_create_user(
        _base_args(password="short"),
        cwd=REPO_ROOT,
        db_path=db_path,
    )
    assert result.returncode == 2
    assert "пароль" in (result.stdout + result.stderr).lower()
    assert "short" not in result.stdout


def test_create_user_rejects_reset_password_without_force(tmp_path: Path) -> None:
    db_path = tmp_path / "praktikum.db"
    result = _run_create_user(
        [
            "--email",
            "user@example.org",
            "--name",
            "Test User",
            "--role",
            "student",
            "--password",
            "StrongPass123!",
            "--reset-password",
        ],
        cwd=REPO_ROOT,
        db_path=db_path,
    )
    assert result.returncode == 2
    assert "--reset-password" in (result.stdout + result.stderr)


def test_create_user_rejects_invalid_role(tmp_path: Path) -> None:
    db_path = tmp_path / "praktikum.db"
    result = _run_create_user(
        [
            "--email",
            "user@example.org",
            "--name",
            "Test User",
            "--role",
            "owner",
            "--password",
            "StrongPass123!",
        ],
        cwd=REPO_ROOT,
        db_path=db_path,
    )
    assert result.returncode != 0
    combined = result.stdout + result.stderr
    assert "owner" in combined or "роль" in combined.lower() or "invalid choice" in combined.lower()


def test_backend_wrapper_delegates_to_canonical_script(tmp_path: Path) -> None:
    db_path = tmp_path / "praktikum.db"
    result = _run_create_user(
        _base_args(email="wrapper@example.org"),
        cwd=REPO_ROOT / "backend",
        db_path=db_path,
        script=BACKEND_WRAPPER,
    )

    assert result.returncode == 0, result.stdout + "\n" + result.stderr
    assert "Пользователь создан." in result.stdout
    assert "email: wrapper@example.org" in result.stdout
    assert "StrongPass123!" not in result.stdout


def test_create_user_works_from_arbitrary_working_directory(tmp_path: Path) -> None:
    db_path = tmp_path / "praktikum.db"
    # Run from a directory outside the repo to prove path resolution is not cwd-dependent.
    outside_cwd = Path(tempfile.gettempdir())
    result = _run_create_user(_base_args(email="cwd@example.org"), cwd=outside_cwd, db_path=db_path)

    assert result.returncode == 0, result.stdout + "\n" + result.stderr
    assert "email: cwd@example.org" in result.stdout
