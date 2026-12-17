from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from typing import List, Dict, Any, Optional
from datetime import datetime, timedelta
import asyncio
import hashlib
import re

from app.api.v1.companies import resolve_user_company, resolve_vault_document, vault_download_url
from app.database import get_sql_db
from app.models.user import User
from app.models.schemas import CapTableRequest
from app.models.campaign import Campaign
from app.models.allocation import RoundAllocation
from app.models.deal_room import DealRoom
from app.models.fundraise_application import FundraiseApplication
from app.models.fundraise_session import FundraiseSession
from app.models.vault_document import VaultDocument
from app.auth import get_current_user, require_roles
from app.services import vault_service
from app.services.cap_table_service import simulate_cap_table
from app.services.ai_diligence_service import generate_ai_diligence_report
from app.services.cache_service import cache_service
from app.services.deal_room_ws import broadcast_deal_room_event, get_campaign_lock
from app.services.notification_service import notify_admins, send_notification
from app.services.s3_service import generate_presigned_post_data, ALL_ALLOWED_TYPES

router = APIRouter(prefix="/funding", tags=["funding"])


# ──────────────────────────────────────────────────────────────────────────────
# Request Schemas
# ──────────────────────────────────────────────────────────────────────────────

class UploadURLRequest(BaseModel):
    file_name: str
    content_type: str


class VettingRequest(BaseModel):
    company_name: str
    reg_number: str
    reg_country: str
    selfie_url: Optional[str] = None
    photo_id_url: Optional[str] = None


class AccreditedRequest(BaseModel):
    net_worth: float
    annual_income: float
    proof_file: Optional[str] = None


class CampaignCreate(BaseModel):
    company_id: Optional[str] = None
    company_name: Optional[str] = None
    title: str
    description: str
    sector: str = "Technology"
    stage: str = "Seed"
    instrument_type: str = "safe"  # safe | equity | ccd | revenue_share
    cin_or_ein: Optional[str] = None
    website_url: Optional[str] = None
    pitch_deck_url: Optional[str] = None
    pitch_deck_vault_doc_id: Optional[str] = None
    safe_discount_pct: Optional[float] = 20.0

    funding_goal: float
    min_threshold_percentage: float = 70.0
    equity_offered: float
    deadline_days: int = 30
    use_of_funds: List[Dict[str, Any]]
    tranches: List[Dict[str, Any]]
    documents: List[Dict[str, Any]]
    shareholders: Optional[List[Dict[str, Any]]] = []
    financials: Optional[Dict[str, Any]] = {}

    valuation: float = 50000000.0
    min_investment: float = 100000.0
    max_investment: float = 1000000.0
    opening_date: Optional[str] = None
    closing_date: Optional[str] = None
    premium_level: Optional[str] = "free"


class FinancialsUpdateRequest(BaseModel):
    mrr: Optional[float] = 0.0
    arr: Optional[float] = 0.0
    burn_rate: Optional[float] = 0.0
    runway_months: Optional[float] = 0.0
    paying_customers: Optional[int] = 0
    mom_growth_pct: Optional[float] = 0.0
    gross_margin_pct: Optional[float] = 0.0
    fiscal_period: Optional[str] = None


class OfflineCommitmentRequest(BaseModel):
    amount: float
    description: str
    proof_url: str


class RejectCampaignRequest(BaseModel):
    reason: str


class ApproveCampaignRequest(BaseModel):
    deadline_days: Optional[int] = None


class MarkRefundRequest(BaseModel):
    refund_reference: Optional[str] = None


class FlagRequest(BaseModel):
    reason: str
    detail: str


class MilestoneReleaseRequest(BaseModel):
    proof_details: str
    proof_url: Optional[str] = None


class InvestorVerifyRequest(BaseModel):
    net_worth_range: str
    linkedin_url: str
    pan_number: str
    aadhaar_number: str
    investor_type: str  # "basic" | "professional" | "institutional"
    accreditation_proof_url: Optional[str] = None
    kyc_documents: Optional[List[Dict[str, Any]]] = []


class AllocationCreateRequest(BaseModel):
    amount: float
    notes: Optional[str] = None


class AllocationStatusUpdateRequest(BaseModel):
    status: str
    locked_days: Optional[int] = 7


