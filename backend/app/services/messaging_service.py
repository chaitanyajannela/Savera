from __future__ import annotations

import uuid
from datetime import UTC, datetime

from fastapi import HTTPException, UploadFile, status
from sqlalchemy import delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import utc_now
from app.core.storage import save_chat_attachment
from app.models.messaging import (
    Conversation,
    ConversationMember,
    Message,
    MessageAttachment,
    MessageReaction,
    MessageTranslation,
)
from app.models.social import BlockedUser
from app.models.user import User, UserPreference
from app.realtime.ws_manager import ws_manager
from app.schemas.messaging import (
    ConversationMemberOut,
    ConversationOut,
    MessageAttachmentOut,
    MessageOut,
    MessageReactionSummaryOut,
    MessageReplyPreviewOut,
    MessageTranslationOut,
    UserLookupOut,
)
from app.services.translation_service import (
    auto_translate_for_recipients,
    detect_text_language,
)


def _canonical_pair_key(user_a: uuid.UUID, user_b: uuid.UUID) -> str:
    low, high = sorted((str(user_a), str(user_b)))
    return f"{low}:{high}"


async def _get_blocked_user_ids(db: AsyncSession, user_id: uuid.UUID) -> set[uuid.UUID]:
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


async def _require_membership(
    db: AsyncSession, conversation_id: uuid.UUID, user_id: uuid.UUID
) -> tuple[Conversation, ConversationMember]:
    row = (
        await db.execute(
            select(Conversation, ConversationMember)
            .join(ConversationMember, ConversationMember.conversation_id == Conversation.id)
            .where(
                Conversation.id == conversation_id,
                ConversationMember.user_id == user_id,
                ConversationMember.left_at.is_(None),
            )
        )
    ).one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found or access denied.",
        )
    return row[0], row[1]


async def _get_active_members_with_prefs(
    db: AsyncSession, conversation_id: uuid.UUID
) -> list[tuple[ConversationMember, User, UserPreference | None]]:
    rows = (
        await db.execute(
            select(ConversationMember, User, UserPreference)
            .join(User, User.id == ConversationMember.user_id)
            .outerjoin(UserPreference, UserPreference.user_id == User.id)
            .where(
                ConversationMember.conversation_id == conversation_id,
                ConversationMember.left_at.is_(None),
                User.is_active.is_(True),
                User.deleted_at.is_(None),
            )
        )
    ).all()
    return [(m, u, p) for m, u, p in rows]


async def search_users(
    db: AsyncSession, current_user: User, query: str, limit: int = 20
) -> list[UserLookupOut]:
    """Private lookup of active SAVERA users by username or display name."""
    cleaned = query.strip().lstrip("@").lower()
    if not cleaned:
        return []

    blocked_ids = await _get_blocked_user_ids(db, current_user.id)
    pattern = f"%{cleaned}%"
    stmt = (
        select(User, UserPreference)
        .outerjoin(UserPreference, UserPreference.user_id == User.id)
        .where(
            User.id != current_user.id,
            User.is_active.is_(True),
            User.deleted_at.is_(None),
            or_(
                func.lower(User.username).like(pattern),
                func.lower(User.display_name).like(pattern),
            ),
        )
        .order_by(User.display_name.asc())
        .limit(limit)
    )
    rows = (await db.execute(stmt)).all()
    results: list[UserLookupOut] = []
    for user, prefs in rows:
        if user.id in blocked_ids:
            continue
        show_online = prefs.show_online_status if prefs else True
        show_last_seen = prefs.show_last_seen if prefs else True
        results.append(
            UserLookupOut(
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
        )
    return results


def _as_utc(dt: datetime) -> datetime:
    """Normalize SQLite naive timestamps alongside timezone-aware UTC datetimes."""
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)


