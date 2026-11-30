from datetime import datetime
from typing import List, Optional
from beanie import Document
from pydantic import Field


class AdminBroadcastLog(Document):
    title: str
    message: str
    event_type: str = "general"  # funding_round | fundraise_session | startup_arena | kyb_compliance | huddle | system | general
    target_mode: str = "segment"  # specific_users | segment | event_campaign | event_fundraise_session | event_league_entry
    target_label: str = "All Users"
    target_ref_id: Optional[str] = None
    channels: List[str] = Field(default_factory=lambda: ["fcm", "email"])
    link: Optional[str] = None
    audience_count: int = 0
    in_app_saved: int = 0
    fcm_sent: int = 0
    fcm_no_token: int = 0
    email_queued: int = 0
    email_smtp_fallback: int = 0
    failed_count: int = 0
    dispatched_by_id: str
    dispatched_by_name: str
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "admin_broadcast_logs"
