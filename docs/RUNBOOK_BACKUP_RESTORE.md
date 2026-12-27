# Runbook: резервное копирование и восстановление (SQLite)

Практический runbook для текущего профиля развёртывания Практикум: **SQLite** (LOCAL ONLY).

## 1. Что важно знать

- БД содержит персональные и учебные данные (учётные записи, сессии, сообщения, оценки, аудит). Бэкап = такая же чувствительность, как у самой БД.
- Перед восстановлением и перед любым ручным удалением данных делайте свежий бэкап.
- Для консистентного бэкапа предпочтительно остановить backend. Если остановка невозможна, используйте `sqlite3 .backup` или `VACUUM INTO` (см. ниже).

## 2. Где лежит БД

Источник истины — `backend/app/config.py` (`Settings.database_url`).

- **По умолчанию:** `backend/data/praktikum.db` (формируется как `backend/data/praktikum.db` относительно `backend/`).
- **Переопределение:** переменная `DATABASE_URL` в `.env` (формат `sqlite+aiosqlite:///...`).

Проверка фактического пути (PowerShell, из корня репозитория):

```powershell
# Показать настроенный DATABASE_URL (если задан в .env) или дефолт из config
Select-String -Path .env -Pattern '^DATABASE_URL=' -SimpleMatch
```

Если переменная не задана, используется дефолт `backend/data/praktikum.db`.

## 3. Подготовка

- Убедитесь, что есть место на диске (бэкап сопоставим по размеру с БД; `VACUUM INTO` делает компактную копию).
- Выберите каталог для бэкапов **вне git-репозитория** или в каталоге, который не коммитится. Пример: `D:\backups\praktikum\`.
- Не храните бэкапы в публичных/общих папках.

Создание каталога (пример):

```powershell
New-Item -ItemType Directory -Force -Path D:\backups\praktikum | Out-Null
```

## 4. Создание консистентного бэкапа

### Вариант A (предпочтительный): остановить сервис, затем скопировать

1. Остановите backend (закройте процесс uvicorn / выполните штатный stop-скрипт, если он используется в вашем контуре).
2. Убедитесь, что процесс не запущен:

```powershell
Get-Process -Name python -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "*praktikum*" }
```

3. Скопируйте файл БД (и при наличии — файлы WAL/SHM рядом):

```powershell
$src = "D:\praktikum-iyubip\backend\data\praktikum.db"
$dstDir = "D:\backups\praktikum"
$ts = Get-Date -Format "yyyyMMdd-HHmmss"
$dst = Join-Path $dstDir "praktikum-$ts.db"

Copy-Item -Path $src -Destination $dst -Force

# Если есть WAL/SHM (признак незавершённого checkpoint) — копировать их вместе нельзя как отдельный бэкап;
# лучше использовать вариант B/C после остановки. Для проверки:
Get-ChildItem "D:\praktikum-iyubip\backend\data\praktikum.db*" | Select-Object Name, Length, LastWriteTime
```

> Если рядом с `praktikum.db` есть `praktikum.db-wal` или `praktikum.db-shm`, это значит, что часть данных может быть в WAL. В этом случае используйте вариант B (VACUUM INTO) или вариант C (`.backup`) на остановленном сервисе, либо выполните checkpoint.

### Вариант B: VACUUM INTO (консистентная компактная копия)

Подходит, когда есть Python (есть в проекте). Требует, чтобы файл назначения **не существовал**.

```powershell
$src = "D:\praktikum-iyubip\backend\data\praktikum.db"
$dstDir = "D:\backups\praktikum"
$ts = Get-Date -Format "yyyyMMdd-HHmmss"
$dst = Join-Path $dstDir "praktikum-$ts.db"

python -c "import sqlite3; src=r'$src'; dst=r'$dst'; con=sqlite3.connect(src); con.execute('VACUUM INTO ?', (dst,)); con.close(); print('backup_ok:', dst)"
```

Примечание: выполняйте на остановленном backend или в окно низкой активности. Команда создаёт консистентный снимок.

### Вариант C: sqlite3 CLI `.backup`

Если установлен `sqlite3` в PATH:

```powershell
$src = "D:\praktikum-iyubip\backend\data\praktikum.db"
$dstDir = "D:\backups\praktikum"
$ts = Get-Date -Format "yyyyMMdd-HHmmss"
$dst = Join-Path $dstDir "praktikum-$ts.db"

sqlite3 $src ".backup '$dst'"
```

Проверка наличия sqlite3:

```powershell
Get-Command sqlite3 -ErrorAction SilentlyContinue
```

## 5. Проверка бэкапа

Минимальные проверки после создания:

```powershell
# 1) Файл существует и не пустой
Get-Item $dst | Select-Object FullName, Length, LastWriteTime

