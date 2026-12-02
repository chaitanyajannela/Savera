from __future__ import annotations

import asyncio
import uuid
from pathlib import Path

import pytest
from httpx import AsyncClient
from sqlalchemy import create_engine, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool
from starlette.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.ai.interfaces import TranslationProvider, TranslationResult
from app.ai.registry import ai_registry, register_phase2_ai_providers
from app.core.config import Settings, get_settings
from app.core.encryption import (
    MEDIA_MAGIC_HEADER,
    TEXT_ENVELOPE_PREFIX,
    EncryptionError,
    decrypt_bytes,
    decrypt_text,
    encrypt_bytes,
    encrypt_text,
    ephemeral_call_vault,
)


def test_aes256_gcm_hkdf_and_tamper_detection(monkeypatch) -> None:
    monkeypatch.setenv("DATA_ENCRYPTION_KEY", "test-master-encryption-key-at-least-32-chars")
    get_settings.cache_clear()

    c1 = encrypt_text("Sensitive private message")
    c2 = encrypt_text("Sensitive private message")
    assert c1.startswith(TEXT_ENVELOPE_PREFIX)
    assert c2.startswith(TEXT_ENVELOPE_PREFIX)
    assert c1 != c2  # Random per-message 96-bit nonce prevents ciphertext correlation
    assert decrypt_text(c1) == "Sensitive private message"
    assert decrypt_text("legacy plain row") == "legacy plain row"

    # Flip one character inside authenticated ciphertext -> must reject with EncryptionError
    tampered = c1[:-2] + ("A" if c1[-2] != "A" else "B") + c1[-1]
    with pytest.raises(EncryptionError):
        decrypt_text(tampered)

    raw_bytes = b"\x89PNG\r\n\x1a\n" + b"secret-media-payload"
    sealed = encrypt_bytes(raw_bytes)
    assert sealed.startswith(MEDIA_MAGIC_HEADER)
    assert b"secret-media-payload" not in sealed
    assert decrypt_bytes(sealed) == raw_bytes

    tampered_blob = sealed[:-1] + bytes([sealed[-1] ^ 0xFF])
    with pytest.raises(EncryptionError):
        decrypt_bytes(tampered_blob)

    # Ephemeral call session vault creates, seals, opens, and zeroizes key material
    call_id = uuid.uuid4()
    ephemeral_call_vault.create_key(call_id)
    assert ephemeral_call_vault.has_key(call_id)
    key_ref = ephemeral_call_vault._keys[call_id]
    sealed_pcm = ephemeral_call_vault.seal_ephemeral_frame(call_id, b"\x01\x02" * 64)
    assert sealed_pcm != b"\x01\x02" * 64
    assert ephemeral_call_vault.open_ephemeral_frame(call_id, sealed_pcm) == b"\x01\x02" * 64
    ephemeral_call_vault.destroy_key(call_id)
    assert not ephemeral_call_vault.has_key(call_id)
    assert all(b == 0 for b in key_ref)

    with pytest.raises(RuntimeError):
        Settings(app_env="production", jwt_secret_key="short", data_encryption_key="x" * 40).validate_production_secrets()
    with pytest.raises(RuntimeError):
        Settings(app_env="production", jwt_secret_key="x" * 48, data_encryption_key="").validate_production_secrets()

    get_settings.cache_clear()


