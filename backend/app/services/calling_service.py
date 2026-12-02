from __future__ import annotations

import base64
import hashlib
import hmac
import time
import uuid

from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.registry import ai_registry, register_all_ai_providers
from app.core.config import get_settings
from app.core.security import utc_now
from app.models.calling import Call, CallEvent, CallParticipant
from app.models.social import BlockedUser
from app.models.user import User, UserPreference
from app.realtime.ws_manager import ws_manager
from app.schemas.calling import (
    CallOut,
    CallParticipantOut,
    CreateCallRequest,
    IceServerOut,
    RecordCallEventRequest,
    ReplaySubtitleRequest,
    ReplaySubtitleResponse,
    UpdateCallSettingsRequest,
)
from app.schemas.messaging import UserLookupOut
from app.services import messaging_service
from app.services.language_registry import validate_profile_language
from app.services.voice_pipeline import call_translation_coordinator


def build_ice_servers() -> list[IceServerOut]:
    """Build WebRTC STUN / ephemeral coturn or free TURN ICE configuration."""
    settings = get_settings()
    servers: list[IceServerOut] = []
    if settings.stun_url:
        stun_urls = [u.strip() for u in settings.stun_url.split(",") if u.strip()]
        if stun_urls:
            servers.append(IceServerOut(urls=stun_urls))
    if settings.turn_url:
        turn_urls = [u.strip() for u in settings.turn_url.split(",") if u.strip()]
        username = settings.turn_username
        credential = settings.turn_password
        if settings.turn_password and not settings.turn_username:
            # Time-limited coturn static-auth-secret HMAC credential
            expiry = int(time.time()) + 3600
            username = f"{expiry}:savera"
            digest = hmac.new(
                settings.turn_password.encode("utf-8"),
                username.encode("utf-8"),
                hashlib.sha1,
            ).digest()
            credential = base64.b64encode(digest).decode("ascii")
        if turn_urls:
            servers.append(
                IceServerOut(
                    urls=turn_urls,
                    username=username or None,
                    credential=credential or None,
                )
            )
    return servers


async def _serialize_call(
    db: AsyncSession,
    call: Call,
    viewer_id: uuid.UUID,
) -> CallOut:
    part_rows = (
        await db.execute(
            select(CallParticipant, User, UserPreference)
            .join(User, User.id == CallParticipant.user_id)
            .outerjoin(UserPreference, UserPreference.user_id == User.id)
            .where(CallParticipant.call_id == call.id)
        )
    ).all()

    participants: list[CallParticipantOut] = []
    peer_out: UserLookupOut | None = None
    for part, user, prefs in part_rows:
        participants.append(
            CallParticipantOut(
                user_id=user.id,
                username=user.username,
                display_name=user.display_name,
                avatar_url=user.avatar_url,
                role=part.role,
                participant_status=part.participant_status,
                spoken_language=part.spoken_language,
                target_language=part.target_language,
                translation_mode=part.translation_mode,
                avg_e2e_latency_ms=part.avg_e2e_latency_ms,
                joined_at=part.joined_at,
                left_at=part.left_at,
            )
        )
        if user.id != viewer_id:
            show_online = prefs.show_online_status if prefs else True
            show_last_seen = prefs.show_last_seen if prefs else True
            peer_out = UserLookupOut(
                id=user.id,
                username=user.username,
                display_name=user.display_name,
                avatar_url=user.avatar_url,
                country=user.country,
                native_language=user.native_language,
                preferred_translation_language=user.preferred_translation_language,
                online_status=user.online_status if show_online else "offline",
                last_seen_at=user.last_seen_at if show_last_seen else None,
            )

    return CallOut(
        id=call.id,
        conversation_id=call.conversation_id,
        initiator_id=call.initiator_id,
        call_type=call.call_type,
        status=call.status,
        ai_translation_enabled=call.ai_translation_enabled,
        started_at=call.started_at,
        answered_at=call.answered_at,
        ended_at=call.ended_at,
        duration_seconds=call.duration_seconds,
        ice_servers=build_ice_servers(),
        participants=participants,
        peer=peer_out,
    )


