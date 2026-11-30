from dataclasses import dataclass
from typing import Iterable, Optional
from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt

from app.config import get_settings

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthUser:
    id: str
    email: Optional[str]
    role: str


def require_league_enabled() -> None:
    """Fail closed with 404 whenever LEAGUE_ENABLED is false."""
    if not get_settings().league_enabled:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Startup League is not enabled.",
        )


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> AuthUser:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )
    settings = get_settings()
    try:
        payload = jwt.decode(
            credentials.credentials,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
        )
    except JWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token",
        )
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token",
        )
    return AuthUser(
        id=str(user_id),
        email=payload.get("email"),
        role=str(payload.get("role") or "founder").lower(),
    )


def require_roles(allowed_roles: Iterable[str]):
    allowed = {r.lower() for r in allowed_roles}

    def _checker(user: AuthUser = Depends(get_current_user)) -> AuthUser:
        if user.role.lower() not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions",
            )
        return user

    return _checker


def verify_internal_service_or_admin(
    x_league_internal_token: Optional[str] = Header(default=None),
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> None:
    """Allow Funding Vault internal bridge calls with configured service token or admin JWT."""
    settings = get_settings()
    if settings.internal_service_token and x_league_internal_token == settings.internal_service_token:
        return
    if credentials and credentials.credentials:
        user = get_current_user(credentials)
        if user.role == "admin":
            return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Restricted verified-company read interface",
    )
