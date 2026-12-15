import uuid
from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Float, Integer, JSON, String, Text, UniqueConstraint

from app.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class VendorProfile(Base):
    """Registered service provider in the FounderHQ Vendor Marketplace."""

    __tablename__ = "vendor_profiles"

    id = Column(String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    owner_user_id = Column(String(128), nullable=False, unique=True, index=True)
    company_id = Column(String(64), nullable=True, index=True)

    # Step 1: Business basics
    business_name = Column(String(255), nullable=False, default="")
    description = Column(Text, nullable=False, default="")
    logo_url = Column(String(512), nullable=True)
    logo_vault_doc_id = Column(String(128), nullable=True)
    city = Column(String(128), nullable=False, default="")
    state = Column(String(128), nullable=False, default="")
    serves_remote = Column(Boolean, nullable=False, default=True)
    team_size = Column(String(64), nullable=False, default="1-10")
    years_in_business = Column(Integer, nullable=False, default=1)
    website = Column(String(512), nullable=True)

    # Contact details (kept hidden from buyers until quote acceptance)
    contact_email = Column(String(255), nullable=False, default="")
    contact_phone = Column(String(64), nullable=False, default="")

    # Step 2: Categories & services
    categories = Column(JSON, nullable=False, default=list)
    services = Column(JSON, nullable=False, default=list)
    min_price = Column(Float, nullable=True, index=True)
    max_price = Column(Float, nullable=True)
    min_delivery_days = Column(Integer, nullable=True, index=True)

    # Step 3: KYB verification documents & tax IDs (never exposed to buyers)
    gst_number = Column(String(64), nullable=True)
    pan_number = Column(String(64), nullable=True)
    cin_number = Column(String(128), nullable=True)
    kyb_docs = Column(JSON, nullable=False, default=dict)

    # Step 4: Portfolio items
    portfolio = Column(JSON, nullable=False, default=list)

    # Step 5: Progress, status & admin review
    current_step = Column(Integer, nullable=False, default=1)
    # pending | under_review | verified | rejected | suspended
    status = Column(String(32), nullable=False, default="pending", index=True)
    verified_badge = Column(Boolean, nullable=False, default=False)
    rejection_reason = Column(Text, nullable=True)
    admin_notes = Column(Text, nullable=True)
    reviewed_by = Column(String(128), nullable=True)
    submitted_at = Column(DateTime(timezone=True), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)

    # Aggregates updated by reviews
    avg_rating = Column(Float, nullable=False, default=0.0)
    review_count = Column(Integer, nullable=False, default=0)

    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow)


class VendorShortlistItem(Base):
    """Buyer's active shortlist (up to 5 verified vendors)."""

    __tablename__ = "vendor_shortlist_items"
    __table_args__ = (UniqueConstraint("buyer_user_id", "vendor_id", name="uq_shortlist_buyer_vendor"),)

    id = Column(String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    buyer_user_id = Column(String(128), nullable=False, index=True)
    vendor_id = Column(String(64), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)


class QuoteRequest(Base):
    """Multi-vendor RFQ submitted by a buyer."""

    __tablename__ = "vendor_quote_requests"

    id = Column(String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    buyer_user_id = Column(String(128), nullable=False, index=True)
    buyer_name = Column(String(255), nullable=False, default="")
    buyer_email = Column(String(255), nullable=False, default="")

    title = Column(String(255), nullable=False)
    requirement_description = Column(Text, nullable=False)
    structured_scope = Column(JSON, nullable=True)  # AI-assisted / buyer-edited {items, deliverables, constraints}
    budget_min = Column(Float, nullable=True)
    budget_max = Column(Float, nullable=True)
    currency = Column(String(8), nullable=False, default="INR")
    deadline_date = Column(String(64), nullable=True)
    location = Column(String(255), nullable=True)
    remote_ok = Column(Boolean, nullable=False, default=True)

    # open | awarded | expired | closed
    status = Column(String(32), nullable=False, default="open", index=True)
    accepted_quote_id = Column(String(64), nullable=True)
    ai_comparison_cache = Column(JSON, nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)

    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow)


class QuoteRequestTarget(Base):
    """Per-vendor invitation/tracking row for a QuoteRequest (supports registered + external invited vendors)."""

    __tablename__ = "vendor_quote_request_targets"

    id = Column(String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    request_id = Column(String(64), nullable=False, index=True)
    vendor_id = Column(String(64), nullable=True, index=True)
    vendor_owner_user_id = Column(String(128), nullable=True, index=True)
    vendor_name_snapshot = Column(String(255), nullable=False, default="")

    # Optional external 3rd-party vendor invited by email (Hybrid Quote Hub)
    external_email = Column(String(255), nullable=True, index=True)
    external_token = Column(String(128), nullable=True, unique=True, index=True)

    # sent | viewed | quoted | declined | expired
    status = Column(String(32), nullable=False, default="sent", index=True)
    decline_reason = Column(Text, nullable=True)
    viewed_at = Column(DateTime(timezone=True), nullable=True)
    responded_at = Column(DateTime(timezone=True), nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)
    reminder_48h_sent_at = Column(DateTime(timezone=True), nullable=True)
    expiry_notified_at = Column(DateTime(timezone=True), nullable=True)

    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow)


class VendorQuote(Base):
    """Structured quote submitted by a vendor for a QuoteRequestTarget."""

    __tablename__ = "vendor_quotes"

    id = Column(String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    request_id = Column(String(64), nullable=False, index=True)
    target_id = Column(String(64), nullable=False, unique=True, index=True)
    vendor_id = Column(String(64), nullable=True, index=True)
    vendor_owner_user_id = Column(String(128), nullable=True, index=True)
    vendor_name = Column(String(255), nullable=False, default="")
    external_email = Column(String(255), nullable=True)
    external_phone = Column(String(64), nullable=True)

    line_items = Column(JSON, nullable=False, default=list)  # [{title, amount, notes}]
    total_price = Column(Float, nullable=False)
    currency = Column(String(8), nullable=False, default="INR")
    tax_included = Column(Boolean, nullable=False, default=False)
    inclusions = Column(JSON, nullable=False, default=list)
    exclusions = Column(JSON, nullable=False, default=list)
    delivery_days = Column(Integer, nullable=False)
    payment_terms = Column(String(255), nullable=False, default="")
    valid_until = Column(String(64), nullable=False, default="")
    notes = Column(Text, nullable=True)

    pdf_vault_doc_id = Column(String(128), nullable=True)
    pdf_filename = Column(String(255), nullable=True)

    # submitted | shortlisted | accepted | rejected
    status = Column(String(32), nullable=False, default="submitted", index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow)


class VendorReview(Base):
    """Buyer rating (1-5) and review tied uniquely to an accepted quote."""

    __tablename__ = "vendor_reviews"

    id = Column(String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    quote_id = Column(String(64), nullable=False, unique=True, index=True)
    request_id = Column(String(64), nullable=False, index=True)
    vendor_id = Column(String(64), nullable=False, index=True)
    buyer_user_id = Column(String(128), nullable=False, index=True)
    buyer_name = Column(String(255), nullable=False, default="Buyer")
    rating = Column(Integer, nullable=False)  # 1..5
    review_text = Column(Text, nullable=False, default="")
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)
