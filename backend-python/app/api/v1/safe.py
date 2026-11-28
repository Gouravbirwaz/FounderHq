from fastapi import APIRouter, Depends, HTTPException, status, Request
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from datetime import datetime
import hashlib
import uuid
import asyncio
import os

from app.models.user import User
from app.models.safe_agreement import SafeAgreement
from app.auth import get_current_user
from app.services.notification_service import send_notification
from app.services.email_service import (
    send_safe_created_email,
    send_safe_signed_email,
    send_safe_executed_email
)

router = APIRouter(prefix="/safe", tags=["safe"])


class SafeCreateRequest(BaseModel):
    company_name: str
    company_legal_name: Optional[str] = None
    company_state_or_country: str = "Delaware, USA / India"
    investor_name: str
    investor_email: str
    investor_entity_type: str = "Individual Angel"
    safe_type: str = "valuation_cap"  # valuation_cap, discount_only, valuation_cap_and_discount, mfn
    purchase_amount: float = 25000.0
    currency: str = "USD"
    valuation_cap: Optional[float] = 5000000.0
    discount_rate: Optional[float] = 20.0
    has_mfn_clause: bool = True
    has_pro_rata_rights: bool = True
    deal_room_id: Optional[str] = None
    notes: Optional[str] = None


class SafeSignRequest(BaseModel):
    role: str  # "founder" | "investor"
    signature_name: str
    signature_hash: Optional[str] = None


@router.get("", response_model=List[Dict[str, Any]])
@router.get("/", response_model=List[Dict[str, Any]])
async def list_safes(current_user: Optional[User] = Depends(get_current_user)):
    """List all SAFE notes where the current user is either the founder or the investor."""
    try:
        user_id_str = str(current_user.id)
        safes = await SafeAgreement.find(
            (SafeAgreement.founder_id == user_id_str) | 
            (SafeAgreement.investor_email == current_user.email) |
            (SafeAgreement.investor_id == user_id_str)
        ).sort("-created_at").to_list()
    except Exception:
        safes = await SafeAgreement.find().sort("-created_at").to_list()
    
    result = []
    for s in safes:
        d = s.dict()
        d["id"] = str(s.id)
        result.append(d)
    return result


@router.post("", status_code=status.HTTP_201_CREATED)
@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_safe(payload: SafeCreateRequest, current_user: Optional[User] = Depends(get_current_user)):
    """Create a new YC Post-Money SAFE note draft."""
    user_id_str = str(current_user.id) if current_user else "founder_default"
    
    safe = SafeAgreement(
        founder_id=user_id_str,
        company_name=payload.company_name,
        company_legal_name=payload.company_legal_name or payload.company_name,
        company_state_or_country=payload.company_state_or_country,
        investor_name=payload.investor_name,
        investor_email=payload.investor_email,
        investor_entity_type=payload.investor_entity_type,
        safe_type=payload.safe_type,
        purchase_amount=payload.purchase_amount,
        currency=payload.currency,
        valuation_cap=payload.valuation_cap,
        discount_rate=payload.discount_rate,
        has_mfn_clause=payload.has_mfn_clause,
        has_pro_rata_rights=payload.has_pro_rata_rights,
        deal_room_id=payload.deal_room_id,
        notes=payload.notes,
        status="pending_signature"
    )
    await safe.insert()

    # ── Dispatch In-App & Email Notifications ──
    base_url = os.getenv("BASE_URL", "http://localhost:3000").rstrip("/")
    safe_link = f"{base_url}/safe"

    if current_user:
        asyncio.create_task(send_notification(
            user_id=str(current_user.id),
            title=f"SAFE Note Issued: {payload.company_name}",
            content=f"Drafted a {payload.currency} {payload.purchase_amount:,.0f} SAFE note for {payload.investor_name} (@ {payload.valuation_cap:,.0f} Cap).",
            notification_type="safe",
            link="/safe"
        ))

    try:
        investor_user = await User.find_one(User.email == payload.investor_email)
        if investor_user:
            asyncio.create_task(send_notification(
                user_id=str(investor_user.id),
                title=f"Action Required: SAFE Note for {payload.company_name}",
                content=f"{payload.company_name} has issued a SAFE note for your review and digital signature.",
                notification_type="safe",
                link="/safe"
            ))
    except Exception as e:
        print(f"Note: Could not look up investor user: {e}")

    # Email notification to investor
    asyncio.create_task(send_safe_created_email(
        email=payload.investor_email,
        investor_name=payload.investor_name,
        company_name=payload.company_name,
        amount=payload.purchase_amount,
        currency=payload.currency,
        valuation_cap=payload.valuation_cap or 5000000.0,
        safe_link=safe_link
    ))
    
    d = safe.dict()
    d["id"] = str(safe.id)
    return d


@router.get("/{safe_id}")
async def get_safe(safe_id: str, current_user: User = Depends(get_current_user)):
    """Fetch details of a single SAFE note."""
    safe = await SafeAgreement.get(safe_id)
    if not safe:
        raise HTTPException(status_code=404, detail="SAFE agreement not found")
    
    user_id_str = str(current_user.id)
    if safe.founder_id != user_id_str and safe.investor_email != current_user.email and safe.investor_id != user_id_str:
        raise HTTPException(status_code=403, detail="Access denied to this agreement")
    
    d = safe.dict()
    d["id"] = str(safe.id)
    return d