async def _serialize_messages(
    db: AsyncSession,
    messages: list[Message],
    viewer_id: uuid.UUID,
    peer_read_timestamps: list[datetime] | None = None,
) -> list[MessageOut]:
    if not messages:
        return []

    msg_ids = [m.id for m in messages]
    sender_ids = {m.sender_id for m in messages if m.sender_id is not None}
    reply_ids = {m.reply_to_id for m in messages if m.reply_to_id is not None}

    senders_map: dict[uuid.UUID, User] = {}
    if sender_ids:
        sender_rows = (await db.execute(select(User).where(User.id.in_(sender_ids)))).scalars().all()
        senders_map = {u.id: u for u in sender_rows}

    replies_map: dict[uuid.UUID, Message] = {}
    if reply_ids:
        reply_rows = (await db.execute(select(Message).where(Message.id.in_(reply_ids)))).scalars().all()
        replies_map = {r.id: r for r in reply_rows}
        extra_sender_ids = {r.sender_id for r in reply_rows if r.sender_id and r.sender_id not in senders_map}
        if extra_sender_ids:
            extra_rows = (await db.execute(select(User).where(User.id.in_(extra_sender_ids)))).scalars().all()
            for u in extra_rows:
                senders_map[u.id] = u

    trans_rows = (
        await db.execute(
            select(MessageTranslation).where(MessageTranslation.message_id.in_(msg_ids))
        )
    ).scalars().all()
    trans_by_msg: dict[uuid.UUID, list[MessageTranslationOut]] = {}
    for t in trans_rows:
        trans_by_msg.setdefault(t.message_id, []).append(
            MessageTranslationOut(
                source_language=t.source_language,
                target_language=t.target_language,
                translated_text=t.translated_text,
                provider_name=t.provider_name,
                created_at=t.created_at,
            )
        )

    att_rows = (
        await db.execute(
            select(MessageAttachment).where(MessageAttachment.message_id.in_(msg_ids))
        )
    ).scalars().all()
    att_by_msg: dict[uuid.UUID, list[MessageAttachmentOut]] = {}
    for a in att_rows:
        att_by_msg.setdefault(a.message_id, []).append(
            MessageAttachmentOut(
                id=a.id,
                attachment_type=a.attachment_type,
                storage_key=a.storage_key,
                file_name=a.file_name,
                mime_type=a.mime_type,
                file_size_bytes=a.file_size_bytes,
                duration_ms=a.duration_ms,
                width=a.width,
                height=a.height,
            )
        )

    react_rows = (
        await db.execute(
            select(MessageReaction).where(MessageReaction.message_id.in_(msg_ids))
        )
    ).scalars().all()
    react_buckets: dict[uuid.UUID, dict[str, set[uuid.UUID]]] = {}
    for r in react_rows:
        react_buckets.setdefault(r.message_id, {}).setdefault(r.emoji, set()).add(r.user_id)

    max_peer_read = max((_as_utc(ts) for ts in peer_read_timestamps), default=None) if peer_read_timestamps else None

    output: list[MessageOut] = []
    for msg in messages:
        sender = senders_map.get(msg.sender_id) if msg.sender_id else None
        reply_preview: MessageReplyPreviewOut | None = None
        if msg.reply_to_id and msg.reply_to_id in replies_map:
            rep = replies_map[msg.reply_to_id]
            rep_sender = senders_map.get(rep.sender_id) if rep.sender_id else None
            reply_preview = MessageReplyPreviewOut(
                id=rep.id,
                sender_id=rep.sender_id,
                sender_name=rep_sender.display_name if rep_sender else "Member",
                message_type=rep.message_type,
                original_text=None if rep.deleted_at else rep.original_text,
                is_deleted=rep.deleted_at is not None,
            )

        emoji_map = react_buckets.get(msg.id, {})
        reaction_summaries = [
            MessageReactionSummaryOut(
                emoji=emoji,
                count=len(users),
                reacted_by_me=viewer_id in users,
            )
            for emoji, users in emoji_map.items()
        ]

        is_deleted = msg.deleted_at is not None
        is_read_by_peer = bool(
            max_peer_read is not None
            and msg.sender_id == viewer_id
            and _as_utc(msg.created_at) <= max_peer_read
        )

        output.append(
            MessageOut(
                id=msg.id,
                conversation_id=msg.conversation_id,
                sender_id=msg.sender_id,
                sender_name=sender.display_name if sender else "SAVERA User",
                sender_avatar_url=sender.avatar_url if sender else None,
                reply_to=reply_preview,
                forwarded_from_id=msg.forwarded_from_id,
                message_type=msg.message_type,
                original_text=None if is_deleted else msg.original_text,
                detected_language=msg.detected_language,
                client_message_id=msg.client_message_id,
                is_edited=msg.is_edited,
                edited_at=msg.edited_at,
                delivered_at=msg.delivered_at,
                deleted_at=msg.deleted_at,
                created_at=msg.created_at,
                translations=[] if is_deleted else trans_by_msg.get(msg.id, []),
                attachments=[] if is_deleted else att_by_msg.get(msg.id, []),
                reactions=[] if is_deleted else reaction_summaries,
                is_read_by_peer=is_read_by_peer,
            )
        )
    return output


