import os
import bcrypt
from datetime import datetime, timedelta
from jose import JWTError, jwt
from fastapi import HTTPException, Depends, Request, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from app.models.user import User

SECRET_KEY = os.getenv("JWT_SECRET")
if not SECRET_KEY:
    if os.getenv("ENVIRONMENT") == "production":
        raise ValueError("CRITICAL: JWT_SECRET environment variable is not configured for production!")
    else:
        SECRET_KEY = "founderhq-super-secret-key-2024" # Dev fallback

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7  # 7 days

bearer_scheme = HTTPBearer()
optional_bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    # bcrypt has a hard 72-byte limit — truncate to 72 bytes
    password_bytes = password.encode("utf-8")[:72]
    salt = bcrypt.gensalt()
    hashed = bcrypt.hashpw(password_bytes, salt)
    return hashed.decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    try:
        # Use direct bcrypt verification
        return bcrypt.checkpw(plain.encode("utf-8")[:72], hashed.encode("utf-8"))
    except Exception as e:
        print(f"Password verification error: {e}")
        return False


def create_access_token(data: dict) -> str:
    to_encode = data.copy()
    to_encode["exp"] = datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


from typing import Optional

VENDOR_ALLOWED_API_PREFIXES = (
    "/api/v1/vendors",
    "/server/api/v1/vendors",
    "/api/v1/auth",
    "/server/api/v1/auth",
    "/api/v1/notifications",
    "/server/api/v1/notifications",
    "/api/v1/vault/documents",
    "/server/api/v1/vault/documents",
)


async def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
) -> User:
    token = credentials.credentials
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        email: Optional[str] = payload.get("email")
        role: Optional[str] = payload.get("role")
        if not user_id:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")
    except JWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")

    try:
        user = await User.get(user_id)
    except Exception as e:
        print(f"Error fetching user by ID {user_id}: {e}")
        user = None

    if not user:
        if email:
            try:
                user = await User.find_one(User.email == email)
            except Exception as e:
                print(f"Error fetching user by email {email}: {e}")
                user = None

        if not user:
            try:
                user = User(
                    id=user_id,
                    name=email.split("@")[0].capitalize() if email else "External User",
                    email=email or f"user_{user_id[:8]}@founderhq.com",
                    hashed_password=hash_password("external-auth-placeholder-password"),
                    role=role or "founder",
                    is_verified=True,
                    vetting_badge=False
                )
                await user.insert()
                print(f"Dynamically created MongoDB user for sub {user_id} ({email})")
            except Exception as e:
                print(f"Failed to dynamically create user in MongoDB: {e}")
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found and could not be provisioned")

    if getattr(user, "role", None) == "vendor":
        req_path = request.url.path or ""
        if not req_path.startswith(VENDOR_ALLOWED_API_PREFIXES):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Vendor accounts can only access vendor-related endpoints.",
            )

    return user


async def get_optional_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(optional_bearer_scheme),
) -> Optional[User]:
    if not credentials:
        return None
    token = credentials.credentials
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        if not user_id:
            return None
        return await User.get(user_id)
    except Exception:
        return None


def require_roles(allowed_roles: list[str]):
    def dependency(user: User = Depends(get_current_user)):
        if getattr(user, "role", "founder") not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Operation restricted. Allowed roles: {', '.join(allowed_roles)}"
            )
        return user
    return dependency
