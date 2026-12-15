from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Literal, Optional
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import AuthUser, get_current_user, require_league_enabled, require_roles
from app.config import get_settings
from app.constants import LEGAL_NOTICE
from app.database import get_db, get_read_db
from app.models.league import (
    Backing,
    EligibilityCheck,
    LeagueEntry,
    LeagueSeason,
    ScoreSnapshot,
    VerificationDocument,
)
from app.queue.publisher import publish_league_event
from app.services.audit import record_audit_log
from app.services.backing import (
    MAX_CREDITS_PER_USER_PER_STARTUP,
    build_leaderboard,
    build_startup_public_profile,
    get_or_create_wallet,
    place_backing_atomic,
    toggle_entry_interest,
)
from app.services.doc_storage import read_decrypted_document, save_encrypted_document
from app.services.eligibility import evaluate_entry_eligibility
from app.services.scoring import (
    VALID_TRACTION_MILESTONES,
    recompute_entry_score,
    recompute_monthly_scores,
)

router = APIRouter(dependencies=[Depends(require_league_enabled)])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def get_active_season(db: Session, season_id: Optional[uuid.UUID] = None) -> LeagueSeason:
    now = _utcnow()
    if season_id is not None:
        season = db.query(LeagueSeason).filter(LeagueSeason.id == season_id).first()
        if not season:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="League season not found.")
        return season

    seasons = db.query(LeagueSeason).order_by(LeagueSeason.starts_on.desc()).all()
    for s in seasons:
        if _ensure_aware(s.starts_on) <= now <= _ensure_aware(s.ends_on):
            return s
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="No active Startup League season.",
    )


def _assert_entry_owner_or_admin(entry: LeagueEntry, user: AuthUser) -> None:
    if user.role == "admin":
        return
    if entry.owner_user_id and entry.owner_user_id == user.id:
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Access restricted to the startup owner or reviewers.",
    )


def _serialize_entry(db: Session, entry: LeagueEntry, include_documents: bool = True) -> dict:
    checks = (
        db.query(EligibilityCheck)
        .filter(EligibilityCheck.entry_id == entry.id)
        .all()
    )
    snap = (
        db.query(ScoreSnapshot)
        .filter(ScoreSnapshot.entry_id == entry.id)
        .order_by(ScoreSnapshot.created_at.desc())
        .first()
    )
    docs_payload = []
    if include_documents:
        docs = (
            db.query(VerificationDocument)
            .filter(VerificationDocument.entry_id == entry.id)
            .order_by(VerificationDocument.created_at.desc())
            .all()
        )
        docs_payload = [
            {
                "id": str(d.id),
                "type": d.type,
                "status": d.status,
                "reviewed_by": d.reviewed_by,
                "rejection_reason": d.rejection_reason,
                "original_filename": d.original_filename,
                "mime_type": d.mime_type,
                "size_bytes": d.size_bytes,
                "created_at": d.created_at.isoformat() if d.created_at else None,
            }
            for d in docs
        ]

    return {
        "id": str(entry.id),
        "season_id": str(entry.season_id),
        "company_id": entry.company_id,
        "owner_user_id": entry.owner_user_id,
        "company_name": entry.company_name,
        "sector": entry.sector,
        "founder_name": entry.founder_name,
        "profile_summary": entry.profile_summary,
        "incorporated": bool(entry.incorporated),
        "incorporation_number": entry.incorporation_number,
        "declarations_accepted": bool(entry.declarations_accepted),
        "kyb_verified": bool(entry.kyb_verified),
        "founder_kyc_verified": bool(entry.founder_kyc_verified),
        "dpiit_recognized": bool(entry.dpiit_recognized),
        "dpiit_number": entry.dpiit_number,
        "support_goal_credits": int(entry.support_goal_credits or 1000),
        "support_seek_summary": entry.support_seek_summary,
        "surety_pledge": entry.surety_pledge,
        "surety_deliverables": entry.surety_deliverables or [],
        "lakh_raised_declared": float(entry.lakh_raised_declared) if entry.lakh_raised_declared is not None else None,
        "milestones_declared": entry.milestones_declared or [],
        "milestones_verified": entry.milestones_verified or [],
        "league_score": round(float(snap.total), 1) if snap else 0.0,
        "status": entry.status,
        "eligibility_gates": {c.gate: bool(c.passed) for c in checks},
        "documents": docs_payload,
        "notice": LEGAL_NOTICE,
        "created_at": entry.created_at.isoformat() if entry.created_at else None,
    }