class RazorpayVerifyAllocationRequest(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


class WireSubmissionRequest(BaseModel):
    utr_reference: str
    transferred_amount: float
    payment_proof_url: str
    notes: Optional[str] = None


class UpiAllocationRequest(BaseModel):
    reference_id: str
    txn_id: Optional[str] = None
    app_name: Optional[str] = None
    upi_verified: bool = False


class NDASignRequest(BaseModel):
    confirm_full_name: str


class QASubmissionRequest(BaseModel):
    question: str


class QAAnswerRequest(BaseModel):
    answer: str


class DocumentUploadRequest(BaseModel):
    name: str
    url: Optional[str] = None
    file_url: Optional[str] = None
    category: str = "diligence"


# ──────────────────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────────────────

def _naive_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is not None:
        return dt.replace(tzinfo=None)
    return dt


def _spawn_background(coro) -> None:
    """Fire-and-forget async side effect without blocking critical API responses."""
    async def _runner():
        try:
            await coro
        except Exception as exc:
            print(f"[Funding] Background side-effect error: {exc}")

    asyncio.create_task(_runner())


async def _sum_active_allocations(campaign_id: str) -> float:
    """Fast aggregation-only sum of non-cancelled allocation amounts."""
    collection = RoundAllocation.get_pymongo_collection()
    pipeline = [
        {"$match": {"campaign_id": campaign_id, "status": {"$ne": "cancelled"}}},
        {"$group": {"_id": None, "total": {"$sum": "$amount"}}},
    ]
    res = await collection.aggregate(pipeline).to_list(length=1)
    return float(res[0].get("total", 0.0)) if res else 0.0


def _serialize_campaign(
    c: Campaign,
    user: User,
    alloc_summary: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    data = c.model_dump()
    data["id"] = str(c.id)
    is_owner = c.owner_id == str(user.id)
    is_admin = getattr(user, "role", "founder") == "admin"

    docs = []
    for doc in (c.documents or []):
        doc_copy = dict(doc)
        if not user.is_accredited_investor and not is_owner and not is_admin:
            if doc_copy.get("category") != "mca":
                doc_copy["file_url"] = ""
                doc_copy["locked"] = True
        docs.append(doc_copy)
    data["documents"] = docs

    now = datetime.utcnow()
    closing_dt = _naive_utc(c.closing_date or c.deadline)
    seconds_remaining = max(0, int((closing_dt - now).total_seconds())) if closing_dt else 0
    data["seconds_remaining"] = seconds_remaining
    data["is_expired"] = bool(closing_dt and now >= closing_dt)
    data["min_close_amount"] = round(float(c.funding_goal or 0) * (float(c.min_threshold_percentage or 70.0) / 100.0), 2)
    watchers_list = list(getattr(c, "watchers", None) or [])
    data["watchers_count"] = len(watchers_list)
    data["is_watching"] = str(user.id) in watchers_list

    if alloc_summary is not None:
        data["allocation_summary"] = alloc_summary

    return data


async def _append_audit_log(campaign_id: str, action: str, user: Optional[User] = None, actor_name: str = "System"):
    deal_room = await DealRoom.find_one(DealRoom.campaign_id == campaign_id)
    if deal_room:
        deal_room.audit_logs.append({
            "action": action,
            "user_id": str(user.id) if user else "system",
            "user_name": user.name if user else actor_name,
            "timestamp": datetime.utcnow().isoformat(),
        })
        deal_room.updated_at = datetime.utcnow()
        await deal_room.save()


async def _invalidate_funding_cache():
    try:
        await cache_service.delete("funding:stats")
    except Exception:
        pass


async def _notify_campaign_participants(
    campaign: Campaign,
    title: str,
    content: str,
    notification_type: str = "funding_round",
    include_owner: bool = True,
    exclude_user_id: Optional[str] = None,
    notify_admin: bool = False,
    link_path: Optional[str] = None,
) -> None:
    """Fan out persistent DB notifications + push/email across founder, interested watchers, NDA signers & investors."""
    campaign_id = str(campaign.id)
    target_link = link_path or f"/funding/{campaign_id}/deal-room"
    recipients: set[str] = set()

    if include_owner and campaign.owner_id:
        recipients.add(str(campaign.owner_id))
    for w in (getattr(campaign, "watchers", None) or []):
        recipients.add(str(w))

    try:
        deal_room = await DealRoom.find_one(DealRoom.campaign_id == campaign_id)
        if deal_room:
            for uid in (deal_room.signed_ndas or []):
                recipients.add(str(uid))
    except Exception:
        pass

    try:
        allocs = await RoundAllocation.find(
            RoundAllocation.campaign_id == campaign_id,
            RoundAllocation.status != "cancelled",
        ).to_list()
        for a in allocs:
            if a.investor_id:
                recipients.add(str(a.investor_id))
    except Exception:
        pass

    if exclude_user_id:
        recipients.discard(str(exclude_user_id))

    tasks = [
        send_notification(
            user_id=uid,
            title=title,
            content=content,
            notification_type=notification_type,
            link=target_link,
        )
        for uid in recipients
    ]
    if notify_admin:
        tasks.append(
            notify_admins(
                title=title,
                content=content,
                notification_type=notification_type,
                link=target_link,
            )
        )
    if tasks:
        await asyncio.gather(*tasks, return_exceptions=True)


async def _maybe_notify_threshold_reached(campaign: Campaign) -> None:
    if getattr(campaign, "threshold_notified", False):
        return
    min_close = float(campaign.funding_goal or 0) * (float(campaign.min_threshold_percentage or 70.0) / 100.0)
    if min_close > 0 and float(campaign.amount_raised or 0) >= min_close:
        campaign.threshold_notified = True
        await campaign.save()
        cid = str(campaign.id)
        await _notify_campaign_participants(
            campaign,
            title=f"Minimum Close Reached · {campaign.company_name or campaign.title}",
            content=(
                f"Settled escrow crossed ₹{min_close:,.0f} ({campaign.min_threshold_percentage:.0f}% threshold). "
                "This round is now eligible for successful close at deadline."
            ),
            notification_type="funding_round",
            include_owner=True,
            notify_admin=True,
        )
        await broadcast_deal_room_event(
            cid,
            "campaign_status_changed",
            {
                "status": campaign.status,
                "amount_raised": campaign.amount_raised,
                "escrow_balance": campaign.escrow_balance,
                "threshold_reached": True,
                "message": "Minimum closing threshold reached!",
            },
        )


async def finalize_campaign_outcome(
    campaign_id: str,
    actor_user: Optional[User] = None,
    force: bool = False,
) -> Dict[str, Any]:
    """Close a time-boxed campaign and execute either Successful Close or Unsuccessful Rollback/Refund."""
    async with get_campaign_lock(campaign_id):
        campaign = await Campaign.get(campaign_id)
        if not campaign:
            raise HTTPException(status_code=404, detail="Campaign not found")

        if campaign.status in ("completed", "rolled_back", "rejected"):
            return {
                "campaign_id": campaign_id,
                "status": campaign.status,
                "outcome": getattr(campaign, "outcome", None),
                "settlement_summary": getattr(campaign, "settlement_summary", {}),
            }

        now = datetime.utcnow()
        closing_dt = _naive_utc(campaign.closing_date or campaign.deadline)
        if not force and closing_dt and now < closing_dt:
            return {
                "campaign_id": campaign_id,
                "status": campaign.status,
                "outcome": None,
            }

        allocs = await RoundAllocation.find(RoundAllocation.campaign_id == campaign_id).to_list()
        settled_allocs = [a for a in allocs if a.status == "completed"]
        pending_allocs = [a for a in allocs if a.status == "funds_pending"]
        soft_allocs = [a for a in allocs if a.status in ("soft_commitment", "due_diligence", "hard_commitment")]

        settled_total = float(campaign.amount_raised or sum(a.settled_amount or a.amount for a in settled_allocs))
        min_close = float(campaign.funding_goal or 0) * (float(campaign.min_threshold_percentage or 70.0) / 100.0)
        is_successful = settled_total >= min_close and settled_total > 0

        # Void any unpaid soft commitments at close regardless of outcome
        for soft in soft_allocs:
            soft.status = "cancelled"
            soft.notes = ((soft.notes or "") + " | Voided at round close (unfunded)").strip(" |")
            soft.updated_at = now
            await soft.save()

        campaign.closed_at = now

        if is_successful:
            campaign.status = "completed"
            campaign.outcome = "successful"
            if campaign.tranches and campaign.tranches[0].get("status") == "locked":
                campaign.tranches[0]["status"] = "pending_review"
                campaign.tranches[0]["proof_details"] = (
                    campaign.tranches[0].get("proof_details")
                    or "Round closed successfully; submit statutory allotment & compliance proof to release Tranche 1."
                )

            existing_names = {s.get("allocation_id") for s in (campaign.shareholders or []) if s.get("allocation_id")}
            for a in settled_allocs:
                aid = str(a.id)
                if aid not in existing_names:
                    campaign.shareholders.append({
                        "allocation_id": aid,
                        "investor_id": a.investor_id,
                        "name": a.investor_name,
                        "role": f"Investor ({(campaign.instrument_type or 'safe').upper()})",
                        "equity": a.implied_equity_pct,
                        "amount": a.settled_amount or a.amount,
                    })

            campaign.settlement_summary = {
                "outcome": "successful",
                "settled_amount": settled_total,
                "minimum_close_amount": min_close,
                "settled_investors": len({a.investor_id for a in settled_allocs}),
                "cancelled_soft_commitments": len(soft_allocs),
                "pending_wires": len(pending_allocs),
                "closed_at": now.isoformat(),
                "next_steps": [
                    "Execute definitive SAFE / SHA instruments with settled investors.",
                    "Complete statutory cap-table & PAS-3 / MCA filings in My Company / Compliance.",
                    "Submit Tranche 1 verification proof in Deal Room for Admin escrow disbursement.",
                ],
            }
            await campaign.save()
            await _append_audit_log(
                campaign_id,
                f"Round closed SUCCESSFULLY (₹{settled_total:,.0f} >= ₹{min_close:,.0f} minimum). Tranche 1 queued for compliance release.",
                actor_user,
                actor_name="Escrow Settlement Engine",
            )
            await _invalidate_funding_cache()
            await _notify_campaign_participants(
                campaign,
                title=f"Round Successfully Closed · {campaign.company_name or campaign.title}",
                content=(
                    f"Settled ₹{settled_total:,.0f} (minimum ₹{min_close:,.0f} met). "
                    "Tranche 1 is unlocked for founder compliance submission & investor cap-table allotment."
                ),
                notification_type="funding_round",
                include_owner=True,
                notify_admin=True,
            )
        else:
            campaign.status = "rolled_back"
            campaign.outcome = "unsuccessful"
            auto_refunded_count = 0
            refund_pending_count = 0

            for a in settled_allocs + pending_allocs:
                if a.status == "completed" and a.payment_method == "razorpay" and a.razorpay_payment_id:
                    refund_ok = False
                    refund_ref = None
                    try:
                        from app.services.razorpay_service import refund_razorpay_payment
                        ref = await refund_razorpay_payment(a.razorpay_payment_id, amount=a.settled_amount or a.amount)
                        refund_ref = ref.get("id")
                        refund_ok = bool(refund_ref)
                    except Exception:
                        refund_ok = False

                    if refund_ok:
                        a.status = "refunded"
                        a.refund_reference = refund_ref
                        a.refunded_at = now
                        campaign.escrow_balance = max(0.0, float(campaign.escrow_balance or 0) - float(a.settled_amount or a.amount))
                        auto_refunded_count += 1
                    else:
                        a.status = "refund_pending"
                        refund_pending_count += 1
                else:
                    a.status = "refund_pending"
                    refund_pending_count += 1
                a.updated_at = now
                await a.save()

            campaign.settlement_summary = {
                "outcome": "unsuccessful",
                "settled_amount": settled_total,
                "minimum_close_amount": min_close,
                "cancelled_soft_commitments": len(soft_allocs),
                "auto_refunded_count": auto_refunded_count,
                "refund_pending_count": refund_pending_count,
                "closed_at": now.isoformat(),
                "next_steps": [
                    "Round fell below minimum close threshold; fundraising window is permanently closed.",
                    "Unfunded reservations are automatically voided.",
                    "Settled Razorpay contributions are queued for source refund; wire deposits marked refund_pending for admin reversal within 5 business days.",
                ],
            }
            await campaign.save()
            await _append_audit_log(
                campaign_id,
                f"Round closed UNSUCCESSFULLY (₹{settled_total:,.0f} < ₹{min_close:,.0f} minimum). Initiated escrow rollback/refund workflow.",
                actor_user,
                actor_name="Escrow Settlement Engine",
            )
            await _invalidate_funding_cache()
            await _notify_campaign_participants(
                campaign,
                title=f"Round Unsuccessful & Rolled Back · {campaign.company_name or campaign.title}",
                content=(
                    f"Raised ₹{settled_total:,.0f} vs ₹{min_close:,.0f} minimum close threshold. "
                    "Soft reservations voided; settled escrow funds queued for full investor refund reversal."
                ),
                notification_type="funding_round",
                include_owner=True,
                notify_admin=True,
            )

        await broadcast_deal_room_event(
            campaign_id,
            "campaign_status_changed",
            {
                "status": campaign.status,
                "outcome": campaign.outcome,
                "amount_raised": campaign.amount_raised,
                "escrow_balance": campaign.escrow_balance,
                "settlement_summary": campaign.settlement_summary,
            },
        )
        return {
            "campaign_id": campaign_id,
            "status": campaign.status,
            "outcome": campaign.outcome,
            "settlement_summary": campaign.settlement_summary,
        }


# ──────────────────────────────────────────────────────────────────────────────
# 0. Real S3 Presigned Upload for Funding & Deal Room Documents
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/upload-url")
async def get_funding_upload_url(
    body: UploadURLRequest,
    user: User = Depends(get_current_user),
):
    """
    Generate an S3 presigned POST for compliance docs, pitch decks, wire proofs, and milestone evidence.
    """
    if body.content_type not in ALL_ALLOWED_TYPES:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Content type '{body.content_type}' is not allowed. "
                "Allowed types: PDF, CSV, XLSX/XLS, DOCX/DOC, ZIP, TXT, and images."
            ),
        )
    try:
        result = generate_presigned_post_data(
            file_name=body.file_name,
            content_type=body.content_type,
            folder="funding",
        )
        return result
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Document storage service unavailable: {str(exc)}",
        )


# ──────────────────────────────────────────────────────────────────────────────
# 1. Real Capital & Ecosystem Telemetry
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/stats")
async def get_funding_stats(user: User = Depends(get_current_user)):
    cache_key = "funding:stats"
    cached = await cache_service.get(cache_key)
    if cached is not None:
        return cached

    campaigns = await Campaign.find_all().to_list()
    allocations = await RoundAllocation.find(RoundAllocation.status != "cancelled").to_list()
    sessions = await FundraiseSession.find_all().to_list()

    active_campaigns = [c for c in campaigns if c.status == "active"]
    total_raised = sum(c.amount_raised for c in campaigns)
    escrow_held = sum(c.escrow_balance for c in campaigns)
    available_funding = sum(max(0.0, c.funding_goal - c.amount_raised) for c in active_campaigns)
    total_reserved = sum(a.amount for a in allocations)
    unique_investors = len({a.investor_id for a in allocations})
    avg_valuation = (
        round(sum(c.valuation for c in active_campaigns) / len(active_campaigns), 2)
        if active_campaigns
        else 0.0
    )
    avg_equity = (
        sum(c.equity_offered for c in active_campaigns) / len(active_campaigns)
        if active_campaigns
        else 0.0
    )
    founders_alloc = round(100.0 - avg_equity, 1)

    live_sessions_count = sum(1 for s in sessions if s.status == "live")
    session_pledges_total = sum(s.total_pledged or 0.0 for s in sessions)

    stats = {
        "capital_raised": total_raised,
        "escrow_balance": escrow_held,
        "total_reserved": total_reserved,
        "available_vault_funding": available_funding,
        "active_rounds_count": len(active_campaigns),
        "total_rounds_count": len(campaigns),
        "unique_investors": unique_investors,
        "avg_valuation": avg_valuation,
        "founders_allocation": founders_alloc,
        "live_sessions_count": live_sessions_count,
        "session_pledges_total": session_pledges_total,
    }
    await cache_service.set(cache_key, stats, ttl_seconds=60)
    return stats


@router.post("/cap-table")
async def cap_table(body: CapTableRequest, user: User = Depends(get_current_user)):
    return simulate_cap_table(body.founder_equity, body.rounds)


# ──────────────────────────────────────────────────────────────────────────────
# 2. Corporate KYB & Accredited Investor Verification
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/vetting")
async def run_vetting(body: VettingRequest, user: User = Depends(get_current_user)):
    reg = body.reg_number.strip()
    country = body.reg_country.strip().lower()

    if country == "india":
        if not re.match(r"^[LUlu]\d{5}[A-Za-z]{2}\d{4}[A-Za-z]{3}\d{6}$", reg):
            raise HTTPException(
                status_code=400,
                detail="Invalid Indian CIN format. Must be 21 characters (e.g. U72200DL2026PTC123456).",
            )
    elif country in ("united states", "us", "usa"):
        clean_ein = reg.replace("-", "").strip()
        if not (clean_ein.isdigit() and len(clean_ein) == 9):
            raise HTTPException(
                status_code=400,
                detail="Invalid US EIN format. Must be a 9-digit number (e.g. 12-3456789).",
            )
    else:
        if len(reg) < 5:
            raise HTTPException(status_code=400, detail="Invalid registration number format.")

    if not body.selfie_url or not body.photo_id_url:
        raise HTTPException(
            status_code=400,
            detail="Biometric KYC validation failed: live selfie and government photo ID are mandatory.",
        )

    user.kyb_verified = True
    user.kyc_verified = True
    user.vetting_badge = True
    user.reg_number = reg.upper()
    user.reg_country = body.reg_country.strip()
    user.selfie_url = body.selfie_url
    user.photo_id_url = body.photo_id_url
    user.company = body.company_name.strip()
    await user.save()

    return {
        "verified": True,
        "company_name": user.company,
        "reg_number": user.reg_number,
        "message": "KYB Corporate Registry & Biometric KYC verification recorded.",
    }


