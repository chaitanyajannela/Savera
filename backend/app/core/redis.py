from __future__ import annotations

import asyncio
import logging

from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.config import get_settings

logger = logging.getLogger("savera.redis")

_redis_client: Redis | None = None
_redis_loop_id: int | None = None


def get_redis_client() -> Redis | None:
    """Return an async Redis client bound to the active event loop, or None in test mode."""
    global _redis_client, _redis_loop_id
    settings = get_settings()
    if settings.app_env == "test" or not settings.redis_url:
        return None

    try:
        current_loop_id = id(asyncio.get_running_loop())
    except RuntimeError:
        current_loop_id = None

    if _redis_client is None or (_redis_loop_id is not None and _redis_loop_id != current_loop_id):
        _redis_client = Redis.from_url(
            settings.redis_url,
            decode_responses=True,
            socket_connect_timeout=0.75,
            socket_timeout=0.75,
        )
        _redis_loop_id = current_loop_id
    return _redis_client


async def close_redis_client() -> None:
    """Close the global Redis client cleanly on shutdown."""
    global _redis_client, _redis_loop_id
    if _redis_client is not None:
        try:
            await _redis_client.aclose()
        except (RedisError, OSError) as exc:
            logger.debug("Error closing Redis client: %s", exc)
        _redis_client = None
        _redis_loop_id = None


async def check_redis_health() -> str:
    """Check whether Redis responds to PING."""
    client = get_redis_client()
    if client is None:
        return "unavailable"
    try:
        pong = await asyncio.wait_for(client.ping(), timeout=1.0)
        return "connected" if pong else "unavailable"
    except (RedisError, TimeoutError, OSError) as exc:
        logger.debug("Redis health check failed: %s", exc)
        return "unavailable"
