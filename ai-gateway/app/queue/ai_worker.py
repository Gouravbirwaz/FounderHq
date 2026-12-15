import asyncio
import json
import logging
import socket
import time
import urllib.parse
from datetime import datetime, timezone
from typing import Any, Dict, Optional

import httpx
import pika

from app.cache import gateway_cache
from app.config import AI_WORKER_PREFETCH, RABBITMQ_URL
from app.database import get_db_session, is_db_available
from app.gateway.service import ai_gateway_service
from app.models import AITask

logger = logging.getLogger("ai_gateway.worker")

AI_EXCHANGE = "ai.exchange"
AI_DLX = "ai.dlx"
AI_QUEUE = "ai_inference_queue"
AI_DLQ = "ai_dlq"
AI_ROUTING_KEY = "ai.inference.requested"
MAX_RETRIES = 3

_WORKER_STATUS: Dict[str, Any] = {
    "running": False,
    "rabbitmq_connected": False,
    "active_tasks": 0,
    "processed_tasks": 0,
    "failed_tasks": 0,
    "last_error": None,
    "started_at": None,
}


def get_worker_status() -> Dict[str, Any]:
    return dict(_WORKER_STATUS)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _is_broker_reachable(url: str, timeout: float = 0.5) -> bool:
    try:
        parsed = urllib.parse.urlparse(url)
        host = parsed.hostname or "127.0.0.1"
        if host == "localhost":
            host = "127.0.0.1"
        port = parsed.port or 5672
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.settimeout(timeout)
            return sock.connect_ex((host, port)) == 0
    except Exception:
        return False


def _setup_channel(channel: pika.adapters.blocking_connection.BlockingChannel) -> None:
    channel.exchange_declare(exchange=AI_DLX, exchange_type="topic", durable=True)
    channel.queue_declare(queue=AI_DLQ, durable=True)
    channel.queue_bind(exchange=AI_DLX, queue=AI_DLQ, routing_key="#")

    channel.exchange_declare(exchange=AI_EXCHANGE, exchange_type="topic", durable=True)
    channel.queue_declare(
        queue=AI_QUEUE,
        durable=True,
        arguments={"x-dead-letter-exchange": AI_DLX},
    )
    channel.queue_bind(exchange=AI_EXCHANGE, queue=AI_QUEUE, routing_key=AI_ROUTING_KEY)


def publish_ai_task(task_payload: Dict[str, Any]) -> bool:
    """Publish an async AI inference task to RabbitMQ ai.exchange."""
    if not _is_broker_reachable(RABBITMQ_URL):
        logger.warning("[AIWorker] RabbitMQ unreachable at %s; using async fallback.", RABBITMQ_URL)
        return False

    conn = None
    try:
        params = pika.URLParameters(RABBITMQ_URL)
        params.socket_timeout = 3
        params.blocked_connection_timeout = 3
        conn = pika.BlockingConnection(params)
        ch = conn.channel()
        _setup_channel(ch)
        ch.basic_publish(
            exchange=AI_EXCHANGE,
            routing_key=AI_ROUTING_KEY,
            body=json.dumps(task_payload, default=str),
            properties=pika.BasicProperties(
                delivery_mode=2,
                content_type="application/json",
                message_id=str(task_payload.get("task_id", "")),
            ),
        )
        return True
    except Exception as exc:
        logger.warning("[AIWorker] Failed to publish task %s: %s", task_payload.get("task_id"), exc)
        return False
    finally:
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass


def update_task_state(task_id: str, **fields: Any) -> None:
    """Update task snapshot in PostgreSQL and Redis cache."""
    snapshot = gateway_cache.get(f"ai_gateway:task:{task_id}") or {"task_id": task_id}
    snapshot.update(fields)
    snapshot["updated_at"] = _utcnow().isoformat()
    gateway_cache.set(f"ai_gateway:task:{task_id}", snapshot, ttl_seconds=3600)
    gateway_cache.publish_event(f"ai_gateway:task_events:{task_id}", snapshot)

    if is_db_available():
        try:
            with get_db_session() as db:
                row = db.query(AITask).filter(AITask.task_id == task_id).first()
                if row:
                    for key, value in fields.items():
                        if hasattr(row, key):
                            setattr(row, key, value)
                    row.updated_at = _utcnow()
                    db.commit()
        except Exception as exc:
            logger.warning("[AIWorker] PostgreSQL task update failed for %s: %s", task_id, exc)


