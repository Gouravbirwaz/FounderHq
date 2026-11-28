from fastapi import APIRouter, Depends, HTTPException, Request, Header
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timedelta
import os
import json

from sqlalchemy.orm import Session
from app.auth import get_current_user, require_roles
from app.models.user import User
from app.models.subscription import Subscription
from app.models.transaction import Transaction
from app.database import get_sql_db
from app.services.billing_service import (
    PLANS,
    DISCOUNT_CODES,
    create_razorpay_subscription,
    create_razorpay_upi_qr,
    check_razorpay_qr_paid,
    verify_razorpay_signature,
    verify_subscription_payment_signature,
    activate_user_subscription,
    cancel_user_subscription,
    razorpay_client,
    RAZORPAY_MODE,
    MERCHANT_UPI_VPA,
)

router = APIRouter(prefix="/billing", tags=["billing"])


class CreateSubscriptionRequest(BaseModel):
    plan: str  # "pro" | "scale"
    billing_cycle: Optional[str] = "monthly"
    coupon_code: Optional[str] = None


class SubscriptionPaymentVerifyRequest(BaseModel):
    subscription_id: str
    payment_id: str
    signature: str
    plan: Optional[str] = "pro"
    billing_cycle: Optional[str] = "monthly"


class UpiUtrSubmitRequest(BaseModel):
    plan: str
    session_id: Optional[str] = None
    utr_reference: str
    amount: float
    billing_cycle: Optional[str] = "monthly"


@router.get("/plans")
async def list_billing_plans():
    return {
        "plans": {
            k: {
                "name": v["name"],
                "monthly_inr": v["amount"] / 100,
                "annual_inr": v.get("annual_amount", v["amount"] * 12) / 100,
                "period": v["period"],
            }
            for k, v in PLANS.items()
        },
        "coupons_supported": list(DISCOUNT_CODES.keys()),
    }


@router.get("/config")
async def get_billing_config():
    return {
        "gateway_mode": RAZORPAY_MODE,  # "test" | "live" | "simulated"
        "merchant_upi_vpa": MERCHANT_UPI_VPA,
        "test_upi_id": "success@razorpay" if RAZORPAY_MODE == "test" else None,
    }


