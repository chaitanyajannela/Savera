from __future__ import annotations

from fastapi import APIRouter

from app.core.config import get_settings
from app.schemas.languages import LanguageListResponse
from app.services.language_registry import list_languages

router = APIRouter(prefix="/languages", tags=["Languages"])


@router.get("", response_model=LanguageListResponse)
async def get_languages() -> LanguageListResponse:
    """Return configured language capabilities and OAuth readiness."""
    settings = get_settings()
    return LanguageListResponse(
        languages=list_languages(),
        google_oauth_enabled=bool(settings.google_oauth_client_ids),
    )
