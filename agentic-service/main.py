import os
import threading
from pathlib import Path
from dotenv import load_dotenv

# Load env variables first
for parent in [Path(__file__).resolve()] + list(Path(__file__).resolve().parents):
    env_path = parent / ".env"
    if env_path.exists():
        load_dotenv(dotenv_path=env_path)
        break

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from app.database import init_db
from app.api import griller, health, ai_endpoints, admin, cold_email, copilot, research, calling, tools

@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    print("[Agentic Service] MongoDB initialized")
    if os.getenv("RESEARCH_WORKER_ENABLED", "true").lower() != "false":
        from app.workers.research_worker import start_worker
        threading.Thread(target=start_worker, daemon=True, name="research-worker").start()
        print("[Agentic Service] Research RabbitMQ worker thread started")
    yield
    print("[Agentic Service] Shutting down")

app = FastAPI(
    title="FounderHQ Agentic Service",
    description="Dedicated microservice for all AI/agentic features",
    version="1.0.0",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routers (Registered under both prefixes for seamless dev, staging, and ingress routing)
app.include_router(health.router)
app.include_router(health.router, prefix="/server")
for prefix in ["/server/api/v1", "/api/v1"]:
    app.include_router(griller.router, prefix=prefix)
    app.include_router(ai_endpoints.router, prefix=prefix)
    app.include_router(admin.router, prefix=prefix)
    app.include_router(cold_email.router, prefix=prefix)
    app.include_router(copilot.router, prefix=prefix)
    app.include_router(research.router, prefix=prefix)
    app.include_router(calling.router, prefix=prefix)
    app.include_router(tools.router, prefix=prefix)

if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("SERVICE_PORT", "8004"))
    uvicorn.run("main:app", host="0.0.0.0", port=port)
