"""
Autonomous AI Calling Agentic Router in Agentic Service.
Handles campaign orchestration and on-demand pre-call strategy generation.
"""
from typing import List, Optional
from fastapi import APIRouter, BackgroundTasks
from pydantic import BaseModel

from app.agents.calling_agents import execute_call_campaign, generate_pre_call_strategy

router = APIRouter(prefix="/calling", tags=["ai-calling"])


class RunCampaignRequest(BaseModel):
    call_result_ids: List[str]
    auto_schedule_meetings: bool = True


class PreCallBriefRequest(BaseModel):
    lead_name: str
    lead_company: Optional[str] = ""
    lead_details: Optional[str] = ""
    pitch: str
    objectives: str
    agent_persona: str = "founder_direct"


@router.post("/run-campaign")
async def run_autonomous_call_campaign(
    body: RunCampaignRequest,
    background_tasks: BackgroundTasks,
):
    background_tasks.add_task(execute_call_campaign, body.call_result_ids, body.auto_schedule_meetings)
    return {
        "accepted": True,
        "queued_count": len(body.call_result_ids),
        "message": "Autonomous AI calling campaign dispatched.",
    }


@router.post("/pre-call-brief")
async def create_pre_call_brief(body: PreCallBriefRequest):
    brief = await generate_pre_call_strategy(
        lead_name=body.lead_name,
        lead_company=body.lead_company or "",
        lead_details=body.lead_details or "",
        pitch=body.pitch,
        objectives=body.objectives,
        persona=body.agent_persona,
    )
    return {"status": "success", "pre_call_brief": brief}
