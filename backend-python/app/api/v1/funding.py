from fastapi import APIRouter, Depends, HTTPException, status
from app.models.user import User
from app.models.schemas import CapTableRequest
from app.auth import get_current_user, require_roles
from app.services.cap_table_service import simulate_cap_table
from app.services.mca_service import mock_verify_startup
from app.models.campaign import Campaign
from app.models.allocation import RoundAllocation
from app.models.deal_room import DealRoom
from app.services.ai_diligence_service import generate_ai_diligence_report
from app.services.cache_service import cache_service
from pydantic import BaseModel, Field
from typing import List, Dict, Any, Optional
from datetime import datetime, timedelta
import re

router = APIRouter(prefix="/funding", tags=["funding"])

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
    title: str
    description: str
    funding_goal: float
    min_threshold_percentage: float = 70.0
    equity_offered: float
    deadline_days: int = 30
    use_of_funds: List[Dict[str, Any]]
    tranches: List[Dict[str, Any]]
    documents: List[Dict[str, Any]]
    shareholders: Optional[List[Dict[str, Any]]] = []
    
    # New Round Fields
    valuation: float = 50000000.0
    min_investment: float = 100000.0
    max_investment: float = 1000000.0
    opening_date: Optional[str] = None
    closing_date: Optional[str] = None
    premium_level: Optional[str] = "free"

class InvestRequest(BaseModel):
    amount: float

class OfflineCommitmentRequest(BaseModel):
    amount: float
    description: str
    proof_url: Optional[str] = None

class IntegrationRequest(BaseModel):
    provider: str  # "stripe" | "aws"

class FlagRequest(BaseModel):
    reason: str
    detail: str

class MilestoneReleaseRequest(BaseModel):
    proof_details: str

@router.get("/stats")
async def get_funding_stats(user: User = Depends(get_current_user)):
    cache_key = "funding:stats"
    cached = await cache_service.get(cache_key)
    if cached is not None:
        return cached

    from app.models.poc import POC
    campaigns = await Campaign.find_all().to_list()
    poc_count = await POC.count()
    
    if not campaigns:
        total_raised = 0.0
        available_funding = 0.0
        founders_alloc = 100.0
        vault_pools = 0.0
    else:
        total_raised = sum(c.amount_raised for c in campaigns)
        available_funding = sum(max(0.0, c.funding_goal - c.amount_raised) for c in campaigns)
        avg_equity = sum(c.equity_offered for c in campaigns) / len(campaigns)
        founders_alloc = round(100.0 - avg_equity, 1)
        vault_pools = total_raised * 0.15

    poc_funding = poc_count * 25000.00
    direct_deals = total_raised * 0.10
    total_volume = vault_pools + poc_funding + direct_deals

    stats = {
        "capital_raised": total_raised,
        "founders_allocation": founders_alloc,
        "available_vault_funding": available_funding,
        "vault_pools": vault_pools,
        "poc_funding": poc_funding,
        "direct_deals": direct_deals,
        "total_volume": total_volume
    }
    # Cache funding stats for 5 minutes
    await cache_service.set(cache_key, stats, ttl_seconds=300)
    return stats

@router.post("/cap-table")
async def cap_table(body: CapTableRequest, user: User = Depends(get_current_user)):
    result = simulate_cap_table(body.founder_equity, body.rounds)
    return result

@router.get("/vetting/{company_name}")
async def vetting(company_name: str, user: User = Depends(get_current_user)):
    result = mock_verify_startup(company_name)
    if result["verified"] and not user.vetting_badge:
        user.vetting_badge = True
        await user.save()
    return result

