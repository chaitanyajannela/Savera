from __future__ import annotations

import uuid

from fastapi import HTTPException, status
from sqlalchemy import delete, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import utc_now
from app.models.notification import Notification
from app.models.social import BlockedUser, FriendRequest, Friendship, UserReport
from app.models.user import User, UserPreference
from app.realtime.ws_manager import ws_manager
from app.schemas.contacts import (
    ContactsOverviewOut,
    FriendRequestOut,
    NotificationOut,
    ReportUserRequest,
)
from app.schemas.home import FriendSummaryOut
from app.schemas.messaging import UserLookupOut
from app.schemas.user import BlockedUserOut


def _canonical_pair(a: uuid.UUID, b: uuid.UUID) -> tuple[uuid.UUID, uuid.UUID]:
    return (a, b) if str(a) < str(b) else (b, a)


def _serialize_lookup(user: User, prefs: UserPreference | None) -> UserLookupOut:
    show_online = prefs.show_online_status if prefs else True
    show_last_seen = prefs.show_last_seen if prefs else True
    return UserLookupOut(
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


async def _load_users_map(
    db: AsyncSession, user_ids: set[uuid.UUID]
) -> dict[uuid.UUID, tuple[User, UserPreference | None]]:
    if not user_ids:
        return {}
    rows = (
        await db.execute(
            select(User, UserPreference)
            .outerjoin(UserPreference, UserPreference.user_id == User.id)
            .where(User.id.in_(user_ids))
        )
    ).all()
    return {u.id: (u, p) for u, p in rows}


async def _is_blocked_either_way(
    db: AsyncSession, user_a: uuid.UUID, user_b: uuid.UUID
) -> bool:
    row = (
        await db.execute(
            select(BlockedUser.id).where(
                or_(
                    (BlockedUser.blocker_id == user_a) & (BlockedUser.blocked_id == user_b),
                    (BlockedUser.blocker_id == user_b) & (BlockedUser.blocked_id == user_a),
                )
            )
        )
    ).scalar_one_or_none()
    return row is not None


async def get_contacts_overview(
    db: AsyncSession, current_user: User
) -> ContactsOverviewOut:
    """Return confirmed friends, incoming/outgoing pending friend requests, and blocked users."""
    blocked_rows = (
        await db.execute(
            select(BlockedUser, User)
            .join(User, User.id == BlockedUser.blocked_id)
            .where(BlockedUser.blocker_id == current_user.id)
            .order_by(BlockedUser.created_at.desc())
        )
    ).all()
    blocked_ids_by_me = {u.id for _, u in blocked_rows}
    blocked_users = [
        BlockedUserOut(
            id=bu.id,
            blocked_user_id=u.id,
            username=u.username,
            display_name=u.display_name,
            avatar_url=u.avatar_url,
            reason=bu.reason,
            created_at=bu.created_at,
        )
        for bu, u in blocked_rows
    ]

    also_blocked_by_rows = (
        await db.execute(
            select(BlockedUser.blocker_id).where(BlockedUser.blocked_id == current_user.id)
        )
    ).scalars().all()
    hidden_ids = blocked_ids_by_me | set(also_blocked_by_rows)

    friendships = (
        await db.execute(
            select(Friendship).where(
                or_(
                    Friendship.user_low_id == current_user.id,
                    Friendship.user_high_id == current_user.id,
                )
            )
        )
    ).scalars().all()
    friend_ids = [
        fs.user_high_id if fs.user_low_id == current_user.id else fs.user_low_id
        for fs in friendships
    ]
    visible_friend_ids = {fid for fid in friend_ids if fid not in hidden_ids}

    pending_reqs = (
        await db.execute(
            select(FriendRequest)
            .where(
                FriendRequest.status == "pending",
                or_(
                    FriendRequest.sender_id == current_user.id,
                    FriendRequest.receiver_id == current_user.id,
                ),
            )
            .order_by(FriendRequest.created_at.desc())
        )
    ).scalars().all()

    needed_ids = set(visible_friend_ids) | {current_user.id}
    for req in pending_reqs:
        needed_ids.add(req.sender_id)
        needed_ids.add(req.receiver_id)

    users_map = await _load_users_map(db, needed_ids)

    friends: list[FriendSummaryOut] = []
    for fid in visible_friend_ids:
        pair = users_map.get(fid)
        if not pair:
            continue
        u, prefs = pair
        if not u.is_active or u.deleted_at is not None:
            continue
        show_online = prefs.show_online_status if prefs else True
        show_last_seen = prefs.show_last_seen if prefs else True
        friends.append(
            FriendSummaryOut(
                id=u.id,
                username=u.username,
                display_name=u.display_name,
                avatar_url=u.avatar_url,
                native_language=u.native_language,
                preferred_translation_language=u.preferred_translation_language,
                online_status=u.online_status if show_online else "offline",
                last_seen_at=u.last_seen_at if show_last_seen else None,
            )
        )
    friends.sort(key=lambda item: (item.online_status != "online", item.display_name.lower()))

    incoming: list[FriendRequestOut] = []
    outgoing: list[FriendRequestOut] = []
    for req in pending_reqs:
        if req.sender_id in hidden_ids or req.receiver_id in hidden_ids:
            continue
        s_pair = users_map.get(req.sender_id)
        r_pair = users_map.get(req.receiver_id)
        if not s_pair or not r_pair:
            continue
        out = FriendRequestOut(
            id=req.id,
            sender=_serialize_lookup(*s_pair),
            receiver=_serialize_lookup(*r_pair),
            status=req.status,
            note=req.note,
            responded_at=req.responded_at,
            created_at=req.created_at,
        )
        if req.receiver_id == current_user.id:
            incoming.append(out)
        else:
            outgoing.append(out)

    return ContactsOverviewOut(
        friends=friends,
        incoming_requests=incoming,
        outgoing_requests=outgoing,
        blocked_users=blocked_users,
    )


async def send_friend_request(
    db: AsyncSession,
    current_user: User,
    receiver_user_id: uuid.UUID,
    note: str | None = None,
) -> FriendRequestOut:
    """Send a private friend invite (or auto-accept if reciprocal pending invite exists)."""
    if receiver_user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot send a friend request to yourself.",
        )

    target = (
        await db.execute(
            select(User).where(
                User.id == receiver_user_id,
                User.is_active.is_(True),
                User.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if await _is_blocked_either_way(db, current_user.id, target.id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot connect with this user due to block settings.",
        )

    low_id, high_id = _canonical_pair(current_user.id, target.id)
    already_friends = (
        await db.execute(
            select(Friendship.id).where(
                Friendship.user_low_id == low_id,
                Friendship.user_high_id == high_id,
            )
        )
    ).scalar_one_or_none()
    if already_friends is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You are already contacts with this user.",
        )

    # Check if the target already sent us a pending invitation -> auto-accept!
    reciprocal = (
        await db.execute(
            select(FriendRequest).where(
                FriendRequest.sender_id == target.id,
                FriendRequest.receiver_id == current_user.id,
                FriendRequest.status == "pending",
            )
        )
    ).scalar_one_or_none()
    if reciprocal is not None:
        return await respond_friend_request(db, current_user, reciprocal.id, "accept")

    duplicate = (
        await db.execute(
            select(FriendRequest).where(
                FriendRequest.sender_id == current_user.id,
                FriendRequest.receiver_id == target.id,
                FriendRequest.status == "pending",
            )
        )
    ).scalar_one_or_none()
    if duplicate is not None:
        users_map = await _load_users_map(db, {current_user.id, target.id})
        return FriendRequestOut(
            id=duplicate.id,
            sender=_serialize_lookup(*users_map[current_user.id]),
            receiver=_serialize_lookup(*users_map[target.id]),
            status=duplicate.status,
            note=duplicate.note,
            responded_at=duplicate.responded_at,
            created_at=duplicate.created_at,
        )

    req = FriendRequest(
        sender_id=current_user.id,
        receiver_id=target.id,
        status="pending",
        note=note,
    )
    db.add(req)
    db.add(
        Notification(
            user_id=target.id,
            notification_type="friend_request",
            title="New Friend Request",
            body=f"{current_user.display_name} (@{current_user.username}) wants to connect on SAVERA.",
            payload_json={"sender_id": str(current_user.id)},
        )
    )
    await db.commit()
    await db.refresh(req)

    users_map = await _load_users_map(db, {current_user.id, target.id})
    out = FriendRequestOut(
        id=req.id,
        sender=_serialize_lookup(*users_map[current_user.id]),
        receiver=_serialize_lookup(*users_map[target.id]),
        status=req.status,
        note=req.note,
        responded_at=req.responded_at,
        created_at=req.created_at,
    )
    await ws_manager.send_to_user(
        target.id,
        {
            "type": "friend_request.received",
            "request": out.model_dump(mode="json"),
        },
    )
    return out


async def respond_friend_request(
    db: AsyncSession,
    current_user: User,
    request_id: uuid.UUID,
    action: str,
) -> FriendRequestOut:
    """Accept, reject (receiver), or cancel (sender) a pending friend request."""
    req = (
        await db.execute(select(FriendRequest).where(FriendRequest.id == request_id))
    ).scalar_one_or_none()
    if req is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Friend request not found.")
    if req.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Friend request is already {req.status}.",
        )

    now = utc_now()
    if action in {"accept", "reject"}:
        if req.receiver_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the recipient can accept or reject this request.",
            )
        req.status = "accepted" if action == "accept" else "rejected"
        req.responded_at = now
        if action == "accept":
            low_id, high_id = _canonical_pair(req.sender_id, req.receiver_id)
            exists = (
                await db.execute(
                    select(Friendship.id).where(
                        Friendship.user_low_id == low_id,
                        Friendship.user_high_id == high_id,
                    )
                )
            ).scalar_one_or_none()
            if exists is None:
                db.add(Friendship(user_low_id=low_id, user_high_id=high_id))
            db.add(
                Notification(
                    user_id=req.sender_id,
                    notification_type="friend_accepted",
                    title="Friend Request Accepted",
                    body=f"{current_user.display_name} accepted your friend request.",
                    payload_json={"user_id": str(current_user.id)},
                )
            )
    elif action == "cancel":
        if req.sender_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the sender can cancel this request.",
            )
        req.status = "cancelled"
        req.responded_at = now
    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unsupported action.")

    await db.commit()
    await db.refresh(req)

    users_map = await _load_users_map(db, {req.sender_id, req.receiver_id})
    out = FriendRequestOut(
        id=req.id,
        sender=_serialize_lookup(*users_map[req.sender_id]),
        receiver=_serialize_lookup(*users_map[req.receiver_id]),
        status=req.status,
        note=req.note,
        responded_at=req.responded_at,
        created_at=req.created_at,
    )
    notify_target = req.sender_id if req.receiver_id == current_user.id else req.receiver_id
    await ws_manager.send_to_user(
        notify_target,
        {
            "type": "friend_request.responded",
            "request": out.model_dump(mode="json"),
        },
    )
    return out


