from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.schemas.home import FriendSummaryOut
from app.schemas.messaging import UserLookupOut
from app.schemas.user import BlockedUserOut


class SendFriendRequestPayload(BaseModel):
    """Send a private friend invitation to another active user."""

    receiver_user_id: uuid.UUID
    note: str | None = Field(default=None, max_length=200)

    @field_validator("note")
    @classmethod
    def _clean_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class FriendRequestOut(BaseModel):
    """Serialized private friend request."""

    id: uuid.UUID
    sender: UserLookupOut
    receiver: UserLookupOut
    status: Literal["pending", "accepted", "rejected", "cancelled"] | str
    note: str | None = None
    responded_at: datetime | None = None
    created_at: datetime


class ContactsOverviewOut(BaseModel):
    """Complete private contacts state (friends, pending invites, blocked users)."""

    friends: list[FriendSummaryOut]
    incoming_requests: list[FriendRequestOut]
    outgoing_requests: list[FriendRequestOut]
    blocked_users: list[BlockedUserOut]


class BlockUserRequest(BaseModel):
    """Block a user from contacting or viewing status."""

    user_id: uuid.UUID
    reason: str | None = Field(default=None, max_length=250)


class ReportUserRequest(BaseModel):
    """Submit a private safety report against an abusive user."""

    reported_user_id: uuid.UUID
    category: Literal["spam", "harassment", "impersonation", "other"] = "other"
    details: str | None = Field(default=None, max_length=1000)


class NotificationOut(BaseModel):
    """Private in-app notification payload."""

    id: uuid.UUID
    notification_type: str
    title: str
    body: str
    payload_json: dict | None = None
    is_read: bool
    read_at: datetime | None = None
    created_at: datetime


class MarkNotificationsReadRequest(BaseModel):
    """Mark one or all notifications as read."""

    notification_id: uuid.UUID | None = None
