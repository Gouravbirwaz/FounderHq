from datetime import datetime
from typing import Optional, List, Dict, Any
from beanie import Document
from pydantic import Field
import uuid


class ResearchJob(Document):
    job_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    founder_id: str
    startup_id: Optional[str] = None
    original_request: str
    startup_context: Optional[Dict[str, Any]] = None
    interpreted_intent: Optional[str] = None
    research_plan: Optional[Dict[str, Any]] = None
    selected_agents: List[str] = Field(default_factory=list)
    task_dependencies: Dict[str, List[str]] = Field(default_factory=dict)
    agent_statuses: Dict[str, Dict[str, Any]] = Field(default_factory=dict)
    intermediate_results: Dict[str, Any] = Field(default_factory=dict)
    source_references: List[Dict[str, Any]] = Field(default_factory=list)
    validation_results: Optional[Dict[str, Any]] = None
    errors: List[Dict[str, Any]] = Field(default_factory=list)
    retry_count: int = 0
    final_report_id: Optional[str] = None
    status: str = "pending"  # pending, planning, running, validating, completed, failed, cancelled
    overall_progress: int = 0  # 0-100
    current_stage: str = "queued"
    token_usage: Dict[str, Any] = Field(default_factory=dict)
    idempotency_key: Optional[str] = None
    saved_dossier_id: Optional[str] = None
    converted_task_ids: List[str] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)
    completed_at: Optional[datetime] = None
    execution_id: str = Field(default_factory=lambda: str(uuid.uuid4()))

    class Settings:
        name = "research_jobs"