class SeasonCreateRequest(BaseModel):
    starts_on: Optional[datetime] = None
    ends_on: Optional[datetime] = None
    credits_per_user: int = Field(default=1000, ge=0)


class EntryUpsertRequest(BaseModel):
    season_id: Optional[uuid.UUID] = None
    company_id: str = Field(min_length=1, max_length=128)
    company_name: str = Field(min_length=1, max_length=255)
    sector: str = Field(default="", max_length=128)
    founder_name: str = Field(default="", max_length=255)
    profile_summary: str = Field(default="", max_length=4000)
    incorporated: bool = False
    incorporation_number: Optional[str] = Field(default=None, max_length=128)
    declarations_accepted: bool = False
    dpiit_recognized: bool = False
    dpiit_number: Optional[str] = Field(default=None, max_length=100)
    support_goal_credits: Optional[int] = Field(default=1000, ge=100, le=100000)
    support_seek_summary: Optional[str] = Field(default=None, max_length=2000)
    surety_pledge: Optional[str] = Field(default=None, max_length=2000)
    surety_deliverables: list[dict] = Field(default_factory=list)
    lakh_raised_declared: Optional[float] = Field(default=None, ge=0)
    revenue_last3m_declared: Optional[float] = Field(default=None, ge=0)
    revenue_prior3m_declared: Optional[float] = Field(default=None, ge=0)
    milestones_declared: list[str] = Field(default_factory=list)
    submit: bool = False
    withdraw: bool = False


class DocumentReviewRequest(BaseModel):
    status: Literal["verified", "rejected"]
    rejection_reason: Optional[str] = Field(default=None, max_length=1000)
    kyb_passed: Optional[bool] = None
    founder_kyc_passed: Optional[bool] = None


class VerifyMetricsRequest(BaseModel):
    incorporated: Optional[bool] = None
    kyb_passed: Optional[bool] = None
    founder_kyc_passed: Optional[bool] = None
    lakh_raised_verified: Optional[float] = Field(default=None, ge=0)
    revenue_last3m_verified: Optional[float] = Field(default=None, ge=0)
    revenue_prior3m_verified: Optional[float] = Field(default=None, ge=0)
    milestones_verified: Optional[list[str]] = None
    pitch_persona_scores: Optional[list[float]] = None
    pitch_verified: Optional[bool] = None


class BackingCreateRequest(BaseModel):
    entry_id: uuid.UUID
    credits: int = Field(gt=0)
    idempotency_key: str = Field(min_length=4, max_length=128)


@router.get("/league/config")
def read_league_config(db: Session = Depends(get_read_db)):
    settings = get_settings()
    active_season = None
    try:
        s = get_active_season(db)
        active_season = {
            "id": str(s.id),
            "starts_on": _ensure_aware(s.starts_on).isoformat(),
            "ends_on": _ensure_aware(s.ends_on).isoformat(),
            "credits_per_user": s.credits_per_user,
        }
    except HTTPException:
        active_season = None

    return {
        "league_enabled": settings.league_enabled,
        "league_show_funding": settings.league_show_funding,
        "required_document_types": list(settings.required_document_types),
        "valid_milestones": list(VALID_TRACTION_MILESTONES),
        "max_document_size_bytes": settings.max_document_size_bytes,
        "allowed_document_mime_types": list(settings.allowed_document_mime_types),
        "active_season": active_season,
        "notice": LEGAL_NOTICE,
    }