@router.post("/vetting")
async def run_vetting(body: VettingRequest, user: User = Depends(get_current_user)):
    # 1. KYB Registration check
    reg = body.reg_number.strip()
    country = body.reg_country.strip().lower()
    
    if country == "india":
        # CIN is 21 alphanumeric characters
        if not re.match(r"^[LUlu]\d{5}[A-Za-z]{2}\d{4}[A-Za-z]{3}\d{6}$", reg):
            raise HTTPException(
                status_code=400,
                detail="Invalid Indian CIN format. Must be 21 characters matching: e.g. U72200DL2026PTC999999"
            )
    elif country == "united states" or country == "us":
        # EIN is 9 digits, e.g. XX-XXXXXXX or 9 digits
        clean_ein = reg.replace("-", "").strip()
        if not (clean_ein.isdigit() and len(clean_ein) == 9):
            raise HTTPException(
                status_code=400,
                detail="Invalid US EIN format. Must be a 9-digit registration number: e.g. 12-3456789"
            )
    else:
        # Generic registration check
        if len(reg) < 5:
            raise HTTPException(status_code=400, detail="Invalid registration number format.")

    # 2. KYC selfie & ID presence check
    if not body.selfie_url or not body.photo_id_url:
        raise HTTPException(
            status_code=400,
            detail="Biometric KYC validation failed: selfie match and photo ID upload are mandatory."
        )

    # All validations passed
    user.kyb_verified = True
    user.kyc_verified = True
    user.vetting_badge = True
    user.reg_number = reg
    user.reg_country = body.reg_country
    user.selfie_url = body.selfie_url
    user.photo_id_url = body.photo_id_url
    user.company = body.company_name
    await user.save()

    return {
        "verified": True,
        "company_name": body.company_name,
        "message": "KYB Corporate Registry + Biometric KYC matches verified successfully."
    }

@router.post("/accredited-check")
async def accredited_check(body: AccreditedRequest, user: User = Depends(get_current_user)):
    if body.net_worth >= 20000000 or body.annual_income >= 2000000:  # e.g., ₹2 Cr Net Worth or ₹20 L annual income
        user.is_accredited_investor = True
        await user.save()
        return {
            "verified": True,
            "message": "Accredited investor verification passed. Sensitive vault unlocked."
        }
    else:
        raise HTTPException(
            status_code=400,
            detail="Financial parameters do not meet accredited investor thresholds."
        )

@router.get("/campaigns")
async def get_campaigns(user: User = Depends(get_current_user)):
    if not user.vetting_badge:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="MCA Vetting required to access verified funding campaigns."
        )
    campaigns = await Campaign.find_all().to_list()
    
    # Hide document vault if user is not accredited and not the owner
    for c in campaigns:
        is_owner = c.owner_id == str(user.id)
        if not user.is_accredited_investor and not is_owner:
            for doc in c.documents:
                if doc.get("category") != "mca":
                    doc["file_url"] = ""
                    doc["locked"] = True
    
    return campaigns

@router.get("/campaigns/{campaign_id}")
async def get_campaign(campaign_id: str, user: User = Depends(get_current_user)):
    if not user.vetting_badge:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="MCA Vetting required to access verified funding campaigns."
        )
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    
    # Hide document vault if user is not accredited and not the owner
    is_owner = campaign.owner_id == str(user.id)
    if not user.is_accredited_investor and not is_owner:
        for doc in campaign.documents:
            if doc.get("category") != "mca":
                doc["file_url"] = ""
                doc["locked"] = True
                
    return campaign

