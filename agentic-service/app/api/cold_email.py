from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import Dict, Any

from app.auth import get_current_user, TokenUser
from app.services.prompt_service import PromptService
from app.gemini_client import call_gemini_api

router = APIRouter(prefix="/api/v1/cold-email", tags=["Cold Email"])

class GenerateTemplateRequest(BaseModel):
    company_info: Dict[str, Any]
    lead_sample: Dict[str, Any]
    campaign_tone: str
    service_description: str = ""

@router.post("/generate-template")
async def generate_template(req: GenerateTemplateRequest, user: TokenUser = Depends(get_current_user)):
    kwargs = {
        "company_name": req.company_info.get("name", ""),
        "company_tagline": req.company_info.get("tagline", ""),
        "company_industry": req.company_info.get("industry", ""),
        "company_description": req.company_info.get("description", ""),
        "company_website": req.company_info.get("website", ""),
        "lead_name": req.lead_sample.get("name", ""),
        "lead_company": req.lead_sample.get("company", ""),
        "lead_role": req.lead_sample.get("role", ""),
        "lead_industry": req.lead_sample.get("industry", ""),
        "campaign_tone": req.campaign_tone,
        "service_description": req.service_description,
    }
    template, system_instruction = PromptService.render_prompt("cold_email_prompt", **kwargs)
    result = await call_gemini_api(
        prompt=template,
        system_instruction=system_instruction,
        prompt_name="cold_email_prompt"
    )
    return result
