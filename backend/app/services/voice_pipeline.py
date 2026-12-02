from __future__ import annotations

import asyncio
import base64
import logging
import re
import time
import uuid
from dataclasses import dataclass, field

from app.ai.interfaces import LatencyMetrics
from app.ai.registry import ai_registry, register_all_ai_providers
from app.ai.vad_silero import SileroVADProvider, VADUtteranceBuffer
from app.core.config import get_settings
from app.core.encryption import ephemeral_call_vault
from app.realtime.ws_manager import ws_manager

logger = logging.getLogger("savera.voice_pipeline")

_SENTENCE_END_RE = re.compile(r"[.!?]+$")


def _normalize_transcript(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s]", "", text.lower())).strip()


@dataclass
class DirectionalCallPipeline:
    """Isolated speaker -> listener AI speech translation pipeline (prevents feedback loops)."""

    call_id: uuid.UUID
    speaker_id: uuid.UUID
    listener_id: uuid.UUID
    speaker_language: str
    listener_target_language: str
    translation_mode: str
    translation_enabled: bool = True
    vad_buffer: VADUtteranceBuffer = field(default_factory=VADUtteranceBuffer)
    epoch: int = 0
    seq: int = 0
    last_committed_normalized: str = ""
    last_committed_at: float = 0.0
    context_turns: list[str] = field(default_factory=list)
    e2e_latencies_ms: list[float] = field(default_factory=list)
    process_lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    def interrupt(self) -> None:
        """Invalidate in-flight utterances and discard buffered un-emitted audio."""
        self.epoch += 1
        self.vad_buffer.reset()

    def clear_ephemeral_buffers(self) -> None:
        self.epoch += 1
        self.vad_buffer.reset()
        self.context_turns.clear()


@dataclass
class CallTranslationSession:
    """In-memory active call session holding isolated directional pipelines per participant."""

    call_id: uuid.UUID
    pipelines_by_speaker: dict[uuid.UUID, DirectionalCallPipeline] = field(default_factory=dict)

    def get_by_listener(self, listener_id: uuid.UUID) -> list[DirectionalCallPipeline]:
        return [p for p in self.pipelines_by_speaker.values() if p.listener_id == listener_id]


