"""Совместимая точка входа для создания пользователя.

Каноническая реализация находится в ``scripts/create_user.py`` (корень репозитория).
Этот файл оставлен для обратной совместимости с командой
``python scripts/create_user.py`` из каталога ``backend/`` и делегирует выполнение
в канонический скрипт, чтобы не допускать расхождения логики.
"""

from __future__ import annotations

import runpy
from pathlib import Path

ROOT_SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "create_user.py"


def main() -> None:
    if not ROOT_SCRIPT.is_file():
        raise SystemExit(
            f"Ошибка: не найден канонический скрипт: {ROOT_SCRIPT}. "
            "Проверьте целостность репозитория."
        )
    runpy.run_path(str(ROOT_SCRIPT), run_name="__main__")


if __name__ == "__main__":
    main()
