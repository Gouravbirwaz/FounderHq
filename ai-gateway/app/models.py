import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, String, Text, Integer, Float, Boolean, DateTime, JSON

from app.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class AITask(Base):
    """Persisted async inference tasks submitted via RabbitMQ / Gateway API."""
    __tablename__ = "ai_inference_tasks"

    task_id = Column(String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    status = Column(String(32), nullable=False, default="queued", index=True)
    task_type = Column(String(64), nullable=False, default="generate")
    task_name = Column(String(128), nullable=True)
    provider = Column(String(32), nullable=True)
    model = Column(String(128), nullable=True)
    prompt_preview = Column(Text, nullable=True)
    request_payload = Column(JSON, nullable=True)
    result_text = Column(Text, nullable=True)
    result_json = Column(JSON, nullable=True)
    error = Column(Text, nullable=True)
    latency_ms = Column(Float, nullable=True)
    ttft_ms = Column(Float, nullable=True)
    prompt_tokens = Column(Integer, nullable=True)
    completion_tokens = Column(Integer, nullable=True)
    tokens_per_sec = Column(Float, nullable=True)
    callback_url = Column(String(512), nullable=True)
    created_at = Column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)


class AIInferenceLog(Base):
    """Execution audit & telemetry log for synchronous and asynchronous inference calls."""
    __tablename__ = "ai_inference_logs"

    id = Column(String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    task_name = Column(String(128), nullable=False, default="default", index=True)
    provider = Column(String(32), nullable=False)
    model = Column(String(128), nullable=False)
    mode = Column(String(32), nullable=False, default="text")  # text | json | chat
    cached = Column(Boolean, nullable=False, default=False)
    success = Column(Boolean, nullable=False, default=True, index=True)
    latency_ms = Column(Float, nullable=False, default=0.0)
    ttft_ms = Column(Float, nullable=True)
    prompt_tokens = Column(Integer, nullable=True)
    completion_tokens = Column(Integer, nullable=True)
    tokens_per_sec = Column(Float, nullable=True)
    error = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=_utcnow, nullable=False)
