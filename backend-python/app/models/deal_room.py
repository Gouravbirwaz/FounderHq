from datetime import datetime
from typing import Optional, List, Dict, Any
from beanie import Document
from pydantic import Field


class DealRoom(Document):
    """
    Represents a gated collaboration room for a fundraising round.
    Stores shared files, Q&A boards, NDA signatures, diligence logs, and audit logs.
    """
    campaign_id: str  # FK to Campaign
    nda_required: bool = True
    signed_ndas: List[str] = []  # User IDs of investors who signed the NDA
    term_sheet_url: Optional[str] = None
    
    # Gated documents shared by founders
    documents: List[Dict[str, Any]] = []  # [{"name": str, "url": str, "category": str, "uploaded_at": str}]
    
    # Investor Q&A board
    questions: List[Dict[str, Any]] = []  # [{"q_id": str, "investor_id": str, "investor_name": str, "question": str, "answer": Optional[str], "answered_at": Optional[str], "created_at": str}]
    
    # Diligence checklist
    due_diligence_tasks: List[Dict[str, Any]] = []  # [{"task_id": str, "description": str, "status": str, "completed_at": Optional[str]}]
    
    # Platform-wide activity audit trail
    audit_logs: List[Dict[str, Any]] = []  # [{"action": str, "user_id": str, "user_name": str, "timestamp": str}]
    
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "deal_rooms"
