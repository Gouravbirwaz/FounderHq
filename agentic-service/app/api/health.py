from fastapi import APIRouter

from app import ai_gateway_client

router = APIRouter(prefix="/health", tags=["health"])


@router.get("")
async def health_check():
    gw_health = await ai_gateway_client.gateway_health()
    return {
        "status": "ok",
        "service": "agentic-service",
        "ai_gateway": gw_health,
    }
