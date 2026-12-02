from __future__ import annotations

from dataclasses import dataclass

from fastapi import HTTPException, status

from app.schemas.languages import LanguageCapabilityOut


@dataclass(frozen=True)
class LanguageSpec:
    code: str
    name: str
    native_name: str
    flag_emoji: str
    release_tier: str
    profile_selectable: bool
    stt_verified: bool
    mt_verified: bool
    tts_verified: bool

    def to_schema(self) -> LanguageCapabilityOut:
        return LanguageCapabilityOut(
            code=self.code,
            name=self.name,
            native_name=self.native_name,
            flag_emoji=self.flag_emoji,
            release_tier=self.release_tier,  # type: ignore[arg-type]
            profile_selectable=self.profile_selectable,
            stt_verified=self.stt_verified,
            mt_verified=self.mt_verified,
            tts_verified=self.tts_verified,
            is_live_translation_ready=(self.stt_verified and self.mt_verified and self.tts_verified),
        )


# Verification flags: EN & ID passed Silero VAD + faster-whisper + Lingua + NLLB-200 + Piper TTS tests.
_LANGUAGE_SPECS: list[LanguageSpec] = [
    LanguageSpec("en", "English", "English", "🇺🇸", "initial", True, True, True, True),
    LanguageSpec("id", "Indonesian", "Bahasa Indonesia", "🇮🇩", "initial", True, True, True, True),
    LanguageSpec("hi", "Hindi", "हिन्दी", "🇮🇳", "planned", False, False, False, False),
    LanguageSpec("te", "Telugu", "తెలుగు", "🇮🇳", "planned", False, False, False, False),
    LanguageSpec("es", "Spanish", "Español", "🇪🇸", "planned", False, False, False, False),
    LanguageSpec("fr", "French", "Français", "🇫🇷", "planned", False, False, False, False),
    LanguageSpec("de", "German", "Deutsch", "🇩🇪", "planned", False, False, False, False),
    LanguageSpec("ja", "Japanese", "日本語", "🇯🇵", "planned", False, False, False, False),
    LanguageSpec("ko", "Korean", "한국어", "🇰🇷", "planned", False, False, False, False),
    LanguageSpec("pt", "Portuguese", "Português", "🇧🇷", "planned", False, False, False, False),
]

_BY_CODE: dict[str, LanguageSpec] = {lang.code: lang for lang in _LANGUAGE_SPECS}


def list_languages() -> list[LanguageCapabilityOut]:
    """Return all languages in the registry with explicit verification gates."""
    return [lang.to_schema() for lang in _LANGUAGE_SPECS]


def validate_profile_language(code: str, field_name: str) -> str:
    """Validate that a language code is registered and selectable for user profiles."""
    normalized = code.strip().lower()
    spec = _BY_CODE.get(normalized)
    if spec is None or not spec.profile_selectable:
        allowed = ", ".join(lang.code for lang in _LANGUAGE_SPECS if lang.profile_selectable)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported or unreleased {field_name} '{code}'. Currently enabled languages: {allowed}.",
        )
    return normalized