@pytest.mark.asyncio
async def test_database_at_rest_and_attachments_encrypted_transparently(
    client: AsyncClient, db_session: AsyncSession, monkeypatch
) -> None:
    register_phase2_ai_providers()

    class _FastMT(TranslationProvider):
        name = "fast-test-mt"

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
                translated_text=f"ID:{text}",
                source_language=source_language,
                target_language=target_language,
                provider_name=self.name,
                processing_ms=1.0,
            )

    monkeypatch.setitem(ai_registry.mt_providers, "nllb", _FastMT())

    r1 = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "enc1@example.com",
            "username": "enc_alice",
            "password": "Password123",
            "display_name": "Enc Alice",
            "country": "United States",
            "native_language": "en",
            "preferred_translation_language": "id",
        },
    )
    r2 = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "enc2@example.com",
            "username": "enc_budi",
            "password": "Password123",
            "display_name": "Enc Budi",
            "country": "Indonesia",
            "native_language": "id",
            "preferred_translation_language": "en",
        },
    )
    assert r1.status_code == 201 and r2.status_code == 201
    h1 = {"Authorization": f"Bearer {r1.json()['tokens']['access_token']}"}
    h2 = {"Authorization": f"Bearer {r2.json()['tokens']['access_token']}"}

    convo = (
        await client.post(
            "/api/v1/conversations/direct",
            headers=h1,
            json={"peer_user_id": r2.json()["user"]["id"]},
        )
    ).json()

    secret_phrase = "Top secret passphrase alpha-99"
    msg_resp = await client.post(
        f"/api/v1/conversations/{convo['id']}/messages",
        headers=h1,
        json={"message_type": "text", "original_text": secret_phrase},
    )
    assert msg_resp.status_code == 201
    assert msg_resp.json()["original_text"] == secret_phrase
    assert msg_resp.json()["translations"][0]["translated_text"] == f"ID:{secret_phrase}"

    # Verify raw database rows store ciphertext rather than readable plaintext
    raw_msg = (
        await db_session.execute(
            text("SELECT original_text FROM messages WHERE id = :mid"),
            {"mid": msg_resp.json()["id"].replace("-", "")},
        )
    ).scalar_one_or_none()
    if raw_msg is None:
        raw_msg = (
            await db_session.execute(text("SELECT original_text FROM messages"))
        ).scalar_one()
    assert raw_msg.startswith(TEXT_ENVELOPE_PREFIX)
    assert "alpha-99" not in raw_msg

    raw_trans = (
        await db_session.execute(text("SELECT translated_text FROM message_translations"))
    ).scalar_one()
    assert raw_trans.startswith(TEXT_ENVELOPE_PREFIX)
    assert "alpha-99" not in raw_trans

    # Decrypted search still finds messages transparently via API
    search_resp = await client.get(
        f"/api/v1/conversations/{convo['id']}/messages/search?q=alpha-99",
        headers=h2,
    )
    assert search_resp.status_code == 200
    assert len(search_resp.json()) == 1
    assert search_resp.json()[0]["original_text"] == secret_phrase

    # Encrypted attachment on disk, transparently decrypted when served
    png_bytes = b"\x89PNG\r\n\x1a\n" + b"ENCRYPTED-AT-REST-CHECK"
    upload_resp = await client.post(
        f"/api/v1/conversations/{convo['id']}/attachments",
        headers=h1,
        data={"attachment_type": "image"},
        files={"file": ("secret.png", png_bytes, "image/png")},
    )
    assert upload_resp.status_code == 201
    storage_key = upload_resp.json()["attachments"][0]["storage_key"]
    rel_disk_path = storage_key.removeprefix("/uploads/")
    disk_file = Path(get_settings().local_upload_dir) / rel_disk_path
    on_disk_raw = disk_file.read_bytes()
    assert on_disk_raw.startswith(MEDIA_MAGIC_HEADER)
    assert b"ENCRYPTED-AT-REST-CHECK" not in on_disk_raw

    fetch_resp = await client.get(storage_key)
    assert fetch_resp.status_code == 200
    assert fetch_resp.content == png_bytes
    assert fetch_resp.headers["x-content-type-options"] == "nosniff"
    assert fetch_resp.headers["cache-control"] == "private, no-store"


@pytest.mark.asyncio
async def test_http_security_headers_and_path_traversal_guard(client: AsyncClient) -> None:
    resp = await client.get("/api/v1/health")
    assert resp.status_code == 200
    assert resp.headers["x-content-type-options"] == "nosniff"
    assert resp.headers["x-frame-options"] == "DENY"
    assert resp.headers["referrer-policy"] == "no-referrer"
    assert resp.headers["cross-origin-opener-policy"] == "same-origin"
    assert "geolocation=()" in resp.headers["permissions-policy"]
    assert resp.headers["cache-control"] == "private, no-store"

    traversal = await client.get("/uploads/../app/core/config.py")
    assert traversal.status_code in {400, 404}


def test_websocket_rejects_oversized_frame_with_1009(tmp_path) -> None:
    from app.core.database import get_db
    from app.main import create_app
    from app.models import Base

    db_file = tmp_path / "ws_sec.db"
    sync_engine = create_engine(f"sqlite:///{db_file.as_posix()}")
    Base.metadata.create_all(sync_engine)
    sync_engine.dispose()

    async_engine = create_async_engine(
        f"sqlite+aiosqlite:///{db_file.as_posix()}", future=True, poolclass=NullPool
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
        reg = sync_client.post(
            "/api/v1/auth/register",
            json={
                "email": "wssec@example.com",
                "username": "ws_sec_user",
                "password": "Password123",
                "display_name": "WS Sec",
                "country": "United States",
                "native_language": "en",
                "preferred_translation_language": "id",
            },
        ).json()
        token = reg["tokens"]["access_token"]
        try:
            with sync_client.websocket_connect(f"/ws/chat?token={token}") as ws:
                ws.send_text("{" + '"pad":"' + ("x" * 70000) + '"}')
                with pytest.raises(WebSocketDisconnect) as exc_info:
                    ws.receive_text()
                assert exc_info.value.code == 1009
        finally:
            async def _dispose() -> None:
                await async_engine.dispose()
                await asyncio.sleep(0.05)

            sync_client.portal.call(_dispose)