async def _get_peer_read_timestamps(
    db: AsyncSession,
    members: list[tuple[ConversationMember, User, UserPreference | None]],
    viewer_id: uuid.UUID,
) -> list[datetime]:
    read_msg_ids = [
        m.last_read_message_id
        for m, _, p in members
        if m.user_id != viewer_id
        and m.last_read_message_id is not None
        and (p.read_receipts_enabled if p else True)
    ]
    if not read_msg_ids:
        return []
    rows = (
        await db.execute(select(Message.created_at).where(Message.id.in_(read_msg_ids)))
    ).scalars().all()
    return list(rows)


async def _build_conversation_out(
    db: AsyncSession,
    convo: Conversation,
    viewer_member: ConversationMember,
    viewer_id: uuid.UUID,
) -> ConversationOut:
    members_full = await _get_active_members_with_prefs(db, convo.id)
    peer_read_ts = await _get_peer_read_timestamps(db, members_full, viewer_id)

    latest_msg = (
        await db.execute(
            select(Message)
            .where(Message.conversation_id == convo.id)
            .order_by(Message.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    serialized_last = (
        (await _serialize_messages(db, [latest_msg], viewer_id, peer_read_ts))[0]
        if latest_msg
        else None
    )

    member_outs: list[ConversationMemberOut] = []
    peer_out: UserLookupOut | None = None
    for m, u, p in members_full:
        show_online = p.show_online_status if p else True
        show_last_seen = p.show_last_seen if p else True
        online_status = u.online_status if show_online else "offline"
        last_seen = u.last_seen_at if show_last_seen else None
        member_outs.append(
            ConversationMemberOut(
                user_id=u.id,
                username=u.username,
                display_name=u.display_name,
                avatar_url=u.avatar_url,
                role=m.role,
                native_language=u.native_language,
                preferred_translation_language=u.preferred_translation_language,
                online_status=online_status,
                last_seen_at=last_seen,
                last_read_message_id=m.last_read_message_id if (p.read_receipts_enabled if p else True) else None,
            )
        )
        if convo.conversation_type == "direct" and u.id != viewer_id:
            peer_out = UserLookupOut(
                id=u.id,
                username=u.username,
                display_name=u.display_name,
                avatar_url=u.avatar_url,
                country=u.country,
                native_language=u.native_language,
                preferred_translation_language=u.preferred_translation_language,
                online_status=online_status,
                last_seen_at=last_seen,
            )

    title = peer_out.display_name if (convo.conversation_type == "direct" and peer_out) else (convo.title or "Private Group")
    avatar_url = peer_out.avatar_url if (convo.conversation_type == "direct" and peer_out) else convo.avatar_url

    return ConversationOut(
        id=convo.id,
        conversation_type="group" if convo.conversation_type == "group" else "direct",
        title=title,
        avatar_url=avatar_url,
        is_pinned=viewer_member.is_pinned,
        is_muted=viewer_member.is_muted,
        unread_count=viewer_member.unread_count,
        last_message_at=convo.last_message_at,
        last_message=serialized_last,
        peer=peer_out,
        members=member_outs,
    )


async def create_or_get_direct_conversation(
    db: AsyncSession, current_user: User, peer_user_id: uuid.UUID
) -> ConversationOut:
    """Create or resume a private 1:1 conversation between two active, unblocked users."""
    if peer_user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot create a direct conversation with yourself.",
        )

    blocked_ids = await _get_blocked_user_ids(db, current_user.id)
    if peer_user_id in blocked_ids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot message a blocked user.",
        )

    peer = (
        await db.execute(
            select(User).where(
                User.id == peer_user_id,
                User.is_active.is_(True),
                User.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if peer is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    pair_key = _canonical_pair_key(current_user.id, peer.id)
    convo = (
        await db.execute(select(Conversation).where(Conversation.direct_pair_key == pair_key))
    ).scalar_one_or_none()

    if convo is None:
        convo = Conversation(
            conversation_type="direct",
            direct_pair_key=pair_key,
            created_by=current_user.id,
        )
        db.add(convo)
        await db.flush()
        db.add(ConversationMember(conversation_id=convo.id, user_id=current_user.id, role="member"))
        db.add(ConversationMember(conversation_id=convo.id, user_id=peer.id, role="member"))
        await db.commit()

    _, viewer_member = await _require_membership(db, convo.id, current_user.id)
    return await _build_conversation_out(db, convo, viewer_member, current_user.id)


async def create_private_group_conversation(
    db: AsyncSession,
    current_user: User,
    title: str,
    member_ids: list[uuid.UUID],
) -> ConversationOut:
    """Create a private invited group conversation (strictly private, no public discovery)."""
    blocked_ids = await _get_blocked_user_ids(db, current_user.id)
    unique_invitees = [uid for uid in dict.fromkeys(member_ids) if uid != current_user.id]
    if not unique_invitees:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Select at least one other person for a private group.",
        )
    if any(uid in blocked_ids for uid in unique_invitees):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot add blocked users to a private group.",
        )

    valid_users = (
        await db.execute(
            select(User.id).where(
                User.id.in_(unique_invitees),
                User.is_active.is_(True),
                User.deleted_at.is_(None),
            )
        )
    ).scalars().all()
    if len(valid_users) != len(unique_invitees):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="One or more invited users could not be found.",
        )

    convo = Conversation(
        conversation_type="group",
        title=title,
        created_by=current_user.id,
    )
    db.add(convo)
    await db.flush()
    db.add(ConversationMember(conversation_id=convo.id, user_id=current_user.id, role="owner"))
    for uid in unique_invitees:
        db.add(ConversationMember(conversation_id=convo.id, user_id=uid, role="member"))
    await db.commit()

    _, viewer_member = await _require_membership(db, convo.id, current_user.id)
    return await _build_conversation_out(db, convo, viewer_member, current_user.id)


async def list_conversations_detailed(
    db: AsyncSession, current_user: User, limit: int = 30, offset: int = 0
) -> tuple[list[ConversationOut], int]:
    """List user's private 1:1 and group conversations sorted by pin and recency."""
    total = (
        await db.execute(
            select(func.count())
            .select_from(ConversationMember)
            .where(
                ConversationMember.user_id == current_user.id,
                ConversationMember.left_at.is_(None),
            )
        )
    ).scalar_one()

    rows = (
        await db.execute(
            select(Conversation, ConversationMember)
            .join(ConversationMember, ConversationMember.conversation_id == Conversation.id)
            .where(
                ConversationMember.user_id == current_user.id,
                ConversationMember.left_at.is_(None),
            )
            .order_by(
                ConversationMember.is_pinned.desc(),
                Conversation.last_message_at.desc(),
                Conversation.created_at.desc(),
            )
            .limit(limit)
            .offset(offset)
        )
    ).all()

    items: list[ConversationOut] = []
    for convo, member in rows:
        items.append(await _build_conversation_out(db, convo, member, current_user.id))
    return items, int(total)


async def get_conversation_detail(
    db: AsyncSession, current_user: User, conversation_id: uuid.UUID
) -> ConversationOut:
    """Return details for a private conversation the user belongs to."""
    convo, member = await _require_membership(db, conversation_id, current_user.id)
    return await _build_conversation_out(db, convo, member, current_user.id)


async def set_conversation_pin(
    db: AsyncSession, current_user: User, conversation_id: uuid.UUID, enabled: bool
) -> ConversationOut:
    convo, member = await _require_membership(db, conversation_id, current_user.id)
    member.is_pinned = enabled
    await db.commit()
    return await _build_conversation_out(db, convo, member, current_user.id)


async def set_conversation_mute(
    db: AsyncSession, current_user: User, conversation_id: uuid.UUID, enabled: bool
) -> ConversationOut:
    convo, member = await _require_membership(db, conversation_id, current_user.id)
    member.is_muted = enabled
    await db.commit()
    return await _build_conversation_out(db, convo, member, current_user.id)


async def list_messages(
    db: AsyncSession,
    current_user: User,
    conversation_id: uuid.UUID,
    limit: int = 40,
    before_id: uuid.UUID | None = None,
) -> tuple[list[MessageOut], int]:
    """Return paginated conversation messages ordered chronologically (oldest -> newest in page)."""
    await _require_membership(db, conversation_id, current_user.id)
    total = (
        await db.execute(
            select(func.count())
            .select_from(Message)
            .where(Message.conversation_id == conversation_id)
        )
    ).scalar_one()

    stmt = select(Message).where(Message.conversation_id == conversation_id)
    if before_id is not None:
        anchor = (
            await db.execute(
                select(Message).where(
                    Message.id == before_id,
                    Message.conversation_id == conversation_id,
                )
            )
        ).scalar_one_or_none()
        if anchor is not None:
            stmt = stmt.where(Message.created_at < anchor.created_at)

    rows = (
        await db.execute(stmt.order_by(Message.created_at.desc()).limit(limit))
    ).scalars().all()

    # Fetching messages confirms delivery to this participant
    now = utc_now()
    newly_delivered_ids: list[uuid.UUID] = []
    for msg in rows:
        if msg.sender_id != current_user.id and msg.delivered_at is None:
            msg.delivered_at = now
            newly_delivered_ids.append(msg.id)
    if newly_delivered_ids:
        await db.commit()
        members_full = await _get_active_members_with_prefs(db, conversation_id)
        await ws_manager.broadcast_to_users(
            [m.user_id for m, _, _ in members_full],
            {
                "type": "message.delivered",
                "conversation_id": str(conversation_id),
                "message_ids": [str(mid) for mid in newly_delivered_ids],
                "delivered_at": now.isoformat(),
            },
            exclude_user_id=current_user.id,
        )

    ordered = list(reversed(rows))
    members_full = await _get_active_members_with_prefs(db, conversation_id)
    peer_read_ts = await _get_peer_read_timestamps(db, members_full, current_user.id)
    serialized = await _serialize_messages(db, ordered, current_user.id, peer_read_ts)
    return serialized, int(total)


async def search_messages(
    db: AsyncSession,
    current_user: User,
    conversation_id: uuid.UUID,
    query: str,
    limit: int = 30,
) -> list[MessageOut]:
    """Search decrypted message original text and translations within a conversation."""
    await _require_membership(db, conversation_id, current_user.id)
    cleaned = query.strip()
    if not cleaned:
        return []
    needle = cleaned.lower()

    rows = (
        await db.execute(
            select(Message)
            .where(
                Message.conversation_id == conversation_id,
                Message.deleted_at.is_(None),
            )
            .order_by(Message.created_at.desc())
        )
    ).scalars().all()

    msg_ids = [m.id for m in rows]
    trans_by_msg: dict[uuid.UUID, list[str]] = {}
    if msg_ids:
        trans_rows = (
            await db.execute(
                select(MessageTranslation).where(MessageTranslation.message_id.in_(msg_ids))
            )
        ).scalars().all()
        for tr in trans_rows:
            trans_by_msg.setdefault(tr.message_id, []).append(tr.translated_text)

    matched: list[Message] = []
    for msg in rows:
        orig = (msg.original_text or "").lower()
        trans_texts = trans_by_msg.get(msg.id, ())
        if needle in orig or any(needle in t.lower() for t in trans_texts):
            matched.append(msg)
            if len(matched) >= limit:
                break

    members_full = await _get_active_members_with_prefs(db, conversation_id)
    peer_read_ts = await _get_peer_read_timestamps(db, members_full, current_user.id)
    return await _serialize_messages(db, list(reversed(matched)), current_user.id, peer_read_ts)


async def _validate_reply_target(
    db: AsyncSession, conversation_id: uuid.UUID, reply_to_id: uuid.UUID | None
) -> None:
    if reply_to_id is None:
        return
    exists = (
        await db.execute(
            select(Message.id).where(
                Message.id == reply_to_id,
                Message.conversation_id == conversation_id,
            )
        )
    ).scalar_one_or_none()
    if exists is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Replied message was not found in this conversation.",
        )


