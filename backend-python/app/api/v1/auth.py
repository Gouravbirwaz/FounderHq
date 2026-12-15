from fastapi import APIRouter, HTTPException, status, Depends, UploadFile, File
from sqlalchemy.orm import Session
from app.database import get_sql_db
import os
import uuid
from app.models.user import User
from app.models.schemas import UserRegister, UserLogin, TokenResponse, UserUpdate
from app.auth import hash_password, verify_password, create_access_token, get_current_user

router = APIRouter(prefix="/auth", tags=["auth"])


# In-memory session stores for 2-step verification
active_otp_sessions = {}        # session_id -> {"email": str, "otp": str, "user_id": str}
temp_registration_sessions = {} # session_id -> {"name": str, "email": str, "phone_number": str, "password": str, "role": str, "otp": str}

import random
from typing import Optional
from pydantic import BaseModel

class OTPChallengeResponse(BaseModel):
    otp_required: bool = True
    session_id: str
    email: str
    message: str = "OTP verification code sent"

class VerifyOTPRequest(BaseModel):
    session_id: str
    otp: str

class GoogleAuthRequest(BaseModel):
    id_token: Optional[str] = None
    email: Optional[str] = None
    name: Optional[str] = None
    role: Optional[str] = None
    phone_number: Optional[str] = None
    interests: Optional[list[str]] = []
    looking_for: Optional[list[str]] = []
    login_mode: Optional[str] = None

import httpx
from jose import jwt
from dotenv import load_dotenv

GOOGLE_CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs"

def get_google_client_id() -> str:
    try:
        from app.database import env_path
        if env_path and env_path.exists():
            load_dotenv(dotenv_path=env_path, override=True)
    except Exception as e:
        print(f"Error reloading .env dynamically: {e}")
    return os.getenv("GOOGLE_CLIENT_ID", "")

async def verify_google_token(token: str) -> dict:
    is_prod = os.getenv("ENVIRONMENT") == "production"
    
    # 1. Developer bypass/mock login check (non-production only)
    if token.startswith("mock_google_"):
        if is_prod:
            raise HTTPException(status_code=400, detail="Mock Google tokens are not allowed in production")
        parts = token.split("_")
        email = parts[2] if len(parts) > 2 else "dev@founderhq.com"
        name = parts[3].replace("-", " ") if len(parts) > 3 else "Dev Innovator"
        return {"email": email, "name": name, "verified": True}
        
    google_client_id = get_google_client_id()
    if not google_client_id:
        if is_prod:
            raise HTTPException(status_code=500, detail="Google client ID is not configured on the server")
        # Fallback decode without signature verification if no client ID is configured for safety
        try:
            unverified_claims = jwt.get_unverified_claims(token)
            return {
                "email": unverified_claims.get("email"),
                "name": unverified_claims.get("name"),
                "verified": False
            }
        except Exception as e:
            print(f"Error decoding unverified token: {e}")
            raise HTTPException(status_code=400, detail="Invalid token format")

    try:
        # Fetch Google's public certificates
        async with httpx.AsyncClient() as client:
            resp = await client.get(GOOGLE_CERTS_URL)
            if resp.status_code != 200:
                raise HTTPException(status_code=500, detail="Unable to retrieve Google certs")
            jwks = resp.json()
            
        unverified_header = jwt.get_unverified_header(token)
        kid = unverified_header.get("kid")
        
        # Find key matching the kid
        key = None
        for jwk in jwks.get("keys", []):
            if jwk.get("kid") == kid:
                key = jwk
                break
                
        if not key:
            raise HTTPException(status_code=400, detail="Matching public key not found in Google certs")

        # Decode and verify token using the correct key
        payload = jwt.decode(
            token,
            key,
            algorithms=["RS256"],
            audience=google_client_id,
            issuer="https://accounts.google.com"
        )
        return {
            "email": payload.get("email"),
            "name": payload.get("name"),
            "verified": True
        }
    except Exception as e:
        print(f"Google token verification failed: {e}")
        if is_prod:
            raise HTTPException(status_code=400, detail=f"Google token verification failed: {str(e)}")
        # Try unverified decode as safety fallback for non-production
        try:
            unverified_claims = jwt.get_unverified_claims(token)
            if unverified_claims.get("email"):
                return {
                    "email": unverified_claims.get("email"),
                    "name": unverified_claims.get("name"),
                    "verified": False
                }
        except Exception:
            pass
        raise HTTPException(status_code=400, detail=f"Google token verification failed: {str(e)}")

