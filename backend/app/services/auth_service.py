from __future__ import annotations

import uuid
from datetime import UTC, timedelta

import httpx
from fastapi import HTTPException, status
from sqlalchemy import or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.core.email import email_service
from app.core.security import (
    create_access_token,
    generate_opaque_token,
    generate_verification_code,
    hash_opaque_token,
    hash_password,
    needs_password_rehash,
    utc_now,
    verify_password,
)
from app.models.user import AuthToken, RefreshToken, User, UserDevice, UserPreference
from app.schemas.auth import (
    AuthResponse,
    DeviceContext,
    ForgotPasswordRequest,
    GoogleAuthRequest,
    LoginRequest,
    LogoutRequest,
    RefreshTokenRequest,
    RegisterRequest,
    ResendVerificationRequest,
    ResetPasswordRequest,
    TokenPair,
    UserOut,
    VerifyEmailRequest,
)
from app.services.language_registry import validate_profile_language


async def _upsert_device(
    db: AsyncSession, user_id: uuid.UUID, device: DeviceContext | None
) -> UserDevice | None:
    if device is None:
        return None
    stmt = select(UserDevice).where(
        UserDevice.user_id == user_id,
        UserDevice.device_identifier == device.device_identifier,
    )
    existing = (await db.execute(stmt)).scalar_one_or_none()
    now = utc_now()
    if existing is not None:
        existing.platform = device.platform
        existing.device_name = device.device_name or existing.device_name
        existing.app_version = device.app_version or existing.app_version
        existing.last_active_at = now
        return existing

    created = UserDevice(
        user_id=user_id,
        device_identifier=device.device_identifier,
        platform=device.platform,
        device_name=device.device_name,
        app_version=device.app_version,
        last_active_at=now,
    )
    db.add(created)
    await db.flush()
    return created


async def _issue_token_pair(
    db: AsyncSession,
    user: User,
    device: UserDevice | None = None,
    family_id: uuid.UUID | None = None,
) -> tuple[TokenPair, RefreshToken]:
    settings = get_settings()
    raw_refresh = generate_opaque_token(48)
    refresh_record = RefreshToken(
        user_id=user.id,
        device_id=device.id if device else None,
        family_id=family_id or uuid.uuid4(),
        token_hash=hash_opaque_token(raw_refresh),
        expires_at=utc_now() + timedelta(days=settings.refresh_token_expire_days),
    )
    db.add(refresh_record)
    await db.flush()

    access_token = create_access_token(
        user.id,
        extra_claims={"username": user.username},
    )
    pair = TokenPair(
        access_token=access_token,
        refresh_token=raw_refresh,
        token_type="bearer",
        expires_in=settings.access_token_expire_minutes * 60,
    )
    return pair, refresh_record


async def _create_and_send_verification_token(db: AsyncSession, user: User) -> None:
    settings = get_settings()
    now = utc_now()
    await db.execute(
        update(AuthToken)
        .where(
            AuthToken.user_id == user.id,
            AuthToken.purpose == "email_verification",
            AuthToken.used_at.is_(None),
        )
        .values(used_at=now)
    )
    raw_code = generate_verification_code(6)
    token = AuthToken(
        user_id=user.id,
        purpose="email_verification",
        token_hash=hash_opaque_token(raw_code),
        expires_at=now + timedelta(hours=settings.email_verification_expire_hours),
    )
    db.add(token)
    await db.flush()

    email_service.send_email(
        to_email=user.email,
        subject="Verify your SAVERA account",
        body_text=(
            f"Welcome to SAVERA, {user.display_name}!\n\n"
            f"Your email verification code is: {raw_code}\n\n"
            f"This code expires in {settings.email_verification_expire_hours} hours."
        ),
        metadata={"purpose": "email_verification", "token": raw_code},
    )


