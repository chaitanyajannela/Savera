from __future__ import annotations

from fastapi import APIRouter, Depends, File, Query, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.user import User
from app.schemas.auth import UserOut, UserPreferenceOut
from app.schemas.common import MessageResponse, PaginatedResponse
from app.schemas.messaging import UserLookupOut
from app.schemas.user import (
    BlockedUserOut,
    DeleteAccountRequest,
    RegisterDeviceRequest,
    UpdatePreferencesRequest,
    UpdateProfileRequest,
)
from app.services import messaging_service, user_service

router = APIRouter(prefix="/users", tags=["Users & Settings"])


@router.get("/search", response_model=list[UserLookupOut])
async def search_users(
    q: str = Query(min_length=1, max_length=80),
    limit: int = Query(default=20, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[UserLookupOut]:
    """Find private SAVERA contacts by username or display name."""
    return await messaging_service.search_users(db, current_user, q, limit=limit)


@router.get("/me", response_model=UserOut)
async def get_me(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    """Return the authenticated user's profile and preferences."""
    return await user_service.get_current_user_profile(db, current_user.id)


@router.patch("/me", response_model=UserOut)
async def update_me(
    payload: UpdateProfileRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    """Update profile information and native/preferred translation languages."""
    return await user_service.update_profile(db, current_user, payload)


@router.patch("/me/preferences", response_model=UserPreferenceOut)
async def update_my_preferences(
    payload: UpdatePreferencesRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserPreferenceOut:
    """Update privacy, notifications, translation defaults, and appearance preferences."""
    return await user_service.update_preferences(db, current_user, payload)


@router.post("/me/avatar", response_model=UserOut)
async def upload_my_avatar(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    """Upload a validated profile avatar image (PNG, JPEG, or WEBP)."""
    return await user_service.upload_avatar(db, current_user, file)


@router.post("/me/devices", response_model=MessageResponse)
async def register_my_device(
    payload: RegisterDeviceRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Register or update device metadata and push token."""
    await user_service.register_device(db, current_user, payload)
    return MessageResponse(message="Device registered.")


@router.get("/me/blocked", response_model=PaginatedResponse[BlockedUserOut])
async def get_blocked_users(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[BlockedUserOut]:
    """List users blocked by the authenticated user."""
    items, total = await user_service.list_blocked_users(
        db, current_user, limit=limit, offset=offset
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.delete("/me", response_model=MessageResponse)
async def delete_my_account(
    payload: DeleteAccountRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Verify credentials and permanently deactivate/anonymize the user's account."""
    await user_service.delete_account(db, current_user, payload)
    return MessageResponse(message="Your SAVERA account has been deleted.")
