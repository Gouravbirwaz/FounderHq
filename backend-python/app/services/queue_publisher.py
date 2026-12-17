import os
import json
import pika

RABBITMQ_URL = os.getenv("RABBITMQ_URL", "amqp://guest:guest@localhost:5672/")

def _open_pika_connection():
    parameters = pika.URLParameters(RABBITMQ_URL)
    parameters.socket_timeout = 2.0
    parameters.blocked_connection_timeout = 2.0
    parameters.connection_attempts = 1
    return pika.BlockingConnection(parameters)


def publish_event(event_type: str, user_id: str, recipient: str, template_id: str, payload: dict):
    """
    Publishes a notification event to the RabbitMQ exchange.
    
    Args:
        event_type: "email" | "push"
        user_id: UUID or identifier of the user (or "system" / None)
        recipient: Email address or FCM device token
        template_id: Key/Name of the template (or "raw_email")
        payload: Dictionary containing template placeholders or custom body/subject
    """
    try:
        connection = _open_pika_connection()
        channel = connection.channel()

        channel.exchange_declare(
            exchange="notification.exchange",
            exchange_type="direct",
            durable=True
        )

        message = {
            "eventType": event_type,
            "userId": str(user_id) if user_id else "system",
            "recipient": recipient,
            "templateId": template_id,
            "payload": payload,
            "retryCount": 0
        }

        channel.basic_publish(
            exchange="notification.exchange",
            routing_key="notification",
            body=json.dumps(message),
            properties=pika.BasicProperties(
                delivery_mode=2,  # make message persistent
                content_type="application/json"
            )
        )
        print(f"🔗 [RabbitMQ Publisher] Successfully published {event_type} event to notification.exchange for {user_id or recipient}")
        connection.close()
        return True
    except Exception as e:
        print(f"❌ [RabbitMQ Publisher] Failed to publish event to {RABBITMQ_URL}: {e}")
        return False


def publish_batch_events(events: list[dict]) -> int:
    """
    Publish a batch of notification events over a single RabbitMQ channel
    to notification.exchange (consuming into notification-service).
    Returns the number of messages successfully published.
    """
    if not events:
        return 0
    connection = None
    published = 0
    try:
        parameters = pika.URLParameters(RABBITMQ_URL)
        parameters.socket_timeout = 3.0
        connection = pika.BlockingConnection(parameters)
        channel = connection.channel()
        channel.exchange_declare(
            exchange="notification.exchange",
            exchange_type="direct",
            durable=True,
        )
        props = pika.BasicProperties(
            delivery_mode=2,
            content_type="application/json",
        )
        for ev in events:
            message = {
                "eventType": ev.get("event_type", "email"),
                "userId": str(ev.get("user_id") or "system"),
                "recipient": ev.get("recipient", ""),
                "templateId": ev.get("template_id", "raw_email"),
                "payload": ev.get("payload", {}),
                "retryCount": 0,
            }
            channel.basic_publish(
                exchange="notification.exchange",
                routing_key="notification",
                body=json.dumps(message),
                properties=props,
            )
            published += 1
        return published
    except Exception as e:
        print(f"❌ [RabbitMQ Batch Publisher] Failed ({published}/{len(events)} sent) to {RABBITMQ_URL}: {e}")
        return published
    finally:
        if connection is not None:
            try:
                connection.close()
            except Exception:
                pass


def publish_lead_created(lead_id: str, text: str):
    """
    Publishes a lead creation event to RabbitMQ for embedding calculation.
    """
    try:
        parameters = pika.URLParameters(RABBITMQ_URL)
        connection = pika.BlockingConnection(parameters)
        channel = connection.channel()

        # Declare exchange and queue
        channel.exchange_declare(
            exchange="recommendation.exchange",
            exchange_type="direct",
            durable=True
        )

        channel.queue_declare(queue="recommendation_leads_queue", durable=True)
        channel.queue_bind(
            exchange="recommendation.exchange",
            queue="recommendation_leads_queue",
            routing_key="lead_created"
        )

        message = {
            "lead_id": lead_id,
            "text": text
        }

        channel.basic_publish(
            exchange="recommendation.exchange",
            routing_key="lead_created",
            body=json.dumps(message),
            properties=pika.BasicProperties(
                delivery_mode=2,  # make message persistent
                content_type="application/json"
            )
        )
        print(f"🔗 [RabbitMQ Publisher] Successfully published lead_created event for lead {lead_id}")
        connection.close()
        return True
    except Exception as e:
        print(f"❌ [RabbitMQ Publisher] Failed to publish lead_created event: {e}")
        return False


def publish_user_updated(user_id: str, text: str):
    """
    Publishes a user update event to RabbitMQ for embedding calculation.
    """
    try:
        parameters = pika.URLParameters(RABBITMQ_URL)
        connection = pika.BlockingConnection(parameters)
        channel = connection.channel()

        # Declare exchange and queue
        channel.exchange_declare(
            exchange="recommendation.exchange",
            exchange_type="direct",
            durable=True
        )

        channel.queue_declare(queue="recommendation_users_queue", durable=True)
        channel.queue_bind(
            exchange="recommendation.exchange",
            queue="recommendation_users_queue",
            routing_key="user_updated"
        )

        message = {
            "user_id": user_id,
            "text": text
        }

        channel.basic_publish(
            exchange="recommendation.exchange",
            routing_key="user_updated",
            body=json.dumps(message),
            properties=pika.BasicProperties(
                delivery_mode=2,  # make message persistent
                content_type="application/json"
            )
        )
        print(f"🔗 [RabbitMQ Publisher] Successfully published user_updated event for user {user_id}")
        connection.close()
        return True
    except Exception as e:
        print(f"❌ [RabbitMQ Publisher] Failed to publish user_updated event: {e}")
        return False


def publish_lead_deleted(lead_id: str):
    """
    Publishes a lead deletion event to RabbitMQ for cache invalidation/cleanup.
    """
    try:
        parameters = pika.URLParameters(RABBITMQ_URL)
        connection = pika.BlockingConnection(parameters)
        channel = connection.channel()

        # Declare exchange
        channel.exchange_declare(
            exchange="recommendation.exchange",
            exchange_type="direct",
            durable=True
        )

        message = {
            "lead_id": lead_id
        }

        channel.basic_publish(
            exchange="recommendation.exchange",
            routing_key="lead_deleted",
            body=json.dumps(message),
            properties=pika.BasicProperties(
                delivery_mode=2,  # make message persistent
                content_type="application/json"
            )
        )
        print(f"🔗 [RabbitMQ Publisher] Successfully published lead_deleted event for lead {lead_id}")
        connection.close()
        return True
    except Exception as e:
        print(f"❌ [RabbitMQ Publisher] Failed to publish lead_deleted event: {e}")
        return False

