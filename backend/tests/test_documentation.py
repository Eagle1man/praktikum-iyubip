from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.services import documentation_store
from app.services.documentation_store import DocumentationContentError, load_documentation


@pytest.fixture(autouse=True)
def _clear_documentation_cache() -> Iterator[None]:
    # Изолируем тесты друг от друга: загрузчик кэширует результат, а тесты подменяют DATA_DIR.
    documentation_store.clear_documentation_cache()
    yield
    documentation_store.clear_documentation_cache()


def _valid_overview() -> dict[str, object]:
    return {
        "schema_version": 1,
        "meta": {
            "title": "Автоматизация медицинской документации",
            "subtitle": "Учебный обзор для студентов",
            "disclaimer": "Учебный материал. Не медицинское изделие. ТРЕБУЕТ ПРОВЕРКИ.",
            "source_note": "Собрано по открытым шаблонам; не является источником нормы.",
            "requires_verification": True,
        },
        "classes": [
            {
                "id": "A",
                "title": "Шаблонные события",
                "summary": "Повторяемые поля.",
                "automation": "Высокая",
                "examples": ["003/у"],
            },
            {
                "id": "B",
                "title": "Интерпретационные",
                "summary": "Нужен контекст.",
                "automation": "Средняя",
                "examples": ["Протокол"],
            },
            {
                "id": "C",
                "title": "Журналы/реестры",
                "summary": "Агрегация.",
                "automation": "Средняя",
                "examples": ["Журнал"],
            },
        ],
        "layers": [
            {
                "n": n,
                "title": f"Слой {n}",
                "summary": f"Описание слоя {n}",
                "points": [f"Пункт {n}.1"],
                "requires_verification": True,
            }
            for n in range(1, 6)
        ],
        "code_vs_model": [
            {
                "task": "Маршрутизация по типу формы",
                "decision": "code",
                "decision_label": "Код",
                "reason": "Детерминированное правило.",
                "detail": "Справочник форм.",
            },
            {
                "task": "Извлечение жалоб из речи",
                "decision": "model",
                "decision_label": "Модель",
                "reason": "Неструктурированный текст.",
                "detail": "ASR + LLM.",
            },
            {
                "task": "Черновик протокола",
                "decision": "hybrid",
                "decision_label": "Гибрид",
                "reason": "Нужны и правила, и модель.",
                "detail": "Шаблон + проверка.",
            },
        ],
        "stack": [
            {
                "name": "Whisper",
                "category": "ASR",
                "size": "small",
                "role": "Распознавание речи",
                "note": "Кандидат для локального контура.",
                "license_status": "ТРЕБУЕТ ПРОВЕРКИ",
                "tier": "минимум",
                "connected": False,
            },
            {
                "name": "Silero VAD",
                "category": "VAD",
                "size": "tiny",
                "role": "Сегментация речи",
                "note": "Кандидат.",
                "license_status": "ТРЕБУЕТ ПРОВЕРКИ",
                "tier": "стандарт",
                "connected": False,
            },
        ],
        "profiles": [
            {
                "id": "minimum",
                "title": "Минимум",
                "hardware": "CPU",
                "works": ["Шаблоны"],
                "audience": "Учебный класс",
            },
            {
                "id": "standard",
                "title": "Стандарт",
                "hardware": "1 GPU",
                "works": ["ASR"],
                "audience": "Пилот",
            },
            {
                "id": "extended",
                "title": "Расширенный",
                "hardware": "Server",
                "works": ["Пайплайн"],
                "audience": "Интеграция",
            },
        ],
        "priorities": [
            {"rank": i, "document": f"Документ {i}", "reason": f"Причина {i}"}
            for i in range(1, 11)
        ],
        "roadmap": [
            {
                "stage": f"Этап {i}",
                "title": f"Название {i}",
                "items": [f"Шаг {i}.1"],
                "requires_verification": True,
            }
            for i in range(1, 6)
        ],
        "roles": [
            {
                "id": role_id,
                "role": role_name,
                "points": [f"Действие для {role_name}"],
            }
            for role_id, role_name in [
                ("therapist", "Терапевт"),
                ("surgeon", "Хирург"),
                ("nurse", "Медсестра"),
                ("admin", "Администратор"),
                ("methodist", "Методист"),
            ]
        ],
        "risks": [
            {
                "risk": f"Риск {i}",
                "essence": f"Суть {i}",
                "mitigation": f"Мера {i}",
            }
            for i in range(1, 6)
        ],
        "metrics": {
            "source_claims": [
                {
                    "label": f"Метрика {i}",
                    "value": f"Значение {i}",
                    "note": "Данные по открытым источникам; ТРЕБУЕТ ПРОВЕРКИ.",
                }
                for i in range(1, 5)
            ],
            "recommended": [f"Рекомендованная метрика {i}" for i in range(1, 6)],
        },
        "faq": [
            {"question": f"Вопрос {i}?", "answer": f"Ответ {i}."} for i in range(1, 6)
        ],
        "pipeline": {
            "label": "Пример учебного пайплайна",
            "note": "Учебный пример. Все значения вымышлены; ТРЕБУЕТ ПРОВЕРКИ.",
            "record": [
                {"name": f"Поле {i}", "value": f"Значение {i}"} for i in range(1, 6)
            ],
            "forms": [
                {
                    "code": code,
                    "title": title,
                    "fields": ["Поле 1", "Поле 2"],
                    "note": "Черновик, не утверждён.",
                }
                for code, title in [
                    ("112/у", "История болезни"),
                    ("156/у-93", "Карта наблюдения"),
                    ("064/у", "Протокол операции"),
                    ("журнал МИБП", "Журнал учёта МИБП"),
                    ("форма № 5", "Сведения о профилактических прививках"),
                ]
            ],
        },
    }