async def _finalize_and_broadcast_message(
    db: AsyncSession,
    convo: Conversation,
    msg: Message,
    sender: User,
    members_full: list[tuple[ConversationMember, User, UserPreference | None]],
) -> MessageOut:
    now = utc_now()
    convo.last_message_at = msg.created_at

    # Increment unread count for all other active members
    recipient_ids: list[uuid.UUID] = []
    for member, user, _ in members_full:
        if user.id != sender.id:
            member.unread_count += 1
            recipient_ids.append(user.id)

    await db.commit()

    # Auto-translate into recipients' preferred languages without blocking or mutating original_text
    recipients_with_prefs = [(u, p) for _, u, p in members_full if u.id != sender.id]
    await auto_translate_for_recipients(db, msg, sender.id, recipients_with_prefs)

    # Mark delivered immediately if any recipient holds an active WebSocket connection
    if any(ws_manager.is_user_connected(uid) for uid in recipient_ids):
        msg.delivered_at = now
        await db.commit()

    peer_read_ts = await _get_peer_read_timestamps(db, members_full, sender.id)
    serialized_for_sender = (await _serialize_messages(db, [msg], sender.id, peer_read_ts))[0]

    for _, user, _ in members_full:
        serialized_for_user = (
            serialized_for_sender
            if user.id == sender.id
            else (await _serialize_messages(db, [msg], user.id, []))[0]
        )
        await ws_manager.send_to_user(
            user.id,
            {
                "type": "message.created",
                "conversation_id": str(convo.id),
                "message": serialized_for_user.model_dump(mode="json"),
            },
        )
    return serialized_for_sender