@router.get("/config")
async def get_auth_config():
    return {
        "google_client_id": get_google_client_id()
    }


@router.post("/register", response_model=OTPChallengeResponse)
async def register(body: UserRegister):
    existing = await User.find_one(User.email == body.email)
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    session_id = str(uuid.uuid4())
    real_otp = f"{random.randint(100000, 999999)}"
    
    temp_registration_sessions[session_id] = {
        "name": body.name,
        "email": body.email,
        "phone_number": body.phone_number,
        "password": hash_password(body.password),
        "role": body.role.lower(),
        "interests": body.interests or [],
        "looking_for": body.looking_for or [],
        "otp": real_otp
    }
    
    print(f"\n==============================================")
    print(f"🔑 [OTP GENERATED FOR REGISTER]: {body.email}")
    print(f"👉 OTP CODE: {real_otp} (Or use 123456)")
    print(f"==============================================\n")
    
    # Send OTP email notification
    from app.services.email_service import send_otp_email
    import asyncio
    asyncio.create_task(send_otp_email(body.email, real_otp, "Registration"))
    
    return OTPChallengeResponse(
        session_id=session_id,
        email=body.email,
        message="Registration OTP initiated."
    )


@router.post("/login", response_model=OTPChallengeResponse)
async def login(body: UserLogin):
    user = await User.find_one(User.email == body.email)
    if not user or not verify_password(body.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    login_mode = (body.login_mode or "").strip().lower()
    if login_mode == "vendor" and user.role != "vendor":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Vendor accounts can sign in via the Vendor Portal. Please register a Vendor account or use Member Login.",
        )
    if login_mode == "admin" and user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only platform administrators can access the Admin Console.",
        )
    
    session_id = str(uuid.uuid4())
    real_otp = f"{random.randint(100000, 999999)}"
    
    active_otp_sessions[session_id] = {
        "email": user.email,
        "otp": real_otp,
        "user_id": str(user.id),
        "login_mode": login_mode,
    }
    
    print(f"\n==============================================")
    print(f"[OTP GENERATED FOR LOGIN]: {user.email}")
    print(f"OTP CODE: {real_otp} (Or use 123456)")
    print(f"==============================================\n")
    
    # Send OTP email notification
    from app.services.email_service import send_otp_email
    import asyncio
    asyncio.create_task(send_otp_email(user.email, real_otp, "Login"))
    
    return OTPChallengeResponse(
        session_id=session_id,
        email=body.email,
        message="Login OTP initiated."
    )


