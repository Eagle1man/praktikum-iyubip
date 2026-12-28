from __future__ import annotations

import io
import json
import zipfile

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db.models import AuditEventRow
from app.db.session import get_session_factory


def _make_docx(text_lines: list[str]) -> bytes:
    """Собирает минимальный DOCX (word/document.xml) для теста парсера."""
    paragraphs = []
    for line in text_lines:
        escaped = (
            line.replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace('"', "&quot;")
            .replace("'", "&apos;")
        )
        paragraphs.append(f'<w:p><w:r><w:t xml:space="preserve">{escaped}</w:t></w:r></w:p>')
    body = "".join(paragraphs)
    document_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"<w:body>{body}</w:body></w:document>"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(
            "[Content_Types].xml",
            """<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml"
    ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>""",
        )
        zf.writestr(
            "_rels/.rels",
            """<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1"
    Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument"
    Target="word/document.xml"/>
</Relationships>""",
        )
        zf.writestr("word/document.xml", document_xml)
    return buf.getvalue()


def _valid_record() -> dict[str, str]:
    return {
        "event_date": "2026-01-15",
        "patient_label": "Учебный пациент-01",
        "age": "7 лет",
        "sex": "женский",
        "event_type": "Профилактическая прививка",
        "vaccine_name": "Учебный препарат А",
        "series": "АБ-001",
        "dose": "0,5 мл",
        "specialist": "Медсестра учебного кабинета",
    }


def _create_payload(*, title: str = "") -> dict[str, object]:
    return {
        "title": title,
        "record": _valid_record(),
        "source_kind": "manual",
        "source_filename": None,
        "source_text": None,
    }


def _review_all_forms(forms: list[dict[str, object]]) -> list[dict[str, object]]:
    updated: list[dict[str, object]] = []
    for form in forms:
        fields_out = []
        for field in form["fields"]:  # type: ignore[index]
            f = dict(field)  # type: ignore[arg-type]
            # Подтверждаем все поля, требующие проверки, и пустые.
            if f.get("status") == "requires_verification" or not str(f.get("value", "")).strip():
                f["human_checked"] = True
                if not str(f.get("value", "")).strip() and not str(f.get("comment", "")).strip():
                    f["comment"] = "Подтверждено специалистом (учебно)."
            fields_out.append(
                {
                    "key": f["key"],
                    "value": f["value"],
                    "human_checked": f["human_checked"],
                    "comment": f["comment"],
                }
            )
        updated.append({"id": form["id"], "reviewed": True, "fields": fields_out})  # type: ignore[index]
    return updated


def test_create_requires_auth(client: TestClient) -> None:
    response = client.post("/api/documents/sets", json=_create_payload())
    assert response.status_code == 401


def test_parse_requires_auth(client: TestClient) -> None:
    response = client.post(
        "/api/documents/parse",
        files={"file": ("note.txt", b"test", "text/plain")},
    )
    assert response.status_code == 401


def test_generate_rules_builds_five_forms_in_order() -> None:
    from app.services.document_rules import build_draft_forms, load_document_rules

    rules = load_document_rules()
    forms = build_draft_forms(_valid_record(), rules=rules)
    assert [f["id"] for f in forms] == ["112-u", "156-u-93", "064-u", "journal-mibp", "form-5"]
    assert [f["code"] for f in forms] == ["112/у", "156/у-93", "064/у", "журнал МИБП", "форма № 5"]
    assert all(f["reviewed"] is False for f in forms)
    for form in forms:
        for field in form["fields"]:  # type: ignore[index]
            assert field["human_checked"] is False
            assert field["comment"] == ""


