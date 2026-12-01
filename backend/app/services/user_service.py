from __future__ import annotations

import uuid

from fastapi import HTTPException, UploadFile, status
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.security import utc_now, verify_password
from app.core.storage import save_avatar_upload
from app.models.social import BlockedUser
from app.models.user import RefreshToken, User, UserDevice, UserPreference
from app.schemas.auth import UserOut, UserPreferenceOut
from app.schemas.user import (
    BlockedUserOut,
    DeleteAccountRequest,
    RegisterDeviceRequest,
    UpdatePreferencesRequest,
    UpdateProfileRequest,
)
from app.services.language_registry import validate_profile_language


async def get_current_user_profile(db: AsyncSession, user_id: uuid.UUID) -> UserOut:
    """Return full authenticated user profile and preferences."""
    stmt = select(User).options(selectinload(User.preferences)).where(User.id == user_id)
    user = (await db.execute(stmt)).scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    return UserOut.model_validate(user)


async def update_profile(
    db: AsyncSession, user: User, payload: UpdateProfileRequest
) -> UserOut:
    """Update profile fields and native/preferred translation languages."""
    if payload.username is not None and payload.username != user.username:
        clash = (
            await db.execute(
                select(User.id).where(User.username == payload.username, User.id != user.id)
            )
        ).scalar_one_or_none()
        if clash is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This username is already taken.",
            )
        user.username = payload.username

    if payload.display_name is not None:
        user.display_name = payload.display_name
    if payload.country is not None:
        user.country = payload.country
    if payload.native_language is not None:
        user.native_language = validate_profile_language(payload.native_language, "native_language")
    if payload.preferred_translation_language is not None:
        user.preferred_translation_language = validate_profile_language(
            payload.preferred_translation_language, "preferred_translation_language"
        )
    if payload.bio is not None:
        user.bio = payload.bio.strip() or None
    if payload.online_status is not None:
        user.online_status = payload.online_status
        user.last_seen_at = utc_now()

    await db.commit()
    return await get_current_user_profile(db, user.id)


async def update_preferences(
    db: AsyncSession, user: User, payload: UpdatePreferencesRequest
) -> UserPreferenceOut:
    """Persist privacy, notification, theme, and translation mode preferences."""
    prefs = (
        await db.execute(select(UserPreference).where(UserPreference.user_id == user.id))
    ).scalar_one_or_none()
    if prefs is None:
        prefs = UserPreference(user_id=user.id)
        db.add(prefs)
        await db.flush()

    for field_name, value in payload.model_dump(exclude_unset=True).items():
        setattr(prefs, field_name, value)
    prefs.updated_at = utc_now()

    await db.commit()
    await db.refresh(prefs)
    return UserPreferenceOut.model_validate(prefs)


async def upload_avatar(db: AsyncSession, user: User, file: UploadFile) -> UserOut:
    """Validate and save uploaded avatar image, updating the user profile."""
    avatar_url = await save_avatar_upload(file, user.id)
    user.avatar_url = avatar_url
    await db.commit()
    return await get_current_user_profile(db, user.id)


async def register_device(
    db: AsyncSession, user: User, payload: RegisterDeviceRequest
) -> None:
    """Upsert client device and push notification token."""
    existing = (
        await db.execute(
            select(UserDevice).where(
                UserDevice.user_id == user.id,
                UserDevice.device_identifier == payload.device_identifier,
            )
        )
    ).scalar_one_or_none()
    now = utc_now()
    if existing is not None:
        existing.platform = payload.platform
        existing.device_name = payload.device_name
        existing.app_version = payload.app_version
        existing.push_token = payload.push_token
        existing.last_active_at = now
    else:
        db.add(
            UserDevice(
                user_id=user.id,
                device_identifier=payload.device_identifier,
                platform=payload.platform,
                device_name=payload.device_name,
                app_version=payload.app_version,
                push_token=payload.push_token,
                last_active_at=now,
            )
        )
    await db.commit()


async def list_blocked_users(
    db: AsyncSession, user: User, limit: int = 20, offset: int = 0
) -> tuple[list[BlockedUserOut], int]:
    """Return paginated list of users blocked by the authenticated user."""
    total = (
        await db.execute(
            select(func.count()).select_from(BlockedUser).where(BlockedUser.blocker_id == user.id)
        )
    ).scalar_one()

    rows = (
        await db.execute(
            select(BlockedUser, User)
            .join(User, User.id == BlockedUser.blocked_id)
            .where(BlockedUser.blocker_id == user.id)
            .order_by(BlockedUser.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
    ).all()

    items = [
        BlockedUserOut(
            id=block.id,
            blocked_user_id=target.id,
            username=target.username,
            display_name=target.display_name,
            avatar_url=target.avatar_url,
            reason=block.reason,
            created_at=block.created_at,
        )
        for block, target in rows
    ]
    return items, int(total)


async def delete_account(
    db: AsyncSession, user: User, payload: DeleteAccountRequest
) -> None:
    """Verify credentials, anonymize personal data, and revoke all active sessions."""
    if user.password_hash is not None and (
        not payload.password or not verify_password(payload.password, user.password_hash)
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect password. Account deletion aborted.",
        )

    now = utc_now()
    anon_suffix = user.id.hex[:12]
    user.email = f"deleted_{anon_suffix}@deleted.savera.invalid"
    user.username = f"deleted_{anon_suffix}"
    user.display_name = "Deleted User"
    user.password_hash = None
    user.google_sub = None
    user.avatar_url = None
    user.bio = None
    user.online_status = "offline"
    user.is_active = False
    user.deleted_at = now

    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    await db.execute(delete(UserDevice).where(UserDevice.user_id == user.id))
    await db.commit()