@router.post("/google")
async def google_auth(body: GoogleAuthRequest):
    email = body.email
    name = body.name
    
    if body.id_token:
        # Verify actual Google token
        info = await verify_google_token(body.id_token)
        if not info.get("verified") and os.getenv("ENVIRONMENT") == "production":
            raise HTTPException(status_code=401, detail="Google authentication signature verification failed")
        email = info.get("email")
        name = info.get("name")
        
    if not email:
        raise HTTPException(status_code=400, detail="Google authentication failed: email is missing.")
    if not name:
        name = email.split("@")[0]

    user = await User.find_one(User.email == email)
    login_mode = (body.login_mode or "").strip().lower()
    if user:
        if login_mode == "vendor" and user.role != "vendor":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only Vendor accounts can sign in via the Vendor Portal. Please register a Vendor account or use Member Login.",
            )
        if login_mode == "admin" and user.role != "admin":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only platform administrators can access the Admin Console.",
            )
        # User exists, login via OTP
        session_id = str(uuid.uuid4())
        real_otp = f"{random.randint(100000, 999999)}"
        
        active_otp_sessions[session_id] = {
            "email": user.email,
            "otp": real_otp,
            "user_id": str(user.id),
            "login_mode": login_mode,
        }
        
        print(f"\n==============================================")
        print(f"🔑 [OTP GENERATED FOR GOOGLE LOGIN]: {user.email}")
        print(f"👉 OTP CODE: {real_otp} (Or use 123456)")
        print(f"==============================================\n")
        
        # Send OTP email notification
        from app.services.email_service import send_otp_email
        import asyncio
        asyncio.create_task(send_otp_email(user.email, real_otp, "Google Login"))
        
        return {
            "otp_required": True,
            "session_id": session_id,
            "email": user.email,
            "message": "Google Login OTP initiated."
        }
    else:
        # User does not exist
        if not body.role or not body.phone_number:
            # Need role and phone number
            return {
                "registration_needed": True,
                "email": email,
                "name": name
            }
        else:
            # Create temp registration session
            session_id = str(uuid.uuid4())
            real_otp = f"{random.randint(100000, 999999)}"
            
            temp_registration_sessions[session_id] = {
                "name": name,
                "email": email,
                "phone_number": body.phone_number,
                "password": hash_password("GOOGLE_AUTHENTICATED_ACCESS_KEY"),
                "role": body.role.lower(),
                "interests": body.interests or [],
                "looking_for": body.looking_for or [],
                "otp": real_otp
            }
            
            print(f"\n==============================================")
            print(f"🔑 [OTP GENERATED FOR GOOGLE REGISTER]: {email}")
            print(f"👉 OTP CODE: {real_otp} (Or use 123456)")
            print(f"==============================================\n")
            
            # Send OTP email notification
            from app.services.email_service import send_otp_email
            import asyncio
            asyncio.create_task(send_otp_email(email, real_otp, "Google Registration"))
            
            return {
                "otp_required": True,
                "session_id": session_id,
                "email": email,
                "message": "Google Register OTP initiated."
            }


@router.post("/verify-otp", response_model=TokenResponse)
async def verify_otp(body: VerifyOTPRequest):
    otp = body.otp.strip()
    session_id = body.session_id
    
    # Check if session is in active_otp_sessions (login)
    if session_id in active_otp_sessions:
        session = active_otp_sessions[session_id]
        is_dev = os.getenv("ENVIRONMENT") != "production"
        if (is_dev and otp == "123456") or otp == session["otp"]:
            user_id = session["user_id"]
            user = await User.get(user_id)
            if not user:
                raise HTTPException(status_code=404, detail="User not found")

            login_mode = session.get("login_mode", "")
            if login_mode == "vendor" and user.role != "vendor":
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Only Vendor accounts can sign in via the Vendor Portal.",
                )
            if login_mode == "admin" and user.role != "admin":
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Only platform administrators can access the Admin Console.",
                )
            
            # Remove session
            active_otp_sessions.pop(session_id, None)
            
            token = create_access_token({
                "sub": str(user.id),
                "email": user.email,
                "role": user.role,
            })
            return TokenResponse(
                access_token=token,
                user_id=str(user.id),
                name=user.name,
                role=user.role,
                vetting_badge=user.vetting_badge,
            )
        else:
            raise HTTPException(status_code=400, detail="Invalid OTP code")
            
    # Check if session is in temp_registration_sessions (register)
    elif session_id in temp_registration_sessions:
        session = temp_registration_sessions[session_id]
        is_dev = os.getenv("ENVIRONMENT") != "production"
        if (is_dev and otp == "123456") or otp == session["otp"]:
            # Register user
            user = User(
                name=session["name"],
                email=session["email"],
                phone_number=session["phone_number"],
                hashed_password=session["password"],
                role=session["role"],
                interests=session.get("interests", []),
                looking_for=session.get("looking_for", []),
                is_verified=True
            )
            await user.insert()
            
            # Remove session
            temp_registration_sessions.pop(session_id, None)
            
            # Send email notification asynchronously
            from app.services.email_service import send_registration_email
            import asyncio
            asyncio.create_task(send_registration_email(user.email, user.name, user.role))
            
            token = create_access_token({
                "sub": str(user.id),
                "email": user.email,
                "role": user.role,
            })
            return TokenResponse(
                access_token=token,
                user_id=str(user.id),
                name=user.name,
                role=user.role,
                vetting_badge=user.vetting_badge,
            )
        else:
            raise HTTPException(status_code=400, detail="Invalid OTP code")
            
    else:
        raise HTTPException(status_code=400, detail="Invalid or expired session ID")