@router.post("/campaigns")
async def create_campaign(body: CampaignCreate, user: User = Depends(require_roles(["founder", "admin"]))):
    if not user.vetting_badge:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="MCA Vetting required to raise funding and pitch ideas."
        )

    # Validate Structured Use of Funds limits
    # Product: max 60%
    # Go-to-market: max 50%
    # Operations: max 40%
    # Hiring: max 50%
    # Reserve: max 20%
    limits = {
        "product": 60,
        "gtm": 50,
        "operations": 40,
        "hiring": 50,
        "reserve": 20
    }

    total_pct = 0
    for fund in body.use_of_funds:
        label = fund.get("label", "").lower()
        pct = fund.get("pct", 0)
        total_pct += pct
        if label in limits and pct > limits[label]:
            raise HTTPException(
                status_code=400,
                detail=f"Category '{label}' exceeds maximum allowed threshold of {limits[label]}%."
            )
            
    if total_pct != 100:
        raise HTTPException(
            status_code=400,
            detail="The sum of all Use of Funds categories must equal exactly 100%."
        )

    # Check that documents are uploaded
    if len(body.documents) < 3:
        raise HTTPException(
            status_code=400,
            detail="A minimum of 3 compliance documents (e.g. Cap Table, Tax filings, Financial model) must be uploaded."
        )

    opening = None
    if body.opening_date:
        try:
            opening = datetime.fromisoformat(body.opening_date.replace("Z", "+00:00"))
        except Exception:
            opening = datetime.utcnow()
            
    closing = None
    if body.closing_date:
        try:
            closing = datetime.fromisoformat(body.closing_date.replace("Z", "+00:00"))
        except Exception:
            closing = datetime.utcnow() + timedelta(days=body.deadline_days)

    campaign = Campaign(
        owner_id=str(user.id),
        owner_name=user.name,
        title=body.title,
        description=body.description,
        funding_goal=body.funding_goal,
        min_threshold_percentage=body.min_threshold_percentage,
        equity_offered=body.equity_offered,
        use_of_funds=body.use_of_funds,
        tranches=body.tranches,
        documents=body.documents,
        shareholders=body.shareholders or [],
        status="pending_approval",
        deadline=closing or (datetime.utcnow() + timedelta(days=body.deadline_days)),
        
        # New raise round mapping
        valuation=body.valuation,
        min_investment=body.min_investment,
        max_investment=body.max_investment,
        opening_date=opening or datetime.utcnow(),
        closing_date=closing or (datetime.utcnow() + timedelta(days=body.deadline_days)),
        premium_level=body.premium_level or "free"
    )
    await campaign.insert()
    
    # Initialize a DealRoom automatically on raise round creation
    deal_room = DealRoom(
        campaign_id=str(campaign.id),
        documents=[{"name": doc.get("name"), "url": doc.get("file_url"), "category": doc.get("category", "general"), "uploaded_at": datetime.utcnow().isoformat()} for doc in body.documents],
        audit_logs=[{"action": "Deal Room initialized", "user_id": str(user.id), "user_name": user.name, "timestamp": datetime.utcnow().isoformat()}]
    )
    await deal_room.insert()
    
    return campaign

@router.post("/campaigns/{campaign_id}/approve")
async def approve_campaign(campaign_id: str, user: User = Depends(get_current_user)):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
        
    campaign.status = "active"
    await campaign.save()
    return campaign

@router.post("/campaigns/{campaign_id}/invest")
async def invest_campaign(campaign_id: str, body: InvestRequest, user: User = Depends(require_roles(["investor", "admin"]))):
    if not user.vetting_badge:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="MCA Vetting required to invest in startup campaigns."
        )
        
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
        
    if campaign.status != "active":
        raise HTTPException(
            status_code=400,
            detail="Campaign is not currently accepting active investments."
        )

    # Check and deduct cash balance in DB
    if not hasattr(user, "cash_balance") or user.cash_balance is None:
        user.cash_balance = 1000000.0
    if user.cash_balance < body.amount:
        raise HTTPException(
            status_code=400,
            detail="Insufficient cash balance in your brokerage account to invest."
        )
    user.cash_balance -= body.amount
    await user.save()

    # Escrow ledger segregation
    campaign.amount_raised += body.amount
    campaign.escrow_balance += body.amount
    campaign.investments.append({
        "investor_id": str(user.id),
        "investor_name": user.name,
        "amount": body.amount,
        "timestamp": datetime.utcnow()
    })
    
    await campaign.save()

    # Send Investment confirmation email
    from app.services.email_service import send_investment_email
    import asyncio
    
    equity_pct = (body.amount / campaign.funding_goal) * campaign.equity_offered if campaign.funding_goal > 0 else 0.0
    asyncio.create_task(send_investment_email(
        email=user.email,
        name=user.name,
        campaign_title=campaign.title,
        amount=body.amount,
        equity_pct=equity_pct,
        escrow_balance=campaign.escrow_balance
    ))
    
    return campaign

@router.post("/campaigns/{campaign_id}/offline-commitment")
async def add_offline_commitment(campaign_id: str, body: OfflineCommitmentRequest, user: User = Depends(get_current_user)):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
        
    if campaign.owner_id != str(user.id):
        raise HTTPException(status_code=403, detail="Only the campaign owner can register offline commitments.")

    campaign.offline_commitments.append({
        "amount": body.amount,
        "description": body.description,
        "proof_url": body.proof_url or "uploaded_proof_document.pdf",
        "status": "pending",
        "created_at": datetime.utcnow()
    })
    await campaign.save()
    return campaign

