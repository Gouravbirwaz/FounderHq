import uuid
from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, JSON, String, Text

from app.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Company(Base):
    """Canonical registered startup / legal entity owned by a founder.

    Acts as the single source of truth for corporate registration, primary
    contact details, encrypted legal compliance documents, and KYB/KYC state
    across Fundraise, Funding Vault, and Startup League.
    """

    __tablename__ = "companies"

    id = Column(String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    owner_user_id = Column(String(128), nullable=False, index=True)
    is_default = Column(Boolean, nullable=False, default=True)

    # Legal entity identity
    company_name = Column(String(255), nullable=False)
    legal_entity_name = Column(String(255), nullable=False)
    entity_type = Column(String(64), nullable=False, default="Private Limited")
    cin_or_ein = Column(String(128), nullable=False, index=True)
    company_pan = Column(String(64), nullable=True)
    gst_number = Column(String(64), nullable=True)
    incorporation_date = Column(String(32), nullable=True)
    dpiit_recognized = Column(Boolean, nullable=False, default=False)
    dpiit_number = Column(String(100), nullable=True)

    sector = Column(String(128), nullable=False, default="Technology")
    stage = Column(String(64), nullable=False, default="Seed")
    country = Column(String(64), nullable=False, default="India")
    state = Column(String(128), nullable=True)
    registered_address = Column(Text, nullable=True)
    website_url = Column(String(512), nullable=True)
    linkedin_url = Column(String(512), nullable=True)
    product_demo_url = Column(String(512), nullable=True)
    profile_summary = Column(Text, nullable=True)

    # Primary contact / authorized founder
    primary_contact_name = Column(String(255), nullable=False)
    primary_contact_email = Column(String(255), nullable=False)
    primary_contact_phone = Column(String(64), nullable=False)
    primary_contact_role = Column(String(128), nullable=False, default="Founder & CEO")
    primary_contact_linkedin = Column(String(512), nullable=True)

    # Encrypted legal compliance document refs:
    # {doc_type: {storage_path, original_filename, mime_type, size_bytes, uploaded_at}}
    compliance_docs = Column(JSON, nullable=False, default=dict)

    # Authoritative admin review status (never self-certified by founder)
    kyb_status = Column(String(32), nullable=False, default="unverified")  # unverified | pending | verified | rejected
    kyc_status = Column(String(32), nullable=False, default="unverified")  # unverified | pending | verified | rejected
    verification_notes = Column(Text, nullable=True)
    verified_by = Column(String(128), nullable=True)
    verified_at = Column(DateTime(timezone=True), nullable=True)

    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow)