@router.post("/accredited-check")
async def accredited_check(body: AccreditedRequest, user: User = Depends(get_current_user)):
    if body.net_worth >= 20000000 or body.annual_income >= 2000000:
        user.is_accredited_investor = True
        if body.proof_file:
            user.accreditation_proof_url = body.proof_file
        await user.save()
        return {
            "verified": True,
            "message": "Accredited investor criteria satisfied. Data-room financials unlocked.",
        }
    raise HTTPException(
        status_code=400,
        detail="Financial parameters do not meet accredited investor thresholds (₹2 Cr net worth or ₹20 L annual income).",
    )


@router.post("/investor/verify")
async def verify_investor(body: InvestorVerifyRequest, user: User = Depends(get_current_user)):
    pan = body.pan_number.strip().upper()
    aadhaar = re.sub(r"\s+", "", body.aadhaar_number.strip())

    if not re.match(r"^[A-Z]{5}[0-9]{4}[A-Z]$", pan):
        raise HTTPException(status_code=400, detail="Invalid PAN format (expected e.g. ABCDE1234F).")
    if not (aadhaar.isdigit() and len(aadhaar) == 12):
        raise HTTPException(status_code=400, detail="Aadhaar number must be exactly 12 digits.")
    if not body.linkedin_url or "linkedin.com/" not in body.linkedin_url.lower():
        raise HTTPException(status_code=400, detail="A valid LinkedIn profile URL is required.")

    trust_score = 45.0 + 15.0 + 15.0 + 10.0  # PAN + Aadhaar + LinkedIn
    if body.net_worth_range != "Under ₹10 Lakhs":
        trust_score += 10.0
    if body.accreditation_proof_url and "mock-storage" not in body.accreditation_proof_url:
        trust_score += 4.0

    user.net_worth_range = body.net_worth_range
    user.linkedin_url = body.linkedin_url.strip()
    user.pan_number = pan
    user.aadhaar_number = aadhaar
    user.investor_type = body.investor_type
    user.investor_trust_score = round(min(99.0, trust_score), 2)
    user.accreditation_proof_url = body.accreditation_proof_url
    user.kyc_documents = body.kyc_documents or []
    user.kyc_verified = True
    user.is_verified = True
    user.vetting_badge = True
    user.is_accredited_investor = (
        body.investor_type in ["professional", "institutional"]
        and bool(body.accreditation_proof_url)
    ) or body.net_worth_range in ["₹2 Crore - ₹10 Crore", "₹10 Crore+"]

    await user.save()
    return {
        "status": "success",
        "message": "Investor KYC profile verified.",
        "trust_score": user.investor_trust_score,
        "is_accredited": user.is_accredited_investor,
    }


# ──────────────────────────────────────────────────────────────────────────────
# 3. Fundraising Rounds (Campaigns) CRUD & Governance
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/campaigns")
async def get_campaigns(user: User = Depends(get_current_user)):
    is_admin = getattr(user, "role", "founder") == "admin"
    all_campaigns = await Campaign.find_all().sort("-created_at").to_list()
    all_allocs = await RoundAllocation.find(RoundAllocation.status != "cancelled").to_list()

    allocs_by_campaign: Dict[str, List[RoundAllocation]] = {}
    for a in all_allocs:
        allocs_by_campaign.setdefault(a.campaign_id, []).append(a)

    visible = []
    for c in all_campaigns:
        is_owner = c.owner_id == str(user.id)
        if is_admin or is_owner or c.status in ("active", "completed"):
            c_allocs = allocs_by_campaign.get(str(c.id), [])
            summary = {
                "total_reserved": sum(a.amount for a in c_allocs),
                "settled_amount": sum(a.settled_amount for a in c_allocs if a.status == "completed"),
                "investor_count": len({a.investor_id for a in c_allocs}),
                "pending_settlements": sum(1 for a in c_allocs if a.status == "funds_pending"),
            }
            visible.append(_serialize_campaign(c, user, summary))

    return visible


@router.get("/campaigns/{campaign_id}")
async def get_campaign(campaign_id: str, user: User = Depends(get_current_user)):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")

    is_owner = campaign.owner_id == str(user.id)
    is_admin = getattr(user, "role", "founder") == "admin"
    if not (is_admin or is_owner or campaign.status in ("active", "completed")):
        raise HTTPException(status_code=403, detail="This fundraising round is not publicly active.")

    c_allocs = await RoundAllocation.find(
        RoundAllocation.campaign_id == campaign_id,
        RoundAllocation.status != "cancelled",
    ).to_list()
    summary = {
        "total_reserved": sum(a.amount for a in c_allocs),
        "settled_amount": sum(a.settled_amount for a in c_allocs if a.status == "completed"),
        "investor_count": len({a.investor_id for a in c_allocs}),
        "pending_settlements": sum(1 for a in c_allocs if a.status == "funds_pending"),
    }
    return _serialize_campaign(campaign, user, summary)


@router.post("/campaigns")
async def create_campaign(
    body: CampaignCreate,
    user: User = Depends(require_roles(["founder", "admin"])),
    db: Session = Depends(get_sql_db),
):
    is_admin = getattr(user, "role", "founder") == "admin"
    company = resolve_user_company(db, user, body.company_id)
    if not company and not is_admin:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please register your primary Company in My Company before launching a fundraising round.",
        )

    company_kyb_ok = bool(company and company.kyb_status == "verified")
    if not company_kyb_ok and not user.kyb_verified and not user.vetting_badge and not is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Corporate KYB verification is required before launching a fundraising round.",
        )

    if body.funding_goal <= 0 or body.valuation <= 0:
        raise HTTPException(status_code=400, detail="Funding goal and valuation must be positive numbers.")
    if body.deadline_days < 1 or body.deadline_days > 90:
        raise HTTPException(status_code=400, detail="Fundraising window duration must be between 1 and 90 days.")
    if body.min_investment <= 0 or body.max_investment < body.min_investment:
        raise HTTPException(status_code=400, detail="Invalid ticket bounds: ensure 0 < min_investment <= max_investment.")
    if body.max_investment > body.funding_goal:
        raise HTTPException(status_code=400, detail="Max ticket cannot exceed total funding goal.")
    if not (0 < body.equity_offered <= 100):
        raise HTTPException(status_code=400, detail="Equity offered must be between 0% and 100%.")

    # Validate Structured Use of Funds limits
    limits = {
        "product": 60,
        "gtm": 50,
        "operations": 40,
        "hiring": 50,
        "reserve": 20,
    }
    total_pct = 0
    for fund in body.use_of_funds:
        label = str(fund.get("label", "")).lower()
        pct = float(fund.get("pct", 0) or 0)
        total_pct += pct
        if label in limits and pct > limits[label]:
            raise HTTPException(
                status_code=400,
                detail=f"Use of Funds '{label}' exceeds maximum allowed threshold of {limits[label]}%.",
            )
    if round(total_pct, 2) != 100:
        raise HTTPException(
            status_code=400,
            detail="The sum of all Use of Funds categories must equal exactly 100%.",
        )

    if body.tranches:
        tranche_pct = sum(float(t.get("pct", 0) or 0) for t in body.tranches)
        if round(tranche_pct, 2) != 100:
            raise HTTPException(
                status_code=400,
                detail="Escrow release tranches must sum to exactly 100%.",
            )

    resolved_pitch_url = body.pitch_deck_url
    if body.pitch_deck_vault_doc_id:
        pitch_vdoc = await resolve_vault_document(
            body.pitch_deck_vault_doc_id,
            user,
            action="link_funding",
            details=f"Attached pitch deck {body.pitch_deck_vault_doc_id} to Funding Vault campaign",
        )
        resolved_pitch_url = vault_download_url(str(pitch_vdoc.id))

    campaign_docs: List[Dict[str, Any]] = []
    for raw_doc in body.documents:
        doc_entry = dict(raw_doc)
        v_id = doc_entry.get("vault_doc_id")
        if v_id:
            vdoc = await resolve_vault_document(
                str(v_id),
                user,
                action="link_funding",
                details=f"Attached {doc_entry.get('category', 'compliance')} doc {v_id} to Funding Vault campaign",
            )
            doc_entry["vault_doc_id"] = str(vdoc.id)
            doc_entry["name"] = doc_entry.get("name") or vdoc.title or vdoc.filename
            doc_entry["file_url"] = vault_download_url(str(vdoc.id))
            doc_entry["sha256_hash"] = vdoc.sha256_hash
        campaign_docs.append(doc_entry)

    if company and (company.compliance_docs or {}).get("cert_incorporation"):
        has_mca = any((d.get("category") or "").lower() == "mca" for d in campaign_docs)
        if not has_mca:
            inc_meta = company.compliance_docs["cert_incorporation"]
            inc_vault_id = inc_meta.get("vault_doc_id")
            if inc_vault_id:
                await resolve_vault_document(
                    str(inc_vault_id),
                    user,
                    action="link_funding",
                    details=f"Auto-attached Company cert_incorporation {inc_vault_id} to Funding Vault campaign",
                )
                inc_url = vault_download_url(str(inc_vault_id))
            else:
                inc_url = f"/api/v1/companies/{company.id}/documents/cert_incorporation"
            campaign_docs.append({
                "name": inc_meta.get("original_filename") or "Incorporation Certificate",
                "file_url": inc_url,
                "vault_doc_id": inc_vault_id,
                "sha256_hash": inc_meta.get("sha256_hash"),
                "category": "mca",
            })

    if len(campaign_docs) < 3:
        raise HTTPException(
            status_code=400,
            detail="At least 3 compliance documents (Incorporation/MCA, Cap Table, Financial Model/P&L) are required.",
        )
    for d in campaign_docs:
        url = d.get("file_url") or d.get("url") or ""
        if "mock-storage" in url:
            raise HTTPException(status_code=400, detail="Mock storage URLs are not permitted. Upload real documents.")

    opening = datetime.utcnow()
    if body.opening_date:
        try:
            opening = _naive_utc(datetime.fromisoformat(body.opening_date.replace("Z", "+00:00"))) or opening
        except Exception:
            pass

    closing = opening + timedelta(days=body.deadline_days)
    if body.closing_date:
        try:
            closing = _naive_utc(datetime.fromisoformat(body.closing_date.replace("Z", "+00:00"))) or closing
        except Exception:
            pass
    if closing <= opening:
        raise HTTPException(status_code=400, detail="Closing deadline must be after opening date.")

    normalized_tranches = [
        {
            "label": t.get("label", f"Tranche {i+1}"),
            "pct": float(t.get("pct", 0)),
            "status": t.get("status", "locked"),
            "proof_details": t.get("proof_details", ""),
            "proof_url": t.get("proof_url", ""),
        }
        for i, t in enumerate(body.tranches)
    ]

    campaign = Campaign(
        owner_id=str(user.id),
        owner_name=user.name,
        company_id=company.id if company else None,
        company_name=(
            company.company_name
            if company
            else (body.company_name or user.company or body.title)
        ).strip(),
        title=body.title.strip(),
        description=body.description.strip(),
        sector=(company.sector if company else body.sector).strip(),
        stage=(company.stage if company else body.stage).strip(),
        instrument_type=body.instrument_type.strip().lower(),
        cin_or_ein=(
            company.cin_or_ein if company else (body.cin_or_ein or user.reg_number or "")
        ).strip() or None,
        website_url=body.website_url or (company.website_url if company else None),
        pitch_deck_url=resolved_pitch_url,
        kyb_verified=bool((company and company.kyb_status == "verified") or user.kyb_verified or user.vetting_badge),
        funding_goal=body.funding_goal,
        min_threshold_percentage=body.min_threshold_percentage,
        equity_offered=body.equity_offered,
        safe_discount_pct=body.safe_discount_pct,
        use_of_funds=body.use_of_funds,
        tranches=normalized_tranches,
        documents=campaign_docs,
        shareholders=body.shareholders or [],
        financials=body.financials or {},
        status="active" if is_admin else "pending_approval",
        deadline=closing,
        valuation=body.valuation,
        min_investment=body.min_investment,
        max_investment=body.max_investment,
        opening_date=opening,
        closing_date=closing,
        duration_days=body.deadline_days,
        premium_level=body.premium_level or "free",
        approved_by=user.name if is_admin else None,
        approved_at=datetime.utcnow() if is_admin else None,
    )
    await campaign.insert()

    deal_room = DealRoom(
        campaign_id=str(campaign.id),
        documents=[
            {
                "name": doc.get("name"),
                "url": doc.get("file_url") or doc.get("url"),
                "vault_doc_id": doc.get("vault_doc_id"),
                "category": doc.get("category", "general"),
                "uploaded_at": datetime.utcnow().isoformat(),
            }
            for doc in campaign_docs
        ],
        due_diligence_tasks=[
            {"task_id": "kyb", "description": "Verify MCA / Corporate Registration & Directors", "status": "completed" if campaign.kyb_verified else "pending"},
            {"task_id": "cap", "description": "Audit Pre-Round Cap Table & Shareholding", "status": "pending"},
            {"task_id": "fin", "description": "Review 12-Month MIS, Burn & Runway Schedule", "status": "pending"},
            {"task_id": "tax", "description": "Confirm Statutory Tax & GST Compliance", "status": "pending"},
        ],
        audit_logs=[
            {
                "action": f"Raise Round initialized ({campaign.instrument_type.upper()}, goal ₹{campaign.funding_goal:,.0f}, window {body.deadline_days}d)",
                "user_id": str(user.id),
                "user_name": user.name,
                "timestamp": datetime.utcnow().isoformat(),
            }
        ],
    )
    await deal_room.insert()
    await _invalidate_funding_cache()

    cid = str(campaign.id)
    if not is_admin:
        await notify_admins(
            title=f"Raise Round Pending Approval · {campaign.company_name or campaign.title}",
            content=f"{user.name} submitted '{campaign.title}' (Goal ₹{campaign.funding_goal:,.0f}, {body.deadline_days}d window) for Admin Console approval.",
            notification_type="admin",
            link="/admin/fundraise",
        )
        await send_notification(
            user_id=str(user.id),
            title=f"Round Submitted for Review · {campaign.title}",
            content=f"Your {body.deadline_days}-day fundraising round is queued for Admin Console approval.",
            notification_type="funding_round",
            link=f"/funding/{cid}",
        )

    return _serialize_campaign(campaign, user)


