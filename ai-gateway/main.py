import logging
import threading
from contextlib import asynccontextmanager
from pathlib import Path
from dotenv import load_dotenv

for parent in [Path(__file__).resolve()] + list(Path(__file__).resolve().parents):
    env_path = parent / ".env"
    if env_path.exists():
        load_dotenv(dotenv_path=env_path)
        break

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.audio import router as audio_router
from app.api.health import router as health_router
from app.api.inference import router as inference_router
from app.audio.voice_service import voice_service
from app.config import AI_WORKER_ENABLED, SERVICE_PORT
from app.database import init_db
from app.queue.ai_worker import start_worker

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("ai_gateway")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    voice_service.start_background_warmup()
    if AI_WORKER_ENABLED:
        threading.Thread(target=start_worker, daemon=True, name="ai-gateway-worker").start()
        logger.info("AI Gateway RabbitMQ worker thread started.")
    yield
    logger.info("AI Gateway shutting down.")


app = FastAPI(
    title="FounderHQ AI Gateway",
    description="Centralized inference gateway with Ollama GPU/CPU offloading, bounded concurrency, Redis caching, and RabbitMQ async tasks.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(inference_router)
app.include_router(audio_router)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=SERVICE_PORT)
