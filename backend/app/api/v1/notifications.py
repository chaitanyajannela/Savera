from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.user import User
from app.schemas.common import MessageResponse, PaginatedResponse
from app.schemas.contacts import MarkNotificationsReadRequest, NotificationOut
from app.services import contacts_service

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("", response_model=PaginatedResponse[NotificationOut])
async def list_notifications(
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[NotificationOut]:
    """List in-app notifications for the current user."""
    items, total = await contacts_service.list_notifications(
        db, current_user, limit=limit, offset=offset
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.post("/read", response_model=MessageResponse)
async def mark_notifications_read(
    payload: MarkNotificationsReadRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Mark a specific notification or all notifications as read."""
    await contacts_service.mark_notifications_read(db, current_user, payload.notification_id)
    return MessageResponse(message="Notifications marked as read.")
