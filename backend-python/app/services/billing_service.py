import os
from pathlib import Path
from dotenv import load_dotenv

for parent in [Path(__file__).resolve()] + list(Path(__file__).resolve().parents):
    env_path = parent / ".env"
    if env_path.exists():
        load_dotenv(dotenv_path=env_path)
        break

import time
import hmac
import hashlib
import uuid
import httpx
from datetime import datetime, timedelta
from typing import Optional, Dict, Any
from sqlalchemy.orm import Session
from app.models.subscription import Subscription
from app.models.user import User

RAZORPAY_KEY_ID = os.getenv("RAZORPAY_KEY_ID", "").strip()
RAZORPAY_KEY_SECRET = os.getenv("RAZORPAY_KEY_SECRET", "").strip()
RAZORPAY_WEBHOOK_SECRET = os.getenv("RAZORPAY_WEBHOOK_SECRET", "").strip()
MERCHANT_UPI_VPA = os.getenv("MERCHANT_UPI_VPA", "gouravbirwaz@oksbi").strip() or "gouravbirwaz@oksbi"

RAZORPAY_SIMULATED = not (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET)
if RAZORPAY_SIMULATED:
    RAZORPAY_MODE = "simulated"
    print("⚠️ Razorpay keys not configured — billing running without gateway credentials.")
    razorpay_client = None
else:
    RAZORPAY_MODE = "test" if RAZORPAY_KEY_ID.startswith("rzp_test_") else "live"
    try:
        import razorpay as _razorpay
        razorpay_client = _razorpay.Client(auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET))
    except Exception:
        razorpay_client = None

DISCOUNT_CODES = {
    "FOUNDER20": 0.20,
    "STARTUP50": 0.50,
    "YCOMBINATOR": 0.25,
    "LAUNCH10": 0.10,
}

PLANS = {
    "pro": {
        "amount": 99900,  # in paise (₹999)
        "annual_amount": 959000,  # ₹9,590/yr
        "name": "FounderHQ Pro Plan",
        "period": "monthly",
        "interval": 1,
    },
    "scale": {
        "amount": 499900,  # in paise (₹4,999)
        "annual_amount": 4799000,  # ₹47,990/yr
        "name": "FounderHQ Scale Plan",
        "period": "monthly",
        "interval": 1,
    },
    "investor_basic": {
        "amount": 99900,
        "name": "Investor Basic Access",
        "period": "monthly",
        "interval": 1,
    },
    "investor_pro": {
        "amount": 999900,
        "name": "Investor Professional Access",
        "period": "yearly",
        "interval": 1,
    },
    "investor_institutional": {
        "amount": 9999900,
        "name": "Investor Institutional Access",
        "period": "yearly",
        "interval": 1,
    },
    "startup_featured_gold": {
        "amount": 299900,
        "name": "Startup Premium Gold Listing",
        "period": "monthly",
        "interval": 1,
    },
    "startup_featured_platinum": {
        "amount": 999900,
        "name": "Startup Premium Platinum Listing",
        "period": "monthly",
        "interval": 1,
    },
}


def calculate_plan_amount_paise(
    plan_name: str,
    billing_cycle: str = "monthly",
    coupon_code: Optional[str] = None,
) -> int:
    if plan_name not in PLANS:
        raise ValueError("Invalid subscription plan name")
    plan_info = PLANS[plan_name]
    base_paise = (
        plan_info.get("annual_amount", plan_info["amount"] * 12)
        if billing_cycle == "annual"
        else plan_info["amount"]
    )
    discount_pct = DISCOUNT_CODES.get((coupon_code or "").strip().upper(), 0.0)
    return max(100, int(round(base_paise * (1.0 - discount_pct))))


