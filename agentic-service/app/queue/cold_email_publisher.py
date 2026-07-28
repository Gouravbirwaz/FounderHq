import json
import pika
from app.config import RABBITMQ_URL

def get_rabbitmq_channel():
    parameters = pika.URLParameters(RABBITMQ_URL)
    connection = pika.BlockingConnection(parameters)
    channel = connection.channel()
    channel.exchange_declare(exchange="notification.exchange", exchange_type="direct", durable=True)
    return connection, channel

def publish_cold_email(user_id: str, recipient: str, subject: str, body_html: str, company_info: dict = None, smtp_config: dict = None):
    try:
        connection, channel = get_rabbitmq_channel()
        message = {
            "eventType": "email",
            "userId": user_id,
            "recipient": recipient,
            "templateId": "cold_email",
            "payload": {
                "subject": subject,
                "body": body_html,
                "company_info": company_info or {},
                "smtp_config": smtp_config or {}
            },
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
        print(f"🔗 [RabbitMQ Publisher] Successfully published cold email to {recipient}")
        connection.close()
        return True
    except Exception as e:
        print(f"❌ [RabbitMQ Publisher] Failed to publish cold email message: {e}")
        return False

