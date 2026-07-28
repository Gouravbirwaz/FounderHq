import json
import os
import pika

RABBITMQ_URL = os.getenv("RABBITMQ_URL", "amqp://guest:guest@localhost:5672/")

def publish_notification_event(event_type: str, user_id: str, recipient: str, template_id: str, payload: dict):
    """
    Publishes an event to RabbitMQ for decoupled processing by notification-service.
    No direct server-to-server HTTP calls needed!
    """
    try:
        params = pika.URLParameters(RABBITMQ_URL)
        connection = pika.BlockingConnection(params)
        channel = connection.channel()

        # Ensure exchange exists
        channel.exchange_declare(exchange='notification.exchange', exchange_type='direct', durable=True)

        message = {
            "eventType": event_type,
            "userId": user_id,
            "recipient": recipient,
            "templateId": template_id,
            "payload": payload
        }

        channel.basic_publish(
            exchange='notification.exchange',
            routing_key='notification',
            body=json.dumps(message),
            properties=pika.BasicProperties(
                delivery_mode=2  # Make message persistent
            )
        )
        connection.close()
        print(f"🐇 [RabbitMQ] Published '{event_type}' event for {recipient} to 'notification.exchange'")
        return True
    except Exception as e:
        print(f"⚠️ [RabbitMQ] Failed to publish message: {e}")
        return False
