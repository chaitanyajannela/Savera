from __future__ import annotations

import asyncio
import threading
import time
from dataclasses import dataclass, field
from typing import Any

import numpy as np
import torch
from silero_vad import load_silero_vad

from app.ai.interfaces import VADProvider, VADSegment


@dataclass
class VADUtteranceBuffer:
    """Ephemeral per-participant utterance accumulator (never persisted to disk)."""

    sample_rate_hz: int = 16000
    speech_threshold: float = 0.45
    silence_hangover_ms: int = 480
    max_utterance_ms: int = 8000
    min_utterance_ms: int = 350

    _in_speech: bool = False
    _speech_ms: float = 0.0
    _silence_ms: float = 0.0
    _chunks: list[bytes] = field(default_factory=list)
    _pre_roll: list[bytes] = field(default_factory=list)

    def reset(self) -> None:
        self._in_speech = False
        self._speech_ms = 0.0
        self._silence_ms = 0.0
        self._chunks.clear()
        self._pre_roll.clear()


class SileroVADProvider(VADProvider):
    """Real Voice Activity Detection backed by Silero VAD v6."""

    name = "silero-vad"

    def __init__(self, threshold: float = 0.45) -> None:
        self.threshold = threshold
        self._model: Any = None
        self._lock = threading.Lock()

    def _ensure_loaded(self) -> Any:
        if self._model is not None:
            return self._model
        with self._lock:
            if self._model is not None:
                return self._model
            self._model = load_silero_vad(onnx=True, sampling_rate=16000)
            return self._model

    def _score_frame_sync(self, pcm_frame: bytes, sample_rate_hz: int) -> float:
        model = self._ensure_loaded()
        samples = np.frombuffer(pcm_frame, dtype=np.int16).astype(np.float32) / 32768.0
        if len(samples) == 0:
            return 0.0

        # Silero requires exact 512-sample windows at 16kHz (or 256 at 8kHz)
        target_sr = 16000 if sample_rate_hz != 8000 else 8000
        win_size = 512 if target_sr == 16000 else 256
        if sample_rate_hz not in (8000, 16000):
            ratio = 16000 / float(sample_rate_hz)
            new_len = max(1, round(len(samples) * ratio))
            samples = np.interp(
                np.linspace(0, len(samples) - 1, new_len),
                np.arange(len(samples)),
                samples,
            ).astype(np.float32)
            target_sr = 16000
            win_size = 512

        with self._lock:
            model.reset_states()
            max_prob = 0.0
            for start in range(0, len(samples), win_size):
                chunk = samples[start : start + win_size]
                if len(chunk) < win_size:
                    padded = np.zeros(win_size, dtype=np.float32)
                    padded[: len(chunk)] = chunk
                    chunk = padded
                prob = float(model(torch.from_numpy(chunk), target_sr).item())
                max_prob = max(max_prob, prob)
            return max_prob

    async def detect_speech(self, pcm_frame: bytes, sample_rate_hz: int) -> VADSegment:
        started = time.perf_counter()
        confidence = await asyncio.to_thread(self._score_frame_sync, pcm_frame, sample_rate_hz)
        elapsed_ms = (time.perf_counter() - started) * 1000.0
        is_speech = confidence >= self.threshold
        return VADSegment(
            pcm_bytes=pcm_frame,
            sample_rate_hz=sample_rate_hz,
            is_speech_start=is_speech,
            is_speech_end=not is_speech,
            confidence=confidence,
            detected_at_ms=elapsed_ms,
        )

    async def ingest_stream_frame(
        self,
        state: VADUtteranceBuffer,
        pcm_frame: bytes,
        sample_rate_hz: int,
    ) -> tuple[bytes | None, float, float]:
        """Accumulate streaming PCM frames and emit completed utterance bytes at silence boundaries."""
        if not pcm_frame:
            return None, 0.0, 0.0

        segment = await self.detect_speech(pcm_frame, sample_rate_hz)
        bytes_per_ms = max(1.0, (sample_rate_hz * 2) / 1000.0)
        frame_ms = len(pcm_frame) / bytes_per_ms
        is_speech = segment.confidence >= state.speech_threshold

        if is_speech:
            if not state._in_speech:
                state._in_speech = True
                if state._pre_roll:
                    state._chunks.extend(state._pre_roll[-2:])
                    state._pre_roll.clear()
            state._chunks.append(pcm_frame)
            state._speech_ms += frame_ms
            state._silence_ms = 0.0
            if state._speech_ms >= state.max_utterance_ms:
                audio_out = b"".join(state._chunks)
                state.reset()
                return audio_out, segment.confidence, segment.detected_at_ms
            return None, segment.confidence, segment.detected_at_ms

        if state._in_speech:
            state._chunks.append(pcm_frame)
            state._silence_ms += frame_ms
            if state._silence_ms >= state.silence_hangover_ms:
                audio_out = b"".join(state._chunks) if state._speech_ms >= state.min_utterance_ms else None
                state.reset()
                return audio_out, segment.confidence, segment.detected_at_ms
        else:
            state._pre_roll.append(pcm_frame)
            if len(state._pre_roll) > 3:
                state._pre_roll.pop(0)

        return None, segment.confidence, segment.detected_at_ms

    def flush_buffer(self, state: VADUtteranceBuffer) -> bytes | None:
        """Flush any active buffered speech immediately (e.g. manual end-of-turn commit)."""
        if not state._chunks or state._speech_ms < state.min_utterance_ms:
            state.reset()
            return None
        audio_out = b"".join(state._chunks)
        state.reset()
        return audio_out
