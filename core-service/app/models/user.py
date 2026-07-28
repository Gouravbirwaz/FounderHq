import uuid
from datetime import datetime
from sqlalchemy import Column, String, Boolean, Float, DateTime, Text, JSON
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base

class User(Base):
    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(255), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(50), default="founder")  # founder | investor | student | mentor | admin
    phone_number = Column(String(50), nullable=True)
    bio = Column(Text, nullable=True)
    company = Column(String(255), nullable=True)
    is_verified = Column(Boolean, default=False)
    vetting_badge = Column(Boolean, default=False)
    is_accredited_investor = Column(Boolean, default=False)
    kyc_verified = Column(Boolean, default=False)
    is_pro = Column(Boolean, default=False)
    call_credits = Column(Float, default=10.0)
    
    # Investor profile attributes aligned for schema parity
    net_worth_range = Column(String(255), nullable=True)
    linkedin_url = Column(String(512), nullable=True)
    pan_number = Column(String(100), nullable=True)
    aadhaar_number = Column(String(100), nullable=True)
    investor_type = Column(String(100), nullable=True)  # "basic" | "professional" | "institutional"
    investor_trust_score = Column(Float, default=50.0)
    accreditation_proof_url = Column(String(512), nullable=True)
    kyc_documents = Column(JSON, default=list)
    
    kyb_verified = Column(Boolean, default=False)
    reg_number = Column(String(100), nullable=True)
    reg_country = Column(String(100), nullable=True)
    selfie_url = Column(String(512), nullable=True)
    photo_id_url = Column(String(512), nullable=True)
    avatar_url = Column(String(512), nullable=True)
    holdings = Column(JSON, default=dict)
    cash_balance = Column(Float, default=1000000.0)
    realized_pnl = Column(Float, default=0.0)
    fcm_token = Column(String(512), nullable=True)
    stripe_connect_account_id = Column(String(255), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    content_hash = Column(String(64), nullable=True)
