"""
Internal Research Execution & Health Router for Agentic Service.
Provides fallback execution when RabbitMQ is offline in dev and worker health telemetry.
"""
import asyncio
from typing import Any, Dict, Optional
from fastapi import APIRouter, BackgroundTasks
from pydantic import BaseModel

from app.workers.research_worker import run_research_job, get_worker_health

router = APIRouter(prefix="/research", tags=["research-worker"])


class ExecuteResearchPayload(BaseModel):
    event_type: str = "research.requested"
    job_id: str
    founder_id: str
    startup_id: Optional[str] = None
    execution_id: Optional[str] = None
    payload: Dict[str, Any] = {}


@router.get("/health")
async def research_worker_health():
    return {
        "status": "ok",
        "worker": get_worker_health(),
    }


@router.post("/execute")
async def execute_research_fallback(
    body: ExecuteResearchPayload,
    background_tasks: BackgroundTasks,
):
    """Trigger research job execution asynchronously (used as fallback when RabbitMQ is offline)."""
    msg = body.model_dump()
    background_tasks.add_task(run_research_job, msg)
    return {
        "accepted": True,
        "job_id": body.job_id,
        "message": "Research workflow dispatched to agentic background executor.",
    }
