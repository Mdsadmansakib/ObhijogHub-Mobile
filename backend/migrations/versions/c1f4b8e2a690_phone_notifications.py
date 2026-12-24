"""Phone notifications: a code per phone that can only ask whether a case has news.

Revision ID: c1f4b8e2a690
Revises: a7d3e5b9c412
"""

import sqlalchemy as sa
from alembic import op

revision = "c1f4b8e2a690"
down_revision = "a7d3e5b9c412"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "notification_devices",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("case_id", sa.String(36), sa.ForeignKey("cases.id"), nullable=False, index=True),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("notification_devices")
