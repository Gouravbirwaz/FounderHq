from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from datetime import datetime
import asyncio
import os

from app.models.user import User
from app.models.investor_update import InvestorUpdate
from app.auth import get_current_user
from app.services.notification_service import send_notification
from app.services.email_service import send_investor_update_email

router = APIRouter(prefix="/updates", tags=["updates"])


class InvestorUpdateCreate(BaseModel):
    company_name: str
    month_year: str
    mrr: float = 0.0
    cash_in_bank: float = 0.0
    net_burn_rate: float = 0.0
    runway_months: float = 0.0
    mom_growth_percent: Optional[float] = None
    highlights: List[str] = []
    lowlights: List[str] = []
    kpis: Dict[str, Any] = {}
    asks: List[str] = []
    status: str = "published"


@router.get("", response_model=List[Dict[str, Any]])
@router.get("/", response_model=List[Dict[str, Any]])
async def list_updates(current_user: Optional[User] = Depends(get_current_user)):
    """List investor updates created by user or published for ecosystem."""
    try:
        user_id_str = str(current_user.id)
        updates = await InvestorUpdate.find(
            (InvestorUpdate.founder_id == user_id_str) | (InvestorUpdate.status == "published")
        ).sort("-created_at").to_list()
    except Exception:
        updates = await InvestorUpdate.find().sort("-created_at").to_list()
    
    res = []
    for u in updates:
        d = u.dict()
        d["id"] = str(u.id)
        res.append(d)
    return res


@router.post("", status_code=status.HTTP_201_CREATED)
@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_update(payload: InvestorUpdateCreate, current_user: Optional[User] = Depends(get_current_user)):
    """Create and broadcast a monthly investor update."""
    user_id_str = str(current_user.id) if current_user else "founder_default"
    
    # Auto-calculate runway if net burn > 0 and cash > 0
    calculated_runway = payload.runway_months
    if calculated_runway <= 0 and payload.net_burn_rate > 0 and payload.cash_in_bank > 0:
        calculated_runway = round(payload.cash_in_bank / payload.net_burn_rate, 1)
        
    update = InvestorUpdate(
        founder_id=user_id_str,
        company_name=payload.company_name,
        month_year=payload.month_year,
        mrr=payload.mrr,
        cash_in_bank=payload.cash_in_bank,
        net_burn_rate=payload.net_burn_rate,
        runway_months=calculated_runway,
        mom_growth_percent=payload.mom_growth_percent,
        highlights=payload.highlights,
        lowlights=payload.lowlights,
        kpis=payload.kpis,
        asks=payload.asks,
        status=payload.status,
        views_count=1,
        recipients_count=12
    )
    await update.insert()

    # ── Dispatch In-App & Email Notifications ──
    base_url = os.getenv("BASE_URL", "http://localhost:3000").rstrip("/")
    update_link = f"{base_url}/updates"

    # 1. Founder in-app confirmation
    if current_user:
        asyncio.create_task(send_notification(
            user_id=str(current_user.id),
            title=f"Investor Update Broadcasted: {payload.month_year}",
            content=f"Your {payload.company_name} monthly report has been distributed to investors.",
            notification_type="investor_update",
            link="/updates"
        ))

    # 2. Broadcast to all registered investors
    try:
        investors = await User.find(User.role == "investor").to_list()
        for inv in investors:
            # In-app notification
            asyncio.create_task(send_notification(
                user_id=str(inv.id),
                title=f"New Update: {payload.company_name} ({payload.month_year})",
                content=f"Runway: {calculated_runway} Mos, MRR: ${payload.mrr:,.0f}. Review key wins & requests.",
                notification_type="investor_update",
                link="/updates"
            ))
            # Email notification
            if inv.email:
                asyncio.create_task(send_investor_update_email(
                    email=inv.email,
                    recipient_name=inv.name or "Investor",
                    company_name=payload.company_name,
                    month_year=payload.month_year,
                    mrr=payload.mrr,
                    cash_in_bank=payload.cash_in_bank,
                    net_burn=payload.net_burn_rate,
                    runway_months=calculated_runway,
                    highlights=payload.highlights,
                    asks=payload.asks,
                    update_link=update_link
                ))
    except Exception as e:
        print(f"Note: Error broadcasting update notifications: {e}")
    
    d = update.dict()
    d["id"] = str(update.id)
    return d


@router.get("/{update_id}")
async def get_update(update_id: str, current_user: User = Depends(get_current_user)):
    """Retrieve a single investor update."""
    update = await InvestorUpdate.get(update_id)
    if not update:
        raise HTTPException(status_code=404, detail="Investor update not found")
        
    update.views_count += 1
    await update.save()
    
    d = update.dict()
    d["id"] = str(update.id)
    return d


@router.delete("/{update_id}")
async def delete_update(update_id: str, current_user: User = Depends(get_current_user)):
    """Delete an investor update created by the current user."""
    update = await InvestorUpdate.get(update_id)
    if not update:
        raise HTTPException(status_code=404, detail="Investor update not found")
        
    if update.founder_id != str(current_user.id):
        raise HTTPException(status_code=403, detail="Not authorized to delete this update")
        
    await update.delete()
    return {"success": True, "message": "Investor update deleted"}
