from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import check_db_health, get_db
from app.core.redis import check_redis_health

router = APIRouter(tags=["Health"])


@router.get("/health")
async def health_check(db: AsyncSession = Depends(get_db)) -> dict:
    """Report actual runtime connectivity of database and Redis dependencies."""
    settings = get_settings()
    db_status = await check_db_health(db)
    redis_status = await check_redis_health()
    overall = "ok" if db_status == "connected" else "degraded"
    return {
        "status": overall,
        "service": settings.app_name,
        "environment": settings.app_env,
        "database": db_status,
        "redis": redis_status,
        "phase": "phase_2_messaging_translation",
    }