def _valid_form(form_id: str, code: str = "003/у") -> dict[str, object]:
    return {
        "id": form_id,
        "code": code,
        "title": f"Форма {form_id}",
        "setting": "inpatient",
        "document_class": "A",
        "summary": "Учебная форма для проверки структуры.",
        "automation": ["ASR", "Шаблон"],
        "residual_human_work": ["Проверка врачом"],
        "sections": [
            {
                "title": "Основные поля",
                "fields": [
                    {
                        "field": "Жалобы",
                        "source": "Слова пациента",
                        "technique": "ASR + извлечение",
                        "human_role": "Подтверждение врачом",
                    }
                ],
            }
        ],
        "requires_verification": True,
        "source_note": "Учебный шаблон; ТРЕБУЕТ ПРОВЕРКИ перед применением.",
    }


def _write_content(
    root: Path,
    *,
    overview: dict[str, object] | None = None,
    form_files: dict[str, list[dict[str, object]]] | None = None,
) -> Path:
    data_dir = root / "documentation"
    forms_dir = data_dir / "forms"
    forms_dir.mkdir(parents=True)
    (data_dir / "principles.json").write_text(
        json.dumps(overview or _valid_overview(), ensure_ascii=False),
        encoding="utf-8",
    )
    files = form_files if form_files is not None else {"inpatient.json": [_valid_form("form-001")]}
    for name, payload in files.items():
        (forms_dir / name).write_text(
            json.dumps(payload, ensure_ascii=False),
            encoding="utf-8",
        )
    return data_dir


@pytest.fixture()
def content_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    data_dir = _write_content(tmp_path)
    monkeypatch.setattr(documentation_store, "DATA_DIR", data_dir)
    documentation_store.clear_documentation_cache()
    yield data_dir
    documentation_store.clear_documentation_cache()


def test_documentation_endpoint_returns_payload_without_auth(
    client: TestClient, content_dir: Path
) -> None:
    _ = content_dir
    response = client.get("/api/documentation")

    assert response.status_code == 200
    payload = response.json()
    assert set(payload.keys()) == {"overview", "forms"}
    assert payload["overview"]["schema_version"] == 1
    assert payload["overview"]["meta"]["requires_verification"] is True
    assert len(payload["forms"]) == 1
    assert payload["forms"][0]["id"] == "form-001"


