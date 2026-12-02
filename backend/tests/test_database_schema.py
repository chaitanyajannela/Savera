from __future__ import annotations

from pathlib import Path

from alembic.config import Config
from sqlalchemy import create_engine, inspect

from alembic import command
from app.core.config import get_settings

REQUIRED_CORE_TABLES = {
    "users",
    "user_preferences",
    "user_devices",
    "refresh_tokens",
    "auth_tokens",
    "friendships",
    "friend_requests",
    "blocked_users",
    "user_reports",
    "conversations",
    "conversation_members",
    "messages",
    "message_translations",
    "message_attachments",
    "message_reactions",
    "calls",
    "call_participants",
    "call_events",
    "notifications",
}


def test_alembic_upgrade_and_downgrade(tmp_path: Path, monkeypatch) -> None:
    db_file = tmp_path / "alembic_verify.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{db_file.as_posix()}")
    get_settings.cache_clear()

    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))

    command.upgrade(alembic_cfg, "head")

    sync_engine = create_engine(f"sqlite:///{db_file.as_posix()}")
    inspector = inspect(sync_engine)
    tables = set(inspector.get_table_names())
    assert REQUIRED_CORE_TABLES.issubset(tables)
    message_columns = {col["name"] for col in inspector.get_columns("messages")}
    assert "delivered_at" in message_columns

    command.downgrade(alembic_cfg, "base")
    tables_after = set(inspect(sync_engine).get_table_names())
    assert REQUIRED_CORE_TABLES.isdisjoint(tables_after)
    sync_engine.dispose()
    get_settings.cache_clear()


def test_neon_and_postgres_url_normalization_and_ice_servers(monkeypatch) -> None:
    from app.core.config import Settings
    from app.services.calling_service import build_ice_servers

    neon_url = (
        "postgresql://savera_user:secret@ep-cool-cloud-123.us-east-2.aws.neon.tech/"
        "savera?sslmode=require&channel_binding=require"
    )
    settings = Settings(database_url=neon_url)
    async_url, connect_args = settings.async_database_config
    assert async_url.startswith("postgresql+asyncpg://")
    assert "sslmode=" not in async_url
    assert "channel_binding=" not in async_url
    assert connect_args == {"ssl": "require"}
    assert settings.sync_database_url.startswith("postgresql+psycopg://")

    monkeypatch.setenv(
        "STUN_URL", "stun:stun.l.google.com:19302,stun:stun.cloudflare.com:3478"
    )
    monkeypatch.setenv("TURN_URL", "turn:openrelay.metered.ca:80,turn:openrelay.metered.ca:443")
    monkeypatch.setenv("TURN_USERNAME", "openrelayproject")
    monkeypatch.setenv("TURN_PASSWORD", "openrelayproject")
    get_settings.cache_clear()

    ice = build_ice_servers()
    assert ice[0].urls == ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"]
    assert ice[1].urls == ["turn:openrelay.metered.ca:80", "turn:openrelay.metered.ca:443"]
    assert ice[1].username == "openrelayproject"
    get_settings.cache_clear()
