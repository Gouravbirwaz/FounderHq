from datetime import datetime
from typing import Optional
from beanie import Document
from pydantic import Field


class Pledge(Document):
    """
    Represents an investor's pledge (commitment) during a live fundraising session.
    Each pledge creates a Stripe PaymentIntent with capture_method=manual,
    which authorizes the card but does not charge until round close.
    """
    user_id: str  # investor user ID
    user_name: str  # denormalized for display
    session_id: str  # FK to FundraiseSession
    amount: float
    
    # Stripe Payment Intent
    stripe_payment_intent_id: Optional[str] = None
    stripe_client_secret: Optional[str] = None  # for frontend confirmation
    
    # Razorpay Details
    razorpay_order_id: Optional[str] = None
    razorpay_payment_id: Optional[str] = None
    razorpay_signature: Optional[str] = None
    
    # Status flow: pending → authorized → captured | cancelled | refunded
    status: str = "pending"
    
    # Timestamps
    authorized_at: Optional[datetime] = None
    captured_at: Optional[datetime] = None
    cancelled_at: Optional[datetime] = None
    
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "pledges"
