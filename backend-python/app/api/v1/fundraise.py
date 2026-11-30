"""
Fundraise API Router — /api/v1/fundraise

Handles the complete venture fund raising lifecycle:
1. Application & submission
2. KYB + manual verification
3. Slot payment (Stripe Checkout)
4. Session scheduling & listing (Funding Section)
5. Live session pledges
6. Round close & disbursement
"""

from fastapi import APIRouter, Depends, HTTPException, status, Request, Header, Query
from app.models.user import User
from app.models.fundraise_application import FundraiseApplication
from app.models.fundraise_session import FundraiseSession
from app.models.pledge import Pledge
from app.models.session_watcher import SessionWatcher
from app.models.transaction import Transaction
from app.auth import get_current_user, require_roles
from app.api.v1.companies import resolve_user_company, resolve_vault_document, vault_download_url
from app.services.notification_service import send_notification, notify_admins
from sqlalchemy.orm import Session
from app.database import get_sql_db
from pydantic import BaseModel, Field
from typing import List, Dict, Any, Optional
from datetime import datetime, timedelta
import asyncio
import os

router = APIRouter(prefix="/fundraise", tags=["fundraise"])

# ──────────────────────────────────────────────────────────────────────────────
# Request Schemas
# ──────────────────────────────────────────────────────────────────────────────

class TeamMember(BaseModel):
    name: str
    role: str
    linkedin_url: Optional[str] = None
    bio: Optional[str] = None

class DocumentInfo(BaseModel):
    name: str
    url: Optional[str] = None
    vault_doc_id: Optional[str] = None
    is_public: bool = False
    category: str = "other"  # pitch_deck | financials | cap_table | legal | other

class FundraiseApplicationCreate(BaseModel):
    company_id: Optional[str] = None
    company_name: Optional[str] = None
    company_description: Optional[str] = None
    sector: Optional[str] = None
    website_url: Optional[str] = None
    
    # Step 1: Company Info
    legal_entity_name: Optional[str] = None
    cin_number: Optional[str] = None
    registration_date: Optional[str] = None
    industry: Optional[str] = None
    country: Optional[str] = "India"
    state: Optional[str] = None
    registered_address: Optional[str] = None
    linkedin_url: Optional[str] = None
    product_demo_url: Optional[str] = None
    cert_incorporation_url: Optional[str] = None
    company_pan_url: Optional[str] = None
    gst_certificate_url: Optional[str] = None
    company_address_proof_url: Optional[str] = None
    
    # Step 2: Founder Info
    founder_name: Optional[str] = None
    founder_email: Optional[str] = None
    founder_phone: Optional[str] = None
    designation: Optional[str] = None
    founder_linkedin: Optional[str] = None
    founder_pan_url: Optional[str] = None
    founder_aadhaar_url: Optional[str] = None
    founder_selfie_url: Optional[str] = None
    founder_address_proof_url: Optional[str] = None
    
    # Step 3: Business Info
    problem_statement: Optional[str] = None
    solution_description: Optional[str] = None
    target_market: Optional[str] = None
    revenue_model: Optional[str] = None
    competitor_analysis: Optional[str] = None
    current_customers: Optional[str] = None
    monthly_revenue: Optional[float] = 0.0
    team_size: Optional[int] = 1
    pitch_deck_url: Optional[str] = None
    pitch_deck_vault_doc_id: Optional[str] = None
    product_screenshots_urls: Optional[List[str]] = []
    product_demo_video_url: Optional[str] = None
    
    # Step 4: Financial Info
    annual_revenue: Optional[float] = 0.0
    mrr: Optional[float] = 0.0
    burn_rate: Optional[float] = 0.0
    runway: Optional[float] = 12.0
    previous_funding: Optional[float] = 0.0
    current_valuation: Optional[float] = 0.0
    bank_statements_urls: Optional[List[str]] = []
    profit_loss_url: Optional[str] = None
    profit_loss_vault_doc_id: Optional[str] = None
    balance_sheet_url: Optional[str] = None
    balance_sheet_vault_doc_id: Optional[str] = None
    cash_flow_url: Optional[str] = None
    cash_flow_vault_doc_id: Optional[str] = None
    cap_table_url: Optional[str] = None
    cap_table_vault_doc_id: Optional[str] = None
    
    # Step 5: Legal Info
    founders_agreement_url: Optional[str] = None
    shareholders_agreement_url: Optional[str] = None
    esop_details_url: Optional[str] = None
    patent_docs_urls: Optional[List[str]] = []
    trademark_docs_urls: Optional[List[str]] = []
    ip_ownership_urls: Optional[List[str]] = []
    
    founding_team: List[TeamMember] = []
    financials_url: Optional[str] = None
    additional_documents: List[DocumentInfo] = []
    funding_goal_soft_cap: float
    funding_goal_hard_cap: float
    round_type: str  # equity | safe | revenue_share
    equity_offered: Optional[float] = None
    revenue_share_percentage: Optional[float] = None
    safe_valuation_cap: Optional[float] = None
    requested_duration_minutes: int = 60  # 30 to 1440

class AdminReviewAction(BaseModel):
    action: str  # approve | reject | request_info
    note: Optional[str] = None
    rejection_reason: Optional[str] = None
    info_request_message: Optional[str] = None

class ScheduleSessionRequest(BaseModel):
    scheduled_at: str  # ISO datetime string
    duration_minutes: Optional[int] = None  # override application default

class PledgeCreate(BaseModel):
    amount: float
    gateway: Optional[str] = "razorpay"

class UploadUrlRequest(BaseModel):
    filename: str
    category: str = "pitch_deck"

    @classmethod
    @property
    def allowed_extensions(cls):
        return {".pdf", ".docx", ".doc", ".xlsx", ".xls", ".pptx", ".ppt", ".png", ".jpg", ".jpeg"}

    from pydantic import field_validator
    @field_validator("filename")
    @classmethod
    def validate_file_extension(cls, v: str) -> str:
        import os
        ext = os.path.splitext(v.lower())[1]
        if ext not in {".pdf", ".docx", ".doc", ".xlsx", ".xls", ".pptx", ".ppt", ".png", ".jpg", ".jpeg"}:
            raise ValueError("File type not allowed. Supported formats: PDF, Word, Excel, PowerPoint, PNG, JPG.")
        return v


# ──────────────────────────────────────────────────────────────────────────────
# 1. Application & Submission
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/upload-url")
async def get_upload_url(body: UploadUrlRequest, user: User = Depends(get_current_user)):
    """Generate a signed upload URL for AWS S3 Storage."""
    import mimetypes
    from app.services.s3_service import generate_presigned_put_url
    
    content_type, _ = mimetypes.guess_type(body.filename)
    if not content_type:
        content_type = "application/octet-stream"
        
    result = generate_presigned_put_url(
        file_name=body.filename,
        content_type=content_type,
        folder=f"fundraise/{user.id}/{body.category}",
    )
    return result


