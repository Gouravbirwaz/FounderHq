from datetime import datetime
from typing import Optional
from beanie import Document
from pydantic import Field


class RoundAllocation(Document):
    """
    Represents an investor's commitment & settlement lifecycle in a fundraising round.
    Status lifecycle:
      soft_commitment -> funds_pending -> completed | cancelled
    """
    campaign_id: str  # FK to Campaign
    investor_id: str  # FK to User
    investor_name: str
    investor_email: Optional[str] = None
    amount: float
    instrument_type: str = "safe"
    implied_equity_pct: float = 0.0
    status: str = "soft_commitment"  # soft_commitment | due_diligence | hard_commitment | funds_pending | completed | cancelled | refund_pending | refunded

    # Real settlement & refund metadata
    payment_method: Optional[str] = None  # "razorpay" | "bank_wire" | "upi_escrow"
    razorpay_order_id: Optional[str] = None
    razorpay_payment_id: Optional[str] = None
    razorpay_signature: Optional[str] = None
    utr_reference: Optional[str] = None
    payment_proof_url: Optional[str] = None
    settled_amount: float = 0.0
    verified_by: Optional[str] = None
    verified_at: Optional[datetime] = None
    refund_reference: Optional[str] = None
    refunded_at: Optional[datetime] = None
    notes: Optional[str] = None

    locked_until: Optional[datetime] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "round_allocations"
