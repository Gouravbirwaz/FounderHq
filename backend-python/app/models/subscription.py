import uuid
from datetime import datetime
from sqlalchemy import Column, String, DateTime
from app.database import Base

class Subscription(Base):
    __tablename__ = "subscriptions"

    id = Column(String(50), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String(255), index=True, nullable=False)
    plan = Column(String(50), default="free")
    status = Column(String(50), default="inactive")
    razorpay_subscription_id = Column(String(255), nullable=True)
    razorpay_payment_id = Column(String(255), nullable=True)
    current_period_start = Column(DateTime, nullable=True)
    current_period_end = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