async def create_razorpay_subscription(
    db: Session,
    user_id: str,
    plan_name: str,
    billing_cycle: str = "monthly",
    coupon_code: Optional[str] = None,
) -> dict:
    """
    Creates a Razorpay Order for subscription activation.
    """
    amount_paise = calculate_plan_amount_paise(plan_name, billing_cycle, coupon_code)

    if RAZORPAY_SIMULATED or razorpay_client is None:
        raise RuntimeError("Razorpay payment gateway credentials are not configured.")

    try:
        order_data = {
            "amount": amount_paise,
            "currency": "INR",
            "receipt": f"sub_{user_id[:8]}_{int(time.time())}",
            "notes": {"plan": plan_name, "user_id": user_id, "billing_cycle": billing_cycle},
        }
        order = razorpay_client.order.create(data=order_data)
        order_id = order["id"]
    except Exception as e:
        raise RuntimeError(f"Razorpay API Error: {str(e)}")

    duration_days = 365 if billing_cycle == "annual" else 30
    new_sub = Subscription(
        user_id=user_id,
        plan=plan_name,
        status="pending",
        razorpay_subscription_id=order_id,
        current_period_start=datetime.utcnow(),
        current_period_end=datetime.utcnow() + timedelta(days=duration_days),
    )
    db.add(new_sub)
    db.commit()
    db.refresh(new_sub)

    return {
        "subscription_id": order_id,
        "order_id": order_id,
        "amount": amount_paise / 100,
        "plan": plan_name,
        "billing_cycle": billing_cycle,
        "key": RAZORPAY_KEY_ID,
        "gateway_mode": RAZORPAY_MODE,
        "merchant_upi_vpa": MERCHANT_UPI_VPA,
        "simulated": False,
    }


