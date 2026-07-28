import os
from pathlib import Path
from dotenv import load_dotenv

# Load env variables first
for parent in [Path(__file__).resolve()] + list(Path(__file__).resolve().parents):
    env_path = parent / ".env"
    if env_path.exists():
        load_dotenv(dotenv_path=env_path)
        break

import time
import hmac
import hashlib
import uuid
from datetime import datetime, timedelta
from typing import Optional
from sqlalchemy.orm import Session
from app.models.subscription import Subscription
from app.models.user import User

RAZORPAY_KEY_ID = os.getenv("RAZORPAY_KEY_ID", "").strip()
RAZORPAY_KEY_SECRET = os.getenv("RAZORPAY_KEY_SECRET", "").strip()
RAZORPAY_WEBHOOK_SECRET = os.getenv("RAZORPAY_WEBHOOK_SECRET", "").strip()

# If keys are missing we operate in simulation mode to keep the service running.
RAZORPAY_SIMULATED = not (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET)
if RAZORPAY_SIMULATED:
    print("⚠️ Razorpay keys not configured — running billing in simulated mode.")
    razorpay_client = None
else:
    try:
        import razorpay as _razorpay
        razorpay_client = _razorpay.Client(auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET))
    except Exception:
        razorpay_client = None

PLANS = {
    "pro": {
        "amount": 99900,  # in paise (₹999)
        "name": "FounderHQ Pro Plan",
        "period": "monthly",
        "interval": 1
    },
    "scale": {
        "amount": 499900,  # in paise (₹4,999)
        "name": "FounderHQ Scale Plan",
        "period": "monthly",
        "interval": 1
    },
    "investor_basic": {
        "amount": 99900,  # ₹999/month
        "name": "Investor Basic Access",
        "period": "monthly",
        "interval": 1
    },
    "investor_pro": {
        "amount": 999900,  # ₹9,999/year
        "name": "Investor Professional Access",
        "period": "yearly",
        "interval": 1
    },
    "investor_institutional": {
        "amount": 9999900,  # ₹99,999/year
        "name": "Investor Institutional Access",
        "period": "yearly",
        "interval": 1
    },
    "startup_featured_gold": {
        "amount": 299900,  # ₹2,999/month
        "name": "Startup Premium Gold Listing",
        "period": "monthly",
        "interval": 1
    },
    "startup_featured_platinum": {
        "amount": 999900,  # ₹9,999/month
        "name": "Startup Premium Platinum Listing",
        "period": "monthly",
        "interval": 1
    }
}

async def create_razorpay_subscription(db: Session, user_id: str, plan_name: str) -> dict:
    """
    Creates a subscription with Razorpay or generates a mock session in test mode.
    """
    if plan_name not in PLANS:
        raise ValueError("Invalid subscription plan name")

    plan_info = PLANS[plan_name]

    order_id = None
    sub_id = None
    if RAZORPAY_SIMULATED or razorpay_client is None:
        # Create simulated order/subscription ids
        order_id = f"sim_order_{uuid.uuid4().hex[:12]}"
        sub_id = order_id
    else:
        try:
            # Create standard Razorpay Order (works for ALL accounts without e-Mandate restrictions)
            order_data = {
                "amount": plan_info["amount"],
                "currency": "INR",
                "receipt": f"sub_{user_id[:8]}_{int(time.time())}",
                "notes": {"plan": plan_name, "user_id": user_id}
            }
            order = razorpay_client.order.create(data=order_data)
            order_id = order["id"]
            sub_id = order_id
        except Exception as e:
            import traceback
            print("--- Razorpay API Error Details ---")
            traceback.print_exc()
            print("----------------------------------")
            raise RuntimeError(f"Razorpay API Error: {str(e)}")

    # Create local subscription record (status starts as "pending")
    new_sub = Subscription(
        user_id=user_id,
        plan=plan_name,
        status="pending",
        razorpay_subscription_id=sub_id,
        current_period_start=datetime.utcnow(),
        current_period_end=datetime.utcnow() + timedelta(days=30)
    )
    db.add(new_sub)
    db.commit()
    db.refresh(new_sub)

    return {
        "subscription_id": sub_id,
        "order_id": order_id,
        "amount": plan_info["amount"] / 100,
        "plan": plan_name,
        "key": RAZORPAY_KEY_ID if not RAZORPAY_SIMULATED else "",
        "simulated": False
    }