@router.post("/create-subscription")
async def create_subscription(
    payload: CreateSubscriptionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    try:
        return await create_razorpay_subscription(
            db,
            str(current_user.id),
            payload.plan,
            billing_cycle=payload.billing_cycle or "monthly",
            coupon_code=payload.coupon_code,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Billing session creation failed: {str(e)}")


@router.post("/create-upi-qr")
async def create_upi_qr(
    payload: CreateSubscriptionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    try:
        return await create_razorpay_upi_qr(
            db,
            str(current_user.id),
            payload.plan,
            billing_cycle=payload.billing_cycle or "monthly",
            coupon_code=payload.coupon_code,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"UPI QR creation failed: {str(e)}")


@router.get("/subscription")
async def get_subscription_status(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    sub = db.query(Subscription).filter(
        Subscription.user_id == str(current_user.id)
    ).order_by(Subscription.id.desc()).first()
    if not sub:
        return {"plan": "free", "status": "inactive", "expires_at": None}
    return {
        "plan": sub.plan,
        "status": sub.status,
        "expires_at": sub.current_period_end.isoformat() if sub.current_period_end else None,
        "subscription_id": sub.razorpay_subscription_id,
    }


@router.get("/check-order-status/{order_id}")
async def check_order_status(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    """
    Automated payment gateway verification listener.
    Checks DB state, Razorpay QR payments (for qr_*), and Razorpay Order payments (for order_*).
    """
    sub = db.query(Subscription).filter(
        Subscription.user_id == str(current_user.id),
        Subscription.razorpay_subscription_id == order_id,
    ).first()

    if not sub:
        active_sub = db.query(Subscription).filter(
            Subscription.user_id == str(current_user.id),
            Subscription.status == "active",
        ).order_by(Subscription.created_at.desc()).first()
        if active_sub:
            return {"status": "active", "is_paid": True, "plan": active_sub.plan}
        return {"status": "pending", "is_paid": False}

    if sub.status == "active":
        return {"status": "active", "is_paid": True, "plan": sub.plan}

    # Check Razorpay QR Codes API
    if order_id.startswith("qr_"):
        paid_id = await check_razorpay_qr_paid(order_id)
        if paid_id:
            await activate_user_subscription(db, order_id, paid_id)
            return {"status": "active", "is_paid": True, "plan": sub.plan}

    # Check Razorpay Orders API
    if razorpay_client and order_id.startswith("order_"):
        try:
            payments = razorpay_client.order.payments(order_id)
            for item in payments.get("items", []):
                if item.get("status") == "captured":
                    await activate_user_subscription(db, order_id, item.get("id"))
                    return {"status": "active", "is_paid": True, "plan": sub.plan}
        except Exception:
            pass

    return {"status": sub.status, "is_paid": False, "plan": sub.plan}


@router.post("/cancel")
async def cancel_subscription(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    sub = db.query(Subscription).filter(
        Subscription.user_id == str(current_user.id),
        Subscription.status == "active",
    ).first()
    if not sub:
        raise HTTPException(status_code=404, detail="No active subscription found")

    success = await cancel_user_subscription(db, sub.razorpay_subscription_id)
    if not success:
        raise HTTPException(status_code=500, detail="Failed to cancel subscription")

    return {"message": "Subscription cancelled successfully"}


@router.post("/verify-subscription-payment")
async def verify_subscription_payment(
    payload: SubscriptionPaymentVerifyRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    """
    Verifies Razorpay HMAC signature and activates the user's subscription.
    """
    if not verify_subscription_payment_signature(
        payload.subscription_id,
        payload.payment_id,
        payload.signature,
    ):
        raise HTTPException(status_code=400, detail="Invalid Razorpay payment signature.")

    success = await activate_user_subscription(db, payload.subscription_id, payload.payment_id)
    if not success:
        days = 365 if payload.billing_cycle == "annual" else 30
        active_subs = db.query(Subscription).filter(
            Subscription.user_id == str(current_user.id),
            Subscription.status == "active",
        ).all()
        for s in active_subs:
            s.status = "upgraded"

        new_sub = Subscription(
            user_id=str(current_user.id),
            plan=payload.plan or "pro",
            status="active",
            razorpay_subscription_id=payload.subscription_id,
            razorpay_payment_id=payload.payment_id,
            current_period_start=datetime.utcnow(),
            current_period_end=datetime.utcnow() + timedelta(days=days),
        )
        db.add(new_sub)
        db.commit()

        current_user.is_pro = True
        current_user.vetting_badge = True
        await current_user.save()

    return {"status": "success", "message": "Subscription activated successfully"}


@router.post("/submit-upi-utr")
async def submit_upi_utr(
    payload: UpiUtrSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    """
    Records a manual UPI UTR reference for verification instead of blindly auto-activating.
    """
    utr = payload.utr_reference.strip()
    if len(utr) < 6:
        raise HTTPException(status_code=400, detail="Please enter a valid 6+ character UPI UTR / reference ID.")

    days = 365 if payload.billing_cycle == "annual" else 30
    sub = None
    if payload.session_id:
        sub = db.query(Subscription).filter(
            Subscription.user_id == str(current_user.id),
            Subscription.razorpay_subscription_id == payload.session_id,
        ).first()

    if sub:
        sub.status = "pending_verification"
        sub.razorpay_payment_id = utr
        sub.updated_at = datetime.utcnow()
    else:
        sub = Subscription(
            user_id=str(current_user.id),
            plan=payload.plan,
            status="pending_verification",
            razorpay_subscription_id=payload.session_id or f"UTR-{utr}",
            razorpay_payment_id=utr,
            current_period_start=datetime.utcnow(),
            current_period_end=datetime.utcnow() + timedelta(days=days),
        )
        db.add(sub)

    txn = Transaction(
        user_id=str(current_user.id),
        amount=payload.amount,
        type="subscription",
        method="upi_utr",
        reference_id=utr,
        status="pending_verification",
    )
    db.add(txn)
    db.commit()
    db.refresh(sub)

    return {
        "status": "pending_verification",
        "subscription_record_id": sub.id,
        "message": "UTR submitted for reconciliation. Your plan will activate once verified.",
    }


@router.post("/verify-upi-utr/{subscription_record_id}")
async def admin_verify_upi_utr(
    subscription_record_id: str,
    current_user: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_sql_db),
):
    sub = db.query(Subscription).filter(Subscription.id == subscription_record_id).first()
    if not sub:
        raise HTTPException(status_code=404, detail="Subscription record not found.")

    await activate_user_subscription(db, sub.razorpay_subscription_id, sub.razorpay_payment_id)
    if sub.razorpay_payment_id:
        txn = db.query(Transaction).filter(Transaction.reference_id == sub.razorpay_payment_id).first()
        if txn:
            txn.status = "success"
            db.commit()

    return {"status": "active", "message": "UPI UTR verified and subscription activated."}


@router.post("/webhook")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: Optional[str] = Header(None),
    db: Session = Depends(get_sql_db),
):
    """
    Real-time webhook listener for Razorpay subscription, order, payment, and QR events.
    """
    body_bytes = await request.body()
    is_prod = os.getenv("ENVIRONMENT") == "production"
    has_secret = bool(os.getenv("RAZORPAY_WEBHOOK_SECRET", "").strip())

    if has_secret:
        if not x_razorpay_signature or not await verify_razorpay_signature(body_bytes, x_razorpay_signature):
            raise HTTPException(status_code=400, detail="Invalid Razorpay webhook signature")
    elif is_prod:
        raise HTTPException(status_code=400, detail="RAZORPAY_WEBHOOK_SECRET is mandatory in production")

    try:
        data = json.loads(body_bytes.decode())
        event = data.get("event")
        payload = data.get("payload", {})

        if event in ["subscription.activated", "subscription.charged"]:
            sub_id = payload.get("subscription", {}).get("entity", {}).get("id")
            payment_id = payload.get("payment", {}).get("entity", {}).get("id")
            if sub_id:
                await activate_user_subscription(db, sub_id, payment_id)

        elif event == "qr_code.credited":
            qr_id = payload.get("qr_code", {}).get("entity", {}).get("id")
            payment_id = payload.get("payment", {}).get("entity", {}).get("id")
            if qr_id:
                await activate_user_subscription(db, qr_id, payment_id)

        elif event in ["order.paid", "payment.captured"]:
            payment_entity = payload.get("payment", {}).get("entity", {})
            order_id = payload.get("order", {}).get("entity", {}).get("id") or payment_entity.get("order_id")
            payment_id = payment_entity.get("id")
            if order_id:
                await activate_user_subscription(db, order_id, payment_id)

        elif event in ["subscription.cancelled", "subscription.halted"]:
            sub_id = payload.get("subscription", {}).get("entity", {}).get("id")
            if sub_id:
                await cancel_user_subscription(db, sub_id)

        return {"status": "ok"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Webhook parsing error: {str(e)}")
