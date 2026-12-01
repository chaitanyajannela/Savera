from __future__ import annotations

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_root_and_health_endpoints(client: AsyncClient) -> None:
    root_resp = await client.get("/")
    assert root_resp.status_code == 200
    assert root_resp.json()["service"] == "SAVERA"
    assert root_resp.json()["docs"] == "/docs"

    api_resp = await client.get("/api")
    assert api_resp.status_code == 200
    assert api_resp.json()["service"] == "SAVERA"

    resp = await client.get("/api/v1/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["service"] == "SAVERA"
    assert data["database"] == "connected"
    assert data["status"] == "ok"
    assert data["phase"] == "phase_2_messaging_translation"


@pytest.mark.asyncio
async def test_languages_endpoint_gates_untested_languages(client: AsyncClient) -> None:
    resp = await client.get("/api/v1/languages")
    assert resp.status_code == 200
    data = resp.json()
    assert data["google_oauth_enabled"] is False
    by_code = {item["code"]: item for item in data["languages"]}

    assert {"en", "id"}.issubset(by_code.keys())
    assert by_code["en"]["release_tier"] == "initial"
    assert by_code["id"]["release_tier"] == "initial"
    assert by_code["en"]["profile_selectable"] is True
    assert by_code["id"]["profile_selectable"] is True
    assert by_code["en"]["mt_verified"] is True
    assert by_code["id"]["mt_verified"] is True
    assert by_code["en"]["stt_verified"] is False
    assert by_code["id"]["stt_verified"] is False
    assert by_code["en"]["tts_verified"] is False
    assert by_code["id"]["tts_verified"] is False

    # Live voice translation readiness remains False until Phase 5 STT+MT+TTS tests pass
    for code in ("en", "id", "hi", "te", "es", "fr", "de", "ja", "ko", "pt"):
        assert code in by_code
        assert by_code[code]["is_live_translation_ready"] is False
    for planned_code in ("hi", "te", "es", "fr", "de", "ja", "ko", "pt"):
        assert by_code[planned_code]["release_tier"] == "planned"
        assert by_code[planned_code]["profile_selectable"] is False
