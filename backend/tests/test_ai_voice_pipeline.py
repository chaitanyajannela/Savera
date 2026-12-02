from __future__ import annotations

import asyncio
import base64
import io
import uuid
import wave

import numpy as np
import pytest
from httpx import AsyncClient
from sqlalchemy import create_engine
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool
from starlette.testclient import TestClient

from app.ai.interfaces import (
    LanguageIDProvider,
    STTProvider,
    SynthesizedAudio,
    TranscriptChunk,
    TranslationProvider,
    TranslationResult,
    TTSProvider,
    VADProvider,
    VADSegment,
)
from app.ai.registry import ai_registry, register_all_ai_providers
from app.services.voice_pipeline import call_translation_coordinator


def _wav_bytes_to_16khz_pcm(wav_bytes: bytes) -> bytes:
    with wave.open(io.BytesIO(wav_bytes), "rb") as wf:
        sr = wf.getframerate()
        raw = wf.readframes(wf.getnframes())
    samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32)
    if sr != 16000 and len(samples) > 1:
        new_len = max(1, round(len(samples) * (16000.0 / float(sr))))
        samples = np.interp(
            np.linspace(0, len(samples) - 1, new_len),
            np.arange(len(samples)),
            samples,
        )
    return np.clip(samples, -32768, 32767).astype(np.int16).tobytes()


class _StubVAD(VADProvider):
    name = "stub-vad"

    async def detect_speech(self, pcm_frame: bytes, sample_rate_hz: int) -> VADSegment:
        return VADSegment(
            pcm_bytes=pcm_frame,
            sample_rate_hz=sample_rate_hz,
            is_speech_start=True,
            is_speech_end=True,
            confidence=0.95,
            detected_at_ms=2.0,
        )


class _StubSTT(STTProvider):
    name = "stub-stt"

    def __init__(self, text_by_lang: dict[str, str]) -> None:
        self.text_by_lang = text_by_lang

    async def transcribe_chunk(
        self, pcm_bytes: bytes, sample_rate_hz: int, language_hint: str | None = None
    ) -> TranscriptChunk:
        del pcm_bytes, sample_rate_hz
        lang = language_hint or "en"
        return TranscriptChunk(
            text=self.text_by_lang[lang],
            language_code=lang,
            confidence=0.98,
            is_final=True,
            processing_ms=12.0,
        )


class _StubLangID(LanguageIDProvider):
    name = "stub-lang-id"

    async def identify_language(
        self, pcm_bytes: bytes, text_hint: str | None = None
    ) -> tuple[str, float]:
        del pcm_bytes
        if text_hint and "hari" in text_hint.lower():
            return ("id", 0.99)
        return ("en", 0.99)


class _StubMT(TranslationProvider):
    name = "stub-mt"

    async def translate(
        self,
        text: str,
        source_language: str,
        target_language: str,
        context_turns: list[str] | None = None,
    ) -> TranslationResult:
        del context_turns
        translated = (
            "Hai, bagaimana harimu?"
            if source_language == "en"
            else "Today was wonderful."
        )
        return TranslationResult(
            source_text=text,
            translated_text=translated,
            source_language=source_language,
            target_language=target_language,
            provider_name=self.name,
            processing_ms=15.0,
        )


class _StubTTS(TTSProvider):
    name = "stub-tts"

    def __init__(self, fail: bool = False) -> None:
        self.fail = fail
        self.calls: list[tuple[str, str]] = []

    async def synthesize(self, text: str, language_code: str) -> SynthesizedAudio:
        if self.fail:
            raise RuntimeError("TTS engine down")
        self.calls.append((text, language_code))
        return SynthesizedAudio(
            audio_bytes=b"RIFF\x00\x00\x00\x00WAVEfmt ",
            sample_rate_hz=22050,
            format="wav",
            language_code=language_code,
            provider_name=self.name,
            processing_ms=18.0,
        )

    async def synthesize_stream(self, text: str, language_code: str):
        yield (await self.synthesize(text, language_code)).audio_bytes


