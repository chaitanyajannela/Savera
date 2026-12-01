"""Add delivered_at and client_message_id index for real-time messaging delivery tracking.

Revision ID: 0002_messaging_delivery
Revises: 0001_initial_schema
Create Date: 2026-12-01 18:00:00+00:00
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0002_messaging_delivery"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "messages",
        sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        "ix_messages_sender_client_id",
        "messages",
        ["sender_id", "client_message_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_messages_sender_client_id", table_name="messages")
    op.drop_column("messages", "delivered_at")
