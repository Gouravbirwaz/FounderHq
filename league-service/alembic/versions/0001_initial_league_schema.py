"""Initial Startup League schema.

Revision ID: 0001_initial_league_schema
Revises:
Create Date: 2026-11-28 23:05:00
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0001_initial_league_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "league_season",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("starts_on", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_on", sa.DateTime(timezone=True), nullable=False),
        sa.Column("credits_per_user", sa.Integer(), server_default="1000", nullable=False),
        sa.CheckConstraint("ends_on > starts_on", name="ck_league_season_window"),
        sa.CheckConstraint("credits_per_user >= 0", name="ck_league_season_credits_per_user"),
    )

    op.create_table(
        "league_entry",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("season_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("company_id", sa.String(length=128), nullable=False),
        sa.Column("owner_user_id", sa.String(length=128), nullable=True),
        sa.Column("company_name", sa.String(length=255), nullable=True),
        sa.Column("dpiit_recognized", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("dpiit_number", sa.String(length=100), nullable=True),
        sa.Column("status", sa.String(length=32), server_default="draft", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["season_id"], ["league_season.id"], ondelete="RESTRICT"),
        sa.UniqueConstraint("season_id", "company_id", name="uq_league_entry_season_company"),
        sa.CheckConstraint(
            "status IN ('draft', 'submitted', 'eligible', 'rejected', 'withdrawn')",
            name="ck_league_entry_status",
        ),
    )
    op.create_index("ix_league_entry_season_id", "league_entry", ["season_id"])
    op.create_index("ix_league_entry_company_id", "league_entry", ["company_id"])
    op.create_index("ix_league_entry_owner_user_id", "league_entry", ["owner_user_id"])

    op.create_table(
        "verification_document",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("entry_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("type", sa.String(length=64), nullable=False),
        sa.Column("file_ref", sa.String(length=512), nullable=False),
        sa.Column("status", sa.String(length=32), server_default="pending", nullable=False),
        sa.Column("reviewed_by", sa.String(length=128), nullable=True),
        sa.Column("rejection_reason", sa.Text(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["entry_id"], ["league_entry.id"], ondelete="CASCADE"),
        sa.CheckConstraint(
            "status IN ('pending', 'verified', 'rejected')",
            name="ck_verification_document_status",
        ),
    )
    op.create_index("ix_verification_document_entry_id", "verification_document", ["entry_id"])

    op.create_table(
        "eligibility_check",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("entry_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("gate", sa.String(length=64), nullable=False),
        sa.Column("passed", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("checked_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["entry_id"], ["league_entry.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("entry_id", "gate", name="uq_eligibility_check_entry_gate"),
    )
    op.create_index("ix_eligibility_check_entry_id", "eligibility_check", ["entry_id"])

    op.create_table(
        "score_snapshot",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("entry_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("formula_version", sa.Integer(), server_default="1", nullable=False),
        sa.Column(
            "factor_points",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("total", sa.Numeric(6, 1), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["entry_id"], ["league_entry.id"], ondelete="CASCADE"),
    )
    op.create_index("ix_score_snapshot_entry_id", "score_snapshot", ["entry_id"])

    op.create_table(
        "credit_wallet",
        sa.Column("user_id", sa.String(length=128), nullable=False),
        sa.Column("season_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("balance", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["season_id"], ["league_season.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("user_id", "season_id", name="pk_credit_wallet"),
        sa.CheckConstraint("balance >= 0", name="ck_credit_wallet_balance_non_negative"),
    )

    op.create_table(
        "backing",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("user_id", sa.String(length=128), nullable=False),
        sa.Column("entry_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("credits", sa.Integer(), nullable=False),
        sa.Column("idempotency_key", sa.String(length=128), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["entry_id"], ["league_entry.id"], ondelete="RESTRICT"),
        sa.CheckConstraint("credits > 0", name="ck_backing_credits_positive"),
        sa.UniqueConstraint("user_id", "idempotency_key", name="uq_backing_user_idempotency"),
    )
    op.create_index("ix_backing_user_id", "backing", ["user_id"])
    op.create_index("ix_backing_entry_id", "backing", ["entry_id"])

    op.create_table(
        "audit_log",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("actor", sa.String(length=128), nullable=False),
        sa.Column("action", sa.String(length=128), nullable=False),
        sa.Column("target", sa.String(length=256), nullable=False),
        sa.Column("at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_audit_log_actor", "audit_log", ["actor"])
    op.create_index("ix_audit_log_action", "audit_log", ["action"])
    op.create_index("ix_audit_log_target", "audit_log", ["target"])


def downgrade() -> None:
    op.drop_index("ix_audit_log_target", table_name="audit_log")
    op.drop_index("ix_audit_log_action", table_name="audit_log")
    op.drop_index("ix_audit_log_actor", table_name="audit_log")
    op.drop_table("audit_log")

    op.drop_index("ix_backing_entry_id", table_name="backing")
    op.drop_index("ix_backing_user_id", table_name="backing")
    op.drop_table("backing")

    op.drop_table("credit_wallet")

    op.drop_index("ix_score_snapshot_entry_id", table_name="score_snapshot")
    op.drop_table("score_snapshot")

    op.drop_index("ix_eligibility_check_entry_id", table_name="eligibility_check")
    op.drop_table("eligibility_check")

    op.drop_index("ix_verification_document_entry_id", table_name="verification_document")
    op.drop_table("verification_document")

    op.drop_index("ix_league_entry_owner_user_id", table_name="league_entry")
    op.drop_index("ix_league_entry_company_id", table_name="league_entry")
    op.drop_index("ix_league_entry_season_id", table_name="league_entry")
    op.drop_table("league_entry")

    op.drop_table("league_season")
