from fastapi.testclient import TestClient

from app.services.model_registry import MODEL_REGISTRY, list_models

REQUIRED_IDS = {
    "medgemma-2-26b",
    "medgemma-2-e4b",
    "radar-32b",
    "qwen3.5-2b-medvl",
    "qvac-visionpsy2-490m",
    "qvac-visionpsy2-850m",
    "bge-m3",
    "embeddinggemma-biomed",
    "faster-whisper",
    "silero-tts",
    "vision-mock",
}


def test_registry_contains_required_models_without_duplicates() -> None:
    ids = [model.id for model in MODEL_REGISTRY]

    assert REQUIRED_IDS <= set(ids)
    assert len(ids) == len(set(ids))


def test_registry_entries_have_limitations_and_license_notes() -> None:
    for model in MODEL_REGISTRY:
        assert model.limitations_ru
        assert model.license_note
        assert model.description_ru


def test_models_endpoint_returns_registry(client: TestClient) -> None:
    response = client.get("/api/models")

    assert response.status_code == 200
    payload = response.json()
    assert len(payload) == len(MODEL_REGISTRY)

    by_id = {item["id"]: item for item in payload}
    assert by_id["medgemma-2-26b"]["deployment"] == "server"
    assert by_id["medgemma-2-e4b"]["deployment"] == "edge"
    assert by_id["qwen3.5-2b-medvl"]["modality"] == "vision"
    assert (
        by_id["qwen3.5-2b-medvl"]["source_url"]
        == "https://huggingface.co/OpenMed/Qwen3.5-2B-MedVL"
    )
    assert by_id["qvac-visionpsy2-490m"]["deployment"] == "device"
    assert "apache" in by_id["qvac-visionpsy2-490m"]["license_note"].lower()
    assert (
        by_id["qvac-visionpsy2-490m"]["source_url"]
        == "https://huggingface.co/blog/qvac/visionpsy2-blog"
    )
    assert by_id["bge-m3"]["modality"] == "embedding"
    assert by_id["faster-whisper"]["modality"] == "asr"
    assert by_id["silero-tts"]["modality"] == "tts"

    radar = by_id["radar-32b"]
    assert radar["status"] == "candidate"
    assert radar["modality"] == "text"
    assert radar["deployment"] == "server"
    assert radar["local"] is True
    assert radar["source_url"] is None
    assert "требует проверки" in radar["license_note"].lower()
    assert "не автодиагноз" in radar["role"].lower()
    assert "профиль b" in radar["limitations_ru"].lower()

    emb_biomed = by_id["embeddinggemma-biomed"]
    assert emb_biomed["status"] == "candidate"
    assert emb_biomed["modality"] == "embedding"
    assert emb_biomed["deployment"] == "edge"
    assert emb_biomed["vendor"] == "Google DeepMind"
    assert (
        emb_biomed["source_url"]
        == "https://huggingface.co/google/embeddinggemma-biomed"
    )
    assert "health ai developer foundations" in emb_biomed["license_note"].lower()
    assert "не диагноз" in emb_biomed["role"].lower()


def test_health_reports_edition_and_registry(client: TestClient) -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    data = response.json()
    assert data["edition"] == "campus"
    assert data["clinic_enabled"] is False
    assert data["vision_provider"] == "mock"
    assert data["models_count"] == len(list_models())
