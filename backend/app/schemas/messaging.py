from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator


class UserLookupOut(BaseModel):
    """Private user lookup result for initiating 1:1 or private group conversations."""

    id: uuid.UUID
    username: str
    display_name: str
    avatar_url: str | None = None
    country: str
    native_language: str
    preferred_translation_language: str
    online_status: str
    last_seen_at: datetime | None = None


class CreateDirectConversationRequest(BaseModel):
    """Create or resume a private 1:1 conversation with another user."""

    peer_user_id: uuid.UUID


class CreateGroupConversationRequest(BaseModel):
    """Create a private invited group conversation."""

    title: str = Field(min_length=1, max_length=120)
    member_ids: list[uuid.UUID] = Field(min_length=1, max_length=50)

    @field_validator("title")
    @classmethod
    def _strip_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Group title cannot be empty.")
        return cleaned


class ConversationMemberOut(BaseModel):
    """Member details inside a private conversation."""

    user_id: uuid.UUID
    username: str
    display_name: str
    avatar_url: str | None = None
    role: str
    native_language: str
    preferred_translation_language: str
    online_status: str
    last_seen_at: datetime | None = None
    last_read_message_id: uuid.UUID | None = None


class MessageAttachmentOut(BaseModel):
    """Serialized attachment metadata."""

    id: uuid.UUID
    attachment_type: str
    storage_key: str
    file_name: str
    mime_type: str
    file_size_bytes: int
    duration_ms: int | None = None
    width: int | None = None
    height: int | None = None


class MessageReactionSummaryOut(BaseModel):
    """Aggregated reaction pill on a message."""

    emoji: str
    count: int
    reacted_by_me: bool


class MessageTranslationOut(BaseModel):
    """Cached or freshly inferred translation linked to a message."""

    source_language: str
    target_language: str
    translated_text: str
    provider_name: str
    created_at: datetime


class MessageReplyPreviewOut(BaseModel):
    """Compact quoted preview of a replied-to message."""

    id: uuid.UUID
    sender_id: uuid.UUID | None = None
    sender_name: str
    message_type: str
    original_text: str | None = None
    is_deleted: bool


class MessageOut(BaseModel):
    """Complete serialized message keeping original_text separate from translations."""

    id: uuid.UUID
    conversation_id: uuid.UUID
    sender_id: uuid.UUID | None = None
    sender_name: str
    sender_avatar_url: str | None = None
    reply_to: MessageReplyPreviewOut | None = None
    forwarded_from_id: uuid.UUID | None = None
    message_type: str
    original_text: str | None = None
    detected_language: str | None = None
    client_message_id: str | None = None
    is_edited: bool
    edited_at: datetime | None = None
    delivered_at: datetime | None = None
    deleted_at: datetime | None = None
    created_at: datetime
    translations: list[MessageTranslationOut] = Field(default_factory=list)
    attachments: list[MessageAttachmentOut] = Field(default_factory=list)
    reactions: list[MessageReactionSummaryOut] = Field(default_factory=list)
    is_read_by_peer: bool = False


class ConversationOut(BaseModel):
    """Detailed private conversation summary."""

    id: uuid.UUID
    conversation_type: Literal["direct", "group"]
    title: str
    avatar_url: str | None = None
    is_pinned: bool
    is_muted: bool
    unread_count: int
    last_message_at: datetime | None = None
    last_message: MessageOut | None = None
    peer: UserLookupOut | None = None
    members: list[ConversationMemberOut] = Field(default_factory=list)


class SendMessageRequest(BaseModel):
    """Create a text or reply message inside a private conversation."""

    message_type: Literal["text"] = "text"
    original_text: str = Field(min_length=1, max_length=4000)
    reply_to_id: uuid.UUID | None = None
    client_message_id: str | None = Field(default=None, max_length=64)

    @field_validator("original_text")
    @classmethod
    def _strip_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Message text cannot be blank.")
        return cleaned


class EditMessageRequest(BaseModel):
    """Edit an existing message's original text."""

    original_text: str = Field(min_length=1, max_length=4000)

    @field_validator("original_text")
    @classmethod
    def _strip_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Message text cannot be blank.")
        return cleaned


class ForwardMessageRequest(BaseModel):
    """Forward an existing message into another private conversation."""

    target_conversation_id: uuid.UUID


class ToggleReactionRequest(BaseModel):
    """Add or remove an emoji reaction on a message."""

    emoji: str = Field(min_length=1, max_length=16)

    @field_validator("emoji")
    @classmethod
    def _strip_emoji(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Emoji cannot be empty.")
        return cleaned


class TranslateMessageRequest(BaseModel):
    """Request on-demand AI translation for a message."""

    target_language: str = Field(min_length=2, max_length=16)
    source_language: str | None = Field(default=None, min_length=2, max_length=16)


class TranslateMessageResponse(BaseModel):
    """Result of message translation including failure-tolerant status."""

    message_id: uuid.UUID
    status: Literal["translated", "same_language", "unavailable"]
    translation: MessageTranslationOut | None = None
    error_detail: str | None = None


class MarkReadRequest(BaseModel):
    """Mark messages up to a specific message ID as read."""

    last_read_message_id: uuid.UUID | None = None


class PinMuteRequest(BaseModel):
    """Toggle pinned or muted conversation state."""

    enabled: bool
