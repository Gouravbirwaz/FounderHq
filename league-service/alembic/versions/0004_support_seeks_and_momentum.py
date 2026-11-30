"""Add support seek, non-monetary surety, and entry_interest tables.

Revision ID: 0004_support_seeks_and_momentum
Revises: 0003_scoring_and_events
Create Date: 2026-11-29 12:18:00
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0004_support_seeks_and_momentum"
down_revision = "0003_scoring_and_events"
branch_labels = None
depends_on = None


def upgrade() -> None:
    json_type = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")

    op.add_column(
        "league_entry",
        sa.Column("support_goal_credits", sa.Integer(), server_default="1000", nullable=False),
    )
    op.add_column("league_entry", sa.Column("support_seek_summary", sa.Text(), nullable=True))
    op.add_column("league_entry", sa.Column("surety_pledge", sa.Text(), nullable=True))
    op.add_column("league_entry", sa.Column("surety_deliverables", json_type, nullable=True))

    op.create_table(
        "entry_interest",
        sa.Column("user_id", sa.String(length=128), nullable=False),
        sa.Column("entry_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["entry_id"], ["league_entry.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "entry_id", name="pk_entry_interest"),
    )


def downgrade() -> None:
    op.drop_table("entry_interest")

    op.drop_column("league_entry", "surety_deliverables")
    op.drop_column("league_entry", "surety_pledge")
    op.drop_column("league_entry", "support_seek_summary")
    op.drop_column("league_entry", "support_goal_credits")