@pytest.mark.asyncio
async def test_pipeline_modes_interruption_dedupe_and_failure_fallback(
    client: AsyncClient, monkeypatch
) -> None:
    register_all_ai_providers()
    stub_tts = _StubTTS()
    monkeypatch.setitem(ai_registry.vad_providers, "silero", _StubVAD())
    monkeypatch.setitem(
        ai_registry.stt_providers,
        "faster_whisper",
        _StubSTT({"en": "Hey, how was your day?", "id": "Hari ini menyenangkan."}),
    )
    monkeypatch.setitem(ai_registry.lang_id_providers, "lingua", _StubLangID())
    monkeypatch.setitem(ai_registry.mt_providers, "nllb", _StubMT())
    monkeypatch.setitem(ai_registry.tts_providers, "piper", stub_tts)

    call_id = uuid.uuid4()
    alice_id = uuid.uuid4()
    budi_id = uuid.uuid4()

    call_translation_coordinator.start_session(
        call_id,
        participant_a_id=alice_id,
        participant_a_spoken="en",
        participant_a_target="en",
        participant_a_mode="voice_and_subtitles",
        participant_a_enabled=True,
        participant_b_id=budi_id,
        participant_b_spoken="id",
        participant_b_target="id",
        participant_b_mode="original_and_subtitles",  # Mode C
        participant_b_enabled=True,
    )

    try:
        # 1. Mode C (Budi listens to Alice): produces subtitle WITHOUT auto TTS audio
        res_mode_c = await call_translation_coordinator.process_utterance_pcm(
            call_id, alice_id, b"\x01\x00" * 1024
        )
        assert res_mode_c is not None
        assert res_mode_c["translated_text"] == "Hai, bagaimana harimu?"
        assert res_mode_c["audio_base64"] is None
        assert res_mode_c["latency"]["total_e2e_ms"] > 0

        # 2. Duplicate suppression prevents identical repeated commit inside 4s window
        res_dup = await call_translation_coordinator.process_utterance_pcm(
            call_id, alice_id, b"\x01\x00" * 1024
        )
        assert res_dup is None

        # 3. Mode B (Alice listens to Budi): produces BOTH subtitle and TTS WAV audio
        res_mode_b = await call_translation_coordinator.process_utterance_pcm(
            call_id, budi_id, b"\x02\x00" * 1024
        )
        assert res_mode_b is not None
        assert res_mode_b["translated_text"] == "Today was wonderful."
        assert res_mode_b["audio_base64"] is not None

        # 4. Disabling translation for Budi stops Alice->Budi while leaving Budi->Alice active
        call_translation_coordinator.update_listener_preferences(
            call_id, budi_id, translation_enabled=False
        )
        assert (
            await call_translation_coordinator.process_utterance_pcm(
                call_id, alice_id, b"\x03\x00" * 1024
            )
            is None
        )

        # 5. Re-enable Mode A with failing MT -> non-blocking graceful fallback (returns None, no raise)
        class _BrokenMT(TranslationProvider):
            name = "broken-mt"

            async def translate(self, text, source_language, target_language, context_turns=None):
                del text, source_language, target_language, context_turns
                raise RuntimeError("NLLB crashed")

        monkeypatch.setitem(ai_registry.mt_providers, "nllb", _BrokenMT())
        call_translation_coordinator.update_listener_preferences(
            call_id, alice_id, translation_mode="voice_translation", translation_enabled=True
        )
        call_translation_coordinator.interrupt_speaker(call_id, budi_id)
        session = call_translation_coordinator.get_session(call_id)
        assert session is not None
        session.pipelines_by_speaker[budi_id].last_committed_normalized = ""
        fallback_res = await call_translation_coordinator.process_utterance_pcm(
            call_id, budi_id, b"\x04\x00" * 1024
        )
        assert fallback_res is None
    finally:
        call_translation_coordinator.end_session(call_id)
        assert call_translation_coordinator.get_session(call_id) is None


