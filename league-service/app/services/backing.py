"""Atomic credit wallet, backing execution, and leaderboard queries."""

from datetime import datetime, timezone
from decimal import Decimal
import threading
import uuid
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy import func, text, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import Settings
from app.constants import LEGAL_NOTICE
from app.models.league import (
    Backing,
    CreditWallet,
    EntryInterest,
    LeagueEntry,
    LeagueSeason,
    ScoreSnapshot,
    VerificationDocument,
)
from app.services.audit import record_audit_log
from app.services.momentum import compute_momentum_series

MAX_CREDITS_PER_USER_PER_STARTUP = 250

# In-process lock serializes SQLite write transactions cleanly alongside DB row locks in PostgreSQL
_SQLITE_TX_LOCK = threading.Lock()


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def get_or_create_wallet(db: Session, user_id: str, season: LeagueSeason) -> CreditWallet:
    wallet = (
        db.query(CreditWallet)
        .filter(
            CreditWallet.user_id == user_id,
            CreditWallet.season_id == season.id,
        )
        .first()
    )
    if wallet:
        return wallet

    wallet = CreditWallet(
        user_id=user_id,
        season_id=season.id,
        balance=int(season.credits_per_user),
    )
    db.add(wallet)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        wallet = (
            db.query(CreditWallet)
            .filter(
                CreditWallet.user_id == user_id,
                CreditWallet.season_id == season.id,
            )
            .first()
        )
    if not wallet:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Wallet unavailable.")
    db.refresh(wallet)
    return wallet


def place_backing_atomic(
    db: Session,
    user_id: str,
    entry_id: uuid.UUID,
    credits: int,
    idempotency_key: str,
) -> tuple[Backing, int, bool]:
    """Execute a final backing with row locking and atomic balance deduction.

    Returns (backing, remaining_balance, replayed_from_idempotency).
    """
    if credits <= 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Credits must be positive.")

    is_sqlite = db.bind is not None and db.bind.dialect.name == "sqlite"
    lock_ctx = _SQLITE_TX_LOCK if is_sqlite else _nullcontext()

    with lock_ctx:
        # 1. Check idempotency key first
        existing = (
            db.query(Backing)
            .filter(
                Backing.user_id == user_id,
                Backing.idempotency_key == idempotency_key,
            )
            .first()
        )
        if existing:
            wallet = (
                db.query(CreditWallet)
                .filter(CreditWallet.user_id == user_id)
                .order_by(CreditWallet.season_id)
                .first()
            )
            bal = int(wallet.balance) if wallet else 0
            return existing, bal, True

        # 2. Verify entry exists & is eligible
        entry = db.query(LeagueEntry).filter(LeagueEntry.id == entry_id).first()
        if not entry:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Startup entry not found.")
        if entry.status != "eligible":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only eligible startups can be backed.",
            )

        # 3. Founders cannot back their own company
        if entry.owner_user_id and entry.owner_user_id == user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Founders cannot back their own company.",
            )

        # 4. Season must be active
        season = db.query(LeagueSeason).filter(LeagueSeason.id == entry.season_id).first()
        now = _utcnow()
        if not season or not (_ensure_aware(season.starts_on) <= now <= _ensure_aware(season.ends_on)):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Backing is only allowed during an active season.",
            )

        # 5. Ensure wallet exists, then lock row and deduct inside single transaction
        get_or_create_wallet(db, user_id, season)
        if is_sqlite:
            db.execute(text("BEGIN IMMEDIATE"))

        wallet_query = db.query(CreditWallet).filter(
            CreditWallet.user_id == user_id,
            CreditWallet.season_id == season.id,
        )
        if not is_sqlite:
            wallet_query = wallet_query.with_for_update()
        wallet = wallet_query.first()
        if not wallet:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Credit wallet not found.")

        # Re-check idempotency inside locked transaction for concurrent identical requests
        replayed = (
            db.query(Backing)
            .filter(
                Backing.user_id == user_id,
                Backing.idempotency_key == idempotency_key,
            )
            .first()
        )
        if replayed:
            return replayed, int(wallet.balance), True

        # Enforce cumulative 250-credit limit per user per startup
        already_backed = (
            db.query(func.coalesce(func.sum(Backing.credits), 0))
            .filter(
                Backing.user_id == user_id,
                Backing.entry_id == entry.id,
            )
            .scalar()
        ) or 0
        if int(already_backed) + credits > MAX_CREDITS_PER_USER_PER_STARTUP:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Cannot exceed {MAX_CREDITS_PER_USER_PER_STARTUP} credits total "
                    "per user per startup."
                ),
            )

        # Conditional atomic deduction in DB
        res = db.execute(
            update(CreditWallet)
            .where(
                CreditWallet.user_id == user_id,
                CreditWallet.season_id == season.id,
                CreditWallet.balance >= credits,
            )
            .values(balance=CreditWallet.balance - credits)
        )
        if res.rowcount != 1:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Insufficient free credits.",
            )

        backing = Backing(
            id=uuid.uuid4(),
            user_id=user_id,
            entry_id=entry.id,
            credits=credits,
            idempotency_key=idempotency_key,
            created_at=now,
        )
        db.add(backing)
        record_audit_log(
            db,
            actor=user_id,
            action="backing.created",
            target=f"entry:{entry.id}:credits:{credits}",
        )
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            replayed_after = (
                db.query(Backing)
                .filter(
                    Backing.user_id == user_id,
                    Backing.idempotency_key == idempotency_key,
                )
                .first()
            )
            if replayed_after:
                refreshed_wallet = (
                    db.query(CreditWallet)
                    .filter(
                        CreditWallet.user_id == user_id,
                        CreditWallet.season_id == season.id,
                    )
                    .first()
                )
                return replayed_after, int(refreshed_wallet.balance) if refreshed_wallet else 0, True
            raise

        db.refresh(backing)
        updated_wallet = (
            db.query(CreditWallet)
            .filter(
                CreditWallet.user_id == user_id,
                CreditWallet.season_id == season.id,
            )
            .first()
        )
        return backing, int(updated_wallet.balance) if updated_wallet else 0, False


