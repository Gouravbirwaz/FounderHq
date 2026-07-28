from datetime import datetime
from typing import Optional, List, Dict, Any
from beanie import Document
from pydantic import Field


class FundraiseSession(Document):
    """
    Represents a scheduled/live/completed fundraising session.
    Created when an admin schedules a date/time for an approved application.
    This is the public-facing entity that investors interact with.
    """
    application_id: str  # FK to FundraiseApplication
    venture_user_id: str  # FK to User (the venture/founder)
    
    # Display info (denormalized from application for fast reads)
    company_name: str
    company_description: str
    sector: str
    website_url: Optional[str] = None
    founding_team: List[Dict[str, Any]] = []
    pitch_deck_url: str
    public_documents: List[Dict[str, Any]] = []  # only docs marked is_public=True
    
    # Funding parameters
    funding_goal_soft_cap: float
    funding_goal_hard_cap: float
    round_type: str  # equity | safe | revenue_share
    equity_offered: Optional[float] = None
    revenue_share_percentage: Optional[float] = None
    safe_valuation_cap: Optional[float] = None
    
    # Schedule
    scheduled_at: datetime
    scheduled_end_at: datetime
    duration_minutes: int = 60
    
    # Session state
    status: str = "scheduled"
    # Status flow: scheduled → live → completed | failed | cancelled
    
    # Live metrics (updated in real-time)
    total_pledged: float = 0.0
    investor_count: int = 0
    watcher_count: int = 0
    
    # Stripe Connect account for disbursement
    stripe_connect_account_id: Optional[str] = None
    razorpay_linked_account_id: Optional[str] = None
    
    # Post-round summary
    final_amount_raised: Optional[float] = None
    final_investor_count: Optional[int] = None
    disbursement_status: Optional[str] = None  # pending | completed | failed
    disbursement_timestamp: Optional[datetime] = None
    
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "fundraise_sessions"
