from __future__ import annotations

import pytest
from httpx import AsyncClient

from app.core.email import email_service


def _register_payload(**overrides):
    base = {
        "email": "arya@example.com",
        "username": "arya_dev",
        "password": "StrongPassword123",
        "display_name": "Arya Pratama",
        "country": "Indonesia",
        "native_language": "id",
        "preferred_translation_language": "en",
        "bio": "Learning across cultures",
        "device": {
            "device_identifier": "pixel-8-emu",
            "platform": "android",
            "device_name": "Pixel 8 Emulator",
            "app_version": "0.1.0",
        },
    }
    base.update(overrides)
    return base


@pytest.mark.asyncio
async def test_register_verify_login_refresh_rotation_and_logout(client: AsyncClient) -> None:
    # 1. Register
    reg_resp = await client.post("/api/v1/auth/register", json=_register_payload())
    assert reg_resp.status_code == 201, reg_resp.text
    reg_data = reg_resp.json()
    assert reg_data["user"]["username"] == "arya_dev"
    assert reg_data["user"]["native_language"] == "id"
    assert reg_data["user"]["preferred_translation_language"] == "en"
    assert reg_data["email_verification_required"] is True
    assert len(email_service.dev_outbox) == 1

    verification_code = email_service.dev_outbox[0].metadata["token"]

    # 2. Verify email with invalid code fails, then valid code succeeds
    bad_verify = await client.post(
        "/api/v1/auth/verify-email",
        json={"email": "arya@example.com", "token": "000000"},
    )
    assert bad_verify.status_code == 400

    good_verify = await client.post(
        "/api/v1/auth/verify-email",
        json={"email": "arya@example.com", "token": verification_code},
    )
    assert good_verify.status_code == 200
    assert good_verify.json()["is_email_verified"] is True

    # 3. Login by username
    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"identifier": "arya_dev", "password": "StrongPassword123"},
    )
    assert login_resp.status_code == 200
    login_data = login_resp.json()
    assert login_data["email_verification_required"] is False
    refresh_1 = login_data["tokens"]["refresh_token"]

    # 4. Refresh token rotation
    refresh_resp = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": refresh_1},
    )
    assert refresh_resp.status_code == 200
    refresh_2 = refresh_resp.json()["tokens"]["refresh_token"]
    access_2 = refresh_resp.json()["tokens"]["access_token"]
    assert refresh_2 != refresh_1

    # 5. Reuse of rotated refresh_1 triggers family revocation
    reuse_resp = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": refresh_1},
    )
    assert reuse_resp.status_code == 401

    revoked_family_resp = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": refresh_2},
    )
    assert revoked_family_resp.status_code == 401

    # 6. Logout succeeds with valid access token
    logout_resp = await client.post(
        "/api/v1/auth/logout",
        json={},
        headers={"Authorization": f"Bearer {access_2}"},
    )
    assert logout_resp.status_code == 200


@pytest.mark.asyncio
async def test_duplicate_registration_and_language_validation(client: AsyncClient) -> None:
    first = await client.post("/api/v1/auth/register", json=_register_payload())
    assert first.status_code == 201

    dup_email = await client.post(
        "/api/v1/auth/register",
        json=_register_payload(username="other_user"),
    )
    assert dup_email.status_code == 409

    dup_username = await client.post(
        "/api/v1/auth/register",
        json=_register_payload(email="other@example.com"),
    )
    assert dup_username.status_code == 409

    unreleased_lang = await client.post(
        "/api/v1/auth/register",
        json=_register_payload(
            email="third@example.com",
            username="third_user",
            native_language="ja",
        ),
    )
    assert unreleased_lang.status_code == 400


