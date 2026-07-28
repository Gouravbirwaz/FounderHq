from datetime import datetime
from typing import Optional
from beanie import Document
from pydantic import Field

class Notification(Document):
    user_id: str
    title: str
    content: str
    type: str = "general"  # general | fundraise_application | fundraise_session | pledge | payment | admin
    link: Optional[str] = None  # deep link for in-app/web navigation
    read: bool = False
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "notifications"