@router.post("/campaigns/{campaign_id}/approve")
async def approve_campaign(
    campaign_id: str,
    body: Optional[ApproveCampaignRequest] = None,
    user: User = Depends(require_roles(["admin"])),
):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")

    now = datetime.utcnow()
    days = body.deadline_days if (body and body.deadline_days) else (getattr(campaign, "duration_days", 30) or 30)
    days = max(1, min(90, int(days)))
    closing = now + timedelta(days=days)

    campaign.status = "active"
    campaign.rejection_reason = None
    campaign.opening_date = now
    campaign.closing_date = closing
    campaign.deadline = closing
    campaign.duration_days = days
    campaign.approved_by = user.name
    campaign.approved_at = now
    await campaign.save()
    await _append_audit_log(
        campaign_id,
        f"Round approved by Admin {user.name} for {days}-day live capital intake (closes {closing.strftime('%d %b %Y %H:%M UTC')})",
        user,
    )
    await _invalidate_funding_cache()
    await _notify_campaign_participants(
        campaign,
        title=f"Raise Round Approved & Live · {campaign.company_name or campaign.title}",
        content=f"Approved by Admin for {days} days. Capital window closes on {closing.strftime('%d %b %Y %H:%M UTC')}.",
        notification_type="funding_round",
        include_owner=True,
    )
    await broadcast_deal_room_event(
        campaign_id,
        "campaign_status_changed",
        {
            "status": campaign.status,
            "opening_date": campaign.opening_date.isoformat(),
            "closing_date": campaign.closing_date.isoformat(),
            "seconds_remaining": int(days * 86400),
            "approved_by": user.name,
        },
    )
    return _serialize_campaign(campaign, user)


@router.post("/campaigns/{campaign_id}/reject")
async def reject_campaign(
    campaign_id: str,
    body: RejectCampaignRequest,
    user: User = Depends(require_roles(["admin"])),
):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")

    campaign.status = "rejected"
    campaign.rejection_reason = body.reason.strip()
    await campaign.save()
    await _append_audit_log(campaign_id, f"Round rejected by Admin compliance: {body.reason}", user)
    await _invalidate_funding_cache()
    await _notify_campaign_participants(
        campaign,
        title=f"Raise Round Declined · {campaign.company_name or campaign.title}",
        content=f"Admin compliance declined this round: {body.reason.strip()}",
        notification_type="funding_round",
        include_owner=True,
    )
    await broadcast_deal_room_event(
        campaign_id,
        "campaign_status_changed",
        {"status": "rejected", "rejection_reason": campaign.rejection_reason},
    )
    return _serialize_campaign(campaign, user)


@router.post("/campaigns/{campaign_id}/watch")
async def watch_campaign(campaign_id: str, user: User = Depends(get_current_user)):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    watchers = list(getattr(campaign, "watchers", None) or [])
    uid = str(user.id)
    if uid not in watchers:
        watchers.append(uid)
        campaign.watchers = watchers
        await campaign.save()
    return {"watching": True, "watchers_count": len(watchers)}


@router.delete("/campaigns/{campaign_id}/watch")
async def unwatch_campaign(campaign_id: str, user: User = Depends(get_current_user)):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    watchers = [w for w in (getattr(campaign, "watchers", None) or []) if w != str(user.id)]
    campaign.watchers = watchers
    await campaign.save()
    return {"watching": False, "watchers_count": len(watchers)}


@router.post("/campaigns/{campaign_id}/finalize")
async def admin_finalize_campaign(
    campaign_id: str,
    user: User = Depends(require_roles(["admin"])),
):
    return await finalize_campaign_outcome(campaign_id, actor_user=user, force=True)


@router.post("/campaigns/{campaign_id}/allocation/{allocation_id}/mark-refunded")
async def mark_allocation_refunded(
    campaign_id: str,
    allocation_id: str,
    body: Optional[MarkRefundRequest] = None,
    user: User = Depends(require_roles(["admin"])),
):
    async with get_campaign_lock(campaign_id):
        campaign = await Campaign.get(campaign_id)
        if not campaign:
            raise HTTPException(status_code=404, detail="Campaign not found.")
        allocation = await RoundAllocation.get(allocation_id)
        if not allocation or allocation.campaign_id != campaign_id:
            raise HTTPException(status_code=404, detail="Allocation not found.")
        if allocation.status == "refunded":
            return {"status": "refunded", "message": "Allocation already refunded."}
        if allocation.status != "refund_pending":
            raise HTTPException(status_code=400, detail="Allocation is not awaiting refund.")

        now = datetime.utcnow()
        allocation.status = "refunded"
        allocation.refund_reference = (body.refund_reference.strip() if body and body.refund_reference else None) or f"ADMIN-REF-{allocation_id[:10]}"
        allocation.refunded_at = now
        allocation.updated_at = now
        await allocation.save()

        refund_amt = float(allocation.settled_amount or allocation.amount or 0.0)
        campaign.escrow_balance = max(0.0, float(campaign.escrow_balance or 0.0) - refund_amt)
        await campaign.save()

        await _append_audit_log(
            campaign_id,
            f"Admin completed investor refund ₹{refund_amt:,.0f} (Ref: {allocation.refund_reference})",
            user,
        )
        await _invalidate_funding_cache()
        await send_notification(
            user_id=str(allocation.investor_id),
            title=f"Escrow Refund Completed · {campaign.company_name or campaign.title}",
            content=f"Your contribution of ₹{refund_amt:,.0f} has been refunded (Ref: {allocation.refund_reference}).",
            notification_type="payment",
            link=f"/funding/{campaign_id}/deal-room",
        )
        await broadcast_deal_room_event(
            campaign_id,
            "allocation_updated",
            {"allocation_id": allocation_id, "status": "refunded", "escrow_balance": campaign.escrow_balance},
        )
        return {"status": "refunded", "refund_reference": allocation.refund_reference}


@router.patch("/campaigns/{campaign_id}/financials")
async def update_campaign_financials(
    campaign_id: str,
    body: FinancialsUpdateRequest,
    user: User = Depends(get_current_user),
):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")

    is_owner = campaign.owner_id == str(user.id)
    is_admin = getattr(user, "role", "founder") == "admin"
    if not (is_owner or is_admin):
        raise HTTPException(status_code=403, detail="Only the round founder or an admin can update financial disclosures.")

    campaign.financials = {
        "mrr": body.mrr or 0.0,
        "arr": body.arr or ((body.mrr or 0.0) * 12.0),
        "burn_rate": body.burn_rate or 0.0,
        "runway_months": body.runway_months or 0.0,
        "paying_customers": body.paying_customers or 0,
        "mom_growth_pct": body.mom_growth_pct or 0.0,
        "gross_margin_pct": body.gross_margin_pct or 0.0,
        "fiscal_period": body.fiscal_period or datetime.utcnow().strftime("%b %Y"),
        "updated_at": datetime.utcnow().isoformat(),
    }
    await campaign.save()
    await _append_audit_log(
        campaign_id,
        f"Updated financial disclosures (MRR ₹{campaign.financials['mrr']:,.0f}, Runway {campaign.financials['runway_months']}m)",
        user,
    )
    return _serialize_campaign(campaign, user)