def test_documentation_forms_preserve_file_and_item_order(
    client: TestClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    data_dir = _write_content(
        tmp_path,
        form_files={
            "b.json": [_valid_form("form-b1"), _valid_form("form-b2", "003/у-б")],
            "a.json": [_valid_form("form-a1", "025/у")],
        },
    )
    monkeypatch.setattr(documentation_store, "DATA_DIR", data_dir)
    documentation_store.clear_documentation_cache()

    response = client.get("/api/documentation")

    assert response.status_code == 200
    ids = [item["id"] for item in response.json()["forms"]]
    assert ids == ["form-a1", "form-b1", "form-b2"]


def test_load_documentation_rejects_duplicate_form_ids(tmp_path: Path) -> None:
    data_dir = _write_content(
        tmp_path,
        form_files={
            "one.json": [_valid_form("dup-form")],
            "two.json": [_valid_form("dup-form", "025/у")],
        },
    )

    with pytest.raises(DocumentationContentError, match="Дублирующийся id формы"):
        load_documentation(data_dir=str(data_dir))


@pytest.mark.parametrize(
    ("mutate", "message"),
    [
        (lambda f: f.__setitem__("setting", "space"), "setting"),
        (lambda f: f.__setitem__("document_class", "D"), "document_class"),
        (lambda f: f.__setitem__("requires_verification", False), "requires_verification"),
        (lambda f: f.__setitem__("id", "Bad_ID"), "id формы"),
    ],
)
def test_load_documentation_rejects_invalid_form(
    tmp_path: Path,
    mutate: object,
    message: str,
) -> None:
    form = _valid_form("form-001")
    assert callable(mutate)
    mutate(form)  # type: ignore[operator]
    data_dir = _write_content(tmp_path, form_files={"inpatient.json": [form]})

    with pytest.raises(DocumentationContentError, match=message):
        load_documentation(data_dir=str(data_dir))


def test_load_documentation_rejects_connected_stack_candidate(tmp_path: Path) -> None:
    overview = _valid_overview()
    overview["stack"][0]["connected"] = True  # type: ignore[index]
    data_dir = _write_content(tmp_path, overview=overview)

    with pytest.raises(DocumentationContentError, match="connected"):
        load_documentation(data_dir=str(data_dir))


def test_load_documentation_rejects_source_claim_without_verification_note(
    tmp_path: Path,
) -> None:
    overview = _valid_overview()
    overview["metrics"]["source_claims"][0]["note"] = "Без маркера проверки"  # type: ignore[index]
    data_dir = _write_content(tmp_path, overview=overview)

    with pytest.raises(DocumentationContentError, match="source_claims"):
        load_documentation(data_dir=str(data_dir))


def test_load_documentation_rejects_wrong_priorities_count(tmp_path: Path) -> None:
    overview = _valid_overview()
    overview["priorities"] = overview["priorities"][:9]  # type: ignore[index,assignment]
    data_dir = _write_content(tmp_path, overview=overview)

    with pytest.raises(DocumentationContentError, match="priorities"):
        load_documentation(data_dir=str(data_dir))


def test_load_documentation_rejects_wrong_layer_numbers(tmp_path: Path) -> None:
    overview = _valid_overview()
    overview["layers"][0]["n"] = 99  # type: ignore[index]
    data_dir = _write_content(tmp_path, overview=overview)

    with pytest.raises(DocumentationContentError, match="layers"):
        load_documentation(data_dir=str(data_dir))


def test_load_documentation_rejects_invalid_code_vs_model_label(tmp_path: Path) -> None:
    overview = _valid_overview()
    overview["code_vs_model"][0]["decision_label"] = "Code"  # type: ignore[index]
    data_dir = _write_content(tmp_path, overview=overview)

    with pytest.raises(DocumentationContentError, match="decision_label"):
        load_documentation(data_dir=str(data_dir))


def test_load_documentation_rejects_missing_disclaimer_marker(tmp_path: Path) -> None:
    overview = _valid_overview()
    overview["meta"]["disclaimer"] = "Учебный материал. Не медицинское изделие."  # type: ignore[index]
    data_dir = _write_content(tmp_path, overview=overview)

    with pytest.raises(DocumentationContentError, match="disclaimer"):
        load_documentation(data_dir=str(data_dir))


def test_documentation_endpoint_returns_500_on_broken_content(
    client: TestClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    data_dir = _write_content(tmp_path)
    # Ломаем контракт после записи: endpoint должен отдать безопасную 500 без деталей.
    broken = _valid_overview()
    broken["pipeline"]["note"] = "Без маркера"  # type: ignore[index]
    (data_dir / "principles.json").write_text(
        json.dumps(broken, ensure_ascii=False),
        encoding="utf-8",
    )
    monkeypatch.setattr(documentation_store, "DATA_DIR", data_dir)
    documentation_store.clear_documentation_cache()

    response = client.get("/api/documentation")

    assert response.status_code == 500
    assert response.json() == {
        "detail": "Учебный контент модуля документации не прошёл проверку."
    }


def test_documentation_endpoint_hides_internal_details(
    client: TestClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    data_dir = tmp_path / "documentation"
    (data_dir / "forms").mkdir(parents=True)
    (data_dir / "principles.json").write_text("{broken", encoding="utf-8")
    monkeypatch.setattr(documentation_store, "DATA_DIR", data_dir)
    documentation_store.clear_documentation_cache()

    response = client.get("/api/documentation")

    assert response.status_code == 500
    detail = response.json()["detail"]
    assert "principles.json" not in detail
    assert "Некорректный JSON" not in detail


def test_create_app_does_not_read_documentation_content(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Контент читается лениво по запросу, иначе сломанный/отсутствующий модуль
    # документации заблокировал бы старт всего приложения.
    broken_dir = tmp_path / "documentation"
    broken_dir.mkdir()
    (broken_dir / "principles.json").write_text("{broken", encoding="utf-8")
    (broken_dir / "forms").mkdir()
    monkeypatch.setattr(documentation_store, "DATA_DIR", broken_dir)
    documentation_store.clear_documentation_cache()

    test_client = TestClient(create_app())

    health = test_client.get("/api/health")
    assert health.status_code == 200


def test_load_documentation_accepts_utf8_bom(tmp_path: Path) -> None:
    # Windows-редактор может сохранить UTF-8 с BOM; это не меняет смысл контента,
    # поэтому загрузчик принимает такой файл вместо неочевидной ошибки JSON.
    data_dir = tmp_path / "documentation"
    forms_dir = data_dir / "forms"
    forms_dir.mkdir(parents=True)
    (data_dir / "principles.json").write_text(
        json.dumps(_valid_overview(), ensure_ascii=False),
        encoding="utf-8-sig",
    )
    (forms_dir / "inpatient.json").write_text(
        json.dumps([_valid_form("form-001")], ensure_ascii=False),
        encoding="utf-8-sig",
    )

    payload = load_documentation(data_dir=str(data_dir))

    assert payload.forms[0].id == "form-001"


def test_load_documentation_rejects_empty_forms_catalog(tmp_path: Path) -> None:
    data_dir = _write_content(tmp_path, form_files={})

    with pytest.raises(DocumentationContentError, match="не найдено ни одной формы"):
        load_documentation(data_dir=str(data_dir))


def test_load_documentation_ignores_non_json_files_in_forms_dir(tmp_path: Path) -> None:
    data_dir = _write_content(tmp_path, form_files={"inpatient.json": [_valid_form("form-001")]})
    (data_dir / "forms" / "README.txt").write_text("не форма", encoding="utf-8")

    payload = load_documentation(data_dir=str(data_dir))

    assert [form.id for form in payload.forms] == ["form-001"]


def test_load_documentation_rejects_non_utf8_file(tmp_path: Path) -> None:
    data_dir = _write_content(tmp_path)
    (data_dir / "principles.json").write_bytes(b"\xff\xfe\x00\x00")

    with pytest.raises(DocumentationContentError, match="должен быть в UTF-8"):
        load_documentation(data_dir=str(data_dir))


def test_load_documentation_rejects_mismatched_decision_label(tmp_path: Path) -> None:
    overview = _valid_overview()
    overview["code_vs_model"][0]["decision"] = "code"  # type: ignore[index]
    overview["code_vs_model"][0]["decision_label"] = "Модель"  # type: ignore[index]
    data_dir = _write_content(tmp_path, overview=overview)

    with pytest.raises(DocumentationContentError, match="decision_label"):
        load_documentation(data_dir=str(data_dir))


def test_load_documentation_rejects_wrong_pipeline_forms(tmp_path: Path) -> None:
    overview = _valid_overview()
    overview["pipeline"]["forms"][0]["code"] = "999/у"  # type: ignore[index]
    data_dir = _write_content(tmp_path, overview=overview)

    with pytest.raises(DocumentationContentError, match="pipeline.forms"):
        load_documentation(data_dir=str(data_dir))
