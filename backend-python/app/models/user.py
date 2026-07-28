import uuid
from datetime import datetime
from typing import Optional, Any
from sqlalchemy import Column, String, Boolean, Float, DateTime, Text, JSON
from sqlalchemy.dialects.postgresql import UUID
from pgvector.sqlalchemy import Vector
from app.database import Base

class SQLAlchemyQueryResult:
    def __init__(self, query_obj, db_session):
        self.query_obj = query_obj
        self.db_session = db_session

    def limit(self, n):
        self.query_obj = self.query_obj.limit(n)
        return self

    async def count(self) -> int:
        try:
            return self.query_obj.count()
        finally:
            self.db_session.close()

    async def to_list(self) -> list:
        try:
            return self.query_obj.all()
        finally:
            self.db_session.close()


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
    interests = Column(JSON, default=list)
    looking_for = Column(JSON, default=list)
    is_pro = Column(Boolean, default=False)
    call_credits = Column(Float, default=10.0)
    
    # Investor profile attributes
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
    embedding = Column(Vector(1536), nullable=True)
    content_hash = Column(String(64), nullable=True)

    # Settings subclass kept empty for Beanie compatibility/no-op
    class Settings:
        name = "users"

    @classmethod
    async def get(cls, user_id: Any) -> Optional["User"]:
        if not user_id:
            return None
        from app.database import SessionLocal
        db = SessionLocal()
        try:
            import uuid
            # Handle potential string/UUID parsing
            if isinstance(user_id, str):
                try:
                    user_id = uuid.UUID(user_id)
                except ValueError:
                    return None
            return db.query(cls).filter(cls.id == user_id).first()
        except Exception as e:
            print(f"Error in User.get({user_id}): {e}")
            return None
        finally:
            db.close()

    @classmethod
    async def find_one(cls, *criterion) -> Optional["User"]:
        from app.database import SessionLocal
        db = SessionLocal()
        try:
            query = db.query(cls)
            for c in criterion:
                if isinstance(c, dict):
                    for field_name, value in c.items():
                        column = getattr(cls, field_name, None)
                        if column is not None:
                            if isinstance(value, dict):
                                if "$regex" in value:
                                    reg = value["$regex"]
                                    query = query.filter(column.ilike(f"%{reg}%"))
                            else:
                                query = query.filter(column == value)
                else:
                    query = query.filter(c)
            return query.first()
        except Exception as e:
            print(f"Error in User.find_one: {e}")
            return None
        finally:
            db.close()

    @classmethod
    def find(cls, *criterion) -> SQLAlchemyQueryResult:
        from app.database import SessionLocal
        db = SessionLocal()
        query = db.query(cls)
        for c in criterion:
            if isinstance(c, dict):
                for field_name, value in c.items():
                    column = getattr(cls, field_name, None)
                    if column is not None:
                        if isinstance(value, dict):
                            if "$regex" in value:
                                reg = value["$regex"]
                                query = query.filter(column.ilike(f"%{reg}%"))
                        else:
                            query = query.filter(column == value)
            else:
                query = query.filter(c)
        return SQLAlchemyQueryResult(query, db)

    async def insert(self) -> "User":
        from app.database import SessionLocal
        db = SessionLocal()
        try:
            if self.id is None:
                self.id = uuid.uuid4()
            elif isinstance(self.id, str):
                self.id = uuid.UUID(self.id)
            db.add(self)
            db.commit()
            db.refresh(self)
            return self
        finally:
            db.close()

    async def save(self) -> "User":
        from app.database import SessionLocal
        db = SessionLocal()
        try:
            if isinstance(self.id, str):
                self.id = uuid.UUID(self.id)
            db.merge(self)
            db.commit()
            return self
        finally:
            db.close()

    async def delete(self) -> "User":
        from app.database import SessionLocal
        db = SessionLocal()
        try:
            if isinstance(self.id, str):
                self.id = uuid.UUID(self.id)
            merged = db.merge(self)
            db.delete(merged)
            db.commit()
            return self
        finally:
            db.close()
