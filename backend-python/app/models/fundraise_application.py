from datetime import datetime
from typing import Optional, List, Dict, Any
from beanie import Document
from pydantic import Field


class FundraiseApplication(Document):
    """
    Represents a venture's application to raise funds on the FounderHQ platform.
    Tracks the full lifecycle from submission through KYB verification, admin review,
    slot payment, and session scheduling.
    """
    # Applicant
    venture_user_id: str
    company_id: Optional[str] = None

    # ─── Company Info ───────────────────────────────────────────
    company_name: str = ""
    company_description: str = ""
    sector: str = "Technology"  # fintech | saas | healthtech | etc.
    website_url: Optional[str] = None
    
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
    
    # ─── Founder Verification ──────────────────────────────────
    founder_name: Optional[str] = None
    founder_email: Optional[str] = None
    founder_phone: Optional[str] = None
    designation: Optional[str] = None
    founder_linkedin: Optional[str] = None
    
    founder_pan_url: Optional[str] = None
    founder_aadhaar_url: Optional[str] = None
    founder_selfie_url: Optional[str] = None
    founder_address_proof_url: Optional[str] = None
    
    # ─── Business Information ──────────────────────────────────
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
    
    # ─── Financial Information ─────────────────────────────────
    annual_revenue: Optional[float] = 0.0
    mrr: Optional[float] = 0.0
    burn_rate: Optional[float] = 0.0
    runway: Optional[float] = 12.0  # in months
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
    
    # ─── Legal Information ─────────────────────────────────────
    founders_agreement_url: Optional[str] = None
    shareholders_agreement_url: Optional[str] = None
    esop_details_url: Optional[str] = None
    patent_docs_urls: Optional[List[str]] = []
    trademark_docs_urls: Optional[List[str]] = []
    ip_ownership_urls: Optional[List[str]] = []
    
    founding_team: List[Dict[str, Any]] = []  # [{name, role, linkedin_url, bio}]
    financials_url: Optional[str] = None
    additional_documents: List[Dict[str, Any]] = []  # [{name, url, is_public, category}]
    
    # Funding goals (round settings)
    funding_goal_soft_cap: float
    funding_goal_hard_cap: float
    round_type: str  # equity | safe | revenue_share
    equity_offered: Optional[float] = None  # percentage, for equity rounds
    revenue_share_percentage: Optional[float] = None  # for revenue_share rounds
    safe_valuation_cap: Optional[float] = None  # for SAFE rounds
    
    # Session preferences
    requested_duration_minutes: int = 60  # 30 to 1440 (1 day)
    
    # Slot fee — calculated based on duration
    slot_fee_amount: float = 0.0
    slot_fee_checkout_session_id: Optional[str] = None
    slot_fee_payment_id: Optional[str] = None
    slot_fee_paid: bool = False
    
    # Review pipeline
    status: str = "pending_review"
    # Status flow:
    #   pending_review → kyb_in_progress → pending_manual_review
    #   → approved | rejected | info_requested
    #   approved → slot_payment_pending → slot_paid → scheduled
    
    # KYB verification
    kyb_verification_id: Optional[str] = None
    kyb_status: Optional[str] = None  # pending | passed | failed
    
    # Admin review
    admin_notes: List[Dict[str, Any]] = []  # [{admin_id, admin_name, note, action, timestamp}]
    rejection_reason: Optional[str] = None
    info_request_message: Optional[str] = None
    reviewed_by: Optional[str] = None  # admin user_id
    
    # Stripe Connect (venture's connected account)
    stripe_connect_account_id: Optional[str] = None
    
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "fundraise_applications"

    @staticmethod
    def calculate_slot_fee(duration_minutes: int) -> float:
        """
        Calculate slot fee based on requested session duration.
        Tiered pricing:
        - 30 min:   ₹2,500
        - 60 min:   ₹5,000
        - 120 min:  ₹8,000
        - 240 min:  ₹12,000
        - 480 min:  ₹20,000
        - 1440 min: ₹50,000
        Linear interpolation between tiers.
        """
        tiers = [
            (30, 2500),
            (60, 5000),
            (120, 8000),
            (240, 12000),
            (480, 20000),
            (1440, 50000),
        ]
        
        duration_minutes = max(30, min(1440, duration_minutes))
        
        for i in range(len(tiers) - 1):
            low_dur, low_fee = tiers[i]
            high_dur, high_fee = tiers[i + 1]
            if low_dur <= duration_minutes <= high_dur:
                ratio = (duration_minutes - low_dur) / (high_dur - low_dur)
                return round(low_fee + ratio * (high_fee - low_fee), 2)
        
        return tiers[-1][1]