async def verify_razorpay_signature(payload_bytes: bytes, signature: str) -> bool:
    """
    Verifies webhook signature using SHA256 HMAC.
    """
    if not RAZORPAY_WEBHOOK_SECRET:
        print("⚠️ Razorpay webhook secret not configured — accepting webhook in simulation mode.")
        return True
    try:
        expected_signature = hmac.new(
            key=RAZORPAY_WEBHOOK_SECRET.encode(),
            msg=payload_bytes,
            digestmod=hashlib.sha256
        ).hexdigest()
        return hmac.compare_digest(expected_signature, signature)
    except Exception:
        return False


def verify_subscription_payment_signature(subscription_id: str, payment_id: str, signature: str) -> bool:
    """
    Verifies subscription payment signature sent by the client checkout using HMAC-SHA256.
    """
    if not RAZORPAY_KEY_SECRET:
        print("⚠️ Razorpay key secret missing — skipping signature verification in simulation mode.")
        return True
    try:
        msg = f"{payment_id}|{subscription_id}".encode()
        generated_sig = hmac.new(
            RAZORPAY_KEY_SECRET.encode(),
            msg,
            hashlib.sha256
        ).hexdigest()
        return hmac.compare_digest(generated_sig, signature)
    except Exception as e:
        print(f"❌ [Razorpay Subscription Signature] Verification error: {e}")
        return False

async def activate_user_subscription(db: Session, subscription_id: str, payment_id: Optional[str] = None):
    """
    Activates the subscription and updates the user's role/permissions.
    """
    sub = db.query(Subscription).filter(Subscription.razorpay_subscription_id == subscription_id).first()
    if not sub:
        return False
        
    sub.status = "active"
    sub.razorpay_payment_id = payment_id
    sub.current_period_start = datetime.utcnow()
    sub.current_period_end = datetime.utcnow() + timedelta(days=30)
    sub.updated_at = datetime.utcnow()
    db.commit()

    # Grant special privileges in User document if needed
    user = await User.get(sub.user_id)
    if user:
        # Give them pro status
        user.vetting_badge = True
        user.is_pro = True
        await user.save()

        # Publish payment confirmation message to RabbitMQ (Zero HTTP Server-to-Server coupling!)
        try:
            from app.services.queue_service import publish_notification_event
            user_name = getattr(user, 'name', 'Founder')
            user_email = getattr(user, 'email', '')
            if user_email:
                publish_notification_event(
                    event_type="email",
                    user_id=str(user.id),
                    recipient=user_email,
                    template_id="raw_email",
                    payload={
                        "subject": f"Payment Confirmation: {sub.plan.title()} Plan Activated — FounderHQ",
                        "body": f"<h1>Payment Received & Confirmed</h1><p>Hi <span class='accent'>{user_name}</span>,</p><p>Your payment for the <strong>{sub.plan.title()} Plan</strong> was automatically detected and verified by our system.</p><div class='data-card'><div class='data-row'><div class='data-label'>Plan</div><div class='data-value'>{sub.plan.title()}</div></div><div class='data-row'><div class='data-label'>Status</div><div class='data-value' style='color: #10b981;'>✓ ACTIVE</div></div></div><p>Your subscription is active and all features are unlocked. Thank you for choosing FounderHQ!</p>"
                    }
                )
        except Exception as queue_err:
            print(f"⚠️ RabbitMQ payment confirmation event publish error: {queue_err}")

    return True

async def cancel_user_subscription(db: Session, subscription_id: str):
    """
    Cancels the subscription.
    """
    sub = db.query(Subscription).filter(Subscription.razorpay_subscription_id == subscription_id).first()
    if not sub:
        return False
        
    sub.status = "cancelled"
    sub.updated_at = datetime.utcnow()
    db.commit()
    
    # Downgrade user's permissions
    user = await User.get(sub.user_id)
    if user:
        user.vetting_badge = False
        user.is_pro = False
        await user.save()
        
    return True