def test_generate_transforms_and_fixed_and_empty() -> None:
    from app.services.document_rules import build_draft_forms, load_document_rules

    rules = load_document_rules()
    forms = build_draft_forms(_valid_record(), rules=rules)
    by_id = {f["id"]: f for f in forms}

    # date_ru
    f112 = {f["key"]: f for f in by_id["112-u"]["fields"]}  # type: ignore[index]
    assert f112["event_date"]["value"] == "15.01.2026"
    assert f112["event_date"]["status"] == "filled"
    assert "Дата события" in f112["event_date"]["source_note"]
    assert "преобразование автоматическое" in f112["event_date"]["source_note"]

    # fixed requires_verification
    assert f112["status"]["value"] == "Выполнено (учебная запись; проверить)"
    assert f112["status"]["status"] == "requires_verification"
    assert "ТРЕБУЕТ ПРОВЕРКИ" in f112["status"]["source_note"]

    # join_series_dose
    f064 = {f["key"]: f for f in by_id["064-u"]["fields"]}  # type: ignore[index]
    assert f064["series_dose"]["value"] == "АБ-001 / 0,5 мл"
    assert f064["series_dose"]["status"] == "filled"
    assert "Серия / партия (учебно)" in f064["series_dose"]["source_note"]

    # year_ru
    f5 = {f["key"]: f for f in by_id["form-5"]["fields"]}  # type: ignore[index]
    assert f5["period"]["value"] == "2026 г."
    assert f5["period"]["status"] == "filled"

    # fixed requires_verification on form-5
    assert f5["count"]["status"] == "requires_verification"
    assert "ТРЕБУЕТ ПРОВЕРКИ" in f5["count"]["source_note"]

    # empty source -> requires_verification
    f156 = {f["key"]: f for f in by_id["156-u-93"]["fields"]}  # type: ignore[index]
    assert f156["reaction"]["value"] == ""
    assert f156["reaction"]["status"] == "requires_verification"
    assert (
        f156["reaction"]["source_note"] == "Не указано в записи — заполняет и проверяет специалист"
    )


def test_generate_empty_join_requires_verification() -> None:
    from app.services.document_rules import build_draft_forms, load_document_rules

    record = _valid_record()
    record["series"] = ""
    record["dose"] = ""
    rules = load_document_rules()
    forms = build_draft_forms(record, rules=rules)
    by_id = {f["id"]: f for f in forms}
    f064 = {f["key"]: f for f in by_id["064-u"]["fields"]}  # type: ignore[index]
    assert f064["series_dose"]["value"] == ""
    assert f064["series_dose"]["status"] == "requires_verification"
    assert (
        f064["series_dose"]["source_note"]
        == "Не указано в записи — заполняет и проверяет специалист"
    )


def test_record_validation_rejects_bad_inputs(student_client: TestClient) -> None:
    bad = _create_payload()
    bad_record = dict(_valid_record())
    bad_record["event_type"] = "Непонятно"
    bad["record"] = bad_record
    r = student_client.post("/api/documents/sets", json=bad)
    assert r.status_code == 422

    bad2 = _create_payload()
    bad_record2 = dict(_valid_record())
    bad_record2["event_date"] = "31.02.2026"
    bad2["record"] = bad_record2
    r2 = student_client.post("/api/documents/sets", json=bad2)
    assert r2.status_code == 422

    bad3 = _create_payload()
    bad_record3 = dict(_valid_record())
    bad_record3["extra"] = "x"  # type: ignore[index]
    bad3["record"] = bad_record3
    r3 = student_client.post("/api/documents/sets", json=bad3)
    assert r3.status_code == 422

    bad4 = _create_payload()
    bad_record4 = dict(_valid_record())
    bad_record4["patient_label"] = ""
    bad4["record"] = bad_record4
    r4 = student_client.post("/api/documents/sets", json=bad4)
    assert r4.status_code == 422


def test_parse_txt_extracts_fields(student_client: TestClient) -> None:
    text = (
        "Дата: 15.01.2026\n"
        "Пациент: Учебный пациент-01\n"
        "Возраст: 7 лет\n"
        "Пол: женский\n"
        "Событие: профилактическая прививка\n"
        "Препарат: Учебный препарат А\n"
        "Серия: АБ-001\n"
        "Доза: 0,5 мл\n"
        "Специалист: Медсестра учебного кабинета\n"
    ).encode()
    r = student_client.post(
        "/api/documents/parse", files={"file": ("note.txt", text, "text/plain")}
    )
    assert r.status_code == 200
    data = r.json()
    assert data["extension"] == "txt"
    assert data["suggested"]["event_date"] == "2026-01-15"
    assert data["suggested"]["patient_label"] == "Учебный пациент-01"
    assert data["suggested"]["sex"] == "женский"
    assert data["suggested"]["vaccine_name"] == "Учебный препарат А"
    assert data["suggested"]["series"] == "АБ-001"
    assert data["suggested"]["dose"] == "0,5 мл"
    assert data["suggested"]["specialist"] == "Медсестра учебного кабинета"
    assert data["suggested"]["event_type"] == "Профилактическая прививка"
    assert data["missing_required"] == []
    keys = [m["key"] for m in data["matches"]]
    order = [
        "event_date",
        "patient_label",
        "age",
        "sex",
        "event_type",
        "vaccine_name",
        "series",
        "dose",
        "specialist",
    ]
    assert keys == sorted(keys, key=order.index)
    assert any("ТРЕБУЕТ ПРОВЕРКИ" in w for w in data["warnings"])


