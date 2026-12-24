"""Mobile backend: report context, unit clocks, information requests, flags and retention.

Revision ID: f1a7c0de2024
Revises: d4e8a2f19c3b
"""

import sqlalchemy as sa
from alembic import op

revision = "f1a7c0de2024"
down_revision = "d4e8a2f19c3b"
branch_labels = None
depends_on = None

ROLES = "'reviewer','officer','supervisor','administrator'"


def _id() -> sa.Column:
    return sa.Column("id", sa.String(36), primary_key=True)


def _case() -> sa.Column:
    return sa.Column(
        "case_id", sa.String(36), sa.ForeignKey("cases.id"), nullable=False, index=True
    )


def _staff(name: str = "staff_id", nullable: bool = False) -> sa.Column:
    return sa.Column(name, sa.String(36), sa.ForeignKey("staff_users.id"), nullable=nullable)


def _time(name: str, nullable: bool = False) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), nullable=nullable)


def upgrade() -> None:
    op.drop_constraint("staff_users_role_check", "staff_users", type_="check")
    op.create_check_constraint(
        "staff_users_role_check", "staff_users", f"role IN ({ROLES},'volunteer')"
    )
    for column in (
        sa.Column("abuse_type", sa.String(80)),
        sa.Column("platform", sa.String(30)),
        sa.Column("incident_url", sa.String(2000)),
        sa.Column("abuser_profile_url", sa.String(500)),
        sa.Column("abuser_profile_key", sa.String(64)),
        sa.Column("district", sa.String(60)),
        sa.Column("idempotency_hash", sa.String(64)),
        _time("training_consent_at", True),
        sa.Column("merged_into_case_id", sa.String(36)),
        _time("unit_clock_started_at", True),
        sa.Column("resolution_code", sa.String(40)),
        sa.Column("external_reference", sa.String(100)),
        sa.Column("legal_hold", sa.Boolean(), nullable=False, server_default=sa.false()),
        _time("archived_at", True),
    ):
        op.add_column("cases", column)
    op.create_foreign_key(
        "fk_cases_merged_into_case_id", "cases", "cases", ["merged_into_case_id"], ["id"]
    )
    op.create_unique_constraint("uq_cases_idempotency_hash", "cases", ["idempotency_hash"])
    op.create_index("ix_cases_abuser_profile_key", "cases", ["abuser_profile_key"])
    op.alter_column("review_escalations", "triggered_by_staff_id", nullable=True)
    op.alter_column("witness_invites", "invited_by_citizen_id", nullable=True)
    op.add_column(
        "support_entries",
        sa.Column("kind", sa.String(20), nullable=False, server_default="helpline"),
    )
    op.add_column("support_entries", sa.Column("district", sa.String(60)))
    op.create_index("ix_support_entries_district", "support_entries", ["district"])

    op.create_table(
        "report_quotas",
        sa.Column("device_key", sa.String(64), primary_key=True),
        sa.Column("day", sa.String(10), nullable=False, index=True),
        sa.Column("count", sa.Integer(), nullable=False),
    )
    op.create_table(
        "info_requests",
        _id(),
        _case(),
        _staff(),
        sa.Column("question", sa.Text(), nullable=False),
        _time("created_at"),
        _time("answered_at", True),
    )
    op.create_table(
        "case_flags",
        _id(),
        _case(),
        _staff(),
        sa.Column("kind", sa.String(40), nullable=False),
        sa.Column("reason", sa.String(500), nullable=False),
        _time("created_at"),
    )
    op.create_table(
        "training_samples",
        _id(),
        sa.Column(
            "case_id", sa.String(36), sa.ForeignKey("cases.id"), nullable=False, unique=True
        ),
        sa.Column("text_redacted", sa.Text(), nullable=False),
        sa.Column("label", sa.String(80), nullable=False),
        _time("created_at"),
    )
    op.create_table(
        "unit_response_targets",
        sa.Column("severity", sa.String(10), primary_key=True),
        sa.Column("minutes", sa.Integer(), nullable=False),
        _staff("updated_by_staff_id"),
        _time("updated_at"),
        sa.CheckConstraint(
            "minutes BETWEEN 15 AND 10080", name="ck_unit_response_targets_minutes"
        ),
    )
    op.create_table(
        "unit_escalations",
        _id(),
        _case(),
        _time("clock_started_at"),
        sa.Column("level", sa.Integer(), nullable=False),
        _time("escalated_at"),
        sa.UniqueConstraint("case_id", "clock_started_at", "level", name="uq_unit_escalation"),
    )
    op.create_table(
        "retention_policy",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("archive_after_days", sa.Integer(), nullable=False),
        _staff("updated_by_staff_id", True),
        _time("updated_at"),
    )


def downgrade() -> None:
    """Fails, without changing anything, while rows exist that the old schema cannot hold:
    volunteers, invitations made without an account, or automatic escalations."""
    for table in (
        "retention_policy",
        "unit_escalations",
        "unit_response_targets",
        "training_samples",
        "case_flags",
        "info_requests",
        "report_quotas",
    ):
        op.drop_table(table)
    op.drop_index("ix_support_entries_district", "support_entries")
    op.drop_column("support_entries", "district")
    op.drop_column("support_entries", "kind")
    op.alter_column("witness_invites", "invited_by_citizen_id", nullable=False)
    op.alter_column("review_escalations", "triggered_by_staff_id", nullable=False)
    op.drop_index("ix_cases_abuser_profile_key", "cases")
    op.drop_constraint("uq_cases_idempotency_hash", "cases", type_="unique")
    op.drop_constraint("fk_cases_merged_into_case_id", "cases", type_="foreignkey")
    for name in (
        "archived_at",
        "legal_hold",
        "external_reference",
        "resolution_code",
        "unit_clock_started_at",
        "merged_into_case_id",
        "training_consent_at",
        "idempotency_hash",
        "district",
        "abuser_profile_key",
        "abuser_profile_url",
        "incident_url",
        "platform",
        "abuse_type",
    ):
        op.drop_column("cases", name)
    op.drop_constraint("staff_users_role_check", "staff_users", type_="check")
    op.create_check_constraint("staff_users_role_check", "staff_users", f"role IN ({ROLES})")
