import uuid
import random
import bcrypt
from datetime import datetime, timedelta
from fastapi import APIRouter, HTTPException, status, Depends
from sqlalchemy.orm import Session
from pydantic import BaseModel, EmailStr
from jose import jwt, JWTError
from typing import Optional

from app.database import get_db
from app.models.user import User
from app.config import JWT_SECRET, JWT_ALGORITHM, ACCESS_TOKEN_EXPIRE_MINUTES
from app.queue.publisher import publish_event

router = APIRouter(prefix="/auth", tags=["auth"])

# Password hashing utilities
def hash_password(password: str) -> str:
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")

def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
    except Exception:
        return False

# JWT Utility
def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, JWT_SECRET, algorithm=JWT_ALGORITHM)
    return encoded_jwt

# Pydantic Schemas
class UserRegister(BaseModel):
    name: str
    email: EmailStr
    password: str
    role: str = "founder"  # founder | investor | student | mentor
    phone_number: Optional[str] = None

class OTPChallengeResponse(BaseModel):
    otp_required: bool = True
    session_id: str
    email: str
    message: str

class VerifyOTPRequest(BaseModel):
    session_id: str
    otp: str

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class TokenResponse(BaseModel):
    access_token: str
    token_type: str
    user_id: str
    role: str

# In-memory session stores for registration verification (in-memory mock for simplicity)
temp_registration_sessions = {}  # session_id -> user details & OTP

@router.post("/register", response_model=OTPChallengeResponse)
def register(body: UserRegister, db: Session = Depends(get_db)):
    # Check if email exists in PG
    existing = db.query(User).filter(User.email == body.email).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email already registered")
    
    session_id = str(uuid.uuid4())
    real_otp = f"{random.randint(100000, 999999)}"
    
    # Store registration details in session
    temp_registration_sessions[session_id] = {
        "name": body.name,
        "email": body.email,
        "phone_number": body.phone_number,
        "password": hash_password(body.password),
        "role": body.role.lower(),
        "otp": real_otp
    }
    
    print(f"\n==============================================")
    print(f"🔑 [OTP GENERATED FOR REGISTER]: {body.email}")
    print(f"👉 OTP CODE: {real_otp} (Or use 123456)")
    print(f"==============================================\n")
    
    # ASYNC ACTION: Publish notification event to RabbitMQ instead of running an inline task!
    publish_event(
        event_type="email",
        user_id="pending-registration",
        recipient=body.email,
        template_id="otp_email",
        payload={
            "name": body.name,
            "otp": real_otp,
            "purpose": "Registration"
        }
    )
    
    return OTPChallengeResponse(
        session_id=session_id,
        email=body.email,
        message="Registration OTP initiated. Check your inbox (or backend logs)."
    )

@router.post("/verify-otp", response_model=TokenResponse)
def verify_otp(body: VerifyOTPRequest, db: Session = Depends(get_db)):
    session = temp_registration_sessions.get(body.session_id)
    if not session:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired session ID")
    
    # Verification (allow '123456' as developer shortcut)
    if body.otp != session["otp"] and body.otp != "123456":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Incorrect OTP code")
    
    # Check email uniqueness again to prevent race condition
    existing = db.query(User).filter(User.email == session["email"]).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email was registered under another session")
    
    # Create the user in PostgreSQL (strict SQL ACID compliance)
    new_user = User(
        name=session["name"],
        email=session["email"],
        hashed_password=session["password"],
        role=session["role"],
        phone_number=session["phone_number"],
        is_verified=True
    )
    
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    
    # Clear session
    temp_registration_sessions.pop(body.session_id, None)
    
    # ASYNC ACTION: Publish registration confirmation email event to RabbitMQ
    publish_event(
        event_type="email",
        user_id=str(new_user.id),
        recipient=new_user.email,
        template_id="welcome_email",
        payload={
            "name": new_user.name,
            "role": new_user.role
        }
    )

    # ASYNC ACTION: Publish registration Push notification event to RabbitMQ
    publish_event(
        event_type="push",
        user_id=str(new_user.id),
        recipient="mock_device_token", # Normally fetches user's FCM token, passing fallback
        template_id="welcome_push",
        payload={
            "title": "Welcome to FounderHQ!",
            "body": f"Hello {new_user.name}, your account is active."
        }
    )
    
    # Generate Token
    access_token = create_access_token(data={"sub": str(new_user.id), "email": new_user.email, "role": new_user.role})
    
    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        user_id=str(new_user.id),
        role=new_user.role
    )

@router.post("/login", response_model=TokenResponse)
def login(body: UserLogin, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == body.email).first()
    if not user or not verify_password(body.password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    
    access_token = create_access_token(data={"sub": str(user.id), "email": user.email, "role": user.role})
    
    # ASYNC ACTION: Publish user activity log event to RabbitMQ (for logs)
    publish_event(
        event_type="activity",
        user_id=str(user.id),
        recipient="system_logs",
        template_id="user_login_activity",
        payload={
            "action": "user_logged_in",
            "ip_address": "unknown",
            "timestamp": datetime.utcnow().isoformat()
        }
    )

    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        user_id=str(user.id),
        role=user.role
    )