def test_parse_docx_json_csv(student_client: TestClient) -> None:
    docx_bytes = _make_docx(
        [
            "Дата события: 15.01.2026",
            "Пациент: Учебный пациент-02",
            "Препарат: Препарат Б",
            "Серия: С-22",
            "Специалист: Врач учебной клиники",
            "Событие: осмотр",
        ]
    )
    r = student_client.post(
        "/api/documents/parse",
        files={
            "file": (
                "card.docx",
                docx_bytes,
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert r.status_code == 200
    d = r.json()
    assert d["extension"] == "docx"
    assert d["suggested"]["patient_label"] == "Учебный пациент-02"
    assert d["suggested"]["event_type"] == "Осмотр/наблюдение"
    assert d["suggested"]["event_date"] == "2026-01-15"

    json_payload = json.dumps(
        {
            "event_date": "2026-02-01",
            "patient_label": "JSON Пациент",
            "event_type": "Осмотр/наблюдение",
            "vaccine_name": "Не применяется",
            "specialist": "Врач",
            "age": "10 лет",
        },
        ensure_ascii=False,
    ).encode("utf-8")
    rj = student_client.post(
        "/api/documents/parse", files={"file": ("data.json", json_payload, "application/json")}
    )
    assert rj.status_code == 200
    dj = rj.json()
    assert dj["suggested"]["event_date"] == "2026-02-01"
    assert any(m["evidence"] == 'JSON-поле "patient_label"' for m in dj["matches"])

    csv_text = (
        "event_date,patient_label,event_type,vaccine_name,specialist\n"
        "2026-03-03,CSV Пациент,Профилактическая прививка,Препарат В,Медсестра\n"
    )
    rc = student_client.post(
        "/api/documents/parse", files={"file": ("data.csv", csv_text.encode("utf-8"), "text/csv")}
    )
    assert rc.status_code == 200
    dc = rc.json()
    assert dc["suggested"]["patient_label"] == "CSV Пациент"
    assert any(m["evidence"] == 'CSV-колонка "patient_label"' for m in dc["matches"])


def test_parse_errors_and_pdf_garbage(student_client: TestClient) -> None:
    r_empty = student_client.post(
        "/api/documents/parse", files={"file": ("empty.txt", b"", "text/plain")}
    )
    assert r_empty.status_code == 400
    assert "пуст" in r_empty.json()["detail"].lower()

    r_big = student_client.post(
        "/api/documents/parse", files={"file": ("big.txt", b"a" * (1024 * 1024 + 1), "text/plain")}
    )
    assert r_big.status_code == 413

    r_ext = student_client.post(
        "/api/documents/parse", files={"file": ("image.png", b"fake", "image/png")}
    )
    assert r_ext.status_code == 415

    bad_docx = b"not-a-zip"
    r_bad = student_client.post(
        "/api/documents/parse",
        files={
            "file": (
                "bad.docx",
                bad_docx,
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert r_bad.status_code == 422

    # PDF мусор/без текста -> 200 с предупреждением (best-effort)
    r_pdf = student_client.post(
        "/api/documents/parse",
        files={"file": ("scan.pdf", b"%PDF-1.4\n%garbage\n", "application/pdf")},
    )
    assert r_pdf.status_code == 200
    dp = r_pdf.json()
    assert dp["extension"] == "pdf"
    assert any("PDF" in w for w in dp["warnings"])

    # truncation
    long_text = ("Дата: 15.01.2026\n" + ("A" * 200 + "\n") * 200).encode("utf-8")
    r_trunc = student_client.post(
        "/api/documents/parse", files={"file": ("long.txt", long_text, "text/plain")}
    )
    assert r_trunc.status_code == 200
    dt = r_trunc.json()
    assert dt["truncated"] is True
    assert dt["text_length"] > 20000
    assert len(dt["extracted_text"]) == 20000
    assert any("сокращён" in w.lower() for w in dt["warnings"])


def test_documents_crud_lifecycle(student_client: TestClient) -> None:
    # create
    r = student_client.post("/api/documents/sets", json=_create_payload())
    assert r.status_code == 200
    created = r.json()
    assert created["status"] == "draft"
    assert created["version"] == 1
    assert len(created["forms"]) == 5
    assert created["title"].startswith("Комплект от 15.01.2026 — Учебный пациент-01")
    set_id = created["id"]

    # list
    rl = student_client.get("/api/documents/sets")
    assert rl.status_code == 200
    items = rl.json()["items"]
    assert len(items) == 1
    assert items[0]["id"] == set_id
    assert items[0]["forms_count"] == 5
    assert items[0]["patient_label"] == "Учебный пациент-01"
    assert items[0]["event_date"] == "2026-01-15"

    # get
    rg = student_client.get(f"/api/documents/sets/{set_id}")
    assert rg.status_code == 200
    assert rg.json()["id"] == set_id

    # patch
    forms_update = _review_all_forms(created["forms"])
    rp = student_client.patch(
        f"/api/documents/sets/{set_id}",
        json={"title": "Мой комплект", "forms": forms_update},
    )
    assert rp.status_code == 200
    updated = rp.json()
    assert updated["status"] == "reviewed"
    assert updated["version"] == 2
    assert updated["title"] == "Мой комплект"
    assert all(f["reviewed"] is True for f in updated["forms"])


def test_patch_validation_and_forbidden_after_approve(student_client: TestClient) -> None:
    created = student_client.post("/api/documents/sets", json=_create_payload()).json()
    set_id = created["id"]

    # bad composition (missing form)
    bad_forms = _review_all_forms(created["forms"])[1:]
    r_bad = student_client.patch(f"/api/documents/sets/{set_id}", json={"forms": bad_forms})
    assert r_bad.status_code == 422
    assert "не совпадает" in r_bad.json()["detail"].lower()

    # approve happy path
    reviewed = _review_all_forms(created["forms"])
    student_client.patch(f"/api/documents/sets/{set_id}", json={"forms": reviewed})
    ra = student_client.post(
        f"/api/documents/sets/{set_id}/approve",
        json={
            "confirm": True,
            "signer_name": "Иванов И.И.",
            "signer_role": "врач",
            "comment": "Проверено",
        },
    )
    assert ra.status_code == 200
    approved = ra.json()
    assert approved["status"] == "approved"
    assert approved["approved_by_name"] == "Иванов И.И."
    assert approved["approved_by_role"] == "врач"
    assert approved["approved_at"] is not None
    assert approved["sign_comment"] == "Проверено"
    assert approved["version"] == 3

    # patch after approve -> 409
    rp = student_client.patch(f"/api/documents/sets/{set_id}", json={"title": "Нельзя"})
    assert rp.status_code == 409

    # repeat approve -> 409
    ra2 = student_client.post(
        f"/api/documents/sets/{set_id}/approve",
        json={"confirm": True, "signer_name": "Иванов И.И.", "signer_role": "врач"},
    )
    assert ra2.status_code == 409


def test_approve_errors(student_client: TestClient) -> None:
    created = student_client.post("/api/documents/sets", json=_create_payload()).json()
    set_id = created["id"]

    # confirm false
    r1 = student_client.post(
        f"/api/documents/sets/{set_id}/approve",
        json={"confirm": False, "signer_name": "Иванов И.И.", "signer_role": "врач"},
    )
    assert r1.status_code == 409
    assert "автоматическая подпись запрещена" in r1.json()["detail"].lower()

    # not all reviewed
    r2 = student_client.post(
        f"/api/documents/sets/{set_id}/approve",
        json={"confirm": True, "signer_name": "Иванов И.И.", "signer_role": "врач"},
    )
    assert r2.status_code == 409
    assert "не все формы" in r2.json()["detail"].lower()

    # reviewed but has requires_verification not checked
    reviewed_forms = []
    for form in created["forms"]:
        reviewed_forms.append(
            {
                "id": form["id"],
                "reviewed": True,
                "fields": [
                    {"key": f["key"], "value": f["value"], "human_checked": False, "comment": ""}
                    for f in form["fields"]
                ],
            }
        )
    student_client.patch(f"/api/documents/sets/{set_id}", json={"forms": reviewed_forms})
    r3 = student_client.post(
        f"/api/documents/sets/{set_id}/approve",
        json={"confirm": True, "signer_name": "Иванов И.И.", "signer_role": "врач"},
    )
    assert r3.status_code == 409
    assert "требует проверки" in r3.json()["detail"].lower()

    # empty value without comment
    created2 = student_client.post("/api/documents/sets", json=_create_payload()).json()
    set2 = created2["id"]
    forms2 = []
    for form in created2["forms"]:
        fields = []
        for f in form["fields"]:
            checked = f["status"] == "requires_verification" or not str(f["value"]).strip()
            comment = "Подтверждено" if checked else ""
            # Специально оставим пустое поле подтверждённым, но без комментария.
            if not str(f["value"]).strip():
                checked = True
                comment = ""
            fields.append(
                {"key": f["key"], "value": f["value"], "human_checked": checked, "comment": comment}
            )
        forms2.append({"id": form["id"], "reviewed": True, "fields": fields})
    student_client.patch(f"/api/documents/sets/{set2}", json={"forms": forms2})
    r4 = student_client.post(
        f"/api/documents/sets/{set2}/approve",
        json={"confirm": True, "signer_name": "Иванов И.И.", "signer_role": "врач"},
    )
    assert r4.status_code == 409
    assert (
        "комментарий" in r4.json()["detail"].lower()
        or "требует проверки" in r4.json()["detail"].lower()
    )


async def test_foreign_set_returns_404_and_admin_can_get(auth_client) -> None:  # type: ignore[no-untyped-def]
    owner = await auth_client(role="student", email="owner@example.org")
    other = await auth_client(role="student", email="other@example.org")
    admin = await auth_client(role="admin", email="admin2@example.org")

    created = owner.post("/api/documents/sets", json=_create_payload())
    assert created.status_code == 200
    set_id = created.json()["id"]

    r_other = other.get(f"/api/documents/sets/{set_id}")
    assert r_other.status_code == 404

    r_admin = admin.get(f"/api/documents/sets/{set_id}")
    assert r_admin.status_code == 200
    assert r_admin.json()["id"] == set_id


def test_export_html_escapes_and_contains_markers(student_client: TestClient) -> None:
    payload = _create_payload()
    payload["record"] = {
        **_valid_record(),
        "patient_label": "<script>alert(1)</script>",
    }
    created = student_client.post("/api/documents/sets", json=payload).json()
    set_id = created["id"]

    r = student_client.get(f"/api/documents/sets/{set_id}/export")
    assert r.status_code == 200
    assert "text/html" in r.headers["content-type"]
    body = r.text
    assert "<script>alert(1)</script>" not in body
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in body
    assert "Не медицинское изделие" in body
    assert "ТРЕБУЕТ ПРОВЕРКИ" in body
    assert "ПрактикУМ" in body
    assert "112/у" in body
    assert "156/у-93" in body
    assert "064/у" in body
    assert "журнал МИБП" in body
    assert "форма № 5" in body
    # draft watermark / no signature
    assert "ЧЕРНОВИК" in body
    assert "Автоматическая подпись запрещена" in body


async def test_audit_written_without_content(student_client: TestClient) -> None:
    # create triggers audit
    created = student_client.post("/api/documents/sets", json=_create_payload()).json()
    set_id = created["id"]

    # approve triggers audit
    reviewed = _review_all_forms(created["forms"])
    student_client.patch(f"/api/documents/sets/{set_id}", json={"forms": reviewed})
    student_client.post(
        f"/api/documents/sets/{set_id}/approve",
        json={
            "confirm": True,
            "signer_name": "Иванов И.И.",
            "signer_role": "врач",
            "comment": "Ок",
        },
    )

    async with get_session_factory()() as db:
        result = await db.execute(
            select(AuditEventRow)
            .where(AuditEventRow.object_type == "document_set")
            .order_by(AuditEventRow.id)
        )
        events = list(result.scalars().all())

    assert len(events) >= 2
    types = [e.event_type for e in events]
    assert "documents.create" in types
    assert "documents.approve" in types
    # no content in meta
    for e in events:
        meta = e.meta or {}
        assert "record" not in meta
        assert "forms" not in meta
        assert "source_text" not in meta
        assert "patient_label" not in meta
        # values should be small
        dumped = json.dumps(meta, ensure_ascii=False)
        assert "Учебный пациент" not in dumped
        assert "Препарат" not in dumped


def test_parse_csv_with_leading_blank_line(student_client: TestClient) -> None:
    csv_text = (
        "\n"
        "event_date;patient_label;event_type;vaccine_name;specialist\n"
        "2026-03-03;CSV Patient;Профилактическая прививка;Учебная вакцина;Медсестра\n"
    )
    r = student_client.post(
        "/api/documents/parse",
        files={"file": ("data.csv", csv_text.encode("utf-8"), "text/csv")},
    )
    assert r.status_code == 200
    data = r.json()
    assert data["suggested"]["patient_label"] == "CSV Patient"
    assert data["suggested"]["event_date"] == "2026-03-03"
    assert any("ТРЕБУЕТ ПРОВЕРКИ" in w for w in data["warnings"])


def test_parse_csv_broken_structure_falls_back_without_500(student_client: TestClient) -> None:
    # Битая CSV-структура не должна ронять API и не должна отдавать содержимое в detail.
    broken = b'event_date,patient_label\n"unclosed,2026-01-01,xxx'
    r = student_client.post(
        "/api/documents/parse",
        files={"file": ("broken.csv", broken, "text/csv")},
    )
    assert r.status_code == 200
    data = r.json()
    # Нет распознанных обязательных полей -> ручная проверка.
    assert "missing_required" in data
    assert any(
        "вручную" in w.lower() or "распознаны" in w.lower() or "требует проверки" in w.lower()
        for w in data["warnings"]
    )


def test_parse_docx_corrupted_zip_returns_controlled_422(student_client: TestClient) -> None:
    # Повреждённый DOCX (сломанный zip-поток) -> контролируемая ошибка, без утечки текста.
    docx_bytes = bytearray(_make_docx(["Пациент: Учебный", "Дата: 15.01.2026"]))
    # Портим хвост архива, чтобы чтение zip-энтри сломалось.
    for i in range(max(0, len(docx_bytes) - 20), len(docx_bytes) - 2):
        docx_bytes[i] ^= 0xFF
    r = student_client.post(
        "/api/documents/parse",
        files={
            "file": (
                "broken.docx",
                bytes(docx_bytes),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert r.status_code == 422
    detail = r.json()["detail"]
    assert "DOCX" in detail
    assert "Учебный" not in detail
    assert "15.01.2026" not in detail


def test_parse_unexpected_error_does_not_leak_text(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    from app.services import document_parser

    def boom(*_args, **_kwargs):  # type: ignore[no-untyped-def]
        raise RuntimeError("SENSITIVE secret-text-leak")

    monkeypatch.setattr(document_parser, "_extract_text", boom)
    with __import__("pytest").raises(document_parser.DocumentParseError) as exc_info:
        document_parser.parse_uploaded_file("note.txt", b"patient=secret")
    err = exc_info.value
    assert err.status_code == 422
    assert "secret-text-leak" not in err.detail
    assert "SENSITIVE" not in err.detail
    assert "разобрать" in err.detail.lower() or "вручную" in err.detail.lower()


def test_parse_pdf_with_many_pages_warns_when_pypdf_available(student_client: TestClient) -> None:
    pytest = __import__("pytest")
    pytest.importorskip("pypdf")
    from pypdf import PdfWriter  # type: ignore[import-not-found]

    writer = PdfWriter()
    for _ in range(21):
        writer.add_blank_page(width=200, height=200)
    buf = io.BytesIO()
    writer.write(buf)
    pdf_bytes = buf.getvalue()

    r = student_client.post(
        "/api/documents/parse",
        files={"file": ("many.pdf", pdf_bytes, "application/pdf")},
    )
    assert r.status_code == 200
    data = r.json()
    assert data["extension"] == "pdf"
    # Если pypdf установлен, лишние страницы должны быть явно отмечены.
    assert any("первые 20 страниц" in w for w in data["warnings"])