async def send_text_message(
    db: AsyncSession,
    current_user: User,
    conversation_id: uuid.UUID,
    original_text: str,
    reply_to_id: uuid.UUID | None = None,
    client_message_id: str | None = None,
) -> MessageOut:
    """Create a text message, identify its language, auto-translate for recipients, and broadcast."""
    convo, _ = await _require_membership(db, conversation_id, current_user.id)
    await _validate_reply_target(db, conversation_id, reply_to_id)

    if client_message_id:
        existing = (
            await db.execute(
                select(Message).where(
                    Message.conversation_id == conversation_id,
                    Message.sender_id == current_user.id,
                    Message.client_message_id == client_message_id,
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            members_full = await _get_active_members_with_prefs(db, conversation_id)
            peer_read_ts = await _get_peer_read_timestamps(db, members_full, current_user.id)
            return (await _serialize_messages(db, [existing], current_user.id, peer_read_ts))[0]

    members_full = await _get_active_members_with_prefs(db, conversation_id)
    if convo.conversation_type == "direct":
        blocked_ids = await _get_blocked_user_ids(db, current_user.id)
        for _, u, _ in members_full:
            if u.id in blocked_ids:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Messaging is blocked between participants.",
                )

    detected_lang = await detect_text_language(
        original_text, fallback_code=current_user.native_language
    )
    msg = Message(
        conversation_id=conversation_id,
        sender_id=current_user.id,
        reply_to_id=reply_to_id,
        message_type="text",
        original_text=original_text,
        detected_language=detected_lang,
        client_message_id=client_message_id,
    )
    db.add(msg)
    await db.flush()
    return await _finalize_and_broadcast_message(db, convo, msg, current_user, members_full)


async def send_attachment_message(
    db: AsyncSession,
    current_user: User,
    conversation_id: uuid.UUID,
    attachment_type: str,
    file: UploadFile,
    caption: str | None = None,
    duration_ms: int | None = None,
    reply_to_id: uuid.UUID | None = None,
) -> MessageOut:
    """Upload a validated attachment (image, video, voice, or file) and create a message."""
    convo, _ = await _require_membership(db, conversation_id, current_user.id)
    await _validate_reply_target(db, conversation_id, reply_to_id)
    members_full = await _get_active_members_with_prefs(db, conversation_id)

    saved = await save_chat_attachment(file, conversation_id, attachment_type)
    cleaned_caption = caption.strip() if caption and caption.strip() else None
    detected_lang = (
        await detect_text_language(cleaned_caption, fallback_code=current_user.native_language)
        if cleaned_caption
        else current_user.native_language
    )

    msg = Message(
        conversation_id=conversation_id,
        sender_id=current_user.id,
        reply_to_id=reply_to_id,
        message_type=attachment_type,
        original_text=cleaned_caption,
        detected_language=detected_lang,
    )
    db.add(msg)
    await db.flush()

    att = MessageAttachment(
        message_id=msg.id,
        attachment_type=attachment_type,
        storage_key=saved.storage_key,
        file_name=saved.file_name,
        mime_type=saved.mime_type,
        file_size_bytes=saved.file_size_bytes,
        duration_ms=duration_ms,
    )
    db.add(att)
    await db.flush()
    return await _finalize_and_broadcast_message(db, convo, msg, current_user, members_full)


async def edit_message(
    db: AsyncSession,
    current_user: User,
    conversation_id: uuid.UUID,
    message_id: uuid.UUID,
    new_text: str,
) -> MessageOut:
    """Edit the sender's own text message and refresh translations."""
    await _require_membership(db, conversation_id, current_user.id)
    msg = (
        await db.execute(
            select(Message).where(
                Message.id == message_id,
                Message.conversation_id == conversation_id,
            )
        )
    ).scalar_one_or_none()
    if msg is None or msg.deleted_at is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found.")
    if msg.sender_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only edit your own messages.",
        )
    if msg.message_type != "text":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only text messages can be edited.",
        )

    msg.original_text = new_text
    msg.detected_language = await detect_text_language(
        new_text, fallback_code=current_user.native_language
    )
    msg.is_edited = True
    msg.edited_at = utc_now()

    await db.execute(
        delete(MessageTranslation).where(MessageTranslation.message_id == msg.id)
    )
    await db.commit()

    members_full = await _get_active_members_with_prefs(db, conversation_id)
    recipients = [(u, p) for _, u, p in members_full if u.id != current_user.id]
    await auto_translate_for_recipients(db, msg, current_user.id, recipients)

    peer_read_ts = await _get_peer_read_timestamps(db, members_full, current_user.id)
    updated_out = (await _serialize_messages(db, [msg], current_user.id, peer_read_ts))[0]
    for _, user, _ in members_full:
        out_for_user = (
            updated_out
            if user.id == current_user.id
            else (await _serialize_messages(db, [msg], user.id, []))[0]
        )
        await ws_manager.send_to_user(
            user.id,
            {
                "type": "message.updated",
                "conversation_id": str(conversation_id),
                "message": out_for_user.model_dump(mode="json"),
            },
        )
    return updated_out