# 2) Целостность SQLite
python -c "import sqlite3; con=sqlite3.connect(r'$dst'); cur=con.execute('PRAGMA integrity_check'); print(cur.fetchone()[0]); con.close()"
```

Ожидаемый результат: `ok`.

Дополнительно (контроль числа таблиц/записей, без вывода персональных данных):

```powershell
python -c "import sqlite3; con=sqlite3.connect(r'$dst'); tables=['users','auth_sessions','sessions','session_messages','score_reports','audit_events'];`nfor t in tables:`n    try:`n        n=con.execute(f'SELECT COUNT(*) FROM {t}').fetchone()[0]; print(t, n)`n    except Exception as e:`n        print(t, 'error', e)`ncon.close()"
```

Если команда с многострочной вставкой неудобна в вашей оболочке, сохраните проверку во временный `.py` файл и запустите его.

## 6. Восстановление

> Восстановление перезаписывает текущее состояние БД. Делайте это только осознанно.

1. **Остановите backend** (обязательно).
2. **Сохраните текущий файл БД** на всякий случай (даже если он повреждён):

```powershell
$cur = "D:\praktikum-iyubip\backend\data\praktikum.db"
$ts = Get-Date -Format "yyyyMMdd-HHmmss"
Copy-Item $cur "$cur.before-restore-$ts" -Force
```

3. **Удалите WAL/SHM текущей БД**, если они есть (только после остановки backend):

```powershell
Remove-Item "D:\praktikum-iyubip\backend\data\praktikum.db-wal" -ErrorAction SilentlyContinue
Remove-Item "D:\praktikum-iyubip\backend\data\praktikum.db-shm" -ErrorAction SilentlyContinue
```

4. **Скопируйте бэкап на место рабочей БД**:

```powershell
$backup = "D:\backups\praktikum\praktikum-YYYYMMDD-HHMMSS.db"
$target = "D:\praktikum-iyubip\backend\data\praktikum.db"
Copy-Item -Path $backup -Destination $target -Force
```

5. **Запустите backend** штатным способом.

## 7. Проверка после восстановления

Выполнить по порядку:

1. **Health:**

```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:8000/api/health" -Method Get
```

Ожидаемо: ответ от API без ошибки соединения (статус `ok`/`degraded` в зависимости от конфигурации).

2. **Логин:** открыть frontend (`/login`) и войти тестовой/известной учётной записью. Убедиться, что cookie-сессия создаётся.

3. **Открыть сессию:** открыть список сессий/кейсов и одну учебную сессию (или создать новую) — убедиться, что чтение и запись работают.

4. **Проверка журнала (опционально):** убедиться, что новые события аудита пишутся после восстановления.

Если health или логин не работают — не продолжать эксплуатацию, проверить путь `DATABASE_URL`, права на файл и логи backend.

## 8. Ротация бэкапов

- Предлагаемый кандидат (не утверждено): хранить бэкапы 30 дней, затем удалять по регламенту владельца.
- Минимальная практика: хранить несколько последних дневных бэкапов + минимум один бэкап перед каждой миграцией/ручной операцией.
- Автоматическую ротацию включать только после утверждения владельцем сроков и процедуры.

Пример ручной очистки локальных бэкапов старше 30 дней (выполнять только при утверждённой политике):

```powershell
$backupDir = "D:\backups\praktikum"
Get-ChildItem -Path $backupDir -Filter "praktikum-*.db" |
    Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-30) } |
    Remove-Item -Force
```

## 9. Безопасность бэкапов (ПДн)

- Бэкапы содержат персональные/учебные данные (в т.ч. ФИО/имя отображения, email, содержимое сообщений, оценки, IP/UA в audit/auth_sessions).
- **Хранить только локально** или на **зашифрованном носителе**. Конкретное решение (носитель, шифрование, доступ, ответственный) — принимает владелец.
- Не копировать бэкапы в облако, мессенджеры, почту, публичные репозитории.
- Ограничить доступ к каталогу бэкапов по принципу минимальных прав.
- При передаче на внешний зашифрованный носитель фиксировать факт передачи по внутреннему регламенту владельца.

## 10. Связанные документы

- `RETENTION_POLICY.md` — проект политики хранения (сроки не утверждены, D10 открыт).
- `DB_MIGRATIONS.md` — правила миграций (бэкап перед миграцией обязателен).

## 11. Фактическая проверка (2026-12-27)

Проверено на временной копии БД (SQLite, `python sqlite3`, без затрагивания реальных данных `backend/data/`):

- `VACUUM INTO` создаёт консистентную копию;
- `PRAGMA integrity_check` возвращает `ok` для исходной и восстановленной копии;
- восстановление файловой копией (`Copy-Item`/`shutil.copy2`) сохраняет данные после остановленного процесса.

Не проверялось в этом прогоне (ТРЕБУЕТ ПРОВЕРКИ на стенде/у владельца): штатный stop/start backend на реальном контуре, наличие `sqlite3` CLI в PATH, права на каталог бэкапов, шифрованный носитель/ротация/ответственный (D10, решение владельца).