def test_call_audio_websocket_and_replay_endpoint(tmp_path, monkeypatch) -> None:
    from app.core.database import get_db
    from app.main import create_app
    from app.models import Base

    register_all_ai_providers()
    monkeypatch.setitem(ai_registry.vad_providers, "silero", _StubVAD())
    monkeypatch.setitem(
        ai_registry.stt_providers,
        "faster_whisper",
        _StubSTT({"en": "Hey, how was your day?", "id": "Hari ini bagus."}),
    )
    monkeypatch.setitem(ai_registry.lang_id_providers, "lingua", _StubLangID())
    monkeypatch.setitem(ai_registry.mt_providers, "nllb", _StubMT())
    monkeypatch.setitem(ai_registry.tts_providers, "piper", _StubTTS())

    db_file = tmp_path / "call_audio_ws.db"
    sync_engine = create_engine(f"sqlite:///{db_file.as_posix()}")
    Base.metadata.create_all(sync_engine)
    sync_engine.dispose()

    async_engine = create_async_engine(
        f"sqlite+aiosqlite:///{db_file.as_posix()}", future=True, poolclass=NullPool
    )
    session_factory = async_sessionmaker(
        bind=async_engine, class_=AsyncSession, expire_on_commit=False, autoflush=False
    )

    app = create_app()

    async def _override_db():
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = _override_db

    with TestClient(app) as sync_client:
        r1 = sync_client.post(
            "/api/v1/auth/register",
            json={
                "email": "aud1@example.com",
                "username": "aud_user_1",
                "password": "Password123",
                "display_name": "Aud One",
                "country": "United States",
                "native_language": "en",
                "preferred_translation_language": "id",
            },
        ).json()
        r2 = sync_client.post(
            "/api/v1/auth/register",
            json={
                "email": "aud2@example.com",
                "username": "aud_user_2",
                "password": "Password123",
                "display_name": "Aud Two",
                "country": "Indonesia",
                "native_language": "id",
                "preferred_translation_language": "en",
            },
        ).json()
        t1 = r1["tokens"]["access_token"]
        t2 = r2["tokens"]["access_token"]

        call = sync_client.post(
            "/api/v1/calls",
            headers={"Authorization": f"Bearer {t1}"},
            json={"callee_user_id": r2["user"]["id"], "call_type": "voice"},
        ).json()

        replay_resp = sync_client.post(
            f"/api/v1/calls/{call['id']}/replay",
            headers={"Authorization": f"Bearer {t2}"},
            json={"text": "Hai, bagaimana harimu?", "language_code": "id"},
        )
        assert replay_resp.status_code == 200
        assert base64.b64decode(replay_resp.json()["audio_base64"]).startswith(b"RIFF")

        try:
            with (
                sync_client.websocket_connect(f"/ws/chat?token={t2}") as ws_events_b,
                sync_client.websocket_connect(
                    f"/ws/call-audio/{call['id']}?token={t1}"
                ) as ws_audio_a,
            ):
                pcm_b64 = base64.b64encode(b"\x10\x00" * 512).decode("ascii")
                ws_audio_a.send_json(
                    {
                        "type": "audio.pcm_utterance",
                        "pcm_base64": pcm_b64,
                        "sample_rate_hz": 16000,
                    }
                )
                ack = ws_audio_a.receive_json()
                assert ack["type"] == "audio.processed"
                assert ack["utterance_id"] is not None
                sub_evt = ws_events_b.receive_json()
                while sub_evt["type"] != "call.subtitle":
                    sub_evt = ws_events_b.receive_json()
                assert sub_evt["translated_text"] == "Hai, bagaimana harimu?"
                assert sub_evt["original_text"] == "Hey, how was your day?"
        finally:
            call_translation_coordinator.end_session(uuid.UUID(call["id"]))

            async def _dispose() -> None:
                await async_engine.dispose()
                await asyncio.sleep(0.05)

            sync_client.portal.call(_dispose)