async def process_ai_task(message: Dict[str, Any]) -> None:
    """Execute an async AI task through AIGatewayService and persist results."""
    task_id = str(message.get("task_id", ""))
    if not task_id:
        return

    _WORKER_STATUS["active_tasks"] += 1
    update_task_state(task_id, status="running")

    try:
        req_payload = message.get("request") or {}
        messages = req_payload.get("messages")
        if not messages:
            messages = [{"role": "user", "content": req_payload.get("prompt", "")}]

        task_type = message.get("task_type", "generate")
        json_mode = bool(req_payload.get("json_mode", task_type == "generate_json"))

        res = await ai_gateway_service.infer(
            messages=messages,
            task_name=req_payload.get("task_name") or task_type,
            mode="json" if json_mode else "text",
            system_instruction=req_payload.get("system_instruction"),
            model=req_payload.get("model"),
            provider=req_payload.get("provider"),
            temperature=float(req_payload.get("temperature", 0.4)),
            max_tokens=int(req_payload.get("max_tokens", 2048)),
            json_mode=json_mode,
            json_schema=req_payload.get("json_schema"),
            num_ctx=req_payload.get("num_ctx"),
            timeout_seconds=req_payload.get("timeout_seconds"),
            use_cache=bool(req_payload.get("use_cache", True)),
        )

        completed_at = _utcnow()
        update_task_state(
            task_id,
            status="completed",
            provider=res.get("provider"),
            model=res.get("model"),
            result_text=res.get("text"),
            result_json=res.get("parsed_json"),
            latency_ms=res.get("latency_ms"),
            ttft_ms=res.get("ttft_ms"),
            prompt_tokens=res.get("prompt_tokens"),
            completion_tokens=res.get("completion_tokens"),
            tokens_per_sec=res.get("tokens_per_sec"),
            completed_at=completed_at,
        )
        _WORKER_STATUS["processed_tasks"] += 1

        callback_url = message.get("callback_url")
        if callback_url:
            try:
                async with httpx.AsyncClient(timeout=5.0) as client:
                    await client.post(
                        callback_url,
                        json={
                            "task_id": task_id,
                            "status": "completed",
                            "result_text": res.get("text"),
                            "result_json": res.get("parsed_json"),
                            "model": res.get("model"),
                            "provider": res.get("provider"),
                            "latency_ms": res.get("latency_ms"),
                        },
                    )
            except Exception as cb_err:
                logger.warning("[AIWorker] Webhook delivery failed for %s: %s", task_id, cb_err)
    except Exception as exc:
        _WORKER_STATUS["failed_tasks"] += 1
        _WORKER_STATUS["last_error"] = str(exc)
        update_task_state(task_id, status="failed", error=str(exc), completed_at=_utcnow())
        raise
    finally:
        _WORKER_STATUS["active_tasks"] = max(0, _WORKER_STATUS["active_tasks"] - 1)


def start_worker() -> None:
    """Blocking RabbitMQ consumer loop (run in daemon thread)."""
    _WORKER_STATUS["running"] = True
    _WORKER_STATUS["started_at"] = _utcnow().isoformat()
    backoff = 2

    while True:
        connection = None
        try:
            params = pika.URLParameters(RABBITMQ_URL)
            params.heartbeat = 60
            params.blocked_connection_timeout = 30
            connection = pika.BlockingConnection(params)
            channel = connection.channel()
            _setup_channel(channel)
            channel.basic_qos(prefetch_count=AI_WORKER_PREFETCH)

            _WORKER_STATUS["rabbitmq_connected"] = True
            _WORKER_STATUS["last_error"] = None
            backoff = 2
            logger.info("[AIWorker] Listening on queue '%s'", AI_QUEUE)

            def on_message(ch, method, properties, body):
                headers = dict(properties.headers or {}) if properties and properties.headers else {}
                retry_count = int(headers.get("x-retry-count", 0))
                try:
                    msg = json.loads(body.decode("utf-8"))
                    asyncio.run(process_ai_task(msg))
                    ch.basic_ack(delivery_tag=method.delivery_tag)
                except Exception as exc:
                    logger.warning("[AIWorker] Task error (retry %s/%s): %s", retry_count, MAX_RETRIES, exc)
                    if retry_count < MAX_RETRIES - 1:
                        headers["x-retry-count"] = retry_count + 1
                        ch.basic_publish(
                            exchange=AI_EXCHANGE,
                            routing_key=AI_ROUTING_KEY,
                            body=body,
                            properties=pika.BasicProperties(
                                delivery_mode=2,
                                content_type="application/json",
                                headers=headers,
                            ),
                        )
                        ch.basic_ack(delivery_tag=method.delivery_tag)
                    else:
                        ch.basic_nack(delivery_tag=method.delivery_tag, requeue=False)

            channel.basic_consume(queue=AI_QUEUE, on_message_callback=on_message)
            channel.start_consuming()
        except Exception as exc:
            _WORKER_STATUS["rabbitmq_connected"] = False
            _WORKER_STATUS["last_error"] = str(exc)
            logger.info("[AIWorker] RabbitMQ unavailable (%s); retrying in %ss...", exc, backoff)
            time.sleep(backoff)
            backoff = min(30, backoff * 2)
        finally:
            try:
                if connection and connection.is_open:
                    connection.close()
            except Exception:
                pass