async def _require_call_participant(
    db: AsyncSession, call_id: uuid.UUID, user_id: uuid.UUID
) -> tuple[Call, CallParticipant]:
    row = (
        await db.execute(
            select(Call, CallParticipant)
            .join(CallParticipant, CallParticipant.call_id == Call.id)
            .where(Call.id == call_id, CallParticipant.user_id == user_id)
        )
    ).first()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Call not found or access denied.",
        )
    return row[0], row[1]


async def initiate_call(
    db: AsyncSession,
    initiator: User,
    payload: CreateCallRequest,
) -> CallOut:
    """Create a 1:1 WebRTC voice or video call, register directional pipelines, and invite peer."""
    if payload.callee_user_id == initiator.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot initiate a call to yourself.",
        )

    blocked = (
        await db.execute(
            select(BlockedUser.id).where(
                or_(
                    (BlockedUser.blocker_id == initiator.id)
                    & (BlockedUser.blocked_id == payload.callee_user_id),
                    (BlockedUser.blocker_id == payload.callee_user_id)
                    & (BlockedUser.blocked_id == initiator.id),
                )
            )
        )
    ).scalar_one_or_none()
    if blocked is not None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Calling is blocked between these users.",
        )

    callee_row = (
        await db.execute(
            select(User, UserPreference)
            .outerjoin(UserPreference, UserPreference.user_id == User.id)
            .where(
                User.id == payload.callee_user_id,
                User.is_active.is_(True),
                User.deleted_at.is_(None),
            )
        )
    ).first()
    if callee_row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Callee not found.")
    callee, callee_prefs = callee_row[0], callee_row[1]

    initiator_prefs = (
        await db.execute(select(UserPreference).where(UserPreference.user_id == initiator.id))
    ).scalar_one_or_none()

    conversation_id = payload.conversation_id
    if conversation_id is None:
        convo_out = await messaging_service.create_or_get_direct_conversation(
            db, initiator, callee.id
        )
        conversation_id = convo_out.id

    init_spoken = (
        validate_profile_language(payload.spoken_language, "spoken_language")
        if payload.spoken_language
        else initiator.native_language
    )
    init_target = (
        validate_profile_language(payload.target_language, "target_language")
        if payload.target_language
        else initiator.native_language
    )
    init_mode = payload.translation_mode or (
        initiator_prefs.default_translation_mode if initiator_prefs else "voice_and_subtitles"
    )
    init_auto = initiator_prefs.auto_translate_calls if initiator_prefs else True

    callee_spoken = callee.native_language
    callee_target = callee.native_language
    callee_mode = (
        callee_prefs.default_translation_mode if callee_prefs else "voice_and_subtitles"
    )
    callee_auto = callee_prefs.auto_translate_calls if callee_prefs else True

    call = Call(
        conversation_id=conversation_id,
        initiator_id=initiator.id,
        call_type=payload.call_type,
        status="ringing",
        ai_translation_enabled=payload.ai_translation_enabled,
        started_at=utc_now(),
    )
    db.add(call)
    await db.flush()

    part_init = CallParticipant(
        call_id=call.id,
        user_id=initiator.id,
        role="initiator",
        participant_status="joined",
        spoken_language=init_spoken,
        target_language=init_target,
        translation_mode=init_mode,
        joined_at=utc_now(),
    )
    part_callee = CallParticipant(
        call_id=call.id,
        user_id=callee.id,
        role="callee",
        participant_status="invited",
        spoken_language=callee_spoken,
        target_language=callee_target,
        translation_mode=callee_mode,
    )
    db.add(part_init)
    db.add(part_callee)
    db.add(
        CallEvent(
            call_id=call.id,
            actor_user_id=initiator.id,
            event_type="call.invited",
            metadata_json={"call_type": payload.call_type, "ai_enabled": payload.ai_translation_enabled},
        )
    )
    await db.commit()
    await db.refresh(call)

    call_translation_coordinator.start_session(
        call.id,
        participant_a_id=initiator.id,
        participant_a_spoken=init_spoken,
        participant_a_target=init_target,
        participant_a_mode=init_mode,
        participant_a_enabled=payload.ai_translation_enabled and init_auto,
        participant_b_id=callee.id,
        participant_b_spoken=callee_spoken,
        participant_b_target=callee_target,
        participant_b_mode=callee_mode,
        participant_b_enabled=payload.ai_translation_enabled and callee_auto,
    )

    out_for_initiator = await _serialize_call(db, call, initiator.id)
    out_for_callee = await _serialize_call(db, call, callee.id)
    await ws_manager.send_to_user(
        callee.id,
        {
            "type": "call.invite",
            "call": out_for_callee.model_dump(mode="json"),
        },
    )
    return out_for_initiator