@router.post("/campaigns/{campaign_id}/offline-commitment")
async def add_offline_commitment(
    campaign_id: str,
    body: OfflineCommitmentRequest,
    user: User = Depends(get_current_user),
):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    if campaign.owner_id != str(user.id):
        raise HTTPException(status_code=403, detail="Only the campaign owner can register offline commitments.")
    if body.amount <= 0:
        raise HTTPException(status_code=400, detail="Commitment amount must be positive.")
    if not body.proof_url or "mock-storage" in body.proof_url:
        raise HTTPException(status_code=400, detail="A valid uploaded proof document URL is required.")

    campaign.offline_commitments.append({
        "amount": body.amount,
        "description": body.description.strip(),
        "proof_url": body.proof_url,
        "status": "pending",
        "created_at": datetime.utcnow().isoformat(),
    })
    await campaign.save()
    await _append_audit_log(campaign_id, f"Submitted offline commitment proof for ₹{body.amount:,.0f}", user)
    return _serialize_campaign(campaign, user)


@router.post("/campaigns/{campaign_id}/offline-commitment/{idx}/approve")
async def approve_offline_commitment(
    campaign_id: str,
    idx: int,
    user: User = Depends(require_roles(["admin"])),
):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    if idx < 0 or idx >= len(campaign.offline_commitments):
        raise HTTPException(status_code=400, detail="Invalid commitment index.")
    if campaign.offline_commitments[idx].get("status") == "approved":
        raise HTTPException(status_code=400, detail="Offline commitment already approved.")

    campaign.offline_commitments[idx]["status"] = "approved"
    campaign.offline_commitments[idx]["verified_by"] = user.name
    campaign.offline_commitments[idx]["verified_at"] = datetime.utcnow().isoformat()
    amt = float(campaign.offline_commitments[idx]["amount"])
    campaign.amount_raised += amt
    await campaign.save()
    await _append_audit_log(campaign_id, f"Admin verified offline commitment of ₹{amt:,.0f}", user)
    await _invalidate_funding_cache()
    return _serialize_campaign(campaign, user)


@router.post("/campaigns/{campaign_id}/flag")
async def flag_campaign(body: FlagRequest, campaign_id: str, user: User = Depends(get_current_user)):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")

    campaign.status = "frozen"
    campaign.flags.append({
        "reason": body.reason,
        "detail": body.detail,
        "reporter": user.name,
        "reporter_id": str(user.id),
        "timestamp": datetime.utcnow().isoformat(),
    })
    await campaign.save()
    await _append_audit_log(campaign_id, f"Compliance flag raised ({body.reason}) — round frozen", user)
    await _invalidate_funding_cache()
    await _notify_campaign_participants(
        campaign,
        title=f"Compliance Freeze · {campaign.company_name or campaign.title}",
        content=f"Round temporarily frozen following compliance flag ({body.reason}).",
        notification_type="funding_round",
        include_owner=True,
        notify_admin=True,
    )
    await broadcast_deal_room_event(
        campaign_id,
        "campaign_status_changed",
        {"status": "frozen", "reason": body.reason},
    )
    return _serialize_campaign(campaign, user)


# ──────────────────────────────────────────────────────────────────────────────
# 4. Milestone Escrow Release
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/campaigns/{campaign_id}/milestone/{idx}/request-release")
async def request_milestone_release(
    campaign_id: str,
    idx: int,
    body: MilestoneReleaseRequest,
    user: User = Depends(get_current_user),
):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    if campaign.owner_id != str(user.id):
        raise HTTPException(status_code=403, detail="Only campaign owner can request milestone release.")
    if idx < 0 or idx >= len(campaign.tranches):
        raise HTTPException(status_code=400, detail="Invalid milestone index.")
    if campaign.tranches[idx].get("status") == "released":
        raise HTTPException(status_code=400, detail="Milestone tranche has already been released.")

    campaign.tranches[idx]["status"] = "pending_review"
    campaign.tranches[idx]["proof_details"] = body.proof_details.strip()
    if body.proof_url:
        campaign.tranches[idx]["proof_url"] = body.proof_url
    campaign.tranches[idx]["requested_at"] = datetime.utcnow().isoformat()
    await campaign.save()

    label = campaign.tranches[idx].get("label", f"Tranche {idx + 1}")
    await _append_audit_log(campaign_id, f"Requested escrow release for milestone '{label}'", user)
    await notify_admins(
        title=f"Escrow Release Requested · {campaign.company_name or campaign.title}",
        content=f"{user.name} submitted proof for milestone '{label}' ({campaign.tranches[idx].get('pct', 0)}%).",
        notification_type="funding_round",
        link=f"/funding/{campaign_id}/deal-room",
    )
    await broadcast_deal_room_event(
        campaign_id,
        "milestone_updated",
        {"tranche_idx": idx, "status": "pending_review", "label": label},
    )
    return _serialize_campaign(campaign, user)


@router.post("/campaigns/{campaign_id}/milestone/{idx}/approve")
async def approve_milestone_release(
    campaign_id: str,
    idx: int,
    user: User = Depends(require_roles(["admin"])),
):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    if idx < 0 or idx >= len(campaign.tranches):
        raise HTTPException(status_code=400, detail="Invalid milestone index.")
    if campaign.tranches[idx].get("status") != "pending_review":
        raise HTTPException(status_code=400, detail="Milestone is not pending review.")

    pct = float(campaign.tranches[idx].get("pct", 0))
    release_amount = min(campaign.escrow_balance, campaign.amount_raised * (pct / 100.0))

    campaign.tranches[idx]["status"] = "released"
    campaign.tranches[idx]["released_amount"] = release_amount
    campaign.tranches[idx]["approved_by"] = user.name
    campaign.tranches[idx]["released_at"] = datetime.utcnow().isoformat()
    campaign.escrow_balance = max(0.0, campaign.escrow_balance - release_amount)
    await campaign.save()

    label = campaign.tranches[idx].get("label", f"Tranche {idx + 1}")
    await _append_audit_log(
        campaign_id,
        f"Approved escrow tranche release '{label}' (₹{release_amount:,.0f})",
        user,
    )
    await _invalidate_funding_cache()
    await _notify_campaign_participants(
        campaign,
        title=f"Escrow Tranche Released · {campaign.company_name or campaign.title}",
        content=f"Admin released ₹{release_amount:,.0f} for milestone '{label}'. Remaining escrow: ₹{campaign.escrow_balance:,.0f}.",
        notification_type="payment",
        include_owner=True,
    )
    await broadcast_deal_room_event(
        campaign_id,
        "milestone_updated",
        {
            "tranche_idx": idx,
            "status": "released",
            "label": label,
            "release_amount": release_amount,
            "escrow_balance": campaign.escrow_balance,
        },
    )
    return _serialize_campaign(campaign, user)


# ──────────────────────────────────────────────────────────────────────────────
# 5. Reservation-Based Allocation & Real Settlement Engine
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/campaigns/{campaign_id}/allocation")
async def reserve_allocation(
    campaign_id: str,
    body: AllocationCreateRequest,
    user: User = Depends(get_current_user),
):
    is_admin = getattr(user, "role", "founder") == "admin"
    if not user.kyc_verified and not is_admin:
        raise HTTPException(
            status_code=403,
            detail="Complete Investor KYC verification (/investor/verify) before reserving allocations.",
        )

    async with get_campaign_lock(campaign_id):
        campaign = await Campaign.get(campaign_id)
        if not campaign:
            raise HTTPException(status_code=404, detail="Fundraising round not found.")
        if campaign.owner_id == str(user.id) and not is_admin:
            raise HTTPException(
                status_code=403,
                detail="Founders cannot reserve allocations in their own fundraising round.",
            )

        if campaign.status != "active" and not is_admin:
            raise HTTPException(
                status_code=400,
                detail=f"This round is currently '{campaign.status}' and not accepting allocations.",
            )

        now = datetime.utcnow()
        closing_dt = _naive_utc(campaign.closing_date or campaign.deadline)
        if closing_dt and now >= closing_dt and not is_admin:
            raise HTTPException(
                status_code=400,
                detail="This fundraising window has closed and is no longer accepting new reservations.",
            )

        min_t = float(campaign.min_investment or 100000.0)
        max_t = float(campaign.max_investment or 1000000.0)
        if body.amount < min_t or body.amount > max_t:
            raise HTTPException(
                status_code=400,
                detail=f"Allocation must be between ₹{min_t:,.0f} and ₹{max_t:,.0f}.",
            )

        total_committed = await _sum_active_allocations(campaign_id)
        if total_committed + body.amount > campaign.funding_goal:
            remaining = max(0.0, campaign.funding_goal - total_committed)
            raise HTTPException(
                status_code=400,
                detail=f"Round pool cap exceeded. Only ₹{remaining:,.0f} remains available.",
            )

        implied_eq = round((body.amount / campaign.valuation) * 100.0, 4) if campaign.valuation > 0 else 0.0
        locked_until = min(now + timedelta(days=7), closing_dt) if closing_dt else (now + timedelta(days=7))

        allocation = RoundAllocation(
            campaign_id=campaign_id,
            investor_id=str(user.id),
            investor_name=user.name,
            investor_email=user.email,
            amount=body.amount,
            instrument_type=campaign.instrument_type,
            implied_equity_pct=implied_eq,
            status="soft_commitment",
            notes=body.notes,
            locked_until=locked_until,
        )
        await allocation.insert()

    new_reserved_total = total_committed + body.amount
    remaining_after = max(0.0, campaign.funding_goal - new_reserved_total)
    round_label = campaign.company_name or campaign.title

    async def _post_reserve_effects() -> None:
        await asyncio.gather(
            _append_audit_log(
                campaign_id,
                f"Reserved allocation of ₹{body.amount:,.0f} ({implied_eq:.4f}% indicative)",
                user,
            ),
            _invalidate_funding_cache(),
            send_notification(
                user_id=str(user.id),
                title=f"Allocation Reserved · {round_label}",
                content=f"Reserved ₹{body.amount:,.0f} ({implied_eq:.2f}% indicative). Settle before {locked_until.strftime('%d %b %Y %H:%M UTC')}.",
                notification_type="pledge",
                link=f"/funding/{campaign_id}/deal-room",
            ),
            send_notification(
                user_id=str(campaign.owner_id),
                title=f"New Allocation Reserved · {round_label}",
                content=f"{user.name} reserved ₹{body.amount:,.0f} ({implied_eq:.2f}% indicative). Pool remaining: ₹{remaining_after:,.0f}.",
                notification_type="pledge",
                link=f"/funding/{campaign_id}/deal-room",
            )
            if (campaign.owner_id and campaign.owner_id != str(user.id))
            else asyncio.sleep(0),
            broadcast_deal_room_event(
                campaign_id,
                "allocation_reserved",
                {
                    "allocation_id": str(allocation.id),
                    "amount": body.amount,
                    "implied_equity_pct": implied_eq,
                    "total_reserved": new_reserved_total,
                    "remaining_allocation": remaining_after,
                },
            ),
            return_exceptions=True,
        )

    _spawn_background(_post_reserve_effects())

    alloc_dict = allocation.model_dump()
    alloc_dict["id"] = str(allocation.id)
    return {
        "status": "success",
        "message": "Allocation reserved. Proceed to fund settlement via UPI App, Razorpay, or Escrow Wire before window close.",
        "allocation": alloc_dict,
    }


