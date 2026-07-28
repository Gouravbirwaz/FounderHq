from beanie import Document
from pydantic import Field, field_validator
from typing import Optional, List
from datetime import datetime


class CallResult(Document):
    """Stores the result of an AI cold call made via n8n/VAPI workflow."""
    user_id: str = Field(..., index=True)
    lead_name: str
    lead_phone: str
    lead_email: Optional[str] = None
    lead_company: Optional[str] = None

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

    # Call status tracking
    call_status: str = Field(default="queued")  # queued | in-progress | completed | failed

    # AI Analysis Results (populated by n8n callback)
    interest_score: Optional[int] = None  # 0-10
    interest_level: Optional[str] = None  # High | Medium | Low | None
    meeting_scheduled: Optional[bool] = False
    meeting_link: Optional[str] = None
    summary_bullets: Optional[List[str]] = Field(default_factory=list)
    objections: Optional[List[str]] = Field(default_factory=list)
    next_steps: Optional[List[str]] = Field(default_factory=list)
    recording_url: Optional[str] = None
    transcript: Optional[str] = None
    notes: Optional[str] = None

    # Campaign metadata
    campaign_id: Optional[str] = None
    pitch: Optional[str] = None
    objectives: Optional[str] = None

    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "call_results"
