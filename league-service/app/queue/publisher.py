import json
import uuid
from datetime import datetime, timezone
from typing import Callable

import pika

from app.config import get_settings

LEAGUE_EXCHANGE = "league.events"

_TEST_SINKS: list[Callable[[str, dict], None]] = []


def register_event_sink(handler: Callable[[str, dict], None]) -> None:
    if handler not in _TEST_SINKS:
        _TEST_SINKS.append(handler)


def clear_event_sinks() -> None:
    _TEST_SINKS.clear()


def publish_league_event(routing_key: str, payload: dict) -> str:
    """Publish a domain event to RabbitMQ (topic exchange) and notify in-process sinks."""
    event_id = str(payload.get("event_id") or uuid.uuid4())
    envelope = {
        "event_id": event_id,
        "event_type": routing_key,
        "occurred_at": datetime.now(timezone.utc).isoformat(),
        **payload,
    }

    for sink in list(_TEST_SINKS):
        sink(routing_key, envelope)

    settings = get_settings()
    try:
        params = pika.URLParameters(settings.rabbitmq_url)
        params.socket_timeout = 1.5
        params.blocked_connection_timeout = 1.5
        conn = pika.BlockingConnection(params)
        ch = conn.channel()
        ch.exchange_declare(exchange=LEAGUE_EXCHANGE, exchange_type="topic", durable=True)
        ch.basic_publish(
            exchange=LEAGUE_EXCHANGE,
            routing_key=routing_key,
            body=json.dumps(envelope, default=str),
            properties=pika.BasicProperties(
                delivery_mode=2,
                content_type="application/json",
                message_id=event_id,
            ),
        )
        conn.close()
    except Exception:
        # Broker may be unavailable in isolated unit environments; sinks still observe events.
        pass

    return event_id
