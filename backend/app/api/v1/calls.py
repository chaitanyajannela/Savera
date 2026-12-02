from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.rate_limit import rate_limit
from app.models.user import User
from app.schemas.calling import (
    CallOut,
    CreateCallRequest,
    EndCallRequest,
    IceServerOut,
    RecordCallEventRequest,
    ReplaySubtitleRequest,
    ReplaySubtitleResponse,
    UpdateCallSettingsRequest,
)
from app.schemas.common import MessageResponse, PaginatedResponse
from app.services import calling_service

router = APIRouter(prefix="/calls", tags=["Voice & Video Calling"])


@router.get("/ice-servers", response_model=list[IceServerOut])
async def get_ice_servers(_: User = Depends(get_current_user)) -> list[IceServerOut]:
    """Return WebRTC STUN / TURN ICE servers for authenticated callers."""
    return calling_service.build_ice_servers()


@router.get("", response_model=PaginatedResponse[CallOut])
async def list_my_calls(
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[CallOut]:
    """List past and active voice/video calls for the current user."""
    items, total = await calling_service.list_calls(db, current_user, limit=limit, offset=offset)
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.post(
    "",
    response_model=CallOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("initiate_call", 20, 60))],
)
async def initiate_call(
    payload: CreateCallRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CallOut:
    """Start a private 1:1 WebRTC voice or video call."""
    return await calling_service.initiate_call(db, current_user, payload)


@router.get("/{call_id}", response_model=CallOut)
async def get_call(
    call_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CallOut:
    """Get details and independent participant settings for a call."""
    return await calling_service.get_call_detail(db, current_user, call_id)


@router.post("/{call_id}/accept", response_model=CallOut)
async def accept_call(
    call_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CallOut:
    """Accept an incoming ringing call."""
    return await calling_service.accept_call(db, current_user, call_id)


@router.post("/{call_id}/end", response_model=CallOut)
async def end_call(
    call_id: uuid.UUID,
    payload: EndCallRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CallOut:
    """End, decline, or mark a call missed and purge transient audio buffers."""
    return await calling_service.end_call(db, current_user, call_id, end_status=payload.status)


@router.patch("/{call_id}/my-settings", response_model=CallOut)
async def update_my_call_settings(
    call_id: uuid.UUID,
    payload: UpdateCallSettingsRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CallOut:
    """Independently configure translation toggle, mode (A/B/C), or languages during a call."""
    return await calling_service.update_my_call_settings(db, current_user, call_id, payload)


@router.post("/{call_id}/events", response_model=MessageResponse)
async def record_call_event(
    call_id: uuid.UUID,
    payload: RecordCallEventRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Log connection quality or lifecycle telemetry."""
    await calling_service.record_call_event(db, current_user, call_id, payload)
    return MessageResponse(message="Event recorded.")


@router.post("/{call_id}/replay", response_model=ReplaySubtitleResponse)
async def replay_subtitle_audio(
    call_id: uuid.UUID,
    payload: ReplaySubtitleRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ReplaySubtitleResponse:
    """Manually synthesize translated speech audio for Mode C replay."""
    return await calling_service.replay_translated_subtitle(db, current_user, call_id, payload)
