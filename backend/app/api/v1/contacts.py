from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.rate_limit import rate_limit
from app.models.user import User
from app.schemas.common import MessageResponse
from app.schemas.contacts import (
    BlockUserRequest,
    ContactsOverviewOut,
    FriendRequestOut,
    ReportUserRequest,
    SendFriendRequestPayload,
)
from app.services import contacts_service

router = APIRouter(prefix="/contacts", tags=["Private Contacts & Invitations"])


@router.get("", response_model=ContactsOverviewOut)
async def get_contacts_overview(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ContactsOverviewOut:
    """Return confirmed contacts, pending friend requests, and blocked users."""
    return await contacts_service.get_contacts_overview(db, current_user)


@router.post(
    "/requests",
    response_model=FriendRequestOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("friend_request", 20, 60))],
)
async def send_friend_request(
    payload: SendFriendRequestPayload,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FriendRequestOut:
    """Send a private friend request to another SAVERA user."""
    return await contacts_service.send_friend_request(
        db, current_user, payload.receiver_user_id, note=payload.note
    )


@router.post("/requests/{request_id}/{action}", response_model=FriendRequestOut)
async def respond_friend_request(
    request_id: uuid.UUID,
    action: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FriendRequestOut:
    """Accept, reject, or cancel a pending friend invitation."""
    return await contacts_service.respond_friend_request(db, current_user, request_id, action)


@router.delete("/{friend_user_id}", response_model=MessageResponse)
async def remove_contact(
    friend_user_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Remove an existing contact from your private friends list."""
    await contacts_service.remove_friend(db, current_user, friend_user_id)
    return MessageResponse(message="Contact removed.")


@router.post("/block", response_model=MessageResponse)
async def block_user(
    payload: BlockUserRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Block a user from contacting or inviting you."""
    await contacts_service.block_user(db, current_user, payload.user_id, payload.reason)
    return MessageResponse(message="User blocked.")


@router.delete("/block/{target_user_id}", response_model=MessageResponse)
async def unblock_user(
    target_user_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Unblock a previously blocked user."""
    await contacts_service.unblock_user(db, current_user, target_user_id)
    return MessageResponse(message="User unblocked.")


@router.post("/reports", response_model=MessageResponse, status_code=status.HTTP_201_CREATED)
async def report_user(
    payload: ReportUserRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Submit a private safety report."""
    await contacts_service.report_user(db, current_user, payload)
    return MessageResponse(message="Safety report submitted.")
