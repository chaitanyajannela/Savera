from __future__ import annotations

import base64
import hashlib
import os
import threading
import uuid
from functools import lru_cache

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from sqlalchemy import Text
from sqlalchemy.types import TypeDecorator

from app.core.config import get_settings

TEXT_ENVELOPE_PREFIX = "enc:v1:"
MEDIA_MAGIC_HEADER = b"SAVERAENC1"
DEFAULT_TEXT_DOMAIN = b"savera-db-text-v1"
DEFAULT_MEDIA_DOMAIN = b"savera-media-v1"
_HKDF_SALT = b"savera-encryption-salt-v1"


class EncryptionError(Exception):
    """Raised when ciphertext fails authentication or integrity verification."""


def _root_key_material() -> str:
    settings = get_settings()
    if settings.data_encryption_key:
        return f"dek:{settings.data_encryption_key}"
    return f"jwt-fallback:{settings.jwt_secret_key}"


@lru_cache(maxsize=64)
def _derive_aead_key(root_material: str, domain: bytes) -> bytes:
    """Derive a domain-separated 256-bit key via HKDF-SHA256."""
    ikm = hashlib.sha256(root_material.encode("utf-8")).digest()
    hkdf = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=_HKDF_SALT,
        info=domain,
    )
    return hkdf.derive(ikm)


def encrypt_text(plaintext: str, domain: bytes = DEFAULT_TEXT_DOMAIN) -> str:
    """Encrypt a UTF-8 string with AES-256-GCM using a fresh 96-bit CSPRNG nonce."""
    if plaintext.startswith(TEXT_ENVELOPE_PREFIX):
        return plaintext
    key = _derive_aead_key(_root_key_material(), domain)
    nonce = os.urandom(12)
    ciphertext = AESGCM(key).encrypt(nonce, plaintext.encode("utf-8"), domain)
    encoded = base64.urlsafe_b64encode(nonce + ciphertext).decode("ascii")
    return f"{TEXT_ENVELOPE_PREFIX}{encoded}"


def decrypt_text(stored: str, domain: bytes = DEFAULT_TEXT_DOMAIN) -> str:
    """Decrypt an AES-256-GCM encrypted text envelope, tolerating unprefixed legacy rows."""
    if not stored.startswith(TEXT_ENVELOPE_PREFIX):
        return stored
    encoded = stored[len(TEXT_ENVELOPE_PREFIX) :]
    try:
        raw = base64.urlsafe_b64decode(encoded.encode("ascii"))
    except (ValueError, TypeError) as exc:
        raise EncryptionError("Corrupted encrypted text encoding.") from exc
    if len(raw) < 12 + 16:
        raise EncryptionError("Truncated encrypted payload.")
    nonce, ciphertext = raw[:12], raw[12:]
    key = _derive_aead_key(_root_key_material(), domain)
    try:
        plaintext_bytes = AESGCM(key).decrypt(nonce, ciphertext, domain)
    except InvalidTag as exc:
        raise EncryptionError("Ciphertext authentication tag failed.") from exc
    return plaintext_bytes.decode("utf-8")


def encrypt_bytes(data: bytes, domain: bytes = DEFAULT_MEDIA_DOMAIN) -> bytes:
    """Encrypt binary attachment bytes at rest with AES-256-GCM."""
    if data.startswith(MEDIA_MAGIC_HEADER):
        return data
    key = _derive_aead_key(_root_key_material(), domain)
    nonce = os.urandom(12)
    ciphertext = AESGCM(key).encrypt(nonce, data, domain)
    return MEDIA_MAGIC_HEADER + nonce + ciphertext


def decrypt_bytes(blob: bytes, domain: bytes = DEFAULT_MEDIA_DOMAIN) -> bytes:
    """Decrypt AES-256-GCM binary attachment bytes, tolerating unprefixed legacy uploads."""
    if not blob.startswith(MEDIA_MAGIC_HEADER):
        return blob
    rest = blob[len(MEDIA_MAGIC_HEADER) :]
    if len(rest) < 12 + 16:
        raise EncryptionError("Truncated encrypted media payload.")
    nonce, ciphertext = rest[:12], rest[12:]
    key = _derive_aead_key(_root_key_material(), domain)
    try:
        return AESGCM(key).decrypt(nonce, ciphertext, domain)
    except InvalidTag as exc:
        raise EncryptionError("Media authentication tag verification failed.") from exc


class EncryptedText(TypeDecorator):
    """Transparent SQLAlchemy column type storing AES-256-GCM ciphertext in Text columns."""

    impl = Text
    cache_ok = True

    def process_bind_param(self, value: str | None, dialect) -> str | None:
        del dialect
        if value is None:
            return None
        return encrypt_text(value)

    def process_result_value(self, value: str | None, dialect) -> str | None:
        del dialect
        if value is None:
            return None
        return decrypt_text(value)


class EphemeralCallKeyVault:
    """In-memory per-call 256-bit AEAD key store for transient voice audio frames."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._keys: dict[uuid.UUID, bytearray] = {}

    def create_key(self, call_id: uuid.UUID) -> None:
        raw_key = AESGCM.generate_key(bit_length=256)
        with self._lock:
            self._wipe_unlocked(call_id)
            self._keys[call_id] = bytearray(raw_key)

    def has_key(self, call_id: uuid.UUID) -> bool:
        with self._lock:
            return call_id in self._keys

    def seal_ephemeral_frame(self, call_id: uuid.UUID, pcm_bytes: bytes) -> bytes:
        with self._lock:
            key_buf = self._keys.get(call_id)
            if key_buf is None:
                return pcm_bytes
            key = bytes(key_buf)
        nonce = os.urandom(12)
        return nonce + AESGCM(key).encrypt(nonce, pcm_bytes, call_id.bytes)

    def open_ephemeral_frame(self, call_id: uuid.UUID, sealed: bytes) -> bytes:
        with self._lock:
            key_buf = self._keys.get(call_id)
            if key_buf is None:
                return sealed
            key = bytes(key_buf)
        if len(sealed) < 12 + 16:
            raise EncryptionError("Invalid ephemeral audio frame.")
        try:
            return AESGCM(key).decrypt(sealed[:12], sealed[12:], call_id.bytes)
        except InvalidTag as exc:
            raise EncryptionError("Ephemeral audio frame authentication failed.") from exc

    def destroy_key(self, call_id: uuid.UUID) -> None:
        with self._lock:
            self._wipe_unlocked(call_id)

    def _wipe_unlocked(self, call_id: uuid.UUID) -> None:
        buf = self._keys.pop(call_id, None)
        if buf is not None:
            for i in range(len(buf)):
                buf[i] = 0


ephemeral_call_vault = EphemeralCallKeyVault()
