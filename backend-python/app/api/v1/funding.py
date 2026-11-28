from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from typing import List, Dict, Any, Optional
from datetime import datetime, timedelta
import asyncio
import hashlib
import re

from app.models.user import User
from app.models.schemas import CapTableRequest
from app.models.campaign import Campaign
from app.models.allocation import RoundAllocation
from app.models.deal_room import DealRoom
from app.models.fundraise_application import FundraiseApplication
from app.models.fundraise_session import FundraiseSession
from app.auth import get_current_user, require_roles
from app.services.cap_table_service import simulate_cap_table
from app.services.ai_diligence_service import generate_ai_diligence_report
from app.services.cache_service import cache_service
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
    company_name: Optional[str] = None
    title: str
    description: str
    sector: str = "Technology"
    stage: str = "Seed"
    instrument_type: str = "safe"  # safe | equity | ccd | revenue_share
    cin_or_ein: Optional[str] = None
    website_url: Optional[str] = None
    pitch_deck_url: Optional[str] = None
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

    if alloc_summary is not None:
        data["allocation_summary"] = alloc_summary

    return data


async def _append_audit_log(campaign_id: str, action: str, user: User):
    deal_room = await DealRoom.find_one(DealRoom.campaign_id == campaign_id)
    if deal_room:
        deal_room.audit_logs.append({
            "action": action,
            "user_id": str(user.id),
            "user_name": user.name,
            "timestamp": datetime.utcnow().isoformat(),
        })
        deal_room.updated_at = datetime.utcnow()
        await deal_room.save()


async def _invalidate_funding_cache():
    try:
        await cache_service.delete("funding:stats")
    except Exception:
        pass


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
async def create_campaign(body: CampaignCreate, user: User = Depends(require_roles(["founder", "admin"]))):
    is_admin = getattr(user, "role", "founder") == "admin"
    if not user.kyb_verified and not user.vetting_badge and not is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Corporate KYB verification is required before launching a fundraising round.",
        )

    if body.funding_goal <= 0 or body.valuation <= 0:
        raise HTTPException(status_code=400, detail="Funding goal and valuation must be positive numbers.")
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

    if len(body.documents) < 3:
        raise HTTPException(
            status_code=400,
            detail="At least 3 compliance documents (Incorporation/MCA, Cap Table, Financial Model/P&L) are required.",
        )
    for d in body.documents:
        url = d.get("file_url") or d.get("url") or ""
        if "mock-storage" in url:
            raise HTTPException(status_code=400, detail="Mock storage URLs are not permitted. Upload real documents.")

    opening = datetime.utcnow()
    if body.opening_date:
        try:
            opening = datetime.fromisoformat(body.opening_date.replace("Z", "+00:00"))
        except Exception:
            pass

    closing = datetime.utcnow() + timedelta(days=body.deadline_days)
    if body.closing_date:
        try:
            closing = datetime.fromisoformat(body.closing_date.replace("Z", "+00:00"))
        except Exception:
            pass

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
        company_name=(body.company_name or user.company or body.title).strip(),
        title=body.title.strip(),
        description=body.description.strip(),
        sector=body.sector.strip(),
        stage=body.stage.strip(),
        instrument_type=body.instrument_type.strip().lower(),
        cin_or_ein=(body.cin_or_ein or user.reg_number or "").strip() or None,
        website_url=body.website_url,
        pitch_deck_url=body.pitch_deck_url,
        kyb_verified=bool(user.kyb_verified or user.vetting_badge),
        funding_goal=body.funding_goal,
        min_threshold_percentage=body.min_threshold_percentage,
        equity_offered=body.equity_offered,
        safe_discount_pct=body.safe_discount_pct,
        use_of_funds=body.use_of_funds,
        tranches=normalized_tranches,
        documents=body.documents,
        shareholders=body.shareholders or [],
        financials=body.financials or {},
        status="active" if is_admin else "pending_approval",
        deadline=closing,
        valuation=body.valuation,
        min_investment=body.min_investment,
        max_investment=body.max_investment,
        opening_date=opening,
        closing_date=closing,
        premium_level=body.premium_level or "free",
    )
    await campaign.insert()

    deal_room = DealRoom(
        campaign_id=str(campaign.id),
        documents=[
            {
                "name": doc.get("name"),
                "url": doc.get("file_url") or doc.get("url"),
                "category": doc.get("category", "general"),
                "uploaded_at": datetime.utcnow().isoformat(),
            }
            for doc in body.documents
        ],
        due_diligence_tasks=[
            {"task_id": "kyb", "description": "Verify MCA / Corporate Registration & Directors", "status": "completed" if campaign.kyb_verified else "pending"},
            {"task_id": "cap", "description": "Audit Pre-Round Cap Table & Shareholding", "status": "pending"},
            {"task_id": "fin", "description": "Review 12-Month MIS, Burn & Runway Schedule", "status": "pending"},
            {"task_id": "tax", "description": "Confirm Statutory Tax & GST Compliance", "status": "pending"},
        ],
        audit_logs=[
            {
                "action": f"Raise Round initialized ({campaign.instrument_type.upper()}, goal ₹{campaign.funding_goal:,.0f})",
                "user_id": str(user.id),
                "user_name": user.name,
                "timestamp": datetime.utcnow().isoformat(),
            }
        ],
    )
    await deal_room.insert()
    await _invalidate_funding_cache()

    data = campaign.model_dump()
    data["id"] = str(campaign.id)
    return data


