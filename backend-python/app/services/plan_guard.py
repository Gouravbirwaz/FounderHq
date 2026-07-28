from fastapi import HTTPException, Depends, status
from sqlalchemy.orm import Session
from app.auth import get_current_user
from app.models.user import User
from app.models.subscription import Subscription
from app.database import get_sql_db

async def require_active_subscription(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
) -> Subscription:
    """
    Dependency to verify that the logged-in user has an active subscription plan.
    """
    sub = db.query(Subscription).filter(
        Subscription.user_id == str(current_user.id),
        Subscription.status == "active"
    ).first()
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Active subscription required. Please upgrade your plan."
        )
    return sub

def require_plan(min_plan: str):
    """
    Dependency generator to check if the user has at least a specific plan level.
    e.g., Depends(require_plan("pro"))
    """
    async def dependency(
        current_user: User = Depends(get_current_user),
        db: Session = Depends(get_sql_db)
    ) -> Subscription:
        sub = db.query(Subscription).filter(
            Subscription.user_id == str(current_user.id),
            Subscription.status == "active"
        ).first()
        if not sub:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Subscription required. Active {min_plan.capitalize()} plan required."
            )
            
        plan_levels = {"free": 0, "pro": 1, "scale": 2}
        user_level = plan_levels.get(sub.plan, 0)
        required_level = plan_levels.get(min_plan, 0)
        
        if user_level < required_level:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"This feature requires a {min_plan.capitalize()} plan or higher."
            )
        return sub
        
    return dependency
