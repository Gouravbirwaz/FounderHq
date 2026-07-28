"""
Razorpay integration service for FounderHQ.

Handles:
- Creating Razorpay Orders (for both slot payments and investment round pledges)
- Verifying Razorpay payment signatures (HMAC-SHA256)
- Capturing authorized payments (manual capture support)
- Refunding/cancelling payments
- Route/Transfer API for transferring funds to linked venture accounts
"""

import os
import hmac
import hashlib
import httpx
from typing import Dict, Any, List, Optional

from dotenv import load_dotenv

load_dotenv()

RAZORPAY_KEY_ID = os.getenv("RAZORPAY_KEY_ID", "").strip()
RAZORPAY_KEY_SECRET = os.getenv("RAZORPAY_KEY_SECRET", "").strip()
BASE_URL = os.getenv("BASE_URL", "http://localhost:3000")

if not RAZORPAY_KEY_ID or not RAZORPAY_KEY_SECRET:
    raise ValueError("RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be configured in environment variables. Simulation is disabled.")

print(f"✅ Razorpay API initialized successfully (Key ID: {RAZORPAY_KEY_ID[:8]}***).")


async def create_razorpay_order(
    amount: float,
    receipt: str,
    notes: Optional[Dict[str, Any]] = None,
    manual_capture: bool = False
) -> Dict[str, Any]:
    """
    Creates a Razorpay Order.
    
    Args:
        amount: Amount in INR (e.g. 25000.0)
        receipt: Unique identifier for tracking (e.g. application_id or pledge_id)
        notes: Dictionary of custom metadata/attributes
        manual_capture: If True, payments against this order must be manually captured (pre-auth hold)
    """
    amount_in_paise = int(amount * 100)
    
    url = "https://api.razorpay.com/v1/orders"
    payload = {
        "amount": amount_in_paise,
        "currency": "INR",
        "receipt": receipt,
        "notes": notes or {}
    }
    
    # Enable manual capture if requested
    if manual_capture:
        payload["payment_capture"] = 0  # 0 = Manual capture, 1 = Auto capture
        
    auth = (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET)
    
    async with httpx.AsyncClient() as client:
        response = await client.post(url, json=payload, auth=auth, timeout=10.0)
        if response.status_code != 200:
            print(f"❌ [Razorpay Error] Order creation failed: {response.text}")
            raise Exception(f"Razorpay Order API error: {response.text}")
            
        data = response.json()
        data["simulated"] = False
        data["key_id"] = RAZORPAY_KEY_ID
        return data


def verify_razorpay_signature(
    razorpay_order_id: str,
    razorpay_payment_id: str,
    razorpay_signature: str
) -> bool:
    """
    Verifies the payment signature returned by the Razorpay checkout.
    Uses HMAC-SHA256 signature matching.
    """
    try:
        msg = f"{razorpay_order_id}|{razorpay_payment_id}".encode()
        generated_sig = hmac.new(
            RAZORPAY_KEY_SECRET.encode(),
            msg,
            hashlib.sha256
        ).hexdigest()
        
        return hmac.compare_digest(generated_sig, razorpay_signature)
    except Exception as e:
        print(f"❌ [Razorpay Signature] Verification error: {e}")
        return False


async def capture_razorpay_payment(
    razorpay_payment_id: str,
    amount: float
) -> Dict[str, Any]:
    """
    Captures an authorized payment (releases the hold and takes the funds).
    """
    amount_in_paise = int(amount * 100)
    
    url = f"https://api.razorpay.com/v1/payments/{razorpay_payment_id}/capture"
    payload = {
        "amount": amount_in_paise,
        "currency": "INR"
    }
    
    auth = (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET)
    
    async with httpx.AsyncClient() as client:
        response = await client.post(url, json=payload, auth=auth, timeout=10.0)
        if response.status_code != 200:
            print(f"❌ [Razorpay Error] Capture failed for payment {razorpay_payment_id}: {response.text}")
            raise Exception(f"Razorpay Capture API error: {response.text}")
            
        data = response.json()
        data["simulated"] = False
        return data


async def refund_razorpay_payment(
    razorpay_payment_id: str,
    amount: Optional[float] = None
) -> Dict[str, Any]:
    """
    Refunds a captured payment or cancels an authorized hold.
    """
    url = f"https://api.razorpay.com/v1/payments/{razorpay_payment_id}/refund"
    payload = {}
    if amount is not None:
        payload["amount"] = int(amount * 100)
        
    auth = (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET)
    
    async with httpx.AsyncClient() as client:
        response = await client.post(url, json=payload, auth=auth, timeout=10.0)
        if response.status_code != 200:
            print(f"❌ [Razorpay Error] Refund failed for payment {razorpay_payment_id}: {response.text}")
            raise Exception(f"Razorpay Refund API error: {response.text}")
            
        data = response.json()
        data["simulated"] = False
        return data


async def create_route_transfer(
    razorpay_payment_id: str,
    linked_account_id: str,
    amount: float
) -> Dict[str, Any]:
    """
    Transfers captured funds to a connected linked account using Razorpay Route.
    """
    amount_in_paise = int(amount * 100)
    
    url = f"https://api.razorpay.com/v1/payments/{razorpay_payment_id}/transfers"
    payload = {
        "transfers": [
            {
                "account": linked_account_id,
                "amount": amount_in_paise,
                "currency": "INR"
            }
        ]
    }
    
    auth = (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET)
    
    async with httpx.AsyncClient() as client:
        response = await client.post(url, json=payload, auth=auth, timeout=10.0)
        if response.status_code != 200:
            print(f"❌ [Razorpay Route Error] Transfer failed: {response.text}")
            raise Exception(f"Razorpay Route Transfer error: {response.text}")
            
        data = response.json()
        data["simulated"] = False
        return data


async def create_linked_account(
    email: str,
    phone: str,
    business_name: str
) -> Dict[str, Any]:
    """
    Registers a linked account for a venture under Razorpay Route.
    In production, this calls Razorpay Route v2 accounts API.
    """
    url = "https://api.razorpay.com/v2/accounts"
    payload = {
        "email": email,
        "phone": phone,
        "type": "route",
        "legal_business_name": business_name,
        "business_type": "individual"  # Default fallback, can be configured
    }
    
    auth = (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET)
    
    async with httpx.AsyncClient() as client:
        response = await client.post(url, json=payload, auth=auth, timeout=10.0)
        if response.status_code != 200:
            print(f"❌ [Razorpay Account Error] Creation failed: {response.text}")
            raise Exception(f"Razorpay Account Creation error: {response.text}")
            
        data = response.json()
        data["simulated"] = False
        return data