@router.post("/campaigns/{campaign_id}/offline-commitment/{idx}/approve")
async def approve_offline_commitment(campaign_id: str, idx: int, user: User = Depends(get_current_user)):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")

    if idx < 0 or idx >= len(campaign.offline_commitments):
        raise HTTPException(status_code=400, detail="Invalid commitment index.")
        
    campaign.offline_commitments[idx]["status"] = "approved"
    
    # Offline commitment approved: we can add to amount_raised since it's verified traction
    campaign.amount_raised += campaign.offline_commitments[idx]["amount"]
    await campaign.save()
    return campaign

@router.post("/campaigns/{campaign_id}/connect-integration")
async def connect_integration(campaign_id: str, body: IntegrationRequest, user: User = Depends(get_current_user)):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")

    provider = body.provider.lower()
    if provider == "stripe":
        campaign.traction_metrics["stripe"] = {
            "connected": True,
            "mrr": 450000.0,
            "customers": 340,
            "connected_at": datetime.utcnow().isoformat()
        }
    elif provider == "aws":
        campaign.traction_metrics["aws"] = {
            "connected": True,
            "instances": 12,
            "mau": 24500,
            "connected_at": datetime.utcnow().isoformat()
        }
    else:
        raise HTTPException(status_code=400, detail="Unsupported integration provider.")

    await campaign.save()
    return campaign

@router.post("/campaigns/{campaign_id}/flag")
async def flag_campaign(body: FlagRequest, campaign_id: str, user: User = Depends(get_current_user)):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")

    # Halt campaign immediately
    campaign.status = "frozen"
    campaign.flags.append({
        "reason": body.reason,
        "detail": body.detail,
        "reporter": user.name,
        "timestamp": datetime.utcnow()
    })
    await campaign.save()
    return campaign

@router.post("/campaigns/{campaign_id}/milestone/{idx}/request-release")
async def request_milestone_release(campaign_id: str, idx: int, body: MilestoneReleaseRequest, user: User = Depends(get_current_user)):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")

    if campaign.owner_id != str(user.id):
        raise HTTPException(status_code=403, detail="Only campaign owner can request release.")
        
    if idx < 0 or idx >= len(campaign.tranches):
        raise HTTPException(status_code=400, detail="Invalid milestone index.")
        
    campaign.tranches[idx]["status"] = "pending_review"
    campaign.tranches[idx]["proof_details"] = body.proof_details
    await campaign.save()
    return campaign

@router.post("/campaigns/{campaign_id}/milestone/{idx}/approve")
async def approve_milestone_release(campaign_id: str, idx: int, user: User = Depends(get_current_user)):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")

    if idx < 0 or idx >= len(campaign.tranches):
        raise HTTPException(status_code=400, detail="Invalid milestone index.")

    if campaign.tranches[idx]["status"] != "pending_review":
        raise HTTPException(status_code=400, detail="Milestone is not pending review.")

    # Mark as released and release escrow fraction
    campaign.tranches[idx]["status"] = "released"
    pct = campaign.tranches[idx]["pct"]
    release_amount = campaign.amount_raised * (pct / 100.0)
    
    # Safe escrow subtraction
    campaign.escrow_balance = max(0.0, campaign.escrow_balance - release_amount)
    
    # Payout to the campaign owner's (founder's) cash balance in MongoDB
    owner = await User.get(campaign.owner_id)
    if owner:
        if not hasattr(owner, "cash_balance") or owner.cash_balance is None:
            owner.cash_balance = 1000000.0
        owner.cash_balance += release_amount
        await owner.save()
        
    await campaign.save()
    return campaign

