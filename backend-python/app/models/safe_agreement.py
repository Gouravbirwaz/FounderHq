from datetime import datetime
from typing import Optional, List, Dict, Any
from beanie import Document
from pydantic import Field


class SafeAgreement(Document):
    """
    Standard Y Combinator Post-Money Simple Agreement for Future Equity (SAFE).
    Supports Valuation Cap, Discount, or MFN terms, with dual digital e-signatures.
    """
    founder_id: str
    company_name: str
    company_legal_name: Optional[str] = None
    company_state_or_country: str = "Delaware, USA / India"
    
    investor_id: Optional[str] = None
    investor_name: str
    investor_email: str
    investor_entity_type: str = "Individual Angel"  # "Individual Angel" | "Venture Fund" | "Family Office" | "Syndicate"
    
    safe_type: str = "valuation_cap"  # "valuation_cap" | "discount_only" | "valuation_cap_and_discount" | "mfn"
    purchase_amount: float = 25000.0  # Investment amount in USD / INR
    currency: str = "USD"  # "USD" | "INR"
    valuation_cap: Optional[float] = 5000000.0  # e.g. $5M post-money valuation cap
    discount_rate: Optional[float] = 20.0  # e.g. 20% discount (optional)
    has_mfn_clause: bool = True
    has_pro_rata_rights: bool = True

    status: str = "draft"  # "draft" | "pending_signature" | "founder_signed" | "executed" | "voided"
    
    # E-Signature metadata
    founder_signature_name: Optional[str] = None
    founder_signed_at: Optional[datetime] = None
    founder_ip: Optional[str] = None
    founder_signature_hash: Optional[str] = None
    
    investor_signature_name: Optional[str] = None
    investor_signed_at: Optional[datetime] = None
    investor_ip: Optional[str] = None
    investor_signature_hash: Optional[str] = None
    
    deal_room_id: Optional[str] = None
    notes: Optional[str] = None
    
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)
    executed_at: Optional[datetime] = None

    class Settings:
        name = "safe_agreements"
