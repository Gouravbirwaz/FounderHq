from datetime import datetime
from typing import Dict, Any, Optional
from beanie import Document
from pydantic import Field

class AgentAuditLog(Document):
    event_type: str  # "prompt_execution" or "tool_execution"
    name: str        # name of the prompt or tool
    version: str     # version string used
    inputs: Dict[str, Any] = Field(default_factory=dict)
    output: Optional[Any] = None
    latency_ms: float = 0.0
    error: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "agent_audit_logs"
