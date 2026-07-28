import uuid
from datetime import datetime
from sqlalchemy import Column, String, DateTime, Text, Integer
from pgvector.sqlalchemy import Vector
from app.database import Base

class Lead(Base):
    __tablename__ = "leads"

    id = Column(String(50), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String(255), index=True, nullable=False)
    name = Column(String(255), nullable=False)
    phone = Column(String(50), nullable=False)
    email = Column(String(255), nullable=True)
    company = Column(String(255), default="Unknown Company")
    details = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    # ── New schema columns ────────────────────────────────────────────────────
    industry = Column(String(255), nullable=True)
    sub_industry = Column(String(255), nullable=True)
    startup_stage = Column(String(100), nullable=True)
    funding_required = Column(String(100), nullable=True)
    valuation = Column(String(100), nullable=True)
    business_model = Column(String(100), nullable=True)
    country = Column(String(100), nullable=True)
    target_market = Column(String(255), nullable=True)
    technology_stack = Column(Text, nullable=True)
    monthly_revenue = Column(String(100), nullable=True)
    monthly_growth = Column(String(50), nullable=True)
    active_users = Column(String(100), nullable=True)
    problem_statement = Column(Text, nullable=True)
    solution = Column(Text, nullable=True)
    pitch_summary = Column(Text, nullable=True)
    website_url = Column(String(512), nullable=True)
    pitch_deck_url = Column(String(512), nullable=True)
    startup_logo_url = Column(String(512), nullable=True)
    founded_year = Column(Integer, nullable=True)
    team_size = Column(Integer, nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    embedding = Column(Vector(1536), nullable=True)
    content_hash = Column(String(64), nullable=True)
