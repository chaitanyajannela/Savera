from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, JsonType, UUIDPrimaryKeyMixin, utc_now


class Call(Base, UUIDPrimaryKeyMixin):
    """Voice or video call metadata (calls are never recorded by default)."""

    __tablename__ = "calls"
    __table_args__ = (
        Index("ix_calls_initiator_created", "initiator_id", "created_at"),
        Index("ix_calls_conversation_created", "conversation_id", "created_at"),
    )

    conversation_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("conversations.id", ondelete="SET NULL"),
        nullable=True,
    )
    initiator_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    call_type: Mapped[str] = mapped_column(String(16), nullable=False, default="voice")
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="ringing")
    ai_translation_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    answered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class CallParticipant(Base, UUIDPrimaryKeyMixin):
    """Per-participant call state, independent translation mode, and latency telemetry."""

    __tablename__ = "call_participants"
    __table_args__ = (
        UniqueConstraint("call_id", "user_id", name="uq_call_participants_call_user"),
        Index("ix_call_participants_user_id", "user_id"),
    )

    call_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("calls.id", ondelete="CASCADE"),
        nullable=False,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    role: Mapped[str] = mapped_column(String(16), nullable=False, default="participant")
    participant_status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="invited"
    )
    spoken_language: Mapped[str] = mapped_column(String(16), nullable=False, default="en")
    target_language: Mapped[str] = mapped_column(String(16), nullable=False, default="id")
    translation_mode: Mapped[str] = mapped_column(
        String(32), nullable=False, default="voice_and_subtitles"
    )
    avg_e2e_latency_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    joined_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    left_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class CallEvent(Base, UUIDPrimaryKeyMixin):
    """Structured call lifecycle, ICE recovery, and AI fallback telemetry events."""

    __tablename__ = "call_events"
    __table_args__ = (
        Index("ix_call_events_call_created", "call_id", "created_at"),
    )

    call_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("calls.id", ondelete="CASCADE"),
        nullable=False,
    )
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    event_type: Mapped[str] = mapped_column(String(48), nullable=False)
    metadata_json: Mapped[dict[str, Any] | None] = mapped_column(JsonType, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
