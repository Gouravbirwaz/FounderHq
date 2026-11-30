from datetime import datetime
from typing import Optional
from beanie import Document
from pydantic import Field


class PlatformSettings(Document):
    key: str = Field(default="global", unique=True)
    commission_rate: float = 2.5
    kyb_required: bool = True
    maintenance_mode: bool = False
    payment_grace_days: int = 7
    max_deal_room_window_days: int = 60
    league_enabled_override: bool = True
    updated_at: datetime = Field(default_factory=datetime.utcnow)
    updated_by: Optional[str] = None

    class Settings:
        name = "platform_settings"
