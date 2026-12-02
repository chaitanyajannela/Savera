from __future__ import annotations

from dataclasses import dataclass

from app.ai.interfaces import (
    LanguageIDProvider,
    STTProvider,
    TranslationProvider,
    TTSProvider,
    VADProvider,
)


@dataclass
class AIProviderRegistry:
    """Registry allowing AI providers to be swapped independently of calling/messaging."""

    vad_providers: dict[str, VADProvider]
    stt_providers: dict[str, STTProvider]
    lang_id_providers: dict[str, LanguageIDProvider]
    mt_providers: dict[str, TranslationProvider]
    tts_providers: dict[str, TTSProvider]

    def __init__(self) -> None:
        self.vad_providers = {}
        self.stt_providers = {}
        self.lang_id_providers = {}
        self.mt_providers = {}
        self.tts_providers = {}

    def get_vad(self, name: str) -> VADProvider | None:
        return self.vad_providers.get(name)

    def get_stt(self, name: str) -> STTProvider | None:
        return self.stt_providers.get(name)

    def get_lang_id(self, name: str) -> LanguageIDProvider | None:
        return self.lang_id_providers.get(name)

    def get_mt(self, name: str) -> TranslationProvider | None:
        return self.mt_providers.get(name)

    def get_tts(self, name: str) -> TTSProvider | None:
        return self.tts_providers.get(name)


ai_registry = AIProviderRegistry()


def register_phase2_ai_providers() -> None:
    """Register lazy-loaded Phase 2 Language ID and Neural MT providers."""
    from app.ai.lang_id_lingua import LinguaLanguageIDProvider
    from app.ai.mt_nllb import NLLBTranslationProvider

    if "lingua" not in ai_registry.lang_id_providers:
        ai_registry.lang_id_providers["lingua"] = LinguaLanguageIDProvider()
    if "nllb" not in ai_registry.mt_providers:
        ai_registry.mt_providers["nllb"] = NLLBTranslationProvider()


def register_all_ai_providers() -> None:
    """Register complete interchangeable VAD, STT, LangID, MT, and TTS AI pipeline."""
    register_phase2_ai_providers()
    from app.ai.stt_whisper import FasterWhisperSTTProvider
    from app.ai.tts_piper import PiperTTSProvider
    from app.ai.vad_silero import SileroVADProvider

    if "silero" not in ai_registry.vad_providers:
        ai_registry.vad_providers["silero"] = SileroVADProvider()
    if "faster_whisper" not in ai_registry.stt_providers:
        ai_registry.stt_providers["faster_whisper"] = FasterWhisperSTTProvider()
    if "piper" not in ai_registry.tts_providers:
        ai_registry.tts_providers["piper"] = PiperTTSProvider()
