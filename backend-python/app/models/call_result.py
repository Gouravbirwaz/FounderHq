from beanie import Document
from pydantic import Field, field_validator
from typing import Optional, List, Dict, Any
from datetime import datetime


class CallResult(Document):
    """Stores the result and multi-agent telemetry of an autonomous AI outreach call."""
    user_id: str = Field(..., index=True)
    lead_name: str
    lead_phone: str
    lead_email: Optional[str] = None
    lead_company: Optional[str] = None
    lead_details_snapshot: Optional[str] = None

    @field_validator("lead_phone", mode="before")
    @classmethod
    def validate_phone(cls, v):
        if v is None:
            return ""
        if isinstance(v, float):
            if v.is_integer():
                return str(int(v))
            s = str(v)
            if s.endswith(".0"):
                s = s[:-2]
            return s
        if isinstance(v, int):
            return str(v)
        return str(v)

    # Call & Agentic Pipeline Status Tracking
    call_status: str = Field(default="queued")  # queued | in-progress | completed | failed
    agent_stage: str = Field(default="queued")  # queued | strategizing | n8n_batch_running | dialing | conversing | analyzing | completed | failed
    execution_mode: str = Field(default="n8n_batch")  # n8n_batch | n8n_telephony | autonomous_ai
    agent_persona: str = Field(default="founder_direct")  # founder_direct | executive_ae | technical_sdr | investor_relations
    voice_profile: str = Field(default="alloy_confident")

    # Pre-Call Strategy Agent Output
    pre_call_brief: Optional[Dict[str, Any]] = None

    # AI Analysis & Qualification Results
    interest_score: Optional[int] = None  # 0-10
    interest_level: Optional[str] = None  # High | Medium | Low | None
    bant_scores: Optional[Dict[str, Any]] = None  # {budget, authority, need, timeline}
    sentiment_score: Optional[float] = None  # -1.0 to 1.0
    sentiment_label: Optional[str] = None  # positive | neutral | skeptical | negative
    duration_seconds: Optional[int] = None
    meeting_scheduled: Optional[bool] = False
    meeting_link: Optional[str] = None
    summary_bullets: Optional[List[str]] = Field(default_factory=list)
    objections: Optional[List[str]] = Field(default_factory=list)
    next_steps: Optional[List[str]] = Field(default_factory=list)
    follow_up_email: Optional[Dict[str, str]] = None
    recording_url: Optional[str] = None
    transcript: Optional[str] = None
    notes: Optional[str] = None
    converted_task_id: Optional[str] = None

    # Campaign metadata
    campaign_id: Optional[str] = None
    pitch: Optional[str] = None
    objectives: Optional[str] = None

    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "call_results"
