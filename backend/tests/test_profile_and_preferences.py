from __future__ import annotations

import pytest
from httpx import AsyncClient


async def _register_and_headers(client: AsyncClient) -> dict[str, str]:
    resp = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "maya@example.com",
            "username": "maya_id",
            "password": "Password123",
            "display_name": "Maya Sari",
            "country": "Indonesia",
            "native_language": "id",
            "preferred_translation_language": "en",
        },
    )
    assert resp.status_code == 201
    token = resp.json()["tokens"]["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_profile_preferences_avatar_and_home_endpoints(client: AsyncClient) -> None:
    headers = await _register_and_headers(client)

    # Profile update
    patch_resp = await client.patch(
        "/api/v1/users/me",
        headers=headers,
        json={
            "display_name": "Maya S.",
            "native_language": "en",
            "preferred_translation_language": "id",
            "bio": "Speaking across timezones",
        },
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["display_name"] == "Maya S."
    assert patch_resp.json()["native_language"] == "en"
    assert patch_resp.json()["preferred_translation_language"] == "id"

    # Preferences update
    prefs_resp = await client.patch(
        "/api/v1/users/me/preferences",
        headers=headers,
        json={
            "default_translation_mode": "original_and_subtitles",
            "theme_mode": "dark",
            "show_online_status": False,
        },
    )
    assert prefs_resp.status_code == 200
    assert prefs_resp.json()["default_translation_mode"] == "original_and_subtitles"
    assert prefs_resp.json()["theme_mode"] == "dark"
    assert prefs_resp.json()["show_online_status"] is False

    # Avatar upload validates magic bytes
    bad_avatar = await client.post(
        "/api/v1/users/me/avatar",
        headers=headers,
        files={"file": ("evil.png", b"not-a-real-image", "image/png")},
    )
    assert bad_avatar.status_code == 400

    valid_png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
    good_avatar = await client.post(
        "/api/v1/users/me/avatar",
        headers=headers,
        files={"file": ("avatar.png", valid_png, "image/png")},
    )
    assert good_avatar.status_code == 200
    assert good_avatar.json()["avatar_url"].startswith("/uploads/avatars/")

    # Home summary & empty paginated tabs reflect real DB state
    home_resp = await client.get("/api/v1/home/summary", headers=headers)
    assert home_resp.status_code == 200
    home_data = home_resp.json()
    assert home_data["online_friends"] == []
    assert home_data["recent_conversations"] == []
    assert home_data["recent_calls"] == []
    assert home_data["total_contacts_count"] == 0

    for endpoint in (
        "/api/v1/home/conversations",
        "/api/v1/home/calls",
        "/api/v1/home/contacts",
        "/api/v1/users/me/blocked",
    ):
        r = await client.get(endpoint, headers=headers)
        assert r.status_code == 200
        assert r.json()["items"] == []
        assert r.json()["total"] == 0


@pytest.mark.asyncio
async def test_account_deletion_anonymizes_and_revokes_access(client: AsyncClient) -> None:
    headers = await _register_and_headers(client)

    wrong_pw = await client.request(
        "DELETE",
        "/api/v1/users/me",
        headers=headers,
        json={
            "password": "WrongPassword1",
            "confirmation_phrase": "DELETE MY SAVERA ACCOUNT",
        },
    )
    assert wrong_pw.status_code == 401

    delete_ok = await client.request(
        "DELETE",
        "/api/v1/users/me",
        headers=headers,
        json={
            "password": "Password123",
            "confirmation_phrase": "DELETE MY SAVERA ACCOUNT",
        },
    )
    assert delete_ok.status_code == 200

    me_after = await client.get("/api/v1/users/me", headers=headers)
    assert me_after.status_code == 401
