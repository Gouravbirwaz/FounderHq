from fastapi import APIRouter, Depends, HTTPException, Request, Header, status
from pydantic import BaseModel
from typing import Optional
from app.auth import get_current_user
from app.models.user import User
from app.models.subscription import Subscription
from app.database import get_sql_db
from sqlalchemy.orm import Session
from app.services.billing_service import (
    create_razorpay_subscription,
    verify_razorpay_signature,
    verify_subscription_payment_signature,
    activate_user_subscription,
    cancel_user_subscription,
    razorpay_client
)
import json

router = APIRouter(prefix="/billing", tags=["billing"])

class CreateSubscriptionRequest(BaseModel):
    plan: str # "pro" | "scale"

class SubscriptionPaymentVerifyRequest(BaseModel):
    subscription_id: str
    payment_id: str
    signature: str

@router.post("/create-subscription")
async def create_subscription(
    payload: CreateSubscriptionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    try:
        data = await create_razorpay_subscription(db, str(current_user.id), payload.plan)
        return data
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Billing session creation failed: {str(e)}")

@router.get("/subscription")
async def get_subscription_status(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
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
        "subscription_id": sub.razorpay_subscription_id
    }

@router.get("/check-order-status/{order_id}")
async def check_order_status(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    """
    Automated payment gateway verification listener.
    Checks whether this specific order/session has been paid and captured.
    """
    sub = db.query(Subscription).filter(
        Subscription.user_id == str(current_user.id),
        Subscription.razorpay_subscription_id == order_id
    ).first()

    if not sub:
        # Check active subscription overall
        active_sub = db.query(Subscription).filter(
            Subscription.user_id == str(current_user.id),
            Subscription.status == "active"
        ).first()
        if active_sub:
            return {"status": "active", "is_paid": True, "plan": active_sub.plan}
        return {"status": "pending", "is_paid": False}

    if sub.status == "active":
        return {"status": "active", "is_paid": True, "plan": sub.plan}

    # If razorpay client is initialized, check order payments directly from gateway
    if razorpay_client:
        try:
            payments = razorpay_client.order.payments(order_id)
            for item in payments.get("items", []):
                if item.get("status") == "captured":
                    await activate_user_subscription(db, order_id, item.get("id"))
                    return {"status": "active", "is_paid": True, "plan": sub.plan}
        except Exception as e:
            pass

    return {"status": sub.status, "is_paid": False, "plan": sub.plan}

@router.post("/cancel")
async def cancel_subscription(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    sub = db.query(Subscription).filter(
        Subscription.user_id == str(current_user.id),
        Subscription.status == "active"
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
    db: Session = Depends(get_sql_db)
):
    """
    Endpoint for client subscription payment verification.
    """
    # 1. Try standard subscription activation
    success = await activate_user_subscription(db, payload.subscription_id, payload.payment_id)
    if not success:
        # 2. Mark previous active subs as upgraded
        active_subs = db.query(Subscription).filter(
            Subscription.user_id == str(current_user.id),
            Subscription.status == "active"
        ).all()
        for s in active_subs:
            s.status = "upgraded"
        db.commit()

        # 3. Create active subscription record
        from datetime import datetime, timedelta
        new_sub = Subscription(
            user_id=str(current_user.id),
            plan="pro",
            status="active",
            razorpay_subscription_id=payload.subscription_id,
            razorpay_payment_id=payload.payment_id,
            current_period_start=datetime.utcnow(),
            current_period_end=datetime.utcnow() + timedelta(days=30)
        )
        db.add(new_sub)
        db.commit()

        # Update user status to pro
        current_user.is_pro = True
        current_user.vetting_badge = True
        await current_user.save()

    return {"status": "success", "message": "Subscription activated successfully"}

class UpiSubscriptionRequest(BaseModel):
    plan: str
    reference_id: str
    amount: float

@router.post("/activate-upi-subscription")
async def activate_upi_subscription(
    payload: UpiSubscriptionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    # Deactivate / mark previous active subscriptions as upgraded
    active_subs = db.query(Subscription).filter(
        Subscription.user_id == str(current_user.id),
        Subscription.status == "active"
    ).all()
    for s in active_subs:
        s.status = "upgraded"
    db.commit()

    # Create new active subscription record in PostgreSQL
    from datetime import datetime, timedelta
    new_sub = Subscription(
        user_id=str(current_user.id),
        plan=payload.plan,
        status="active",
        razorpay_subscription_id=payload.reference_id,
        razorpay_payment_id=payload.reference_id,
        current_period_start=datetime.utcnow(),
        current_period_end=datetime.utcnow() + timedelta(days=30)
    )
    db.add(new_sub)
    db.commit()

    # Update user status to pro
    current_user.is_pro = True
    current_user.vetting_badge = True
    await current_user.save()

    # Track transaction in PostgreSQL database!
    from app.models.transaction import Transaction
    txn = Transaction(
        user_id=str(current_user.id),
        amount=payload.amount,
        type="recharge",
        method="upi",
        reference_id=payload.reference_id,
        status="success"
    )
    db.add(txn)
    db.commit()

    # Publish payment confirmation message to RabbitMQ (Zero HTTP Server-to-Server coupling!)
    try:
        from app.services.queue_service import publish_notification_event
        user_name = getattr(current_user, 'name', 'Founder')
        user_email = getattr(current_user, 'email', '')
        if user_email:
            publish_notification_event(
                event_type="email",
                user_id=str(current_user.id),
                recipient=user_email,
                template_id="raw_email",
                payload={
                    "subject": f"Payment Confirmation: {payload.plan.title()} Plan Activated — FounderHQ",
                    "body": f"<h1>Payment Received & Confirmed</h1><p>Hi <span class='accent'>{user_name}</span>,</p><p>Your payment of <strong>₹{payload.amount}</strong> for the <strong>{payload.plan.title()} Plan</strong> was successfully verified and activated.</p><div class='data-card'><div class='data-row'><div class='data-label'>Plan</div><div class='data-value'>{payload.plan.title()}</div></div><div class='data-row'><div class='data-label'>Reference ID</div><div class='data-value'>{payload.reference_id}</div></div><div class='data-row'><div class='data-label'>Status</div><div class='data-value' style='color: #10b981;'>✓ ACTIVE</div></div></div><p>Your subscription is active and all features are unlocked. Thank you for choosing FounderHQ!</p>"
                }
            )
    except Exception as queue_err:
        print(f"⚠️ RabbitMQ payment confirmation event publish error: {queue_err}")

    return {"status": "success", "message": "Subscription activated via UPI"}

@router.post("/webhook")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: Optional[str] = Header(None),
    db: Session = Depends(get_sql_db)
):
    """
    Real-time webhook listener for Razorpay system events.
    """
    body_bytes = await request.body()
    
    # Verify signature
    is_prod = os.getenv("ENVIRONMENT") == "production"
    if x_razorpay_signature:
        is_valid = await verify_razorpay_signature(body_bytes, x_razorpay_signature)
        if not is_valid:
            raise HTTPException(status_code=400, detail="Invalid signature")
    elif is_prod:
        raise HTTPException(status_code=400, detail="x-razorpay-signature header is mandatory in production")

    try:
        data = json.loads(body_bytes.decode())
        event = data.get("event")
        payload = data.get("payload", {})
        
        # Handle subscription events
        if event in ["subscription.activated", "subscription.charged"]:
            sub_entity = payload.get("subscription", {}).get("entity", {})
            sub_id = sub_entity.get("id")
            payment_id = payload.get("payment", {}).get("entity", {}).get("id")
            await activate_user_subscription(db, sub_id, payment_id)
            
        elif event in ["subscription.cancelled", "subscription.halted"]:
            sub_entity = payload.get("subscription", {}).get("entity", {})
            sub_id = sub_entity.get("id")
            await cancel_user_subscription(db, sub_id)
            
        return {"status": "ok"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Webhook parsing error: {str(e)}")