@router.post("/apply")
async def submit_application(
    body: FundraiseApplicationCreate,
    user: User = Depends(require_roles(["founder", "admin"])),
    db: Session = Depends(get_sql_db)
):
    """
    Submit a fundraise application (multi-step form data).
    Creates a fundraise_applications record with status pending_review.
    Fires email + notification to the venture and admin.
    """
    # Gating check: require active premium subscription
    from app.models.subscription import Subscription
    sub = db.query(Subscription).filter(
        Subscription.user_id == str(user.id),
        Subscription.status == "active"
    ).first()
    if not sub or sub.plan == "free":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Fundraising application requires an active Pro or Scale subscription."
        )
    # Validate duration
    if body.requested_duration_minutes < 30 or body.requested_duration_minutes > 1440:
        raise HTTPException(status_code=400, detail="Session duration must be between 30 minutes and 1 day (1440 minutes).")
    
    # Validate funding goals
    if body.funding_goal_soft_cap <= 0 or body.funding_goal_hard_cap <= 0:
        raise HTTPException(status_code=400, detail="Funding goals must be positive.")
    if body.funding_goal_soft_cap > body.funding_goal_hard_cap:
        raise HTTPException(status_code=400, detail="Soft cap cannot exceed hard cap.")
    
    # Validate round type specifics
    if body.round_type == "equity" and not body.equity_offered:
        raise HTTPException(status_code=400, detail="Equity percentage is required for equity rounds.")
    if body.round_type == "revenue_share" and not body.revenue_share_percentage:
        raise HTTPException(status_code=400, detail="Revenue share percentage is required for revenue share rounds.")
    if body.round_type == "safe" and not body.safe_valuation_cap:
        raise HTTPException(status_code=400, detail="Valuation cap is required for SAFE rounds.")
    
    # Calculate slot fee
    slot_fee = FundraiseApplication.calculate_slot_fee(body.requested_duration_minutes)

    company = resolve_user_company(db, user, body.company_id)
    if not company and not body.company_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please register your primary Company in My Company before applying for Fundraise.",
        )

    docs = (company.compliance_docs or {}) if company else {}

    def _doc_ref(slot: str, explicit: Optional[str]) -> Optional[str]:
        if explicit:
            return explicit
        slot_meta = docs.get(slot)
        if isinstance(slot_meta, dict) and slot_meta.get("vault_doc_id"):
            return vault_download_url(str(slot_meta["vault_doc_id"]))
        if company and slot in docs:
            return f"/api/v1/companies/{company.id}/documents/{slot}"
        return None

    async def _resolve_optional_vault(vault_doc_id: Optional[str], explicit_url: Optional[str], slot_label: str) -> tuple[Optional[str], Optional[str]]:
        if vault_doc_id:
            vdoc = await resolve_vault_document(
                vault_doc_id,
                user,
                action="link_fundraise",
                details=f"Attached {slot_label} ({vault_doc_id}) to Live Fundraise application",
            )
            return str(vdoc.id), vault_download_url(str(vdoc.id))
        return None, explicit_url

    pitch_vid, resolved_pitch_url = await _resolve_optional_vault(
        body.pitch_deck_vault_doc_id, body.pitch_deck_url, "pitch_deck"
    )
    if not resolved_pitch_url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pitch deck must be uploaded to Secure Vault and attached before submitting.",
        )

    pl_vid, resolved_pl_url = await _resolve_optional_vault(
        body.profit_loss_vault_doc_id, body.profit_loss_url, "profit_loss"
    )
    bs_vid, resolved_bs_url = await _resolve_optional_vault(
        body.balance_sheet_vault_doc_id, body.balance_sheet_url, "balance_sheet"
    )
    cf_vid, resolved_cf_url = await _resolve_optional_vault(
        body.cash_flow_vault_doc_id, body.cash_flow_url, "cash_flow"
    )
    cap_vid, resolved_cap_url = await _resolve_optional_vault(
        body.cap_table_vault_doc_id, body.cap_table_url, "cap_table"
    )

    resolved_additional_docs: List[Dict[str, Any]] = []
    for item in body.additional_documents:
        dumped = item.model_dump()
        if item.vault_doc_id:
            vdoc = await resolve_vault_document(
                item.vault_doc_id,
                user,
                action="link_fundraise",
                details=f"Attached additional document {item.vault_doc_id} to Live Fundraise",
            )
            dumped["vault_doc_id"] = str(vdoc.id)
            dumped["url"] = vault_download_url(str(vdoc.id))
            if not dumped.get("name"):
                dumped["name"] = vdoc.title or vdoc.filename
        resolved_additional_docs.append(dumped)

    application = FundraiseApplication(
        venture_user_id=str(user.id),
        company_id=company.id if company else None,
        company_name=body.company_name or (company.company_name if company else ""),
        company_description=body.company_description or (company.profile_summary if company else "") or "",
        sector=body.sector or (company.sector if company else "Technology"),
        website_url=body.website_url or (company.website_url if company else None),

        # Step 1: Company Info (hydrated from canonical Company record)
        legal_entity_name=body.legal_entity_name or (company.legal_entity_name if company else None),
        cin_number=body.cin_number or (company.cin_or_ein if company else None),
        registration_date=body.registration_date or (company.incorporation_date if company else None),
        industry=body.industry or (company.sector if company else None),
        country=body.country or (company.country if company else "India"),
        state=body.state or (company.state if company else None),
        registered_address=body.registered_address or (company.registered_address if company else None),
        linkedin_url=body.linkedin_url or (company.linkedin_url if company else None),
        product_demo_url=body.product_demo_url or (company.product_demo_url if company else None),
        cert_incorporation_url=_doc_ref("cert_incorporation", body.cert_incorporation_url),
        company_pan_url=_doc_ref("company_pan", body.company_pan_url),
        gst_certificate_url=_doc_ref("gst_certificate", body.gst_certificate_url),
        company_address_proof_url=_doc_ref("company_address_proof", body.company_address_proof_url),

        # Step 2: Founder Info (hydrated from canonical Company record)
        founder_name=body.founder_name or (company.primary_contact_name if company else None),
        founder_email=body.founder_email or (company.primary_contact_email if company else None),
        founder_phone=body.founder_phone or (company.primary_contact_phone if company else None),
        designation=body.designation or (company.primary_contact_role if company else None),
        founder_linkedin=body.founder_linkedin or (company.primary_contact_linkedin if company else None),
        founder_pan_url=_doc_ref("founder_pan", body.founder_pan_url),
        founder_aadhaar_url=_doc_ref("founder_aadhaar", body.founder_aadhaar_url),
        founder_selfie_url=_doc_ref("founder_selfie", body.founder_selfie_url),
        founder_address_proof_url=body.founder_address_proof_url,
        
        # Step 3: Business Info
        problem_statement=body.problem_statement,
        solution_description=body.solution_description,
        target_market=body.target_market,
        revenue_model=body.revenue_model,
        competitor_analysis=body.competitor_analysis,
        current_customers=body.current_customers,
        monthly_revenue=body.monthly_revenue,
        team_size=body.team_size,
        pitch_deck_url=resolved_pitch_url,
        pitch_deck_vault_doc_id=pitch_vid,
        product_screenshots_urls=body.product_screenshots_urls,
        product_demo_video_url=body.product_demo_video_url,
        
        # Step 4: Financial Info
        annual_revenue=body.annual_revenue,
        mrr=body.mrr,
        burn_rate=body.burn_rate,
        runway=body.runway,
        previous_funding=body.previous_funding,
        current_valuation=body.current_valuation,
        bank_statements_urls=body.bank_statements_urls,
        profit_loss_url=resolved_pl_url,
        profit_loss_vault_doc_id=pl_vid,
        balance_sheet_url=resolved_bs_url,
        balance_sheet_vault_doc_id=bs_vid,
        cash_flow_url=resolved_cf_url,
        cash_flow_vault_doc_id=cf_vid,
        cap_table_url=resolved_cap_url,
        cap_table_vault_doc_id=cap_vid,
        
        # Step 5: Legal Info
        founders_agreement_url=body.founders_agreement_url,
        shareholders_agreement_url=body.shareholders_agreement_url,
        esop_details_url=body.esop_details_url,
        patent_docs_urls=body.patent_docs_urls,
        trademark_docs_urls=body.trademark_docs_urls,
        ip_ownership_urls=body.ip_ownership_urls,
        
        founding_team=[t.model_dump() for t in body.founding_team],
        financials_url=body.financials_url,
        additional_documents=resolved_additional_docs,
        funding_goal_soft_cap=body.funding_goal_soft_cap,
        funding_goal_hard_cap=body.funding_goal_hard_cap,
        round_type=body.round_type,
        equity_offered=body.equity_offered,
        revenue_share_percentage=body.revenue_share_percentage,
        safe_valuation_cap=body.safe_valuation_cap,
        requested_duration_minutes=body.requested_duration_minutes,
        slot_fee_amount=slot_fee,
        status="pending_review",
    )
    await application.insert()
    
    # Send notifications
    from app.services.email_service import send_fundraise_application_received_email
    asyncio.create_task(send_notification(
        user_id=str(user.id),
        title="Application Received",
        content=f"Your fundraise application for {body.company_name} has been received and is under review.",
        notification_type="fundraise_application",
        link=f"/fundraise/applications",
        email_func=send_fundraise_application_received_email,
        email_kwargs={
            "email": user.email,
            "name": user.name,
            "company_name": body.company_name,
            "round_type": body.round_type,
            "funding_goal": body.funding_goal_hard_cap,
        },
    ))
    
    # Notify admins
    asyncio.create_task(notify_admins(
        title="New Fundraise Application",
        content=f"{user.name} submitted a fundraise application for {body.company_name} ({body.sector}) — ₹{body.funding_goal_hard_cap:,.0f} {body.round_type} round.",
        notification_type="admin",
        link=f"/fundraise/admin",
    ))
    
    return application


