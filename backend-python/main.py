import os
from app.env_loader import load_project_env

# Load env variables from backend-python/.env and repo root .env
load_project_env(__file__)

from datetime import datetime, timedelta
from fastapi import FastAPI, WebSocket
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

from app.database import init_db
from app.api.v1 import auth, market, poc, jobs, funding, community, schedule, huddle, prospects, fundraise, griller, billing, vault, cold_email, safe, investor_updates, notifications, rnd, dashboard, league, companies, admin
from app.sockets.market_socket import market_ws_endpoint
from app.services.deal_room_ws import deal_room_ws_endpoint
from app.services.news_scraper import scrape_and_store
from app.services.market_service import poll_market_data
import asyncio

async def check_huddle_reminders():
    from app.models.huddle_booking import HuddleBooking
    from app.models.user import User
    from app.models.notification import Notification
    from app.services.email_service import send_huddle_reminder_email
    from datetime import datetime
    
    print("[Huddle] STARTED HUDDLE REMINDERS BACKGROUND TASK")
    while True:
        try:
            now = datetime.utcnow()
            # Find confirmed/paid bookings starting in <= 30 minutes (1800 seconds) and not yet notified
            bookings = await HuddleBooking.find(
                {"status": {"$in": ["confirmed", "paid"]}, "notification_sent": False}
            ).to_list()
            
            for b in bookings:
                diff_seconds = (b.proposed_time - now).total_seconds()
                # 30 minutes = 1800 seconds. Trigger if it's less than 30 minutes away
                if 0 <= diff_seconds <= 1800:
                    b.notification_sent = True
                    await b.save()
                    
                    # Create database notifications and send FCM notifications
                    from app.services.fcm_service import send_fcm_notification
                    try:
                        await send_fcm_notification(
                            user_id=b.requester_id,
                            title="Huddle starting in 30 mins",
                            body=f"Your call with {b.recipient_name} starts in 30 minutes."
                        )
                    except Exception as e:
                        print(f"Error sending FCM reminder to requester: {e}")
                        
                    try:
                        await send_fcm_notification(
                            user_id=b.recipient_id,
                            title="Huddle starting in 30 mins",
                            body=f"Your call with {b.requester_name} starts in 30 minutes."
                        )
                    except Exception as e:
                        print(f"Error sending FCM reminder to recipient: {e}")
                    
                    # Send reminder emails
                    user_a = await User.get(b.requester_id)
                    user_b = await User.get(b.recipient_id)
                    time_str = b.proposed_time.strftime("%d-%m-%Y %I:%M %p UTC")
                    import os
                    base_url = os.getenv("BASE_URL", "http://localhost:3000").rstrip("/")
                    link = f"{base_url}/huddle/{b.meeting_code}"
                    
                    if user_a:
                        try:
                            await send_huddle_reminder_email(user_a.email, user_a.name, b.recipient_name, time_str, link)
                        except Exception as e:
                            print(f"Error emailing reminder to requester: {e}")
                    if user_b:
                        try:
                            await send_huddle_reminder_email(user_b.email, user_b.name, b.requester_name, time_str, link)
                        except Exception as e:
                            print(f"Error emailing reminder to recipient: {e}")
                            
                    print(f"[Huddle] Sent 30-minute reminder for booking {b.id} ({b.requester_name} & {b.recipient_name})")
                    
        except Exception as e:
            print(f"Error checking huddle reminders: {e}")
            
        await asyncio.sleep(10) # check frequently

@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    # Spawn the background market data poller
    asyncio.create_task(poll_market_data())
    # Spawn the huddle reminders background task
    asyncio.create_task(check_huddle_reminders())
    # Spawn fundraise session background tasks
    asyncio.create_task(check_session_go_live())
    asyncio.create_task(check_session_reminders())
    asyncio.create_task(check_session_auto_close())
    asyncio.create_task(check_campaign_deadlines())
    asyncio.create_task(check_campaign_closing_reminders())
    # Kick off initial news scrape on startup (non-blocking)
    try:
        await scrape_and_store()
    except Exception:
        pass
    yield


