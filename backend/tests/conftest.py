from __future__ import annotations

import os
from collections.abc import AsyncGenerator
from pathlib import Path

import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

# Ensure test settings before importing app modules
os.environ["APP_ENV"] = "test"
os.environ["RATE_LIMIT_ENABLED"] = "true"
os.environ["ALLOW_DEV_EMAIL_LOG"] = "true"
os.environ["GOOGLE_OAUTH_CLIENT_IDS"] = ""

from app.core.config import get_settings
from app.core.database import get_db
from app.core.email import email_service
from app.core.rate_limit import reset_in_memory_rate_limiter
from app.main import create_app
from app.models import Base


@pytest_asyncio.fixture()
async def db_session(tmp_path: Path) -> AsyncGenerator[AsyncSession, None]:
    db_file = tmp_path / "test_savera.db"
    engine = create_async_engine(f"sqlite+aiosqlite:///{db_file.as_posix()}", future=True)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )
    async with session_factory() as session:
        yield session

    await engine.dispose()


@pytest_asyncio.fixture()
async def client(db_session: AsyncSession, tmp_path: Path) -> AsyncGenerator[AsyncClient, None]:
    get_settings.cache_clear()
    settings = get_settings()
    settings.local_upload_dir = tmp_path / "uploads"
    settings.local_upload_dir.mkdir(parents=True, exist_ok=True)

    email_service.clear_dev_outbox()
    reset_in_memory_rate_limiter()

    app = create_app()

    async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://testserver",
    ) as async_client:
        yield async_client

    app.dependency_overrides.clear()
    email_service.clear_dev_outbox()
    reset_in_memory_rate_limiter()
