from __future__ import annotations

import uuid

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.calling import Call, CallParticipant
from app.models.messaging import Conversation, ConversationMember, Message
from app.models.notification import Notification
from app.models.social import BlockedUser, Friendship
from app.models.user import User, UserPreference
from app.schemas.home import (
    ActivityItemOut,
    CallSummaryOut,
    ConversationSummaryOut,
    FriendSummaryOut,
    HomeSummaryResponse,
)


async def _get_blocked_ids(db: AsyncSession, user_id: uuid.UUID) -> set[uuid.UUID]:
    rows = (
        await db.execute(
            select(BlockedUser.blocker_id, BlockedUser.blocked_id).where(
                or_(BlockedUser.blocker_id == user_id, BlockedUser.blocked_id == user_id)
            )
        )
    ).all()
    blocked: set[uuid.UUID] = set()
    for blocker_id, blocked_id in rows:
        blocked.add(blocked_id if blocker_id == user_id else blocker_id)
    return blocked


async def list_friends(
    db: AsyncSession, user_id: uuid.UUID, limit: int = 20, offset: int = 0
) -> tuple[list[FriendSummaryOut], int]:
    """Query confirmed friendships from the database honoring block and privacy settings."""
    blocked_ids = await _get_blocked_ids(db, user_id)
    friend_rows = (
        await db.execute(
            select(Friendship).where(
                or_(Friendship.user_low_id == user_id, Friendship.user_high_id == user_id)
            )
        )
    ).scalars().all()

    friend_ids = [
        row.user_high_id if row.user_low_id == user_id else row.user_low_id
        for row in friend_rows
    ]
    visible_ids = [fid for fid in friend_ids if fid not in blocked_ids]
    if not visible_ids:
        return [], 0

    total = (
        await db.execute(
            select(func.count())
            .select_from(User)
            .where(User.id.in_(visible_ids), User.is_active.is_(True), User.deleted_at.is_(None))
        )
    ).scalar_one()

    rows = (
        await db.execute(
            select(User, UserPreference)
            .outerjoin(UserPreference, UserPreference.user_id == User.id)
            .where(User.id.in_(visible_ids), User.is_active.is_(True), User.deleted_at.is_(None))
            .order_by(User.online_status.desc(), User.display_name.asc())
            .limit(limit)
            .offset(offset)
        )
    ).all()

    items: list[FriendSummaryOut] = []
    for friend, prefs in rows:
        show_online = prefs.show_online_status if prefs else True
        show_last_seen = prefs.show_last_seen if prefs else True
        items.append(
            FriendSummaryOut(
                id=friend.id,
                username=friend.username,
                display_name=friend.display_name,
                avatar_url=friend.avatar_url,
                native_language=friend.native_language,
                preferred_translation_language=friend.preferred_translation_language,
                online_status=friend.online_status if show_online else "offline",
                last_seen_at=friend.last_seen_at if show_last_seen else None,
            )
        )
    return items, int(total)