@pytest.mark.asyncio
async def test_password_recovery_flow_and_google_unconfigured(client: AsyncClient) -> None:
    await client.post("/api/v1/auth/register", json=_register_payload())
    email_service.clear_dev_outbox()

    forgot_resp = await client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "arya@example.com"},
    )
    assert forgot_resp.status_code == 200
    assert len(email_service.dev_outbox) == 1
    reset_token = email_service.dev_outbox[0].metadata["token"]

    reset_resp = await client.post(
        "/api/v1/auth/reset-password",
        json={
            "email": "arya@example.com",
            "token": reset_token,
            "new_password": "NewPassword456",
        },
    )
    assert reset_resp.status_code == 200

    old_login = await client.post(
        "/api/v1/auth/login",
        json={"identifier": "arya@example.com", "password": "StrongPassword123"},
    )
    assert old_login.status_code == 401

    new_login = await client.post(
        "/api/v1/auth/login",
        json={"identifier": "arya@example.com", "password": "NewPassword456"},
    )
    assert new_login.status_code == 200

    google_resp = await client.post(
        "/api/v1/auth/google",
        json={"id_token": "x" * 30},
    )
    assert google_resp.status_code == 501


@pytest.mark.asyncio
async def test_demo_profiles_seeding_and_dev_guard(
    client: AsyncClient, db_session, monkeypatch
) -> None:
    from app.ai.interfaces import TranslationProvider, TranslationResult
    from app.ai.registry import ai_registry, register_phase2_ai_providers
    from app.core.config import get_settings
    from app.services.demo_seed import DEMO_PASSWORD, ensure_demo_profiles, list_demo_profiles

    # Non-development mode hides demo quick-login credentials
    hidden_resp = await client.get("/api/v1/auth/demo-profiles")
    assert hidden_resp.status_code == 200
    assert hidden_resp.json() == []

    # Development mode exposes configured demo profiles
    monkeypatch.setenv("APP_ENV", "development")
    get_settings.cache_clear()
    try:
        dev_profiles = list_demo_profiles()
        assert [p.username for p in dev_profiles] == ["alice_demo", "budi_demo"]
    finally:
        monkeypatch.setenv("APP_ENV", "test")
        get_settings.cache_clear()

    register_phase2_ai_providers()

    class _FastDemoMT(TranslationProvider):
        name = "test-demo-mt"

        async def translate(
            self,
            text: str,
            source_language: str,
            target_language: str,
            context_turns: list[str] | None = None,
        ) -> TranslationResult:
            del context_turns
            return TranslationResult(
                source_text=text,
                translated_text=f"[{source_language}->{target_language}] {text}",
                source_language=source_language,
                target_language=target_language,
                provider_name=self.name,
                processing_ms=1.0,
            )

    monkeypatch.setitem(ai_registry.mt_providers, "nllb", _FastDemoMT())

    # Idempotent demo seed creates verified users, friendship, and bilingual conversation
    seeded_first = await ensure_demo_profiles(db_session)
    seeded_second = await ensure_demo_profiles(db_session)
    assert [u.username for u in seeded_first] == ["alice_demo", "budi_demo"]
    assert [u.id for u in seeded_second] == [u.id for u in seeded_first]

    login_alice = await client.post(
        "/api/v1/auth/login",
        json={"identifier": "alice_demo", "password": DEMO_PASSWORD},
    )
    assert login_alice.status_code == 200
    alice_data = login_alice.json()
    assert alice_data["email_verification_required"] is False
    alice_headers = {"Authorization": f"Bearer {alice_data['tokens']['access_token']}"}

    convos = await client.get("/api/v1/conversations", headers=alice_headers)
    assert convos.status_code == 200
    assert len(convos.json()["items"]) == 1
    convo_id = convos.json()["items"][0]["id"]

    msgs = await client.get(f"/api/v1/conversations/{convo_id}/messages", headers=alice_headers)
    assert msgs.status_code == 200
    items = msgs.json()["items"]
    assert len(items) == 2
    assert items[0]["original_text"] == "Hey! How was your day?"
    assert items[0]["translations"][0]["target_language"] == "id"
    assert items[1]["original_text"] == "Hari ini menyenangkan. Aku pergi jalan-jalan."
    assert items[1]["translations"][0]["target_language"] == "en"

