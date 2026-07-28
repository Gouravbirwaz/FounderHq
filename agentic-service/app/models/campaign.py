from typing import Optional, List, Dict, Any
from datetime import datetime
from pydantic import BaseModel, Field
from beanie import Document

class CampaignEmail(BaseModel):
    recipient: str
    subject: str
    status: str
    sent_at: Optional[datetime] = None

class ColdEmailCampaign(Document):
    user_id: str
    company_info: Dict[str, Any]
    smtp_config: Optional[Dict[str, Any]] = None
    leads: List[Dict[str, Any]]
    leads_count: int
    campaign_tone: str
    status: str = "queued"
    emails_sent: int = 0
    emails_failed: int = 0
    campaign_emails: List[CampaignEmail] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    completed_at: Optional[datetime] = None
    generated_template: Optional[Dict[str, Any]] = None

    class Settings:
        name = "cold_email_campaigns"