@router.get("/my-applications")
async def get_my_applications(user: User = Depends(get_current_user)):
    """List current user's fundraise applications, nesting session info if scheduled or live."""
    applications = await FundraiseApplication.find(
        FundraiseApplication.venture_user_id == str(user.id)
    ).sort("-created_at").to_list()
    
    results = []
    for app in applications:
        app_dict = app.model_dump(by_alias=True)
        app_dict["id"] = str(app.id)
        if app.status in ("scheduled", "live", "completed", "slot_paid"):
            session = await FundraiseSession.find_one(
                FundraiseSession.application_id == str(app.id)
            )
            if session:
                app_dict["session"] = session.model_dump(by_alias=True)
                app_dict["session"]["id"] = str(session.id)
        results.append(app_dict)
    return results


@router.get("/applications/{application_id}")
async def get_application(application_id: str, user: User = Depends(get_current_user)):
    """Get a specific application's details."""
    application = await FundraiseApplication.get(application_id)
    if not application:
        raise HTTPException(status_code=404, detail="Application not found.")
    
    # Only the applicant or an admin can view
    if application.venture_user_id != str(user.id) and user.role != "admin":
        raise HTTPException(status_code=403, detail="Access denied.")
    
    return application


class UPIPaymentRequest(BaseModel):
    reference_id: str


