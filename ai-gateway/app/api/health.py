from typing import Any, Dict

from fastapi import APIRouter

from app.audio import voice_service
from app.cache import gateway_cache
from app.config import (
    AI_MODEL_CHAT,
    AI_MODEL_DEFAULT,
    AI_MODEL_JSON,
    AI_MODEL_PLANNING,
    AI_PROVIDER,
    OLLAMA_BASE_URL,
)
from app.database import is_db_available
from app.gateway.metrics import metrics_tracker, probe_gpu_status, system_memory_stats
from app.gateway.service import ai_gateway_service
from app.queue.ai_worker import get_worker_status

router = APIRouter(tags=["ai-gateway-health"])


@router.get("/health")
async def root_health() -> Dict[str, Any]:
    ollama_health = await ai_gateway_service.ollama.health()
    limiter_stats = ai_gateway_service.limiter.stats()
    return {
        "status": "ok" if (ollama_health.get("available") or AI_PROVIDER == "gemini") else "degraded",
        "service": "ai-gateway",
        "provider": AI_PROVIDER,
        "ollama_available": bool(ollama_health.get("available")),
        "active_inferences": limiter_stats["active_inferences"],
        "queued_requests": limiter_stats["queued_requests"],
    }


@router.get("/api/v1/gateway/health")
async def detailed_gateway_health() -> Dict[str, Any]:
    ollama_health = await ai_gateway_service.ollama.health()
    gemini_health = await ai_gateway_service.gemini.health()
    gpu = probe_gpu_status()
    ram = system_memory_stats()
    worker = get_worker_status()
    limiter = ai_gateway_service.limiter.stats()
    metrics = metrics_tracker.snapshot()

    return {
        "status": "ok" if (ollama_health.get("available") or AI_PROVIDER == "gemini") else "degraded",
        "service": "ai-gateway",
        "configured_provider": AI_PROVIDER,
        "ollama_base_url": OLLAMA_BASE_URL,
        "ollama": ollama_health,
        "gemini_fallback": gemini_health,
        "gpu": gpu,
        "system_memory": ram,
        "concurrency": limiter,
        "metrics": metrics,
        "worker": worker,
        "cache": gateway_cache.ping_status(),
        "audio": voice_service.status(),
        "postgres_connected": is_db_available(),
    }


@router.get("/api/v1/gateway/models")
async def list_gateway_models() -> Dict[str, Any]:
    ollama_health = await ai_gateway_service.ollama.health()
    return {
        "provider": AI_PROVIDER,
        "routing": {
            "default": AI_MODEL_DEFAULT,
            "planning": AI_MODEL_PLANNING,
            "json": AI_MODEL_JSON,
            "chat": AI_MODEL_CHAT,
        },
        "ollama_available": ollama_health.get("available", False),
        "available_models": ollama_health.get("model_details", []),
        "loaded_models": ollama_health.get("loaded_models", []),
    }
