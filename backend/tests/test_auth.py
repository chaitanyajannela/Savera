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
