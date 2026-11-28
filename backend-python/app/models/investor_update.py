from datetime import datetime
from typing import Optional, List, Dict, Any
from beanie import Document
from pydantic import Field


class InvestorUpdate(Document):
    """
    Structured Monthly Investor Update broadcast to angels, venture partners, and syndicate watchers.
    Tracks runway, burn, MRR, key wins, and critical asks.
    """
    founder_id: str
    company_name: str
    month_year: str  # e.g. "November 2026", "Q4 2026"
    
    # Financial Vitals
    mrr: float = 0.0
    cash_in_bank: float = 0.0
    net_burn_rate: float = 0.0
    runway_months: float = 0.0
    mom_growth_percent: Optional[float] = None
    
    # Narrative Sections
    highlights: List[str] = []   # "The Good" - Milestones, closed deals, launches
    lowlights: List[str] = []    # "The Bad" - Product bugs, churn, delayed pilots
    kpis: Dict[str, Any] = {}    # Key performance indicators (users, pilots, DAU)
    asks: List[str] = []         # How investors can help: intros, hires, advice
    
    status: str = "published"    # "draft" | "published" | "archived"
    views_count: int = 0
    recipients_count: int = 0
    
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "investor_updates"