class _nullcontext:
    def __enter__(self):
        return None

    def __exit__(self, *_args):
        return False


def _latest_snapshot(db: Session, entry_id: uuid.UUID) -> Optional[ScoreSnapshot]:
    return (
        db.query(ScoreSnapshot)
        .filter(ScoreSnapshot.entry_id == entry_id)
        .order_by(ScoreSnapshot.created_at.desc())
        .first()
    )


def build_leaderboard(
    db: Session,
    season_id: uuid.UUID,
    settings: Settings,
    viewer_role: str = "founder",
) -> list[dict]:
    """Return eligible entries ranked by latest League score DESC, earliest entry ASC."""
    eligible_entries = (
        db.query(LeagueEntry)
        .filter(
            LeagueEntry.season_id == season_id,
            LeagueEntry.status == "eligible",
        )
        .all()
    )

    can_see_funding = bool(settings.league_show_funding or viewer_role == "admin")
    items: list[tuple[float, datetime, dict]] = []

    for entry in eligible_entries:
        snap = _latest_snapshot(db, entry.id)
        total_score = float(snap.total) if snap else 0.0
        entry_backings = db.query(Backing).filter(Backing.entry_id == entry.id).all()
        entry_interests = db.query(EntryInterest).filter(EntryInterest.entry_id == entry.id).all()
        momentum = compute_momentum_series(entry, entry_backings, entry_interests, window="7D")

        created_at_aware = _ensure_aware(entry.created_at) if entry.created_at else _utcnow()
        row = {
            "entry_id": str(entry.id),
            "season_id": str(entry.season_id),
            "company_id": entry.company_id,
            "company_name": entry.company_name,
            "sector": entry.sector,
            "owner_user_id": entry.owner_user_id,
            "dpiit_recognized": bool(entry.dpiit_recognized),
            "league_score": round(total_score, 1),
            "backer_count": int(momentum["backer_count"]),
            "total_credits_backed": int(momentum["total_credits_backed"]),
            "support_goal_credits": int(momentum["support_goal_credits"]),
            "goal_completion_pct": float(momentum["goal_completion_pct"]),
            "interest_count": int(momentum["interest_count"]),
            "momentum_index": float(momentum["momentum_index"]),
            "momentum_delta_pct": float(momentum["momentum_delta_pct"]),
            "momentum_spark": [pt["momentum"] for pt in momentum["history"][-8:]],
            "surety_pledge": entry.surety_pledge,
            "created_at": created_at_aware.isoformat(),
        }
        if can_see_funding:
            row["factor_points"] = snap.factor_points if snap else None
            row["lakh_raised"] = (
                float(entry.lakh_raised_verified)
                if entry.lakh_raised_verified is not None
                else None
            )

        items.append((total_score, created_at_aware, row))

    # Rank by highest score descending, then earliest created_at ascending
    items.sort(key=lambda tup: (-tup[0], tup[1]))

    ranked = []
    for idx, (_score, _ts, row) in enumerate(items, start=1):
        row["rank"] = idx
        ranked.append(row)
    return ranked


