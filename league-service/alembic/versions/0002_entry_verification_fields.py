"""Add entry profile, compliance, and document metadata fields for Step 2.

Revision ID: 0002_entry_verification_fields
Revises: 0001_initial_league_schema
Create Date: 2026-11-29 00:08:00
"""

from alembic import op
import sqlalchemy as sa

revision = "0002_entry_verification_fields"
down_revision = "0001_initial_league_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("league_entry", sa.Column("sector", sa.String(length=128), nullable=True))
    op.add_column("league_entry", sa.Column("founder_name", sa.String(length=255), nullable=True))
    op.add_column("league_entry", sa.Column("profile_summary", sa.Text(), nullable=True))
    op.add_column(
        "league_entry",
        sa.Column("incorporated", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column("league_entry", sa.Column("incorporation_number", sa.String(length=128), nullable=True))
    op.add_column(
        "league_entry",
        sa.Column("declarations_accepted", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "league_entry",
        sa.Column("kyb_verified", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "league_entry",
        sa.Column("founder_kyc_verified", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )

    op.add_column("verification_document", sa.Column("original_filename", sa.String(length=255), nullable=True))
    op.add_column("verification_document", sa.Column("mime_type", sa.String(length=128), nullable=True))
    op.add_column("verification_document", sa.Column("size_bytes", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column("verification_document", "size_bytes")
    op.drop_column("verification_document", "mime_type")
    op.drop_column("verification_document", "original_filename")

    op.drop_column("league_entry", "founder_kyc_verified")
    op.drop_column("league_entry", "kyb_verified")
    op.drop_column("league_entry", "declarations_accepted")
    op.drop_column("league_entry", "incorporation_number")
    op.drop_column("league_entry", "incorporated")
    op.drop_column("league_entry", "profile_summary")
    op.drop_column("league_entry", "founder_name")
    op.drop_column("league_entry", "sector")
