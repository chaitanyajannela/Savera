from __future__ import annotations

import logging
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import hash_password, utc_now
from app.models.messaging import Conversation, Message
from app.models.notification import Notification
from app.models.social import Friendship
from app.models.user import User, UserPreference
from app.schemas.auth import DemoProfileOut
from app.services import messaging_service

logger = logging.getLogger("savera.demo_seed")

DEMO_PASSWORD = "SaveraDemo!2026"


@dataclass(frozen=True)
class DemoProfileSpec:
    email: str
    username: str
    display_name: str
    country: str
    native_language: str
    preferred_translation_language: str
    bio: str


DEMO_PROFILE_SPECS: tuple[DemoProfileSpec, ...] = (
    DemoProfileSpec(
        email="alice.demo@savera.app",
        username="alice_demo",
        display_name="Alice Morgan",
        country="United States",
        native_language="en",
        preferred_translation_language="id",
        bio="Product designer in Seattle exploring Bahasa Indonesia with friends.",
    ),
    DemoProfileSpec(
        email="budi.demo@savera.app",
        username="budi_demo",
        display_name="Budi Santoso",
        country="Indonesia",
        native_language="id",
        preferred_translation_language="en",
        bio="Engineer in Jakarta chatting across English & Bahasa Indonesia.",
    ),
)


def list_demo_profiles() -> list[DemoProfileOut]:
    """Return quick-start demo credentials only in local development environments."""
    settings = get_settings()
    if settings.app_env != "development" or not settings.enable_demo_profiles:
        return []
    return [
        DemoProfileOut(
            username=spec.username,
            email=spec.email,
            display_name=spec.display_name,
            country=spec.country,
            native_language=spec.native_language,
            preferred_translation_language=spec.preferred_translation_language,
            bio=spec.bio,
            password=DEMO_PASSWORD,
        )
        for spec in DEMO_PROFILE_SPECS
    ]


async def _ensure_user(db: AsyncSession, spec: DemoProfileSpec) -> User:
    existing = (
        await db.execute(select(User).where(User.username == spec.username))
    ).scalar_one_or_none()
    if existing is not None:
        return existing

    now = utc_now()
    user = User(
        email=spec.email,
        username=spec.username,
        display_name=spec.display_name,
        password_hash=hash_password(DEMO_PASSWORD),
        country=spec.country,
        native_language=spec.native_language,
        preferred_translation_language=spec.preferred_translation_language,
        bio=spec.bio,
        is_email_verified=True,
        is_active=True,
        online_status="online",
        last_seen_at=now,
    )
    db.add(user)
    await db.flush()

    prefs = UserPreference(
        user_id=user.id,
        default_translation_mode="voice_and_subtitles",
        auto_translate_messages=True,
        auto_translate_calls=True,
        ai_audio_processing_consent=True,
        retain_call_transcripts=False,
        theme_mode="dark",
    )
    db.add(prefs)
    db.add(
        Notification(
            user_id=user.id,
            notification_type="system",
            title="Welcome to SAVERA Demo",
            body="Open Chats to try live bilingual English <-> Indonesian messaging.",
            is_read=False,
        )
    )
    await db.commit()
    await db.refresh(user)
    return user


async def ensure_demo_profiles(db: AsyncSession) -> list[User]:
    """Idempotently seed two verified EN/ID demo profiles, friendship, and translated chat."""
    users = [await _ensure_user(db, spec) for spec in DEMO_PROFILE_SPECS]
    alice, budi = users[0], users[1]

    low_id, high_id = (alice.id, budi.id) if str(alice.id) < str(budi.id) else (budi.id, alice.id)
    friendship = (
        await db.execute(
            select(Friendship).where(
                Friendship.user_low_id == low_id,
                Friendship.user_high_id == high_id,
            )
        )
    ).scalar_one_or_none()
    if friendship is None:
        db.add(Friendship(user_low_id=low_id, user_high_id=high_id))
        await db.commit()

    convo_out = await messaging_service.create_or_get_direct_conversation(db, alice, budi.id)
    convo = (
        await db.execute(select(Conversation).where(Conversation.id == convo_out.id))
    ).scalar_one()

    existing_msg = (
        await db.execute(select(Message.id).where(Message.conversation_id == convo.id).limit(1))
    ).scalar_one_or_none()
    if existing_msg is None:
        await messaging_service.send_text_message(
            db,
            alice,
            convo.id,
            original_text="Hey! How was your day?",
            client_message_id="savera-demo-msg-1",
        )
        await messaging_service.send_text_message(
            db,
            budi,
            convo.id,
            original_text="Hari ini menyenangkan. Aku pergi jalan-jalan.",
            client_message_id="savera-demo-msg-2",
        )
    logger.info("Demo profiles ready: @%s and @%s", alice.username, budi.username)
    return users
