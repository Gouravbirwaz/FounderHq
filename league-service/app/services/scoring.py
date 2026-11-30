"""Versioned Startup League scoring engine.

Only verified data counts; missing or self-declared metrics always score 0.
Backings never affect the score.
"""

from dataclasses import dataclass
from datetime import datetime, timezone
from decimal import Decimal
import math
from typing import Iterable, Optional
import uuid

from sqlalchemy.orm import Session

from app.config import Settings
from app.models.league import LeagueEntry, LeagueSeason, ScoreSnapshot, VerificationDocument
from app.queue.publisher import publish_league_event

CURRENT_FORMULA_VERSION = 1

VALID_TRACTION_MILESTONES = (
    "live_product",
    "100_active_users",
    "first_paying_customer",
    "signed_pilot",
)

FACTOR_WEIGHTS = {
    "funding": 25.0,
    "revenue_growth": 30.0,
    "traction": 20.0,
    "compliance": 15.0,
    "pitch": 10.0,
}


@dataclass(frozen=True)
class VerifiedScoreInput:
    lakh_raised: Optional[float] = None
    revenue_last3m: Optional[float] = None
    revenue_prior3m: Optional[float] = None
    verified_milestones: tuple[str, ...] = ()
    verified_required_docs: int = 0
    required_doc_count: int = 5
    pitch_persona_scores: Optional[tuple[float, ...]] = None
    pitch_verified: bool = True


@dataclass(frozen=True)
class ScoreResult:
    formula_version: int
    factor_points: dict[str, float]
    total: float


def _clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, value))


def _normalize_pitch_value(raw: float) -> float:
    val = float(raw)
    if val > 1.0:
        val = val / 100.0
    return _clamp(val, 0.0, 1.0)


def compute_league_score(
    data: VerifiedScoreInput,
    formula_version: int = CURRENT_FORMULA_VERSION,
) -> ScoreResult:
    """Compute a startup's League score purely from verified metrics.

    Individual factor contributions are kept unrounded until summed;
    only the total is rounded to 1 decimal place.
    """
    if formula_version != 1:
        raise ValueError(f"Unsupported formula_version: {formula_version}")

    # 1. Funding (25 pts): min(1, log10(1 + lakh_raised) / log10(501))
    if data.lakh_raised is not None and data.lakh_raised > 0:
        funding_unit = min(1.0, math.log10(1.0 + float(data.lakh_raised)) / math.log10(501.0))
    else:
        funding_unit = 0.0
    funding_pts = FACTOR_WEIGHTS["funding"] * funding_unit

    # 2. Revenue growth (30 pts): clamp((last3m - prior3m) / prior3m, 0, 1); 0 if prior3m <= 0
    if (
        data.revenue_last3m is not None
        and data.revenue_prior3m is not None
        and float(data.revenue_prior3m) > 0.0
    ):
        growth_ratio = (float(data.revenue_last3m) - float(data.revenue_prior3m)) / float(data.revenue_prior3m)
        growth_unit = _clamp(growth_ratio, 0.0, 1.0)
    else:
        growth_unit = 0.0
    revenue_growth_pts = FACTOR_WEIGHTS["revenue_growth"] * growth_unit

    # 3. Traction (20 pts): 0.25 per valid verified milestone
    unique_valid = {m for m in (data.verified_milestones or ()) if m in VALID_TRACTION_MILESTONES}
    traction_unit = _clamp(0.25 * len(unique_valid), 0.0, 1.0)
    traction_pts = FACTOR_WEIGHTS["traction"] * traction_unit

    # 4. Compliance (15 pts): verified required documents / required documents
    if data.required_doc_count > 0 and data.verified_required_docs > 0:
        compliance_unit = _clamp(data.verified_required_docs / float(data.required_doc_count), 0.0, 1.0)
    else:
        compliance_unit = 0.0
    compliance_pts = FACTOR_WEIGHTS["compliance"] * compliance_unit

    # 5. Pitch (10 pts): VCPitchGriller final conviction averaged over 3 personas, scaled 0..1
    scores = list(data.pitch_persona_scores or ())
    if data.pitch_verified and len(scores) == 3:
        pitch_unit = sum(_normalize_pitch_value(s) for s in scores) / 3.0
    else:
        pitch_unit = 0.0
    pitch_pts = FACTOR_WEIGHTS["pitch"] * pitch_unit

    factor_points = {
        "funding": funding_pts,
        "revenue_growth": revenue_growth_pts,
        "traction": traction_pts,
        "compliance": compliance_pts,
        "pitch": pitch_pts,
    }
    total = round(sum(factor_points.values()), 1)

    return ScoreResult(
        formula_version=1,
        factor_points=factor_points,
        total=total,
    )


