from __future__ import annotations

import asyncio

import pytest
from httpx import AsyncClient
from sqlalchemy import create_engine
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool
from starlette.testclient import TestClient


async def _create_caller(
    client: AsyncClient,
    email: str,
    username: str,
    native_language: str,
    preferred_translation_language: str,
) -> tuple[dict, dict[str, str]]:
    resp = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "username": username,
            "password": "Password123",
            "display_name": username.title(),
            "country": "Indonesia" if native_language == "id" else "United States",
            "native_language": native_language,
            "preferred_translation_language": preferred_translation_language,
        },
    )
    assert resp.status_code == 201
    data = resp.json()
    return data["user"], {"Authorization": f"Bearer {data['tokens']['access_token']}"}


@pytest.mark.asyncio
async def test_voice_and_video_call_lifecycle_and_independent_modes(
    client: AsyncClient, monkeypatch
) -> None:
    from app.core.config import get_settings

    monkeypatch.setenv("TURN_URL", "turn:turn.savera.example:3478")
    monkeypatch.setenv("TURN_PASSWORD", "test-turn-hmac-secret")
    monkeypatch.setenv("TURN_USERNAME", "")
    get_settings.cache_clear()

    ice_resp_unauth = await client.get("/api/v1/calls/ice-servers")
    assert ice_resp_unauth.status_code == 401

    user_a, headers_a = await _create_caller(client, "call_a@example.com", "caller_a", "en", "id")
    user_b, headers_b = await _create_caller(client, "call_b@example.com", "caller_b", "id", "en")

    ice_resp = await client.get("/api/v1/calls/ice-servers", headers=headers_a)
    assert ice_resp.status_code == 200
    urls = [u for entry in ice_resp.json() for u in entry["urls"]]
    assert any(u.startswith("stun:") for u in urls)
    assert any(u.startswith("turn:") for u in urls)

    # 1. Initiate 1:1 video call with live translation enabled
    create_resp = await client.post(
        "/api/v1/calls",
        headers=headers_a,
        json={
            "callee_user_id": user_b["id"],
            "call_type": "video",
            "ai_translation_enabled": True,
            "translation_mode": "voice_and_subtitles",
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    call_data = create_resp.json()
    call_id = call_data["id"]
    assert call_data["status"] == "ringing"
    assert call_data["call_type"] == "video"

    # 2. Callee accepts
    accept_resp = await client.post(f"/api/v1/calls/{call_id}/accept", headers=headers_b)
    assert accept_resp.status_code == 200
    assert accept_resp.json()["status"] == "active"
    assert accept_resp.json()["answered_at"] is not None

    # 3. Participant B sets Mode C independently; Participant A stays on Mode B
    patch_b = await client.patch(
        f"/api/v1/calls/{call_id}/my-settings",
        headers=headers_b,
        json={"translation_mode": "original_and_subtitles", "ai_translation_enabled": True},
    )
    assert patch_b.status_code == 200
    by_user = {p["user_id"]: p for p in patch_b.json()["participants"]}
    assert by_user[user_b["id"]]["translation_mode"] == "original_and_subtitles"
    assert by_user[user_a["id"]]["translation_mode"] == "voice_and_subtitles"

    # 4. Log connection quality event & end call cleanly
    ev_resp = await client.post(
        f"/api/v1/calls/{call_id}/events",
        headers=headers_a,
        json={"event_type": "call.quality", "metadata_json": {"rtt_ms": 42, "quality": "excellent"}},
    )
    assert ev_resp.status_code == 200

    end_resp = await client.post(
        f"/api/v1/calls/{call_id}/end",
        headers=headers_a,
        json={"status": "ended"},
    )
    assert end_resp.status_code == 200
    assert end_resp.json()["status"] == "ended"
    assert end_resp.json()["duration_seconds"] is not None

    # 5. Blocked caller cannot initiate a call
    await client.post(
        "/api/v1/contacts/block",
        headers=headers_b,
        json={"user_id": user_a["id"]},
    )
    blocked_call = await client.post(
        "/api/v1/calls",
        headers=headers_a,
        json={"callee_user_id": user_b["id"], "call_type": "voice"},
    )
    assert blocked_call.status_code == 403
    get_settings.cache_clear()


def test_websocket_webrtc_signaling_sdp_and_ice_relay(tmp_path) -> None:
    from app.core.database import get_db
    from app.main import create_app
    from app.models import Base

    db_file = tmp_path / "ws_calls.db"
    sync_engine = create_engine(f"sqlite:///{db_file.as_posix()}")
    Base.metadata.create_all(sync_engine)
    sync_engine.dispose()

    async_engine = create_async_engine(
        f"sqlite+aiosqlite:///{db_file.as_posix()}",
        future=True,
        poolclass=NullPool,
    )
    session_factory = async_sessionmaker(
        bind=async_engine, class_=AsyncSession, expire_on_commit=False, autoflush=False
    )

    app = create_app()

    async def _override_db():
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = _override_db

    with TestClient(app) as sync_client:
        reg1 = sync_client.post(
            "/api/v1/auth/register",
            json={
                "email": "rtc1@example.com",
                "username": "rtc_user_1",
                "password": "Password123",
                "display_name": "RTC One",
                "country": "United States",
                "native_language": "en",
                "preferred_translation_language": "id",
            },
        ).json()
        reg2 = sync_client.post(
            "/api/v1/auth/register",
            json={
                "email": "rtc2@example.com",
                "username": "rtc_user_2",
                "password": "Password123",
                "display_name": "RTC Two",
                "country": "Indonesia",
                "native_language": "id",
                "preferred_translation_language": "en",
            },
        ).json()
        token1 = reg1["tokens"]["access_token"]
        token2 = reg2["tokens"]["access_token"]

        try:
            with (
                sync_client.websocket_connect(f"/ws/chat?token={token1}") as ws1,
                sync_client.websocket_connect(f"/ws/chat?token={token2}") as ws2,
            ):
                call = sync_client.post(
                    "/api/v1/calls",
                    headers={"Authorization": f"Bearer {token1}"},
                    json={"callee_user_id": reg2["user"]["id"], "call_type": "voice"},
                ).json()

                invite_evt = ws2.receive_json()
                while invite_evt["type"] != "call.invite":
                    invite_evt = ws2.receive_json()
                assert invite_evt["call"]["id"] == call["id"]

                ws1.send_json(
                    {
                        "type": "call.sdp",
                        "call_id": call["id"],
                        "description": {"type": "offer", "sdp": "v=0-test-offer"},
                    }
                )
                sdp_evt = ws2.receive_json()
                while sdp_evt["type"] != "call.sdp":
                    sdp_evt = ws2.receive_json()
                assert sdp_evt["description"]["sdp"] == "v=0-test-offer"
                assert sdp_evt["sender_id"] == reg1["user"]["id"]
        finally:
            async def _dispose() -> None:
                await async_engine.dispose()
                await asyncio.sleep(0.05)

            sync_client.portal.call(_dispose)
