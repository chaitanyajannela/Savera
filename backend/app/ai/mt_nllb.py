from __future__ import annotations

import asyncio
import threading
import time
from typing import Any

import torch
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

from app.ai.interfaces import TranslationProvider, TranslationResult
from app.core.config import get_settings

# Mapping from SAVERA ISO codes to NLLB-200 Flores-200 language tags
ISO_TO_NLLB_CODE: dict[str, str] = {
    "en": "eng_Latn",
    "id": "ind_Latn",
    "hi": "hin_Deva",
    "te": "tel_Telu",
    "es": "spa_Latn",
    "fr": "fra_Latn",
    "de": "deu_Latn",
    "ja": "jpn_Jpan",
    "ko": "kor_Hang",
    "pt": "por_Latn",
}


class NLLBTranslationProvider(TranslationProvider):
    """Real neural multilingual translation using Meta's NLLB-200 model."""

    name = "nllb-200"

    def __init__(self, model_name: str | None = None) -> None:
        settings = get_settings()
        self.model_name = model_name or settings.mt_model_name
        self.cache_dir = str(settings.model_cache_dir)
        self._tokenizer: Any = None
        self._model: Any = None
        self._lock = threading.Lock()

    def _ensure_loaded(self) -> None:
        if self._model is not None and self._tokenizer is not None:
            return
        with self._lock:
            if self._model is not None and self._tokenizer is not None:
                return
            settings = get_settings()
            settings.model_cache_dir.mkdir(parents=True, exist_ok=True)
            self._tokenizer = AutoTokenizer.from_pretrained(
                self.model_name,
                cache_dir=self.cache_dir,
            )
            self._model = AutoModelForSeq2SeqLM.from_pretrained(
                self.model_name,
                cache_dir=self.cache_dir,
            )
            self._model.eval()

    def _translate_sync(
        self,
        text: str,
        source_language: str,
        target_language: str,
    ) -> TranslationResult:
        started = time.perf_counter()
        if source_language == target_language:
            return TranslationResult(
                source_text=text,
                translated_text=text,
                source_language=source_language,
                target_language=target_language,
                provider_name=self.name,
                processing_ms=0.0,
            )

        src_flores = ISO_TO_NLLB_CODE.get(source_language)
        tgt_flores = ISO_TO_NLLB_CODE.get(target_language)
        if not src_flores or not tgt_flores:
            raise ValueError(
                f"Unsupported language pair '{source_language}' -> '{target_language}'."
            )

        self._ensure_loaded()

        with self._lock:
            self._tokenizer.src_lang = src_flores
            inputs = self._tokenizer(
                text,
                return_tensors="pt",
                truncation=True,
                max_length=512,
            )
            forced_bos_id = self._tokenizer.convert_tokens_to_ids(tgt_flores)
            with torch.no_grad():
                generated_tokens = self._model.generate(
                    **inputs,
                    forced_bos_token_id=forced_bos_id,
                    max_new_tokens=256,
                    num_beams=2,
                )
            translated = self._tokenizer.batch_decode(
                generated_tokens,
                skip_special_tokens=True,
            )[0].strip()

        elapsed_ms = (time.perf_counter() - started) * 1000.0
        return TranslationResult(
            source_text=text,
            translated_text=translated,
            source_language=source_language,
            target_language=target_language,
            provider_name=self.name,
            processing_ms=round(elapsed_ms, 2),
        )

    async def translate(
        self,
        text: str,
        source_language: str,
        target_language: str,
        context_turns: list[str] | None = None,
    ) -> TranslationResult:
        """Run neural translation off the event loop via a worker thread."""
        del context_turns
        return await asyncio.to_thread(
            self._translate_sync,
            text,
            source_language,
            target_language,
        )
