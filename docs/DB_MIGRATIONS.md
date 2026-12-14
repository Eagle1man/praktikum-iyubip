# Миграции БД (Alembic)

Документ описывает рабочий порядок миграций базы данных в проекте «Практикум».

## Контур

- ORM/миграции: SQLAlchemy 2.x + Alembic.
- Конфигурация Alembic: `backend/alembic.ini`.
- Источник URL БД: `backend/migrations/env.py` (берёт `DATABASE_URL` из `app.config`).
- Текущий рабочий профиль: SQLite (`backend/data/praktikum.db` по умолчанию, если `DATABASE_URL` не задан).

## Бэкап перед миграцией

Перед любой миграцией (особенно перед применением на непустой БД) обязателен консистентный бэкап.

- Как сделать бэкап, проверить целостность и восстановить БД: см. `docs/RUNBOOK_BACKUP_RESTORE.md`.
- Минимум: остановить backend, сделать `.backup`/`VACUUM INTO`, проверить `PRAGMA integrity_check`.
- Бэкап содержит ПДн/учебные данные: хранить локально или на зашифрованном носителе (решение владельца).

## Базовые команды (PowerShell, из корня репозитория)

```powershell
# Применить миграции
cd D:\praktikum-iyubip\backend
..\.venv\Scripts\python.exe -m alembic upgrade head

# Проверить текущую ревизию
..\.venv\Scripts\python.exe -m alembic current

# История
..\.venv\Scripts\python.exe -m alembic history
```

Если используется venv в `backend/.venv`, запускайте Alembic через `backend\.venv\Scripts\python.exe`.

## Создание локального пользователя (пилот)

Для реального пилота пользователь создаётся CLI-утилитой (не через REPL).

```powershell
cd D:\praktikum-iyubip\backend

# создать пользователя (пароль будет запрошен интерактивно через getpass)
.\.venv\Scripts\python.exe -m scripts.create_user `
  --email teacher@example.org `
  --role teacher `
  --display-name "Преподаватель"
```

Поведение:
- если пользователь уже существует — изменений нет, выход с кодом 1 (без `--force`);
- `--force` обновляет роль/имя/активность, но **не** меняет пароль;
- пароль меняется только с явным `--force --reset-password`;
- пароль не печатается и не логируется.

## Правила

- Не применять миграции вслепую.
- Не редактировать применённую ревизию задним числом; для изменения схемы создавать новую ревизию.
- Для SQLite учитывать ограничения `ALTER TABLE`; batch-режим Alembic настраивается в `env.py`.
- После миграции проверить `/api/health`, вход и открытие учебной сессии.
