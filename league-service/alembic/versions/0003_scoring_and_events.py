"""Add scoring metric columns and processed_event table for Step 3.

Revision ID: 0003_scoring_and_events
Revises: 0002_entry_verification_fields
Create Date: 2026-11-29 00:12:00
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0003_scoring_and_events"
down_revision = "0002_entry_verification_fields"
branch_labels = None
depends_on = None


def upgrade() -> None:
    json_type = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")

    op.add_column("league_entry", sa.Column("lakh_raised_declared", sa.Numeric(12, 2), nullable=True))
    op.add_column("league_entry", sa.Column("revenue_last3m_declared", sa.Numeric(14, 2), nullable=True))
    op.add_column("league_entry", sa.Column("revenue_prior3m_declared", sa.Numeric(14, 2), nullable=True))
    op.add_column("league_entry", sa.Column("milestones_declared", json_type, nullable=True))

    op.add_column("league_entry", sa.Column("lakh_raised_verified", sa.Numeric(12, 2), nullable=True))
    op.add_column("league_entry", sa.Column("revenue_last3m_verified", sa.Numeric(14, 2), nullable=True))
    op.add_column("league_entry", sa.Column("revenue_prior3m_verified", sa.Numeric(14, 2), nullable=True))
    op.add_column("league_entry", sa.Column("milestones_verified", json_type, nullable=True))
    op.add_column("league_entry", sa.Column("pitch_persona_scores", json_type, nullable=True))
    op.add_column(
        "league_entry",
        sa.Column("pitch_verified", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )

    op.create_table(
        "processed_event",
        sa.Column("event_id", sa.String(length=128), primary_key=True, nullable=False),
        sa.Column("routing_key", sa.String(length=64), nullable=False),
        sa.Column("processed_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("processed_event")

    op.drop_column("league_entry", "pitch_verified")
    op.drop_column("league_entry", "pitch_persona_scores")
    op.drop_column("league_entry", "milestones_verified")
    op.drop_column("league_entry", "revenue_prior3m_verified")
    op.drop_column("league_entry", "revenue_last3m_verified")
    op.drop_column("league_entry", "lakh_raised_verified")

    op.drop_column("league_entry", "milestones_declared")
    op.drop_column("league_entry", "revenue_prior3m_declared")
    op.drop_column("league_entry", "revenue_last3m_declared")
    op.drop_column("league_entry", "lakh_raised_declared")
