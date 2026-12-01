from __future__ import annotations

import uuid

import pytest
from httpx import AsyncClient
from starlette.testclient import TestClient

from app.ai.interfaces import TranslationProvider, TranslationResult
from app.ai.lang_id_lingua import LinguaLanguageIDProvider
from app.ai.mt_nllb import NLLBTranslationProvider
from app.ai.registry import ai_registry, register_phase2_ai_providers


async def _create_user(
    client: AsyncClient,
    email: str,
    username: str,
    display_name: str,
    native_language: str,
    preferred_translation_language: str,
) -> tuple[dict, dict[str, str]]:
    resp = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "username": username,
            "password": "Password123",
            "display_name": display_name,
            "country": "Indonesia" if native_language == "id" else "United States",
            "native_language": native_language,
            "preferred_translation_language": preferred_translation_language,
        },
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    headers = {"Authorization": f"Bearer {data['tokens']['access_token']}"}
    return data["user"], headers


@pytest.mark.asyncio
async def test_lingua_language_detection_english_and_indonesian() -> None:
    provider = LinguaLanguageIDProvider()
    lang_en, conf_en = await provider.identify_language(
        b"", text_hint="Hey! How was your day today?"
    )
    lang_id, conf_id = await provider.identify_language(
        b"", text_hint="Aku sangat senang berbicara denganmu hari ini."
    )
    assert lang_en == "en"
    assert conf_en > 0.5
    assert lang_id == "id"
    assert conf_id > 0.5


