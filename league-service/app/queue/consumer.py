"""Idempotent RabbitMQ consumer with 3-tier TTL retry and dead-letter queue."""

import json
import uuid
from datetime import datetime, timezone
from typing import Any, Callable, Optional

import pika
from sqlalchemy.exc import IntegrityError

from app.config import get_settings
from app.models.league import ProcessedEvent
from app.queue.publisher import LEAGUE_EXCHANGE
from app.services.scoring import recompute_entry_score, recompute_monthly_scores

SCORING_QUEUE = "league.scoring.q"
DLX_EXCHANGE = "league.events.dlx"
DLQ_QUEUE = "league.scoring.dlq"
RETRY_TIERS = (
    ("league.scoring.retry.10s", 10_000),
    ("league.scoring.retry.30s", 30_000),
    ("league.scoring.retry.60s", 60_000),
)
MAX_RETRIES = len(RETRY_TIERS)
SUPPORTED_ROUTING_KEYS = ("document.verified", "company.verified", "score.monthly_tick")


def declare_scoring_topology(channel: Any) -> None:
    """Declare topic exchange, retry queues, and dead-letter queue matching repo pattern."""
    channel.exchange_declare(exchange=LEAGUE_EXCHANGE, exchange_type="topic", durable=True)
    channel.exchange_declare(exchange=DLX_EXCHANGE, exchange_type="topic", durable=True)

    channel.queue_declare(
        queue=SCORING_QUEUE,
        durable=True,
        arguments={
            "x-dead-letter-exchange": DLX_EXCHANGE,
        },
    )
    for rk in SUPPORTED_ROUTING_KEYS:
        channel.queue_bind(queue=SCORING_QUEUE, exchange=LEAGUE_EXCHANGE, routing_key=rk)

    for retry_queue, ttl_ms in RETRY_TIERS:
        channel.queue_declare(
            queue=retry_queue,
            durable=True,
            arguments={
                "x-message-ttl": ttl_ms,
                "x-dead-letter-exchange": LEAGUE_EXCHANGE,
            },
        )

    channel.queue_declare(queue=DLQ_QUEUE, durable=True)
    channel.queue_bind(queue=DLQ_QUEUE, exchange=DLX_EXCHANGE, routing_key="#")


def _route_retry_or_dlq(
    raw_body: bytes,
    retry_count: int,
    routing_key: str,
    channel: Any = None,
) -> str:
    if retry_count < MAX_RETRIES:
        retry_queue, _ttl = RETRY_TIERS[retry_count]
        if channel is not None:
            channel.basic_publish(
                exchange="",
                routing_key=retry_queue,
                body=raw_body,
                properties=pika.BasicProperties(
                    delivery_mode=2,
                    content_type="application/json",
                    headers={"x-retry-count": retry_count + 1, "x-orig-routing-key": routing_key},
                ),
            )
        return "retry_scheduled"

    if channel is not None:
        channel.basic_publish(
            exchange=DLX_EXCHANGE,
            routing_key=routing_key or "dead_letter",
            body=raw_body,
            properties=pika.BasicProperties(
                delivery_mode=2,
                content_type="application/json",
                headers={"x-retry-count": retry_count, "x-failed": True},
            ),
        )
    return "dead_lettered"


def handle_league_message(
    raw_body: bytes,
    session_factory: Callable[[], Any],
    retry_count: int = 0,
    channel: Any = None,
    recompute_fn: Optional[Callable[..., Any]] = None,
) -> str:
    """Process one RabbitMQ delivery idempotently with bounded retries and DLQ routing."""
    try:
        envelope = json.loads(raw_body.decode("utf-8"))
        event_id = str(envelope["event_id"])
        event_type = str(envelope["event_type"])
    except Exception:
        # Malformed payloads cannot succeed on retry; send straight to DLQ
        if channel is not None:
            channel.basic_publish(
                exchange=DLX_EXCHANGE,
                routing_key="malformed",
                body=raw_body,
                properties=pika.BasicProperties(delivery_mode=2),
            )
        return "dead_lettered"

    settings = get_settings()
    scorer = recompute_fn or recompute_entry_score

    try:
        with session_factory() as db:
            already = db.query(ProcessedEvent).filter(ProcessedEvent.event_id == event_id).first()
            if already:
                return "duplicate_skipped"

            if event_type in ("document.verified", "company.verified"):
                raw_entry_id = envelope.get("entry_id")
                if not raw_entry_id:
                    raise ValueError("Missing entry_id in verification event")
                scorer(db, uuid.UUID(str(raw_entry_id)), settings, reason=event_type)
            elif event_type == "score.monthly_tick":
                recompute_monthly_scores(db, settings)
            else:
                return "ignored"

            db.add(
                ProcessedEvent(
                    event_id=event_id,
                    routing_key=event_type,
                    processed_at=datetime.now(timezone.utc),
                )
            )
            try:
                db.commit()
            except IntegrityError:
                db.rollback()
                return "duplicate_skipped"
        return "processed"
    except Exception:
        return _route_retry_or_dlq(
            raw_body=raw_body,
            retry_count=retry_count,
            routing_key=event_type,
            channel=channel,
        )
