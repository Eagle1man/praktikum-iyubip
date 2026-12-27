from __future__ import annotations

import html
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from fastapi.responses import HTMLResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.models import DocumentSetRow, UserRow
from app.db.session import get_db
from app.models.documents import (
    DocumentDraftField,
    DocumentDraftForm,
    DocumentFieldUpdate,
    DocumentFormUpdate,
    DocumentParseResult,
    DocumentSet,
    DocumentSetApprove,
    DocumentSetCreate,
    DocumentSetList,
    DocumentSetSummary,
    DocumentSetUpdate,
)
from app.repositories.audit import AuditRepository
from app.repositories.documents import DocumentSetRepository
from app.services.document_parser import DocumentParseError, parse_uploaded_file
from app.services.document_rules import build_draft_forms, load_document_rules

router = APIRouter()


def _client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def _iso_date_ru(value: str) -> str:
    """Преобразует ISO YYYY-MM-DD в DD.MM.YYYY для заголовка."""
    raw = value.strip()
    try:
        dt = datetime.strptime(raw, "%Y-%m-%d")
    except ValueError:
        return raw
    return dt.strftime("%d.%m.%Y")


def _default_title(record: dict[str, str]) -> str:
    event_date = _iso_date_ru(str(record.get("event_date", "")))
    patient_label = str(record.get("patient_label", "")).strip() or "без идентификатора"
    title = f"Комплект от {event_date} — {patient_label}"
    return title[:200]


def _clean_source_filename(name: str | None, source_kind: str) -> str | None:
    if source_kind != "upload":
        return None
    if not name:
        return None
    cleaned = name.replace("\\", "/").split("/")[-1].strip()
    return cleaned[:255] if cleaned else None


def _row_to_set(row: DocumentSetRow) -> DocumentSet:
    record = row.record if isinstance(row.record, dict) else {}
    forms_raw = row.forms if isinstance(row.forms, list) else []
    forms: list[DocumentDraftForm] = []
    for form in forms_raw:
        if not isinstance(form, dict):
            continue
        fields_raw = form.get("fields")
        fields: list[DocumentDraftField] = []
        if isinstance(fields_raw, list):
            for field in fields_raw:
                if not isinstance(field, dict):
                    continue
                fields.append(
                    DocumentDraftField(
                        key=str(field.get("key", "")),
                        label=str(field.get("label", "")),
                        value=str(field.get("value", "")),
                        status="requires_verification"
                        if field.get("status") == "requires_verification"
                        else "filled",
                        source_note=str(field.get("source_note", "")),
                        required=bool(field.get("required", False)),
                        human_checked=bool(field.get("human_checked", False)),
                        comment=str(field.get("comment", "")),
                    )
                )
        forms.append(
            DocumentDraftForm(
                id=str(form.get("id", "")),
                code=str(form.get("code", "")),
                title=str(form.get("title", "")),
                note=str(form.get("note", "")),
                reviewed=bool(form.get("reviewed", False)),
                fields=fields,
            )
        )

    return DocumentSet(
        id=row.id,
        title=row.title,
        status=row.status if row.status in {"draft", "reviewed", "approved"} else "draft",
        source_kind=row.source_kind if row.source_kind in {"manual", "upload"} else "manual",
        source_filename=row.source_filename,
        source_text=row.source_text,
        record={str(k): str(v) for k, v in record.items()},
        forms=forms,
        created_at=row.created_at,
        updated_at=row.updated_at,
        approved_at=row.approved_at,
        approved_by_name=row.approved_by_name,
        approved_by_role=row.approved_by_role,
        sign_comment=row.sign_comment,
        version=int(row.version),
    )


def _row_to_summary(row: DocumentSetRow) -> DocumentSetSummary:
    record = row.record if isinstance(row.record, dict) else {}
    forms_raw = row.forms if isinstance(row.forms, list) else []
    return DocumentSetSummary(
        id=row.id,
        title=row.title,
        status=row.status if row.status in {"draft", "reviewed", "approved"} else "draft",
        source_kind=row.source_kind if row.source_kind in {"manual", "upload"} else "manual",
        source_filename=row.source_filename,
        created_at=row.created_at,
        updated_at=row.updated_at,
        approved_at=row.approved_at,
        approved_by_name=row.approved_by_name,
        forms_count=len(forms_raw),
        patient_label=str(record.get("patient_label", "")),
        event_date=str(record.get("event_date", "")),
    )


