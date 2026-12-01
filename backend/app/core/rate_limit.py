from __future__ import annotations

import asyncio
import time
from collections import defaultdict, deque
from collections.abc import Callable

from fastapi import HTTPException, Request, status
from redis.exceptions import RedisError

from app.core.config import get_settings
from app.core.redis import get_redis_client


class InMemoryRateLimiter:
    """Fallback sliding-window rate limiter when Redis is unavailable in dev/test."""

    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str, max_requests: int, window_seconds: int) -> bool:
        now = time.monotonic()
        cutoff = now - window_seconds
        bucket = self._buckets[key]
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= max_requests:
            return False
        bucket.append(now)
        return True

    def reset(self) -> None:
        self._buckets.clear()


_memory_limiter = InMemoryRateLimiter()


def reset_in_memory_rate_limiter() -> None:
    """Clear in-memory rate limit buckets (used in automated tests)."""
    _memory_limiter.reset()


def rate_limit(scope: str, max_requests: int, window_seconds: int) -> Callable:
    """Create a FastAPI dependency that enforces per-client rate limiting."""

    async def _dependency(request: Request) -> None:
        settings = get_settings()
        if not settings.rate_limit_enabled:
            return

        client_ip = request.client.host if request.client else "unknown"
        bucket_key = f"rl:{scope}:{client_ip}"

        allowed = True
        redis = get_redis_client()
        if redis is not None:
            try:
                current = await asyncio.wait_for(redis.incr(bucket_key), timeout=0.75)
                if current == 1:
                    await asyncio.wait_for(redis.expire(bucket_key, window_seconds), timeout=0.75)
                allowed = current <= max_requests
            except (RedisError, TimeoutError, OSError):
                allowed = _memory_limiter.check(bucket_key, max_requests, window_seconds)
        else:
            allowed = _memory_limiter.check(bucket_key, max_requests, window_seconds)

        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please wait a moment and try again.",
                headers={"Retry-After": str(window_seconds)},
            )

    return _dependency
