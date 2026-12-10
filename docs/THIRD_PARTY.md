# Сторонние компоненты и лицензии

- **Дата:** 2026-12-10.
- **Область:** прямые зависимости из `frontend/package.json` и `backend/pyproject.toml`.
- **Источник данных:** метаданные установленных пакетов (`node_modules/*/package.json`,
  `importlib.metadata`), а не предположения. Где лицензия не указана — так и написано.
- **Ограничение:** транзитивные зависимости полностью не инвентаризированы, SBOM не
  формировался. Для распространения за пределами вуза нужен полный SBOM.

## Frontend

| Пакет | Версия | Лицензия |
|---|---|---|
| `react` | 18.3.1 | MIT |
| `react-dom` | 18.3.1 | MIT |
| `react-router-dom` | 6.30.6 | MIT |
| `three` | 0.170.0 | MIT |
| `@types/react` | 18.3.32 | MIT |
| `@types/react-dom` | 18.3.7 | MIT |
| `@types/three` | 0.170.0 | MIT |
| `@vitejs/plugin-react` | 4.7.0 | MIT |
| `typescript` | 5.9.3 | Apache-2.0 |
| `vite` | 5.4.21 | MIT |

## Backend

| Пакет | Версия | Лицензия |
|---|---|---|
| `fastapi` | 0.165.0 | MIT |
| `uvicorn` | 0.55.0 | BSD-3-Clause |
| `pydantic` | 2.13.4 | MIT |
| `pydantic-settings` | 2.16.3 | MIT |
| `sqlalchemy` | 2.1.9 | MIT |
| `aiosqlite` | 0.22.1 | MIT License |
| `alembic` | 1.20.1 | MIT |
| `httpx` | 0.28.1 | BSD-3-Clause |
| `python-multipart` | 0.0.34 | Apache-2.0 |
| `pytest` | 9.2.0 | MIT |
| `pytest-asyncio` | 1.5.0 | Apache-2.0 |
| `ruff` | 0.17.6 | MIT |

## Что важно знать

- `three` (3D-просмотр атласа) распространяется по MIT; файл лицензии —
  `frontend/node_modules/three/LICENSE`.
- Контент атласа (иллюстрации) лицензируется отдельно: см. `docs/ATLAS_SOURCES.md`.
- Перед публикацией за пределами учебного контура нужно:
  1) сформировать SBOM (например, `cyclonedx`), 2) проверить транзитивные лицензии,
  3) приложить тексты лицензий для компонентов, требующих этого.