@router.post("/{safe_id}/sign")
async def sign_safe(safe_id: str, payload: SafeSignRequest, request: Request, current_user: User = Depends(get_current_user)):
    """E-sign a SAFE note with legal hash, timestamp, and IP tracking."""
    safe = await SafeAgreement.get(safe_id)
    if not safe:
        raise HTTPException(status_code=404, detail="SAFE agreement not found")
        
    client_ip = request.client.host if request.client else "127.0.0.1"
    now = datetime.utcnow()
    
    # Generate cryptographic signature verification hash
    raw_sig = f"{safe_id}|{payload.signature_name}|{now.isoformat()}|{client_ip}"
    sig_hash = hashlib.sha256(raw_sig.encode()).hexdigest()[:16].upper()
    
    if payload.role == "founder":
        safe.founder_signature_name = payload.signature_name
        safe.founder_signed_at = now
        safe.founder_ip = client_ip
        safe.founder_signature_hash = f"SIG-{sig_hash}"
        if safe.status == "pending_signature":
            safe.status = "founder_signed"
    else:
        safe.investor_id = str(current_user.id)
        safe.investor_signature_name = payload.signature_name
        safe.investor_signed_at = now
        safe.investor_ip = client_ip
        safe.investor_signature_hash = f"SIG-{sig_hash}"
    
    # Check if both have signed -> execute!
    if safe.founder_signature_name and safe.investor_signature_name:
        safe.status = "executed"
        safe.executed_at = now
        
    safe.updated_at = now
    await safe.save()

    # ── Dispatch In-App & Email Notifications ──
    base_url = os.getenv("BASE_URL", "http://localhost:3000").rstrip("/")
    safe_link = f"{base_url}/safe"

    if safe.status == "executed":
        # 1. Founder Notifications
        asyncio.create_task(send_notification(
            user_id=safe.founder_id,
            title=f"🎉 SAFE Agreement Fully Executed: {safe.company_name}",
            content=f"Both parties have legally signed. The {safe.currency} {safe.purchase_amount:,.0f} SAFE note is now binding.",
            notification_type="safe",
            link="/safe"
        ))
        try:
            founder_user = await User.get(safe.founder_id)
            if founder_user and founder_user.email:
                asyncio.create_task(send_safe_executed_email(
                    email=founder_user.email,
                    recipient_name=founder_user.name or "Founder",
                    company_name=safe.company_name,
                    amount=safe.purchase_amount,
                    currency=safe.currency,
                    valuation_cap=safe.valuation_cap or 5000000.0,
                    founder_name=safe.founder_signature_name or "Founder",
                    investor_name=safe.investor_signature_name or "Investor",
                    safe_link=safe_link
                ))
        except Exception as e:
            print(f"Note: Error emailing founder on execution: {e}")

        # 2. Investor Notifications
        if safe.investor_id:
            asyncio.create_task(send_notification(
                user_id=safe.investor_id,
                title=f"🎉 SAFE Agreement Fully Executed: {safe.company_name}",
                content=f"Both parties have legally signed. The {safe.currency} {safe.purchase_amount:,.0f} SAFE note is now binding.",
                notification_type="safe",
                link="/safe"
            ))
        asyncio.create_task(send_safe_executed_email(
            email=safe.investor_email,
            recipient_name=safe.investor_name,
            company_name=safe.company_name,
            amount=safe.purchase_amount,
            currency=safe.currency,
            valuation_cap=safe.valuation_cap or 5000000.0,
            founder_name=safe.founder_signature_name or "Founder",
            investor_name=safe.investor_signature_name or "Investor",
            safe_link=safe_link
        ))
    else:
        # Partial signature
        if payload.role == "founder":
            # Founder signed -> alert investor
            asyncio.create_task(send_safe_signed_email(
                email=safe.investor_email,
                recipient_name=safe.investor_name,
                company_name=safe.company_name,
                signer_name=payload.signature_name,
                signer_role="Founder",
                signature_hash=f"SIG-{sig_hash}",
                safe_link=safe_link
            ))
        else:
            # Investor signed -> alert founder
            asyncio.create_task(send_notification(
                user_id=safe.founder_id,
                title=f"Investor Signed SAFE: {safe.company_name}",
                content=f"{payload.signature_name} has affixed their signature on your SAFE note. Review agreement.",
                notification_type="safe",
                link="/safe"
            ))
            try:
                founder_user = await User.get(safe.founder_id)
                if founder_user and founder_user.email:
                    asyncio.create_task(send_safe_signed_email(
                        email=founder_user.email,
                        recipient_name=founder_user.name or "Founder",
                        company_name=safe.company_name,
                        signer_name=payload.signature_name,
                        signer_role="Investor",
                        signature_hash=f"SIG-{sig_hash}",
                        safe_link=safe_link
                    ))
            except Exception as e:
                print(f"Note: Error emailing founder on investor sign: {e}")
    
    d = safe.dict()
    d["id"] = str(safe.id)
    return {
        "success": True,
        "message": f"Successfully signed SAFE as {payload.role}",
        "safe": d
    }