def build_verified_input_from_entry(
    db: Session,
    entry: LeagueEntry,
    settings: Settings,
) -> VerifiedScoreInput:
    """Assemble strictly verified inputs for an entry; missing/self-declared fields become None/0."""
    now = datetime.now(timezone.utc)
    docs = (
        db.query(VerificationDocument)
        .filter(VerificationDocument.entry_id == entry.id)
        .all()
    )

    def _sort_key(doc: VerificationDocument) -> datetime:
        ts = doc.created_at or now
        return ts if ts.tzinfo is not None else ts.replace(tzinfo=timezone.utc)

    latest_by_type: dict[str, VerificationDocument] = {}
    for doc in sorted(docs, key=_sort_key):
        latest_by_type[doc.type] = doc

    verified_required = sum(
        1
        for req_type in settings.required_document_types
        if latest_by_type.get(req_type) and latest_by_type[req_type].status == "verified"
    )

    return VerifiedScoreInput(
        lakh_raised=float(entry.lakh_raised_verified) if entry.lakh_raised_verified is not None else None,
        revenue_last3m=float(entry.revenue_last3m_verified) if entry.revenue_last3m_verified is not None else None,
        revenue_prior3m=float(entry.revenue_prior3m_verified) if entry.revenue_prior3m_verified is not None else None,
        verified_milestones=tuple(entry.milestones_verified or ()),
        verified_required_docs=verified_required,
        required_doc_count=len(settings.required_document_types),
        pitch_persona_scores=tuple(float(x) for x in (entry.pitch_persona_scores or ())),
        pitch_verified=bool(entry.pitch_verified),
    )


def recompute_entry_score(
    db: Session,
    entry_id: uuid.UUID,
    settings: Settings,
    reason: str = "manual",
) -> Optional[ScoreSnapshot]:
    """Compute a new immutable ScoreSnapshot and publish score.updated."""
    entry = db.query(LeagueEntry).filter(LeagueEntry.id == entry_id).first()
    if not entry or entry.status == "withdrawn":
        return None

    verified_input = build_verified_input_from_entry(db, entry, settings)
    result = compute_league_score(verified_input, formula_version=CURRENT_FORMULA_VERSION)

    snapshot = ScoreSnapshot(
        id=uuid.uuid4(),
        entry_id=entry.id,
        formula_version=result.formula_version,
        factor_points=result.factor_points,
        total=Decimal(f"{result.total:.1f}"),
        created_at=datetime.now(timezone.utc),
    )
    db.add(snapshot)
    db.commit()
    db.refresh(snapshot)

    publish_league_event(
        "score.updated",
        {
            "entry_id": str(entry.id),
            "company_id": entry.company_id,
            "formula_version": snapshot.formula_version,
            "total": float(snapshot.total),
            "reason": reason,
        },
    )
    return snapshot


def recompute_monthly_scores(db: Session, settings: Settings) -> list[ScoreSnapshot]:
    """Recompute scores for all eligible entries across active seasons."""
    now = datetime.now(timezone.utc)
    active_season_ids = [
        s.id
        for s in db.query(LeagueSeason).all()
        if (s.starts_on if s.starts_on.tzinfo else s.starts_on.replace(tzinfo=timezone.utc))
        <= now
        <= (s.ends_on if s.ends_on.tzinfo else s.ends_on.replace(tzinfo=timezone.utc))
    ]
    if not active_season_ids:
        return []

    eligible_entries = (
        db.query(LeagueEntry)
        .filter(
            LeagueEntry.season_id.in_(active_season_ids),
            LeagueEntry.status == "eligible",
        )
        .all()
    )

    snapshots: list[ScoreSnapshot] = []
    for entry in eligible_entries:
        snap = recompute_entry_score(db, entry.id, settings, reason="monthly_recompute")
        if snap is not None:
            snapshots.append(snap)
    return snapshots