@router.delete("/campaigns/{campaign_id}/allocation/{allocation_id}")
async def cancel_allocation(
    campaign_id: str,
    allocation_id: str,
    user: User = Depends(get_current_user),
):
    async with get_campaign_lock(campaign_id):
        allocation = await RoundAllocation.get(allocation_id)
        if not allocation or allocation.campaign_id != campaign_id:
            raise HTTPException(status_code=404, detail="Allocation not found.")

        is_admin = getattr(user, "role", "founder") == "admin"
        if allocation.investor_id != str(user.id) and not is_admin:
            raise HTTPException(status_code=403, detail="Unauthorized to cancel this allocation.")
        if allocation.status == "completed":
            raise HTTPException(status_code=400, detail="Settled allocations cannot be cancelled.")

        allocation.status = "cancelled"
        allocation.updated_at = datetime.utcnow()
        await allocation.save()

    async def _post_cancel_effects() -> None:
        campaign = await Campaign.get(campaign_id)
        tasks = [
            _append_audit_log(campaign_id, f"Cancelled allocation reservation of ₹{allocation.amount:,.0f}", user),
            _invalidate_funding_cache(),
            broadcast_deal_room_event(
                campaign_id,
                "allocation_cancelled",
                {"allocation_id": allocation_id, "amount": allocation.amount},
            ),
        ]
        if campaign:
            tasks.append(
                _notify_campaign_participants(
                    campaign,
                    title=f"Allocation Slot Freed · {campaign.company_name or campaign.title}",
                    content=f"A ₹{allocation.amount:,.0f} reservation was withdrawn and returned to the round pool.",
                    notification_type="funding_round",
                    include_owner=True,
                    exclude_user_id=str(user.id),
                )
            )
        await asyncio.gather(*tasks, return_exceptions=True)

    _spawn_background(_post_cancel_effects())
    return {"status": "cancelled"}


@router.get("/my-allocations")
async def get_my_allocations(user: User = Depends(get_current_user)):
    """List the current user's active/settled escrow allocations across campaigns."""
    allocs = await RoundAllocation.find(
        RoundAllocation.investor_id == str(user.id),
        RoundAllocation.status != "cancelled",
    ).sort("-created_at").to_list()

    campaign_ids = list({a.campaign_id for a in allocs if a.campaign_id})
    campaigns_map: Dict[str, Campaign] = {}
    for cid in campaign_ids:
        try:
            c = await Campaign.get(cid)
            if c:
                campaigns_map[cid] = c
        except Exception:
            pass

    results = []
    for a in allocs:
        d = a.model_dump()
        d["id"] = str(a.id)
        camp = campaigns_map.get(a.campaign_id)
        d["campaign_title"] = camp.title if camp else "Venture Round"
        d["campaign_status"] = camp.status if camp else "active"
        results.append(d)
    return results


@router.get("/campaigns/{campaign_id}/allocations")
async def get_allocations_ledger(campaign_id: str, user: User = Depends(get_current_user)):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")

    allocations = await RoundAllocation.find(
        RoundAllocation.campaign_id == campaign_id
    ).sort("-created_at").to_list()

    is_owner = campaign.owner_id == str(user.id)
    is_admin = getattr(user, "role", "founder") == "admin"

    active_allocations = [a for a in allocations if a.status != "cancelled"]
    total_reserved = sum(a.amount for a in active_allocations)
    total_settled = sum(a.settled_amount for a in active_allocations if a.status == "completed")
    remaining = max(0.0, campaign.funding_goal - total_reserved)

    serialized = []
    for a in allocations:
        d = a.model_dump()
        d["id"] = str(a.id)
        is_self = a.investor_id == str(user.id)
        if not (is_owner or is_admin or is_self):
            d["investor_name"] = (a.investor_name[:2] + "***") if a.investor_name else "Investor"
            d["investor_email"] = None
            d["utr_reference"] = None
            d["payment_proof_url"] = None
        serialized.append(d)

    return {
        "total_goal": campaign.funding_goal,
        "total_reserved": total_reserved,
        "total_settled": total_settled,
        "remaining_allocation": remaining,
        "progress_percentage": round((total_reserved / campaign.funding_goal) * 100, 2) if campaign.funding_goal > 0 else 0,
        "settled_percentage": round((total_settled / campaign.funding_goal) * 100, 2) if campaign.funding_goal > 0 else 0,
        "allocations": serialized,
    }


