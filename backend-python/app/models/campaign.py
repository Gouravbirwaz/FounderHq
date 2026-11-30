from datetime import datetime
from typing import Optional, List, Dict, Any
from beanie import Document
from pydantic import Field


class Campaign(Document):
    owner_id: str
    owner_name: str
    company_id: Optional[str] = None
    company_name: Optional[str] = None
    title: str
    description: str
    sector: str = "Technology"
    stage: str = "Seed"  # "Pre-Seed" | "Seed" | "Series A" | "Bridge"
    instrument_type: str = "safe"  # "safe" | "equity" | "ccd" | "revenue_share"
    cin_or_ein: Optional[str] = None
    website_url: Optional[str] = None
    pitch_deck_url: Optional[str] = None
    kyb_verified: bool = False

    funding_goal: float  # in INR
    min_threshold_percentage: float = 70.0  # e.g., 70% minimum closing threshold
    equity_offered: float  # in %
    safe_discount_pct: Optional[float] = 20.0
    use_of_funds: List[Dict[str, Any]] = []  # e.g., [{"label": "product", "pct": 40}, ...]
    amount_raised: float = 0.0

    # Fundraising Round attributes
    valuation: float = 50000000.0
    min_investment: float = 100000.0  # target ticket min
    max_investment: float = 1000000.0  # target ticket max
    opening_date: Optional[datetime] = None
    closing_date: Optional[datetime] = None
    duration_days: int = 30
    premium_level: str = "free"  # "free" | "featured_gold" | "featured_platinum"
    watchers: List[str] = []  # Interested investors subscribed to lifecycle updates
    threshold_notified: bool = False
    notified_24h_closing: bool = False
    outcome: Optional[str] = None  # "successful" | "unsuccessful"
    closed_at: Optional[datetime] = None
    approved_by: Optional[str] = None
    approved_at: Optional[datetime] = None
    settlement_summary: Dict[str, Any] = {}

    # Real reported financials (entered/updated by founder, audited on change)
    financials: Dict[str, Any] = {}  # {"mrr": float, "arr": float, "burn_rate": float, "runway_months": float, "paying_customers": int, "mom_growth_pct": float, "gross_margin_pct": float, "fiscal_period": str}
    offline_commitments: List[Dict[str, Any]] = []  # [{"amount": float, "description": str, "proof_url": str, "status": "pending" | "approved" | "rejected"}]
    traction_metrics: Dict[str, Any] = {}
    tranches: List[Dict[str, Any]] = []  # milestones: [{"label": str, "pct": float, "status": "locked" | "pending_review" | "released", "proof_details": str, "proof_url": str}]
    documents: List[Dict[str, Any]] = []  # gated documents: [{"name": str, "file_url": str, "category": str}]
    status: str = "pending_approval"  # "pending_approval" | "active" | "frozen" | "rejected" | "rolled_back" | "completed"
    rejection_reason: Optional[str] = None
    deadline: datetime = Field(default_factory=datetime.utcnow)
    flags: List[Dict[str, Any]] = []
    investments: List[Dict[str, Any]] = []  # settled ledger: [{"allocation_id": str, "investor_id": str, "investor_name": str, "amount": float, "method": str, "payment_ref": str, "timestamp": datetime}]
    shareholders: List[Dict[str, Any]] = []  # [{"name": str, "role": str, "equity": float}]
    escrow_balance: float = 0.0
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "campaigns"
