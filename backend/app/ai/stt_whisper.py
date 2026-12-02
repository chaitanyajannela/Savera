from __future__ import annotations

import asyncio
import math
import threading
import time
from typing import Any

import numpy as np
from faster_whisper import WhisperModel

from app.ai.interfaces import STTProvider, TranscriptChunk
from app.core.config import get_settings


class FasterWhisperSTTProvider(STTProvider):
    """Real speech-to-text recognition using CTranslate2-backed faster-whisper."""

    name = "faster-whisper"

    def __init__(self, model_size: str | None = None) -> None:
        settings = get_settings()
        self.model_size = model_size or settings.stt_model_size
        self.device = settings.ai_device
        self.cache_dir = str(settings.model_cache_dir)
        self._model: Any = None
        self._lock = threading.Lock()

    def _ensure_loaded(self) -> WhisperModel:
        if self._model is not None:
            return self._model
        with self._lock:
            if self._model is not None:
                return self._model
            settings = get_settings()
            settings.model_cache_dir.mkdir(parents=True, exist_ok=True)
            compute_type = "int8" if self.device == "cpu" else "float16"
            self._model = WhisperModel(
                self.model_size,
                device=self.device,
                compute_type=compute_type,
                download_root=self.cache_dir,
            )
            return self._model

    def _transcribe_sync(
        self,
        pcm_bytes: bytes,
        sample_rate_hz: int,
        language_hint: str | None,
    ) -> TranscriptChunk:
        started = time.perf_counter()
        if not pcm_bytes:
            return TranscriptChunk(
                text="",
                language_code=language_hint,
                confidence=0.0,
                is_final=True,
                processing_ms=0.0,
            )

        samples = np.frombuffer(pcm_bytes, dtype=np.int16).astype(np.float32) / 32768.0
        if sample_rate_hz != 16000 and len(samples) > 1:
            new_len = max(1, round(len(samples) * (16000.0 / float(sample_rate_hz))))
            samples = np.interp(
                np.linspace(0, len(samples) - 1, new_len),
                np.arange(len(samples)),
                samples,
            ).astype(np.float32)

        model = self._ensure_loaded()
        with self._lock:
            segments, info = model.transcribe(
                samples,
                language=language_hint or None,
                beam_size=1,
                vad_filter=False,
                condition_on_previous_text=True,
            )
            segment_list = list(segments)

        texts = [seg.text.strip() for seg in segment_list if seg.text and seg.text.strip()]
        transcript = " ".join(texts).strip()
        avg_logprob = (
            sum(seg.avg_logprob for seg in segment_list) / len(segment_list)
            if segment_list
            else -2.0
        )
        confidence = max(0.0, min(1.0, math.exp(avg_logprob))) if texts else 0.0
        detected_lang = (
            getattr(info, "language", None) or language_hint
        )
        elapsed_ms = (time.perf_counter() - started) * 1000.0
        return TranscriptChunk(
            text=transcript,
            language_code=detected_lang,
            confidence=confidence,
            is_final=True,
            processing_ms=elapsed_ms,
        )

    async def transcribe_chunk(
        self,
        pcm_bytes: bytes,
        sample_rate_hz: int,
        language_hint: str | None = None,
    ) -> TranscriptChunk:
        return await asyncio.to_thread(
            self._transcribe_sync,
            pcm_bytes,
            sample_rate_hz,
            language_hint,
        )