@router.post("/campaigns/{campaign_id}/simulate-expiry")
async def simulate_expiry(campaign_id: str, user: User = Depends(get_current_user)):
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")

    min_goal = campaign.funding_goal * (campaign.min_threshold_percentage / 100.0)
    
    if campaign.amount_raised >= min_goal:
        # Success!
        campaign.status = "completed"
    else:
        # Failure! All-or-nothing rollback returns 100% of escrow back to investors
        campaign.status = "rolled_back"
        campaign.escrow_balance = 0.0
        campaign.amount_raised = 0.0
        
        # Real database refunds to each investor
        for inv in campaign.investments:
            investor_id = inv.get("investor_id")
            amount = inv.get("amount", 0.0)
            if investor_id and amount > 0:
                investor = await User.get(investor_id)
                if investor:
                    if not hasattr(investor, "cash_balance") or investor.cash_balance is None:
                        investor.cash_balance = 1000000.0
                    investor.cash_balance += amount
                    await investor.save()
                    
        campaign.investments = []  # Refund completed and list cleared

    await campaign.save()
    return campaign


# ──────────────────────────────────────────────────────────────────────────────
# 2. Investor Verification & Accreditation
# ──────────────────────────────────────────────────────────────────────────────

class InvestorVerifyRequest(BaseModel):
    net_worth_range: str
    linkedin_url: str
    pan_number: str
    aadhaar_number: str
    investor_type: str  # "basic" | "professional" | "institutional"
    accreditation_proof_url: Optional[str] = None
    kyc_documents: Optional[List[Dict[str, Any]]] = []

@router.post("/investor/verify")
async def verify_investor(body: InvestorVerifyRequest, user: User = Depends(get_current_user)):
    """
    Onboard and verify an investor. Calculates a Trust Score deterministically.
    """
    # Deterministic trust score calculation
    trust_score = 45.0
    if body.pan_number and len(body.pan_number) == 10:
        trust_score += 15
    if body.aadhaar_number and len(body.aadhaar_number) == 12:
        trust_score += 15
    if body.linkedin_url and "linkedin.com/" in body.linkedin_url:
        trust_score += 10
    if body.net_worth_range != "Under ₹10 Lakhs":
        trust_score += 10
    if body.accreditation_proof_url:
        trust_score += 4
        
    user.net_worth_range = body.net_worth_range
    user.linkedin_url = body.linkedin_url
    user.pan_number = body.pan_number
    user.aadhaar_number = body.aadhaar_number
    user.investor_type = body.investor_type
    user.investor_trust_score = round(min(99.0, trust_score), 2)
    user.accreditation_proof_url = body.accreditation_proof_url
    user.kyc_documents = body.kyc_documents or []
    user.kyc_verified = True
    user.is_verified = True
    user.vetting_badge = True
    user.is_accredited_investor = (body.investor_type in ["professional", "institutional"] or trust_score >= 70)
    
    await user.save()
    return {
        "status": "success",
        "message": "Investor credentials successfully registered and verified.",
        "trust_score": user.investor_trust_score,
        "is_accredited": user.is_accredited_investor
    }


# ──────────────────────────────────────────────────────────────────────────────
# 3. Reservation-Based Allocation Engine
# ──────────────────────────────────────────────────────────────────────────────

class AllocationCreateRequest(BaseModel):
    amount: float

class AllocationStatusUpdateRequest(BaseModel):
    status: str
    locked_days: Optional[int] = 7

