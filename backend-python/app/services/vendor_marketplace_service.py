from datetime import datetime, timedelta, timezone
import os
from typing import Any, Dict, List, Optional

import httpx
from sqlalchemy.orm import Session

from app.models.subscription import Subscription
from app.models.user import User
from app.models.vendor_marketplace import QuoteRequest, QuoteRequestTarget
from app.services.notification_service import send_notification

_ai_client: Optional[httpx.AsyncClient] = None


def _get_ai_client() -> httpx.AsyncClient:
    global _ai_client
    if _ai_client is None or _ai_client.is_closed:
        _ai_client = httpx.AsyncClient(
            limits=httpx.Limits(max_connections=16, max_keepalive_connections=8)
        )
    return _ai_client


def _ai_gateway_urls() -> List[str]:
    configured = os.getenv("AI_GATEWAY_URL", "http://127.0.0.1:8006").rstrip("/")
    urls: List[str] = []
    if "localhost" in configured:
        urls.append(configured.replace("localhost", "127.0.0.1"))
    urls.append(configured)
    if "ai-gateway" in configured:
        loopback = "http://127.0.0.1:8006"
        if loopback not in urls:
            urls.append(loopback)
    return urls


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def is_paid_user(user: User, db: Session) -> bool:
    """Return True if user has Pro/Scale entitlement (either user.is_pro or active paid Subscription)."""
    if bool(getattr(user, "is_pro", False)):
        return True
    try:
        sub = (
            db.query(Subscription)
            .filter(
                Subscription.user_id == str(user.id),
                Subscription.status == "active",
            )
            .first()
        )
        if sub and (sub.plan or "").lower() in ("pro", "scale"):
            return True
    except Exception:
        pass
    return False


async def _call_gateway_json(
    *,
    prompt: str,
    system_instruction: str,
    task_name: str,
    max_tokens: int = 700,
) -> Optional[Dict[str, Any]]:
    payload = {
        "prompt": prompt,
        "system_instruction": system_instruction,
        "task_name": task_name,
        "temperature": 0.25,
        "max_tokens": max_tokens,
        "use_cache": False,
    }
    client = _get_ai_client()
    for base in _ai_gateway_urls():
        try:
            resp = await client.post(f"{base}/api/v1/gateway/generate-json", json=payload, timeout=35.0)
            if resp.status_code == 200:
                data = resp.json()
                parsed = data.get("parsed_json")
                if isinstance(parsed, dict):
                    return parsed
        except Exception:
            continue
    return None


async def generate_ai_scope(requirement_text: str, title: Optional[str] = None) -> Dict[str, Any]:
    """Turn free-text requirement into structured items, deliverables, and constraints."""
    cleaned = requirement_text.strip()
    sys_inst = (
        "You are a procurement specialist helping a startup founder turn an informal service need into a crisp vendor RFQ.\n"
        "Respond strictly in JSON matching:\n"
        "{\n"
        '  "suggested_title": "Concise 5-8 word RFQ title",\n'
        '  "items": ["Scope item 1", "Scope item 2"],\n'
        '  "deliverables": ["Tangible deliverable 1", "Tangible deliverable 2"],\n'
        '  "constraints": ["Timeline/compliance/handoff constraint 1"]\n'
        "}"
    )
    prompt = f"Title hint: {title or 'N/A'}\nRequirement:\n{cleaned}"
    parsed = await _call_gateway_json(
        prompt=prompt,
        system_instruction=sys_inst,
        task_name="vendor_ai_scope",
        max_tokens=500,
    )
    if parsed:
        items = [str(x).strip() for x in (parsed.get("items") or []) if str(x).strip()]
        deliverables = [str(x).strip() for x in (parsed.get("deliverables") or []) if str(x).strip()]
        constraints = [str(x).strip() for x in (parsed.get("constraints") or []) if str(x).strip()]
        if items or deliverables:
            return {
                "ai_assisted": True,
                "suggested_title": str(parsed.get("suggested_title") or title or "Service Scope Request").strip(),
                "items": items[:8],
                "deliverables": deliverables[:8],
                "constraints": constraints[:6],
            }

    # Deterministic structured fallback if AI Gateway is offline
    sentences = [s.strip() for s in cleaned.replace("\n", ". ").split(".") if s.strip()]
    return {
        "ai_assisted": True,
        "suggested_title": (title or (sentences[0][:64] if sentences else "Vendor Service Requirement")).strip(),
        "items": sentences[:4] if sentences else [cleaned[:160]],
        "deliverables": [
            "Itemized milestone schedule with clear acceptance criteria",
            "Final handover documentation / filings / source files",
        ],
        "constraints": [
            "Specify GST / tax applicability explicitly",
            "Include revision rounds and post-delivery support window",
        ],
    }


