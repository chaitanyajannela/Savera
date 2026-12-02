from __future__ import annotations

import asyncio
import io
import threading
import time
import wave
from collections.abc import AsyncIterator
from pathlib import Path

from huggingface_hub import hf_hub_download
from piper import PiperVoice

from app.ai.interfaces import SynthesizedAudio, TTSProvider
from app.core.config import get_settings

PIPER_VOICES_REPO = "rhasspy/piper-voices"

VOICE_FILES_BY_LANGUAGE: dict[str, str] = {
    "en": "en/en_US/lessac/medium/en_US-lessac-medium.onnx",
    "id": "id/id_ID/news_tts/medium/id_ID-news_tts-medium.onnx",
}


class PiperTTSProvider(TTSProvider):
    """Real neural Text-to-Speech via Piper ONNX models with Indonesian and English voices."""

    name = "piper-tts"

    def __init__(self) -> None:
        settings = get_settings()
        self.cache_dir = settings.model_cache_dir / "piper"
        self._voices: dict[str, PiperVoice] = {}
        self._lock = threading.Lock()

    def _ensure_voice_loaded(self, language_code: str) -> PiperVoice:
        lang = language_code.strip().lower()
        if lang in self._voices:
            return self._voices[lang]

        onnx_filename = VOICE_FILES_BY_LANGUAGE.get(lang)
        if not onnx_filename:
            raise ValueError(f"No verified Piper voice configured for language '{language_code}'.")

        with self._lock:
            if lang in self._voices:
                return self._voices[lang]

            self.cache_dir.mkdir(parents=True, exist_ok=True)
            onnx_path = Path(
                hf_hub_download(
                    repo_id=PIPER_VOICES_REPO,
                    filename=onnx_filename,
                    cache_dir=str(self.cache_dir),
                )
            )
            config_path = Path(
                hf_hub_download(
                    repo_id=PIPER_VOICES_REPO,
                    filename=f"{onnx_filename}.json",
                    cache_dir=str(self.cache_dir),
                )
            )
            voice = PiperVoice.load(onnx_path, config_path=config_path, use_cuda=False)
            self._voices[lang] = voice
            return voice

    def _synthesize_sync(self, text: str, language_code: str) -> SynthesizedAudio:
        started = time.perf_counter()
        cleaned = text.strip()
        if not cleaned:
            raise ValueError("Cannot synthesize empty text.")

        voice = self._ensure_voice_loaded(language_code)
        buf = io.BytesIO()
        with self._lock, wave.open(buf, "wb") as wav_file:
            voice.synthesize_wav(cleaned, wav_file)

        elapsed_ms = (time.perf_counter() - started) * 1000.0
        return SynthesizedAudio(
            audio_bytes=buf.getvalue(),
            sample_rate_hz=voice.config.sample_rate,
            format="wav",
            language_code=language_code.strip().lower(),
            provider_name=self.name,
            processing_ms=elapsed_ms,
        )

    async def synthesize(self, text: str, language_code: str) -> SynthesizedAudio:
        return await asyncio.to_thread(self._synthesize_sync, text, language_code)

    async def synthesize_stream(self, text: str, language_code: str) -> AsyncIterator[bytes]:
        cleaned = text.strip()
        if not cleaned:
            return

        def _collect_pcm_chunks() -> list[bytes]:
            voice = self._ensure_voice_loaded(language_code)
            with self._lock:
                return [
                    chunk.audio_int16_bytes
                    for chunk in voice.synthesize(cleaned)
                    if chunk.audio_int16_bytes
                ]

        chunks = await asyncio.to_thread(_collect_pcm_chunks)
        for chunk in chunks:
            yield chunk
