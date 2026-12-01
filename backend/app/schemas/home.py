from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel


class FriendSummaryOut(BaseModel):
    """Summary of a confirmed friend or contact."""

    id: uuid.UUID
    username: str
    display_name: str
    avatar_url: str | None = None
    native_language: str
    preferred_translation_language: str
    online_status: str
    last_seen_at: datetime | None = None


class ConversationSummaryOut(BaseModel):
    """Summary of a recent private 1:1 or group conversation."""

    id: uuid.UUID
    conversation_type: str
    title: str
    avatar_url: str | None = None
    unread_count: int
    is_pinned: bool
    last_message_at: datetime | None = None
    last_message_preview: str | None = None


class CallSummaryOut(BaseModel):
    """Summary of a recent or missed call."""

    id: uuid.UUID
    call_type: str
    status: str
    peer_name: str
    peer_avatar_url: str | None = None
    ai_translation_enabled: bool
    duration_seconds: int | None = None
    started_at: datetime


class ActivityItemOut(BaseModel):
    """Recent private activity notification item."""

    id: uuid.UUID
    notification_type: str
    title: str
    body: str
    is_read: bool
    created_at: datetime


class HomeSummaryResponse(BaseModel):
    """Aggregated Phase 1 real-database home screen payload (no public feeds)."""

    online_friends: list[FriendSummaryOut]
    recent_conversations: list[ConversationSummaryOut]
    recent_calls: list[CallSummaryOut]
    missed_calls_count: int
    unread_notifications_count: int
    recent_activity: list[ActivityItemOut]
    total_contacts_count: int
