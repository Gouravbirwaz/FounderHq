from jose import JWTError, jwt
from fastapi import HTTPException, Depends, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel
from typing import Optional, List
from app.config import JWT_SECRET

ALGORITHM = "HS256"
bearer_scheme = HTTPBearer()

class TokenUser(BaseModel):
    id: str
    email: Optional[str] = None
    role: Optional[str] = "founder"
    name: Optional[str] = "User"
    company: Optional[str] = None
    interests: Optional[List[str]] = []
    looking_for: Optional[List[str]] = []

async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
) -> TokenUser:
    token = credentials.credentials
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[ALGORITHM])
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token: 'sub' claim missing"
            )
        return TokenUser(
            id=user_id,
            email=payload.get("email"),
            role=payload.get("role", "founder"),
            name=payload.get("name", "User"),
            company=payload.get("company"),
            interests=payload.get("interests", []),
            looking_for=payload.get("looking_for", []),
        )
    except JWTError as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid token: {str(e)}"
        )