async def _load_user_full(db: AsyncSession, user_id: uuid.UUID) -> User:
    stmt = (
        select(User)
        .options(selectinload(User.preferences))
        .where(User.id == user_id)
    )
    user = (await db.execute(stmt)).scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    return user


async def register_user(db: AsyncSession, payload: RegisterRequest) -> AuthResponse:
    """Register a new SAVERA user with Argon2id password, preferences, and verification code."""
    native_lang = validate_profile_language(payload.native_language, "native_language")
    target_lang = validate_profile_language(
        payload.preferred_translation_language, "preferred_translation_language"
    )

    existing_stmt = select(User).where(
        or_(User.email == payload.email, User.username == payload.username)
    )
    existing = (await db.execute(existing_stmt)).scalar_one_or_none()
    if existing is not None:
        if existing.email == payload.email:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email already exists.",
            )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This username is already taken.",
        )

    now = utc_now()
    user = User(
        email=payload.email,
        username=payload.username,
        display_name=payload.display_name,
        password_hash=hash_password(payload.password),
        country=payload.country,
        native_language=native_lang,
        preferred_translation_language=target_lang,
        bio=payload.bio,
        is_email_verified=False,
        is_active=True,
        online_status="online",
        last_seen_at=now,
    )
    db.add(user)
    await db.flush()

    prefs = UserPreference(user_id=user.id)
    db.add(prefs)
    await db.flush()

    device = await _upsert_device(db, user.id, payload.device)
    tokens, _ = await _issue_token_pair(db, user, device=device)
    await _create_and_send_verification_token(db, user)
    await db.commit()

    full_user = await _load_user_full(db, user.id)
    return AuthResponse(
        user=UserOut.model_validate(full_user),
        tokens=tokens,
        email_verification_required=not full_user.is_email_verified,
    )


async def login_user(db: AsyncSession, payload: LoginRequest) -> AuthResponse:
    """Authenticate an active user by email or username and issue rotating tokens."""
    stmt = (
        select(User)
        .options(selectinload(User.preferences))
        .where(
            or_(User.email == payload.identifier, User.username == payload.identifier),
            User.deleted_at.is_(None),
        )
    )
    user = (await db.execute(stmt)).scalar_one_or_none()
    if user is None or not user.is_active or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials.",
        )

    if needs_password_rehash(user.password_hash):
        user.password_hash = hash_password(payload.password)

    now = utc_now()
    user.online_status = "online"
    user.last_seen_at = now
    device = await _upsert_device(db, user.id, payload.device)
    tokens, _ = await _issue_token_pair(db, user, device=device)
    await db.commit()

    full_user = await _load_user_full(db, user.id)
    return AuthResponse(
        user=UserOut.model_validate(full_user),
        tokens=tokens,
        email_verification_required=not full_user.is_email_verified,
    )


async def refresh_session(db: AsyncSession, payload: RefreshTokenRequest) -> AuthResponse:
    """Rotate refresh token and revoke the token family on reuse detection."""
    token_hash = hash_opaque_token(payload.refresh_token)
    stmt = select(RefreshToken).where(RefreshToken.token_hash == token_hash)
    record = (await db.execute(stmt)).scalar_one_or_none()

    if record is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token.",
        )

    now = utc_now()
    if record.revoked_at is not None:
        # Refresh token reuse detected: revoke entire family immediately.
        await db.execute(
            update(RefreshToken)
            .where(
                RefreshToken.family_id == record.family_id,
                RefreshToken.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token reuse detected. Please sign in again.",
        )

    expires_at = record.expires_at
    if expires_at.tzinfo is None:

        expires_at = expires_at.replace(tzinfo=UTC)
    if expires_at <= now:
        record.revoked_at = now
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token expired. Please sign in again.",
        )

    user = await _load_user_full(db, record.user_id)
    if not user.is_active or user.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account is inactive.",
        )

    device = None
    if record.device_id is not None:
        device = (
            await db.execute(select(UserDevice).where(UserDevice.id == record.device_id))
        ).scalar_one_or_none()

    new_tokens, new_record = await _issue_token_pair(
        db, user, device=device, family_id=record.family_id
    )
    record.revoked_at = now
    record.replaced_by_id = new_record.id
    user.last_seen_at = now
    await db.commit()

    full_user = await _load_user_full(db, user.id)
    return AuthResponse(
        user=UserOut.model_validate(full_user),
        tokens=new_tokens,
        email_verification_required=not full_user.is_email_verified,
    )


