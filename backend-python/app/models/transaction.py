import uuid
from datetime import datetime
from sqlalchemy import Column, String, Float, DateTime
from app.database import Base

class Transaction(Base):
    __tablename__ = "transactions"

    id = Column(String(50), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String(255), nullable=False)
    amount = Column(Float, nullable=False)
    type = Column(String(100), nullable=False)  # "recharge" | "huddle_payment"
    method = Column(String(100), nullable=False)  # "razorpay" | "upi" | "vault"
    reference_id = Column(String(255), nullable=False)
    status = Column(String(50), default="success")
    timestamp = Column(DateTime, default=datetime.utcnow)
    receipt_number = Column(String(100), default=lambda: f"REC-{uuid.uuid4().hex[:8].upper()}")