app = FastAPI(
    title="FounderHQ API",
    description="Cyber-professional command center for the Indian startup ecosystem.",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS configuration
is_prod = os.getenv("ENVIRONMENT") == "production"
allowed_origins_str = os.getenv("ALLOWED_ORIGINS", "https://unengaged-slatier-anibal.ngrok-free.dev,http://localhost:3000,http://127.0.0.1:3000,http://localhost:3001,http://127.0.0.1:3001,https://founder-hq.vercel.app")
allowed_origins = [origin.strip() for origin in allowed_origins_str.split(",") if origin.strip()]

from app.middleware import RateLimitMiddleware, SecurityHeadersMiddleware
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(RateLimitMiddleware, max_requests=100, window_seconds=60)

# CORSMiddleware must be added last so that it remains the outermost layer.
# In development, we use allow_origin_regex to dynamically match and echo any origin,
# which is required by browsers when allow_credentials=True (wildcard '*' is forbidden).
# In production, we restrict to the defined allowed origins for security.
if is_prod:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
else:
    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex="https?://.*",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError

@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request, exc):
    print(f"Validation error for {request.url}: {exc.errors()}")
    return JSONResponse(
        status_code=422,
        content={"detail": exc.errors(), "body": str(exc.body)},
    )

# REST Routers (Registered under both prefixes for seamless dev, staging, and ingress routing)
for prefix in ["/server/api/v1", "/api/v1"]:
    app.include_router(auth.router, prefix=prefix)
    app.include_router(market.router, prefix=prefix)
    app.include_router(poc.router, prefix=prefix)
    app.include_router(jobs.router, prefix=prefix)
    app.include_router(funding.router, prefix=prefix)
    app.include_router(community.router, prefix=prefix)
    app.include_router(schedule.router, prefix=prefix)
    app.include_router(huddle.router, prefix=prefix)
    app.include_router(prospects.router, prefix=prefix)
    app.include_router(fundraise.router, prefix=prefix)
    app.include_router(griller.router, prefix=prefix)
    app.include_router(billing.router, prefix=prefix)
    app.include_router(vault.router, prefix=prefix)
    app.include_router(cold_email.router, prefix=prefix)
    app.include_router(safe.router, prefix=prefix)
    app.include_router(investor_updates.router, prefix=prefix)
    app.include_router(notifications.router, prefix=prefix)
    app.include_router(rnd.router, prefix=prefix)
    app.include_router(dashboard.router, prefix=prefix)
    app.include_router(companies.router, prefix=prefix)
    app.include_router(league.router, prefix=prefix)
    app.include_router(admin.router, prefix=prefix)
    app.include_router(huddle.router, prefix=prefix + "/vault")

# Huddle Service Proxy Routing (Resolves 404s when frontend requests huddle API directly via port 8000)
import httpx
from fastapi import Request, Response

HUDDLE_SERVICE_URL = os.getenv("HUDDLE_SERVICE_URL", "http://huddle-backend-service:5001")
FUNDRAISE_WS_URL = os.getenv("FUNDRAISE_WS_URL", "http://localhost:5002")

