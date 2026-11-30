from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.league import router as league_router
from app.api.vault_bridge import router as vault_bridge_router
from app.config import get_settings
from app.database import bootstrap_database


@asynccontextmanager
async def lifespan(_app: FastAPI):
    bootstrap_database()
    yield


app = FastAPI(
    title="FounderHQ Startup League Service",
    description="Isolated Startup League service (non-monetary company showcase and recognition)",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(league_router)
app.include_router(vault_bridge_router)


@app.get("/health")
def health_check():
    settings = get_settings()
    return {
        "status": "ok",
        "service": "league-service",
        "league_enabled": settings.league_enabled,
        "league_show_funding": settings.league_show_funding,
    }
