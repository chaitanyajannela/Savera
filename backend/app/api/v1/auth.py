from __future__ import annotations

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.rate_limit import rate_limit
from app.models.user import User
from app.schemas.auth import (
    AuthResponse,
    DemoProfileOut,
    ForgotPasswordRequest,
    GoogleAuthRequest,
    LoginRequest,
    LogoutRequest,
    RefreshTokenRequest,
    RegisterRequest,
    ResendVerificationRequest,
    ResetPasswordRequest,
    UserOut,
    VerifyEmailRequest,
)
from app.schemas.common import MessageResponse
from app.services import auth_service, demo_seed

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.get("/demo-profiles", response_model=list[DemoProfileOut])
async def get_demo_profiles() -> list[DemoProfileOut]:
    """List verified quick-start demo accounts (active only in development mode)."""
    return demo_seed.list_demo_profiles()


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("auth_register", 10, 60))],
)
async def register(
    payload: RegisterRequest,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    """Create a new SAVERA account and dispatch an email verification code."""
    return await auth_service.register_user(db, payload)


@router.post(
    "/login",
    response_model=AuthResponse,
    dependencies=[Depends(rate_limit("auth_login", 15, 60))],
)
async def login(
    payload: LoginRequest,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    """Sign in with email or username and receive rotating session tokens."""
    return await auth_service.login_user(db, payload)


@router.post(
    "/refresh",
    response_model=AuthResponse,
    dependencies=[Depends(rate_limit("auth_refresh", 30, 60))],
)
async def refresh_token(
    payload: RefreshTokenRequest,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    """Exchange a valid refresh token for a rotated access + refresh token pair."""
    return await auth_service.refresh_session(db, payload)


@router.post("/logout", response_model=MessageResponse)
async def logout(
    payload: LogoutRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Revoke active refresh session(s) and mark user offline."""
    await auth_service.logout_session(db, current_user, payload)
    return MessageResponse(message="Signed out successfully.")


@router.post(
    "/verify-email",
    response_model=UserOut,
    dependencies=[Depends(rate_limit("auth_verify_email", 10, 60))],
)
async def verify_email(
    payload: VerifyEmailRequest,
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    """Verify an account's email address with a valid verification code."""
    return await auth_service.verify_email(db, payload)


@router.post(
    "/resend-verification",
    response_model=MessageResponse,
    dependencies=[Depends(rate_limit("auth_resend_verify", 5, 60))],
)
async def resend_verification(
    payload: ResendVerificationRequest,
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Re-send an email verification code if the account is unverified."""
    await auth_service.resend_verification(db, payload)
    return MessageResponse(
        message="If an unverified account exists for that email, a new verification code has been sent."
    )


@router.post(
    "/forgot-password",
    response_model=MessageResponse,
    dependencies=[Depends(rate_limit("auth_forgot_password", 5, 60))],
)
async def forgot_password(
    payload: ForgotPasswordRequest,
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Initiate password recovery by emailing a single-use reset token."""
    await auth_service.forgot_password(db, payload)
    return MessageResponse(
        message="If an active account exists for that email, password recovery instructions have been sent."
    )


@router.post(
    "/reset-password",
    response_model=MessageResponse,
    dependencies=[Depends(rate_limit("auth_reset_password", 10, 60))],
)
async def reset_password(
    payload: ResetPasswordRequest,
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Reset account password using a valid recovery token and revoke old sessions."""
    await auth_service.reset_password(db, payload)
    return MessageResponse(message="Password updated successfully. Please sign in.")


@router.post(
    "/google",
    response_model=AuthResponse,
    dependencies=[Depends(rate_limit("auth_google", 15, 60))],
)
async def google_login(
    payload: GoogleAuthRequest,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    """Authenticate using a verified Google ID token when OAuth is configured."""
    return await auth_service.authenticate_google(db, payload)