@router.post("/campaigns/{campaign_id}/allocation/{allocation_id}/razorpay-order")
async def create_allocation_razorpay_order(
    campaign_id: str,
    allocation_id: str,
    user: User = Depends(require_roles(["investor", "admin"])),
):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found.")
    if campaign.status != "active":
        raise HTTPException(status_code=400, detail="Round is not active for settlement.")
    closing_dt = _naive_utc(campaign.closing_date or campaign.deadline)
    if closing_dt and datetime.utcnow() >= closing_dt:
        raise HTTPException(status_code=400, detail="Fundraising window has closed.")

    allocation = await RoundAllocation.get(allocation_id)
    if not allocation or allocation.campaign_id != campaign_id:
        raise HTTPException(status_code=404, detail="Allocation not found.")
    if allocation.investor_id != str(user.id):
        raise HTTPException(status_code=403, detail="Unauthorized to fund this allocation.")
    if allocation.status == "completed":
        raise HTTPException(status_code=400, detail="Allocation is already funded and settled.")

    from app.services.razorpay_service import create_razorpay_order
    try:
        order = await create_razorpay_order(
            amount=allocation.amount,
            receipt=f"alloc_{allocation_id[:16]}",
            notes={
                "type": "campaign_allocation",
                "campaign_id": campaign_id,
                "allocation_id": allocation_id,
                "investor_id": str(user.id),
            },
            manual_capture=False,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Razorpay order creation failed: {str(exc)}")

    allocation.razorpay_order_id = order["id"]
    allocation.payment_method = "razorpay"
    allocation.status = "funds_pending"
    allocation.updated_at = datetime.utcnow()
    await allocation.save()

    return {
        "order_id": order["id"],
        "key_id": order["key_id"],
        "amount": allocation.amount,
        "currency": "INR",
        "company_name": campaign.company_name or campaign.title,
    }


@router.post("/campaigns/{campaign_id}/allocation/{allocation_id}/verify-razorpay")
async def verify_allocation_razorpay(
    campaign_id: str,
    allocation_id: str,
    body: RazorpayVerifyAllocationRequest,
    user: User = Depends(require_roles(["investor", "admin"])),
):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found.")
    allocation = await RoundAllocation.get(allocation_id)
    if not allocation or allocation.campaign_id != campaign_id:
        raise HTTPException(status_code=404, detail="Allocation not found.")
    if allocation.investor_id != str(user.id):
        raise HTTPException(status_code=403, detail="Unauthorized.")
    if allocation.status == "completed":
        return {"status": "completed", "message": "Allocation already settled."}

    from app.services.razorpay_service import verify_razorpay_signature, fetch_payment

    if allocation.razorpay_order_id and allocation.razorpay_order_id != body.razorpay_order_id:
        raise HTTPException(status_code=400, detail="Order ID mismatch.")

    if not verify_razorpay_signature(
        body.razorpay_order_id,
        body.razorpay_payment_id,
        body.razorpay_signature,
    ):
        raise HTTPException(status_code=400, detail="Razorpay HMAC signature verification failed.")

    # Confirm payment status directly with Razorpay API
    try:
        rzp_payment = fetch_payment(body.razorpay_payment_id)
        if rzp_payment.get("status") not in ("captured", "authorized"):
            raise HTTPException(
                status_code=400,
                detail=f"Payment status is '{rzp_payment.get('status')}', expected captured.",
            )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Unable to confirm payment with Razorpay: {str(exc)}")

    allocation.razorpay_payment_id = body.razorpay_payment_id
    allocation.razorpay_signature = body.razorpay_signature
    allocation.payment_method = "razorpay"
    allocation.status = "completed"
    allocation.settled_amount = allocation.amount
    allocation.verified_by = "razorpay_hmac"
    allocation.verified_at = datetime.utcnow()
    allocation.updated_at = datetime.utcnow()
    await allocation.save()

    campaign.amount_raised += allocation.amount
    campaign.escrow_balance += allocation.amount
    campaign.investments.append({
        "allocation_id": allocation_id,
        "investor_id": str(user.id),
        "investor_name": user.name,
        "amount": allocation.amount,
        "method": "razorpay",
        "payment_ref": body.razorpay_payment_id,
        "timestamp": datetime.utcnow().isoformat(),
    })
    await campaign.save()

    await _append_audit_log(
        campaign_id,
        f"Settled ₹{allocation.amount:,.0f} via Razorpay ({body.razorpay_payment_id})",
        user,
    )
    await _invalidate_funding_cache()

    try:
        from app.services.email_service import send_investment_email
        asyncio.create_task(
            send_investment_email(
                email=user.email,
                name=user.name,
                campaign_title=campaign.title,
                amount=allocation.amount,
                equity_pct=allocation.implied_equity_pct,
                escrow_balance=campaign.escrow_balance,
            )
        )
    except Exception:
        pass

    await send_notification(
        user_id=str(user.id),
        title=f"Allocation Settled · {campaign.company_name or campaign.title}",
        content=f"₹{allocation.amount:,.0f} verified via Razorpay and credited to escrow.",
        notification_type="payment",
        link=f"/funding/{campaign_id}/deal-room",
    )
    if campaign.owner_id and campaign.owner_id != str(user.id):
        await send_notification(
            user_id=str(campaign.owner_id),
            title=f"Escrow Funded · {campaign.company_name or campaign.title}",
            content=f"{user.name} settled ₹{allocation.amount:,.0f} into round escrow (Total raised: ₹{campaign.amount_raised:,.0f}).",
            notification_type="payment",
            link=f"/funding/{campaign_id}/deal-room",
        )
    await broadcast_deal_room_event(
        campaign_id,
        "allocation_settled",
        {
            "allocation_id": allocation_id,
            "amount": allocation.amount,
            "amount_raised": campaign.amount_raised,
            "escrow_balance": campaign.escrow_balance,
        },
    )
    await _maybe_notify_threshold_reached(campaign)

    return {"status": "completed", "message": "Funds verified and credited to round escrow."}


@router.post("/campaigns/{campaign_id}/allocation/{allocation_id}/pay-upi")
async def pay_allocation_with_upi(
    campaign_id: str,
    allocation_id: str,
    body: UpiAllocationRequest,
    user: User = Depends(require_roles(["investor", "admin"])),
):
    """Settle a reserved allocation using a direct installed phone UPI app."""
    async with get_campaign_lock(campaign_id):
        campaign = await Campaign.get(campaign_id)
        if not campaign:
            raise HTTPException(status_code=404, detail="Campaign not found.")
        if campaign.status != "active":
            raise HTTPException(status_code=400, detail="Round is not active for UPI settlement.")
        closing_dt = _naive_utc(campaign.closing_date or campaign.deadline)
        if closing_dt and datetime.utcnow() >= closing_dt:
            raise HTTPException(status_code=400, detail="Fundraising window has closed.")

        allocation = await RoundAllocation.get(allocation_id)
        if not allocation or allocation.campaign_id != campaign_id:
            raise HTTPException(status_code=404, detail="Allocation not found.")
        if allocation.investor_id != str(user.id):
            raise HTTPException(status_code=403, detail="Unauthorized.")
        if allocation.status == "completed":
            return {"status": "completed", "message": "Allocation already settled."}

        ref_code = (body.txn_id or body.reference_id or "").strip()
        if len(ref_code) < 6:
            raise HTTPException(status_code=400, detail="Invalid UPI transaction reference.")

        is_instant = bool(body.upi_verified and body.txn_id)
        allocation.payment_method = "upi_app"
        allocation.utr_reference = ref_code
        allocation.razorpay_payment_id = ref_code
        allocation.updated_at = datetime.utcnow()

        if is_instant:
            allocation.status = "completed"
            allocation.settled_amount = allocation.amount
            allocation.verified_by = f"upi_sdk:{body.app_name or 'phone_upi'}"
            allocation.verified_at = datetime.utcnow()
            await allocation.save()

            campaign.amount_raised += allocation.amount
            campaign.escrow_balance += allocation.amount
            campaign.investments.append({
                "allocation_id": allocation_id,
                "investor_id": str(user.id),
                "investor_name": user.name,
                "amount": allocation.amount,
                "method": "upi_app",
                "payment_ref": ref_code,
                "timestamp": datetime.utcnow().isoformat(),
            })
            await campaign.save()
        else:
            allocation.status = "funds_pending"
            await allocation.save()

    async def _post_upi_effects() -> None:
        round_label = campaign.company_name or campaign.title
        status_msg = (
            f"Settled ₹{allocation.amount:,.0f} via UPI ({ref_code})"
            if is_instant
            else f"Submitted phone UPI payment ({ref_code}) for ₹{allocation.amount:,.0f} — awaiting reconciliation"
        )
        tasks = [
            _append_audit_log(campaign_id, status_msg, user),
            _invalidate_funding_cache(),
            broadcast_deal_room_event(
                campaign_id,
                "allocation_settled" if is_instant else "allocation_updated",
                {
                    "allocation_id": allocation_id,
                    "status": allocation.status,
                    "amount": allocation.amount,
                    "amount_raised": campaign.amount_raised,
                    "escrow_balance": campaign.escrow_balance,
                },
            ),
            send_notification(
                user_id=str(user.id),
                title=f"UPI {'Settled' if is_instant else 'Submitted'} · {round_label}",
                content=f"₹{allocation.amount:,.0f} via {body.app_name or 'UPI App'} (Ref: {ref_code}).",
                notification_type="payment",
                link=f"/funding/{campaign_id}/deal-room",
            ),
        ]
        if not is_instant:
            tasks.append(
                notify_admins(
                    title=f"UPI Allocation Reconciliation · {round_label}",
                    content=f"{user.name} paid ₹{allocation.amount:,.0f} via phone UPI (Ref: {ref_code}).",
                    notification_type="admin",
                    link=f"/funding/{campaign_id}/deal-room",
                )
            )
        if campaign.owner_id and campaign.owner_id != str(user.id):
            tasks.append(
                send_notification(
                    user_id=str(campaign.owner_id),
                    title=f"UPI Payment {'Settled' if is_instant else 'Pending'} · {round_label}",
                    content=f"{user.name} initiated ₹{allocation.amount:,.0f} via UPI App (Ref: {ref_code}).",
                    notification_type="payment",
                    link=f"/funding/{campaign_id}/deal-room",
                )
            )
        if is_instant:
            tasks.append(_maybe_notify_threshold_reached(campaign))
        await asyncio.gather(*tasks, return_exceptions=True)

    _spawn_background(_post_upi_effects())
    return {
        "status": allocation.status,
        "reference": ref_code,
        "message": (
            "UPI payment verified and credited to round escrow."
            if is_instant
            else "UPI payment recorded and queued for escrow reconciliation."
        ),
    }


@router.post("/campaigns/{campaign_id}/allocation/{allocation_id}/submit-wire")
async def submit_wire_settlement(
    campaign_id: str,
    allocation_id: str,
    body: WireSubmissionRequest,
    user: User = Depends(require_roles(["investor", "admin"])),
):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found.")
    if campaign.status != "active":
        raise HTTPException(status_code=400, detail="Round is not active for wire settlement.")
    closing_dt = _naive_utc(campaign.closing_date or campaign.deadline)
    if closing_dt and datetime.utcnow() >= closing_dt:
        raise HTTPException(status_code=400, detail="Fundraising window has closed.")
    allocation = await RoundAllocation.get(allocation_id)
    if not allocation or allocation.campaign_id != campaign_id:
        raise HTTPException(status_code=404, detail="Allocation not found.")
    if allocation.investor_id != str(user.id):
        raise HTTPException(status_code=403, detail="Unauthorized.")
    if allocation.status == "completed":
        raise HTTPException(status_code=400, detail="Allocation is already settled.")

    utr = body.utr_reference.strip()
    if len(utr) < 6:
        raise HTTPException(status_code=400, detail="Please enter a valid bank UTR / RTGS / NEFT reference number.")
    if not body.payment_proof_url or "mock-storage" in body.payment_proof_url:
        raise HTTPException(status_code=400, detail="Please upload a real bank transfer receipt.")

    allocation.payment_method = "bank_wire"
    allocation.utr_reference = utr
    allocation.payment_proof_url = body.payment_proof_url
    allocation.status = "funds_pending"
    if body.notes:
        allocation.notes = body.notes
    allocation.updated_at = datetime.utcnow()
    await allocation.save()

    await _append_audit_log(
        campaign_id,
        f"Submitted bank wire proof (UTR: {utr}) for ₹{allocation.amount:,.0f} — awaiting escrow verification",
        user,
    )
    await notify_admins(
        title=f"Bank Wire Awaiting Reconciliation · {campaign.company_name or campaign.title}",
        content=f"{user.name} submitted UTR {utr} for ₹{allocation.amount:,.0f}. Verify settlement in Admin Console.",
        notification_type="admin",
        link=f"/funding/{campaign_id}/deal-room",
    )
    if campaign.owner_id and campaign.owner_id != str(user.id):
        await send_notification(
            user_id=str(campaign.owner_id),
            title=f"Bank Wire Proof Submitted · {campaign.company_name or campaign.title}",
            content=f"{user.name} uploaded UTR {utr} (₹{allocation.amount:,.0f}) — awaiting admin escrow reconciliation.",
            notification_type="payment",
            link=f"/funding/{campaign_id}/deal-room",
        )
    await broadcast_deal_room_event(
        campaign_id,
        "allocation_updated",
        {"allocation_id": allocation_id, "status": "funds_pending", "amount": allocation.amount},
    )
    return {"status": "funds_pending", "message": "Wire transfer proof submitted for escrow verification."}


@router.post("/campaigns/{campaign_id}/allocation/{allocation_id}/verify-settlement")
async def verify_wire_settlement(
    campaign_id: str,
    allocation_id: str,
    user: User = Depends(require_roles(["admin"])),
):
    async with get_campaign_lock(campaign_id):
        campaign = await Campaign.get(campaign_id)
        if not campaign:
            raise HTTPException(status_code=404, detail="Campaign not found.")
        allocation = await RoundAllocation.get(allocation_id)
        if not allocation or allocation.campaign_id != campaign_id:
            raise HTTPException(status_code=404, detail="Allocation not found.")
        if allocation.status == "completed":
            return {"status": "completed", "message": "Already settled."}

        allocation.status = "completed"
        allocation.settled_amount = allocation.amount
        allocation.verified_by = user.name
        allocation.verified_at = datetime.utcnow()
        allocation.updated_at = datetime.utcnow()
        await allocation.save()

        campaign.amount_raised += allocation.amount
        campaign.escrow_balance += allocation.amount
        campaign.investments.append({
            "allocation_id": allocation_id,
            "investor_id": allocation.investor_id,
            "investor_name": allocation.investor_name,
            "amount": allocation.amount,
            "method": allocation.payment_method or "bank_wire",
            "payment_ref": allocation.utr_reference or allocation.razorpay_payment_id or allocation_id,
            "timestamp": datetime.utcnow().isoformat(),
        })
        await campaign.save()

        await _append_audit_log(
            campaign_id,
            f"Escrow verified settlement of ₹{allocation.amount:,.0f} ({allocation.utr_reference or 'verified'})",
            user,
        )
        await _invalidate_funding_cache()
        await send_notification(
            user_id=str(allocation.investor_id),
            title=f"Escrow Wire Verified · {campaign.company_name or campaign.title}",
            content=f"Your wire transfer of ₹{allocation.amount:,.0f} is reconciled and settled into round escrow.",
            notification_type="payment",
            link=f"/funding/{campaign_id}/deal-room",
        )
        if campaign.owner_id and campaign.owner_id != str(allocation.investor_id):
            await send_notification(
                user_id=str(campaign.owner_id),
                title=f"Escrow Wire Settled · {campaign.company_name or campaign.title}",
                content=f"Admin verified ₹{allocation.amount:,.0f} wire from {allocation.investor_name}. Total raised: ₹{campaign.amount_raised:,.0f}.",
                notification_type="payment",
                link=f"/funding/{campaign_id}/deal-room",
            )
        await broadcast_deal_room_event(
            campaign_id,
            "allocation_settled",
            {
                "allocation_id": allocation_id,
                "amount": allocation.amount,
                "amount_raised": campaign.amount_raised,
                "escrow_balance": campaign.escrow_balance,
            },
        )
        await _maybe_notify_threshold_reached(campaign)
        return {"status": "completed", "message": "Settlement verified and credited to escrow."}


@router.post("/campaigns/{campaign_id}/allocation/{allocation_id}/update-status")
async def update_allocation_status(
    campaign_id: str,
    allocation_id: str,
    body: AllocationStatusUpdateRequest,
    user: User = Depends(get_current_user),
):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Round not found")

    allocation = await RoundAllocation.get(allocation_id)
    if not allocation:
        raise HTTPException(status_code=404, detail="Allocation not found")

    is_owner = campaign.owner_id == str(user.id)
    is_admin = getattr(user, "role", "founder") == "admin"
    if not is_owner and not is_admin:
        raise HTTPException(status_code=403, detail="Unauthorized to manage allocations.")

    # Only admin can mark an allocation financially completed
    if body.status == "completed" and not is_admin:
        raise HTTPException(status_code=403, detail="Only escrow/admin can confirm financial settlement.")

    old_status = allocation.status
    allocation.status = body.status
    if body.locked_days:
        allocation.locked_until = datetime.utcnow() + timedelta(days=body.locked_days)
    allocation.updated_at = datetime.utcnow()
    await allocation.save()

    if body.status == "completed" and old_status != "completed":
        allocation.settled_amount = allocation.amount
        await allocation.save()
        campaign.amount_raised += allocation.amount
        campaign.escrow_balance += allocation.amount
        campaign.investments.append({
            "allocation_id": allocation_id,
            "investor_id": allocation.investor_id,
            "investor_name": allocation.investor_name,
            "amount": allocation.amount,
            "method": allocation.payment_method or "escrow_admin",
            "payment_ref": allocation.utr_reference or allocation_id,
            "timestamp": datetime.utcnow().isoformat(),
        })
        await campaign.save()
        await _invalidate_funding_cache()

    await _append_audit_log(
        campaign_id,
        f"Updated allocation status from '{old_status}' to '{body.status}'",
        user,
    )
    alloc_dict = allocation.model_dump()
    alloc_dict["id"] = str(allocation.id)
    return {"status": "success", "allocation": alloc_dict}


# ──────────────────────────────────────────────────────────────────────────────
# 6. Gated Deal Room Collaboration & Q&A Board
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/campaigns/{campaign_id}/deal-room")
async def get_deal_room(campaign_id: str, user: User = Depends(get_current_user)):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")

    deal_room = await DealRoom.find_one(DealRoom.campaign_id == campaign_id)
    if not deal_room:
        deal_room = DealRoom(
            campaign_id=campaign_id,
            documents=[
                {
                    "name": doc.get("name"),
                    "url": doc.get("file_url") or doc.get("url"),
                    "category": doc.get("category", "general"),
                    "uploaded_at": datetime.utcnow().isoformat(),
                }
                for doc in (campaign.documents or [])
            ],
        )
        await deal_room.insert()

    is_owner = campaign.owner_id == str(user.id)
    is_admin = getattr(user, "role", "founder") == "admin"
    has_signed_nda = str(user.id) in deal_room.signed_ndas or is_owner or is_admin

    deal_room.audit_logs.append({
        "action": f"Viewed Deal Room (NDA Signed: {has_signed_nda})",
        "user_id": str(user.id),
        "user_name": user.name,
        "timestamp": datetime.utcnow().isoformat(),
    })
    await deal_room.save()

    if not has_signed_nda:
        return {
            "campaign_id": campaign_id,
            "nda_required": True,
            "has_signed_nda": False,
            "company_name": campaign.company_name or campaign.title,
            "term_sheet_preview": "Gated by NDA",
        }

    return {
        "campaign_id": campaign_id,
        "nda_required": True,
        "has_signed_nda": True,
        "term_sheet_url": deal_room.term_sheet_url,
        "documents": deal_room.documents,
        "questions": deal_room.questions,
        "due_diligence_tasks": deal_room.due_diligence_tasks,
        "audit_logs": deal_room.audit_logs if (is_owner or is_admin) else [],
        "company_name": campaign.company_name or campaign.title,
    }


@router.post("/campaigns/{campaign_id}/deal-room/sign-nda")
async def sign_nda(
    campaign_id: str,
    body: NDASignRequest,
    user: User = Depends(get_current_user),
):
    if not body.confirm_full_name.strip() or len(body.confirm_full_name.strip()) < 2:
        raise HTTPException(status_code=400, detail="Full legal name is required for e-signature.")

    deal_room = await DealRoom.find_one(DealRoom.campaign_id == campaign_id)
    if not deal_room:
        raise HTTPException(status_code=404, detail="Deal room not active")

    if str(user.id) not in deal_room.signed_ndas:
        deal_room.signed_ndas.append(str(user.id))
        deal_room.audit_logs.append({
            "action": f"Executed Mutual NDA (e-Sign: {body.confirm_full_name.strip()})",
            "user_id": str(user.id),
            "user_name": user.name,
            "timestamp": datetime.utcnow().isoformat(),
        })
        await deal_room.save()
        campaign = await Campaign.get(campaign_id)
        if campaign and campaign.owner_id and campaign.owner_id != str(user.id):
            await send_notification(
                user_id=str(campaign.owner_id),
                title=f"New NDA Signed · {campaign.company_name or campaign.title}",
                content=f"{user.name} executed the mutual NDA and entered your Deal Room.",
                notification_type="funding_round",
                link=f"/funding/{campaign_id}/deal-room",
            )
        await broadcast_deal_room_event(
            campaign_id,
            "nda_signed",
            {"actor_name": user.name},
        )

    return {"status": "success", "message": "NDA signed successfully. Gated access granted."}


@router.post("/campaigns/{campaign_id}/deal-room/ask")
async def ask_question(
    campaign_id: str,
    body: QASubmissionRequest,
    user: User = Depends(get_current_user),
):
    deal_room = await DealRoom.find_one(DealRoom.campaign_id == campaign_id)
    if not deal_room:
        raise HTTPException(status_code=404, detail="Deal room not found")

    is_admin = getattr(user, "role", "founder") == "admin"
    if str(user.id) not in deal_room.signed_ndas and not is_admin:
        raise HTTPException(status_code=403, detail="NDA signature required to interact.")

    q_id = hashlib.md5(f"{user.id}_{datetime.utcnow().timestamp()}".encode()).hexdigest()[:8]
    deal_room.questions.append({
        "q_id": q_id,
        "investor_id": str(user.id),
        "investor_name": user.name,
        "question": body.question.strip(),
        "answer": None,
        "answered_at": None,
        "created_at": datetime.utcnow().isoformat(),
    })
    deal_room.audit_logs.append({
        "action": f"Posted diligence Q&A inquiry ({q_id})",
        "user_id": str(user.id),
        "user_name": user.name,
        "timestamp": datetime.utcnow().isoformat(),
    })
    await deal_room.save()

    try:
        campaign = await Campaign.get(campaign_id)
        if campaign and campaign.owner_id and campaign.owner_id != str(user.id):
            await send_notification(
                user_id=str(campaign.owner_id),
                title=f"New Deal Room Question · {campaign.title}",
                content=f"{user.name}: {body.question.strip()[:120]}",
                notification_type="funding_round",
                link=f"/funding/{campaign_id}/deal-room",
            )
    except Exception:
        pass
    await broadcast_deal_room_event(
        campaign_id,
        "qa_asked",
        {"q_id": q_id, "investor_name": user.name, "question": body.question.strip()},
    )

    return {"status": "success", "q_id": q_id}


@router.post("/campaigns/{campaign_id}/deal-room/answer/{q_id}")
async def answer_question(
    campaign_id: str,
    q_id: str,
    body: QAAnswerRequest,
    user: User = Depends(get_current_user),
):
    campaign = await Campaign.get(campaign_id)
    if not campaign or campaign.owner_id != str(user.id):
        raise HTTPException(status_code=403, detail="Only the round owner can answer questions.")

    deal_room = await DealRoom.find_one(DealRoom.campaign_id == campaign_id)
    if not deal_room:
        raise HTTPException(status_code=404, detail="Deal room not found")

    found = False
    asker_id = None
    for q in deal_room.questions:
        if q.get("q_id") == q_id:
            q["answer"] = body.answer.strip()
            q["answered_at"] = datetime.utcnow().isoformat()
            asker_id = q.get("investor_id")
            found = True
            break
    if not found:
        raise HTTPException(status_code=404, detail="Question not found")

    deal_room.audit_logs.append({
        "action": f"Answered diligence Q&A ({q_id})",
        "user_id": str(user.id),
        "user_name": user.name,
        "timestamp": datetime.utcnow().isoformat(),
    })
    await deal_room.save()

    await _notify_campaign_participants(
        campaign,
        title=f"Deal Room Q&A Answered · {campaign.title}",
        content=body.answer.strip()[:140],
        notification_type="funding_round",
        include_owner=False,
        exclude_user_id=str(user.id),
    )
    await broadcast_deal_room_event(
        campaign_id,
        "qa_answered",
        {"q_id": q_id, "answer": body.answer.strip()},
    )

    return {"status": "success"}


@router.post("/campaigns/{campaign_id}/deal-room/document")
async def share_document(
    campaign_id: str,
    body: DocumentUploadRequest,
    user: User = Depends(get_current_user),
):
    campaign = await Campaign.get(campaign_id)
    if not campaign or campaign.owner_id != str(user.id):
        raise HTTPException(status_code=403, detail="Only the round owner can share documents.")

    doc_url = (body.url or body.file_url or "").strip()
    if not doc_url or "mock-storage" in doc_url:
        raise HTTPException(
            status_code=400,
            detail="A real uploaded file URL is required (mock URLs are rejected).",
        )

    deal_room = await DealRoom.find_one(DealRoom.campaign_id == campaign_id)
    if not deal_room:
        raise HTTPException(status_code=404, detail="Deal room not found")

    doc_entry = {
        "name": body.name.strip(),
        "url": doc_url,
        "category": body.category,
        "uploaded_at": datetime.utcnow().isoformat(),
    }
    deal_room.documents.append(doc_entry)
    deal_room.audit_logs.append({
        "action": f"Uploaded diligence document: {body.name.strip()}",
        "user_id": str(user.id),
        "user_name": user.name,
        "timestamp": datetime.utcnow().isoformat(),
    })
    await deal_room.save()
    await _notify_campaign_participants(
        campaign,
        title=f"New Data Room Document · {campaign.company_name or campaign.title}",
        content=f"{user.name} published '{body.name.strip()}' ({body.category}).",
        notification_type="funding_round",
        include_owner=False,
        exclude_user_id=str(user.id),
    )
    await broadcast_deal_room_event(
        campaign_id,
        "document_shared",
        {"document": doc_entry},
    )
    return {"status": "success", "document": doc_entry}


# ──────────────────────────────────────────────────────────────────────────────
# 7. Quantitative & AI Underwriting Analysis
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/campaigns/{campaign_id}/deal-room/ai-report")
async def get_ai_report(campaign_id: str, user: User = Depends(get_current_user)):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")

    deal_room = await DealRoom.find_one(DealRoom.campaign_id == campaign_id)
    if not deal_room:
        raise HTTPException(status_code=404, detail="Deal room not found")

    is_admin = getattr(user, "role", "founder") == "admin"
    if str(user.id) not in deal_room.signed_ndas and campaign.owner_id != str(user.id) and not is_admin:
        raise HTTPException(status_code=403, detail="NDA signature required to view underwriting diligence.")

    app = await FundraiseApplication.find_one(FundraiseApplication.company_name == (campaign.company_name or campaign.title))
    app_details = {
        "company_name": campaign.company_name or campaign.title,
        "title": campaign.title,
        "sector": campaign.sector,
        "instrument_type": campaign.instrument_type,
        "valuation": campaign.valuation,
        "funding_goal": campaign.funding_goal,
        "equity_offered": campaign.equity_offered,
        "amount_raised": campaign.amount_raised,
        "min_threshold_percentage": campaign.min_threshold_percentage,
        "financials": campaign.financials or ({
            "mrr": app.mrr,
            "burn_rate": app.burn_rate,
            "runway_months": app.runway,
        } if app else {}),
        "documents": campaign.documents,
        "tranches": campaign.tranches,
        "shareholders": campaign.shareholders,
        "kyb_verified": campaign.kyb_verified,
        "cin_or_ein": campaign.cin_or_ein,
        "website_url": campaign.website_url or (app.website_url if app else None),
        "pitch_deck_url": campaign.pitch_deck_url or (app.pitch_deck_url if app else None),
    }

    return generate_ai_diligence_report(app_details)
