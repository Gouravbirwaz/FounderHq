from datetime import datetime
from typing import List, Dict, Optional, Any
from beanie import Document
from pydantic import Field

class GrillerSession(Document):
    user_id: str
    startup_name: str
    industry: str
    elevator_pitch: str
    current_question_index: int = 0
    judge_scores: Dict[str, float] = Field(default_factory=lambda: {"vikram": 50.0, "garry": 50.0, "aarav": 50.0})
    judge_status: Dict[str, str] = Field(default_factory=lambda: {"vikram": "active", "garry": "active", "aarav": "active"})
    history: List[Dict[str, str]] = []
    active_speaker: str = "vikram"
    judge_verdicts: Dict[str, dict] = Field(default_factory=dict)
    evaluations: List[Dict[str, Any]] = Field(default_factory=list)
    report: Optional[Dict[str, Any]] = None
    is_completed: bool = False
    created_at: datetime = Field(default_factory=datetime.utcnow)

    @property
    def sentiment_score(self) -> float:
        active = [s for j, s in self.judge_scores.items() if self.judge_status.get(j) == "active"]
        return sum(active) / len(active) if active else 0.0

    class Settings:
        name = "griller_sessions"
