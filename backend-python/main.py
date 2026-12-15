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
from app.api.v1 import auth, poc, jobs, community, schedule, huddle, prospects, griller, billing, vault, cold_email, notifications, rnd, dashboard, league, companies, admin, vendors, agent
import asyncio

async def check_huddle_reminders():
    from app.models.huddle_booking import HuddleBooking
    from app.models.user import User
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
                    
                    # Dispatch push reminders without persisting in-app DB notifications
                    from app.services.fcm_service import send_fcm_notification
                    try:
                        await send_fcm_notification(
                            user_id=b.requester_id,
                            title="Huddle starting in 30 mins",
                            body=f"Your call with {b.recipient_name} starts in 30 minutes.",
                            notification_type="huddle",
                            persist_in_app=False,
                        )
                    except Exception as e:
                        print(f"Error sending FCM reminder to requester: {e}")
                        
                    try:
                        await send_fcm_notification(
                            user_id=b.recipient_id,
                            title="Huddle starting in 30 mins",
                            body=f"Your call with {b.requester_name} starts in 30 minutes.",
                            notification_type="huddle",
                            persist_in_app=False,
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

async def check_vendor_quote_lifecycle():
    from app.database import SessionLocal
    from app.services.vendor_marketplace_service import run_vendor_quote_lifecycle_sweep

    print("[Vendors] STARTED QUOTE EXPIRY & 48H REMINDER BACKGROUND TASK")
    while True:
        db = SessionLocal()
        try:
            await run_vendor_quote_lifecycle_sweep(db)
        except Exception as e:
            print(f"[Vendors] Lifecycle sweep error: {e}")
        finally:
            db.close()
        await asyncio.sleep(300)

@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    # Core background tasks (Fundraising & Market schedulers run in dedicated microservices)
    asyncio.create_task(check_huddle_reminders())
    asyncio.create_task(check_vendor_quote_lifecycle())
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

# Core REST Routers (Fundraising & Market are decoupled into dedicated microservices)
for prefix in ["/server/api/v1", "/api/v1"]:
    app.include_router(auth.router, prefix=prefix)
    app.include_router(poc.router, prefix=prefix)
    app.include_router(jobs.router, prefix=prefix)
    app.include_router(community.router, prefix=prefix)
    app.include_router(schedule.router, prefix=prefix)
    app.include_router(huddle.router, prefix=prefix)
    app.include_router(prospects.router, prefix=prefix)
    app.include_router(griller.router, prefix=prefix)
    app.include_router(billing.router, prefix=prefix)
    app.include_router(vault.router, prefix=prefix)
    app.include_router(cold_email.router, prefix=prefix)
    app.include_router(notifications.router, prefix=prefix)
    app.include_router(rnd.router, prefix=prefix)
    app.include_router(dashboard.router, prefix=prefix)
    app.include_router(companies.router, prefix=prefix)
    app.include_router(league.router, prefix=prefix)
    app.include_router(admin.router, prefix=prefix)
    app.include_router(vendors.router, prefix=prefix)
    app.include_router(agent.router, prefix=prefix)
    app.include_router(huddle.router, prefix=prefix + "/vault")

# Microservice Proxy Routing (Loosely coupled delegation to Huddle, Fundraise-WS, Fundraising & Market services)
import httpx
from fastapi import Request, Response

HUDDLE_SERVICE_URL = os.getenv("HUDDLE_SERVICE_URL", "http://127.0.0.1:5001").rstrip("/")
FUNDRAISE_WS_URL = os.getenv("FUNDRAISE_WS_URL", "http://127.0.0.1:5002").rstrip("/")
FUNDRAISING_SERVICE_URL = os.getenv("FUNDRAISING_SERVICE_URL", "http://127.0.0.1:8007").rstrip("/")
MARKET_SERVICE_URL = os.getenv("MARKET_SERVICE_URL", "http://127.0.0.1:8008").rstrip("/")

_HOP_BY_HOP_AND_CORS_HEADERS = {
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailers",
    "transfer-encoding",
    "upgrade",
    "content-encoding",
    "content-length",
    "access-control-allow-origin",
    "access-control-allow-credentials",
    "access-control-allow-methods",
    "access-control-allow-headers",
    "access-control-expose-headers",
}


def _filter_proxy_headers(raw_headers) -> dict[str, str]:
    """Strip hop-by-hop, encoding, and upstream CORS headers before returning a proxied Response."""
    return {
        k: v
        for k, v in raw_headers.items()
        if k.lower() not in _HOP_BY_HOP_AND_CORS_HEADERS
    }


async def _proxy_http_request(target_url: str, request: Request, service_label: str) -> Response:
    """Forward an HTTP request to an upstream microservice and return its response."""
    body = await request.body()
    headers = dict(request.headers)
    headers.pop("host", None)

    async with httpx.AsyncClient() as client:
        try:
            res = await client.request(
                method=request.method,
                url=target_url,
                headers=headers,
                params=request.query_params,
                content=body,
                timeout=15.0,
            )
            return Response(
                content=res.content,
                status_code=res.status_code,
                headers=_filter_proxy_headers(res.headers),
            )
        except Exception as e:
            print(f"{service_label} proxy error ({target_url}): {e}")
            return JSONResponse(
                status_code=502,
                content={"detail": f"{service_label} unreachable: {str(e)}"},
            )


async def _proxy_websocket(websocket: WebSocket, target_base_url: str, target_path: str, service_label: str) -> None:
    """Bridge a FastAPI WebSocket connection bidirectionally to an upstream Socket.IO WebSocket server."""
    import websockets

    target_ws_url = (
        target_base_url.replace("http://", "ws://").replace("https://", "wss://")
        + target_path
    )
    query_string = str(websocket.query_params)
    if query_string:
        target_ws_url += f"?{query_string}"

    extra_headers = {}
    auth_header = websocket.headers.get("authorization")
    if auth_header:
        extra_headers["Authorization"] = auth_header

    connect_kwargs = {"open_timeout": 5}
    if extra_headers:
        connect_kwargs["additional_headers"] = extra_headers

    accepted = False
    try:
        async with websockets.connect(target_ws_url, **connect_kwargs) as target_ws:
            await websocket.accept()
            accepted = True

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
                        if data.get("type") == "websocket.disconnect":
                            break
                        if data.get("text") is not None:
                            await target_ws.send(data["text"])
                        elif data.get("bytes") is not None:
                            await target_ws.send(data["bytes"])
                except Exception:
                    pass

            tasks = [
                asyncio.create_task(forward_to_client()),
                asyncio.create_task(forward_to_target()),
            ]
            done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for task in pending:
                task.cancel()
            for task in done:
                task.exception()
    except Exception as e:
        print(f"{service_label} WS proxy error ({target_ws_url}): {e}")
    finally:
        if accepted:
            try:
                await websocket.close()
            except Exception:
                pass


@app.api_route("/messages/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
async def proxy_messages(path: str, request: Request):
    return await _proxy_http_request(f"{HUDDLE_SERVICE_URL}/messages/{path}", request, "Huddle service")


@app.api_route("/rooms/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
async def proxy_rooms(path: str, request: Request):
    return await _proxy_http_request(f"{HUDDLE_SERVICE_URL}/rooms/{path}", request, "Huddle service")


# Fundraise WS proxy
@app.api_route("/fundraise-ws/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
async def proxy_fundraise_ws(path: str, request: Request):
    return await _proxy_http_request(f"{FUNDRAISE_WS_URL}/{path}", request, "Fundraise WS service")


# HTTP socket.io proxy to Huddle Service
@app.api_route("/socket.io", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
@app.api_route("/socket.io/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
async def proxy_socket_io_http(request: Request, path: str = ""):
    suffix = f"/socket.io/{path}" if path else "/socket.io/"
    return await _proxy_http_request(f"{HUDDLE_SERVICE_URL}{suffix}", request, "Huddle service")


# WebSocket socket.io proxy to Huddle Service
@app.websocket("/socket.io")
@app.websocket("/socket.io/{path:path}")
async def proxy_socket_io_ws(websocket: WebSocket, path: str = ""):
    suffix = f"/socket.io/{path}" if path else "/socket.io/"
    await _proxy_websocket(websocket, HUDDLE_SERVICE_URL, suffix, "Socket.io")


# WebSocket socket.io proxy to Fundraise WS Service
@app.websocket("/fundraise-ws/socket.io")
@app.websocket("/fundraise-ws/socket.io/{path:path}")
async def proxy_fundraise_ws_socket_io_ws(websocket: WebSocket, path: str = ""):
    suffix = f"/socket.io/{path}" if path else "/socket.io/"
    await _proxy_websocket(websocket, FUNDRAISE_WS_URL, suffix, "Fundraise WS socket.io")

# Decoupled Fundraising Service HTTP & WS Proxies
@app.api_route("/api/v1/funding", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
@app.api_route("/api/v1/funding/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
@app.api_route("/server/api/v1/funding", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
@app.api_route("/server/api/v1/funding/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
async def proxy_funding(request: Request, path: str = ""):
    suffix = f"/api/v1/funding/{path}" if path else "/api/v1/funding"
    return await _proxy_http_request(f"{FUNDRAISING_SERVICE_URL}{suffix}", request, "Fundraising service")


@app.api_route("/api/v1/fundraise", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
@app.api_route("/api/v1/fundraise/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
@app.api_route("/server/api/v1/fundraise", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
@app.api_route("/server/api/v1/fundraise/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
async def proxy_fundraise(request: Request, path: str = ""):
    suffix = f"/api/v1/fundraise/{path}" if path else "/api/v1/fundraise"
    return await _proxy_http_request(f"{FUNDRAISING_SERVICE_URL}{suffix}", request, "Fundraising service")


@app.api_route("/api/v1/safe", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
@app.api_route("/api/v1/safe/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
@app.api_route("/server/api/v1/safe", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
@app.api_route("/server/api/v1/safe/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
async def proxy_safe(request: Request, path: str = ""):
    suffix = f"/api/v1/safe/{path}" if path else "/api/v1/safe"
    return await _proxy_http_request(f"{FUNDRAISING_SERVICE_URL}{suffix}", request, "Fundraising service")


@app.api_route("/api/v1/updates", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
@app.api_route("/api/v1/updates/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
@app.api_route("/server/api/v1/updates", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
@app.api_route("/server/api/v1/updates/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
async def proxy_updates(request: Request, path: str = ""):
    suffix = f"/api/v1/updates/{path}" if path else "/api/v1/updates"
    return await _proxy_http_request(f"{FUNDRAISING_SERVICE_URL}{suffix}", request, "Fundraising service")


# Decoupled Market Service HTTP Proxy
@app.api_route("/api/v1/market", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
@app.api_route("/api/v1/market/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
@app.api_route("/server/api/v1/market", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
@app.api_route("/server/api/v1/market/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
async def proxy_market(request: Request, path: str = ""):
    suffix = f"/api/v1/market/{path}" if path else "/api/v1/market"
    return await _proxy_http_request(f"{MARKET_SERVICE_URL}{suffix}", request, "Market service")


# Static files for uploads
os.makedirs("uploads", exist_ok=True)
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")


# WebSocket Proxies to Decoupled Microservices
@app.websocket("/ws/market")
@app.websocket("/server/ws/market")
async def websocket_market(websocket: WebSocket):
    await _proxy_websocket(websocket, MARKET_SERVICE_URL, "/ws/market", "Market service")


@app.websocket("/ws/deal-room/{campaign_id}")
@app.websocket("/server/ws/deal-room/{campaign_id}")
async def websocket_deal_room(websocket: WebSocket, campaign_id: str):
    await _proxy_websocket(websocket, FUNDRAISING_SERVICE_URL, f"/ws/deal-room/{campaign_id}", "Fundraising service")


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
