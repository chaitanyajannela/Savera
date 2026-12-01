from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import AsyncIterator
from dataclasses import dataclass, field


@dataclass(frozen=True)
class LatencyMetrics:
    """Per-utterance latency measurements in milliseconds."""

    speech_detection_ms: float = 0.0
    speech_recognition_ms: float = 0.0
    language_id_ms: float = 0.0
    translation_ms: float = 0.0
    tts_generation_ms: float = 0.0

    @property
    def total_end_to_end_ms(self) -> float:
        return (
            self.speech_detection_ms
            + self.speech_recognition_ms
            + self.language_id_ms
            + self.translation_ms
            + self.tts_generation_ms
        )


@dataclass(frozen=True)
class VADSegment:
    """Detected speech audio frame or utterance boundary."""

    pcm_bytes: bytes
    sample_rate_hz: int
    is_speech_start: bool
    is_speech_end: bool
    confidence: float
    detected_at_ms: float


@dataclass(frozen=True)
class TranscriptChunk:
    """Incremental or finalized speech-to-text output."""

    text: str
    language_code: str | None
    confidence: float
    is_final: bool
    processing_ms: float


@dataclass(frozen=True)
class TranslationResult:
    """Translated utterance preserving source and target metadata."""

    source_text: str
    translated_text: str
    source_language: str
    target_language: str
    provider_name: str
    processing_ms: float


@dataclass(frozen=True)
class SynthesizedAudio:
    """Generated TTS audio bytes and metadata."""

    audio_bytes: bytes
    sample_rate_hz: int
    format: str
    language_code: str
    provider_name: str
    processing_ms: float


@dataclass
class ParticipantPipelineState:
    """Isolated state for one directional speaker -> listener AI pipeline."""

    speaker_id: str
    listener_id: str
    source_language: str
    target_language: str
    translation_mode: str
    last_committed_text: str = ""
    recent_context_turns: list[str] = field(default_factory=list)


class VADProvider(ABC):
    """Voice Activity Detection provider contract (e.g., Silero VAD)."""

    name: str

    @abstractmethod
    async def detect_speech(self, pcm_frame: bytes, sample_rate_hz: int) -> VADSegment:
        """Evaluate an audio frame for voice activity and utterance boundaries."""


class STTProvider(ABC):
    """Streaming/incremental Speech-to-Text provider contract (e.g., faster-whisper)."""

    name: str

    @abstractmethod
    async def transcribe_chunk(
        self, pcm_bytes: bytes, sample_rate_hz: int, language_hint: str | None = None
    ) -> TranscriptChunk:
        """Convert speech PCM audio into incremental or finalized text."""


class LanguageIDProvider(ABC):
    """Spoken language identification provider contract."""

    name: str

    @abstractmethod
    async def identify_language(self, pcm_bytes: bytes, text_hint: str | None = None) -> tuple[str, float]:
        """Return ISO language code and confidence score."""


class TranslationProvider(ABC):
    """Multilingual translation provider contract (e.g., NLLB)."""

    name: str

    @abstractmethod
    async def translate(
        self,
        text: str,
        source_language: str,
        target_language: str,
        context_turns: list[str] | None = None,
    ) -> TranslationResult:
        """Translate text while preserving original meaning and conversational context."""


class TTSProvider(ABC):
    """Streaming Text-to-Speech provider contract (e.g., Piper)."""

    name: str

    @abstractmethod
    async def synthesize(self, text: str, language_code: str) -> SynthesizedAudio:
        """Synthesize natural speech audio in the target language."""

    @abstractmethod
    async def synthesize_stream(self, text: str, language_code: str) -> AsyncIterator[bytes]:
        """Yield incremental audio chunks for low-latency playback."""