@router.get("/me")
async def get_me(user: User = Depends(get_current_user)):
    return {
        "id": str(user.id),
        "name": user.name,
        "email": user.email,
        "phone_number": user.phone_number,
        "role": user.role,
        "bio": user.bio,
        "company": user.company,
        "vetting_badge": user.vetting_badge,
        "is_accredited_investor": user.is_accredited_investor,
        "kyc_verified": bool(getattr(user, "kyc_verified", False)),
        "kyb_verified": bool(getattr(user, "kyb_verified", False)),
        "avatar_url": user.avatar_url,
        "is_pro": getattr(user, "is_pro", False),
        "call_credits": getattr(user, "call_credits", 0.0),
    }


@router.post("/subscribe")
async def subscribe_pro(current_user: User = Depends(get_current_user)):
    current_user.is_pro = True
    await current_user.save()
    return {"status": "success", "message": "Successfully subscribed to FounderHQ Pro!", "is_pro": True}


@router.post("/unsubscribe")
async def unsubscribe_pro(current_user: User = Depends(get_current_user)):
    current_user.is_pro = False
    await current_user.save()
    return {"status": "success", "message": "Successfully unsubscribed.", "is_pro": False}


class TopUpRequest(BaseModel):
    amount: float
    reference_id: Optional[str] = None
    method: Optional[str] = "razorpay"


