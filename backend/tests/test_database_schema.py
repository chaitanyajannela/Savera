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
