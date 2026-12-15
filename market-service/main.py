"""
FounderHQ Market & News Microservice (Port 8008)
Isolated service owning live market ticker polling, RSS/Finnhub news scraping,
macro sentiment, daily briefs, and real-time /ws/market streaming.
"""
import asyncio
import sys
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path

from fastapi import FastAPI, WebSocket
from fastapi.middleware.cors import CORSMiddleware

_ROOT_DIR = Path(__file__).resolve().parents[1]
_BACKEND_DIR = _ROOT_DIR / "backend-python"
for _p in (str(_ROOT_DIR), str(_BACKEND_DIR)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from app.env_loader import load_project_env

load_project_env(str(_BACKEND_DIR / "main.py"))

from app.database import init_db
from app.api.v1 import market
from app.services.market_service import poll_market_data
from app.services.news_scraper import scrape_and_store
from app.sockets.market_socket import market_ws_endpoint


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db(seed_users=False)
    poller = asyncio.create_task(poll_market_data())
    try:
        await scrape_and_store()
    except Exception:
        pass
    yield
    poller.cancel()


app = FastAPI(
    title="FounderHQ Market Intelligence Service",
    description="Dedicated microservice for live market quotes, news scraping, sentiment, and WebSocket feeds.",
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
    app.include_router(market.router, prefix=prefix)


@app.websocket("/ws/market")
@app.websocket("/server/ws/market")
async def websocket_market(websocket: WebSocket):
    await market_ws_endpoint(websocket)


@app.get("/health")
@app.get("/healthz")
async def health_check():
    return {
        "status": "healthy",
        "service": "market-service",
        "timestamp": datetime.utcnow().isoformat(),
    }