async def accept_call(db: AsyncSession, current_user: User, call_id: uuid.UUID) -> CallOut:
    """Accept an incoming ringing call and move both participants to active state."""
    call, part = await _require_call_participant(db, call_id, current_user.id)
    if call.status in {"ended", "missed", "rejected", "failed"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot accept a call that already ended ({call.status}).",
        )

    now = utc_now()
    if call.status == "ringing":
        call.status = "active"
        call.answered_at = now
    part.participant_status = "joined"
    part.joined_at = now
    db.add(
        CallEvent(
            call_id=call.id,
            actor_user_id=current_user.id,
            event_type="call.accepted",
        )
    )
    await db.commit()
    await db.refresh(call)

    all_parts = (
        await db.execute(select(CallParticipant).where(CallParticipant.call_id == call.id))
    ).scalars().all()
    for p in all_parts:
        out_p = await _serialize_call(db, call, p.user_id)
        await ws_manager.send_to_user(
            p.user_id,
            {"type": "call.accepted", "call": out_p.model_dump(mode="json")},
        )
    return await _serialize_call(db, call, current_user.id)


async def end_call(
    db: AsyncSession,
    current_user: User,
    call_id: uuid.UUID,
    end_status: str = "ended",
) -> CallOut:
    """Terminate a call cleanly, wipe ephemeral AI audio buffers, and store final duration."""
    call, _ = await _require_call_participant(db, call_id, current_user.id)
    now = utc_now()

    if call.status not in {"ended", "missed", "rejected", "failed"}:
        if call.status == "ringing" and end_status == "ended":
            final_status = "rejected" if call.initiator_id != current_user.id else "missed"
        else:
            final_status = end_status
        call.status = final_status
        call.ended_at = now
        if call.answered_at is not None:
            answered_utc = (
                call.answered_at
                if call.answered_at.tzinfo is not None
                else call.answered_at.replace(tzinfo=now.tzinfo)
            )
            call.duration_seconds = max(0, int((now - answered_utc).total_seconds()))

    latency_stats = call_translation_coordinator.end_session(call.id)

    all_parts = (
        await db.execute(select(CallParticipant).where(CallParticipant.call_id == call.id))
    ).scalars().all()
    for p in all_parts:
        if p.left_at is None:
            p.left_at = now
        if p.participant_status == "joined":
            p.participant_status = "left"
        if p.user_id in latency_stats and latency_stats[p.user_id] is not None:
            p.avg_e2e_latency_ms = latency_stats[p.user_id]

    db.add(
        CallEvent(
            call_id=call.id,
            actor_user_id=current_user.id,
            event_type=f"call.{call.status}",
            metadata_json={"duration_seconds": call.duration_seconds},
        )
    )
    await db.commit()
    await db.refresh(call)

    for p in all_parts:
        out_p = await _serialize_call(db, call, p.user_id)
        await ws_manager.send_to_user(
            p.user_id,
            {"type": "call.ended", "call": out_p.model_dump(mode="json")},
        )
    return await _serialize_call(db, call, current_user.id)


