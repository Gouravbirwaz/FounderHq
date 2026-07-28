from datetime import datetime
from typing import Optional
from beanie import Document
from pydantic import Field


class RoundAllocation(Document):
    """
    Represents an investor's reservation commitment in a fundraising round.
    Follows status transition: interested -> verified -> soft_commitment -> due_diligence -> hard_commitment -> funds_pending -> completed
    """
    campaign_id: str  # FK to Campaign
    investor_id: str  # FK to User
    investor_name: str
    amount: float
    status: str = "interested"  # interested | verified | soft_commitment | due_diligence | hard_commitment | funds_pending | completed
    locked_until: Optional[datetime] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "round_allocations"
