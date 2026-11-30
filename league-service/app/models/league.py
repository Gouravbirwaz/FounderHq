import uuid
from datetime import datetime, timezone

import sqlalchemy as sa
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship

from app.database import Base

ENTRY_STATUSES = ("draft", "submitted", "eligible", "rejected", "withdrawn")


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class LeagueSeason(Base):
    __tablename__ = "league_season"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    starts_on = Column(DateTime(timezone=True), nullable=False)
    ends_on = Column(DateTime(timezone=True), nullable=False)
    credits_per_user = Column(Integer, nullable=False, default=1000, server_default="1000")

    entries = relationship("LeagueEntry", back_populates="season", passive_deletes=True)
    wallets = relationship("CreditWallet", back_populates="season", passive_deletes=True)

    __table_args__ = (
        CheckConstraint("ends_on > starts_on", name="ck_league_season_window"),
        CheckConstraint("credits_per_user >= 0", name="ck_league_season_credits_per_user"),
    )


class LeagueEntry(Base):
    __tablename__ = "league_entry"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    season_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("league_season.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    company_id = Column(String(128), nullable=False, index=True)
    owner_user_id = Column(String(128), nullable=True, index=True)
    company_name = Column(String(255), nullable=True)
    sector = Column(String(128), nullable=True)
    founder_name = Column(String(255), nullable=True)
    profile_summary = Column(Text, nullable=True)
    incorporated = Column(Boolean, nullable=False, default=False, server_default=sa.text("false"))
    incorporation_number = Column(String(128), nullable=True)
    declarations_accepted = Column(Boolean, nullable=False, default=False, server_default=sa.text("false"))
    kyb_verified = Column(Boolean, nullable=False, default=False, server_default=sa.text("false"))
    founder_kyc_verified = Column(Boolean, nullable=False, default=False, server_default=sa.text("false"))
    dpiit_recognized = Column(Boolean, nullable=False, default=False, server_default=sa.text("false"))
    dpiit_number = Column(String(100), nullable=True)

    # Support seek & non-monetary milestone surety (Step 5+ enhancement)
    support_goal_credits = Column(Integer, nullable=False, default=1000, server_default="1000")
    support_seek_summary = Column(Text, nullable=True)
    surety_pledge = Column(Text, nullable=True)
    surety_deliverables = Column(JSON().with_variant(JSONB(), "postgresql"), nullable=True)

    # Self-declared metrics (shown with Self-declared label; always score 0)
    lakh_raised_declared = Column(Numeric(12, 2), nullable=True)
    revenue_last3m_declared = Column(Numeric(14, 2), nullable=True)
    revenue_prior3m_declared = Column(Numeric(14, 2), nullable=True)
    milestones_declared = Column(JSON().with_variant(JSONB(), "postgresql"), nullable=True)

    # Admin-verified metrics (only verified data counts toward League score)
    lakh_raised_verified = Column(Numeric(12, 2), nullable=True)
    revenue_last3m_verified = Column(Numeric(14, 2), nullable=True)
    revenue_prior3m_verified = Column(Numeric(14, 2), nullable=True)
    milestones_verified = Column(JSON().with_variant(JSONB(), "postgresql"), nullable=True)
    pitch_persona_scores = Column(JSON().with_variant(JSONB(), "postgresql"), nullable=True)
    pitch_verified = Column(Boolean, nullable=False, default=False, server_default=sa.text("false"))

    status = Column(String(32), nullable=False, default="draft", server_default="draft")
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)

    season = relationship("LeagueSeason", back_populates="entries")
    documents = relationship("VerificationDocument", back_populates="entry", cascade="all, delete-orphan")
    eligibility_checks = relationship("EligibilityCheck", back_populates="entry", cascade="all, delete-orphan")
    score_snapshots = relationship("ScoreSnapshot", back_populates="entry", cascade="all, delete-orphan")
    backings = relationship("Backing", back_populates="entry", passive_deletes=True)
    interests = relationship("EntryInterest", back_populates="entry", cascade="all, delete-orphan")

    __table_args__ = (
        UniqueConstraint("season_id", "company_id", name="uq_league_entry_season_company"),
        CheckConstraint(
            "status IN ('draft', 'submitted', 'eligible', 'rejected', 'withdrawn')",
            name="ck_league_entry_status",
        ),
    )


class VerificationDocument(Base):
    __tablename__ = "verification_document"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    entry_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("league_entry.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    type = Column(String(64), nullable=False)
    file_ref = Column(String(512), nullable=False)
    original_filename = Column(String(255), nullable=True)
    mime_type = Column(String(128), nullable=True)
    size_bytes = Column(Integer, nullable=True)
    status = Column(String(32), nullable=False, default="pending", server_default="pending")
    reviewed_by = Column(String(128), nullable=True)
    rejection_reason = Column(Text, nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)

    entry = relationship("LeagueEntry", back_populates="documents")

    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'verified', 'rejected')",
            name="ck_verification_document_status",
        ),
    )


class EligibilityCheck(Base):
    __tablename__ = "eligibility_check"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    entry_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("league_entry.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    gate = Column(String(64), nullable=False)
    passed = Column(Boolean, nullable=False, default=False, server_default=sa.text("false"))
    checked_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)

    entry = relationship("LeagueEntry", back_populates="eligibility_checks")

    __table_args__ = (
        UniqueConstraint("entry_id", "gate", name="uq_eligibility_check_entry_gate"),
    )


class ScoreSnapshot(Base):
    __tablename__ = "score_snapshot"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    entry_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("league_entry.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    formula_version = Column(Integer, nullable=False, default=1, server_default="1")
    factor_points = Column(JSON().with_variant(JSONB(), "postgresql"), nullable=False, default=dict)
    total = Column(Numeric(6, 1), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)

    entry = relationship("LeagueEntry", back_populates="score_snapshots")


class CreditWallet(Base):
    __tablename__ = "credit_wallet"

    user_id = Column(String(128), primary_key=True, nullable=False)
    season_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("league_season.id", ondelete="RESTRICT"),
        primary_key=True,
        nullable=False,
    )
    balance = Column(Integer, nullable=False)

    season = relationship("LeagueSeason", back_populates="wallets")

    __table_args__ = (
        CheckConstraint("balance >= 0", name="ck_credit_wallet_balance_non_negative"),
    )


class Backing(Base):
    __tablename__ = "backing"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(String(128), nullable=False, index=True)
    entry_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("league_entry.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    credits = Column(Integer, nullable=False)
    idempotency_key = Column(String(128), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)

    entry = relationship("LeagueEntry", back_populates="backings")

    __table_args__ = (
        CheckConstraint("credits > 0", name="ck_backing_credits_positive"),
        UniqueConstraint("user_id", "idempotency_key", name="uq_backing_user_idempotency"),
    )


class AuditLog(Base):
    __tablename__ = "audit_log"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    actor = Column(String(128), nullable=False, index=True)
    action = Column(String(128), nullable=False, index=True)
    target = Column(String(256), nullable=False, index=True)
    at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)


class ProcessedEvent(Base):
    __tablename__ = "processed_event"

    event_id = Column(String(128), primary_key=True, nullable=False)
    routing_key = Column(String(64), nullable=False)
    processed_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)


class EntryInterest(Base):
    __tablename__ = "entry_interest"

    user_id = Column(String(128), primary_key=True, nullable=False)
    entry_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("league_entry.id", ondelete="CASCADE"),
        primary_key=True,
        nullable=False,
    )
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)

    entry = relationship("LeagueEntry", back_populates="interests")
