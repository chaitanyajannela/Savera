from __future__ import annotations

from typing import TYPE_CHECKING

from lingua import Language, LanguageDetectorBuilder

from app.ai.interfaces import LanguageIDProvider

if TYPE_CHECKING:
    from lingua import LanguageDetector

_LINGUA_TO_ISO: dict[Language, str] = {
    Language.ENGLISH: "en",
    Language.INDONESIAN: "id",
    Language.HINDI: "hi",
    Language.TELUGU: "te",
    Language.SPANISH: "es",
    Language.FRENCH: "fr",
    Language.GERMAN: "de",
    Language.JAPANESE: "ja",
    Language.KOREAN: "ko",
    Language.PORTUGUESE: "pt",
}


class LinguaLanguageIDProvider(LanguageIDProvider):
    """Offline multilingual language identification powered by lingua-py."""

    name = "lingua"

    def __init__(self) -> None:
        self._detector: LanguageDetector | None = None

    def _get_detector(self) -> LanguageDetector:
        if self._detector is None:
            self._detector = LanguageDetectorBuilder.from_languages(*_LINGUA_TO_ISO.keys()).build()
        return self._detector

    async def identify_language(
        self, pcm_bytes: bytes, text_hint: str | None = None
    ) -> tuple[str, float]:
        """Identify ISO-639-1 language code and confidence score from text."""
        text = (text_hint or "").strip()
        if not text:
            return ("en", 0.0)

        detector = self._get_detector()
        confidences = detector.compute_language_confidence_values(text)
        if not confidences:
            return ("en", 0.0)

        top = confidences[0]
        iso_code = _LINGUA_TO_ISO.get(top.language, "en")
        return (iso_code, float(top.value))