async def generate_ai_comparison_summary(
    *,
    req_title: str,
    requirement_description: str,
    structured_scope: Optional[Dict[str, Any]],
    quotes: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Compare submitted vendor quotes against buyer requirement, flagging missing scope, hidden costs, and payment risks."""
    quote_lines = []
    for q in quotes:
        quote_lines.append(
            f"- Quote ID {q['id']} | Vendor: {q['vendor_name']} | Price: {q['currency']} {q['total_price']} "
            f"(Tax included: {q['tax_included']}) | Delivery: {q['delivery_days']} days | "
            f"Payment terms: {q['payment_terms'] or 'Not specified'} | "
            f"Inclusions: {', '.join(q.get('inclusions') or []) or 'None listed'} | "
            f"Exclusions: {', '.join(q.get('exclusions') or []) or 'None listed'} | "
            f"Notes: {q.get('notes') or 'None'}"
        )

    scope_str = ""
    if structured_scope:
        scope_str = (
            f"\nExpected items: {', '.join(structured_scope.get('items') or [])}"
            f"\nExpected deliverables: {', '.join(structured_scope.get('deliverables') or [])}"
            f"\nConstraints: {', '.join(structured_scope.get('constraints') or [])}"
        )

    sys_inst = (
        "You are an impartial procurement advisor reviewing vendor quotes for a startup founder.\n"
        "Compare quotes strictly against the requirement. Identify:\n"
        "1. Missing scope compared to the requirement\n"
        "2. Hidden or extra costs (taxes excluded, out-of-scope exclusions, add-ons)\n"
        "3. Risky payment terms (e.g., 100% upfront, non-refundable advances, no milestone tie-in)\n"
        "Return strict JSON:\n"
        "{\n"
        '  "overview": "2-3 sentence executive comparison",\n'
        '  "missing_scope_flags": [{"vendor_name": "...", "issue": "..."}],\n'
        '  "hidden_cost_flags": [{"vendor_name": "...", "issue": "..."}],\n'
        '  "payment_risk_flags": [{"vendor_name": "...", "issue": "..."}],\n'
        '  "recommended_clarifications": ["Question 1 to ask before accepting"]\n'
        "}"
    )
    prompt = (
        f"Requirement Title: {req_title}\n"
        f"Requirement Description: {requirement_description}{scope_str}\n\n"
        "Submitted Quotes:\n" + "\n".join(quote_lines)
    )

    parsed = await _call_gateway_json(
        prompt=prompt,
        system_instruction=sys_inst,
        task_name="vendor_ai_comparison",
        max_tokens=800,
    )
    if parsed and parsed.get("overview"):
        return {
            "label": "AI Guidance — Advisory Only",
            "overview": str(parsed.get("overview") or ""),
            "missing_scope_flags": parsed.get("missing_scope_flags") or [],
            "hidden_cost_flags": parsed.get("hidden_cost_flags") or [],
            "payment_risk_flags": parsed.get("payment_risk_flags") or [],
            "recommended_clarifications": parsed.get("recommended_clarifications") or [],
        }

    # Deterministic rule-based fallback if AI Gateway is offline
    hidden_costs = []
    payment_risks = []
    missing_scope = []
    for q in quotes:
        vname = q["vendor_name"]
        if not q.get("tax_included"):
            hidden_costs.append({"vendor_name": vname, "issue": "Taxes (e.g. 18% GST) are excluded from the quoted total."})
        if q.get("exclusions"):
            hidden_costs.append({"vendor_name": vname, "issue": f"Listed exclusions may incur extra charges: {', '.join(q['exclusions'][:3])}."})
        terms_low = (q.get("payment_terms") or "").lower()
        if "100%" in terms_low and ("upfront" in terms_low or "advance" in terms_low):
            payment_risks.append({"vendor_name": vname, "issue": f"High risk: '{q['payment_terms']}' demands full payment upfront before delivery."})
        elif not terms_low:
            payment_risks.append({"vendor_name": vname, "issue": "Payment schedule is unspecified; confirm milestone split before accepting."})
        if not (q.get("inclusions") or []):
            missing_scope.append({"vendor_name": vname, "issue": "No explicit inclusions listed; confirm all required deliverables are covered."})

    return {
        "label": "AI Guidance — Advisory Only",
        "overview": f"Reviewed {len(quotes)} submitted quote(s) for '{req_title}'. Verify tax treatment, exclusions, and milestone-linked payment terms before accepting.",
        "missing_scope_flags": missing_scope,
        "hidden_cost_flags": hidden_costs,
        "payment_risk_flags": payment_risks,
        "recommended_clarifications": [
            "Confirm GST / statutory fee treatment on the final invoice.",
            "Tie final payment tranche to documented deliverable sign-off.",
        ],
    }


async def run_vendor_quote_lifecycle_sweep(db: Session, now: Optional[datetime] = None) -> Dict[str, int]:
    """
    1. Send 48-hour pre-expiry reminders to vendors who have not yet quoted (`sent` / `viewed`).
    2. Mark requests & unquoted targets past `expires_at` as `expired` and notify both parties.
    """
    current_time = _ensure_utc(now) or _utcnow()
    reminder_horizon = current_time + timedelta(hours=48)

    reminders_sent = 0
    expired_targets = 0
    expired_requests = 0

    open_targets = (
        db.query(QuoteRequestTarget)
        .filter(QuoteRequestTarget.status.in_(["sent", "viewed"]))
        .all()
    )

    req_cache: Dict[str, QuoteRequest] = {}
    for target in open_targets:
        req = req_cache.get(target.request_id)
        if req is None:
            req = db.query(QuoteRequest).filter(QuoteRequest.id == target.request_id).first()
            if req:
                req_cache[target.request_id] = req
        if not req:
            continue

        exp = _ensure_utc(target.expires_at)
        if exp and exp <= current_time:
            target.status = "expired"
            target.expiry_notified_at = current_time
            target.updated_at = current_time
            expired_targets += 1

            if target.vendor_owner_user_id:
                try:
                    await send_notification(
                        user_id=target.vendor_owner_user_id,
                        title=f"Quote Request Expired: {req.title}",
                        content=f"The quote request '{req.title}' expired without a submitted quote.",
                        notification_type="vendor_rfq_expired",
                        link="/vendors/dashboard",
                    )
                except Exception:
                    pass
        elif exp and exp <= reminder_horizon and target.reminder_48h_sent_at is None:
            target.reminder_48h_sent_at = current_time
            target.updated_at = current_time
            reminders_sent += 1

            if target.vendor_owner_user_id:
                try:
                    await send_notification(
                        user_id=target.vendor_owner_user_id,
                        title=f"48h Reminder: Quote Needed for {req.title}",
                        content=f"Less than 48 hours left to submit your quote for '{req.title}'.",
                        notification_type="vendor_rfq_reminder",
                        link="/vendors/dashboard",
                    )
                except Exception:
                    pass

    # Mark open QuoteRequests expired if past expires_at and no accepted quote
    open_reqs = (
        db.query(QuoteRequest)
        .filter(QuoteRequest.status == "open", QuoteRequest.expires_at <= current_time)
        .all()
    )
    for req in open_reqs:
        req.status = "expired"
        req.updated_at = current_time
        expired_requests += 1
        try:
            await send_notification(
                user_id=req.buyer_user_id,
                title=f"Quote Request Expired: {req.title}",
                content=f"Your 7-day quote window for '{req.title}' has closed. Review any received quotes or send a new request.",
                notification_type="vendor_rfq_expired",
                link=f"/vendors/requests/{req.id}",
            )
        except Exception:
            pass

    if reminders_sent or expired_targets or expired_requests:
        db.commit()

    return {
        "reminders_sent": reminders_sent,
        "expired_targets": expired_targets,
        "expired_requests": expired_requests,
    }