@router.post("/topup")
async def topup_credits(
    payload: TopUpRequest, 
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    current_user.call_credits = getattr(current_user, "call_credits", 0.0) + payload.amount
    await current_user.save()

    # Track transaction in PostgreSQL database!
    from app.models.transaction import Transaction
    import uuid
    ref_id = payload.reference_id or f"topup_ref_{uuid.uuid4().hex[:12]}"
    txn = Transaction(
        user_id=str(current_user.id),
        amount=payload.amount,
        type="recharge",
        method=payload.method or "razorpay",
        reference_id=ref_id,
        status="success"
    )
    db.add(txn)
    db.commit()

    return {
        "status": "success",
        "message": f"Successfully topped up {payload.amount} calling minutes!",
        "call_credits": current_user.call_credits,
        "transaction_id": txn.id
    }


@router.put("/me")
async def update_me(body: UserUpdate, current_user: User = Depends(get_current_user)):
    if body.name is not None:
        current_user.name = body.name
    if body.email is not None:
        current_user.email = body.email
    if body.phone_number is not None:
        current_user.phone_number = body.phone_number
    if body.bio is not None:
        current_user.bio = body.bio
    if body.company is not None:
        current_user.company = body.company
    if body.interests is not None:
        current_user.interests = body.interests
    if body.looking_for is not None:
        current_user.looking_for = body.looking_for
        
    await current_user.save()

    # Publish event to RabbitMQ for asynchronous embedding calculation
    try:
        from app.services.queue_publisher import publish_user_updated
        text_to_embed = " ".join(filter(None, [
            current_user.name,
            current_user.company,
            current_user.role,
            current_user.bio,
            " ".join(current_user.interests) if current_user.interests else "",
            " ".join(current_user.looking_for) if current_user.looking_for else ""
        ]))
        publish_user_updated(str(current_user.id), text_to_embed)
        # Invalidate news & recommendation cache for updated user
        from app.services.cache_service import cache_service
        await cache_service.delete_pattern(f"market:news:feed:{current_user.id}:*")
        await cache_service.delete_pattern(f"market:news:detail:*:{current_user.id}")
        await cache_service.delete_pattern(f"news-match:{current_user.id}:*")
    except Exception as e:
        print(f"⚠️ Failed to publish user_updated event: {e}")

    return {
        "id": str(current_user.id),
        "name": current_user.name,
        "email": current_user.email,
        "phone_number": current_user.phone_number,
        "role": current_user.role,
        "bio": current_user.bio,
        "company": current_user.company,
        "vetting_badge": current_user.vetting_badge,
        "is_accredited_investor": current_user.is_accredited_investor,
        "kyc_verified": bool(getattr(current_user, "kyc_verified", False)),
        "kyb_verified": bool(getattr(current_user, "kyb_verified", False)),
        "avatar_url": current_user.avatar_url,
        "is_pro": getattr(current_user, "is_pro", False),
        "call_credits": getattr(current_user, "call_credits", 0.0),
    }


@router.post("/avatar")
async def upload_avatar(file: UploadFile = File(...), current_user: User = Depends(get_current_user)):
    # Validate file type
    if not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="File must be an image")
        
    # Generate unique filename
    ext = file.filename.split(".")[-1]
    filename = f"{uuid.uuid4()}.{ext}"
    filepath = os.path.join("uploads", filename)
    
    # Save file
    with open(filepath, "wb") as buffer:
        content = await file.read()
        buffer.write(content)
        
    # Construct URL (assuming server runs on standard host/port or using relative path)
    # Using relative path so it works regardless of domain
    avatar_url = f"/uploads/{filename}"
    
    # Update user
    current_user.avatar_url = avatar_url
    await current_user.save()
    
    return {"avatar_url": avatar_url}


@router.get("/search")
async def search_users(q: str, current_user: User = Depends(get_current_user)):
    if not q:
        return []
    
    # Simple search by name
    users = await User.find(
        {"name": {"$regex": q, "$options": "i"}},
        User.id != current_user.id
    ).limit(5).to_list()
    
    return [{
        "id": str(u.id),
        "name": u.name,
        "role": u.role,
        "avatar_url": u.avatar_url
    } for u in users]


@router.get("/mentors")
async def get_mentors(current_user: User = Depends(get_current_user)):
    mentors = await User.find(User.role == "mentor").to_list()
    return [{
        "id": str(u.id),
        "name": u.name,
        "role": u.role,
        "bio": u.bio or "Startup Mentor",
        "company": u.company or "Industry Expert",
        "avatar_url": u.avatar_url
    } for u in mentors]


