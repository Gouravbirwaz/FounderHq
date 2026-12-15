"""
FounderHQ Fundraising Microservice (Port 8007)
Isolated service owning Campaigns, Deal Rooms, Live Fundraise Sessions,
SAFE Agreements, Investor Updates, and Fundraising Lifecycle Schedulers.
"""
import asyncio
import os
import sys
from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from pathlib import Path

import httpx
from fastapi import FastAPI, WebSocket
from fastapi.middleware.cors import CORSMiddleware

# Allow importing shared domain models/services when run standalone
_ROOT_DIR = Path(__file__).resolve().parents[1]
_BACKEND_DIR = _ROOT_DIR / "backend-python"
for _p in (str(_ROOT_DIR), str(_BACKEND_DIR)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from app.env_loader import load_project_env

load_project_env(str(_BACKEND_DIR / "main.py"))

from app.database import init_db
from app.api.v1 import funding, fundraise, safe, investor_updates
from app.services.deal_room_ws import deal_room_ws_endpoint

FUNDRAISE_WS_URL = os.getenv("FUNDRAISE_WS_URL", "http://127.0.0.1:5002").rstrip("/")


async def check_session_go_live():
    """Background task: set sessions to 'live' when their scheduled_at time arrives."""
    from app.models.fundraise_session import FundraiseSession

    print("[FundraisingService] STARTED FUNDRAISE SESSION GO-LIVE TASK")
    while True:
        try:
            now = datetime.utcnow()
            scheduled_sessions = await FundraiseSession.find(
                FundraiseSession.status == "scheduled",
                FundraiseSession.scheduled_at <= now,
            ).to_list()

            for session in scheduled_sessions:
                session.status = "live"
                await session.save()
                print(f"[FundraisingService] Session {session.id} ({session.company_name}) is now LIVE!")
                try:
                    async with httpx.AsyncClient() as client:
                        await client.post(
                            f"{FUNDRAISE_WS_URL}/emit",
                            json={
                                "event": "session-status",
                                "room": f"session:{session.id}",
                                "data": {"status": "live"},
                            },
                            timeout=5.0,
                        )
                except Exception as e:
                    print(f"[FundraisingService] WS emit failed: {e}")
        except Exception as e:
            print(f"[FundraisingService] Error in session go-live check: {e}")
        await asyncio.sleep(30)


async def check_session_auto_close():
    """Background task: auto-close sessions when their scheduled_end_at time passes."""
    from app.models.fundraise_session import FundraiseSession
    from app.api.v1.fundraise import close_session_internal

    print("[FundraisingService] STARTED FUNDRAISE SESSION AUTO-CLOSE TASK")
    while True:
        try:
            now = datetime.utcnow()
            live_sessions = await FundraiseSession.find(
                FundraiseSession.status == "live",
                FundraiseSession.scheduled_end_at <= now,
            ).to_list()
            for session in live_sessions:
                await close_session_internal(str(session.id))
        except Exception as e:
            print(f"[FundraisingService] Error in session auto-close check: {e}")
        await asyncio.sleep(30)


async def check_session_reminders():
    """Background task: send 24h reminder to session watchers."""
    from app.models.fundraise_session import FundraiseSession
    from app.models.session_watcher import SessionWatcher
    from app.models.user import User
    from app.services.notification_service import send_notification
    from app.services.email_service import send_fundraise_session_reminder_email

    print("[FundraisingService] STARTED FUNDRAISE SESSION REMINDERS TASK")
    while True:
        try:
            now = datetime.utcnow()
            tomorrow = now + timedelta(hours=24)
            upcoming_sessions = await FundraiseSession.find(
                FundraiseSession.status == "scheduled",
                FundraiseSession.scheduled_at <= tomorrow,
                FundraiseSession.scheduled_at > now,
            ).to_list()

            for session in upcoming_sessions:
                watchers = await SessionWatcher.find(
                    SessionWatcher.session_id == str(session.id),
                    SessionWatcher.notified_24h == False,
                ).to_list()
                for w in watchers:
                    watcher_user = await User.get(w.user_id)
                    if watcher_user:
                        asyncio.create_task(
                            send_notification(
                                user_id=w.user_id,
                                title=f"{session.company_name} goes live tomorrow!",
                                content=f"The fundraising session for {session.company_name} starts at {session.scheduled_at.strftime('%I:%M %p UTC')}.",
                                notification_type="fundraise_session",
                                link=f"/fundraise/sessions/{session.id}",
                                email_func=send_fundraise_session_reminder_email,
                                email_kwargs={
                                    "email": watcher_user.email,
                                    "name": watcher_user.name,
                                    "company_name": session.company_name,
                                    "scheduled_at": session.scheduled_at.strftime("%B %d, %Y at %I:%M %p UTC"),
                                    "session_id": str(session.id),
                                },
                            )
                        )
                    w.notified_24h = True
                    await w.save()
        except Exception as e:
            print(f"[FundraisingService] Error in session reminders check: {e}")
        await asyncio.sleep(300)


async def check_campaign_deadlines():
    """Background task: expire overdue soft reservations and settle/close time-boxed campaigns."""
    from app.models.campaign import Campaign
    from app.models.allocation import RoundAllocation
    from app.api.v1.funding import finalize_campaign_outcome, _naive_utc, _invalidate_funding_cache
    from app.services.deal_room_ws import broadcast_deal_room_event
    from app.services.notification_service import send_notification

    print("[FundraisingService] STARTED CAMPAIGN AUTO-SETTLEMENT TASK")
    while True:
        try:
            now = datetime.utcnow()
            stale_holds = await RoundAllocation.find(
                RoundAllocation.status == "soft_commitment",
                RoundAllocation.locked_until != None,
                RoundAllocation.locked_until <= now,
            ).to_list()
            for hold in stale_holds:
                hold.status = "cancelled"
                hold.notes = ((hold.notes or "") + " | Auto-expired after reservation hold timeout").strip(" |")
                hold.updated_at = now
                await hold.save()
                await _invalidate_funding_cache()
                await broadcast_deal_room_event(
                    hold.campaign_id,
                    "allocation_cancelled",
                    {"allocation_id": str(hold.id), "amount": hold.amount, "reason": "hold_expired"},
                )
                if hold.investor_id:
                    await send_notification(
                        user_id=str(hold.investor_id),
                        title="Allocation Hold Expired",
                        content=f"Your ₹{hold.amount:,.0f} reservation hold expired and returned to the pool.",
                        notification_type="funding_round",
                        link=f"/funding/{hold.campaign_id}/deal-room",
                    )

            active_campaigns = await Campaign.find(Campaign.status == "active").to_list()
            for camp in active_campaigns:
                closing_dt = _naive_utc(camp.closing_date or camp.deadline)
                if closing_dt and now >= closing_dt:
                    await finalize_campaign_outcome(str(camp.id), actor_user=None, force=False)
        except Exception as e:
            print(f"[FundraisingService] Error in campaign deadline check: {e}")
        await asyncio.sleep(30)


async def check_campaign_closing_reminders():
    """Background task: notify participants 24h before campaign deadline."""
    from app.models.campaign import Campaign
    from app.api.v1.funding import _naive_utc, _notify_campaign_participants

    print("[FundraisingService] STARTED CAMPAIGN 24H REMINDER TASK")
    while True:
        try:
            now = datetime.utcnow()
            horizon = now + timedelta(hours=24)
            active_campaigns = await Campaign.find(
                Campaign.status == "active",
                Campaign.notified_24h_closing == False,
            ).to_list()
            for camp in active_campaigns:
                closing_dt = _naive_utc(camp.closing_date or camp.deadline)
                if closing_dt and now < closing_dt <= horizon:
                    camp.notified_24h_closing = True
                    await camp.save()
                    await _notify_campaign_participants(
                        camp,
                        title=f"Closing in <24h · {camp.company_name or camp.title}",
                        content=(
                            f"Fundraising window closes on {closing_dt.strftime('%d %b %Y %H:%M UTC')}. "
                            f"Settled: ₹{camp.amount_raised:,.0f} / Goal ₹{camp.funding_goal:,.0f}."
                        ),
                        notification_type="funding_round",
                        include_owner=True,
                        notify_admin=True,
                    )
        except Exception as e:
            print(f"[FundraisingService] Error in campaign closing reminders: {e}")
        await asyncio.sleep(300)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db(seed_users=False)
    tasks = [
        asyncio.create_task(check_session_go_live()),
        asyncio.create_task(check_session_reminders()),
        asyncio.create_task(check_session_auto_close()),
        asyncio.create_task(check_campaign_deadlines()),
        asyncio.create_task(check_campaign_closing_reminders()),
    ]
    yield
    for t in tasks:
        t.cancel()


app = FastAPI(
    title="FounderHQ Fundraising Service",
    description="Dedicated microservice for Fundraising Campaigns, Deal Rooms, SAFE Agreements & Investor Updates.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex="https?://.*",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

for prefix in ["/server/api/v1", "/api/v1"]:
    app.include_router(funding.router, prefix=prefix)
    app.include_router(fundraise.router, prefix=prefix)
    app.include_router(safe.router, prefix=prefix)
    app.include_router(investor_updates.router, prefix=prefix)


@app.websocket("/ws/deal-room/{campaign_id}")
@app.websocket("/server/ws/deal-room/{campaign_id}")
async def websocket_deal_room(websocket: WebSocket, campaign_id: str):
    await deal_room_ws_endpoint(websocket, campaign_id)


@app.get("/health")
@app.get("/healthz")
async def health_check():
    return {
        "status": "healthy",
        "service": "fundraising-service",
        "timestamp": datetime.utcnow().isoformat(),
    }