@router.post("/applications/{application_id}/pay-with-upi")
async def pay_slot_fee_with_upi(
    application_id: str,
    body: UPIPaymentRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    """
    Mark slot fee as paid via direct UPI app payment from mobile.
    Creates a transaction record and sets the application's status to slot_paid.
    """
    application = await FundraiseApplication.get(application_id)
    if not application:
        raise HTTPException(status_code=404, detail="Application not found.")
    if application.venture_user_id != str(user.id):
        raise HTTPException(status_code=403, detail="Access denied.")
    if application.status not in ("slot_payment_pending", "approved"):
        raise HTTPException(status_code=400, detail="Application is not in a payable state.")
        
    fee = application.slot_fee_amount
    
    # Create transaction record (debit)
    tx = Transaction(
        user_id=str(user.id),
        amount=-fee,
        type="slot_payment",
        method="upi",
        reference_id=body.reference_id,
        status="success"
    )
    db.add(tx)
    db.commit()
    
    # Update application status
    application.status = "slot_paid"
    application.slot_fee_paid = True
    application.slot_fee_payment_id = f"upi_{body.reference_id}"
    application.updated_at = datetime.utcnow()
    await application.save()
    
    # Send notifications
    from app.services.email_service import send_fundraise_payment_confirmed_email
    asyncio.create_task(send_notification(
        user_id=application.venture_user_id,
        title="Payment Confirmed!",
        content=f"Slot fee payment for {application.company_name} confirmed via UPI. Your fundraising slot is secured!",
        notification_type="payment",
        link=f"/fundraise",
        email_func=send_fundraise_payment_confirmed_email,
        email_kwargs={
            "email": user.email,
            "name": user.name,
            "company_name": application.company_name,
            "amount": fee,
            "payment_id": application.slot_fee_payment_id,
        },
    ))
    
    # Notify admins
    asyncio.create_task(notify_admins(
        title="Slot Fee Paid (UPI) — Schedule Session",
        content=f"{application.company_name} has paid the slot fee via UPI. Assign a session date.",
        notification_type="admin",
        link=f"/fundraise/admin",
    ))
    
    return {"status": "slot_paid", "receipt_number": tx.receipt_number}


# ──────────────────────────────────────────────────────────────────────────────
# 2. KYB + Manual Verification
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/applications/{application_id}/kyb-trigger")
async def trigger_kyb(application_id: str, user: User = Depends(get_current_user)):
    """
    Trigger KYB (Know Your Business) verification via Stripe Identity.
    In simulation mode, auto-passes KYB.
    """
    application = await FundraiseApplication.get(application_id)
    if not application:
        raise HTTPException(status_code=404, detail="Application not found.")
    if application.venture_user_id != str(user.id) and user.role != "admin":
        raise HTTPException(status_code=403, detail="Access denied.")
    
    # Simulate Stripe Identity KYB
    stripe_key = os.getenv("STRIPE_SECRET_KEY", "")
    if stripe_key:
        # In production: create a Stripe Identity VerificationSession
        # For now, simulate
        pass
    
    # Auto-pass simulation (in production, this happens via webhook)
    application.status = "pending_manual_review"
    application.kyb_status = "passed"
    application.kyb_verification_id = f"vs_sim_{application_id}"
    application.updated_at = datetime.utcnow()
    await application.save()
    
    # Notify admins that KYB passed and application is ready for manual review
    asyncio.create_task(notify_admins(
        title="KYB Passed — Ready for Review",
        content=f"{application.company_name} passed automated KYB verification. Ready for manual review.",
        notification_type="admin",
        link=f"/fundraise/admin",
    ))
    
    return {"status": "kyb_passed", "application_status": application.status}


# ──────────────────────────────────────────────────────────────────────────────
# Admin Endpoints
# ──────────────────────────────────────────────────────────────────────────────

def require_admin(user: User):
    """Helper to verify admin role."""
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Admin access required.")


@router.get("/admin/applications")
async def admin_list_applications(
    status_filter: Optional[str] = None,
    user: User = Depends(get_current_user),
):
    """Admin: list all applications, optionally filtered by status."""
    require_admin(user)
    
    if status_filter:
        applications = await FundraiseApplication.find(
            FundraiseApplication.status == status_filter
        ).sort("-created_at").to_list()
    else:
        applications = await FundraiseApplication.find_all().sort("-created_at").to_list()
    
    return applications


@router.get("/admin/applications/{application_id}")
async def admin_get_application(application_id: str, user: User = Depends(get_current_user)):
    """Admin: get full application details for review."""
    require_admin(user)
    application = await FundraiseApplication.get(application_id)
    if not application:
        raise HTTPException(status_code=404, detail="Application not found.")
    return application


@router.post("/admin/applications/{application_id}/review")
async def admin_review_application(
    application_id: str,
    body: AdminReviewAction,
    user: User = Depends(get_current_user),
):
    """
    Admin: approve, reject, or request more info for an application.
    On approve: generates Stripe Checkout link for slot fee and emails it.
    """
    require_admin(user)
    application = await FundraiseApplication.get(application_id)
    if not application:
        raise HTTPException(status_code=404, detail="Application not found.")
    
    venture = await User.get(application.venture_user_id)
    if not venture:
        raise HTTPException(status_code=404, detail="Applicant user not found.")
    
    # Record admin note
    application.admin_notes.append({
        "admin_id": str(user.id),
        "admin_name": user.name,
        "note": body.note or f"Action: {body.action}",
        "action": body.action,
        "timestamp": datetime.utcnow(),
    })
    application.reviewed_by = str(user.id)
    application.updated_at = datetime.utcnow()
    
    from app.services.email_service import (
        send_fundraise_approved_email,
        send_fundraise_rejected_email,
        send_fundraise_info_requested_email,
    )
    
    if body.action == "approve":
        application.status = "slot_payment_pending"
        await application.save()
        
        # Notify venture to pay via Vault
        import os
        base_url = os.getenv("BASE_URL", "http://localhost:3000").rstrip("/")
        dashboard_url = f"{base_url}/fundraise"
        
        asyncio.create_task(send_notification(
            user_id=application.venture_user_id,
            title="Application Approved!",
            content=f"Your fundraise application for {application.company_name} has been approved! Please complete the slot fee payment via Vault to secure your session.",
            notification_type="fundraise_application",
            link=f"/fundraise",
            email_func=send_fundraise_approved_email,
            email_kwargs={
                "email": venture.email,
                "name": venture.name,
                "company_name": application.company_name,
                "slot_fee": application.slot_fee_amount,
                "duration_minutes": application.requested_duration_minutes,
                "checkout_url": dashboard_url,
            },
        ))
        
        return {"status": "approved", "checkout_url": dashboard_url}
    
    elif body.action == "reject":
        application.status = "rejected"
        application.rejection_reason = body.rejection_reason or "Application did not meet our criteria."
        await application.save()
        
        asyncio.create_task(send_notification(
            user_id=application.venture_user_id,
            title="Application Update",
            content=f"Your fundraise application for {application.company_name} was not approved. Reason: {application.rejection_reason}",
            notification_type="fundraise_application",
            link=f"/fundraise/applications",
            email_func=send_fundraise_rejected_email,
            email_kwargs={
                "email": venture.email,
                "name": venture.name,
                "company_name": application.company_name,
                "reason": application.rejection_reason,
            },
        ))
        
        return {"status": "rejected"}
    
    elif body.action == "request_info":
        application.status = "info_requested"
        application.info_request_message = body.info_request_message or "Please provide additional information."
        await application.save()
        
        asyncio.create_task(send_notification(
            user_id=application.venture_user_id,
            title="More Information Needed",
            content=f"We need more information about your fundraise application for {application.company_name}: {application.info_request_message}",
            notification_type="fundraise_application",
            link=f"/fundraise/applications",
            email_func=send_fundraise_info_requested_email,
            email_kwargs={
                "email": venture.email,
                "name": venture.name,
                "company_name": application.company_name,
                "message": application.info_request_message,
            },
        ))
        
        return {"status": "info_requested"}
    
    else:
        raise HTTPException(status_code=400, detail="Invalid action. Use: approve, reject, or request_info.")


# ──────────────────────────────────────────────────────────────────────────────
# 3. Slot Payment (Stripe Webhooks)
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/applications/{application_id}/create-checkout")
async def create_checkout(
    application_id: str,
    gateway: str = Query("razorpay", description="stripe | razorpay"),
    user: User = Depends(get_current_user)
):
    """
    Create/recreate a Stripe or Razorpay checkout resource for slot fee payment.
    """
    application = await FundraiseApplication.get(application_id)
    if not application:
        raise HTTPException(status_code=404, detail="Application not found.")
    if application.venture_user_id != str(user.id):
        raise HTTPException(status_code=403, detail="Access denied.")
    if application.status not in ("slot_payment_pending", "approved"):
        raise HTTPException(status_code=400, detail="Application is not in a payable state.")
    
    if gateway == "stripe":
        from app.services.stripe_service import create_checkout_session
        checkout = await create_checkout_session(
            application_id=str(application.id),
            amount=application.slot_fee_amount,
            company_name=application.company_name,
            venture_email=user.email,
            duration_minutes=application.requested_duration_minutes,
        )
        application.slot_fee_checkout_session_id = checkout["session_id"]
        application.updated_at = datetime.utcnow()
        await application.save()
        return {
            "gateway": "stripe",
            "checkout_url": checkout["checkout_url"],
            "session_id": checkout["session_id"]
        }
    else:  # razorpay
        from app.services.razorpay_service import create_razorpay_order
        order = await create_razorpay_order(
            amount=application.slot_fee_amount,
            receipt=str(application.id),
            notes={"type": "slot_fee", "company_name": application.company_name}
        )
        application.slot_fee_checkout_session_id = order["id"]
        application.updated_at = datetime.utcnow()
        await application.save()
        return {
            "gateway": "razorpay",
            "order_id": order["id"],
            "amount": order["amount"],
            "key_id": order["key_id"],
            "company_name": application.company_name,
            "simulated": order.get("simulated", False)
        }


class RazorpayVerifyRequest(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


@router.post("/applications/{application_id}/verify-razorpay-payment")
async def verify_razorpay_payment(
    application_id: str,
    body: RazorpayVerifyRequest,
    user: User = Depends(get_current_user)
):
    """
    Verify a Razorpay payment signature and mark the slot fee as paid.
    """
    application = await FundraiseApplication.get(application_id)
    if not application:
        raise HTTPException(status_code=404, detail="Application not found.")
    if application.venture_user_id != str(user.id):
        raise HTTPException(status_code=403, detail="Access denied.")
    if application.status not in ("slot_payment_pending", "approved"):
        raise HTTPException(status_code=400, detail="Application is not in a payable state.")
        
    from app.services.razorpay_service import verify_razorpay_signature
    is_valid = verify_razorpay_signature(
        razorpay_order_id=body.razorpay_order_id,
        razorpay_payment_id=body.razorpay_payment_id,
        razorpay_signature=body.razorpay_signature
    )
    if not is_valid:
        raise HTTPException(status_code=400, detail="Invalid signature. Payment verification failed.")
        
    # Update application status
    application.status = "slot_paid"
    application.slot_fee_paid = True
    application.slot_fee_payment_id = body.razorpay_payment_id
    application.updated_at = datetime.utcnow()
    await application.save()
    
    # Notify user and admin (same as webhook completed)
    from app.services.notification_service import send_notification, notify_admins
    from app.services.email_service import send_fundraise_payment_confirmed_email
    
    asyncio.create_task(send_notification(
        user_id=application.venture_user_id,
        title="Payment Confirmed!",
        content=f"Slot fee payment for {application.company_name} confirmed. Your fundraising slot is secured!",
        notification_type="payment",
        link="/fundraise/applications",
        email_func=send_fundraise_payment_confirmed_email,
        email_kwargs={
            "email": user.email,
            "name": user.name,
            "company_name": application.company_name,
            "amount": application.slot_fee_amount,
            "payment_id": body.razorpay_payment_id,
        },
    ))
    
    asyncio.create_task(notify_admins(
        title="Slot Fee Paid — Schedule Session",
        content=f"{application.company_name} has paid the slot fee. Assign a session date.",
        notification_type="admin",
        link="/fundraise/admin",
    ))
    
    return {"status": "success", "message": "Payment verified successfully."}


@router.post("/stripe-webhook")
async def stripe_webhook(request: Request):
    """
    Stripe webhook handler for:
    - checkout.session.completed (slot fee paid)
    - payment_intent.succeeded (pledge authorized)
    """
    payload = await request.body()
    sig_header = request.headers.get("stripe-signature", "")
    
    from app.services.stripe_service import verify_webhook_signature
    
    try:
        event = verify_webhook_signature(payload, sig_header)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Webhook signature verification failed: {e}")
    
    event_type = event.get("type", "") if isinstance(event, dict) else event.type
    event_data = event.get("data", {}).get("object", {}) if isinstance(event, dict) else event.data.object
    
    if event_type == "checkout.session.completed":
        metadata = event_data.get("metadata", {}) if isinstance(event_data, dict) else event_data.metadata
        if metadata.get("type") == "slot_fee":
            application_id = metadata.get("application_id")
            if application_id:
                application = await FundraiseApplication.get(application_id)
                if application:
                    payment_intent = event_data.get("payment_intent", "") if isinstance(event_data, dict) else event_data.payment_intent
                    application.status = "slot_paid"
                    application.slot_fee_paid = True
                    application.slot_fee_payment_id = payment_intent
                    application.updated_at = datetime.utcnow()
                    await application.save()
                    
                    venture = await User.get(application.venture_user_id)
                    if venture:
                        from app.services.email_service import send_fundraise_payment_confirmed_email
                        asyncio.create_task(send_notification(
                            user_id=application.venture_user_id,
                            title="Payment Confirmed!",
                            content=f"Slot fee payment for {application.company_name} confirmed. Your fundraising slot is secured! An admin will assign your session date shortly.",
                            notification_type="payment",
                            link=f"/fundraise/applications",
                            email_func=send_fundraise_payment_confirmed_email,
                            email_kwargs={
                                "email": venture.email,
                                "name": venture.name,
                                "company_name": application.company_name,
                                "amount": application.slot_fee_amount,
                                "payment_id": payment_intent,
                            },
                        ))
                    
                    asyncio.create_task(notify_admins(
                        title="Slot Fee Paid — Schedule Session",
                        content=f"{application.company_name} has paid the slot fee. Assign a session date.",
                        notification_type="admin",
                        link=f"/fundraise/admin",
                    ))
                    
    elif event_type == "payment_intent.succeeded":
        metadata = event_data.get("metadata", {}) if isinstance(event_data, dict) else event_data.metadata
        if metadata.get("type") == "fundraise_pledge":
            pledge_id = metadata.get("pledge_id")
            session_id = metadata.get("session_id")
            if pledge_id and session_id:
                pledge = await Pledge.get(pledge_id)
                session = await FundraiseSession.get(session_id)
                
                # Only process if pledge exists and status is pending
                if pledge and session and pledge.status == "pending":
                    pledge.status = "authorized"
                    pledge.authorized_at = datetime.utcnow()
                    await pledge.save()
                    
                    # Update session totals
                    session.total_pledged += pledge.amount
                    session.investor_count = await Pledge.find(
                        Pledge.session_id == session_id,
                        {"status": {"$in": ["pending", "authorized"]}}
                    ).count()
                    await session.save()
                    
                    # Emit WebSocket event via internal HTTP to fundraise-ws service
                    fundraise_ws_url = os.getenv("FUNDRAISE_WS_URL", "http://localhost:5002")
                    try:
                        import httpx
                        async with httpx.AsyncClient() as client:
                            await client.post(f"{fundraise_ws_url}/emit", json={
                                "event": "pledge-created",
                                "room": f"session:{session_id}",
                                "data": {
                                    "pledge_id": str(pledge.id),
                                    "investor_name": pledge.user_name[:2] + "***",  # anonymized
                                    "amount": pledge.amount,
                                    "total_pledged": session.total_pledged,
                                    "investor_count": session.investor_count,
                                    "soft_cap": session.funding_goal_soft_cap,
                                    "hard_cap": session.funding_goal_hard_cap,
                                    "progress_pct": round((session.total_pledged / session.funding_goal_hard_cap) * 100, 1),
                                },
                            }, timeout=5.0)
                    except Exception as e:
                        print(f"⚠️ Failed to emit WS event from webhook: {e}")
                    
                    # Auto-close if hard cap is hit
                    if session.total_pledged >= session.funding_goal_hard_cap:
                        asyncio.create_task(close_session_internal(session_id))
    
    return {"received": True}





# ──────────────────────────────────────────────────────────────────────────────
# 4. Session Scheduling & Listing (Funding Section)
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/admin/applications/{application_id}/schedule")
async def schedule_session(
    application_id: str,
    body: ScheduleSessionRequest,
    user: User = Depends(get_current_user),
):
    """Admin: assign a date/time slot. Creates a fundraise_sessions record."""
    require_admin(user)
    
    application = await FundraiseApplication.get(application_id)
    if not application:
        raise HTTPException(status_code=404, detail="Application not found.")
    if application.status != "slot_paid":
        raise HTTPException(status_code=400, detail="Slot fee must be paid before scheduling.")
    
    scheduled_at = datetime.fromisoformat(body.scheduled_at.replace("Z", "+00:00"))
    duration = body.duration_minutes or application.requested_duration_minutes
    scheduled_end_at = scheduled_at + timedelta(minutes=duration)
    
    # Filter public documents
    public_docs = [d for d in application.additional_documents if d.get("is_public", False)]
    
    session = FundraiseSession(
        application_id=str(application.id),
        venture_user_id=application.venture_user_id,
        company_name=application.company_name,
        company_description=application.company_description,
        sector=application.sector,
        website_url=application.website_url,
        founding_team=application.founding_team,
        pitch_deck_url=application.pitch_deck_url,
        public_documents=public_docs,
        funding_goal_soft_cap=application.funding_goal_soft_cap,
        funding_goal_hard_cap=application.funding_goal_hard_cap,
        round_type=application.round_type,
        equity_offered=application.equity_offered,
        revenue_share_percentage=application.revenue_share_percentage,
        safe_valuation_cap=application.safe_valuation_cap,
        scheduled_at=scheduled_at,
        scheduled_end_at=scheduled_end_at,
        duration_minutes=duration,
        stripe_connect_account_id=application.stripe_connect_account_id,
    )
    await session.insert()
    
    application.status = "scheduled"
    application.updated_at = datetime.utcnow()
    await application.save()
    
    # Notify venture
    venture = await User.get(application.venture_user_id)
    if venture:
        from app.services.email_service import send_fundraise_session_scheduled_email
        asyncio.create_task(send_notification(
            user_id=application.venture_user_id,
            title="Session Scheduled!",
            content=f"Your fundraising session for {application.company_name} is scheduled for {scheduled_at.strftime('%B %d, %Y at %I:%M %p UTC')}.",
            notification_type="fundraise_session",
            link=f"/fundraise/sessions/{session.id}",
            email_func=send_fundraise_session_scheduled_email,
            email_kwargs={
                "email": venture.email,
                "name": venture.name,
                "company_name": application.company_name,
                "scheduled_at": scheduled_at.strftime("%B %d, %Y at %I:%M %p UTC"),
                "duration_minutes": duration,
            },
        ))
    
    return session


@router.get("/sessions")
async def list_sessions(
    status_filter: Optional[str] = None,
    user: User = Depends(get_current_user),
):
    """
    List all fundraising sessions for the Funding Section.
    Returns upcoming (scheduled) and live sessions.
    """
    if status_filter:
        sessions = await FundraiseSession.find(
            FundraiseSession.status == status_filter
        ).sort("-scheduled_at").to_list()
    else:
        # Return scheduled and live sessions (exclude completed/failed/cancelled)
        sessions = await FundraiseSession.find(
            {"status": {"$in": ["scheduled", "live"]}}
        ).sort("scheduled_at").to_list()
    
    return sessions


@router.get("/sessions/all")
async def list_all_sessions(user: User = Depends(get_current_user)):
    """List all sessions including completed ones."""
    sessions = await FundraiseSession.find_all().sort("-scheduled_at").to_list()
    return sessions


@router.get("/sessions/{session_id}")
async def get_session(session_id: str, user: User = Depends(get_current_user)):
    """Get session detail (public venture pitch page)."""
    session = await FundraiseSession.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")
    
    # Check if current user is watching this session
    watcher = await SessionWatcher.find_one(
        SessionWatcher.user_id == str(user.id),
        SessionWatcher.session_id == session_id,
    )
    
    return {
        **session.model_dump(by_alias=True),
        "is_watching": watcher is not None,
        "id": str(session.id),
    }


# ──────────────────────────────────────────────────────────────────────────────
# Session Watchers ("Notify Me")
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/sessions/{session_id}/watch")
async def watch_session(session_id: str, user: User = Depends(get_current_user)):
    """Subscribe to session notifications (Notify Me button)."""
    session = await FundraiseSession.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")
    
    existing = await SessionWatcher.find_one(
        SessionWatcher.user_id == str(user.id),
        SessionWatcher.session_id == session_id,
    )
    if existing:
        return {"status": "already_watching"}
    
    watcher = SessionWatcher(
        user_id=str(user.id),
        session_id=session_id,
    )
    await watcher.insert()
    
    # Update watcher count
    session.watcher_count = await SessionWatcher.find(
        SessionWatcher.session_id == session_id
    ).count()
    await session.save()
    
    return {"status": "watching", "watcher_count": session.watcher_count}


@router.delete("/sessions/{session_id}/watch")
async def unwatch_session(session_id: str, user: User = Depends(get_current_user)):
    """Unsubscribe from session notifications."""
    watcher = await SessionWatcher.find_one(
        SessionWatcher.user_id == str(user.id),
        SessionWatcher.session_id == session_id,
    )
    if watcher:
        await watcher.delete()
    
    session = await FundraiseSession.get(session_id)
    if session:
        session.watcher_count = await SessionWatcher.find(
            SessionWatcher.session_id == session_id
        ).count()
        await session.save()
    
    return {"status": "unwatched"}


# ──────────────────────────────────────────────────────────────────────────────
# 5. Live Session Pledges
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/sessions/{session_id}/pledge")
async def create_pledge(
    session_id: str,
    body: PledgeCreate,
    user: User = Depends(require_roles(["investor", "admin"])),
):
    """
    Create a pledge during a live fundraising session.
    Creates a Stripe PaymentIntent with capture_method=manual.
    Emits WebSocket event to all connected clients.
    """
    session = await FundraiseSession.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")
    
    if session.status != "live":
        raise HTTPException(status_code=400, detail="Session is not currently live. Cannot pledge.")
    
    if body.amount <= 0:
        raise HTTPException(status_code=400, detail="Pledge amount must be positive.")
    
    # Check if total would exceed hard cap
    if session.total_pledged + body.amount > session.funding_goal_hard_cap:
        max_allowed = session.funding_goal_hard_cap - session.total_pledged
        raise HTTPException(
            status_code=400,
            detail=f"Pledge exceeds hard cap. Maximum remaining: ₹{max_allowed:,.2f}"
        )
    
    # Create Stripe PaymentIntent (manual capture — authorizes but doesn't charge)
    from app.services.stripe_service import create_payment_intent_manual_capture
    
    pledge = Pledge(
        user_id=str(user.id),
        user_name=user.name,
        session_id=session_id,
        amount=body.amount,
        status="pending",
    )
    await pledge.insert()

    if body.gateway == "stripe":
        # Create Stripe PaymentIntent (manual capture — authorizes but doesn't charge)
        from app.services.stripe_service import create_payment_intent_manual_capture
        pi_result = await create_payment_intent_manual_capture(
            session_id=session_id,
            pledge_id=str(pledge.id),
            amount=body.amount,
            investor_email=user.email,
            company_name=session.company_name,
            stripe_connect_account_id=session.stripe_connect_account_id,
        )
        
        pledge.stripe_payment_intent_id = pi_result["payment_intent_id"]
        pledge.stripe_client_secret = pi_result["client_secret"]
        
        await pledge.save()
            
        return {
            "gateway": "stripe",
            "pledge_id": str(pledge.id),
            "amount": body.amount,
            "client_secret": pi_result["client_secret"],
            "total_pledged": session.total_pledged,
            "status": pledge.status,
        }
    else:  # razorpay
        # Create Razorpay Order with manual capture (authorization hold)
        from app.services.razorpay_service import create_razorpay_order
        order_result = await create_razorpay_order(
            amount=body.amount,
            receipt=str(pledge.id),
            notes={"type": "pledge", "session_id": session_id, "pledge_id": str(pledge.id)},
            manual_capture=True
        )
        
        pledge.razorpay_order_id = order_result["id"]
        
        await pledge.save()
            
        return {
            "gateway": "razorpay",
            "pledge_id": str(pledge.id),
            "amount": body.amount,
            "order_id": order_result["id"],
            "key_id": order_result["key_id"],
            "company_name": session.company_name,
            "total_pledged": session.total_pledged,
            "status": pledge.status,
            "simulated": order_result.get("simulated", False)
        }


class RazorpayPledgeVerifyRequest(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


@router.post("/sessions/{session_id}/pledge/{pledge_id}/verify-razorpay")
async def verify_razorpay_pledge(
    session_id: str,
    pledge_id: str,
    body: RazorpayPledgeVerifyRequest,
    user: User = Depends(require_roles(["investor", "admin"]))
):
    """
    Verify the Razorpay signature for a session pledge (investment).
    """
    session = await FundraiseSession.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")
    pledge = await Pledge.get(pledge_id)
    if not pledge or pledge.user_id != str(user.id):
        raise HTTPException(status_code=404, detail="Pledge not found.")
    if pledge.status != "pending":
        return {
            "status": pledge.status, 
            "message": "Pledge is already processed.",
            "total_pledged": session.total_pledged,
            "investor_count": session.investor_count
        }
         
    from app.services.razorpay_service import verify_razorpay_signature
    is_valid = verify_razorpay_signature(
        razorpay_order_id=body.razorpay_order_id,
        razorpay_payment_id=body.razorpay_payment_id,
        razorpay_signature=body.razorpay_signature
    )
    if not is_valid:
        raise HTTPException(status_code=400, detail="Invalid signature. Verification failed.")
        
    pledge.status = "authorized"
    pledge.authorized_at = datetime.utcnow()
    pledge.razorpay_payment_id = body.razorpay_payment_id
    pledge.razorpay_signature = body.razorpay_signature
    await pledge.save()
    
    # Update session totals
    session.total_pledged += pledge.amount
    session.investor_count = await Pledge.find(
        Pledge.session_id == session_id,
        {"status": {"$in": ["pending", "authorized"]}}
    ).count()
    await session.save()
    
    # Emit WebSocket event via internal HTTP to fundraise-ws service
    fundraise_ws_url = os.getenv("FUNDRAISE_WS_URL", "http://localhost:5002")
    try:
        import httpx
        async with httpx.AsyncClient() as client:
            await client.post(f"{fundraise_ws_url}/emit", json={
                "event": "pledge-created",
                "room": f"session:{session_id}",
                "data": {
                    "pledge_id": str(pledge.id),
                    "investor_name": user.name[:2] + "***",  # anonymized
                    "amount": pledge.amount,
                    "total_pledged": session.total_pledged,
                    "investor_count": session.investor_count,
                    "soft_cap": session.funding_goal_soft_cap,
                    "hard_cap": session.funding_goal_hard_cap,
                    "progress_pct": round((session.total_pledged / session.funding_goal_hard_cap) * 100, 1),
                },
            }, timeout=5.0)
    except Exception as e:
        print(f"⚠️ Failed to emit WS event from verify endpoint: {e}")
        
    # Auto-close if hard cap is hit
    if session.total_pledged >= session.funding_goal_hard_cap:
        asyncio.create_task(close_session_internal(session_id))
        
    return {
        "status": "success", 
        "message": "Pledge payment authorized successfully.",
        "total_pledged": session.total_pledged,
        "investor_count": session.investor_count
    }


@router.get("/sessions/{session_id}/pledges")
async def get_pledges(session_id: str, user: User = Depends(get_current_user)):
    """Get all pledges for a session."""
    pledges = await Pledge.find(
        Pledge.session_id == session_id
    ).sort("-created_at").to_list()
    
    # Anonymize investor names unless the user is the venture owner or admin
    session = await FundraiseSession.get(session_id)
    is_owner = session and session.venture_user_id == str(user.id)
    is_admin = user.role == "admin"
    
    result = []
    for p in pledges:
        pledge_data = p.model_dump(by_alias=True)
        pledge_data["id"] = str(p.id)
        if not is_owner and not is_admin and session and session.status == "live":
            pledge_data["user_name"] = p.user_name[:2] + "***"
        result.append(pledge_data)
    
    return result


@router.delete("/sessions/{session_id}/pledge/{pledge_id}")
async def cancel_pledge(
    session_id: str,
    pledge_id: str,
    user: User = Depends(get_current_user),
):
    """Cancel a pledge during a live session."""
    pledge = await Pledge.get(pledge_id)
    if not pledge:
        raise HTTPException(status_code=404, detail="Pledge not found.")
    if pledge.user_id != str(user.id):
        raise HTTPException(status_code=403, detail="Can only cancel your own pledge.")
    if pledge.status not in ("pending", "authorized"):
        raise HTTPException(status_code=400, detail="Pledge cannot be cancelled in its current state.")
    
    # Cancel Stripe PaymentIntent
    if pledge.stripe_payment_intent_id:
        from app.services.stripe_service import cancel_payment_intent
        await cancel_payment_intent(pledge.stripe_payment_intent_id)
    
    pledge.status = "cancelled"
    pledge.cancelled_at = datetime.utcnow()
    await pledge.save()
    
    # Update session totals
    session = await FundraiseSession.get(session_id)
    if session:
        session.total_pledged = max(0, session.total_pledged - pledge.amount)
        session.investor_count = await Pledge.find(
            Pledge.session_id == session_id,
            {"status": {"$in": ["pending", "authorized"]}}
        ).count()
        await session.save()
        
        # Emit WebSocket event
        fundraise_ws_url = os.getenv("FUNDRAISE_WS_URL", "http://localhost:5002")
        try:
            import httpx
            async with httpx.AsyncClient() as client:
                await client.post(f"{fundraise_ws_url}/emit", json={
                    "event": "pledge-cancelled",
                    "room": f"session:{session_id}",
                    "data": {
                        "pledge_id": str(pledge.id),
                        "amount": pledge.amount,
                        "total_pledged": session.total_pledged,
                        "investor_count": session.investor_count,
                    },
                }, timeout=5.0)
        except Exception as e:
            print(f"⚠️ Failed to emit WS event: {e}")
    
    return {"status": "cancelled"}


# ──────────────────────────────────────────────────────────────────────────────
# 6. Round Close & Disbursement
# ──────────────────────────────────────────────────────────────────────────────

async def close_session_internal(session_id: str):
    """
    Internal function to close a fundraising session.
    Called automatically when hard cap is hit OR when scheduled end time passes.
    
    If total pledges < soft cap: cancel all PaymentIntents, refund emails, mark failed.
    If total pledges >= soft cap: capture all PaymentIntents, transfer to Connect, mark completed.
    """
    session = await FundraiseSession.get(session_id)
    if not session or session.status not in ("live", "scheduled"):
        return
    
    pledges = await Pledge.find(
        Pledge.session_id == session_id,
        Pledge.status == "authorized",
    ).to_list()
    
    total_authorized = sum(p.amount for p in pledges)
    
    from app.services.stripe_service import capture_payment_intent, cancel_payment_intent, create_connect_transfer
    from app.services.email_service import (
        send_fundraise_round_success_email,
        send_fundraise_investor_charged_email,
        send_fundraise_round_failed_email,
    )
    
    if total_authorized < session.funding_goal_soft_cap:
        # FAILED — below soft cap
        session.status = "failed"
        session.final_amount_raised = 0
        session.final_investor_count = 0
        await session.save()
        
        # Cancel all PaymentIntents / Refund Razorpay holds
        for pledge in pledges:
            if pledge.stripe_payment_intent_id:
                await cancel_payment_intent(pledge.stripe_payment_intent_id)
            elif pledge.razorpay_payment_id:
                from app.services.razorpay_service import refund_razorpay_payment
                try:
                    await refund_razorpay_payment(pledge.razorpay_payment_id)
                except Exception as e:
                    print(f"⚠️ Failed to refund Razorpay hold {pledge.razorpay_payment_id}: {e}")
            pledge.status = "cancelled"
            pledge.cancelled_at = datetime.utcnow()
            await pledge.save()
            
            # Send refund email to each investor
            investor = await User.get(pledge.user_id)
            if investor:
                asyncio.create_task(send_notification(
                    user_id=pledge.user_id,
                    title="Pledge Cancelled — Round Did Not Close",
                    content=f"The fundraising round for {session.company_name} did not reach its minimum goal. Your card hold of ₹{pledge.amount:,.2f} has been released.",
                    notification_type="pledge",
                    email_func=send_fundraise_round_failed_email,
                    email_kwargs={
                        "email": investor.email,
                        "name": investor.name,
                        "company_name": session.company_name,
                        "amount": pledge.amount,
                    },
                ))
        
        # Notify venture
        venture = await User.get(session.venture_user_id)
        if venture:
            asyncio.create_task(send_notification(
                user_id=session.venture_user_id,
                title="Round Did Not Close",
                content=f"Your fundraising session for {session.company_name} ended below the soft cap (₹{total_authorized:,.2f} / ₹{session.funding_goal_soft_cap:,.2f}). All pledges have been cancelled.",
                notification_type="fundraise_session",
            ))
    
    else:
        # SUCCESS — above soft cap
        session.status = "completed"
        session.final_amount_raised = total_authorized
        session.final_investor_count = len(pledges)
        
        # Ensure we have a Razorpay linked account if there are any Razorpay pledges
        has_razorpay_pledges = any(p.razorpay_payment_id for p in pledges)
        if has_razorpay_pledges and not session.razorpay_linked_account_id:
            venture = await User.get(session.venture_user_id)
            if venture:
                try:
                    from app.services.razorpay_service import create_linked_account
                    email = getattr(venture, "email", "") or "founder@example.com"
                    phone = getattr(venture, "phone", "") or "9999999999"
                    business_name = session.company_name or "Venture Business"
                    acc = await create_linked_account(email=email, phone=phone, business_name=business_name)
                    session.razorpay_linked_account_id = acc.get("id")
                    await session.save()
                except Exception as e:
                    print(f"⚠️ Failed to dynamically create Razorpay linked account: {e}")
        
        # Capture all authorized PaymentIntents / Razorpay payments
        stripe_total = 0.0
        razorpay_success_count = 0
        razorpay_total_transferred = 0.0
        
        for pledge in pledges:
            payment_id_for_email = None
            if pledge.stripe_payment_intent_id:
                await capture_payment_intent(pledge.stripe_payment_intent_id)
                stripe_total += pledge.amount
                payment_id_for_email = pledge.stripe_payment_intent_id
                pledge.status = "captured"
                pledge.captured_at = datetime.utcnow()
                await pledge.save()
            elif pledge.razorpay_payment_id:
                from app.services.razorpay_service import capture_razorpay_payment, create_route_transfer
                try:
                    await capture_razorpay_payment(pledge.razorpay_payment_id, pledge.amount)
                    payment_id_for_email = pledge.razorpay_payment_id
                    pledge.status = "captured"
                    pledge.captured_at = datetime.utcnow()
                    await pledge.save()
                    
                    if session.razorpay_linked_account_id:
                        try:
                            await create_route_transfer(
                                razorpay_payment_id=pledge.razorpay_payment_id,
                                linked_account_id=session.razorpay_linked_account_id,
                                amount=pledge.amount
                            )
                            razorpay_total_transferred += pledge.amount
                            razorpay_success_count += 1
                        except Exception as e:
                            print(f"⚠️ Failed to transfer Razorpay payment {pledge.razorpay_payment_id}: {e}")
                    else:
                        print(f"⚠️ Missing linked account for Razorpay Route Transfer on payment {pledge.razorpay_payment_id}")
                except Exception as e:
                    print(f"⚠️ Failed to capture Razorpay payment {pledge.razorpay_payment_id}: {e}")
            else:
                pledge.status = "captured"
                pledge.captured_at = datetime.utcnow()
                await pledge.save()
            
            # Send charge confirmation to each investor
            investor = await User.get(pledge.user_id)
            if investor:
                asyncio.create_task(send_notification(
                    user_id=pledge.user_id,
                    title="Investment Confirmed",
                    content=f"Your pledge of ₹{pledge.amount:,.2f} for {session.company_name} has been charged. Thank you for investing!",
                    notification_type="pledge",
                    email_func=send_fundraise_investor_charged_email,
                    email_kwargs={
                        "email": investor.email,
                        "name": investor.name,
                        "company_name": session.company_name,
                        "amount": pledge.amount,
                        "round_type": session.round_type,
                        "payment_intent_id": payment_id_for_email,
                    },
                ))
        
        # Transfer Stripe funds to venture's Connect account
        stripe_transfer_done = False
        if stripe_total > 0 and session.stripe_connect_account_id:
            try:
                await create_connect_transfer(
                    amount=stripe_total,
                    destination_account_id=session.stripe_connect_account_id,
                    session_id=session_id,
                )
                stripe_transfer_done = True
            except Exception as e:
                print(f"⚠️ Failed to transfer Stripe funds to Connect account: {e}")
        
        # Determine overall disbursement status
        total_razorpay_pledges = sum(1 for p in pledges if p.razorpay_payment_id)
        
        stripe_ok = (stripe_total == 0) or stripe_transfer_done
        razorpay_ok = (total_razorpay_pledges == 0) or (razorpay_success_count == total_razorpay_pledges)
        
        if stripe_ok and razorpay_ok:
            session.disbursement_status = "completed"
            session.disbursement_timestamp = datetime.utcnow()
        else:
            session.disbursement_status = "pending"  # manual intervention/retry needed
        
        await session.save()
        
        # Send post-round summary to venture
        venture = await User.get(session.venture_user_id)
        if venture:
            asyncio.create_task(send_notification(
                user_id=session.venture_user_id,
                title="Round Closed Successfully!",
                content=f"Congratulations! Your fundraising session for {session.company_name} raised ₹{total_authorized:,.2f} from {len(pledges)} investors.",
                notification_type="fundraise_session",
                email_func=send_fundraise_round_success_email,
                email_kwargs={
                    "email": venture.email,
                    "name": venture.name,
                    "company_name": session.company_name,
                    "total_raised": total_authorized,
                    "investor_count": len(pledges),
                    "round_type": session.round_type,
                },
            ))
    
    # Emit session-closed WebSocket event
    fundraise_ws_url = os.getenv("FUNDRAISE_WS_URL", "http://localhost:5002")
    try:
        import httpx
        async with httpx.AsyncClient() as client:
            await client.post(f"{fundraise_ws_url}/emit", json={
                "event": "session-status",
                "room": f"session:{session_id}",
                "data": {
                    "status": session.status,
                    "total_raised": session.final_amount_raised or 0,
                    "investor_count": session.final_investor_count or 0,
                },
            }, timeout=5.0)
    except Exception as e:
        print(f"⚠️ Failed to emit session close WS event: {e}")


@router.post("/sessions/{session_id}/close")
async def close_session(session_id: str, user: User = Depends(get_current_user)):
    """Manually close a session (admin or venture owner)."""
    session = await FundraiseSession.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")
    
    if session.venture_user_id != str(user.id) and user.role != "admin":
        raise HTTPException(status_code=403, detail="Only the venture owner or admin can close a session.")
    
    if session.status not in ("live", "scheduled"):
        raise HTTPException(status_code=400, detail="Session is not in a closeable state.")
    
    await close_session_internal(session_id)
    
    # Reload and return
    session = await FundraiseSession.get(session_id)
    return session


@router.post("/sessions/{session_id}/go-live")
async def go_live(session_id: str, user: User = Depends(get_current_user)):
    """Admin/system: manually set a session to live status."""
    session = await FundraiseSession.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")
    
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Admin access required.")
    
    if session.status != "scheduled":
        raise HTTPException(status_code=400, detail="Session must be in 'scheduled' status to go live.")
    
    session.status = "live"
    await session.save()
    
    # Emit WS event
    fundraise_ws_url = os.getenv("FUNDRAISE_WS_URL", "http://localhost:5002")
    try:
        import httpx
        async with httpx.AsyncClient() as client:
            await client.post(f"{fundraise_ws_url}/emit", json={
                "event": "session-status",
                "room": f"session:{session_id}",
                "data": {"status": "live"},
            }, timeout=5.0)
    except Exception as e:
        print(f"⚠️ Failed to emit session go-live WS event: {e}")
    
    # Notify all watchers
    watchers = await SessionWatcher.find(
        SessionWatcher.session_id == session_id
    ).to_list()
    
    from app.services.email_service import send_fundraise_session_live_email
    for w in watchers:
        watcher_user = await User.get(w.user_id)
        if watcher_user:
            asyncio.create_task(send_notification(
                user_id=w.user_id,
                title=f"{session.company_name} is LIVE!",
                content=f"The fundraising session for {session.company_name} is now live. Join now to invest!",
                notification_type="fundraise_session",
                link=f"/fundraise/sessions/{session_id}/live",
                email_func=send_fundraise_session_live_email,
                email_kwargs={
                    "email": watcher_user.email,
                    "name": watcher_user.name,
                    "company_name": session.company_name,
                    "session_id": session_id,
                },
            ))
    
    return session