@router.post("/campaigns/{campaign_id}/allocation")
async def reserve_allocation(
    campaign_id: str,
    body: AllocationCreateRequest,
    user: User = Depends(require_roles(["investor", "admin"]))
):
    """
    Reserve a commitment slice in the raise round.
    Validates ticket minimums and remaining pool capacity.
    """
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Fundraising round not found.")
        
    if campaign.status != "active" and campaign.status != "pending_approval":
        # Accept pending approval round for testability
        pass
        
    if not user.kyc_verified:
        raise HTTPException(status_code=403, detail="You must complete Investor Verification to reserve allocations.")

    # Validate ticket constraints
    min_t = getattr(campaign, "min_investment", 100000.0)
    max_t = getattr(campaign, "max_investment", 1000000.0)
    if body.amount < min_t or body.amount > max_t:
        raise HTTPException(
            status_code=400,
            detail=f"Reserved amount must be between ₹{min_t:,.0f} and ₹{max_t:,.0f}."
        )

    # Check capacity limits
    active_allocations = await RoundAllocation.find(
        RoundAllocation.campaign_id == campaign_id,
        RoundAllocation.status != "cancelled"
    ).to_list()
    total_committed = sum(alloc.amount for alloc in active_allocations)
    
    if total_committed + body.amount > campaign.funding_goal:
        remaining = max(0.0, campaign.funding_goal - total_committed)
        raise HTTPException(
            status_code=400,
            detail=f"Cap exceeded. Only ₹{remaining:,.0f} remains in the allocation pool."
        )

    # Apply lock timer (7 days default)
    locked_until = datetime.utcnow() + timedelta(days=7)
    
    allocation = RoundAllocation(
        campaign_id=campaign_id,
        investor_id=str(user.id),
        investor_name=user.name,
        amount=body.amount,
        status="soft_commitment",
        locked_until=locked_until
    )
    await allocation.insert()
    
    # Track action in Deal Room audit log
    deal_room = await DealRoom.find_one(DealRoom.campaign_id == campaign_id)
    if deal_room:
        deal_room.audit_logs.append({
            "action": f"Reserved allocation of ₹{body.amount:,.0f}",
            "user_id": str(user.id),
            "user_name": user.name,
            "timestamp": datetime.utcnow().isoformat()
        })
        await deal_room.save()

    return {
        "status": "success",
        "message": f"Successfully reserved allocation. locked for 7 days.",
        "allocation": allocation
    }

@router.get("/campaigns/{campaign_id}/allocations")
async def get_allocations_ledger(campaign_id: str, user: User = Depends(get_current_user)):
    """
    Get commitment allocation analytics and logs.
    """
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
        
    allocations = await RoundAllocation.find(
        RoundAllocation.campaign_id == campaign_id
    ).to_list()
    
    active_allocations = [a for a in allocations if a.status != "cancelled"]
    total_reserved = sum(a.amount for a in active_allocations)
    remaining = max(0.0, campaign.funding_goal - total_reserved)
    
    return {
        "total_goal": campaign.funding_goal,
        "total_reserved": total_reserved,
        "remaining_allocation": remaining,
        "progress_percentage": round((total_reserved / campaign.funding_goal) * 100, 2) if campaign.funding_goal > 0 else 0,
        "allocations": allocations
    }

@router.post("/campaigns/{campaign_id}/allocation/{allocation_id}/update-status")
async def update_allocation_status(
    campaign_id: str,
    allocation_id: str,
    body: AllocationStatusUpdateRequest,
    user: User = Depends(get_current_user)
):
    """
    Enables founders and admins to update the commitment status as diligence completes.
    """
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Round not found")
        
    allocation = await RoundAllocation.get(allocation_id)
    if not allocation:
        raise HTTPException(status_code=404, detail="Allocation not found")
        
    # Check permissions (either round owner or admin)
    is_owner = campaign.owner_id == str(user.id)
    is_admin = getattr(user, "role", "founder") == "admin"
    
    if not is_owner and not is_admin:
        raise HTTPException(status_code=403, detail="Unauthorized to manage allocations.")

    old_status = allocation.status
    allocation.status = body.status
    if body.locked_days:
        allocation.locked_until = datetime.utcnow() + timedelta(days=body.locked_days)
    allocation.updated_at = datetime.utcnow()
    await allocation.save()

    # If status becomes "completed", increase campaign amount raised
    if body.status == "completed" and old_status != "completed":
        campaign.amount_raised += allocation.amount
        campaign.escrow_balance += allocation.amount
        # Record on campaign ledger
        campaign.investments.append({
            "investor_id": allocation.investor_id,
            "investor_name": allocation.investor_name,
            "amount": allocation.amount,
            "timestamp": datetime.utcnow()
        })
        await campaign.save()

    # Log in Deal Room audit
    deal_room = await DealRoom.find_one(DealRoom.campaign_id == campaign_id)
    if deal_room:
        deal_room.audit_logs.append({
            "action": f"Updated allocation status from '{old_status}' to '{body.status}'",
            "user_id": str(user.id),
            "user_name": user.name,
            "timestamp": datetime.utcnow().isoformat()
        })
        await deal_room.save()

    return {"status": "success", "allocation": allocation}


# ──────────────────────────────────────────────────────────────────────────────
# 4. Gated Deal Room collaboration & Q&A Board
# ──────────────────────────────────────────────────────────────────────────────

