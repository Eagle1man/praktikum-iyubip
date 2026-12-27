from __future__ import annotations

import copy

import pytest

from app.services.document_rules import (
    DocumentRulesError,
    build_draft_forms,
    get_record_field_labels,
    load_document_rules,
)


def _record() -> dict[str, str]:
    return {
        "event_date": "2026-01-15",
        "patient_label": "\u0423\u0447\u0435\u0431\u043d\u044b\u0439 \u043f\u0430\u0446\u0438\u0435\u043d\u0442-01",  # noqa: E501
        "age": "7 \u043b\u0435\u0442",
        "sex": "\u041c\u0443\u0436\u0441\u043a\u043e\u0439",
        "event_type": "\u041f\u0440\u043e\u0444\u0438\u043b\u0430\u043a\u0442\u0438\u0447\u0435\u0441\u043a\u0430\u044f \u043f\u0440\u0438\u0432\u0438\u0432\u043a\u0430",  # noqa: E501
        "vaccine_name": "\u0423\u0447\u0435\u0431\u043d\u044b\u0439 \u043f\u0440\u0435\u043f\u0430\u0440\u0430\u0442 \u0410",  # noqa: E501
        "series": "\u0410\u0412-001",
        "dose": "0,5 \u043c\u043b",
        "specialist": "\u0424\u0435\u043b\u044c\u0434\u0448\u0435\u0440 \u0443\u0447\u0435\u0431\u043d\u043e\u0433\u043e \u043a\u0430\u0431\u0438\u043d\u0435\u0442\u0430",  # noqa: E501
    }


def _by_id(forms: list[dict[str, object]]) -> dict[str, dict[str, object]]:
    return {str(form["id"]): form for form in forms}


def _fields(form: dict[str, object]) -> dict[str, dict[str, object]]:
    raw = form["fields"]
    assert isinstance(raw, list)
    return {str(field["key"]): field for field in raw}  # type: ignore[index]


def test_builds_exactly_five_forms_in_canonical_order() -> None:
    rules = load_document_rules()
    forms = build_draft_forms(_record(), rules=rules)

    assert [f["id"] for f in forms] == [
        "112-u",
        "156-u-93",
        "064-u",
        "journal-mibp",
        "form-5",
    ]
    # codes/titles come from real rules (contract: exactly these 5)
    assert [f["code"] for f in forms] == [t["code"] for t in rules["templates"]]
    assert [f["title"] for f in forms] == [t["title"] for t in rules["templates"]]
    assert len(forms) == 5
    assert all(f["reviewed"] is False for f in forms)
    for form in forms:
        for field in form["fields"]:  # type: ignore[index]
            assert field["human_checked"] is False
            assert field["comment"] == ""


def test_carries_record_values_without_invention_and_marks_missing() -> None:
    record = _record()
    record["age"] = ""
    record["series"] = ""
    record["dose"] = ""
    forms = _by_id(build_draft_forms(record))

    f112 = _fields(forms["112-u"])
    assert f112["event_date"]["value"] == "15.01.2026"
    assert f112["event_date"]["status"] == "filled"
    assert f112["patient"]["value"] == record["patient_label"]
    assert f112["vaccine"]["value"] == record["vaccine_name"]
    assert f112["specialist"]["value"] == record["specialist"]
    # missing optional source -> requires verification, no invented value
    assert f112["age"]["value"] == ""
    assert f112["age"]["status"] == "requires_verification"
    assert f112["age"]["source_note"] == "Не указано в записи — заполняет и проверяет специалист"
    assert f112["series"]["value"] == ""
    assert f112["series"]["status"] == "requires_verification"

    f156 = _fields(forms["156-u-93"])
    # no source in template -> requires verification
    assert f156["reaction"]["value"] == ""
    assert f156["reaction"]["status"] == "requires_verification"
    assert f156["reaction"]["source_note"] == (
        "Не указано в записи — заполняет и проверяет специалист"
    )

    f064 = _fields(forms["064-u"])
    assert f064["series_dose"]["value"] == ""
    assert f064["series_dose"]["status"] == "requires_verification"
    assert f064["seq"]["status"] == "requires_verification"