async def remove_friend(db: AsyncSession, current_user: User, friend_user_id: uuid.UUID) -> None:
    """Remove an existing confirmed friendship."""
    low_id, high_id = _canonical_pair(current_user.id, friend_user_id)
    result = await db.execute(
        delete(Friendship).where(
            Friendship.user_low_id == low_id,
            Friendship.user_high_id == high_id,
        )
    )
    if result.rowcount == 0:  # type: ignore[attr-defined]
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contact not found.")
    await db.commit()


async def block_user(
    db: AsyncSession,
    current_user: User,
    target_user_id: uuid.UUID,
    reason: str | None = None,
) -> None:
    """Block a user, remove any existing friendship, and cancel pending requests."""
    if target_user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot block yourself.",
        )

    existing = (
        await db.execute(
            select(BlockedUser).where(
                BlockedUser.blocker_id == current_user.id,
                BlockedUser.blocked_id == target_user_id,
            )
        )
    ).scalar_one_or_none()
    if existing is None:
        db.add(
            BlockedUser(
                blocker_id=current_user.id,
                blocked_id=target_user_id,
                reason=reason.strip() if reason else None,
            )
        )

    low_id, high_id = _canonical_pair(current_user.id, target_user_id)
    await db.execute(
        delete(Friendship).where(
            Friendship.user_low_id == low_id,
            Friendship.user_high_id == high_id,
        )
    )
    await db.commit()


