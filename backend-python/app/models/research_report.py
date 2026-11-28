from datetime import datetime
from typing import Optional, List, Dict, Any
from beanie import Document
from pydantic import Field
import uuid


class ResearchReport(Document):
    report_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    job_id: str
    founder_id: str
    title: Optional[str] = None
    executive_summary: Optional[str] = None
    # Each section: {section_name, content, sources, is_validated, agent_id}
    sections: List[Dict[str, Any]] = Field(default_factory=list)
    market_analysis: Optional[Dict[str, Any]] = None
    competitor_analysis: Optional[Dict[str, Any]] = None
    financial_analysis: Optional[Dict[str, Any]] = None
    case_studies: Optional[List[Dict[str, Any]]] = Field(default_factory=list)
    customer_discovery: Optional[Dict[str, Any]] = None
    strategy_recommendations: Optional[List[Dict[str, Any]]] = Field(default_factory=list)
    execution_plan: Optional[Dict[str, Any]] = None
    validation_summary: Optional[Dict[str, Any]] = None
    sources: List[Dict[str, Any]] = Field(default_factory=list)
    overall_confidence_score: Optional[float] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "research_reports"
