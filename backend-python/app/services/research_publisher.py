"""
Research Intelligence RabbitMQ Publisher
Publishes research lifecycle events to research.exchange (topic) with DLX + DLQ support.
"""

import os
import json
import time
import uuid
import socket
import logging
import urllib.parse
from datetime import datetime

import pika

logger = logging.getLogger(__name__)

RABBITMQ_URL = os.getenv("RABBITMQ_URL", "amqp://guest:guest@localhost:5672/")

RESEARCH_EXCHANGE = "research.exchange"
RESEARCH_DLX = "research.dlx"
RESEARCH_QUEUE = "research_jobs_queue"
RESEARCH_DLQ = "research_dlq"
RESEARCH_EVENTS_QUEUE = "research_events_queue"
RESEARCH_ROUTING_TRIGGER = "research.requested"
RESEARCH_ROUTING_WILDCARD = "research.#"

MAX_RETRIES = 3
RETRY_DELAYS = [1, 2, 4]  # seconds (exponential backoff)


def _setup_channel(channel: pika.adapters.blocking_connection.BlockingChannel) -> None:
    """Declare the research exchange, DLX, trigger queue, audit events queue, and DLQ."""
    # Declare DLX exchange and dead-letter queue
    channel.exchange_declare(
        exchange=RESEARCH_DLX,
        exchange_type="topic",
        durable=True
    )
    channel.queue_declare(queue=RESEARCH_DLQ, durable=True)
    channel.queue_bind(
        exchange=RESEARCH_DLX,
        queue=RESEARCH_DLQ,
        routing_key="#"
    )

    # Declare main research topic exchange
    channel.exchange_declare(
        exchange=RESEARCH_EXCHANGE,
        exchange_type="topic",
        durable=True
    )

    # Declare worker trigger queue (bound specifically to research.requested to avoid feedback loops)
    channel.queue_declare(
        queue=RESEARCH_QUEUE,
        durable=True,
        arguments={"x-dead-letter-exchange": RESEARCH_DLX}
    )
    channel.queue_bind(
        exchange=RESEARCH_EXCHANGE,
        queue=RESEARCH_QUEUE,
        routing_key=RESEARCH_ROUTING_TRIGGER
    )

    # Declare lifecycle telemetry queue for all research.* events
    channel.queue_declare(
        queue=RESEARCH_EVENTS_QUEUE,
        durable=True,
        arguments={"x-dead-letter-exchange": RESEARCH_DLX}
    )
    channel.queue_bind(
        exchange=RESEARCH_EXCHANGE,
        queue=RESEARCH_EVENTS_QUEUE,
        routing_key=RESEARCH_ROUTING_WILDCARD
    )


def _is_broker_reachable(url: str, timeout: float = 0.5) -> bool:
    """Fast TCP probe to avoid blocking API requests when RabbitMQ is offline."""
    try:
        parsed = urllib.parse.urlparse(url)
        host = parsed.hostname or "localhost"
        if host == "localhost":
            host = "127.0.0.1"
        port = parsed.port or 5672
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.settimeout(timeout)
            return sock.connect_ex((host, port)) == 0
    except Exception:
        return False


def publish_research_event(
    event_type: str,
    job_id: str,
    founder_id: str,
    payload: dict,
    startup_id: str = None,
    agent_id: str = None,
    execution_id: str = None,
    status: str = None,
    progress: int = None,
) -> bool:
    """
    Publish a research lifecycle event to RabbitMQ research.exchange.
    Retries up to 3 times with exponential backoff (1s, 2s, 4s).
    """
    if not _is_broker_reachable(RABBITMQ_URL):
        logger.warning(
            "[Research Publisher] RabbitMQ broker unreachable at %s; skipping publish for '%s' job %s",
            RABBITMQ_URL, event_type, job_id
        )
        return False

    message = {
        "event_id": str(uuid.uuid4()),
        "event_type": event_type,
        "job_id": job_id,
        "founder_id": founder_id,
        "startup_id": startup_id,
        "agent_id": agent_id,
        "status": status,
        "progress": progress,
        "timestamp": datetime.utcnow().isoformat() + "Z",
        "execution_id": execution_id or str(uuid.uuid4()),
        "payload": payload,
    }

    for attempt in range(MAX_RETRIES):
        try:
            parameters = pika.URLParameters(RABBITMQ_URL)
            parameters.socket_timeout = 3
            parameters.blocked_connection_timeout = 3
            connection = pika.BlockingConnection(parameters)
            channel = connection.channel()

            _setup_channel(channel)

            channel.basic_publish(
                exchange=RESEARCH_EXCHANGE,
                routing_key=event_type,
                body=json.dumps(message),
                properties=pika.BasicProperties(
                    delivery_mode=2,  # persistent
                    content_type="application/json",
                    message_id=message["event_id"],
                )
            )

            logger.info(
                "[Research Publisher] Published '%s' event for job %s (attempt %d)",
                event_type, job_id, attempt + 1
            )
            connection.close()
            return True

        except Exception as exc:
            logger.warning(
                "[Research Publisher] Attempt %d/%d failed for event '%s' job %s: %s",
                attempt + 1, MAX_RETRIES, event_type, job_id, exc
            )
            if attempt < MAX_RETRIES - 1:
                time.sleep(RETRY_DELAYS[attempt])
            else:
                logger.error(
                    "[Research Publisher] All %d attempts failed for event '%s' job %s.",
                    MAX_RETRIES, event_type, job_id
                )

    return False