@pytest.mark.asyncio
async def test_private_messaging_lifecycle_and_attachments(
    client: AsyncClient, monkeypatch
) -> None:
    # Keep attachment & messaging test fast while verifying real Lingua ID and TranslationProvider wiring
    register_phase2_ai_providers()

    class _FastVerifiedMT(TranslationProvider):
        name = "test-mt-provider"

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

    monkeypatch.setitem(ai_registry.mt_providers, "nllb", _FastVerifiedMT())

    user_en, headers_en = await _create_user(
        client, "alice@example.com", "alice_en", "Alice Morgan", "en", "id"
    )
    user_id, headers_id = await _create_user(
        client, "budi@example.com", "budi_id", "Budi Santoso", "id", "en"
    )
    user_other, headers_other = await _create_user(
        client, "clara@example.com", "clara_es", "Clara Ruiz", "en", "id"
    )

    # 1. Private user search
    search_resp = await client.get("/api/v1/users/search?q=budi", headers=headers_en)
    assert search_resp.status_code == 200
    assert [u["username"] for u in search_resp.json()] == ["budi_id"]

    # 2. Direct 1:1 conversation creation & deduplication
    c1 = await client.post(
        "/api/v1/conversations/direct",
        headers=headers_en,
        json={"peer_user_id": user_id["id"]},
    )
    assert c1.status_code == 201
    convo_id = c1.json()["id"]

    c2 = await client.post(
        "/api/v1/conversations/direct",
        headers=headers_id,
        json={"peer_user_id": user_en["id"]},
    )
    assert c2.status_code == 201
    assert c2.json()["id"] == convo_id

    # Non-member cannot inspect private conversation
    forbidden = await client.get(f"/api/v1/conversations/{convo_id}", headers=headers_other)
    assert forbidden.status_code == 404

    # 3. Send message from English speaker -> auto-translated for Indonesian recipient while original preserved
    client_msg_id = str(uuid.uuid4())
    msg_resp = await client.post(
        f"/api/v1/conversations/{convo_id}/messages",
        headers=headers_en,
        json={
            "message_type": "text",
            "original_text": "Hey! How was your day?",
            "client_message_id": client_msg_id,
        },
    )
    assert msg_resp.status_code == 201, msg_resp.text
    msg_data = msg_resp.json()
    assert msg_data["original_text"] == "Hey! How was your day?"
    assert msg_data["detected_language"] == "en"
    assert len(msg_data["translations"]) == 1
    assert msg_data["translations"][0]["target_language"] == "id"

    # Idempotent client_message_id resend returns same message without duplication
    dup_resp = await client.post(
        f"/api/v1/conversations/{convo_id}/messages",
        headers=headers_en,
        json={
            "message_type": "text",
            "original_text": "Hey! How was your day?",
            "client_message_id": client_msg_id,
        },
    )
    assert dup_resp.status_code == 201
    assert dup_resp.json()["id"] == msg_data["id"]

    # 4. Reply, React, Edit, Search, Read Receipt, Pin
    reply_resp = await client.post(
        f"/api/v1/conversations/{convo_id}/messages",
        headers=headers_id,
        json={
            "message_type": "text",
            "original_text": "Hari ini menyenangkan, terima kasih!",
            "reply_to_id": msg_data["id"],
        },
    )
    assert reply_resp.status_code == 201
    reply_data = reply_resp.json()
    assert reply_data["reply_to"]["id"] == msg_data["id"]
    assert reply_data["detected_language"] == "id"
    assert reply_data["translations"][0]["target_language"] == "en"

    react_resp = await client.post(
        f"/api/v1/conversations/{convo_id}/messages/{msg_data['id']}/reactions",
        headers=headers_id,
        json={"emoji": "❤️"},
    )
    assert react_resp.status_code == 200
    assert react_resp.json()["reactions"][0]["emoji"] == "❤️"
    assert react_resp.json()["reactions"][0]["count"] == 1

    edit_resp = await client.patch(
        f"/api/v1/conversations/{convo_id}/messages/{msg_data['id']}",
        headers=headers_en,
        json={"original_text": "Hey! How was your afternoon?"},
    )
    assert edit_resp.status_code == 200
    assert edit_resp.json()["is_edited"] is True
    assert edit_resp.json()["original_text"] == "Hey! How was your afternoon?"

    search_msgs = await client.get(
        f"/api/v1/conversations/{convo_id}/messages/search?q=afternoon",
        headers=headers_id,
    )
    assert search_msgs.status_code == 200
    assert len(search_msgs.json()) == 1

    read_resp = await client.post(
        f"/api/v1/conversations/{convo_id}/read",
        headers=headers_id,
        json={"last_read_message_id": reply_data["id"]},
    )
    assert read_resp.status_code == 200

    pin_resp = await client.patch(
        f"/api/v1/conversations/{convo_id}/pin",
        headers=headers_en,
        json={"enabled": True},
    )
    assert pin_resp.status_code == 200
    assert pin_resp.json()["is_pinned"] is True

    # 5. Attachments (image, voice note, reject .exe)
    valid_png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
    img_resp = await client.post(
        f"/api/v1/conversations/{convo_id}/attachments",
        headers=headers_en,
        data={"attachment_type": "image", "caption": "Look at this sunset"},
        files={"file": ("sunset.png", valid_png, "image/png")},
    )
    assert img_resp.status_code == 201
    assert img_resp.json()["attachments"][0]["attachment_type"] == "image"

    voice_resp = await client.post(
        f"/api/v1/conversations/{convo_id}/attachments",
        headers=headers_id,
        data={"attachment_type": "voice", "duration_ms": "2400"},
        files={"file": ("voice.wav", b"RIFF\x00\x00\x00\x00WAVEfmt ", "audio/wav")},
    )
    assert voice_resp.status_code == 201
    assert voice_resp.json()["attachments"][0]["duration_ms"] == 2400

    evil_resp = await client.post(
        f"/api/v1/conversations/{convo_id}/attachments",
        headers=headers_en,
        data={"attachment_type": "file"},
        files={"file": ("malware.exe", b"MZ\x90\x00", "application/octet-stream")},
    )
    assert evil_resp.status_code == 400

    # 6. Private group chat & forwarding
    grp_resp = await client.post(
        "/api/v1/conversations/group",
        headers=headers_en,
        json={"title": "Jakarta Trip", "member_ids": [user_id["id"], user_other["id"]]},
    )
    assert grp_resp.status_code == 201
    grp_id = grp_resp.json()["id"]
    assert grp_resp.json()["conversation_type"] == "group"

    fwd_resp = await client.post(
        f"/api/v1/conversations/{convo_id}/messages/{msg_data['id']}/forward",
        headers=headers_en,
        json={"target_conversation_id": grp_id},
    )
    assert fwd_resp.status_code == 201
    assert fwd_resp.json()["forwarded_from_id"] == msg_data["id"]

    # 7. Delete message
    del_resp = await client.delete(
        f"/api/v1/conversations/{convo_id}/messages/{msg_data['id']}",
        headers=headers_en,
    )
    assert del_resp.status_code == 200
    assert del_resp.json()["deleted_at"] is not None
    assert del_resp.json()["original_text"] is None


