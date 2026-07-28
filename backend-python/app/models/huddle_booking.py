from datetime import datetime
from typing import Optional
from beanie import Document
from pydantic import Field

class HuddleBooking(Document):
    requester_id: str
    requester_name: str
    recipient_id: str
    recipient_name: str
    proposed_time: datetime
    duration_minutes: int = 0
    cost: float = 0.0
    status: str = "proposed"  # "proposed" | "accepted" | "rejected" | "paid" | "completed"
    meeting_code: Optional[str] = None
    meeting_link: Optional[str] = None
    type: str = "video"  # "voice" | "video"
    notification_sent: bool = False
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "huddle_bookings"