class CallTranslationCoordinator:
    """Coordinates ephemeral directional AI speech pipelines without storing audio by default."""

    def __init__(self) -> None:
        self._sessions: dict[uuid.UUID, CallTranslationSession] = {}

    def start_session(
        self,
        call_id: uuid.UUID,
        participant_a_id: uuid.UUID,
        participant_a_spoken: str,
        participant_a_target: str,
        participant_a_mode: str,
        participant_a_enabled: bool,
        participant_b_id: uuid.UUID,
        participant_b_spoken: str,
        participant_b_target: str,
        participant_b_mode: str,
        participant_b_enabled: bool,
    ) -> CallTranslationSession:
        """Create two isolated directional pipelines: A -> B and B -> A."""
        ephemeral_call_vault.create_key(call_id)
        session = CallTranslationSession(call_id=call_id)
        session.pipelines_by_speaker[participant_a_id] = DirectionalCallPipeline(
            call_id=call_id,
            speaker_id=participant_a_id,
            listener_id=participant_b_id,
            speaker_language=participant_a_spoken,
            listener_target_language=participant_b_target,
            translation_mode=participant_b_mode,
            translation_enabled=participant_b_enabled,
        )
        session.pipelines_by_speaker[participant_b_id] = DirectionalCallPipeline(
            call_id=call_id,
            speaker_id=participant_b_id,
            listener_id=participant_a_id,
            speaker_language=participant_b_spoken,
            listener_target_language=participant_a_target,
            translation_mode=participant_a_mode,
            translation_enabled=participant_a_enabled,
        )
        self._sessions[call_id] = session
        return session

    def get_session(self, call_id: uuid.UUID) -> CallTranslationSession | None:
        return self._sessions.get(call_id)

    def update_listener_preferences(
        self,
        call_id: uuid.UUID,
        listener_id: uuid.UUID,
        *,
        translation_enabled: bool | None = None,
        translation_mode: str | None = None,
        spoken_language: str | None = None,
        target_language: str | None = None,
    ) -> None:
        session = self._sessions.get(call_id)
        if session is None:
            return
        # Updating incoming translation preferences for listener affects only incoming pipeline (peer -> listener)
        for pipeline in session.get_by_listener(listener_id):
            if translation_enabled is not None:
                pipeline.translation_enabled = translation_enabled
                if not translation_enabled:
                    pipeline.interrupt()
            if translation_mode is not None:
                pipeline.translation_mode = translation_mode
            if target_language is not None:
                pipeline.listener_target_language = target_language
        # Updating my spoken language updates outgoing pipeline (me -> peer)
        outgoing = session.pipelines_by_speaker.get(listener_id)
        if outgoing is not None and spoken_language is not None:
            outgoing.speaker_language = spoken_language

    def end_session(self, call_id: uuid.UUID) -> dict[uuid.UUID, float | None]:
        """Destroy ephemeral buffers immediately and return per-listener average latency stats."""
        session = self._sessions.pop(call_id, None)
        if session is None:
            return {}
        stats: dict[uuid.UUID, float | None] = {}
        for pipeline in session.pipelines_by_speaker.values():
            if pipeline.e2e_latencies_ms:
                stats[pipeline.listener_id] = round(
                    sum(pipeline.e2e_latencies_ms) / len(pipeline.e2e_latencies_ms), 2
                )
            else:
                stats[pipeline.listener_id] = None
            pipeline.clear_ephemeral_buffers()
        ephemeral_call_vault.destroy_key(call_id)
        return stats

    def interrupt_speaker(self, call_id: uuid.UUID, speaker_id: uuid.UUID) -> None:
        session = self._sessions.get(call_id)
        if session is None:
            return
        pipeline = session.pipelines_by_speaker.get(speaker_id)
        if pipeline is not None:
            pipeline.interrupt()

    async def ingest_pcm_frame(
        self,
        call_id: uuid.UUID,
        speaker_id: uuid.UUID,
        pcm_frame: bytes,
        sample_rate_hz: int = 16000,
    ) -> dict | None:
        """Process streaming 16-bit PCM frame through Silero VAD; run full pipeline at utterance end."""
        session = self._sessions.get(call_id)
        if session is None:
            return None
        pipeline = session.pipelines_by_speaker.get(speaker_id)
        if pipeline is None or not pipeline.translation_enabled:
            return None

        register_all_ai_providers()
        settings = get_settings()
        vad = ai_registry.get_vad(settings.vad_provider) or ai_registry.get_vad("silero")
        if isinstance(vad, SileroVADProvider):
            completed_pcm, _, vad_ms = await vad.ingest_stream_frame(
                pipeline.vad_buffer, pcm_frame, sample_rate_hz
            )
            if completed_pcm is None:
                return None
            return await self.process_utterance_pcm(
                call_id,
                speaker_id,
                completed_pcm,
                sample_rate_hz=sample_rate_hz,
                vad_ms_override=vad_ms,
            )

        if vad is not None:
            seg = await vad.detect_speech(pcm_frame, sample_rate_hz)
            if not seg.is_speech_start:
                return None
        return await self.process_utterance_pcm(
            call_id, speaker_id, pcm_frame, sample_rate_hz=sample_rate_hz
        )

    async def flush_speaker_utterance(
        self,
        call_id: uuid.UUID,
        speaker_id: uuid.UUID,
        sample_rate_hz: int = 16000,
    ) -> dict | None:
        """Flush buffered audio cleanly on explicit turn completion."""
        session = self._sessions.get(call_id)
        if session is None:
            return None
        pipeline = session.pipelines_by_speaker.get(speaker_id)
        if pipeline is None or not pipeline.translation_enabled:
            return None
        register_all_ai_providers()
        settings = get_settings()
        vad = ai_registry.get_vad(settings.vad_provider) or ai_registry.get_vad("silero")
        if isinstance(vad, SileroVADProvider):
            flushed = vad.flush_buffer(pipeline.vad_buffer)
            if not flushed:
                return None
            return await self.process_utterance_pcm(
                call_id, speaker_id, flushed, sample_rate_hz=sample_rate_hz
            )
        return None

    async def process_utterance_pcm(
        self,
        call_id: uuid.UUID,
        speaker_id: uuid.UUID,
        pcm_bytes: bytes,
        *,
        sample_rate_hz: int = 16000,
        vad_ms_override: float | None = None,
    ) -> dict | None:
        """Run VAD -> STT -> LangID -> MT -> TTS on a completed utterance without retaining audio."""
        session = self._sessions.get(call_id)
        if session is None:
            return None
        pipeline = session.pipelines_by_speaker.get(speaker_id)
        if pipeline is None or not pipeline.translation_enabled or not pcm_bytes:
            return None

        captured_epoch = pipeline.epoch
        sealed_pcm = ephemeral_call_vault.seal_ephemeral_frame(call_id, pcm_bytes)
        async with pipeline.process_lock:
            if captured_epoch != pipeline.epoch or not pipeline.translation_enabled:
                return None

            working_pcm = ephemeral_call_vault.open_ephemeral_frame(call_id, sealed_pcm)
            register_all_ai_providers()
            settings = get_settings()
            vad = ai_registry.get_vad(settings.vad_provider) or ai_registry.get_vad("silero")
            stt = ai_registry.get_stt(settings.stt_provider) or ai_registry.get_stt("faster_whisper")
            lang_id = ai_registry.get_lang_id("lingua")
            mt = ai_registry.get_mt(settings.mt_provider) or ai_registry.get_mt("nllb")
            tts = ai_registry.get_tts(settings.tts_provider) or ai_registry.get_tts("piper")

            if stt is None or mt is None:
                await self._emit_fallback(
                    call_id, speaker_id, pipeline.listener_id, "config", "AI providers unavailable"
                )
                return None

            vad_ms = vad_ms_override or 0.0
            if vad_ms_override is None and vad is not None:
                try:
                    vad_seg = await vad.detect_speech(working_pcm[:2048], sample_rate_hz)
                    vad_ms = vad_seg.detected_at_ms
                except (RuntimeError, ValueError, OSError):
                    vad_ms = 0.0

            try:
                transcript = await stt.transcribe_chunk(
                    working_pcm,
                    sample_rate_hz,
                    language_hint=pipeline.speaker_language,
                )
            except (RuntimeError, ValueError, OSError) as exc:
                logger.warning("STT failed during call %s: %s", call_id, exc)
                await self._emit_fallback(
                    call_id, speaker_id, pipeline.listener_id, "stt", "Speech recognition unavailable"
                )
                return None

            if captured_epoch != pipeline.epoch:
                return None

            spoken_text = transcript.text.strip()
            if not spoken_text:
                return None

            # Duplicate transcription prevention across sliding windows
            normalized = _normalize_transcript(spoken_text)
            now = time.monotonic()
            if (
                normalized
                and normalized == pipeline.last_committed_normalized
                and (now - pipeline.last_committed_at) < 4.0
            ):
                return None
            pipeline.last_committed_normalized = normalized
            pipeline.last_committed_at = now

            lang_started = time.perf_counter()
            source_lang = transcript.language_code or pipeline.speaker_language
            if lang_id is not None:
                try:
                    detected_code, confidence = await lang_id.identify_language(
                        b"", text_hint=spoken_text
                    )
                    if confidence >= 0.45 and detected_code in {"en", "id"}:
                        source_lang = detected_code
                except (RuntimeError, ValueError, OSError):
                    pass
            lang_id_ms = (time.perf_counter() - lang_started) * 1000.0

            target_lang = pipeline.listener_target_language
            translated_text = spoken_text
            mt_ms = 0.0
            if source_lang != target_lang:
                try:
                    mt_res = await mt.translate(
                        spoken_text,
                        source_language=source_lang,
                        target_language=target_lang,
                        context_turns=pipeline.context_turns[-3:] or None,
                    )
                    translated_text = mt_res.translated_text
                    mt_ms = mt_res.processing_ms
                except (RuntimeError, ValueError, OSError, LookupError) as exc:
                    logger.warning("MT failed during call %s: %s", call_id, exc)
                    await self._emit_fallback(
                        call_id, speaker_id, pipeline.listener_id, "mt", "Translation unavailable"
                    )
                    return None

            if captured_epoch != pipeline.epoch:
                return None

            pipeline.context_turns.append(spoken_text)
            if len(pipeline.context_turns) > 5:
                pipeline.context_turns.pop(0)

            audio_base64: str | None = None
            audio_format = "wav"
            tts_sample_rate = 22050
            tts_ms = 0.0

            wants_tts_playback = pipeline.translation_mode in {
                "voice_translation",
                "voice_and_subtitles",
            }
            if wants_tts_playback and tts is not None and translated_text.strip():
                try:
                    synth = await tts.synthesize(translated_text, target_lang)
                    audio_base64 = base64.b64encode(synth.audio_bytes).decode("ascii")
                    audio_format = synth.format
                    tts_sample_rate = synth.sample_rate_hz
                    tts_ms = synth.processing_ms
                except (RuntimeError, ValueError, OSError) as exc:
                    logger.warning("TTS failed during call %s: %s", call_id, exc)
                    await self._emit_fallback(
                        call_id,
                        speaker_id,
                        pipeline.listener_id,
                        "tts",
                        "Voice synthesis temporarily unavailable — showing subtitles",
                    )

            if captured_epoch != pipeline.epoch:
                return None

            metrics = LatencyMetrics(
                speech_detection_ms=round(vad_ms, 2),
                speech_recognition_ms=round(transcript.processing_ms, 2),
                language_id_ms=round(lang_id_ms, 2),
                translation_ms=round(mt_ms, 2),
                tts_generation_ms=round(tts_ms, 2),
            )
            pipeline.e2e_latencies_ms.append(metrics.total_end_to_end_ms)
            pipeline.seq += 1
            utterance_id = str(uuid.uuid4())

            latency_payload = {
                "vad_ms": metrics.speech_detection_ms,
                "stt_ms": metrics.speech_recognition_ms,
                "lang_id_ms": metrics.language_id_ms,
                "mt_ms": metrics.translation_ms,
                "tts_ms": metrics.tts_generation_ms,
                "total_e2e_ms": round(metrics.total_end_to_end_ms, 2),
            }

            result_bundle = {
                "utterance_id": utterance_id,
                "seq": pipeline.seq,
                "epoch": pipeline.epoch,
                "speaker_id": str(speaker_id),
                "listener_id": str(pipeline.listener_id),
                "mode": pipeline.translation_mode,
                "original_text": spoken_text,
                "translated_text": translated_text,
                "source_language": source_lang,
                "target_language": target_lang,
                "audio_base64": audio_base64,
                "format": audio_format,
                "sample_rate_hz": tts_sample_rate,
                "latency": latency_payload,
            }

            if pipeline.translation_mode in {"voice_and_subtitles", "original_and_subtitles"}:
                await ws_manager.send_to_user(
                    pipeline.listener_id,
                    {
                        "type": "call.subtitle",
                        "call_id": str(call_id),
                        "utterance_id": utterance_id,
                        "seq": pipeline.seq,
                        "speaker_id": str(speaker_id),
                        "original_text": spoken_text,
                        "translated_text": translated_text,
                        "source_language": source_lang,
                        "target_language": target_lang,
                        "mode": pipeline.translation_mode,
                        "latency": latency_payload,
                        "replay_available": True,
                    },
                )

            if audio_base64 is not None:
                await ws_manager.send_to_user(
                    pipeline.listener_id,
                    {
                        "type": "call.translated_audio",
                        "call_id": str(call_id),
                        "utterance_id": utterance_id,
                        "seq": pipeline.seq,
                        "epoch": pipeline.epoch,
                        "speaker_id": str(speaker_id),
                        "audio_base64": audio_base64,
                        "format": audio_format,
                        "sample_rate_hz": tts_sample_rate,
                        "source_language": source_lang,
                        "target_language": target_lang,
                        "latency": latency_payload,
                    },
                )

            # Echo speaker's recognized subtitle caption cleanly without triggering self-playback
            await ws_manager.send_to_user(
                speaker_id,
                {
                    "type": "call.subtitle_echo",
                    "call_id": str(call_id),
                    "utterance_id": utterance_id,
                    "seq": pipeline.seq,
                    "original_text": spoken_text,
                    "translated_text": translated_text,
                    "source_language": source_lang,
                    "target_language": target_lang,
                    "latency": latency_payload,
                },
            )

            return result_bundle

    async def _emit_fallback(
        self,
        call_id: uuid.UUID,
        speaker_id: uuid.UUID,
        listener_id: uuid.UUID,
        stage: str,
        reason: str,
    ) -> None:
        event = {
            "type": "call.translation_fallback",
            "call_id": str(call_id),
            "speaker_id": str(speaker_id),
            "stage": stage,
            "reason": reason,
            "fallback_to_original_audio": True,
        }
        await ws_manager.broadcast_to_users([speaker_id, listener_id], event)


call_translation_coordinator = CallTranslationCoordinator()
