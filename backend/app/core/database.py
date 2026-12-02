from collections.abc import AsyncGenerator

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import get_settings


def build_engine(database_url: str | None = None) -> AsyncEngine:
    """Create a configured async SQLAlchemy engine."""
    settings = get_settings()
    if database_url is not None:
        raw_url = database_url
        connect_args: dict[str, object] = {}
        if not raw_url.startswith("sqlite") and (
            "sslmode=require" in raw_url or "neon.tech" in raw_url
        ):
            from app.core.config import Settings

            raw_url, connect_args = Settings(database_url=raw_url).async_database_config
    else:
        raw_url, connect_args = settings.async_database_config

    kwargs: dict = {"echo": False, "future": True}
    if not raw_url.startswith("sqlite"):
        kwargs["pool_pre_ping"] = True
        kwargs["pool_size"] = 10
        kwargs["max_overflow"] = 20
        if connect_args:
            kwargs["connect_args"] = connect_args
    return create_async_engine(raw_url, **kwargs)


engine = build_engine()
AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Yield an async database session for FastAPI request handling."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()


async def check_db_health(db_session: AsyncSession | None = None) -> str:
    """Verify database connectivity by executing a lightweight query."""
    try:
        if db_session is not None:
            await db_session.execute(text("SELECT 1"))
            return "connected"
        async with AsyncSessionLocal() as session:
            await session.execute(text("SELECT 1"))
            return "connected"
    except (SQLAlchemyError, OSError):
        return "unavailable"