@router.post("/campaigns/{campaign_id}/approve")
async def approve_campaign(campaign_id: str, user: User = Depends(require_roles(["admin"]))):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")

    campaign.status = "active"
    campaign.rejection_reason = None
    await campaign.save()
    await _append_audit_log(campaign_id, "Round approved for live institutional capital intake", user)
    await _invalidate_funding_cache()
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
    await _append_audit_log(campaign_id, f"Round rejected by compliance: {body.reason}", user)
    await _invalidate_funding_cache()
    return _serialize_campaign(campaign, user)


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
    return _serialize_campaign(campaign, user)


# ──────────────────────────────────────────────────────────────────────────────
# 5. Reservation-Based Allocation & Real Settlement Engine
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/campaigns/{campaign_id}/allocation")
async def reserve_allocation(
    campaign_id: str,
    body: AllocationCreateRequest,
    user: User = Depends(require_roles(["investor", "admin"])),
):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Fundraising round not found.")

    is_admin = getattr(user, "role", "founder") == "admin"
    if campaign.status != "active" and not is_admin:
        raise HTTPException(
            status_code=400,
            detail=f"This round is currently '{campaign.status}' and not accepting allocations.",
        )

    if not user.kyc_verified and not is_admin:
        raise HTTPException(
            status_code=403,
            detail="Complete Investor KYC verification (/investor/verify) before reserving allocations.",
        )

    min_t = float(campaign.min_investment or 100000.0)
    max_t = float(campaign.max_investment or 1000000.0)
    if body.amount < min_t or body.amount > max_t:
        raise HTTPException(
            status_code=400,
            detail=f"Allocation must be between ₹{min_t:,.0f} and ₹{max_t:,.0f}.",
        )

    active_allocations = await RoundAllocation.find(
        RoundAllocation.campaign_id == campaign_id,
        RoundAllocation.status != "cancelled",
    ).to_list()
    total_committed = sum(a.amount for a in active_allocations)

    if total_committed + body.amount > campaign.funding_goal:
        remaining = max(0.0, campaign.funding_goal - total_committed)
        raise HTTPException(
            status_code=400,
            detail=f"Round pool cap exceeded. Only ₹{remaining:,.0f} remains available.",
        )

    implied_eq = round((body.amount / campaign.valuation) * 100.0, 4) if campaign.valuation > 0 else 0.0
    locked_until = datetime.utcnow() + timedelta(days=7)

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
    await _append_audit_log(
        campaign_id,
        f"Reserved allocation of ₹{body.amount:,.0f} ({implied_eq:.4f}% indicative)",
        user,
    )
    await _invalidate_funding_cache()

    try:
        from app.services.fcm_service import send_fcm_notification
        if campaign.owner_id and campaign.owner_id != str(user.id):
            await send_fcm_notification(
                campaign.owner_id,
                title=f"New Allocation Reserved · {campaign.title}",
                body=f"{user.name} reserved ₹{body.amount:,.0f} ({implied_eq:.2f}% indicative).",
                notification_type="pledge",
                data={"campaign_id": campaign_id, "link": f"/funding/{campaign_id}"},
            )
    except Exception:
        pass

    alloc_dict = allocation.model_dump()
    alloc_dict["id"] = str(allocation.id)
    return {
        "status": "success",
        "message": "Allocation reserved for 7 days. Proceed to fund settlement via Razorpay or Escrow Wire.",
        "allocation": alloc_dict,
    }


@router.delete("/campaigns/{campaign_id}/allocation/{allocation_id}")
async def cancel_allocation(
    campaign_id: str,
    allocation_id: str,
    user: User = Depends(get_current_user),
):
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
    await _append_audit_log(campaign_id, f"Cancelled allocation reservation of ₹{allocation.amount:,.0f}", user)
    await _invalidate_funding_cache()
    return {"status": "cancelled"}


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

    try:
        from app.services.fcm_service import send_fcm_notification
        await send_fcm_notification(
            str(user.id),
            title="Allocation Settled",
            body=f"₹{allocation.amount:,.0f} verified and credited to {campaign.title} escrow.",
            notification_type="payment",
            data={"campaign_id": campaign_id, "link": f"/funding/{campaign_id}"},
        )
        if campaign.owner_id and campaign.owner_id != str(user.id):
            await send_fcm_notification(
                campaign.owner_id,
                title=f"Escrow Funded · {campaign.title}",
                body=f"{user.name} settled ₹{allocation.amount:,.0f} into escrow.",
                notification_type="payment",
                data={"campaign_id": campaign_id, "link": f"/funding/{campaign_id}"},
            )
    except Exception:
        pass

    return {"status": "completed", "message": "Funds verified and credited to round escrow."}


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
    return {"status": "funds_pending", "message": "Wire transfer proof submitted for escrow verification."}


@router.post("/campaigns/{campaign_id}/allocation/{allocation_id}/verify-settlement")
async def verify_wire_settlement(
    campaign_id: str,
    allocation_id: str,
    user: User = Depends(require_roles(["admin"])),
):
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
            from app.services.fcm_service import send_fcm_notification
            await send_fcm_notification(
                campaign.owner_id,
                title=f"New Deal Room Question · {campaign.title}",
                body=f"{user.name}: {body.question.strip()[:90]}",
                notification_type="fundraise_session",
                data={"campaign_id": campaign_id, "link": f"/funding/{campaign_id}"},
            )
    except Exception:
        pass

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

    try:
        if asker_id and asker_id != str(user.id):
            from app.services.fcm_service import send_fcm_notification
            await send_fcm_notification(
                asker_id,
                title=f"Deal Room Reply · {campaign.title}",
                body=body.answer.strip()[:100],
                notification_type="fundraise_session",
                data={"campaign_id": campaign_id, "link": f"/funding/{campaign_id}"},
            )
    except Exception:
        pass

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