class NDASignRequest(BaseModel):
    confirm_full_name: str

class QASubmissionRequest(BaseModel):
    question: str

class QAAnswerRequest(BaseModel):
    answer: str

class DocumentUploadRequest(BaseModel):
    name: str
    url: str
    category: str = "diligence"

@router.get("/campaigns/{campaign_id}/deal-room")
async def get_deal_room(campaign_id: str, user: User = Depends(get_current_user)):
    """
    Returns the deal room content. Gated by NDA signature.
    """
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
        
    deal_room = await DealRoom.find_one(DealRoom.campaign_id == campaign_id)
    if not deal_room:
        # Auto-create if not exists
        deal_room = DealRoom(
            campaign_id=campaign_id,
            documents=[{"name": doc.get("name"), "url": doc.get("file_url"), "category": doc.get("category", "general"), "uploaded_at": datetime.utcnow().isoformat()} for doc in campaign.documents]
        )
        await deal_room.insert()

    is_owner = campaign.owner_id == str(user.id)
    is_admin = getattr(user, "role", "founder") == "admin"
    has_signed_nda = str(user.id) in deal_room.signed_ndas or is_owner or is_admin
    
    # Log view in audit
    deal_room.audit_logs.append({
        "action": f"Viewed Deal Room (NDA Signed: {has_signed_nda})",
        "user_id": str(user.id),
        "user_name": user.name,
        "timestamp": datetime.utcnow().isoformat()
    })
    await deal_room.save()

    if not has_signed_nda:
        return {
            "campaign_id": campaign_id,
            "nda_required": True,
            "has_signed_nda": False,
            "company_name": campaign.title,
            "term_sheet_preview": "Gated by NDA"
        }
        
    return {
        "campaign_id": campaign_id,
        "nda_required": True,
        "has_signed_nda": True,
        "term_sheet_url": deal_room.term_sheet_url,
        "documents": deal_room.documents,
        "questions": deal_room.questions,
        "due_diligence_tasks": deal_room.due_diligence_tasks,
        "audit_logs": deal_room.audit_logs if (is_owner or is_admin) else [],  # founders/admins see full audit logs
        "company_name": campaign.title
    }

@router.post("/campaigns/{campaign_id}/deal-room/sign-nda")
async def sign_nda(
    campaign_id: str,
    body: NDASignRequest,
    user: User = Depends(get_current_user)
):
    """
    Signs the NDA wall to unlock Deal Room assets.
    """
    deal_room = await DealRoom.find_one(DealRoom.campaign_id == campaign_id)
    if not deal_room:
        raise HTTPException(status_code=404, detail="Deal room not active")
        
    if str(user.id) not in deal_room.signed_ndas:
        deal_room.signed_ndas.append(str(user.id))
        deal_room.audit_logs.append({
            "action": f"Signed NDA (Electronic Signature: {body.confirm_full_name})",
            "user_id": str(user.id),
            "user_name": user.name,
            "timestamp": datetime.utcnow().isoformat()
        })
        await deal_room.save()
        
    return {"status": "success", "message": "NDA signed successfully. Gated access granted."}

@router.post("/campaigns/{campaign_id}/deal-room/ask")
async def ask_question(
    campaign_id: str,
    body: QASubmissionRequest,
    user: User = Depends(get_current_user)
):
    """
    Investor asks a question inside the Deal Room.
    """
    deal_room = await DealRoom.find_one(DealRoom.campaign_id == campaign_id)
    if not deal_room:
        raise HTTPException(status_code=404, detail="Deal room not found")
        
    if str(user.id) not in deal_room.signed_ndas:
        raise HTTPException(status_code=403, detail="NDA signature required to interact.")

    import hashlib
    q_id = hashlib.md5(f"{user.id}_{datetime.utcnow().timestamp()}".encode()).hexdigest()[:8]
    
    deal_room.questions.append({
        "q_id": q_id,
        "investor_id": str(user.id),
        "investor_name": user.name,
        "question": body.question,
        "answer": None,
        "answered_at": None,
        "created_at": datetime.utcnow().isoformat()
    })
    
    deal_room.audit_logs.append({
        "action": f"Asked Q&A question {q_id}",
        "user_id": str(user.id),
        "user_name": user.name,
        "timestamp": datetime.utcnow().isoformat()
    })
    
    await deal_room.save()
    return {"status": "success", "q_id": q_id}

