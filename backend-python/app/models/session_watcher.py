from datetime import datetime
from beanie import Document
from pydantic import Field


class SessionWatcher(Document):
    """
    Stores investor subscriptions to fundraising session notifications.
    When an investor clicks 'Notify Me', a record is created here.
    24 hours before the session, all watchers receive email + push notifications.
    """
    user_id: str
    session_id: str
    notified_24h: bool = False  # tracks whether 24h reminder was sent
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "session_watchers"
