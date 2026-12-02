from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.schemas.messaging import UserLookupOut

TranslationModeType = Literal[
    "voice_translation",
    "voice_and_subtitles",
    "original_and_subtitles",
]


class IceServerOut(BaseModel):
    """WebRTC ICE server configuration (STUN / coturn TURN)."""

    urls: list[str]
    username: str | None = None
    credential: str | None = None


class CreateCallRequest(BaseModel):
    """Initiate a private 1:1 voice or video call."""

    callee_user_id: uuid.UUID
    call_type: Literal["voice", "video"] = "voice"
    conversation_id: uuid.UUID | None = None
    ai_translation_enabled: bool = True
    translation_mode: TranslationModeType | None = None
    spoken_language: str | None = None
    target_language: str | None = None


class CallParticipantOut(BaseModel):
    """Participant state and independent AI translation settings inside a call."""

    user_id: uuid.UUID
    username: str
    display_name: str
    avatar_url: str | None = None
    role: str
    participant_status: str
    spoken_language: str
    target_language: str
    translation_mode: TranslationModeType | str
    avg_e2e_latency_ms: float | None = None
    joined_at: datetime | None = None
    left_at: datetime | None = None


class CallOut(BaseModel):
    """Serialized voice or video call state (calls are never recorded by default)."""

    id: uuid.UUID
    conversation_id: uuid.UUID | None = None
    initiator_id: uuid.UUID | None = None
    call_type: Literal["voice", "video"] | str
    status: Literal["ringing", "active", "ended", "missed", "rejected", "failed"] | str
    ai_translation_enabled: bool
    started_at: datetime
    answered_at: datetime | None = None
    ended_at: datetime | None = None
    duration_seconds: int | None = None
    ice_servers: list[IceServerOut] = Field(default_factory=list)
    participants: list[CallParticipantOut] = Field(default_factory=list)
    peer: UserLookupOut | None = None


class EndCallRequest(BaseModel):
    """Terminate a call with explicit outcome."""

    status: Literal["ended", "rejected", "missed", "failed"] = "ended"


class UpdateCallSettingsRequest(BaseModel):
    """Update only the requesting participant's live AI translation settings."""

    ai_translation_enabled: bool | None = None
    translation_mode: TranslationModeType | None = None
    spoken_language: str | None = None
    target_language: str | None = None


class RecordCallEventRequest(BaseModel):
    """Log quality telemetry or non-sensitive lifecycle events."""

    event_type: str = Field(min_length=2, max_length=48)
    metadata_json: dict[str, Any] | None = None


class ReplaySubtitleRequest(BaseModel):
    """Synthesize translated audio on demand for Mode C subtitle replay."""

    text: str = Field(min_length=1, max_length=600)
    language_code: str = Field(min_length=2, max_length=16)


class ReplaySubtitleResponse(BaseModel):
    """Synthesized speech bytes encoded as base64 WAV for replay."""

    audio_base64: str
    format: str = "wav"
    sample_rate_hz: int
    language_code: str
    processing_ms: float