@router.post("/admin/league/seasons", status_code=status.HTTP_201_CREATED)
def create_season(
    body: SeasonCreateRequest,
    user: AuthUser = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    now = _utcnow()
    starts = _ensure_aware(body.starts_on) if body.starts_on else now
    ends = _ensure_aware(body.ends_on) if body.ends_on else starts + timedelta(days=90)
    if ends <= starts:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Season end date must be after start date.",
        )

    season = LeagueSeason(
        id=uuid.uuid4(),
        starts_on=starts,
        ends_on=ends,
        credits_per_user=body.credits_per_user,
    )
    db.add(season)
    record_audit_log(db, actor=user.id, action="season.created", target=f"season:{season.id}")
    db.commit()
    return {
        "id": str(season.id),
        "starts_on": starts.isoformat(),
        "ends_on": ends.isoformat(),
        "credits_per_user": season.credits_per_user,
    }


@router.get("/league/my-entries")
def list_my_entries(
    user: AuthUser = Depends(get_current_user),
    db: Session = Depends(get_read_db),
):
    entries = (
        db.query(LeagueEntry)
        .filter(LeagueEntry.owner_user_id == user.id)
        .order_by(LeagueEntry.created_at.desc())
        .all()
    )
    return [_serialize_entry(db, e) for e in entries]


@router.post("/league/entries")
def create_or_update_entry(
    body: EntryUpsertRequest,
    user: AuthUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    season = get_active_season(db, body.season_id)
    now = _utcnow()
    if not (_ensure_aware(season.starts_on) <= now <= _ensure_aware(season.ends_on)):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Season is not active.")

    entry = (
        db.query(LeagueEntry)
        .filter(
            LeagueEntry.season_id == season.id,
            LeagueEntry.company_id == body.company_id,
        )
        .first()
    )

    if entry:
        _assert_entry_owner_or_admin(entry, user)
        if entry.status == "withdrawn" and not body.withdraw:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Withdrawn entry cannot be edited.",
            )
    else:
        entry = LeagueEntry(
            id=uuid.uuid4(),
            season_id=season.id,
            company_id=body.company_id,
            owner_user_id=user.id,
            status="draft",
            created_at=now,
        )
        db.add(entry)

    entry.company_name = body.company_name.strip()
    entry.sector = body.sector.strip()
    entry.founder_name = body.founder_name.strip()
    entry.profile_summary = body.profile_summary.strip()
    entry.incorporated = bool(body.incorporated)
    entry.incorporation_number = body.incorporation_number.strip() if body.incorporation_number else None
    entry.declarations_accepted = bool(body.declarations_accepted)
    entry.dpiit_recognized = bool(body.dpiit_recognized)
    entry.dpiit_number = body.dpiit_number.strip() if body.dpiit_number else None
    if body.support_goal_credits is not None:
        entry.support_goal_credits = int(body.support_goal_credits)
    if body.support_seek_summary is not None:
        entry.support_seek_summary = body.support_seek_summary.strip() or None
    if body.surety_pledge is not None:
        entry.surety_pledge = body.surety_pledge.strip() or None
    if body.surety_deliverables:
        entry.surety_deliverables = [
            {
                "title": str(d.get("title", "")).strip()[:160],
                "target_date": str(d.get("target_date", "")).strip()[:40],
                "status": "delivered" if d.get("status") == "delivered" else "pledged",
            }
            for d in body.surety_deliverables[:8]
            if str(d.get("title", "")).strip()
        ]

    if body.lakh_raised_declared is not None:
        entry.lakh_raised_declared = Decimal(f"{body.lakh_raised_declared:.2f}")
    if body.revenue_last3m_declared is not None:
        entry.revenue_last3m_declared = Decimal(f"{body.revenue_last3m_declared:.2f}")
    if body.revenue_prior3m_declared is not None:
        entry.revenue_prior3m_declared = Decimal(f"{body.revenue_prior3m_declared:.2f}")
    if body.milestones_declared:
        entry.milestones_declared = [
            m for m in body.milestones_declared if m in VALID_TRACTION_MILESTONES
        ]

    if body.withdraw:
        entry.status = "withdrawn"
    elif body.submit and entry.status in ("draft", "rejected"):
        entry.status = "submitted"

    db.flush()
    evaluate_entry_eligibility(db, entry, settings)
    record_audit_log(
        db,
        actor=user.id,
        action=f"entry.{entry.status}",
        target=f"entry:{entry.id}",
    )
    db.commit()
    db.refresh(entry)
    if body.submit and entry.status == "submitted":
        publish_league_event(
            "entry.submitted",
            {
                "entry_id": str(entry.id),
                "company_id": entry.company_id,
                "company_name": entry.company_name,
            },
        )
    return _serialize_entry(db, entry)


