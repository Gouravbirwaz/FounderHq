from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional, List, Dict, Any
from app.gemini_client import call_gemini_text, get_api_key
from app.workers.sentiment import analyze_text
from app.workers.diligence import generate_ai_diligence_report

router = APIRouter(prefix="/api/v1/ai", tags=["ai"])

# --- News Advisory ---
class NewsAdvisoryRequest(BaseModel):
    title: str
    summary: Optional[str] = None
    user_name: str = "User"
    user_role: str = "founder"
    user_company: Optional[str] = None
    user_interests: List[str] = []
    user_looking_for: List[str] = []

class NewsAdvisoryResponse(BaseModel):
    ai_note: str

@router.post("/news-advisory", response_model=NewsAdvisoryResponse)
async def news_advisory(req: NewsAdvisoryRequest):
    api_key = get_api_key()
    
    user_company = req.user_company or 'N/A'
    user_interests = ', '.join(req.user_interests or [])
    user_looking_for = ', '.join(req.user_looking_for or [])
    summary = req.summary or 'N/A'
    
    from app.services.prompt_service import PromptService
    prompt, _ = PromptService.render_prompt(
        "news_advisory",
        user_name=req.user_name,
        user_role=req.user_role,
        user_company=user_company,
        user_interests=user_interests,
        user_looking_for=user_looking_for,
        title=req.title,
        summary=summary
    )
    
    ai_note = await call_gemini_text(
        prompt, 
        api_key=api_key,
        max_output_tokens=1500,
        prompt_name="news_advisory",
        prompt_version=PromptService.get_active_version("news_advisory")
    )
    
    if not ai_note:
        ai_note = f"This news regarding '{req.title}' intersects with your profile and interests. As a {req.user_role}, we advise monitoring this space."
    return NewsAdvisoryResponse(ai_note=ai_note)

# --- Lead Intelligence ---
class LeadIntelligenceRequest(BaseModel):
    prospect_data: Dict[str, Any]
    user_query: Optional[str] = None

class LeadIntelligenceResponse(BaseModel):
    insight: str

@router.post("/lead-intelligence", response_model=LeadIntelligenceResponse)
async def lead_intelligence(req: LeadIntelligenceRequest):
    api_key = get_api_key()
    pd = req.prospect_data
    intent_instruction = ""
    if req.user_query:
        intent_instruction = f"\nCRITICAL: The user is actively searching with the intention: '{req.user_query}'. You MUST directly explain how this lead matches or supports their search intention, citing details about the company's description and active needs."
    
    needs = ', '.join(pd.get('needs', []))
    
    from app.services.prompt_service import PromptService
    prompt, _ = PromptService.render_prompt(
        "lead_intelligence",
        intent_instruction=intent_instruction,
        needs=needs,
        name=pd.get('name', 'Unknown'),
        entity_type=pd.get('entity_type', 'startup'),
        industry=pd.get('industry', 'Unknown'),
        location=pd.get('location', 'Unknown'),
        size=str(pd.get('size', 'Unknown')),
        funding_stage=pd.get('funding_stage', 'Unknown'),
        funding_detail=pd.get('funding_detail', 'N/A'),
        description=pd.get('description', 'N/A')
    )
    
    insight = await call_gemini_text(
        prompt, 
        api_key=api_key, 
        max_output_tokens=4096,
        prompt_name="lead_intelligence",
        prompt_version=PromptService.get_active_version("lead_intelligence"),
        enable_tools=False
    )
    if not insight:
        needs_str = ", ".join(pd.get('needs', [])[:2])
        insight = f"Recommended Prospect: This {pd.get('industry', '')} {pd.get('entity_type', '')} based in {pd.get('location', '')} has a team size of {pd.get('size', '')}. Their active stage indicates potential interest in scaling operations, specifically concerning {needs_str}."
    return LeadIntelligenceResponse(insight=insight)

# --- Sentiment Analysis ---
class SentimentRequest(BaseModel):
    text: str

class SentimentResponse(BaseModel):
    score: float
    label: str

@router.post("/sentiment", response_model=SentimentResponse)
async def sentiment(req: SentimentRequest):
    score, label = analyze_text(req.text)
    return SentimentResponse(score=score, label=label)

# --- AI Diligence Report ---
class DiligenceRequest(BaseModel):
    app_details: Dict[str, Any]

class DiligenceResponse(BaseModel):
    quality_score: int
    founder_credibility_score: int
    market_potential_score: int
    financial_health_score: int
    investment_risk_score: int
    fraud_detection_score: int
    investment_summary: str

@router.post("/diligence", response_model=DiligenceResponse)
async def diligence(req: DiligenceRequest):
    result = generate_ai_diligence_report(req.app_details)
    return DiligenceResponse(**result)