async def unblock_user(db: AsyncSession, current_user: User, target_user_id: uuid.UUID) -> None:
    """Unblock a previously blocked user."""
    await db.execute(
        delete(BlockedUser).where(
            BlockedUser.blocker_id == current_user.id,
            BlockedUser.blocked_id == target_user_id,
        )
    )
    await db.commit()


async def report_user(db: AsyncSession, current_user: User, payload: ReportUserRequest) -> None:
    """Create a safety report record for moderation review."""
    if payload.reported_user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot report yourself.",
        )
    db.add(
        UserReport(
            reporter_id=current_user.id,
            reported_user_id=payload.reported_user_id,
            category=payload.category,
            details=payload.details,
            status="open",
        )
    )
    await db.commit()


async def list_notifications(
    db: AsyncSession, current_user: User, limit: int = 30, offset: int = 0
) -> tuple[list[NotificationOut], int]:
    """List in-app notifications newest first."""
    all_rows = (
        await db.execute(
            select(Notification)
            .where(Notification.user_id == current_user.id)
            .order_by(Notification.created_at.desc())
        )
    ).scalars().all()
    sliced = all_rows[offset : offset + limit]
    return [
        NotificationOut(
            id=n.id,
            notification_type=n.notification_type,
            title=n.title,
            body=n.body,
            payload_json=n.payload_json,
            is_read=n.is_read,
            read_at=n.read_at,
            created_at=n.created_at,
        )
        for n in sliced
    ], len(all_rows)


async def mark_notifications_read(
    db: AsyncSession, current_user: User, notification_id: uuid.UUID | None = None
) -> None:
    """Mark one or all unread notifications as read."""
    stmt = select(Notification).where(
        Notification.user_id == current_user.id,
        Notification.is_read.is_(False),
    )
    if notification_id is not None:
        stmt = stmt.where(Notification.id == notification_id)
    rows = (await db.execute(stmt)).scalars().all()
    now = utc_now()
    for row in rows:
        row.is_read = True
        row.read_at = now
    await db.commit()
