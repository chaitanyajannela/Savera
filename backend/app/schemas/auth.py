from __future__ import annotations

import re
import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

USERNAME_PATTERN = re.compile(r"^[a-z0-9](?:[a-z0-9_]{1,30}[a-z0-9])?$")


def validate_username_value(value: str) -> str:
    cleaned = value.strip().lower()
    if not USERNAME_PATTERN.match(cleaned) or "__" in cleaned:
        raise ValueError(
            "Username must be 3-32 characters using lowercase letters, numbers, or single underscores."
        )
    return cleaned


def validate_password_strength(value: str) -> str:
    if len(value) < 8 or len(value) > 128:
        raise ValueError("Password must be between 8 and 128 characters.")
    if not any(ch.isalpha() for ch in value) or not any(ch.isdigit() for ch in value):
        raise ValueError("Password must contain at least one letter and one number.")
    return value


class DeviceContext(BaseModel):
    """Client device metadata sent during login or registration."""

    device_identifier: str = Field(default="android-default", min_length=2, max_length=128)
    platform: Literal["android", "ios", "web"] = "android"
    device_name: str | None = Field(default=None, max_length=120)
    app_version: str | None = Field(default=None, max_length=32)


class RegisterRequest(BaseModel):
    """User registration payload collecting language and profile onboarding details."""

    email: EmailStr
    username: str = Field(min_length=3, max_length=32)
    password: str = Field(min_length=8, max_length=128)
    display_name: str = Field(min_length=1, max_length=80)
    country: str = Field(min_length=2, max_length=100)
    native_language: str = Field(default="en", min_length=2, max_length=16)
    preferred_translation_language: str = Field(default="id", min_length=2, max_length=16)
    bio: str | None = Field(default=None, max_length=300)
    device: DeviceContext | None = None

    @field_validator("email")
    @classmethod
    def _normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("username")
    @classmethod
    def _check_username(cls, value: str) -> str:
        return validate_username_value(value)

    @field_validator("password")
    @classmethod
    def _check_password(cls, value: str) -> str:
        return validate_password_strength(value)

    @field_validator("display_name", "country")
    @classmethod
    def _strip_required(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("bio")
    @classmethod
    def _strip_bio(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class LoginRequest(BaseModel):
    """Login request accepting email or username plus password."""

    identifier: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=1, max_length=128)
    device: DeviceContext | None = None

    @field_validator("identifier")
    @classmethod
    def _normalize_identifier(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if not cleaned:
            raise ValueError("Identifier cannot be empty.")
        return cleaned


class RefreshTokenRequest(BaseModel):
    """Refresh token rotation request."""

    refresh_token: str = Field(min_length=16, max_length=512)


class LogoutRequest(BaseModel):
    """Logout request revoking the active refresh token."""

    refresh_token: str | None = Field(default=None, max_length=512)


class VerifyEmailRequest(BaseModel):
    """Email verification confirmation request."""

    email: EmailStr
    token: str = Field(min_length=6, max_length=512)

    @field_validator("email")
    @classmethod
    def _normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class ResendVerificationRequest(BaseModel):
    """Request to resend an email verification token."""

    email: EmailStr

    @field_validator("email")
    @classmethod
    def _normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class ForgotPasswordRequest(BaseModel):
    """Initiate password recovery email."""

    email: EmailStr

    @field_validator("email")
    @classmethod
    def _normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class ResetPasswordRequest(BaseModel):
    """Complete password recovery with a valid reset token."""

    email: EmailStr
    token: str = Field(min_length=8, max_length=512)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def _normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("new_password")
    @classmethod
    def _check_password(cls, value: str) -> str:
        return validate_password_strength(value)


class GoogleAuthRequest(BaseModel):
    """Google ID token authentication payload."""

    id_token: str = Field(min_length=20)
    country: str = Field(default="United States", min_length=2, max_length=100)
    native_language: str = Field(default="en", min_length=2, max_length=16)
    preferred_translation_language: str = Field(default="id", min_length=2, max_length=16)
    device: DeviceContext | None = None


class TokenPair(BaseModel):
    """Issued JWT access token and rotating opaque refresh token."""

    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int


class UserPreferenceOut(BaseModel):
    """Serialized user preference settings."""

    default_translation_mode: Literal[
        "voice_translation",
        "voice_and_subtitles",
        "original_and_subtitles",
    ]
    auto_translate_messages: bool
    auto_translate_calls: bool
    ai_audio_processing_consent: bool
    retain_call_transcripts: bool
    show_online_status: bool
    show_last_seen: bool
    read_receipts_enabled: bool
    push_messages_enabled: bool
    push_calls_enabled: bool
    push_friend_requests_enabled: bool
    theme_mode: Literal["light", "dark", "system"]
    updated_at: datetime

    model_config = {"from_attributes": True}


class UserOut(BaseModel):
    """Public/authenticated user profile payload."""

    id: uuid.UUID
    email: EmailStr
    username: str
    display_name: str
    avatar_url: str | None = None
    country: str
    native_language: str
    preferred_translation_language: str
    bio: str | None = None
    is_email_verified: bool
    online_status: str
    last_seen_at: datetime | None = None
    created_at: datetime
    preferences: UserPreferenceOut

    model_config = {"from_attributes": True}


class AuthResponse(BaseModel):
    """Complete auth payload returned on register, login, or token refresh."""

    user: UserOut
    tokens: TokenPair
    email_verification_required: bool = False


class DemoProfileOut(BaseModel):
    """Development-only quick-start demo profile metadata for preview login."""

    username: str
    email: EmailStr
    display_name: str
    country: str
    native_language: str
    preferred_translation_language: str
    bio: str
    password: str
