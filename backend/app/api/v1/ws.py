from __future__ import annotations

import uuid
from contextlib import asynccontextmanager

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import AsyncSessionLocal, get_db
from app.core.security import InvalidTokenError, decode_access_token, utc_now
from app.models.messaging import ConversationMember
from app.models.user import User
from app.realtime.ws_manager import ws_manager

router = APIRouter(tags=["WebSocket Real-Time"])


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
            event = await websocket.receive_json()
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
    except WebSocketDisconnect:
        pass
    finally:
        remaining = ws_manager.disconnect(user_id, websocket)
        if remaining == 0:
            await _set_user_presence(websocket, user_id, "offline")
