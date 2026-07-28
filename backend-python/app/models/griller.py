from datetime import datetime
from typing import List, Dict, Optional, Any
from beanie import Document
from pydantic import Field

class GrillerSession(Document):
    user_id: str
    startup_name: str
    industry: str
    elevator_pitch: str
    # All 3 judges always participate
    current_question_index: int = 0
    # Per-judge sentiment scores: {"vikram": 50.0, "garry": 50.0, "aarav": 50.0}
    judge_scores: Dict[str, float] = Field(default_factory=lambda: {"vikram": 50.0, "garry": 50.0, "aarav": 50.0})
    # Per-judge status: "active" | "dropped_out"
    judge_status: Dict[str, str] = Field(default_factory=lambda: {"vikram": "active", "garry": "active", "aarav": "active"})
    # Combined interleaved history for full context: [{"role": "vc"|"founder", "judge_id": "vikram"|null, "content": "..."}]
    history: List[Dict[str, str]] = []
    # Current active speaker who asked the question the user is replying to
    active_speaker: str = "vikram"
    # Per-judge verdicts at completion
    judge_verdicts: Dict[str, dict] = Field(default_factory=dict)
    # Per-round evaluations: [{"round": 1, "judge_id": "vikram", "question": "...", "answer": "...", "score": 85, "reason": "..."}]
    evaluations: List[Dict[str, Any]] = Field(default_factory=list)
    # Overall final report: { "passed": bool, "verdict_title": "...", "executive_summary": "...", "evidence_points": [...], "strengths": [...], "weaknesses": [...], "recommendations": [...] }
    report: Optional[Dict[str, Any]] = None
    is_completed: bool = False
    created_at: datetime = Field(default_factory=datetime.utcnow)


    # Legacy compatibility: overall sentiment is average of active judges
    @property
    def sentiment_score(self) -> float:
        active = [s for j, s in self.judge_scores.items() if self.judge_status.get(j) == "active"]
        return sum(active) / len(active) if active else 0.0

    class Settings:
        name = "griller_sessions"
