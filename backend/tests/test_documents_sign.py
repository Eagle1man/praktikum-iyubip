from __future__ import annotations

import json

from fastapi.testclient import TestClient
from sqlalchemy import select, update

from app.db.models import AuditEventRow, DocumentSetRow
from app.db.session import get_session_factory


def _valid_record() -> dict[str, str]:
    return {
        "event_date": "2026-01-15",
        "patient_label": "Учебный пациент-01",
        "age": "7 лет",
        "sex": "женский",
        "event_type": "Профилактическая прививка",
        "vaccine_name": "Учебный препарат А",
        "series": "АВ-001",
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
            if f.get("status") == "requires_verification" or not str(f.get("value", "")).strip():
                f["human_checked"] = True
                if not str(f.get("value", "")).strip() and not str(f.get("comment", "")).strip():
                    f["comment"] = "Проверено специалистом (учебно)."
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


def test_approve_requires_explicit_confirm_and_signer(student_client: TestClient) -> None:
    created = student_client.post("/api/documents/sets", json=_create_payload()).json()
    set_id = created["id"]
    reviewed = _review_all_forms(created["forms"])
    student_client.patch(f"/api/documents/sets/{set_id}", json={"forms": reviewed})

    r_no_confirm = student_client.post(
        f"/api/documents/sets/{set_id}/approve",
        json={"confirm": False, "signer_name": "Иванов И.И.", "signer_role": "Врач"},
    )
    assert r_no_confirm.status_code == 409

    r_no_name = student_client.post(
        f"/api/documents/sets/{set_id}/approve",
        json={"confirm": True, "signer_name": "", "signer_role": "Врач"},
    )
    assert r_no_name.status_code == 422

    r_no_role = student_client.post(
        f"/api/documents/sets/{set_id}/approve",
        json={"confirm": True, "signer_name": "Иванов И.И.", "signer_role": ""},
    )
    assert r_no_role.status_code == 422


def test_approve_blocks_unreviewed_and_unchecked_then_succeeds(student_client: TestClient) -> None:
    created = student_client.post("/api/documents/sets", json=_create_payload()).json()
    set_id = created["id"]

    # Не все формы отмечены проверенными.
    r1 = student_client.post(
        f"/api/documents/sets/{set_id}/approve",
        json={"confirm": True, "signer_name": "Иванов И.И.", "signer_role": "Врач"},
    )
    assert r1.status_code == 409

    # Формы отмечены reviewed, но поля ТРЕБУЕТ ПРОВЕРКИ не подтверждены.
    reviewed_only = []
    for form in created["forms"]:
        reviewed_only.append(
            {
                "id": form["id"],
                "reviewed": True,
                "fields": [
                    {"key": f["key"], "value": f["value"], "human_checked": False, "comment": ""}
                    for f in form["fields"]
                ],
            }
        )
    student_client.patch(f"/api/documents/sets/{set_id}", json={"forms": reviewed_only})
    r2 = student_client.post(
        f"/api/documents/sets/{set_id}/approve",
        json={"confirm": True, "signer_name": "Иванов И.И.", "signer_role": "Врач"},
    )
    assert r2.status_code == 409

    # После подтверждения полей и подписи - успех.
    reviewed = _review_all_forms(created["forms"])
    rp = student_client.patch(f"/api/documents/sets/{set_id}", json={"forms": reviewed})
    assert rp.status_code == 200
    assert rp.json()["status"] == "reviewed"

    r_ok = student_client.post(
        f"/api/documents/sets/{set_id}/approve",
        json={
            "confirm": True,
            "signer_name": "Иванов И.И.",
            "signer_role": "Врач",
            "comment": "Проверено",
        },
    )
    assert r_ok.status_code == 200
    approved = r_ok.json()
    assert approved["status"] == "approved"
    assert approved["approved_by_name"] == "Иванов И.И."
    assert approved["approved_by_role"] == "Врач"
    assert approved["approved_at"] is not None
    assert approved["version"] == rp.json()["version"] + 1

    # Повторное подписание запрещено.
    r_repeat = student_client.post(
        f"/api/documents/sets/{set_id}/approve",
        json={"confirm": True, "signer_name": "Иванов И.И.", "signer_role": "Врач"},
    )
    assert r_repeat.status_code == 409

    # Изменения после подписи запрещены.
    r_patch = student_client.patch(f"/api/documents/sets/{set_id}", json={"title": "Нельзя"})
    assert r_patch.status_code == 409


async def test_approve_conflict_on_stale_version_returns_conflict(
    student_client: TestClient,
) -> None:
    from datetime import UTC, datetime

    from app.repositories.documents import DocumentSetRepository

    created = student_client.post("/api/documents/sets", json=_create_payload()).json()
    set_id = created["id"]
    reviewed = _review_all_forms(created["forms"])
    student_client.patch(f"/api/documents/sets/{set_id}", json={"forms": reviewed})

    async with get_session_factory()() as db:
        repo = DocumentSetRepository(db)
        row = await repo.get(set_id)
        assert row is not None
        stale_version = row.version
        owner_id = row.owner_id

    # Конкурентное обновление версии (другая операция успела раньше).
    async with get_session_factory()() as db:
        await db.execute(
            update(DocumentSetRow)
            .where(DocumentSetRow.id == set_id)
            .values(version=DocumentSetRow.version + 1)
        )
        await db.commit()

    async with get_session_factory()() as db:
        db.autoflush = False
        repo = DocumentSetRepository(db)
        row = await repo.get(set_id)
        assert row is not None
        # Моделируем гонку: объект всё ещё со старой версией.
        row.version = stale_version
        result = await repo.mark_approved(
            row,
            approved_at=datetime.now(UTC),
            approved_by_user_id=owner_id,
            approved_by_name="Иванов И.И.",
            approved_by_role="Врач",
            sign_comment=None,
            updated_at=datetime.now(UTC),
            version=stale_version + 1,
        )
        await db.commit()
        assert result == "conflict"

    async with get_session_factory()() as db:
        row = (
            await db.execute(select(DocumentSetRow).where(DocumentSetRow.id == set_id))
        ).scalar_one()
        assert row.status != "approved"
        assert row.approved_at is None


async def test_scope_teacher_owner_allowed_foreign_denied(auth_client) -> None:  # type: ignore[no-untyped-def]
    teacher_owner = await auth_client(role="teacher", email="teacher-owner@example.org")
    other_teacher = await auth_client(role="teacher", email="teacher-other@example.org")
    admin = await auth_client(role="admin", email="admin-docs@example.org")

    created = teacher_owner.post("/api/documents/sets", json=_create_payload())
    assert created.status_code == 200
    set_id = created.json()["id"]

    own = teacher_owner.get(f"/api/documents/sets/{set_id}")
    assert own.status_code == 200

    foreign = other_teacher.get(f"/api/documents/sets/{set_id}")
    assert foreign.status_code == 404

    admin_get = admin.get(f"/api/documents/sets/{set_id}")
    assert admin_get.status_code == 200


async def test_approve_audit_has_no_document_content(student_client: TestClient) -> None:
    created = student_client.post("/api/documents/sets", json=_create_payload()).json()
    set_id = created["id"]
    reviewed = _review_all_forms(created["forms"])
    student_client.patch(f"/api/documents/sets/{set_id}", json={"forms": reviewed})
    student_client.post(
        f"/api/documents/sets/{set_id}/approve",
        json={
            "confirm": True,
            "signer_name": "Иванов И.И.",
            "signer_role": "Врач",
            "comment": "Ок",
        },
    )

    async with get_session_factory()() as db:
        events = list(
            (
                await db.execute(
                    select(AuditEventRow)
                    .where(AuditEventRow.object_type == "document_set")
                    .order_by(AuditEventRow.id)
                )
            ).scalars().all()
        )

    approve = [e for e in events if e.event_type == "documents.approve"]
    assert len(approve) == 1
    meta = approve[0].meta or {}
    dumped = json.dumps(meta, ensure_ascii=False)
    assert "record" not in meta
    assert "forms" not in meta
    assert "source_text" not in meta
    assert "Иванов" not in dumped
    assert "Учебный пациент-01" not in dumped
