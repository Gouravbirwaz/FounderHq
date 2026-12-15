"""
FounderHQ Dashboard Summary API
Provides aggregated entrepreneur-essential metrics in a single call:
  - Burn rate, MRR & runway (from latest InvestorUpdate or active Campaign financials)
  - Funding pipeline (campaigns, raised, investors)
  - SAFE Notes summary (pending signatures, executed capital)
  - Vault balance & DocSend deck views
  - Recent notifications
  - Upcoming huddle calls
  - Community & prospect counts
"""

from datetime import datetime
from typing import Dict, Any
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.models.user import User
from app.auth import get_current_user
from app.database import get_read_sql_db

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/summary")
async def get_dashboard_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_read_sql_db),
):
    """
    Single endpoint returning entrepreneur-essential dashboard data.
    Aggregates across investor updates, funding, SAFE agreements, vault/DocSend,
    notifications, huddle bookings, leads, and community posts.
    """
    user_id = str(current_user.id)
    result: Dict[str, Any] = {}

    # ── 1. Burn Rate & Runway (latest InvestorUpdate, fallback Campaign.financials) ──
    try:
        from app.models.investor_update import InvestorUpdate

        latest_update = await InvestorUpdate.find(
            InvestorUpdate.founder_id == user_id
        ).sort("-created_at").first_or_none()

        if latest_update:
            result["burn_runway"] = {
                "mrr": getattr(latest_update, "mrr", 0.0) or 0.0,
                "cash_in_bank": getattr(latest_update, "cash_in_bank", 0.0) or 0.0,
                "net_burn_rate": getattr(latest_update, "net_burn_rate", 0.0) or 0.0,
                "runway_months": getattr(latest_update, "runway_months", 0.0) or 0.0,
                "mom_growth_percent": getattr(latest_update, "mom_growth_percent", None),
                "month_year": getattr(latest_update, "month_year", ""),
                "highlights": (getattr(latest_update, "highlights", []) or [])[:3],
                "source": "investor_update",
            }
        else:
            result["burn_runway"] = None
    except Exception:
        result["burn_runway"] = None

    # ── 2. Funding Pipeline ──────────────────────────────────────────────
    try:
        from app.models.campaign import Campaign
        from app.models.allocation import RoundAllocation

        my_campaigns = await Campaign.find(
            Campaign.owner_id == user_id
        ).to_list()

        active_campaign = next((c for c in my_campaigns if c.status == "active"), None)
        total_raised_all = sum(c.amount_raised for c in my_campaigns)
        total_investors = 0
        if my_campaigns:
            campaign_ids = [str(c.id) for c in my_campaigns]
            allocations = await RoundAllocation.find(
                {"campaign_id": {"$in": campaign_ids}, "status": {"$ne": "cancelled"}}
            ).to_list()
            total_investors = len({a.investor_id for a in allocations})

        # Fallback burn/runway from active/latest campaign financials if no InvestorUpdate exists
        if result["burn_runway"] is None and my_campaigns:
            fin_camp = active_campaign or my_campaigns[0]
            fin = getattr(fin_camp, "financials", None) or {}
            if fin and any(fin.get(k) for k in ("mrr", "burn_rate", "runway_months")):
                result["burn_runway"] = {
                    "mrr": float(fin.get("mrr") or 0.0),
                    "cash_in_bank": float(current_user.cash_balance or 0.0),
                    "net_burn_rate": float(fin.get("burn_rate") or 0.0),
                    "runway_months": float(fin.get("runway_months") or 0.0),
                    "mom_growth_percent": fin.get("mom_growth_pct"),
                    "month_year": fin.get("fiscal_period") or "Campaign Snapshot",
                    "highlights": [],
                    "source": "campaign",
                }

        pipeline: Dict[str, Any] = {
            "total_campaigns": len(my_campaigns),
            "active_campaign": None,
            "total_raised_all_time": total_raised_all,
            "total_investors": total_investors,
        }
        if active_campaign:
            pct = (
                round((active_campaign.amount_raised / active_campaign.funding_goal) * 100, 1)
                if active_campaign.funding_goal
                else 0.0
            )
            pipeline["active_campaign"] = {
                "id": str(active_campaign.id),
                "title": active_campaign.title,
                "funding_goal": active_campaign.funding_goal,
                "amount_raised": active_campaign.amount_raised,
                "percent_funded": pct,
                "status": active_campaign.status,
                "sector": getattr(active_campaign, "sector", ""),
                "stage": getattr(active_campaign, "stage", ""),
                "deadline": str(getattr(active_campaign, "closing_date", "") or ""),
            }
        result["funding_pipeline"] = pipeline
    except Exception:
        result["funding_pipeline"] = None

    # ── 3. SAFE Agreements Summary ───────────────────────────────────────
    try:
        from app.models.safe_agreement import SafeAgreement

        safes = await SafeAgreement.find(
            SafeAgreement.founder_id == user_id
        ).to_list()

        pending_safes = [
            s for s in safes if s.status in ("draft", "pending_signature", "founder_signed")
        ]
        executed_safes = [s for s in safes if s.status == "executed"]

        result["safe_summary"] = {
            "total_count": len(safes),
            "pending_count": len(pending_safes),
            "executed_count": len(executed_safes),
            "executed_amount": sum(s.purchase_amount for s in executed_safes),
            "pending_amount": sum(s.purchase_amount for s in pending_safes),
        }
    except Exception:
        result["safe_summary"] = {
            "total_count": 0,
            "pending_count": 0,
            "executed_count": 0,
            "executed_amount": 0.0,
            "pending_amount": 0.0,
        }

    # ── 4. Vault Balance, Documents & DocSend Views ──────────────────────
    try:
        from app.models.vault_document import VaultDocument, DocSendSession

        docs_count = await VaultDocument.find(VaultDocument.user_id == user_id).count()
        deck_views = await DocSendSession.find(DocSendSession.owner_id == user_id).count()
        result["vault_balance"] = float(getattr(current_user, "cash_balance", 0.0) or 0.0)
        result["vault_stats"] = {
            "cash_balance": result["vault_balance"],
            "documents_count": docs_count,
            "deck_views": deck_views,
        }
    except Exception:
        bal = float(getattr(current_user, "cash_balance", 0.0) or 0.0)
        result["vault_balance"] = bal
        result["vault_stats"] = {
            "cash_balance": bal,
            "documents_count": 0,
            "deck_views": 0,
        }

    # ── 5. Recent Notifications ──────────────────────────────────────────
    try:
        from app.models.notification import Notification

        notifs = await Notification.find(
            Notification.user_id == user_id
        ).sort("-created_at").limit(5).to_list()

        unread_count = await Notification.find(
            {"user_id": user_id, "read": False}
        ).count()

        result["notifications"] = {
            "unread_count": unread_count,
            "recent": [
                {
                    "id": str(n.id),
                    "title": n.title,
                    "content": getattr(n, "content", ""),
                    "type": getattr(n, "type", "info"),
                    "read": getattr(n, "read", False),
                    "created_at": str(getattr(n, "created_at", "")),
                    "link": getattr(n, "link", None),
                }
                for n in notifs
            ],
        }
    except Exception:
        result["notifications"] = {"unread_count": 0, "recent": []}

    # ── 6. Upcoming Huddle Calls ─────────────────────────────────────────
    try:
        from app.models.huddle_booking import HuddleBooking

        now = datetime.utcnow()
        upcoming = await HuddleBooking.find(
            {
                "$or": [
                    {"requester_id": user_id},
                    {"recipient_id": user_id},
                ],
                "status": {"$in": ["accepted", "confirmed", "paid"]},
                "proposed_time": {"$gte": now},
            }
        ).sort("proposed_time").limit(3).to_list()

        result["upcoming_huddles"] = [
            {
                "id": str(h.id),
                "with_name": h.recipient_name if h.requester_id == user_id else h.requester_name,
                "proposed_time": h.proposed_time.isoformat() if h.proposed_time else "",
                "meeting_code": getattr(h, "meeting_code", "") or "",
                "status": h.status,
                "type": getattr(h, "type", "video"),
            }
            for h in upcoming
        ]
    except Exception:
        result["upcoming_huddles"] = []

    # ── 7. Community Activity Stats ──────────────────────────────────────
    try:
        from app.models.community import CommunityPost

        my_posts = await CommunityPost.find(
            CommunityPost.author_id == user_id
        ).to_list()

        total_posts = len(my_posts)
        total_likes = sum(len(getattr(p, "likes", []) or []) for p in my_posts)

        result["community_stats"] = {
            "total_posts": total_posts,
            "total_upvotes": total_likes,
        }
    except Exception:
        result["community_stats"] = {"total_posts": 0, "total_upvotes": 0}

    # ── 8. Saved Leads / Prospects Count (PostgreSQL Lead table) ─────────
    try:
        from app.models.lead import Lead

        leads_count = db.query(Lead).filter(Lead.user_id == user_id).count()
        result["prospect_pipeline"] = {
            "total_prospects": leads_count,
        }
    except Exception:
        result["prospect_pipeline"] = {"total_prospects": 0}

    # ── 9. Founder Readiness Flags ───────────────────────────────────────
    result["readiness"] = {
        "kyb_verified": bool(getattr(current_user, "kyb_verified", False)),
        "kyc_verified": bool(getattr(current_user, "kyc_verified", False)),
        "is_pro": bool(getattr(current_user, "is_pro", False)),
        "call_credits": float(getattr(current_user, "call_credits", 0.0) or 0.0),
    }

    return result
