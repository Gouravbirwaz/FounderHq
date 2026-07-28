from datetime import datetime
from typing import Optional, List, Dict, Any
from beanie import Document
from pydantic import Field

class Campaign(Document):
    owner_id: str
    owner_name: str
    title: str
    description: str
    funding_goal: float  # in INR
    min_threshold_percentage: float = 70.0  # e.g., 70% threshold
    equity_offered: float  # in %
    use_of_funds: List[Dict[str, Any]] = []  # e.g., [{"label": "product", "pct": 40}, ...]
    amount_raised: float = 0.0
    
    # Fundraising Round attributes
    valuation: float = 50000000.0
    min_investment: float = 100000.0  # target ticket min
    max_investment: float = 1000000.0  # target ticket max
    opening_date: Optional[datetime] = None
    closing_date: Optional[datetime] = None
    premium_level: str = "free"  # "free" | "featured_gold" | "featured_platinum" (Startup Premium Listing)
    
    offline_commitments: List[Dict[str, Any]] = []  # e.g., [{"amount": 100000, "proof": "doc.pdf", "status": "pending" | "approved"}]
    traction_metrics: Dict[str, Any] = {}  # e.g., {"stripe": {"connected": True, "mrr": 450000.0}, "aws": {"connected": True, "spend": 25000.0}}
    tranches: List[Dict[str, Any]] = []  # milestones: [{"label": "MVP", "pct": 25, "status": "locked" | "released", "proof": "url"}]
    documents: List[Dict[str, Any]] = []  # gated documents: [{"name": "Cap table", "file_url": "url", "category": "cap_table"}]
    status: str = "pending_approval"  # "pending_approval" | "active" | "frozen" | "rolled_back" | "completed"
    deadline: datetime = Field(default_factory=datetime.utcnow)
    flags: List[Dict[str, Any]] = []  # community reports: [{"reason": "...", "detail": "...", "reporter": "..."}]
    investments: List[Dict[str, Any]] = []  # ledger: [{"investor_id": "...", "investor_name": "...", "amount": 10000.0, "timestamp": datetime}]
    shareholders: List[Dict[str, Any]] = []  # team/shareholder information: [{"name": "...", "role": "...", "equity": 10.0}]
    escrow_balance: float = 0.0
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "campaigns"