async def delete_message(
    db: AsyncSession,
    current_user: User,
    conversation_id: uuid.UUID,
    message_id: uuid.UUID,
) -> MessageOut:
    """Soft-delete the sender's own message and broadcast deletion."""
    await _require_membership(db, conversation_id, current_user.id)
    msg = (
        await db.execute(
            select(Message).where(
                Message.id == message_id,
                Message.conversation_id == conversation_id,
            )
        )
    ).scalar_one_or_none()
    if msg is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found.")
    if msg.sender_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only delete your own messages.",
        )

    msg.deleted_at = utc_now()
    msg.original_text = None
    await db.commit()

    members_full = await _get_active_members_with_prefs(db, conversation_id)
    deleted_out = (await _serialize_messages(db, [msg], current_user.id, []))[0]
    await ws_manager.broadcast_to_users(
        [m.user_id for m, _, _ in members_full],
        {
            "type": "message.deleted",
            "conversation_id": str(conversation_id),
            "message_id": str(msg.id),
            "deleted_at": msg.deleted_at.isoformat() if msg.deleted_at else None,
        },
    )
    return deleted_out


async def forward_message(
    db: AsyncSession,
    current_user: User,
    source_conversation_id: uuid.UUID,
    message_id: uuid.UUID,
    target_conversation_id: uuid.UUID,
) -> MessageOut:
    """Forward a message from one private conversation to another."""
    await _require_membership(db, source_conversation_id, current_user.id)
    target_convo, _ = await _require_membership(db, target_conversation_id, current_user.id)

    src_msg = (
        await db.execute(
            select(Message).where(
                Message.id == message_id,
                Message.conversation_id == source_conversation_id,
                Message.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if src_msg is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found.")

    forwarded = Message(
        conversation_id=target_conversation_id,
        sender_id=current_user.id,
        forwarded_from_id=src_msg.id,
        message_type=src_msg.message_type,
        original_text=src_msg.original_text,
        detected_language=src_msg.detected_language,
    )
    db.add(forwarded)
    await db.flush()

    src_attachments = (
        await db.execute(select(MessageAttachment).where(MessageAttachment.message_id == src_msg.id))
    ).scalars().all()
    for att in src_attachments:
        db.add(
            MessageAttachment(
                message_id=forwarded.id,
                attachment_type=att.attachment_type,
                storage_key=att.storage_key,
                file_name=att.file_name,
                mime_type=att.mime_type,
                file_size_bytes=att.file_size_bytes,
                duration_ms=att.duration_ms,
                width=att.width,
                height=att.height,
            )
        )
    await db.flush()

    members_full = await _get_active_members_with_prefs(db, target_conversation_id)
    return await _finalize_and_broadcast_message(
        db, target_convo, forwarded, current_user, members_full
    )


async def toggle_reaction(
    db: AsyncSession,
    current_user: User,
    conversation_id: uuid.UUID,
    message_id: uuid.UUID,
    emoji: str,
) -> MessageOut:
    """Toggle an emoji reaction on a non-deleted message."""
    await _require_membership(db, conversation_id, current_user.id)
    msg = (
        await db.execute(
            select(Message).where(
                Message.id == message_id,
                Message.conversation_id == conversation_id,
                Message.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if msg is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found.")

    existing = (
        await db.execute(
            select(MessageReaction).where(
                MessageReaction.message_id == msg.id,
                MessageReaction.user_id == current_user.id,
                MessageReaction.emoji == emoji,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        await db.delete(existing)
    else:
        db.add(MessageReaction(message_id=msg.id, user_id=current_user.id, emoji=emoji))
    await db.commit()

    members_full = await _get_active_members_with_prefs(db, conversation_id)
    peer_read_ts = await _get_peer_read_timestamps(db, members_full, current_user.id)
    updated_out = (await _serialize_messages(db, [msg], current_user.id, peer_read_ts))[0]
    for _, user, _ in members_full:
        out_for_user = (
            updated_out
            if user.id == current_user.id
            else (await _serialize_messages(db, [msg], user.id, []))[0]
        )
        await ws_manager.send_to_user(
            user.id,
            {
                "type": "message.reaction",
                "conversation_id": str(conversation_id),
                "message_id": str(msg.id),
                "reactions": [r.model_dump(mode="json") for r in out_for_user.reactions],
            },
        )
    return updated_out


async def mark_conversation_read(
    db: AsyncSession,
    current_user: User,
    conversation_id: uuid.UUID,
    last_read_message_id: uuid.UUID | None = None,
) -> None:
    """Reset unread_count and advance read receipt cursor for the current member."""
    _, member = await _require_membership(db, conversation_id, current_user.id)
    target_msg_id = last_read_message_id
    if target_msg_id is None:
        latest = (
            await db.execute(
                select(Message.id)
                .where(Message.conversation_id == conversation_id)
                .order_by(Message.created_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        target_msg_id = latest

    member.unread_count = 0
    if target_msg_id is not None:
        member.last_read_message_id = target_msg_id
    await db.commit()

    prefs = (
        await db.execute(select(UserPreference).where(UserPreference.user_id == current_user.id))
    ).scalar_one_or_none()
    if prefs is None or prefs.read_receipts_enabled:
        members_full = await _get_active_members_with_prefs(db, conversation_id)
        await ws_manager.broadcast_to_users(
            [m.user_id for m, _, _ in members_full],
            {
                "type": "message.read",
                "conversation_id": str(conversation_id),
                "reader_id": str(current_user.id),
                "last_read_message_id": str(target_msg_id) if target_msg_id else None,
            },
            exclude_user_id=current_user.id,
        )
