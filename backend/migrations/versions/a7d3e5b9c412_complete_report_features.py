"""Vault, resumable uploads, trusted time, message delivery, AI signals and optional modules.

Revision ID: a7d3e5b9c412
Revises: f1a7c0de2024
"""

import sqlalchemy as sa
from alembic import op

revision = "a7d3e5b9c412"
down_revision = "f1a7c0de2024"
branch_labels = None
depends_on = None


def _id() -> sa.Column:
    return sa.Column("id", sa.String(36), primary_key=True)


def _link(name: str, target: str, nullable: bool = False, index: bool = True) -> sa.Column:
    return sa.Column(name, sa.String(36), sa.ForeignKey(target), nullable=nullable, index=index)


def _time(name: str, nullable: bool = False) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), nullable=nullable)


def _flag(name: str) -> sa.Column:
    return sa.Column(name, sa.Boolean(), nullable=False, server_default=sa.false())


def upgrade() -> None:
    op.add_column(
        "cases", sa.Column("reporter_role", sa.String(20), nullable=False, server_default="self")
    )
    op.add_column("cases", sa.Column("institution_name", sa.String(200)))
    op.add_column("cases", sa.Column("ai_signals", sa.Text(), nullable=False, server_default="[]"))
    op.add_column("identities", sa.Column("email_encrypted", sa.LargeBinary()))
    op.add_column("identities", _flag("notify_sms"))
    op.add_column("identities", _flag("notify_email"))
    op.add_column("citizen_users", sa.Column("phone_hmac", sa.String(64)))
    op.create_unique_constraint("uq_citizen_users_phone_hmac", "citizen_users", ["phone_hmac"])
    op.create_table(
        "contact_challenges",
        _id(),
        sa.Column("owner_id", sa.String(36), nullable=False, index=True),
        sa.Column("address_encrypted", sa.LargeBinary(), nullable=False),
        sa.Column("code_hash", sa.Text(), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        _time("expires_at"),
        _time("consumed_at", True),
    )
    op.create_table(
        "outbound_messages",
        _id(),
        _link("case_id", "cases.id"),
        sa.Column("channel", sa.String(10), nullable=False),
        _time("created_at"),
        _time("sent_at", True),
        sa.Column("attempts", sa.Integer(), nullable=False),
    )
    op.create_index("ix_outbound_messages_pending", "outbound_messages", ["sent_at", "attempts"])
    op.create_table(
        "vaults",
        _id(),
        sa.Column("code", sa.String(32), nullable=False, unique=True, index=True),
        sa.Column("passphrase_hash", sa.Text(), nullable=False),
        sa.Column("failed_attempts", sa.Integer(), nullable=False),
        _time("locked_until", True),
        _time("created_at"),
    )
    op.alter_column("evidence", "case_id", nullable=True)
    for column in (
        _link("vault_id", "vaults.id", True),
        sa.Column("trusted_timestamp_token", sa.LargeBinary()),
        _time("trusted_timestamp_at", True),
        _flag("malware_scanned"),
        sa.Column("nudity_score", sa.Float()),
        sa.Column("capture_details_encrypted", sa.LargeBinary()),
    ):
        op.add_column("evidence", column)
    op.create_check_constraint(
        "ck_evidence_one_owner", "evidence", "(case_id IS NULL) <> (vault_id IS NULL)"
    )
    op.create_table(
        "upload_sessions",
        _id(),
        sa.Column("owner_id", sa.String(36), nullable=False, index=True),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("sha256", sa.String(64), nullable=False),
        sa.Column("received", sa.Integer(), nullable=False),
        sa.Column("parts", sa.Integer(), nullable=False),
        sa.Column("storage_key", sa.String(80), nullable=False, unique=True),
        _time("expires_at"),
    )
    op.create_table(
        "feature_modules",
        sa.Column("key", sa.String(40), primary_key=True),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        _link("updated_by_staff_id", "staff_users.id", True, False),
        _time("updated_at"),
    )
    op.create_table(
        "page_connections",
        _id(),
        _link("citizen_id", "citizen_users.id"),
        sa.Column("page_id", sa.String(60), nullable=False),
        sa.Column("page_name", sa.String(200), nullable=False),
        sa.Column("token_encrypted", sa.LargeBinary(), nullable=False),
        _flag("auto_hide"),
        _time("created_at"),
        _time("last_scan_at", True),
        sa.Column("last_error", sa.String(200)),
        _time("pile_on_at", True),
        sa.UniqueConstraint("citizen_id", "page_id", name="uq_page_connection"),
    )
    op.create_table(
        "page_comments",
        _id(),
        _link("connection_id", "page_connections.id"),
        sa.Column("external_id", sa.String(100), nullable=False),
        sa.Column("text_encrypted", sa.LargeBinary(), nullable=False),
        sa.Column("label", sa.String(80), nullable=False),
        sa.Column("confidence", sa.Float(), nullable=False),
        _flag("hidden"),
        _time("commented_at"),
        sa.UniqueConstraint("connection_id", "external_id", name="uq_page_comment"),
    )


def downgrade() -> None:
    """Fails, without changing anything, while a vault still holds files: the old schema has
    nowhere to keep them."""
    op.alter_column("evidence", "case_id", nullable=False)
    for table in ("page_comments", "page_connections", "feature_modules", "upload_sessions"):
        op.drop_table(table)
    op.drop_constraint("ck_evidence_one_owner", "evidence", type_="check")
    op.drop_index("ix_evidence_vault_id", "evidence")
    for name in (
        "capture_details_encrypted",
        "nudity_score",
        "malware_scanned",
        "trusted_timestamp_at",
        "trusted_timestamp_token",
        "vault_id",
    ):
        op.drop_column("evidence", name)
    for table in ("vaults", "outbound_messages", "contact_challenges"):
        op.drop_table(table)
    op.drop_constraint("uq_citizen_users_phone_hmac", "citizen_users", type_="unique")
    op.drop_column("citizen_users", "phone_hmac")
    for name in ("notify_email", "notify_sms", "email_encrypted"):
        op.drop_column("identities", name)
    for name in ("ai_signals", "institution_name", "reporter_role"):
        op.drop_column("cases", name)
