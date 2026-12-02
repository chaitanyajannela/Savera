from __future__ import annotations

import base64
import json
import uuid
from contextlib import asynccontextmanager

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import AsyncSessionLocal, get_db
from app.core.security import InvalidTokenError, decode_access_token, utc_now
from app.models.calling import CallParticipant
from app.models.messaging import ConversationMember
from app.models.user import User
from app.realtime.ws_manager import ws_manager
from app.services import calling_service
from app.services.voice_pipeline import call_translation_coordinator

router = APIRouter(tags=["WebSocket Real-Time"])
MAX_CHAT_WS_FRAME_BYTES = 64 * 1024
MAX_CALL_AUDIO_FRAME_BYTES = 512 * 1024
_ALLOWED_SDP_TYPES = {"offer", "answer", "pranswer", "rollback"}


def _is_valid_signaling_payload(event_type: str, event: dict) -> bool:
    if event_type == "call.sdp":
        desc = event.get("description")
        if not isinstance(desc, dict):
            return False
        sdp_type = desc.get("type")
        sdp_body = desc.get("sdp")
        return (
            isinstance(sdp_type, str)
            and sdp_type in _ALLOWED_SDP_TYPES
            and isinstance(sdp_body, str)
            and 0 < len(sdp_body) <= 32768
        )
    if event_type == "call.ice":
        cand = event.get("candidate")
        return isinstance(cand, dict) and isinstance(cand.get("candidate"), str)
    return True


@asynccontextmanager
async def _ws_db_session(websocket: WebSocket):
    override = websocket.app.dependency_overrides.get(get_db)
    if override is not None:
        agen = override()
        session: AsyncSession = await anext(agen)
        try:
            yield session
        finally:
            await agen.aclose()
    else:
        async with AsyncSessionLocal() as session:
            yield session


async def _get_peer_user_ids(db: AsyncSession, user_id: uuid.UUID) -> list[uuid.UUID]:
    my_convos = (
        await db.execute(
            select(ConversationMember.conversation_id).where(
                ConversationMember.user_id == user_id,
                ConversationMember.left_at.is_(None),
            )
        )
    ).scalars().all()
    if not my_convos:
        return []
    peers = (
        await db.execute(
            select(ConversationMember.user_id).where(
                ConversationMember.conversation_id.in_(my_convos),
                ConversationMember.user_id != user_id,
                ConversationMember.left_at.is_(None),
            )
        )
    ).scalars().all()
    return list(set(peers))


async def _set_user_presence(
    websocket: WebSocket, user_id: uuid.UUID, online_status: str
) -> None:
    async with _ws_db_session(websocket) as db:
        user = (
            await db.execute(
                select(User).options(selectinload(User.preferences)).where(User.id == user_id)
            )
        ).scalar_one_or_none()
        if user is None or not user.is_active or user.deleted_at is not None:
            return
        now = utc_now()
        user.online_status = online_status
        user.last_seen_at = now
        await db.commit()

        show_online = user.preferences.show_online_status if user.preferences else True
        if show_online:
            peers = await _get_peer_user_ids(db, user_id)
            await ws_manager.broadcast_to_users(
                peers,
                {
                    "type": "presence.updated",
                    "user_id": str(user_id),
                    "online_status": online_status,
                    "last_seen_at": now.isoformat(),
                },
            )