@router.get("/league/entries/{entry_id}")
def get_entry_detail(
    entry_id: uuid.UUID,
    user: AuthUser = Depends(get_current_user),
    db: Session = Depends(get_read_db),
):
    entry = db.query(LeagueEntry).filter(LeagueEntry.id == entry_id).first()
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Entry not found.")
    _assert_entry_owner_or_admin(entry, user)
    return _serialize_entry(db, entry)


@router.get("/league/entries/{entry_id}/profile")
def get_startup_profile(
    entry_id: uuid.UUID,
    window: str = "7D",
    user: AuthUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return build_startup_public_profile(
        db=db,
        entry_id=entry_id,
        settings=get_settings(),
        viewer_id=user.id,
        viewer_role=user.role,
        window=window,
    )


@router.post("/league/entries/{entry_id}/interest")
def toggle_interest_signal(
    entry_id: uuid.UUID,
    user: AuthUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return toggle_entry_interest(db=db, user_id=user.id, entry_id=entry_id)


@router.post("/league/entries/{entry_id}/documents", status_code=status.HTTP_201_CREATED)
async def upload_entry_document(
    entry_id: uuid.UUID,
    doc_type: str = Form(...),
    file: UploadFile = File(...),
    user: AuthUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    entry = db.query(LeagueEntry).filter(LeagueEntry.id == entry_id).first()
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Entry not found.")
    _assert_entry_owner_or_admin(entry, user)

    if entry.status == "withdrawn":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot upload documents to a withdrawn entry.",
        )

    normalized_type = doc_type.strip().lower()
    if normalized_type not in settings.required_document_types:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported document type '{normalized_type}'.",
        )

    raw_bytes = await file.read()
    stored = save_encrypted_document(
        entry_id=str(entry.id),
        raw_bytes=raw_bytes,
        filename=file.filename,
        content_type=file.content_type,
        settings=settings,
    )

    doc = VerificationDocument(
        id=uuid.uuid4(),
        entry_id=entry.id,
        type=normalized_type,
        file_ref=stored["file_ref"],
        original_filename=stored["original_filename"],
        mime_type=stored["mime_type"],
        size_bytes=stored["size_bytes"],
        status="pending",
        reviewed_by=None,
        created_at=_utcnow(),
    )
    db.add(doc)
    db.flush()

    evaluate_entry_eligibility(db, entry, settings)
    record_audit_log(
        db,
        actor=user.id,
        action="document.uploaded",
        target=f"document:{doc.id}:entry:{entry.id}",
    )
    db.commit()
    db.refresh(doc)

    return {
        "id": str(doc.id),
        "entry_id": str(doc.entry_id),
        "type": doc.type,
        "status": doc.status,
        "original_filename": doc.original_filename,
        "mime_type": doc.mime_type,
        "size_bytes": doc.size_bytes,
        "notice": LEGAL_NOTICE,
    }


@router.get("/league/entries/{entry_id}/documents/{document_id}")
def download_entry_document(
    entry_id: uuid.UUID,
    document_id: uuid.UUID,
    user: AuthUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    entry = db.query(LeagueEntry).filter(LeagueEntry.id == entry_id).first()
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Entry not found.")
    _assert_entry_owner_or_admin(entry, user)

    doc = (
        db.query(VerificationDocument)
        .filter(
            VerificationDocument.id == document_id,
            VerificationDocument.entry_id == entry.id,
        )
        .first()
    )
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")

    plaintext = read_decrypted_document(doc.file_ref, get_settings())
    return Response(
        content=plaintext,
        media_type=doc.mime_type or "application/octet-stream",
        headers={
            "Content-Disposition": f'attachment; filename="{doc.original_filename or "document"}"',
            "Cache-Control": "no-store",
        },
    )


@router.get("/admin/league/entries")
def admin_list_entries(
    user: AuthUser = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    entries = db.query(LeagueEntry).order_by(LeagueEntry.created_at.asc()).all()
    return [_serialize_entry(db, e) for e in entries]


@router.post("/admin/league/documents/{document_id}/review")
def review_verification_document(
    document_id: uuid.UUID,
    body: DocumentReviewRequest,
    user: AuthUser = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    doc = db.query(VerificationDocument).filter(VerificationDocument.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")

    entry = db.query(LeagueEntry).filter(LeagueEntry.id == doc.entry_id).first()
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Entry not found.")

    prev_status = entry.status
    doc.status = body.status
    doc.reviewed_by = user.id
    doc.reviewed_at = _utcnow()
    doc.rejection_reason = body.rejection_reason.strip() if body.rejection_reason else None

    if body.kyb_passed is not None:
        entry.kyb_verified = bool(body.kyb_passed)
    if body.founder_kyc_passed is not None:
        entry.founder_kyc_verified = bool(body.founder_kyc_passed)

    if entry.status == "draft":
        entry.status = "submitted"

    gates = evaluate_entry_eligibility(db, entry, settings)
    record_audit_log(
        db,
        actor=user.id,
        action=f"document.review.{body.status}",
        target=f"document:{doc.id}:entry:{entry.id}",
    )
    db.commit()
    db.refresh(doc)
    db.refresh(entry)

    snap = None
    if body.status == "verified":
        publish_league_event(
            "document.verified",
            {"entry_id": str(entry.id), "document_id": str(doc.id), "doc_type": doc.type},
        )
        snap = recompute_entry_score(db, entry.id, settings, reason="document.verified")
    if entry.status == "eligible" and prev_status != "eligible":
        publish_league_event(
            "company.verified",
            {"entry_id": str(entry.id), "company_id": entry.company_id},
        )
        snap = recompute_entry_score(db, entry.id, settings, reason="company.verified")

    return {
        "document_id": str(doc.id),
        "document_status": doc.status,
        "reviewed_by": doc.reviewed_by,
        "entry_id": str(entry.id),
        "entry_status": entry.status,
        "dpiit_recognized": bool(entry.dpiit_recognized),
        "dpiit_number": entry.dpiit_number,
        "eligibility_gates": gates,
        "league_score": float(snap.total) if snap else None,
    }


@router.post("/admin/league/entries/{entry_id}/verify-metrics")
def admin_verify_entry_metrics(
    entry_id: uuid.UUID,
    body: VerifyMetricsRequest,
    user: AuthUser = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    entry = db.query(LeagueEntry).filter(LeagueEntry.id == entry_id).first()
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Entry not found.")

    prev_status = entry.status
    if body.incorporated is not None:
        entry.incorporated = bool(body.incorporated)
    if body.kyb_passed is not None:
        entry.kyb_verified = bool(body.kyb_passed)
    if body.founder_kyc_passed is not None:
        entry.founder_kyc_verified = bool(body.founder_kyc_passed)
    if body.lakh_raised_verified is not None:
        entry.lakh_raised_verified = Decimal(f"{body.lakh_raised_verified:.2f}")
    if body.revenue_last3m_verified is not None:
        entry.revenue_last3m_verified = Decimal(f"{body.revenue_last3m_verified:.2f}")
    if body.revenue_prior3m_verified is not None:
        entry.revenue_prior3m_verified = Decimal(f"{body.revenue_prior3m_verified:.2f}")
    if body.milestones_verified is not None:
        entry.milestones_verified = [
            m for m in body.milestones_verified if m in VALID_TRACTION_MILESTONES
        ]
    if body.pitch_persona_scores is not None:
        if len(body.pitch_persona_scores) != 3:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Pitch verification requires 3 persona conviction values.",
            )
        entry.pitch_persona_scores = [float(x) for x in body.pitch_persona_scores]
    if body.pitch_verified is not None:
        entry.pitch_verified = bool(body.pitch_verified)

    gates = evaluate_entry_eligibility(db, entry, settings)
    record_audit_log(
        db,
        actor=user.id,
        action="entry.metrics.verified",
        target=f"entry:{entry.id}",
    )
    db.commit()
    db.refresh(entry)

    if entry.status == "eligible" and prev_status != "eligible":
        publish_league_event(
            "company.verified",
            {"entry_id": str(entry.id), "company_id": entry.company_id},
        )
    snap = recompute_entry_score(db, entry.id, settings, reason="company.verified")

    return {
        "entry_id": str(entry.id),
        "entry_status": entry.status,
        "eligibility_gates": gates,
        "league_score": float(snap.total) if snap else 0.0,
    }


@router.post("/admin/league/recompute-monthly")
def admin_trigger_monthly_recompute(
    user: AuthUser = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    snapshots = recompute_monthly_scores(db, settings)
    record_audit_log(
        db,
        actor=user.id,
        action="score.monthly_recompute",
        target=f"count:{len(snapshots)}",
    )
    db.commit()
    return {
        "recomputed_count": len(snapshots),
        "formula_version": 1,
    }


@router.get("/league/wallet")
def read_credit_wallet(
    season_id: Optional[uuid.UUID] = None,
    user: AuthUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    season = get_active_season(db, season_id)
    now = _utcnow()
    if not (_ensure_aware(season.starts_on) <= now <= _ensure_aware(season.ends_on)):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Season is not active.")

    wallet = get_or_create_wallet(db, user.id, season)
    my_backings = (
        db.query(Backing)
        .filter(Backing.user_id == user.id)
        .order_by(Backing.created_at.desc())
        .all()
    )

    return {
        "user_id": wallet.user_id,
        "season_id": str(wallet.season_id),
        "balance": int(wallet.balance),
        "credits_per_user": int(season.credits_per_user),
        "max_credits_per_startup": MAX_CREDITS_PER_USER_PER_STARTUP,
        "season_starts_on": _ensure_aware(season.starts_on).isoformat(),
        "season_ends_on": _ensure_aware(season.ends_on).isoformat(),
        "backings": [
            {
                "id": str(b.id),
                "entry_id": str(b.entry_id),
                "credits": int(b.credits),
                "idempotency_key": b.idempotency_key,
                "created_at": b.created_at.isoformat() if b.created_at else None,
            }
            for b in my_backings
        ],
        "notice": LEGAL_NOTICE,
    }


@router.post("/league/backings", status_code=status.HTTP_201_CREATED)
def create_backing(
    body: BackingCreateRequest,
    user: AuthUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    backing, remaining_balance, replayed = place_backing_atomic(
        db=db,
        user_id=user.id,
        entry_id=body.entry_id,
        credits=body.credits,
        idempotency_key=body.idempotency_key,
    )
    return {
        "id": str(backing.id),
        "entry_id": str(backing.entry_id),
        "user_id": backing.user_id,
        "credits": int(backing.credits),
        "idempotency_key": backing.idempotency_key,
        "remaining_balance": remaining_balance,
        "idempotent_replay": replayed,
        "notice": LEGAL_NOTICE,
    }


@router.get("/league/seasons/{season_id}/leaderboard")
def read_season_leaderboard(
    season_id: uuid.UUID,
    user: AuthUser = Depends(get_current_user),
    db: Session = Depends(get_read_db),
):
    season = db.query(LeagueSeason).filter(LeagueSeason.id == season_id).first()
    if not season:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="League season not found.")

    settings = get_settings()
    entries = build_leaderboard(
        db=db,
        season_id=season.id,
        settings=settings,
        viewer_role=user.role,
    )
    return {
        "season_id": str(season.id),
        "starts_on": _ensure_aware(season.starts_on).isoformat(),
        "ends_on": _ensure_aware(season.ends_on).isoformat(),
        "show_funding": bool(settings.league_show_funding or user.role == "admin"),
        "notice": LEGAL_NOTICE,
        "entries": entries,
    }


@router.get("/league/leaderboard")
def read_active_leaderboard(
    user: AuthUser = Depends(get_current_user),
    db: Session = Depends(get_read_db),
):
    season = get_active_season(db)
    settings = get_settings()
    entries = build_leaderboard(
        db=db,
        season_id=season.id,
        settings=settings,
        viewer_role=user.role,
    )
    return {
        "season_id": str(season.id),
        "starts_on": _ensure_aware(season.starts_on).isoformat(),
        "ends_on": _ensure_aware(season.ends_on).isoformat(),
        "show_funding": bool(settings.league_show_funding or user.role == "admin"),
        "notice": LEGAL_NOTICE,
        "entries": entries,
    }