async def list_conversations(
    db: AsyncSession, user_id: uuid.UUID, limit: int = 20, offset: int = 0
) -> tuple[list[ConversationSummaryOut], int]:
    """Return user's private conversations sorted by pinned status and recent activity."""
    total = (
        await db.execute(
            select(func.count())
            .select_from(ConversationMember)
            .where(
                ConversationMember.user_id == user_id,
                ConversationMember.left_at.is_(None),
            )
        )
    ).scalar_one()

    rows = (
        await db.execute(
            select(Conversation, ConversationMember)
            .join(ConversationMember, ConversationMember.conversation_id == Conversation.id)
            .where(
                ConversationMember.user_id == user_id,
                ConversationMember.left_at.is_(None),
            )
            .order_by(ConversationMember.is_pinned.desc(), Conversation.last_message_at.desc())
            .limit(limit)
            .offset(offset)
        )
    ).all()

    items: list[ConversationSummaryOut] = []
    for convo, member in rows:
        latest_msg = (
            await db.execute(
                select(Message)
                .where(Message.conversation_id == convo.id, Message.deleted_at.is_(None))
                .order_by(Message.created_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        items.append(
            ConversationSummaryOut(
                id=convo.id,
                conversation_type=convo.conversation_type,
                title=convo.title or "Direct Conversation",
                avatar_url=convo.avatar_url,
                unread_count=member.unread_count,
                is_pinned=member.is_pinned,
                last_message_at=convo.last_message_at,
                last_message_preview=latest_msg.original_text[:80] if latest_msg and latest_msg.original_text else None,
            )
        )
    return items, int(total)


async def list_calls(
    db: AsyncSession, user_id: uuid.UUID, limit: int = 20, offset: int = 0
) -> tuple[list[CallSummaryOut], int]:
    """Return user's voice and video call history from the database."""
    total = (
        await db.execute(
            select(func.count())
            .select_from(CallParticipant)
            .where(CallParticipant.user_id == user_id)
        )
    ).scalar_one()

    rows = (
        await db.execute(
            select(Call)
            .join(CallParticipant, CallParticipant.call_id == Call.id)
            .where(CallParticipant.user_id == user_id)
            .order_by(Call.started_at.desc())
            .limit(limit)
            .offset(offset)
        )
    ).scalars().all()

    items: list[CallSummaryOut] = []
    for call in rows:
        peer = (
            await db.execute(
                select(User)
                .join(CallParticipant, CallParticipant.user_id == User.id)
                .where(CallParticipant.call_id == call.id, CallParticipant.user_id != user_id)
                .limit(1)
            )
        ).scalar_one_or_none()
        items.append(
            CallSummaryOut(
                id=call.id,
                call_type=call.call_type,
                status=call.status,
                peer_name=peer.display_name if peer else "Unknown Contact",
                peer_avatar_url=peer.avatar_url if peer else None,
                ai_translation_enabled=call.ai_translation_enabled,
                duration_seconds=call.duration_seconds,
                started_at=call.started_at,
            )
        )
    return items, int(total)


async def get_home_summary(db: AsyncSession, user_id: uuid.UUID) -> HomeSummaryResponse:
    """Build real-database Home Screen summary without public feeds or fake records."""
    friends, total_contacts = await list_friends(db, user_id, limit=12, offset=0)
    online_friends = [f for f in friends if f.online_status in {"online", "in_call"}]
    recent_conversations, _ = await list_conversations(db, user_id, limit=5, offset=0)
    recent_calls, _ = await list_calls(db, user_id, limit=5, offset=0)

    missed_calls_count = (
        await db.execute(
            select(func.count())
            .select_from(Call)
            .join(CallParticipant, CallParticipant.call_id == Call.id)
            .where(
                CallParticipant.user_id == user_id,
                Call.status == "missed",
                Call.initiator_id != user_id,
            )
        )
    ).scalar_one()

    unread_notifications_count = (
        await db.execute(
            select(func.count())
            .select_from(Notification)
            .where(Notification.user_id == user_id, Notification.is_read.is_(False))
        )
    ).scalar_one()

    notifications = (
        await db.execute(
            select(Notification)
            .where(Notification.user_id == user_id)
            .order_by(Notification.created_at.desc())
            .limit(6)
        )
    ).scalars().all()

    return HomeSummaryResponse(
        online_friends=online_friends,
        recent_conversations=recent_conversations,
        recent_calls=recent_calls,
        missed_calls_count=int(missed_calls_count),
        unread_notifications_count=int(unread_notifications_count),
        recent_activity=[
            ActivityItemOut(
                id=n.id,
                notification_type=n.notification_type,
                title=n.title,
                body=n.body,
                is_read=n.is_read,
                created_at=n.created_at,
            )
            for n in notifications
        ],
        total_contacts_count=total_contacts,
    )
