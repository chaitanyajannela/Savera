from __future__ import annotations

import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile, status

from app.core.config import get_settings

ALLOWED_IMAGE_SIGNATURES: dict[bytes, tuple[str, str]] = {
    b"\x89PNG\r\n\x1a\n": ("image/png", ".png"),
    b"\xff\xd8\xff": ("image/jpeg", ".jpg"),
}


def _detect_image_format(header: bytes) -> tuple[str, str] | None:
    for sig, info in ALLOWED_IMAGE_SIGNATURES.items():
        if header.startswith(sig):
            return info
    if len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        return ("image/webp", ".webp")
    return None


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