async def logout_session(db: AsyncSession, user: User, payload: LogoutRequest) -> None:
    """Revoke active refresh token(s) and set user offline."""
    now = utc_now()
    if payload.refresh_token:
        token_hash = hash_opaque_token(payload.refresh_token)
        await db.execute(
            update(RefreshToken)
            .where(
                RefreshToken.user_id == user.id,
                RefreshToken.token_hash == token_hash,
                RefreshToken.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
    else:
        await db.execute(
            update(RefreshToken)
            .where(
                RefreshToken.user_id == user.id,
                RefreshToken.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )

    user.online_status = "offline"
    user.last_seen_at = now
    await db.commit()


async def verify_email(db: AsyncSession, payload: VerifyEmailRequest) -> UserOut:
    """Verify a user's email address using an unexpired single-use verification token."""
    user = (
        await db.execute(
            select(User)
            .options(selectinload(User.preferences))
            .where(User.email == payload.email, User.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification code.",
        )

    token_hash = hash_opaque_token(payload.token.strip())
    token_row = (
        await db.execute(
            select(AuthToken).where(
                AuthToken.user_id == user.id,
                AuthToken.purpose == "email_verification",
                AuthToken.token_hash == token_hash,
                AuthToken.used_at.is_(None),
            )
        )
    ).scalar_one_or_none()

    now = utc_now()
    if token_row is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification code.",
        )

    expires_at = token_row.expires_at
    if expires_at.tzinfo is None:

        expires_at = expires_at.replace(tzinfo=UTC)
    if expires_at <= now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification code has expired. Request a new code.",
        )

    token_row.used_at = now
    user.is_email_verified = True
    await db.commit()
    return UserOut.model_validate(await _load_user_full(db, user.id))


async def resend_verification(db: AsyncSession, payload: ResendVerificationRequest) -> None:
    """Re-issue an email verification code if the account exists and is unverified."""
    user = (
        await db.execute(
            select(User).where(User.email == payload.email, User.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if user is None or user.is_email_verified:
        return
    await _create_and_send_verification_token(db, user)
    await db.commit()


async def forgot_password(db: AsyncSession, payload: ForgotPasswordRequest) -> None:
    """Create and email a single-use password reset token without leaking user existence."""
    settings = get_settings()
    user = (
        await db.execute(
            select(User).where(
                User.email == payload.email,
                User.is_active.is_(True),
                User.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if user is None:
        return

    now = utc_now()
    await db.execute(
        update(AuthToken)
        .where(
            AuthToken.user_id == user.id,
            AuthToken.purpose == "password_reset",
            AuthToken.used_at.is_(None),
        )
        .values(used_at=now)
    )
    raw_token = generate_opaque_token(24)
    reset_token = AuthToken(
        user_id=user.id,
        purpose="password_reset",
        token_hash=hash_opaque_token(raw_token),
        expires_at=now + timedelta(minutes=settings.password_reset_expire_minutes),
    )
    db.add(reset_token)
    await db.commit()

    email_service.send_email(
        to_email=user.email,
        subject="Reset your SAVERA password",
        body_text=(
            f"Hello {user.display_name},\n\n"
            f"Use this password reset token in the SAVERA app: {raw_token}\n\n"
            f"It expires in {settings.password_reset_expire_minutes} minutes."
        ),
        metadata={"purpose": "password_reset", "token": raw_token},
    )


async def reset_password(db: AsyncSession, payload: ResetPasswordRequest) -> None:
    """Verify reset token, update password hash, and revoke existing refresh sessions."""
    user = (
        await db.execute(
            select(User).where(
                User.email == payload.email,
                User.is_active.is_(True),
                User.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset token.",
        )

    token_hash = hash_opaque_token(payload.token.strip())
    token_row = (
        await db.execute(
            select(AuthToken).where(
                AuthToken.user_id == user.id,
                AuthToken.purpose == "password_reset",
                AuthToken.token_hash == token_hash,
                AuthToken.used_at.is_(None),
            )
        )
    ).scalar_one_or_none()

    now = utc_now()
    if token_row is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset token.",
        )

    expires_at = token_row.expires_at
    if expires_at.tzinfo is None:

        expires_at = expires_at.replace(tzinfo=UTC)
    if expires_at <= now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password reset token has expired.",
        )

    token_row.used_at = now
    user.password_hash = hash_password(payload.new_password)
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    await db.commit()


async def authenticate_google(db: AsyncSession, payload: GoogleAuthRequest) -> AuthResponse:
    """Authenticate via a verified Google ID token when OAuth client IDs are configured."""
    settings = get_settings()
    if not settings.google_oauth_client_ids:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="Google authentication is not configured on this server.",
        )

    async with httpx.AsyncClient(timeout=8.0) as client:
        resp = await client.get(
            "https://oauth2.googleapis.com/tokeninfo",
            params={"id_token": payload.id_token},
        )
    if resp.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Google ID token.",
        )

    claims = resp.json()
    if claims.get("aud") not in settings.google_oauth_client_ids:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google token audience mismatch.",
        )
    if claims.get("email_verified") not in (True, "true"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google account email must be verified.",
        )

    google_sub = str(claims.get("sub", "")).strip()
    email = str(claims.get("email", "")).strip().lower()
    if not google_sub or not email:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incomplete Google account claims.",
        )

    user = (
        await db.execute(
            select(User)
            .options(selectinload(User.preferences))
            .where(or_(User.google_sub == google_sub, User.email == email))
        )
    ).scalar_one_or_none()

    now = utc_now()
    if user is None:
        native_lang = validate_profile_language(payload.native_language, "native_language")
        target_lang = validate_profile_language(
            payload.preferred_translation_language, "preferred_translation_language"
        )
        base_handle = email.split("@")[0].lower()
        sanitized = "".join(ch if (ch.isalnum() or ch == "_") else "_" for ch in base_handle).strip("_")
        candidate = (sanitized[:24] if len(sanitized) >= 3 else f"user_{uuid.uuid4().hex[:6]}")
        while (
            await db.execute(select(User.id).where(User.username == candidate))
        ).scalar_one_or_none() is not None:
            candidate = f"{sanitized[:20]}_{uuid.uuid4().hex[:5]}"

        user = User(
            email=email,
            username=candidate,
            display_name=str(claims.get("name") or candidate)[:80],
            google_sub=google_sub,
            avatar_url=claims.get("picture"),
            country=payload.country,
            native_language=native_lang,
            preferred_translation_language=target_lang,
            is_email_verified=True,
            is_active=True,
            online_status="online",
            last_seen_at=now,
        )
        db.add(user)
        await db.flush()
        db.add(UserPreference(user_id=user.id))
        await db.flush()
    else:
        if user.deleted_at is not None or not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Account is inactive.",
            )
        user.google_sub = google_sub
        user.is_email_verified = True
        user.online_status = "online"
        user.last_seen_at = now

    device = await _upsert_device(db, user.id, payload.device)
    tokens, _ = await _issue_token_pair(db, user, device=device)
    await db.commit()
    full_user = await _load_user_full(db, user.id)
    return AuthResponse(
        user=UserOut.model_validate(full_user),
        tokens=tokens,
        email_verification_required=False,
    )
