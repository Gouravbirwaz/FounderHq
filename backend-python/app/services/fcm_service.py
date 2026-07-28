import os
import firebase_admin
from firebase_admin import credentials, messaging
from app.models.user import User
from app.models.notification import Notification

# Initialize Firebase Admin SDK if service key exists
FIREBASE_INIT = False
service_key_path = os.getenv("FIREBASE_SERVICE_ACCOUNT_KEY", "firebase-service-key.json")

# Fallback: check parent directory since firebase.json might be in the root of the project
if not os.path.exists(service_key_path):
    parent_path = os.path.join("..", "firebase.json")
    if os.path.exists(parent_path):
        service_key_path = parent_path
    else:
        parent_key_path = os.path.join("..", "firebase-service-key.json")
        if os.path.exists(parent_key_path):
            service_key_path = parent_key_path

try:
    firebase_admin.get_app()
    FIREBASE_INIT = True
    print("[Firebase] Firebase Admin is already initialized.")
except ValueError:
    if os.path.exists(service_key_path):
        try:
            cred = credentials.Certificate(service_key_path)
            firebase_admin.initialize_app(cred)
            FIREBASE_INIT = True
            print(f"[Firebase] Firebase Admin initialized successfully from {service_key_path}")
        except Exception as e:
            print(f"[Firebase] [ERROR] Failed to initialize Firebase Admin: {e}")
    else:
        print(f"[Firebase] [WARNING] Firebase Service Account Key not found (checked {service_key_path}). FCM notifications will be simulated in console logs.")


async def send_fcm_notification(user_id: str, title: str, body: str, notification_type: str = "general", data: dict = None):
    """Sends notification events (in-app and push) to the RabbitMQ broker for notification-service processing."""
    user = await User.get(user_id)
    if not user:
        print(f"[Firebase] [ERROR] FCM Dispatch skipped: User {user_id} not found.")
        return False

    from app.services.queue_publisher import publish_event
    
    # Prepare payload
    payload = {
        "title": title,
        "body": body,
        "type": notification_type,
        "link": data.get("link") if data else None
    }

    # 1. Publish in-app 'app' notification event
    app_published = publish_event(
        event_type="app",
        user_id=user_id,
        recipient=user_id,
        template_id="custom",
        payload=payload
    )
    if app_published:
        print(f"✅ App notification event successfully published to queue for User {user_id}")
    else:
        print(f"❌ Failed to publish App notification event for User {user_id}")

    # 2. Publish mobile 'push' notification event (if user has a token)
    fcm_token = user.fcm_token
    if fcm_token:
        push_published = publish_event(
            event_type="push",
            user_id=user_id,
            recipient=fcm_token,
            template_id="custom",
            payload=payload
        )
        if push_published:
            print(f"✅ Push notification event successfully published to queue for Device Token {fcm_token}")
        else:
            print(f"❌ Failed to publish Push notification event for Device Token {fcm_token}")
    else:
        print(f"[Firebase] User {user.name} ({user_id}) has no registered FCM token. Skipping push dispatch.")

    return True