async def _get_accessible_set(
    *,
    set_id: str,
    user: UserRow,
    db: AsyncSession,
) -> DocumentSetRow:
    row = await DocumentSetRepository(db).get(set_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Комплект документов не найден.")
    if user.role == "admin" or row.owner_id == user.id:
        return row
    # Не раскрываем существование чужого комплекта.
    raise HTTPException(status_code=404, detail="Комплект документов не найден.")


def _validate_and_apply_forms(
    existing_forms: list[dict[str, Any]],
    updates: list[DocumentFormUpdate],
) -> list[dict[str, Any]]:
    """Проверяет состав форм/полей и применяет изменения.

    Разрешено менять только value/human_checked/comment/reviewed.
    Состав форм и полей должен совпадать с черновиком (те же id/key, без дублей/лишних).
    """
    if len(updates) != len(existing_forms):
        raise HTTPException(
            status_code=422,
            detail="Состав форм или полей не совпадает с черновиком.",
        )

    existing_by_id: dict[str, dict[str, Any]] = {}
    for form in existing_forms:
        form_id = str(form.get("id", ""))
        if not form_id or form_id in existing_by_id:
            raise HTTPException(
                status_code=422,
                detail="Состав форм или полей не совпадает с черновиком.",
            )
        existing_by_id[form_id] = form

    update_by_id: dict[str, DocumentFormUpdate] = {}
    for update in updates:
        if update.id in update_by_id:
            raise HTTPException(
                status_code=422,
                detail="Состав форм или полей не совпадает с черновиком.",
            )
        if update.id not in existing_by_id:
            raise HTTPException(
                status_code=422,
                detail="Состав форм или полей не совпадает с черновиком.",
            )
        update_by_id[update.id] = update

    result: list[dict[str, Any]] = []
    # Сохраняем исходный порядок форм.
    for form in existing_forms:
        form_id = str(form.get("id", ""))
        form_update = update_by_id.get(form_id)
        if form_update is None:
            raise HTTPException(
                status_code=422,
                detail="Состав форм или полей не совпадает с черновиком.",
            )

        existing_fields = form.get("fields")
        if not isinstance(existing_fields, list):
            existing_fields = []
        if any(not isinstance(field, dict) for field in existing_fields):
            raise HTTPException(
                status_code=422,
                detail="Структура комплекта повреждена. Обновление невозможно.",
            )
        existing_field_by_key: dict[str, dict[str, Any]] = {}
        for field in existing_fields:
            if isinstance(field, dict):
                key = str(field.get("key", ""))
                if not key or key in existing_field_by_key:
                    raise HTTPException(
                        status_code=422,
                        detail="Состав форм или полей не совпадает с черновиком.",
                    )
                existing_field_by_key[key] = field

        if len(form_update.fields) != len(existing_field_by_key):
            raise HTTPException(
                status_code=422,
                detail="Состав форм или полей не совпадает с черновиком.",
            )

        update_field_by_key: dict[str, DocumentFieldUpdate] = {}
        for field_update in form_update.fields:
            key = str(field_update.key)
            if key in update_field_by_key:
                raise HTTPException(
                    status_code=422,
                    detail="Состав форм или полей не совпадает с черновиком.",
                )
            if key not in existing_field_by_key:
                raise HTTPException(
                    status_code=422,
                    detail="Состав форм или полей не совпадает с черновиком.",
                )
            update_field_by_key[key] = field_update

        new_fields: list[dict[str, Any]] = []
        for field in existing_fields:
            key = str(field.get("key", ""))
            matched_update = update_field_by_key.get(key)
            if matched_update is None:
                raise HTTPException(
                    status_code=422,
                    detail="Состав форм или полей не совпадает с черновиком.",
                )
            new_fields.append(
                {
                    "key": key,
                    "label": str(field.get("label", "")),
                    "value": str(matched_update.value)[:2000],
                    "status": str(field.get("status", "requires_verification")),
                    "source_note": str(field.get("source_note", "")),
                    "required": bool(field.get("required", False)),
                    "human_checked": bool(matched_update.human_checked),
                    "comment": str(matched_update.comment)[:2000],
                }
            )

        result.append(
            {
                "id": form_id,
                "code": str(form.get("code", "")),
                "title": str(form.get("title", "")),
                "note": str(form.get("note", "")),
                "reviewed": bool(form_update.reviewed),
                "fields": new_fields,
            }
        )

    return result


def _calculate_status(forms: list[dict[str, Any]]) -> str:
    if forms and all(bool(form.get("reviewed")) for form in forms):
        return "reviewed"
    return "draft"


@router.post("/documents/parse", response_model=DocumentParseResult)
async def parse_document(
    file: UploadFile = File(...),
    _user: UserRow = Depends(get_current_user),
) -> DocumentParseResult:
    """Загрузить файл, извлечь текст и предложить значения полей записи."""
    rules = load_document_rules()
    max_upload_bytes = int(rules["limits"]["max_upload_bytes"])
    try:
        data = await file.read(max_upload_bytes + 1)
    finally:
        await file.close()

    if len(data) > max_upload_bytes:
        raise HTTPException(
            status_code=413,
            detail="Файл больше 1 МБ. Уменьшите файл или введите данные вручную.",
        )

    try:
        return parse_uploaded_file(file.filename, data)
    except DocumentParseError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


@router.post("/documents/sets", response_model=DocumentSet)
async def create_document_set(
    payload: DocumentSetCreate,
    request: Request,
    user: UserRow = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentSet:
    """Создать учебный комплект документов из одной записи."""
    rules = load_document_rules()
    record = payload.record.as_record_dict()
    forms = build_draft_forms(record, rules=rules)

    set_id = str(uuid4())
    now = datetime.now(UTC)
    title = payload.title.strip() or _default_title(record)
    title = title[:200]

    source_kind = payload.source_kind
    source_filename = _clean_source_filename(payload.source_filename, source_kind)
    source_text = payload.source_text if source_kind == "upload" else None
    if isinstance(source_text, str):
        source_text = source_text[:20000]

    row = await DocumentSetRepository(db).create(
        set_id=set_id,
        owner_id=user.id,
        title=title,
        status="draft",
        source_kind=source_kind,
        source_filename=source_filename,
        source_text=source_text,
        record=record,
        forms=forms,
        created_at=now,
        updated_at=now,
        version=1,
    )

    await AuditRepository(db).add(
        actor_id=user.id,
        actor_role=user.role,
        event_type="documents.create",
        object_type="document_set",
        object_id=set_id,
        ip=_client_ip(request),
        meta={"status": "draft", "forms_count": len(forms), "source_kind": source_kind},
    )
    return _row_to_set(row)


@router.get("/documents/sets", response_model=DocumentSetList)
async def list_document_sets(
    user: UserRow = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentSetList:
    """Вернуть список комплектов документов текущего пользователя."""
    rows = await DocumentSetRepository(db).list_by_owner(user.id)
    return DocumentSetList(items=[_row_to_summary(row) for row in rows])


@router.get("/documents/sets/{set_id}", response_model=DocumentSet)
async def get_document_set(
    set_id: str,
    user: UserRow = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentSet:
    """Вернуть комплект документов (только владельцу или администратору)."""
    row = await _get_accessible_set(set_id=set_id, user=user, db=db)
    return _row_to_set(row)


@router.patch("/documents/sets/{set_id}", response_model=DocumentSet)
async def update_document_set(
    set_id: str,
    payload: DocumentSetUpdate,
    request: Request,
    user: UserRow = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentSet:
    """Обновить черновик комплекта. Подписанный комплект изменять нельзя."""
    row = await _get_accessible_set(set_id=set_id, user=user, db=db)
    if row.status == "approved":
        raise HTTPException(
            status_code=409, detail="Комплект подписан специалистом; изменения запрещены."
        )

    forms_raw = row.forms if isinstance(row.forms, list) else []
    existing_forms = [item for item in forms_raw if isinstance(item, dict)]
    if len(existing_forms) != len(forms_raw):
        raise HTTPException(
            status_code=422,
            detail="Структура комплекта повреждена. Обновление невозможно.",
        )
    title = row.title
    if payload.title is not None:
        title = payload.title.strip()
        if not title:
            raise HTTPException(status_code=422, detail="Название комплекта не может быть пустым")
        title = title[:200]

    if payload.forms is not None:
        updated_forms = _validate_and_apply_forms(existing_forms, payload.forms)
        status = _calculate_status(updated_forms)
    else:
        updated_forms = existing_forms
        status = row.status

    now = datetime.now(UTC)
    new_version = int(row.version) + 1
    updated = await DocumentSetRepository(db).update(
        row,
        title=title,
        status=status,
        forms=updated_forms,
        updated_at=now,
        version=new_version,
    )
    if updated == "conflict":
        try:
            await db.refresh(row)
        except Exception:
            # Если строку не удалось перечитать, всё равно блокируем запись.
            pass
        if row.status == "approved":
            raise HTTPException(
                status_code=409,
                detail="Комплект подписан специалистом; изменения запрещены.",
            )
        raise HTTPException(
            status_code=409,
            detail="Комплект был изменён другой операцией. Обновите страницу и повторите попытку.",
        )

    await AuditRepository(db).add(
        actor_id=user.id,
        actor_role=user.role,
        event_type="documents.update",
        object_type="document_set",
        object_id=set_id,
        ip=_client_ip(request),
        meta={"status": status, "version": new_version},
    )
    return _row_to_set(updated)


@router.post("/documents/sets/{set_id}/approve", response_model=DocumentSet)
async def approve_document_set(
    set_id: str,
    payload: DocumentSetApprove,
    request: Request,
    user: UserRow = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentSet:
    """Подписать комплект после явного подтверждения специалиста."""
    row = await _get_accessible_set(set_id=set_id, user=user, db=db)
    if row.status == "approved":
        raise HTTPException(status_code=409, detail="Комплект уже подписан специалистом.")
    if payload.confirm is not True:
        raise HTTPException(
            status_code=409,
            detail="Подтверждение специалиста обязательно: автоматическая подпись запрещена.",
        )

    forms_raw = row.forms if isinstance(row.forms, list) else []
    forms = [item for item in forms_raw if isinstance(item, dict)]
    if len(forms) != len(forms_raw):
        raise HTTPException(
            status_code=409,
            detail="Структура комплекта повреждена. Подписание невозможно.",
        )
    if not forms or not all(bool(form.get("reviewed")) for form in forms):
        raise HTTPException(
            status_code=409,
            detail="Не все формы отмечены как проверенные специалистом.",
        )

    for form in forms:
        fields = form.get("fields")
        if not isinstance(fields, list) or not fields:
            raise HTTPException(
                status_code=409,
                detail="Есть поля «ТРЕБУЕТ ПРОВЕРКИ» без подтверждения специалистом.",
            )
        if any(not isinstance(field, dict) for field in fields):
            raise HTTPException(
                status_code=409,
                detail="Структура комплекта повреждена. Подписание невозможно.",
            )
        for field in fields:
            if not isinstance(field, dict):
                continue
            status = str(field.get("status", ""))
            value = str(field.get("value", ""))
            human_checked = bool(field.get("human_checked"))
            comment = str(field.get("comment", ""))
            # Неизвестный/неожиданный статус трактуем как требующий проверки.
            needs_human_check = status != "filled" or value.strip() == ""
            if needs_human_check and not human_checked:
                raise HTTPException(
                    status_code=409,
                    detail="Есть поля «ТРЕБУЕТ ПРОВЕРКИ» без подтверждения специалистом.",
                )
            if value.strip() == "" and comment.strip() == "":
                raise HTTPException(
                    status_code=409,
                    detail="Для пустых полей укажите комментарий специалиста.",
                )

    now = datetime.now(UTC)
    new_version = int(row.version) + 1
    updated = await DocumentSetRepository(db).mark_approved(
        row,
        approved_at=now,
        approved_by_user_id=user.id,
        approved_by_name=payload.signer_name.strip(),
        approved_by_role=payload.signer_role.strip(),
        sign_comment=payload.comment.strip() or None,
        updated_at=now,
        version=new_version,
    )
    if updated == "already_approved":
        raise HTTPException(status_code=409, detail="Комплект уже подписан специалистом.")
    if updated == "conflict":
        raise HTTPException(
            status_code=409,
            detail="Комплект был изменён другой операцией. Обновите страницу и повторите попытку.",
        )
    await AuditRepository(db).add(
        actor_id=user.id,
        actor_role=user.role,
        event_type="documents.approve",
        object_type="document_set",
        object_id=set_id,
        ip=_client_ip(request),
        meta={"status": "approved", "forms_count": len(forms)},
    )
    return _row_to_set(updated)


def _render_export_html(row: DocumentSetRow) -> str:
    rules = load_document_rules()
    disclaimer = str(rules.get("disclaimer", ""))
    record = row.record if isinstance(row.record, dict) else {}
    forms = row.forms if isinstance(row.forms, list) else []

    def esc(value: object) -> str:
        return html.escape("" if value is None else str(value), quote=True)

    status = row.status
    if status == "approved":
        status_label = "ПОДПИСАНО СПЕЦИАЛИСТОМ"
    elif status == "reviewed":
        status_label = "ПРОВЕРЕНО, НЕ ПОДПИСАНО"
    else:
        status_label = "ЧЕРНОВИК"

    if row.source_kind == "upload":
        source_label = f"Файл: {(row.source_filename or '').strip() or 'без имени'}"
    else:
        source_label = "Ручной ввод"

    record_rows = "".join(
        f"<tr><th>{esc(label)}</th><td>{esc(record.get(key, '')) or '—'}</td></tr>"
        for key, label in {
            "event_date": "Дата события",
            "patient_label": "Пациент (учебный идентификатор)",
            "age": "Возраст / дата рождения (учебно)",
            "sex": "Пол (учебно)",
            "event_type": "Событие",
            "vaccine_name": "Препарат / вид прививки (учебно)",
            "series": "Серия / партия (учебно)",
            "dose": "Доза / количество (условно, без клинической рекомендации)",
            "specialist": "Специалист / исполнитель (учебно)",
        }.items()
    )

    form_sections: list[str] = []
    for form in forms:
        if not isinstance(form, dict):
            continue
        raw_fields = form.get("fields")
        fields: list[Any] = raw_fields if isinstance(raw_fields, list) else []
        field_rows: list[str] = []
        for field in fields:
            if not isinstance(field, dict):
                continue
            value = str(field.get("value", ""))
            field_status = str(field.get("status", ""))
            comment = str(field.get("comment", ""))
            value_display = esc(value) if value.strip() else "— (ТРЕБУЕТ ПРОВЕРКИ)"
            status_display = (
                "ТРЕБУЕТ ПРОВЕРКИ"
                if field_status == "requires_verification"
                else "Заполнено/проверено специалистом"
            )
            comment_html = (
                f'<div class="comment">Комментарий: {esc(comment)}</div>' if comment.strip() else ""
            )
            field_rows.append(
                "<tr>"
                f"<td>{esc(field.get('label', ''))}</td>"
                f"<td>{value_display}{comment_html}</td>"
                f"<td>{esc(status_display)}</td>"
                "</tr>"
            )
        form_reviewed = bool(form.get("reviewed"))
        form_status_label = "проверена специалистом" if form_reviewed else "не проверена"
        form_sections.append(
            '<section class="form">'
            f"<h2>{esc(form.get('code', ''))} — {esc(form.get('title', ''))}</h2>"
            f'<p class="note">{esc(form.get("note", ""))}</p>'
            f'<p class="form-status">Статус формы: {esc(form_status_label)}</p>'
            "<table><thead><tr><th>Поле</th><th>Значение</th><th>Статус</th></tr></thead>"
            f"<tbody>{''.join(field_rows)}</tbody></table>"
            "</section>"
        )

    if status == "approved":
        signature_block = (
            '<section class="signature signed">'
            "<h2>Подпись специалиста</h2>"
            f"<p><strong>Статус:</strong> {esc(status_label)}</p>"
            f"<p><strong>ФИО:</strong> {esc(row.approved_by_name)}</p>"
            f"<p><strong>Роль:</strong> {esc(row.approved_by_role)}</p>"
            "<p><strong>Дата/время:</strong> "
            f"{esc(row.approved_at.isoformat() if row.approved_at else '')}</p>"
            f"<p><strong>Комментарий:</strong> {esc(row.sign_comment) or '—'}</p>"
            "</section>"
        )
    else:
        signature_block = (
            '<section class="signature">'
            "<h2>Подпись специалиста</h2>"
            f"<p><strong>Статус:</strong> {esc(status_label)}</p>"
            "<p>Комплект не подписан. Автоматическая подпись запрещена.</p>"
            "<p>ФИО специалиста: ______________________________</p>"
            "<p>Роль: ______________________________</p>"
            "<p>Подпись/дата: ______________________________</p>"
            "</section>"
        )

    return f"""<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{esc(row.title)} — ПрактикУМ</title>
  <style>
    body {{
      font-family: Arial, "Times New Roman", serif;
      margin: 24px;
      color: #111;
      line-height: 1.4;
      overflow-wrap: break-word;
    }}
    * {{ box-sizing: border-box; }}
    h1 {{ margin-bottom: 4px; }}
    .meta, .note, .disclaimer, .form-status {{ margin: 8px 0; }}
    .disclaimer {{ padding: 12px; border: 2px solid #a33; background: #fff8f8; }}
    .watermark {{ padding: 10px; border: 2px solid #555; font-weight: 700; margin: 16px 0; }}
    table {{ width: 100%; border-collapse: collapse; margin: 10px 0 20px; table-layout: fixed; }}
    thead {{ display: table-header-group; }}
    th, td {{
      border: 1px solid #999;
      padding: 6px 8px;
      vertical-align: top;
      text-align: left;
      overflow-wrap: anywhere;
      word-break: break-word;
      white-space: normal;
    }}
    th {{ background: #f3f3f3; }}
    .form {{ page-break-inside: avoid; break-inside: avoid; margin-top: 20px; }}
    .signature {{
      margin-top: 24px;
      padding: 12px;
      border: 1px solid #555;
      page-break-inside: avoid;
      break-inside: avoid;
    }}
    .comment {{ margin-top: 4px; color: #444; font-size: 0.95em; }}
    @page {{ size: A4; margin: 12mm; }}
    @media print {{
      body {{ margin: 0; }}
      .form, .signature, tr {{ break-inside: avoid; page-break-inside: avoid; }}
    }}
  </style>
</head>
<body>
  <h1>ПрактикУМ — учебный комплект документов</h1>
  <p class="meta"><strong>Комплект:</strong> {esc(row.title)}</p>
  <p class="meta"><strong>Идентификатор:</strong> {esc(row.id)}</p>
  <p class="meta"><strong>Источник:</strong> {esc(source_label)}</p>
  <div class="watermark">Статус: {esc(status_label)}</div>
  <div class="disclaimer">
    <p><strong>Не медицинское изделие.</strong> Учебный контур.</p>
    <p>{esc(disclaimer)}</p>
    <p>Черновик требует проверки и подтверждения специалистом. Автоматическая подпись запрещена.</p>
  </div>
  <section>
    <h2>Исходная запись</h2>
    <table><tbody>{record_rows}</tbody></table>
  </section>
  {"".join(form_sections)}
  {signature_block}
</body>
</html>"""


@router.get("/documents/sets/{set_id}/export")
async def export_document_set(
    set_id: str,
    user: UserRow = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> HTMLResponse:
    """Экспортировать комплект как HTML для печати/сохранения в PDF браузером."""
    row = await _get_accessible_set(set_id=set_id, user=user, db=db)
    html_text = _render_export_html(row)
    filename = f"document-set-{row.id}.html"
    return HTMLResponse(
        content=html_text,
        media_type="text/html; charset=utf-8",
        headers={"Content-Disposition": f'inline; filename="{filename}"'},
    )