@pytest.mark.asyncio
async def test_translation_failure_gracefully_preserves_message(
    client: AsyncClient, monkeypatch
) -> None:
    register_phase2_ai_providers()

    class _FailingMT(TranslationProvider):
        name = "failing-mt"

        async def translate(
            self,
            text: str,
            source_language: str,
            target_language: str,
            context_turns: list[str] | None = None,
        ) -> TranslationResult:
            del text, source_language, target_language, context_turns
            raise RuntimeError("Model unavailable")

    monkeypatch.setitem(ai_registry.mt_providers, "nllb", _FailingMT())

    _user_a, headers_a = await _create_user(
        client, "a_fail@example.com", "afail_user", "Alice", "en", "id"
    )
    user_b, _ = await _create_user(
        client, "b_fail@example.com", "bfail_user", "Budi", "id", "en"
    )

    convo = await client.post(
        "/api/v1/conversations/direct",
        headers=headers_a,
        json={"peer_user_id": user_b["id"]},
    )
    convo_id = convo.json()["id"]

    send_resp = await client.post(
        f"/api/v1/conversations/{convo_id}/messages",
        headers=headers_a,
        json={"message_type": "text", "original_text": "Hello my friend!"},
    )
    assert send_resp.status_code == 201
    msg = send_resp.json()
    assert msg["original_text"] == "Hello my friend!"
    assert msg["translations"] == []

    trans_resp = await client.post(
        f"/api/v1/conversations/{convo_id}/messages/{msg['id']}/translate",
        headers=headers_a,
        json={"target_language": "id"},
    )
    assert trans_resp.status_code == 200
    assert trans_resp.json()["status"] == "unavailable"


def test_websocket_auth_and_typing_events(tmp_path) -> None:
    from sqlalchemy import create_engine
    from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
    from sqlalchemy.pool import NullPool
    from starlette.websockets import WebSocketDisconnect

    from app.core.database import get_db
    from app.main import create_app
    from app.models import Base

    db_file = tmp_path / "ws_test.db"
    sync_engine = create_engine(f"sqlite:///{db_file.as_posix()}")
    Base.metadata.create_all(sync_engine)
    sync_engine.dispose()

    async_engine = create_async_engine(
        f"sqlite+aiosqlite:///{db_file.as_posix()}",
        future=True,
        poolclass=NullPool,
    )
    session_factory = async_sessionmaker(
        bind=async_engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )

    app = create_app()

    async def _override_db():
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = _override_db

    with TestClient(app) as sync_client:
        with pytest.raises(WebSocketDisconnect), sync_client.websocket_connect(
            "/ws/chat?token=invalid-jwt-token"
        ):
            pass

        reg1 = sync_client.post(
            "/api/v1/auth/register",
            json={
                "email": "ws1@example.com",
                "username": "ws_user_1",
                "password": "Password123",
                "display_name": "WS One",
                "country": "United States",
                "native_language": "en",
                "preferred_translation_language": "id",
            },
        ).json()
        reg2 = sync_client.post(
            "/api/v1/auth/register",
            json={
                "email": "ws2@example.com",
                "username": "ws_user_2",
                "password": "Password123",
                "display_name": "WS Two",
                "country": "Indonesia",
                "native_language": "id",
                "preferred_translation_language": "en",
            },
        ).json()
        token1 = reg1["tokens"]["access_token"]
        token2 = reg2["tokens"]["access_token"]
        convo = sync_client.post(
            "/api/v1/conversations/direct",
            headers={"Authorization": f"Bearer {token1}"},
            json={"peer_user_id": reg2["user"]["id"]},
        ).json()

        with (
            sync_client.websocket_connect(f"/ws/chat?token={token1}") as ws1,
            sync_client.websocket_connect(f"/ws/chat?token={token2}") as ws2,
        ):
            ws1.send_json({"type": "ping"})
            pong = ws1.receive_json()
            while pong["type"] != "pong":
                pong = ws1.receive_json()
            assert pong == {"type": "pong"}

            ws1.send_json({"type": "typing.start", "conversation_id": convo["id"]})
            received = ws2.receive_json()
            while received["type"] != "typing.start":
                received = ws2.receive_json()
            assert received["conversation_id"] == convo["id"]
            assert received["user_id"] == reg1["user"]["id"]


@pytest.mark.asyncio
@pytest.mark.slow
async def test_real_nllb_english_indonesian_translation() -> None:
    """Real neural inference validation for English <-> Indonesian using NLLB-200."""
    provider = NLLBTranslationProvider()
    res_en_id = await provider.translate(
        "Hey! How was your day?",
        source_language="en",
        target_language="id",
    )
    assert res_en_id.translated_text
    assert any(
        word in res_en_id.translated_text.lower()
        for word in ("hai", "halo", "bagaimana", "hari")
    )

    res_id_en = await provider.translate(
        "Aku sangat senang berbicara denganmu.",
        source_language="id",
        target_language="en",
    )
    assert res_id_en.translated_text
    assert any(
        word in res_id_en.translated_text.lower()
        for word in ("happy", "glad", "talk", "speak", "talking")
    )