@pytest.mark.asyncio
@pytest.mark.slow
async def test_real_bidirectional_en_id_speech_vad_stt_mt_tts_pipeline() -> None:
    """Real end-to-end audio test: Silero VAD + faster-whisper + Lingua + NLLB-200 + Piper TTS."""
    from app.ai.lang_id_lingua import LinguaLanguageIDProvider
    from app.ai.mt_nllb import NLLBTranslationProvider
    from app.ai.stt_whisper import FasterWhisperSTTProvider
    from app.ai.tts_piper import PiperTTSProvider
    from app.ai.vad_silero import SileroVADProvider

    vad = SileroVADProvider()
    stt = FasterWhisperSTTProvider(model_size="base")
    lang_id = LinguaLanguageIDProvider()
    mt = NLLBTranslationProvider()
    tts = PiperTTSProvider()

    ai_registry.vad_providers["silero"] = vad
    ai_registry.stt_providers["faster_whisper"] = stt
    ai_registry.lang_id_providers["lingua"] = lang_id
    ai_registry.mt_providers["nllb"] = mt
    ai_registry.tts_providers["piper"] = tts

    # 1. Generate realistic spoken English and Indonesian audio waveforms via Piper
    en_speech = await tts.synthesize("Hello friend, how was your day today?", "en")
    id_speech = await tts.synthesize("Hari ini sangat menyenangkan, terima kasih.", "id")
    assert en_speech.audio_bytes.startswith(b"RIFF")
    assert id_speech.audio_bytes.startswith(b"RIFF")

    en_pcm = _wav_bytes_to_16khz_pcm(en_speech.audio_bytes)
    id_pcm = _wav_bytes_to_16khz_pcm(id_speech.audio_bytes)

    # 2. Verify Silero VAD detects voice activity on real speech vs silence
    vad_speech = await vad.detect_speech(en_pcm[:16000], 16000)
    vad_silence = await vad.detect_speech(b"\x00" * 4096, 16000)
    assert vad_speech.confidence > 0.3
    assert vad_silence.confidence < 0.25

    # 3. Verify concurrent bidirectional A <-> B pipelines without feedback loops
    call_id = uuid.uuid4()
    user_a = uuid.uuid4()
    user_b = uuid.uuid4()
    call_translation_coordinator.start_session(
        call_id,
        participant_a_id=user_a,
        participant_a_spoken="en",
        participant_a_target="en",
        participant_a_mode="voice_and_subtitles",
        participant_a_enabled=True,
        participant_b_id=user_b,
        participant_b_spoken="id",
        participant_b_target="id",
        participant_b_mode="voice_and_subtitles",
        participant_b_enabled=True,
    )

    try:
        res_a_to_b, res_b_to_a = await asyncio.gather(
            call_translation_coordinator.process_utterance_pcm(call_id, user_a, en_pcm),
            call_translation_coordinator.process_utterance_pcm(call_id, user_b, id_pcm),
        )
        assert res_a_to_b is not None
        assert res_b_to_a is not None

        assert "day" in res_a_to_b["original_text"].lower() or "hello" in res_a_to_b["original_text"].lower()
        assert res_a_to_b["source_language"] == "en"
        assert res_a_to_b["target_language"] == "id"
        assert len(res_a_to_b["translated_text"].strip()) > 3
        decoded_id_wav = base64.b64decode(res_a_to_b["audio_base64"])
        assert decoded_id_wav.startswith(b"RIFF")
        assert len(decoded_id_wav) > 4000

        assert "hari" in res_b_to_a["original_text"].lower() or "terima" in res_b_to_a["original_text"].lower()
        assert res_b_to_a["source_language"] == "id"
        assert res_b_to_a["target_language"] == "en"
        assert len(res_b_to_a["translated_text"].strip()) > 3
        decoded_en_wav = base64.b64decode(res_b_to_a["audio_base64"])
        assert decoded_en_wav.startswith(b"RIFF")
        assert len(decoded_en_wav) > 4000

        assert res_a_to_b["latency"]["total_e2e_ms"] > 0
        assert res_b_to_a["latency"]["total_e2e_ms"] > 0
    finally:
        call_translation_coordinator.end_session(call_id)