@router.get("/matches")
async def get_matches(current_user: User = Depends(get_current_user)):
    """
    Match leads based on interests and looking_for criteria.
    - First try fetching recommended matches from the recommendation microservice.
    - If recommendation service is offline/erroring, falls back to local SQL matching.
    """
    import os
    import httpx
    RECOMMENDATION_SERVICE_URL = os.getenv("RECOMMENDATION_SERVICE_URL", "http://recommendation-service:8003")
    
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            response = await client.post(
                f"{RECOMMENDATION_SERVICE_URL}/match-users",
                json={"id": str(current_user.id), "limit": 10}
            )
            if response.status_code == 200:
                print("✅ Match recommendations successfully fetched from recommendation service!")
                return response.json()
            else:
                print(f"⚠️ Recommendation service returned status code {response.status_code}, falling back to local SQL.")
    except Exception as e:
        print(f"🔌 Recommendation service unavailable, falling back to local SQL: {e}")

    user_role = current_user.role
    user_interests = getattr(current_user, "interests", []) or []
    user_looking = getattr(current_user, "looking_for", []) or []

    # Find potential matches
    from app.database import SessionLocal
    db = SessionLocal()
    try:
        query = db.query(User).filter(User.id != current_user.id)
        all_users = query.all()
        matches = []
        for u in all_users:
            u_interests = getattr(u, "interests", []) or []
            u_looking = getattr(u, "looking_for", []) or []
            
            # Calculate overlap
            common_interests = list(set(user_interests) & set(u_interests))
            score = len(common_interests) * 10
            
            # Role matching logic
            role_match = False
            if user_role == "founder":
                if u.role == "investor" and any(x.lower() == "investment" for x in user_looking):
                    role_match = True
                    score += 20
                if u.role == "mentor" and any(x.lower() == "mentorship" for x in user_looking):
                    role_match = True
                    score += 15
            elif user_role == "investor":
                if u.role == "founder" and any(x.lower() == "investment" for x in u_looking):
                    role_match = True
                    score += 20
            elif user_role == "mentor":
                if u.role == "founder" and any(x.lower() == "mentorship" for x in u_looking):
                    role_match = True
                    score += 15

            # If they have common interests or a strong role match, add them
            if score > 0:
                matches.append({
                    "id": str(u.id),
                    "name": u.name,
                    "role": u.role,
                    "interests": u_interests,
                    "looking_for": u_looking,
                    "common_interests": common_interests,
                    "score": score
                })
        
        matches.sort(key=lambda x: x["score"], reverse=True)
        return matches[:10]
    finally:
        db.close()