async def create_razorpay_upi_qr(
    db: Session,
    user_id: str,
    plan_name: str,
    billing_cycle: str = "monthly",
    coupon_code: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Creates a tracked Razorpay Dynamic UPI QR Code (when supported by the merchant account),
    or falls back to a tracked pending order + UTR verification rail if QR API is unavailable.
    """
    amount_paise = calculate_plan_amount_paise(plan_name, billing_cycle, coupon_code)
    duration_days = 365 if billing_cycle == "annual" else 30
    close_by = int(time.time()) + 600  # 10 min expiry

    qr_id: Optional[str] = None
    qr_image_url: Optional[str] = None
    qr_mode = "manual_upi_utr"

    if not RAZORPAY_SIMULATED and RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET:
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.post(
                    "https://api.razorpay.com/v1/payments/qr_codes",
                    auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET),
                    json={
                        "type": "upi_qr",
                        "name": f"FounderHQ {plan_name.title()}",
                        "usage": "single_use",
                        "fixed_amount": True,
                        "payment_amount": amount_paise,
                        "description": f"{plan_name.title()} Plan ({billing_cycle})",
                        "close_by": close_by,
                        "notes": {
                            "user_id": user_id,
                            "plan": plan_name,
                            "billing_cycle": billing_cycle,
                        },
                    },
                )
                if resp.status_code in (200, 201):
                    qr_data = resp.json()
                    qr_id = qr_data.get("id")
                    qr_image_url = qr_data.get("image_url")
                    qr_mode = "razorpay_qr"
        except Exception as exc:
            print(f"⚠️ Razorpay QR API fallback to tracked UTR mode: {exc}")

    tracking_id = qr_id or f"FHQ-{uuid.uuid4().hex[:8].upper()}"

    new_sub = Subscription(
        user_id=user_id,
        plan=plan_name,
        status="pending",
        razorpay_subscription_id=tracking_id,
        current_period_start=datetime.utcnow(),
        current_period_end=datetime.utcnow() + timedelta(days=duration_days),
    )
    db.add(new_sub)
    db.commit()
    db.refresh(new_sub)

    return {
        "session_id": tracking_id,
        "qr_id": qr_id,
        "qr_image_url": qr_image_url,
        "qr_mode": qr_mode,  # "razorpay_qr" | "manual_upi_utr"
        "gateway_mode": RAZORPAY_MODE,
        "merchant_upi_vpa": MERCHANT_UPI_VPA,
        "amount": amount_paise / 100,
        "plan": plan_name,
        "billing_cycle": billing_cycle,
        "expires_at": close_by,
    }


async def check_razorpay_qr_paid(qr_id: str) -> Optional[str]:
    """Check Razorpay QR Codes API for a captured payment on qr_id. Returns payment_id if paid."""
    if RAZORPAY_SIMULATED or not (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET):
        return None
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(
                f"https://api.razorpay.com/v1/payments/qr_codes/{qr_id}/payments",
                auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET),
            )
            if resp.status_code == 200:
                items = resp.json().get("items", [])
                for item in items:
                    if item.get("status") == "captured":
                        return item.get("id")
    except Exception:
        pass
    return None


async def verify_razorpay_signature(payload_bytes: bytes, signature: str) -> bool:
    if not RAZORPAY_WEBHOOK_SECRET:
        return False
    try:
        expected_signature = hmac.new(
            key=RAZORPAY_WEBHOOK_SECRET.encode(),
            msg=payload_bytes,
            digestmod=hashlib.sha256,
        ).hexdigest()
        return hmac.compare_digest(expected_signature, signature)
    except Exception:
        return False


def verify_subscription_payment_signature(subscription_id: str, payment_id: str, signature: str) -> bool:
    if not RAZORPAY_KEY_SECRET:
        return False
    try:
        msg = f"{payment_id}|{subscription_id}".encode()
        generated_sig = hmac.new(
            RAZORPAY_KEY_SECRET.encode(),
            msg,
            hashlib.sha256,
        ).hexdigest()
        # Also accept order_id|payment_id format used by Razorpay Orders checkout
        msg_order = f"{subscription_id}|{payment_id}".encode()
        generated_order_sig = hmac.new(
            RAZORPAY_KEY_SECRET.encode(),
            msg_order,
            hashlib.sha256,
        ).hexdigest()
        return hmac.compare_digest(generated_sig, signature) or hmac.compare_digest(generated_order_sig, signature)
    except Exception as e:
        print(f"❌ [Razorpay Subscription Signature] Verification error: {e}")
        return False


async def activate_user_subscription(db: Session, subscription_id: str, payment_id: Optional[str] = None):
    """
    Activates the subscription while preserving its annual/monthly duration.
    """
    sub = db.query(Subscription).filter(Subscription.razorpay_subscription_id == subscription_id).first()
    if not sub:
        return False

    # Mark any older active subscriptions as upgraded
    other_active = db.query(Subscription).filter(
        Subscription.user_id == sub.user_id,
        Subscription.status == "active",
        Subscription.id != sub.id,
    ).all()
    for old in other_active:
        old.status = "upgraded"

    duration_days = 30
    if sub.current_period_start and sub.current_period_end:
        delta_days = (sub.current_period_end - sub.current_period_start).days
        if delta_days >= 300:
            duration_days = 365

    sub.status = "active"
    if payment_id:
        sub.razorpay_payment_id = payment_id
    sub.current_period_start = datetime.utcnow()
    sub.current_period_end = datetime.utcnow() + timedelta(days=duration_days)
    sub.updated_at = datetime.utcnow()
    db.commit()

    user = await User.get(sub.user_id)
    if user:
        user.vetting_badge = True
        user.is_pro = True
        await user.save()

        try:
            from app.services.fcm_service import send_fcm_notification
            await send_fcm_notification(
                str(user.id),
                title=f"{sub.plan.title()} Plan Activated",
                body="Your FounderHQ subscription payment is confirmed and active.",
                notification_type="payment",
                data={"plan": sub.plan, "link": "/billing"},
            )
        except Exception as fcm_err:
            print(f"⚠️ Billing FCM dispatch error: {fcm_err}")

        try:
            from app.services.queue_service import publish_notification_event
            user_name = getattr(user, "name", "Founder")
            user_email = getattr(user, "email", "")
            if user_email:
                publish_notification_event(
                    event_type="email",
                    user_id=str(user.id),
                    recipient=user_email,
                    template_id="raw_email",
                    payload={
                        "subject": f"Payment Confirmation: {sub.plan.title()} Plan Activated — FounderHQ",
                        "body": (
                            f"<h1>Payment Received & Confirmed</h1>"
                            f"<p>Hi <span class='accent'>{user_name}</span>,</p>"
                            f"<p>Your payment for the <strong>{sub.plan.title()} Plan</strong> was verified and activated.</p>"
                            f"<div class='data-card'><div class='data-row'><div class='data-label'>Plan</div>"
                            f"<div class='data-value'>{sub.plan.title()}</div></div>"
                            f"<div class='data-row'><div class='data-label'>Status</div>"
                            f"<div class='data-value' style='color: #10b981;'>✓ ACTIVE</div></div></div>"
                            f"<p>Thank you for choosing FounderHQ!</p>"
                        ),
                    },
                )
        except Exception as queue_err:
            print(f"⚠️ RabbitMQ payment confirmation event publish error: {queue_err}")

    return True


async def cancel_user_subscription(db: Session, subscription_id: str):
    sub = db.query(Subscription).filter(Subscription.razorpay_subscription_id == subscription_id).first()
    if not sub:
        return False

    sub.status = "cancelled"
    sub.updated_at = datetime.utcnow()
    db.commit()

    user = await User.get(sub.user_id)
    if user:
        user.vetting_badge = False
        user.is_pro = False
        await user.save()

    return True
