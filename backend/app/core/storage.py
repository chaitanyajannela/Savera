from __future__ import annotations

import mimetypes
import re
import uuid
from dataclasses import dataclass
from pathlib import Path

from fastapi import HTTPException, UploadFile, status

from app.core.config import get_settings
from app.core.encryption import EncryptionError, decrypt_bytes, encrypt_bytes

ALLOWED_IMAGE_SIGNATURES: dict[bytes, tuple[str, str]] = {
    b"\x89PNG\r\n\x1a\n": ("image/png", ".png"),
    b"\xff\xd8\xff": ("image/jpeg", ".jpg"),
}

ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".mov", ".webm", ".m4v"}
ALLOWED_VOICE_EXTENSIONS = {".m4a", ".aac", ".mp3", ".ogg", ".wav", ".webm"}
ALLOWED_DOCUMENT_EXTENSIONS = {".pdf", ".txt", ".csv", ".md", ".doc", ".docx", ".xlsx", ".zip"}
BLOCKED_EXECUTABLE_EXTENSIONS = {
    ".exe",
    ".bat",
    ".cmd",
    ".ps1",
    ".sh",
    ".msi",
    ".dll",
    ".vbs",
    ".js",
    ".apk",
}


@dataclass(frozen=True)
class SavedAttachment:
    storage_key: str
    file_name: str
    mime_type: str
    file_size_bytes: int


def _detect_image_format(header: bytes) -> tuple[str, str] | None:
    for sig, info in ALLOWED_IMAGE_SIGNATURES.items():
        if header.startswith(sig):
            return info
    if len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        return ("image/webp", ".webp")
    return None


def _sanitize_filename(raw_name: str | None, fallback_ext: str) -> str:
    base = Path(raw_name or f"attachment{fallback_ext}").name
    cleaned = re.sub(r"[^A-Za-z0-9._-]", "_", base).strip("._")
    if not cleaned:
        cleaned = f"attachment{fallback_ext}"
    return cleaned[:180]


async def save_avatar_upload(file: UploadFile, user_id: uuid.UUID) -> str:
    """Validate magic bytes & size of an uploaded avatar and persist it safely."""
    settings = get_settings()
    data = await file.read(settings.max_avatar_upload_bytes + 1)
    if not data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded avatar file is empty.",
        )
    if len(data) > settings.max_avatar_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Avatar exceeds maximum size of {settings.max_avatar_upload_bytes // (1024 * 1024)} MB.",
        )

    detected = _detect_image_format(data[:16])
    if detected is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported avatar image format. Allowed: PNG, JPEG, WEBP.",
        )

    _, ext = detected
    avatar_dir = Path(settings.local_upload_dir) / "avatars" / str(user_id)
    avatar_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid.uuid4().hex}{ext}"
    destination = avatar_dir / filename
    destination.write_bytes(data)
    return f"/uploads/avatars/{user_id}/{filename}"


async def save_chat_attachment(
    file: UploadFile,
    conversation_id: uuid.UUID,
    attachment_type: str,
) -> SavedAttachment:
    """Validate and persist a chat attachment (image, video, voice, or file)."""
    settings = get_settings()
    data = await file.read(settings.max_attachment_upload_bytes + 1)
    if not data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded attachment is empty.",
        )
    if len(data) > settings.max_attachment_upload_bytes:
        limit_mb = settings.max_attachment_upload_bytes // (1024 * 1024)
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Attachment exceeds maximum size of {limit_mb} MB.",
        )

    raw_ext = Path(file.filename or "").suffix.lower()
    if raw_ext in BLOCKED_EXECUTABLE_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Executable file types are not permitted.",
        )

    content_type = (file.content_type or "application/octet-stream").lower()
    ext = raw_ext

    if attachment_type == "image":
        detected = _detect_image_format(data[:16])
        if detected is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unsupported image format. Allowed: PNG, JPEG, WEBP.",
            )
        content_type, ext = detected
    elif attachment_type == "video":
        if ext not in ALLOWED_VIDEO_EXTENSIONS and not content_type.startswith("video/"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unsupported video format. Allowed: MP4, MOV, WEBM.",
            )
        if not ext:
            ext = ".mp4"
    elif attachment_type == "voice":
        if ext not in ALLOWED_VOICE_EXTENSIONS and not content_type.startswith("audio/"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unsupported voice audio format. Allowed: M4A, AAC, MP3, OGG, WAV, WEBM.",
            )
        if not ext:
            ext = ".m4a"
    elif attachment_type == "file":
        if ext and ext not in ALLOWED_DOCUMENT_EXTENSIONS and not content_type.startswith("text/"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unsupported document type. Allowed: PDF, TXT, CSV, MD, DOC, DOCX, XLSX, ZIP.",
            )
        if not ext:
            ext = ".bin"
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid attachment_type. Must be image, video, voice, or file.",
        )

    safe_name = _sanitize_filename(file.filename, ext)
    target_dir = Path(settings.local_upload_dir) / "attachments" / str(conversation_id)
    target_dir.mkdir(parents=True, exist_ok=True)
    stored_filename = f"{uuid.uuid4().hex}{ext}"
    destination = target_dir / stored_filename
    destination.write_bytes(encrypt_bytes(data))

    return SavedAttachment(
        storage_key=f"/uploads/attachments/{conversation_id}/{stored_filename}",
        file_name=safe_name,
        mime_type=content_type,
        file_size_bytes=len(data),
    )


def read_upload_file(relative_path: str) -> tuple[bytes, str]:
    """Safely resolve, validate, and transparently decrypt an uploaded media asset."""
    settings = get_settings()
    upload_root = Path(settings.local_upload_dir).resolve()
    cleaned = relative_path.lstrip("/\\")
    if not cleaned:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found.")
    candidate = (upload_root / cleaned).resolve()
    if not candidate.is_relative_to(upload_root) or not candidate.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found.")

    ext = candidate.suffix.lower()
    if ext in {".svg", ".html", ".htm", ".js"} or ext in BLOCKED_EXECUTABLE_EXTENSIONS:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden file type.")

    raw_blob = candidate.read_bytes()
    try:
        content = decrypt_bytes(raw_blob)
    except EncryptionError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Unable to verify file integrity.",
        ) from exc

    mime_type, _ = mimetypes.guess_type(candidate.name)
    return content, (mime_type or "application/octet-stream")
