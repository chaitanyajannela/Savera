from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.home import (
    CallSummaryOut,
    ConversationSummaryOut,
    FriendSummaryOut,
    HomeSummaryResponse,
)
from app.services import home_service

router = APIRouter(prefix="/home", tags=["Home & Overview"])


@router.get("/summary", response_model=HomeSummaryResponse)
async def get_home_summary(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> HomeSummaryResponse:
    """Return personalized private overview for the SAVERA Home screen."""
    return await home_service.get_home_summary(db, current_user.id)


@router.get("/conversations", response_model=PaginatedResponse[ConversationSummaryOut])
async def get_my_conversations(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[ConversationSummaryOut]:
    """Return paginated private conversations from PostgreSQL."""
    items, total = await home_service.list_conversations(
        db, current_user.id, limit=limit, offset=offset
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.get("/calls", response_model=PaginatedResponse[CallSummaryOut])
async def get_my_calls(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[CallSummaryOut]:
    """Return paginated voice/video call history from PostgreSQL."""
    items, total = await home_service.list_calls(
        db, current_user.id, limit=limit, offset=offset
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.get("/contacts", response_model=PaginatedResponse[FriendSummaryOut])
async def get_my_contacts(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[FriendSummaryOut]:
    """Return paginated confirmed friends from PostgreSQL."""
    items, total = await home_service.list_friends(
        db, current_user.id, limit=limit, offset=offset
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)