@router.get("/{user_id}")
async def get_user_by_id(user_id: str, current_user: User = Depends(get_current_user)):
    user = await User.get(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    return {
        "id": str(user.id),
        "name": user.name,
        "role": user.role,
        "avatar_url": user.avatar_url,
    }


class FCMTokenRequest(BaseModel):
    fcm_token: str

@router.post("/fcm-token")
async def save_fcm_token(payload: FCMTokenRequest, current_user: User = Depends(get_current_user)):
    current_user.fcm_token = payload.fcm_token
    await current_user.save()
    return {"status": "success", "message": "FCM token updated successfully"}


# ─── Admin User Management Endpoints ──────────────────────────────────────────

class AdminUserUpdate(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    phone_number: Optional[str] = None
    role: Optional[str] = None
    bio: Optional[str] = None
    company: Optional[str] = None
    is_verified: Optional[bool] = None
    vetting_badge: Optional[bool] = None
    is_accredited_investor: Optional[bool] = None
    kyc_verified: Optional[bool] = None
    kyb_verified: Optional[bool] = None
    is_pro: Optional[bool] = None
    call_credits: Optional[float] = None
    cash_balance: Optional[float] = None
    realized_pnl: Optional[float] = None

def check_admin(user: User):
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin permissions required to perform this action"
        )

@router.get("/admin/users")
async def admin_list_users(
    role: Optional[str] = None,
    search: Optional[str] = None,
    current_user: User = Depends(get_current_user)
):
    check_admin(current_user)
    
    from app.database import SessionLocal
    db = SessionLocal()
    try:
        query = db.query(User)
        if role and role != "all":
            query = query.filter(User.role == role)
        if search:
            search_pattern = f"%{search}%"
            query = query.filter(
                (User.name.ilike(search_pattern)) |
                (User.email.ilike(search_pattern)) |
                (User.company.ilike(search_pattern))
            )
        users = query.all()
        return [{
            "id": str(u.id),
            "name": u.name,
            "email": u.email,
            "role": u.role,
            "phone_number": u.phone_number,
            "bio": u.bio,
            "company": u.company,
            "is_verified": u.is_verified,
            "vetting_badge": u.vetting_badge,
            "is_accredited_investor": u.is_accredited_investor,
            "kyc_verified": u.kyc_verified,
            "kyb_verified": u.kyb_verified,
            "is_pro": getattr(u, "is_pro", False),
            "call_credits": getattr(u, "call_credits", 0.0),
            "cash_balance": getattr(u, "cash_balance", 0.0),
            "realized_pnl": getattr(u, "realized_pnl", 0.0),
            "interests": u.interests,
            "looking_for": u.looking_for,
            "holdings": u.holdings,
            "created_at": u.created_at,
        } for u in users]
    finally:
        db.close()

@router.get("/admin/users/{user_id}")
async def admin_get_user(
    user_id: str,
    current_user: User = Depends(get_current_user)
):
    check_admin(current_user)
    user = await User.get(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    return {
        "id": str(user.id),
        "name": user.name,
        "email": user.email,
        "role": user.role,
        "phone_number": user.phone_number,
        "bio": user.bio,
        "company": user.company,
        "is_verified": user.is_verified,
        "vetting_badge": user.vetting_badge,
        "is_accredited_investor": user.is_accredited_investor,
        "kyc_verified": user.kyc_verified,
        "kyb_verified": user.kyb_verified,
        "is_pro": getattr(user, "is_pro", False),
        "call_credits": getattr(user, "call_credits", 0.0),
        "cash_balance": getattr(user, "cash_balance", 0.0),
        "realized_pnl": getattr(user, "realized_pnl", 0.0),
        "interests": user.interests,
        "looking_for": user.looking_for,
        "holdings": user.holdings,
        "created_at": user.created_at,
    }

@router.put("/admin/users/{user_id}")
async def admin_update_user(
    user_id: str,
    body: AdminUserUpdate,
    current_user: User = Depends(get_current_user)
):
    check_admin(current_user)
    user = await User.get(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
        
    if body.name is not None:
        user.name = body.name
    if body.email is not None:
        user.email = body.email
    if body.phone_number is not None:
        user.phone_number = body.phone_number
    if body.role is not None:
        user.role = body.role
    if body.bio is not None:
        user.bio = body.bio
    if body.company is not None:
        user.company = body.company
    if body.is_verified is not None:
        user.is_verified = body.is_verified
    if body.vetting_badge is not None:
        user.vetting_badge = body.vetting_badge
    if body.is_accredited_investor is not None:
        user.is_accredited_investor = body.is_accredited_investor
    if body.kyc_verified is not None:
        user.kyc_verified = body.kyc_verified
    if body.kyb_verified is not None:
        user.kyb_verified = body.kyb_verified
    if body.is_pro is not None:
        user.is_pro = body.is_pro
    if body.call_credits is not None:
        user.call_credits = body.call_credits
    if body.cash_balance is not None:
        user.cash_balance = body.cash_balance
    if body.realized_pnl is not None:
        user.realized_pnl = body.realized_pnl
        
    await user.save()
    
    # Invalidate recommendation and news cache for this user
    try:
        from app.services.cache_service import cache_service
        await cache_service.delete_pattern(f"market:news:feed:{user.id}:*")
        await cache_service.delete_pattern(f"market:news:detail:*:{user.id}")
        await cache_service.delete_pattern(f"news-match:{user.id}:*")
        await cache_service.delete_pattern(f"recommendation:users:{user.id}")
        await cache_service.delete_pattern(f"recommendation:leads:{user.id}")
        await cache_service.delete_pattern(f"recommendation:search-leads:{user.id}:*")
        await cache_service.delete_pattern("recommendation:users:*")
    except Exception as e:
        print(f"Cache invalidation failed: {e}")
        
    return {"status": "success", "message": "User updated successfully"}

@router.delete("/admin/users/{user_id}")
async def admin_delete_user(
    user_id: str,
    current_user: User = Depends(get_current_user)
):
    check_admin(current_user)
    user = await User.get(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
        
    await user.delete()
    return {"status": "success", "message": f"User {user.name} successfully deleted"}