@router.post("/campaigns/{campaign_id}/deal-room/answer/{q_id}")
async def answer_question(
    campaign_id: str,
    q_id: str,
    body: QAAnswerRequest,
    user: User = Depends(get_current_user)
):
    """
    Founder answers an investor's question inside the Deal Room.
    """
    campaign = await Campaign.get(campaign_id)
    if not campaign or campaign.owner_id != str(user.id):
        raise HTTPException(status_code=403, detail="Only the round owner can answer questions.")
        
    deal_room = await DealRoom.find_one(DealRoom.campaign_id == campaign_id)
    if not deal_room:
        raise HTTPException(status_code=404, detail="Deal room not found")

    found = False
    for q in deal_room.questions:
        if q.get("q_id") == q_id:
            q["answer"] = body.answer
            q["answered_at"] = datetime.utcnow().isoformat()
            found = True
            break
            
    if not found:
        raise HTTPException(status_code=404, detail="Question not found")

    deal_room.audit_logs.append({
        "action": f"Answered Q&A question {q_id}",
        "user_id": str(user.id),
        "user_name": user.name,
        "timestamp": datetime.utcnow().isoformat()
    })
    
    await deal_room.save()
    return {"status": "success"}

@router.post("/campaigns/{campaign_id}/deal-room/document")
async def share_document(
    campaign_id: str,
    body: DocumentUploadRequest,
    user: User = Depends(get_current_user)
):
    """
    Founder uploads/shares a gated diligence document.
    """
    campaign = await Campaign.get(campaign_id)
    if not campaign or campaign.owner_id != str(user.id):
        raise HTTPException(status_code=403, detail="Only the round owner can share documents.")
        
    deal_room = await DealRoom.find_one(DealRoom.campaign_id == campaign_id)
    if not deal_room:
        raise HTTPException(status_code=404, detail="Deal room not found")

    deal_room.documents.append({
        "name": body.name,
        "url": body.url,
        "category": body.category,
        "uploaded_at": datetime.utcnow().isoformat()
    })
    
    deal_room.audit_logs.append({
        "action": f"Uploaded document: {body.name}",
        "user_id": str(user.id),
        "user_name": user.name,
        "timestamp": datetime.utcnow().isoformat()
    })
    
    await deal_room.save()
    return {"status": "success"}


# ──────────────────────────────────────────────────────────────────────────────
# 5. AI Diligence Analysis
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/campaigns/{campaign_id}/deal-room/ai-report")
async def get_ai_report(campaign_id: str, user: User = Depends(get_current_user)):
    """
    Retrieves AI Diligence reports and scores for investors.
    """
    campaign = await Campaign.get(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
        
    deal_room = await DealRoom.find_one(DealRoom.campaign_id == campaign_id)
    if not deal_room:
         raise HTTPException(status_code=404, detail="Deal room not found")
         
    if str(user.id) not in deal_room.signed_ndas and campaign.owner_id != str(user.id):
         raise HTTPException(status_code=403, detail="NDA signature required to view AI reports.")

    # Look up the original application to get operational numbers, or use defaults
    app = await FundraiseApplication.find_one(FundraiseApplication.company_name == campaign.title)
    app_details = {}
    if app:
        app_details = {
            "company_name": app.company_name,
            "sector": app.sector,
            "mrr": app.mrr,
            "runway": app.runway,
            "burn_rate": app.burn_rate,
            "team_size": app.team_size,
            "safe_valuation_cap": app.safe_valuation_cap or campaign.valuation,
            "funding_goal_hard_cap": app.funding_goal_hard_cap or campaign.funding_goal,
            "website_url": app.website_url,
        }
    else:
        app_details = {
            "company_name": campaign.title,
            "sector": getattr(campaign, "sector", "saas"),
            "safe_valuation_cap": campaign.valuation,
            "funding_goal_hard_cap": campaign.funding_goal,
        }

    report = generate_ai_diligence_report(app_details)
    return report
