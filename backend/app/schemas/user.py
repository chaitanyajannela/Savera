from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.schemas.auth import validate_username_value


class UpdateProfileRequest(BaseModel):
    """Update user identity, bio, country, or language profile."""

    display_name: str | None = Field(default=None, min_length=1, max_length=80)
    username: str | None = Field(default=None, min_length=3, max_length=32)
    country: str | None = Field(default=None, min_length=2, max_length=100)
    native_language: str | None = Field(default=None, min_length=2, max_length=16)
    preferred_translation_language: str | None = Field(default=None, min_length=2, max_length=16)
    bio: str | None = Field(default=None, max_length=300)
    online_status: Literal["online", "away", "offline"] | None = None

    @field_validator("username")
    @classmethod
    def _validate_username(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return validate_username_value(value)

    @field_validator("display_name", "country")
    @classmethod
    def _strip_non_empty(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned


class UpdatePreferencesRequest(BaseModel):
    """Partial update for privacy, notifications, theme, and translation modes."""

    default_translation_mode: Literal["voice_translation", "voice_and_subtitles", "original_and_subtitles"] | None = None
    auto_translate_messages: bool | None = None
    auto_translate_calls: bool | None = None
    ai_audio_processing_consent: bool | None = None
    retain_call_transcripts: bool | None = None
    show_online_status: bool | None = None
    show_last_seen: bool | None = None
    read_receipts_enabled: bool | None = None
    push_messages_enabled: bool | None = None
    push_calls_enabled: bool | None = None
    push_friend_requests_enabled: bool | None = None
    theme_mode: Literal["light", "dark", "system"] | None = None


class RegisterDeviceRequest(BaseModel):
    """Register or update device push token metadata."""

    device_identifier: str = Field(min_length=2, max_length=128)
    platform: Literal["android", "ios", "web"] = "android"
    device_name: str | None = Field(default=None, max_length=120)
    app_version: str | None = Field(default=None, max_length=32)
    push_token: str | None = Field(default=None, max_length=512)


class DeleteAccountRequest(BaseModel):
    """Account deletion confirmation payload."""

    password: str | None = Field(default=None, max_length=128)
    confirmation_phrase: Literal["DELETE MY SAVERA ACCOUNT"]


class BlockedUserOut(BaseModel):
    """Blocked user list entry."""

    id: uuid.UUID
    blocked_user_id: uuid.UUID
    username: str
    display_name: str
    avatar_url: str | None = None
    reason: str | None = None
    created_at: datetime