def build_startup_public_profile(
    db: Session,
    entry_id: uuid.UUID,
    settings: Settings,
    viewer_id: Optional[str] = None,
    viewer_role: str = "founder",
    window: str = "7D",
) -> dict:
    """Return public startup profile with explicit Verified vs Self-declared labels and Momentum curve."""
    entry = db.query(LeagueEntry).filter(LeagueEntry.id == entry_id).first()
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Startup entry not found.")

    is_owner_or_admin = viewer_role == "admin" or (viewer_id is not None and entry.owner_user_id == viewer_id)
    if entry.status != "eligible" and not is_owner_or_admin:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Startup entry not available.")

    snap = _latest_snapshot(db, entry.id)
    total_score = round(float(snap.total), 1) if snap else 0.0
    entry_backings = db.query(Backing).filter(Backing.entry_id == entry.id).all()
    entry_interests = db.query(EntryInterest).filter(EntryInterest.entry_id == entry.id).all()
    momentum = compute_momentum_series(entry, entry_backings, entry_interests, window=window)

    user_backed_credits = 0
    user_interested = False
    if viewer_id:
        user_backed_credits = sum(int(b.credits) for b in entry_backings if b.user_id == viewer_id)
        user_interested = any(i.user_id == viewer_id for i in entry_interests)

    docs = db.query(VerificationDocument).filter(VerificationDocument.entry_id == entry.id).all()
    verified_doc_types = sorted({d.type for d in docs if d.status == "verified"})

    can_see_funding = bool(settings.league_show_funding or viewer_role == "admin" or is_owner_or_admin)

    claims = [
        {
            "key": "company_incorporation",
            "label": "Incorporation & Business Registry",
            "verification_label": "Verified" if (entry.incorporated and entry.kyb_verified) else "Self-declared",
        },
        {
            "key": "founder_identity",
            "label": "Founder Identity Check",
            "verification_label": "Verified" if entry.founder_kyc_verified else "Self-declared",
        },
        {
            "key": "traction_milestones",
            "label": "Traction Milestones",
            "verification_label": "Verified" if entry.milestones_verified else "Self-declared",
            "value": (
                entry.milestones_verified
                if entry.milestones_verified
                else (entry.milestones_declared or [])
            ),
        },
        {
            "key": "pitch_evaluation",
            "label": "VC Pitch Griller Assessment",
            "verification_label": "Verified" if entry.pitch_verified else "Self-declared",
        },
    ]

    if can_see_funding:
        claims.append(
            {
                "key": "funding_traction",
                "label": "Capital Raised (Lakh)",
                "verification_label": "Verified" if entry.lakh_raised_verified is not None else "Self-declared",
                "value": (
                    float(entry.lakh_raised_verified)
                    if entry.lakh_raised_verified is not None
                    else (float(entry.lakh_raised_declared) if entry.lakh_raised_declared is not None else None)
                ),
            }
        )

    profile = {
        "entry_id": str(entry.id),
        "season_id": str(entry.season_id),
        "company_id": entry.company_id,
        "company_name": entry.company_name,
        "sector": entry.sector,
        "founder_name": entry.founder_name,
        "profile_summary": entry.profile_summary,
        "status": entry.status,
        "dpiit_recognized": bool(entry.dpiit_recognized),
        "dpiit_number": entry.dpiit_number if entry.dpiit_recognized else None,
        "league_score": total_score,
        "backer_count": int(momentum["backer_count"]),
        "total_credits_backed": int(momentum["total_credits_backed"]),
        "support_goal_credits": int(momentum["support_goal_credits"]),
        "goal_completion_pct": float(momentum["goal_completion_pct"]),
        "support_seek_summary": entry.support_seek_summary,
        "surety_pledge": entry.surety_pledge,
        "surety_deliverables": entry.surety_deliverables or [],
        "interest_count": int(momentum["interest_count"]),
        "user_interested": user_interested,
        "momentum_index": float(momentum["momentum_index"]),
        "momentum_delta_pct": float(momentum["momentum_delta_pct"]),
        "momentum_history": momentum["history"],
        "recent_support_feed": momentum["recent_support_feed"],
        "user_backed_credits": int(user_backed_credits),
        "max_credits_per_startup": MAX_CREDITS_PER_USER_PER_STARTUP,
        "is_own_company": bool(viewer_id and entry.owner_user_id == viewer_id),
        "verified_document_types": verified_doc_types,
        "claims": claims,
        "notice": LEGAL_NOTICE,
    }
    if can_see_funding:
        profile["factor_points"] = snap.factor_points if snap else None

    return profile


def toggle_entry_interest(db: Session, user_id: str, entry_id: uuid.UUID) -> dict:
    """Toggle community interest signal on an eligible startup."""
    entry = db.query(LeagueEntry).filter(LeagueEntry.id == entry_id).first()
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Startup entry not found.")
    if entry.status != "eligible":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only eligible startups can receive interest signals.",
        )

    existing = (
        db.query(EntryInterest)
        .filter(EntryInterest.user_id == user_id, EntryInterest.entry_id == entry.id)
        .first()
    )
    if existing:
        db.delete(existing)
        interested = False
        action = "interest.removed"
    else:
        db.add(EntryInterest(user_id=user_id, entry_id=entry.id, created_at=_utcnow()))
        interested = True
        action = "interest.added"

    record_audit_log(db, actor=user_id, action=action, target=f"entry:{entry.id}")
    db.commit()

    entry_backings = db.query(Backing).filter(Backing.entry_id == entry.id).all()
    entry_interests = db.query(EntryInterest).filter(EntryInterest.entry_id == entry.id).all()
    momentum = compute_momentum_series(entry, entry_backings, entry_interests, window="7D")

    return {
        "entry_id": str(entry.id),
        "interested": interested,
        "interest_count": int(momentum["interest_count"]),
        "momentum_index": float(momentum["momentum_index"]),
        "momentum_delta_pct": float(momentum["momentum_delta_pct"]),
    }