@router.websocket("/ws/chat")
async def chat_websocket(
    websocket: WebSocket,
    token: str = Query(...),
) -> None:
    """Authenticated WebSocket channel for real-time messages, typing, receipts, and presence."""
    try:
        payload = decode_access_token(token)
        user_id = uuid.UUID(str(payload["sub"]))
    except (InvalidTokenError, ValueError):
        await websocket.close(code=4001)
        return

    async with _ws_db_session(websocket) as db:
        user = (
            await db.execute(
                select(User).where(
                    User.id == user_id,
                    User.is_active.is_(True),
                    User.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
        if user is None:
            await websocket.close(code=4001)
            return

    await websocket.accept()
    active_count = ws_manager.connect(user_id, websocket)
    if active_count == 1:
        await _set_user_presence(websocket, user_id, "online")

    try:
        while True:
            raw_text = await websocket.receive_text()
            if len(raw_text.encode("utf-8")) > MAX_CHAT_WS_FRAME_BYTES:
                await websocket.close(code=1009)
                return
            try:
                event = json.loads(raw_text)
            except json.JSONDecodeError:
                continue
            if not isinstance(event, dict):
                continue
            event_type = str(event.get("type", ""))
            if event_type == "ping":
                await websocket.send_json({"type": "pong"})
                continue

            if event_type in {"typing.start", "typing.stop"}:
                raw_convo_id = event.get("conversation_id")
                try:
                    convo_id = uuid.UUID(str(raw_convo_id))
                except ValueError:
                    continue

                async with _ws_db_session(websocket) as db:
                    member_ids = (
                        await db.execute(
                            select(ConversationMember.user_id).where(
                                ConversationMember.conversation_id == convo_id,
                                ConversationMember.left_at.is_(None),
                            )
                        )
                    ).scalars().all()
                    if user_id not in member_ids:
                        continue

                await ws_manager.broadcast_to_users(
                    member_ids,
                    {
                        "type": event_type,
                        "conversation_id": str(convo_id),
                        "user_id": str(user_id),
                    },
                    exclude_user_id=user_id,
                )
            elif event_type in {
                "call.sdp",
                "call.ice",
                "call.media_state",
                "call.quality",
                "call.ringing",
            }:
                raw_call_id = event.get("call_id")
                try:
                    call_id = uuid.UUID(str(raw_call_id))
                except ValueError:
                    continue
                if not _is_valid_signaling_payload(event_type, event):
                    continue
                async with _ws_db_session(websocket) as db:
                    await calling_service.relay_webrtc_signal(
                        db, user_id, call_id, event_type, event
                    )
    except WebSocketDisconnect:
        pass
    finally:
        remaining = ws_manager.disconnect(user_id, websocket)
        if remaining == 0:
            await _set_user_presence(websocket, user_id, "offline")


@router.websocket("/ws/call-audio/{call_id}")
async def call_audio_websocket(
    websocket: WebSocket,
    call_id: uuid.UUID,
    token: str = Query(...),
) -> None:
    """Ephemeral real-time PCM audio stream for directional AI call translation."""
    try:
        payload = decode_access_token(token)
        user_id = uuid.UUID(str(payload["sub"]))
    except (InvalidTokenError, ValueError):
        await websocket.close(code=4001)
        return

    async with _ws_db_session(websocket) as db:
        parts = (
            await db.execute(select(CallParticipant).where(CallParticipant.call_id == call_id))
        ).scalars().all()
        if not any(p.user_id == user_id for p in parts):
            await websocket.close(code=4003)
            return
        if len(parts) == 2 and call_translation_coordinator.get_session(call_id) is None:
            pa, pb = parts[0], parts[1]
            call_translation_coordinator.start_session(
                call_id,
                participant_a_id=pa.user_id,
                participant_a_spoken=pa.spoken_language,
                participant_a_target=pa.target_language,
                participant_a_mode=pa.translation_mode,
                participant_a_enabled=True,
                participant_b_id=pb.user_id,
                participant_b_spoken=pb.spoken_language,
                participant_b_target=pb.target_language,
                participant_b_mode=pb.translation_mode,
                participant_b_enabled=True,
            )

    await websocket.accept()
    try:
        while True:
            message = await websocket.receive()
            if message.get("type") == "websocket.disconnect":
                break
            raw_bytes = message.get("bytes")
            if raw_bytes:
                if len(raw_bytes) > MAX_CALL_AUDIO_FRAME_BYTES:
                    await websocket.close(code=1009)
                    return
                await call_translation_coordinator.ingest_pcm_frame(
                    call_id, user_id, raw_bytes, sample_rate_hz=16000
                )
                continue

            raw_text = message.get("text")
            if not raw_text:
                continue
            if len(raw_text.encode("utf-8")) > MAX_CALL_AUDIO_FRAME_BYTES:
                await websocket.close(code=1009)
                return
            try:
                evt = json.loads(raw_text)
            except json.JSONDecodeError:
                continue

            evt_type = str(evt.get("type", ""))
            sample_rate = int(evt.get("sample_rate_hz", 16000))
            if evt_type == "ping":
                await websocket.send_json({"type": "pong"})
            elif evt_type == "audio.interrupt":
                call_translation_coordinator.interrupt_speaker(call_id, user_id)
            elif evt_type == "audio.commit":
                await call_translation_coordinator.flush_speaker_utterance(
                    call_id, user_id, sample_rate_hz=sample_rate
                )
            elif evt_type == "audio.pcm_frame" and evt.get("pcm_base64"):
                pcm = base64.b64decode(str(evt["pcm_base64"]))
                res = await call_translation_coordinator.ingest_pcm_frame(
                    call_id, user_id, pcm, sample_rate_hz=sample_rate
                )
                if res is not None:
                    await websocket.send_json({"type": "audio.processed", "utterance_id": res["utterance_id"]})
            elif evt_type == "audio.pcm_utterance" and evt.get("pcm_base64"):
                pcm = base64.b64decode(str(evt["pcm_base64"]))
                res = await call_translation_coordinator.process_utterance_pcm(
                    call_id, user_id, pcm, sample_rate_hz=sample_rate
                )
                await websocket.send_json(
                    {
                        "type": "audio.processed",
                        "utterance_id": res["utterance_id"] if res else None,
                    }
                )
    except WebSocketDisconnect:
        pass
    finally:
        call_translation_coordinator.interrupt_speaker(call_id, user_id)
