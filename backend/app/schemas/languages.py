from __future__ import annotations

from typing import Literal

from pydantic import BaseModel


class LanguageCapabilityOut(BaseModel):
    """Supported or roadmap language metadata with strict verification gates."""

    code: str
    name: str
    native_name: str
    flag_emoji: str
    release_tier: Literal["initial", "planned"]
    profile_selectable: bool
    stt_verified: bool
    mt_verified: bool
    tts_verified: bool
    is_live_translation_ready: bool


class LanguageListResponse(BaseModel):
    """Language capability registry response."""

    languages: list[LanguageCapabilityOut]
    google_oauth_enabled: bool
