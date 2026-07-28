"""
Stripe integration service for FounderHQ Venture Fund Raising.

Handles:
- Checkout Sessions for slot fee payments
- PaymentIntents with manual capture for pledge authorizations
- PaymentIntent capture/cancel for round close
- Connect transfers for disbursement to ventures
"""

import os
import stripe

STRIPE_SECRET_KEY = os.getenv("STRIPE_SECRET_KEY", "")
STRIPE_WEBHOOK_SECRET = os.getenv("STRIPE_WEBHOOK_SECRET", "")
STRIPE_PUBLISHABLE_KEY = os.getenv("STRIPE_PUBLISHABLE_KEY", "")
BASE_URL = os.getenv("BASE_URL", "http://localhost:3000")

if not STRIPE_SECRET_KEY:
    raise ValueError("STRIPE_SECRET_KEY is not configured in environment variables. Simulation is disabled.")

stripe.api_key = STRIPE_SECRET_KEY
print("✅ Stripe API initialized successfully.")


async def create_checkout_session(
    application_id: str,
    amount: float,
    company_name: str,
    venture_email: str,
    duration_minutes: int,
) -> dict:
    """
    Create a Stripe Checkout Session for the slot fee payment.
    Returns checkout URL and session ID.
    """
    session = stripe.checkout.Session.create(
        payment_method_types=["card"],
        line_items=[{
            "price_data": {
                "currency": "inr",
                "product_data": {
                    "name": f"FounderHQ Fundraising Slot — {company_name}",
                    "description": f"{duration_minutes} minute live fundraising session on FounderHQ",
                },
                "unit_amount": int(amount * 100),  # Stripe expects paise
            },
            "quantity": 1,
        }],
        mode="payment",
        customer_email=venture_email,
        success_url=f"{BASE_URL}/fundraise/applications?payment=success&session_id={{CHECKOUT_SESSION_ID}}",
        cancel_url=f"{BASE_URL}/fundraise/applications?payment=cancelled",
        metadata={
            "application_id": application_id,
            "type": "slot_fee",
        },
    )

    return {
        "checkout_url": session.url,
        "session_id": session.id,
        "simulated": False,
    }


async def create_payment_intent_manual_capture(
    session_id: str,
    pledge_id: str,
    amount: float,
    investor_email: str,
    company_name: str,
    stripe_connect_account_id: str = None,
) -> dict:
    """
    Create a Stripe PaymentIntent with capture_method=manual.
    This authorizes the investor's card but does not charge until round close.
    """
    intent_params = {
        "amount": int(amount * 100),  # paise
        "currency": "inr",
        "capture_method": "manual",
        "payment_method_types": ["card"],
        "receipt_email": investor_email,
        "description": f"Pledge for {company_name} on FounderHQ",
        "metadata": {
            "session_id": session_id,
            "pledge_id": pledge_id,
            "type": "fundraise_pledge",
        },
    }

    # If a Connect account is specified, set transfer destination
    if stripe_connect_account_id:
        intent_params["transfer_data"] = {
            "destination": stripe_connect_account_id,
        }

    intent = stripe.PaymentIntent.create(**intent_params)

    return {
        "payment_intent_id": intent.id,
        "client_secret": intent.client_secret,
        "simulated": False,
    }


async def capture_payment_intent(payment_intent_id: str) -> dict:
    """Capture a previously authorized PaymentIntent (charge the card)."""
    intent = stripe.PaymentIntent.capture(payment_intent_id)
    return {"id": intent.id, "status": intent.status, "simulated": False}


async def cancel_payment_intent(payment_intent_id: str) -> dict:
    """Cancel a PaymentIntent (release the hold on the card)."""
    intent = stripe.PaymentIntent.cancel(payment_intent_id)
    return {"id": intent.id, "status": intent.status, "simulated": False}


async def create_connect_transfer(
    amount: float,
    destination_account_id: str,
    session_id: str,
) -> dict:
    """
    Transfer captured funds to the venture's Stripe Connect account.
    This is legally important — funds go to the venture, not the platform.
    """
    transfer = stripe.Transfer.create(
        amount=int(amount * 100),
        currency="inr",
        destination=destination_account_id,
        metadata={
            "session_id": session_id,
            "type": "fundraise_disbursement",
        },
    )

    return {"transfer_id": transfer.id, "simulated": False}


def verify_webhook_signature(payload: bytes, sig_header: str) -> dict:
    """Verify Stripe webhook signature and return event object."""
    if not STRIPE_WEBHOOK_SECRET:
        raise ValueError("STRIPE_WEBHOOK_SECRET is not configured. Webhook verification is required in production.")

    event = stripe.Webhook.construct_event(
        payload, sig_header, STRIPE_WEBHOOK_SECRET
    )
    return event
