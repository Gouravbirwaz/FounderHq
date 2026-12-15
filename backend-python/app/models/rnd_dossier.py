from datetime import datetime
from typing import Optional, List, Dict, Any
from beanie import Document
from pydantic import Field


class RndDossier(Document):
    user_id: Optional[str] = None
    sector: str
    title: str
    hypothesis: str
    target_audience: str
    incumbents: List[str] = Field(default_factory=list)
    composite_score: int = 85
    attractiveness_tier: str = "Tier 1 (High Conviction)"
    executive_thesis: str
    market_gaps: List[Dict[str, Any]] = Field(default_factory=list)
    moat_matrix: Dict[str, Any] = Field(default_factory=dict)
    pre_mortem: List[Dict[str, str]] = Field(default_factory=list)
    recommended_wedge: Dict[str, str] = Field(default_factory=dict)
    financial_tam: Dict[str, str] = Field(default_factory=dict)
    live_sources: List[Dict[str, Any]] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "rnd_dossiers"