async def update_my_call_settings(
    db: AsyncSession,
    current_user: User,
    call_id: uuid.UUID,
    payload: UpdateCallSettingsRequest,
) -> CallOut:
    """Update only the current participant's independent live translation mode and languages."""
    call, part = await _require_call_participant(db, call_id, current_user.id)

    if payload.translation_mode is not None:
        part.translation_mode = payload.translation_mode
    if payload.spoken_language is not None:
        part.spoken_language = validate_profile_language(payload.spoken_language, "spoken_language")
    if payload.target_language is not None:
        part.target_language = validate_profile_language(payload.target_language, "target_language")

    call_translation_coordinator.update_listener_preferences(
        call.id,
        current_user.id,
        translation_enabled=payload.ai_translation_enabled,
        translation_mode=payload.translation_mode,
        spoken_language=part.spoken_language if payload.spoken_language else None,
        target_language=part.target_language if payload.target_language else None,
    )
    db.add(
        CallEvent(
            call_id=call.id,
            actor_user_id=current_user.id,
            event_type="call.translation_updated",
            metadata_json={
                "translation_mode": part.translation_mode,
                "ai_translation_enabled": payload.ai_translation_enabled,
                "target_language": part.target_language,
            },
        )
    )
    await db.commit()
    await db.refresh(call)

    all_parts = (
        await db.execute(select(CallParticipant).where(CallParticipant.call_id == call.id))
    ).scalars().all()
    for p in all_parts:
        out_p = await _serialize_call(db, call, p.user_id)
        await ws_manager.send_to_user(
            p.user_id,
            {"type": "call.settings_updated", "call": out_p.model_dump(mode="json")},
        )
    return await _serialize_call(db, call, current_user.id)


async def record_call_event(
    db: AsyncSession,
    current_user: User,
    call_id: uuid.UUID,
    payload: RecordCallEventRequest,
) -> None:
    """Record a call connection-quality or lifecycle telemetry event."""
    await _require_call_participant(db, call_id, current_user.id)
    db.add(
        CallEvent(
            call_id=call_id,
            actor_user_id=current_user.id,
            event_type=payload.event_type,
            metadata_json=payload.metadata_json,
        )
    )
    await db.commit()


async def replay_translated_subtitle(
    db: AsyncSession,
    current_user: User,
    call_id: uuid.UUID,
    payload: ReplaySubtitleRequest,
) -> ReplaySubtitleResponse:
    """On-demand Mode C TTS audio synthesis for subtitle replay."""
    await _require_call_participant(db, call_id, current_user.id)
    target_lang = validate_profile_language(payload.language_code, "language_code")
    register_all_ai_providers()
    settings = get_settings()
    tts = ai_registry.get_tts(settings.tts_provider) or ai_registry.get_tts("piper")
    if tts is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Text-to-speech engine unavailable.",
        )
    synth = await tts.synthesize(payload.text, target_lang)
    return ReplaySubtitleResponse(
        audio_base64=base64.b64encode(synth.audio_bytes).decode("ascii"),
        format=synth.format,
        sample_rate_hz=synth.sample_rate_hz,
        language_code=target_lang,
        processing_ms=round(synth.processing_ms, 2),
    )


async def get_call_detail(db: AsyncSession, current_user: User, call_id: uuid.UUID) -> CallOut:
    call, _ = await _require_call_participant(db, call_id, current_user.id)
    return await _serialize_call(db, call, current_user.id)


async def list_calls(
    db: AsyncSession, current_user: User, limit: int = 30, offset: int = 0
) -> tuple[list[CallOut], int]:
    all_calls = (
        await db.execute(
            select(Call)
            .join(CallParticipant, CallParticipant.call_id == Call.id)
            .where(CallParticipant.user_id == current_user.id)
            .order_by(Call.started_at.desc())
        )
    ).scalars().all()
    sliced = all_calls[offset : offset + limit]
    items = [await _serialize_call(db, c, current_user.id) for c in sliced]
    return items, len(all_calls)


async def relay_webrtc_signal(
    db: AsyncSession,
    sender_id: uuid.UUID,
    call_id: uuid.UUID,
    event_type: str,
    payload: dict,
) -> None:
    """Validate sender membership in call and forward SDP / ICE / media state only to peer."""
    member_ids = (
        await db.execute(
            select(CallParticipant.user_id).where(CallParticipant.call_id == call_id)
        )
    ).scalars().all()
    if sender_id not in member_ids:
        return
    relay_payload = {
        **payload,
        "type": event_type,
        "call_id": str(call_id),
        "sender_id": str(sender_id),
    }
    await ws_manager.broadcast_to_users(
        member_ids,
        relay_payload,
        exclude_user_id=sender_id,
    )
