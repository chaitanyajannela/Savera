from __future__ import annotations

import logging
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.registry import ai_registry, register_phase2_ai_providers
from app.core.config import get_settings
from app.models.messaging import Message, MessageTranslation
from app.models.user import User, UserPreference
from app.schemas.messaging import MessageTranslationOut
from app.services.language_registry import validate_profile_language

logger = logging.getLogger("savera.translation")


async def detect_text_language(text: str, fallback_code: str = "en") -> str:
    """Identify the spoken/written language of a text message."""
    register_phase2_ai_providers()
    provider = ai_registry.get_lang_id("lingua")
    if provider is None:
        return fallback_code
    try:
        lang_code, confidence = await provider.identify_language(b"", text_hint=text)
        if confidence < 0.20:
            return fallback_code
        return lang_code
    except (RuntimeError, ValueError, TypeError, LookupError, OSError) as exc:
        logger.warning("Language identification failed, falling back to %s: %s", fallback_code, exc)
        return fallback_code


async def translate_and_persist_message(
    db: AsyncSession,
    message: Message,
    target_language: str,
    source_language: str | None = None,
) -> tuple[str, MessageTranslationOut | None, str | None]:
    """Translate a message using real AI inference while keeping original_text intact."""
    target = validate_profile_language(target_language, "target_language")
    text = (message.original_text or "").strip()
    if not text:
        return ("unavailable", None, "This message has no translatable text.")

    # Return cached translation if already stored for this target language
    existing = (
        await db.execute(
            select(MessageTranslation).where(
                MessageTranslation.message_id == message.id,
                MessageTranslation.target_language == target,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        return (
            "translated",
            MessageTranslationOut(
                source_language=existing.source_language,
                target_language=existing.target_language,
                translated_text=existing.translated_text,
                provider_name=existing.provider_name,
                created_at=existing.created_at,
            ),
            None,
        )

    source = source_language.strip().lower() if source_language else (message.detected_language or "")
    if not source:
        source = await detect_text_language(text)
        message.detected_language = source

    if source == target:
        return ("same_language", None, None)

    register_phase2_ai_providers()
    settings = get_settings()
    mt_provider = ai_registry.get_mt(settings.mt_provider) or ai_registry.get_mt("nllb")
    if mt_provider is None:
        return ("unavailable", None, "Translation provider is not configured.")

    try:
        result = await mt_provider.translate(text=text, source_language=source, target_language=target)
    except (RuntimeError, ValueError, TypeError, LookupError, OSError):
        logger.exception("Neural translation failed for message %s", message.id)
        return ("unavailable", None, "Translation service is temporarily unavailable.")

    row = MessageTranslation(
        message_id=message.id,
        source_language=result.source_language,
        target_language=result.target_language,
        translated_text=result.translated_text,
        provider_name=result.provider_name,
    )
    db.add(row)
    await db.flush()
    await db.commit()
    await db.refresh(row)

    return (
        "translated",
        MessageTranslationOut(
            source_language=row.source_language,
            target_language=row.target_language,
            translated_text=row.translated_text,
            provider_name=row.provider_name,
            created_at=row.created_at,
        ),
        None,
    )


async def auto_translate_for_recipients(
    db: AsyncSession,
    message: Message,
    sender_id: uuid.UUID,
    recipients: list[tuple[User, UserPreference | None]],
) -> None:
    """Best-effort automatic translation for recipients whose preferred language differs."""
    if not (message.original_text or "").strip():
        return

    needed_targets: set[str] = set()
    source = message.detected_language or "en"
    for user, prefs in recipients:
        if user.id == sender_id:
            continue
        auto_enabled = prefs.auto_translate_messages if prefs else True
        target_lang = (
            user.preferred_translation_language
            if user.preferred_translation_language != source
            else user.native_language
        )
        if auto_enabled and target_lang and target_lang != source:
            needed_targets.add(target_lang)

    for target_lang in needed_targets:
        await translate_and_persist_message(
            db,
            message=message,
            target_language=target_lang,
            source_language=source,
        )
