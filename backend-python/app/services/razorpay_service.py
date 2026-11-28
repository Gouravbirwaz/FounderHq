"""
Razorpay integration service for FounderHQ.

Handles:
- Creating real Razorpay Orders (for slot payments, campaign commitments, and pledge holds)
- Verifying Razorpay payment signatures (HMAC-SHA256)
- Capturing authorized payments
- Refunding/cancelling payments
- Route/Transfer API for transferring funds to linked venture accounts
"""

import os
import hmac
import hashlib
from pathlib import Path
from typing import Dict, Any, Optional

from dotenv import load_dotenv

for parent in [Path(__file__).resolve()] + list(Path(__file__).resolve().parents):
    env_path = parent / ".env"
    if env_path.exists():
        load_dotenv(dotenv_path=env_path)
        break

RAZORPAY_KEY_ID = os.getenv("RAZORPAY_KEY_ID", "").strip()
RAZORPAY_KEY_SECRET = os.getenv("RAZORPAY_KEY_SECRET", "").strip()
BASE_URL = os.getenv("BASE_URL", "http://localhost:3000")

_razorpay_client = None
if RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET:
    try:
        import razorpay
        _razorpay_client = razorpay.Client(auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET))
        print(f"✅ Razorpay SDK initialized (Key ID: {RAZORPAY_KEY_ID[:10]}***).")
    except Exception as exc:
        print(f"❌ Failed to initialize Razorpay SDK: {exc}")
        _razorpay_client = None
else:
    print("⚠️ RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET missing — Razorpay payments will fail closed.")


def _require_client():
    if _razorpay_client is None or not (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET):
        raise RuntimeError(
            "Razorpay payment gateway is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET."
        )
    return _razorpay_client


async def create_razorpay_order(
    amount: float,
    receipt: str,
    notes: Optional[Dict[str, Any]] = None,
    manual_capture: bool = False,
) -> Dict[str, Any]:
    client = _require_client()
    amount_in_paise = int(round(amount * 100))
    if amount_in_paise < 100:
        raise ValueError("Order amount must be at least ₹1.00.")

    order_data = {
        "amount": amount_in_paise,
        "currency": "INR",
        "receipt": str(receipt)[:40],
        "payment_capture": 0 if manual_capture else 1,
        "notes": {k: str(v)[:250] for k, v in (notes or {}).items()},
    }
    order = client.order.create(data=order_data)
    return {
        "id": order["id"],
        "amount": order.get("amount", amount_in_paise),
        "currency": order.get("currency", "INR"),
        "receipt": order.get("receipt", receipt),
        "notes": order.get("notes", notes or {}),
        "payment_capture": 0 if manual_capture else 1,
        "simulated": False,
        "key_id": RAZORPAY_KEY_ID,
    }


def verify_razorpay_signature(
    razorpay_order_id: str,
    razorpay_payment_id: str,
    razorpay_signature: str,
) -> bool:
    """
    Verifies the payment signature returned by Razorpay checkout using HMAC-SHA256.
    Fails closed when RAZORPAY_KEY_SECRET is missing.
    """
    if not RAZORPAY_KEY_SECRET:
        return False
    try:
        msg = f"{razorpay_order_id}|{razorpay_payment_id}".encode()
        generated_sig = hmac.new(
            RAZORPAY_KEY_SECRET.encode(),
            msg,
            hashlib.sha256,
        ).hexdigest()
        return hmac.compare_digest(generated_sig, razorpay_signature)
    except Exception as e:
        print(f"❌ [Razorpay Signature] Verification error: {e}")
        return False


def fetch_order_payments(razorpay_order_id: str) -> list:
    client = _require_client()
    res = client.order.payments(razorpay_order_id)
    return res.get("items", [])


def fetch_payment(razorpay_payment_id: str) -> Dict[str, Any]:
    client = _require_client()
    return client.payment.fetch(razorpay_payment_id)


async def capture_razorpay_payment(
    razorpay_payment_id: str,
    amount: float,
) -> Dict[str, Any]:
    client = _require_client()
    amount_in_paise = int(round(amount * 100))
    return client.payment.capture(razorpay_payment_id, amount_in_paise, {"currency": "INR"})


async def refund_razorpay_payment(
    razorpay_payment_id: str,
    amount: Optional[float] = None,
) -> Dict[str, Any]:
    client = _require_client()
    payload: Dict[str, Any] = {}
    if amount is not None:
        payload["amount"] = int(round(amount * 100))
    return client.payment.refund(razorpay_payment_id, payload)


async def create_route_transfer(
    razorpay_payment_id: str,
    linked_account_id: str,
    amount: float,
) -> Dict[str, Any]:
    client = _require_client()
    return client.payment.transfer(
        razorpay_payment_id,
        {
            "transfers": [
                {
                    "account": linked_account_id,
                    "amount": int(round(amount * 100)),
                    "currency": "INR",
                }
            ]
        },
    )


async def create_linked_account(
    email: str,
    phone: str,
    business_name: str,
) -> Dict[str, Any]:
    client = _require_client()
    return client.account.create(
        {
            "email": email,
            "phone": phone,
            "type": "route",
            "legal_business_name": business_name,
            "business_type": "private_limited",
        }
    )