def test_fixed_values_and_transforms_match_contract() -> None:
    record = _record()
    forms = _by_id(build_draft_forms(record))
    f112 = _fields(forms["112-u"])
    f064 = _fields(forms["064-u"])
    f5 = _fields(forms["form-5"])
    jm = _fields(forms["journal-mibp"])

    # fixed + requires_verification (never auto-confirmed)
    assert f112["status"]["status"] == "requires_verification"
    assert "\u0422\u0420\u0415\u0411\u0423\u0415\u0422 \u041f\u0420\u041e\u0412\u0415\u0420\u041a\u0418" in str(f112["status"]["source_note"])  # noqa: E501
    assert "\u0422\u0420\u0415\u0411\u0423\u0415\u0422 \u041f\u0420\u041e\u0412\u0415\u0420\u041a\u0418" in str(f112["status"]["value"]) or f112["status"]["value"]  # non-empty hint  # noqa: E501

    assert f5["count"]["status"] == "requires_verification"
    assert "\u0422\u0420\u0415\u0411\u0423\u0415\u0422 \u041f\u0420\u041e\u0412\u0415\u0420\u041a\u0418" in str(f5["count"]["source_note"])  # noqa: E501

    # date_ru / year_ru
    assert f112["event_date"]["value"] == "15.01.2026"
    assert "\u0417\u0430\u043f\u043e\u043b\u043d\u0435\u043d\u043e \u0438\u0437 \u0437\u0430\u043f\u0438\u0441\u0438" in str(f112["event_date"]["source_note"])  # noqa: E501
    assert "\u043f\u0440\u0435\u043e\u0431\u0440\u0430\u0437\u043e\u0432\u0430\u043d\u0438\u0435 \u0430\u0432\u0442\u043e\u043c\u0430\u0442\u0438\u0447\u0435\u0441\u043a\u043e\u0435" in str(f112["event_date"]["source_note"])  # noqa: E501
    assert f5["period"]["value"] == "2026 \u0433."
    assert f5["period"]["status"] == "filled"

    # join_series_dose
    assert f064["series_dose"]["value"] == "\u0410\u0412-001 / 0,5 \u043c\u043b"
    assert f064["series_dose"]["status"] == "filled"
    assert "\u0421\u0435\u0440\u0438\u044f / \u043f\u0430\u0440\u0442\u0438\u044f" in str(f064["series_dose"]["source_note"])  # noqa: E501
    assert "\u0414\u043e\u0437\u0430 / \u043a\u043e\u043b\u0438\u0447\u0435\u0441\u0442\u0432\u043e" in str(f064["series_dose"]["source_note"])  # noqa: E501

    # journal uses same record values
    assert jm["event_date"]["value"] == "15.01.2026"
    assert jm["vaccine"]["value"] == record["vaccine_name"]


def test_invalid_date_becomes_requires_verification_not_invented() -> None:
    record = _record()
    record["event_date"] = "31.02.2026"
    forms = _by_id(build_draft_forms(record))
    f112 = _fields(forms["112-u"])
    f5 = _fields(forms["form-5"])

    assert f112["event_date"]["value"] == "31.02.2026"
    assert f112["event_date"]["status"] == "requires_verification"
    assert f112["event_date"]["source_note"] == "Не удалось преобразовать поле — ТРЕБУЕТ ПРОВЕРКИ"

    assert f5["period"]["value"] == "31.02.2026"
    assert f5["period"]["status"] == "requires_verification"
    assert f5["period"]["source_note"] == "Не удалось преобразовать поле — ТРЕБУЕТ ПРОВЕРКИ"


def test_deterministic_output_for_same_input() -> None:
    record = _record()
    a = build_draft_forms(copy.deepcopy(record))
    b = build_draft_forms(copy.deepcopy(record))
    assert a == b


def test_rules_load_and_have_expected_shape() -> None:
    rules = load_document_rules()
    labels = get_record_field_labels(rules)
    assert "event_date" in labels
    assert "patient_label" in labels
    assert len(rules["templates"]) == 5
    assert rules["disclaimer"]
    assert "\u0422\u0420\u0415\u0411\u0423\u0415\u0422 \u041f\u0420\u041e\u0412\u0415\u0420\u041a\u0418" in rules["disclaimer"]  # noqa: E501


def test_non_string_and_none_record_values_are_handled_defensively() -> None:
    record = _record()
    record["series"] = None  # type: ignore[assignment]
    record["dose"] = 5  # type: ignore[assignment]
    record["age"] = "   "
    forms = _by_id(build_draft_forms(record))  # type: ignore[arg-type]
    f064 = _fields(forms["064-u"])
    # series None treated as missing, dose coerced to string -> joined
    assert f064["series_dose"]["value"] == "5"
    assert f064["series_dose"]["status"] == "filled"
    f112 = _fields(forms["112-u"])
    assert f112["age"]["value"] == ""
    assert f112["age"]["status"] == "requires_verification"


def test_empty_fixed_value_cannot_be_marked_filled() -> None:
    rules = copy.deepcopy(load_document_rules())
    # Inject a defensive case: fixed_value present but empty, no fixed_status
    rules["templates"][0]["fields"][0] = {
        "key": "x",
        "label": "X",
        "fixed_value": "",
        "required": False,
    }
    forms = build_draft_forms(_record(), rules=rules)
    first = forms[0]["fields"][0]
    assert first["value"] == ""
    assert first["status"] == "requires_verification"
    assert "\u0422\u0420\u0415\u0411\u0423\u0415\u0422 \u041f\u0420\u041e\u0412\u0415\u0420\u041a\u0418" in str(first["source_note"])  # noqa: E501


def test_unknown_transform_is_rejected_by_validation() -> None:
    rules = copy.deepcopy(load_document_rules())
    rules["templates"][0]["fields"][0]["transform"] = "evil_transform"
    # remove fixed_value to make transform relevant
    rules["templates"][0]["fields"][0].pop("fixed_value", None)
    rules["templates"][0]["fields"][0]["source"] = "event_date"
    with pytest.raises(DocumentRulesError, match="transform"):
        from app.services.document_rules import _validate_rules_shape

        _validate_rules_shape(rules)


def test_template_count_must_be_exactly_five() -> None:
    rules = copy.deepcopy(load_document_rules())
    rules["templates"] = rules["templates"][:4]
    with pytest.raises(DocumentRulesError, match="5"):
        from app.services.document_rules import _validate_rules_shape

        _validate_rules_shape(rules)