@app.api_route("/messages/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
async def proxy_messages(path: str, request: Request):
    url = f"{HUDDLE_SERVICE_URL}/messages/{path}"
    body = await request.body()
    headers = dict(request.headers)
    headers.pop("host", None)
    
    async with httpx.AsyncClient() as client:
        try:
            res = await client.request(
                method=request.method,
                url=url,
                headers=headers,
                params=request.query_params,
                content=body,
                timeout=15.0
            )
            return Response(
                content=res.content,
                status_code=res.status_code,
                headers=dict(res.headers)
            )
        except Exception as e:
            print(f"Huddle proxy error: {e}")
            return JSONResponse(
                status_code=502,
                content={"detail": f"Huddle service unreachable: {str(e)}"}
            )

@app.api_route("/rooms/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
async def proxy_rooms(path: str, request: Request):
    url = f"{HUDDLE_SERVICE_URL}/rooms/{path}"
    body = await request.body()
    headers = dict(request.headers)
    headers.pop("host", None)
    
    async with httpx.AsyncClient() as client:
        try:
            res = await client.request(
                method=request.method,
                url=url,
                headers=headers,
                params=request.query_params,
                content=body,
                timeout=15.0
            )
            return Response(
                content=res.content,
                status_code=res.status_code,
                headers=dict(res.headers)
            )
        except Exception as e:
            print(f"Huddle rooms proxy error: {e}")
            return JSONResponse(
                status_code=502,
                content={"detail": f"Huddle service unreachable: {str(e)}"}
            )

# Fundraise WS proxy
@app.api_route("/fundraise-ws/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
async def proxy_fundraise_ws(path: str, request: Request):
    url = f"{FUNDRAISE_WS_URL}/{path}"
    body = await request.body()
    headers = dict(request.headers)
    headers.pop("host", None)
    
    async with httpx.AsyncClient() as client:
        try:
            res = await client.request(
                method=request.method,
                url=url,
                headers=headers,
                params=request.query_params,
                content=body,
                timeout=15.0
            )
            return Response(
                content=res.content,
                status_code=res.status_code,
                headers=dict(res.headers)
            )
        except Exception as e:
            print(f"Fundraise WS proxy error: {e}")
            return JSONResponse(
                status_code=502,
                content={"detail": f"Fundraise WS service unreachable: {str(e)}"}
            )

# HTTP socket.io proxy to Huddle Service
@app.api_route("/socket.io/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
async def proxy_socket_io_http(path: str, request: Request):
    url = f"{HUDDLE_SERVICE_URL}/socket.io/{path}"
    body = await request.body()
    headers = dict(request.headers)
    headers.pop("host", None)
    
    async with httpx.AsyncClient() as client:
        try:
            res = await client.request(
                method=request.method,
                url=url,
                headers=headers,
                params=request.query_params,
                content=body,
                timeout=15.0
            )
            return Response(
                content=res.content,
                status_code=res.status_code,
                headers=dict(res.headers)
            )
        except Exception as e:
            print(f"Socket.io HTTP proxy error: {e}")
            return JSONResponse(
                status_code=502,
                content={"detail": f"Huddle service unreachable: {str(e)}"}
            )

# WebSocket socket.io proxy to Huddle Service
@app.websocket("/socket.io/{path:path}")
async def proxy_socket_io_ws(websocket: WebSocket, path: str):
    import websockets
    target_ws_url = HUDDLE_SERVICE_URL.replace("http://", "ws://").replace("https://", "wss://") + f"/socket.io/{path}"
    query_string = str(websocket.query_params)
    if query_string:
        target_ws_url += f"?{query_string}"
        
    await websocket.accept()
    
    try:
        async with websockets.connect(target_ws_url) as target_ws:
            async def forward_to_client():
                try:
                    while True:
                        msg = await target_ws.recv()
                        if isinstance(msg, bytes):
                            await websocket.send_bytes(msg)
                        else:
                            await websocket.send_text(msg)
                except Exception:
                    pass
                    
            async def forward_to_target():
                try:
                    while True:
                        data = await websocket.receive()
                        if "text" in data:
                            await target_ws.send(data["text"])
                        elif "bytes" in data:
                            await target_ws.send(data["bytes"])
                except Exception:
                    pass
                    
            await asyncio.gather(forward_to_client(), forward_to_target())
    except Exception as e:
        print(f"Socket.io WS proxy error: {e}")
    finally:
        try:
            await websocket.close()
        except Exception:
            pass

# WebSocket socket.io proxy to Fundraise WS Service
@app.websocket("/fundraise-ws/socket.io/{path:path}")
async def proxy_fundraise_ws_socket_io_ws(websocket: WebSocket, path: str):
    import websockets
    target_ws_url = FUNDRAISE_WS_URL.replace("http://", "ws://").replace("https://", "wss://") + f"/socket.io/{path}"
    query_string = str(websocket.query_params)
    if query_string:
        target_ws_url += f"?{query_string}"
        
    await websocket.accept()
    
    try:
        async with websockets.connect(target_ws_url) as target_ws:
            async def forward_to_client():
                try:
                    while True:
                        msg = await target_ws.recv()
                        if isinstance(msg, bytes):
                            await websocket.send_bytes(msg)
                        else:
                            await websocket.send_text(msg)
                except Exception:
                    pass
                    
            async def forward_to_target():
                try:
                    while True:
                        data = await websocket.receive()
                        if "text" in data:
                            await target_ws.send(data["text"])
                        elif "bytes" in data:
                            await target_ws.send(data["bytes"])
                except Exception:
                    pass
                    
            await asyncio.gather(forward_to_client(), forward_to_target())
    except Exception as e:
        print(f"Fundraise WS socket.io WS proxy error: {e}")
    finally:
        try:
            await websocket.close()
        except Exception:
            pass

# Static files for uploads
os.makedirs("uploads", exist_ok=True)
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")


# WebSocket
@app.websocket("/ws/market")
@app.websocket("/server/ws/market")
async def websocket_market(websocket: WebSocket):
    await market_ws_endpoint(websocket)


@app.websocket("/ws/deal-room/{campaign_id}")
@app.websocket("/server/ws/deal-room/{campaign_id}")
async def websocket_deal_room(websocket: WebSocket, campaign_id: str):
    await deal_room_ws_endpoint(websocket, campaign_id)


@app.get("/")
async def root():
    return {"message": "FounderHQ API is live 🚀", "docs": "/docs"}


@app.get("/health")
@app.get("/healthz")
async def health_check():
    db_status = "unhealthy"
    try:
        # Check connection implicitly by doing a simple count or ping
        from app.models.user import User
        await User.find().count()
        db_status = "healthy"
    except Exception as e:
        db_status = f"error: {str(e)}"
    
    return {
        "status": "healthy" if db_status == "healthy" else "unhealthy",
        "database": db_status,
        "timestamp": datetime.utcnow().isoformat()
    }


# ──────────────────────────────────────────────────────────────────────────────
# Fundraise Background Tasks
# ──────────────────────────────────────────────────────────────────────────────

async def check_session_go_live():
    """Background task: set sessions to 'live' when their scheduled_at time arrives."""
    from app.models.fundraise_session import FundraiseSession
    print("[Fundraise] STARTED FUNDRAISE SESSION GO-LIVE BACKGROUND TASK")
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
                print(f"[Fundraise] Session {session.id} ({session.company_name}) is now LIVE!")
                
                # Emit WS event
                try:
                    async with httpx.AsyncClient() as client:
                        await client.post(f"{FUNDRAISE_WS_URL}/emit", json={
                            "event": "session-status",
                            "room": f"session:{session.id}",
                            "data": {"status": "live"},
                        }, timeout=5.0)
                except Exception as e:
                    print(f"[Fundraise] WS emit failed: {e}")
        except Exception as e:
            print(f"Error in session go-live check: {e}")
        
        await asyncio.sleep(30)  # check every 30 seconds


async def check_session_auto_close():
    """Background task: auto-close sessions when their scheduled_end_at time passes."""
    from app.models.fundraise_session import FundraiseSession
    from app.api.v1.fundraise import close_session_internal
    print("[Fundraise] STARTED FUNDRAISE SESSION AUTO-CLOSE BACKGROUND TASK")
    while True:
        try:
            now = datetime.utcnow()
            live_sessions = await FundraiseSession.find(
                FundraiseSession.status == "live",
                FundraiseSession.scheduled_end_at <= now,
            ).to_list()
            
            for session in live_sessions:
                print(f"[Fundraise] Auto-closing session {session.id} ({session.company_name})")
                await close_session_internal(str(session.id))
        except Exception as e:
            print(f"Error in session auto-close check: {e}")
        
        await asyncio.sleep(30)


async def check_session_reminders():
    """Background task: send 24h reminder to session watchers."""
    from app.models.fundraise_session import FundraiseSession
    from app.models.session_watcher import SessionWatcher
    from app.services.notification_service import send_notification
    from app.services.email_service import send_fundraise_session_reminder_email
    print("[Fundraise] STARTED FUNDRAISE SESSION REMINDERS BACKGROUND TASK")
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
                    from app.models.user import User
                    watcher_user = await User.get(w.user_id)
                    if watcher_user:
                        asyncio.create_task(send_notification(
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
                        ))
                    
                    w.notified_24h = True
                    await w.save()
        except Exception as e:
            print(f"Error in session reminders check: {e}")
        
        await asyncio.sleep(300)  # check every 5 minutes


async def check_campaign_deadlines():
    """Background task: expire overdue soft reservations and settle/close time-boxed campaigns."""
    from app.models.campaign import Campaign
    from app.models.allocation import RoundAllocation
    from app.api.v1.funding import (
        finalize_campaign_outcome,
        _naive_utc,
        _invalidate_funding_cache,
    )
    from app.services.deal_room_ws import broadcast_deal_room_event
    from app.services.notification_service import send_notification

    print("[Funding] STARTED TIME-BOXED CAMPAIGN AUTO-SETTLEMENT TASK")
    while True:
        try:
            now = datetime.utcnow()
            # 1. Release expired unpaid soft commitments so quota returns to live pool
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

            # 2. Finalize any active time-boxed campaigns past closing_date / deadline
            active_campaigns = await Campaign.find(Campaign.status == "active").to_list()
            for camp in active_campaigns:
                closing_dt = _naive_utc(camp.closing_date or camp.deadline)
                if closing_dt and now >= closing_dt:
                    print(f"[Funding] Finalizing expired campaign {camp.id} ({camp.company_name or camp.title})")
                    await finalize_campaign_outcome(str(camp.id), actor_user=None, force=False)
        except Exception as e:
            print(f"Error in campaign deadline check: {e}")

        await asyncio.sleep(30)


async def check_campaign_closing_reminders():
    """Background task: notify founder & interested/NDA/investing participants 24h before deadline."""
    from app.models.campaign import Campaign
    from app.api.v1.funding import _naive_utc, _notify_campaign_participants

    print("[Funding] STARTED CAMPAIGN 24H CLOSING REMINDER TASK")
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
            print(f"Error in campaign closing reminders: {e}")

        await asyncio.sleep(300)
