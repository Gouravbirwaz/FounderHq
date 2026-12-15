from datetime import datetime, timezone
from typing import Any, Dict, List, Literal, Optional
import uuid

from beanie import Document
from pydantic import BaseModel, Field


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class AgentMessageRecord(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    role: Literal["user", "assistant"]
    content: str
    tags: List[str] = Field(default_factory=list)
    tool_uses: List[Dict[str, Any]] = Field(default_factory=list)
    pending_actions: List[Dict[str, Any]] = Field(default_factory=list)
    next_steps: List[Dict[str, str]] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=_utcnow)


class AgentSession(Document):
    session_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    user_role: str = "founder"
    title: str = "New Agent Session"
    selected_tags: List[str] = Field(default_factory=list)
    messages: List[AgentMessageRecord] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=_utcnow)
    updated_at: datetime = Field(default_factory=_utcnow)

    class Settings:
        name = "agent_sessions"


class AgentPendingAction(Document):
    action_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    session_id: str
    user_id: str
    tag: str
    tool_name: str
    title: str
    summary: str
    target_route: str = "/agent"
    estimated_credits: float = 0.0
    payload: Dict[str, Any] = Field(default_factory=dict)
    status: Literal["pending", "executed", "cancelled", "failed"] = "pending"
    result: Optional[Dict[str, Any]] = None
    error: Optional[str] = None
    created_at: datetime = Field(default_factory=_utcnow)
    updated_at: datetime = Field(default_factory=_utcnow)

    class Settings:
        name = "agent_pending_actions"


class AgentUsageLedger(Document):
    user_id: str
    date_key: str  # YYYY-MM-DD (UTC)
    turns_used: int = 0
    tool_executions: int = 0
    credits_spent: float = 0.0
    updated_at: datetime = Field(default_factory=_utcnow)

    class Settings:
        name = "agent_usage_ledger"
