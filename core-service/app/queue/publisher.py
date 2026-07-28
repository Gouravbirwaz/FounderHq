import pika
import json
from app.config import RABBITMQ_URL

def publish_event(event_type: str, user_id: str, recipient: str, template_id: str, payload: dict):
    """
    Publishes a notification event to the RabbitMQ exchange.
    
    Args:
        event_type: "email" | "push"
        user_id: UUID of the user
        recipient: Email address or FCM device token
        template_id: Key/Name of the template to use
        payload: Dictionary containing template placeholder replacements
    """
    try:
        # Connect to RabbitMQ
        parameters = pika.URLParameters(RABBITMQ_URL)
        connection = pika.BlockingConnection(parameters)
        channel = connection.channel()

        # Declare the main notification exchange (direct type)
        # In production, we declare this to ensure it exists before publishing
        channel.exchange_declare(
            exchange="notification.exchange",
            exchange_type="direct",
            durable=True
        )

        # Prepare the message content
        message = {
            "eventType": event_type,
            "userId": str(user_id),
            "recipient": recipient,
            "templateId": template_id,
            "payload": payload,
            "retryCount": 0
        }

        # Publish the message
        channel.basic_publish(
            exchange="notification.exchange",
            routing_key="notification",
            body=json.dumps(message),
            properties=pika.BasicProperties(
                delivery_mode=2, # make message persistent
                content_type="application/json"
            )
        )
        print(f"🔗 [RabbitMQ Publisher] Successfully published {event_type} event to notification.exchange for {user_id}")
        connection.close()
        return True
    except Exception as e:
        print(f"❌ [RabbitMQ Publisher] Failed to publish event: {e}")
        return False
