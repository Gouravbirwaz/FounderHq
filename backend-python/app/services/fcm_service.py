import asyncio
import os
from pathlib import Path
import firebase_admin
from firebase_admin import credentials, messaging
from app.models.user import User
from app.models.notification import Notification

_BACKEND_ROOT = Path(__file__).resolve().parents[2]
_CANDIDATE_KEY_PATHS = [
    os.getenv("FIREBASE_SERVICE_ACCOUNT_KEY", ""),
    str(_BACKEND_ROOT / "firebase-service-key.json"),
    "firebase-service-key.json",
    os.path.join("..", "firebase-service-key.json"),
]

FIREBASE_INIT = False
LAST_FCM_ERROR: str | None = None
service_key_path = next((p for p in _CANDIDATE_KEY_PATHS if p and os.path.exists(p)), "")

try:
    firebase_admin.get_app()
    FIREBASE_INIT = True
    print("[Firebase] Firebase Admin is already initialized.")
except ValueError:
    if service_key_path:
        try:
            cred = credentials.Certificate(service_key_path)
            firebase_admin.initialize_app(cred)
            FIREBASE_INIT = True
            print(f"[Firebase] Firebase Admin initialized successfully from {service_key_path}")
        except Exception as e:
            print(f"[Firebase] [ERROR] Failed to initialize Firebase Admin: {e}")
    else:
        print("[Firebase] [WARNING] Firebase Service Account Key not found. FCM push will be skipped.")


async def send_fcm_notification(
    user_id: str,
    title: str,
    body: str,
    notification_type: str = "general",
    data: dict = None,
    persist_in_app: bool = True,
):
    """
    Persists an in-app notification (unless persist_in_app=False) and dispatches
    a high-priority FCM push directly to the user's registered device token.
    """
    global LAST_FCM_ERROR
    user = await User.get(user_id)
    if not user:
        print(f"[Firebase] [ERROR] FCM Dispatch skipped: User {user_id} not found.")
        return False

    link = data.get("link") if isinstance(data, dict) else None

    # 1. Persist in-app notification directly (non-fatal)
    if persist_in_app:
        try:
            notif = Notification(
                user_id=str(user.id),
                title=title,
                content=body,
                type=notification_type,
                link=link,
            )
            await notif.insert()
        except Exception as db_err:
            print(f"[Firebase] In-app notification persist warning: {db_err}")

    # 2. Direct FCM Dispatch via firebase-admin
    fcm_token = getattr(user, "fcm_token", None)
    fcm_sent = False
    if not FIREBASE_INIT:
        print(f"[Firebase] FCM skipped for user {user_id}: Firebase Admin not initialized.")
        return False

    if fcm_token:
        try:
            str_data = {
                "type": str(notification_type),
                "title": str(title),
                "body": str(body),
            }
            if isinstance(data, dict):
                for k, v in data.items():
                    if v is not None:
                        str_data[str(k)] = str(v)

            msg = messaging.Message(
                token=fcm_token,
                notification=messaging.Notification(title=title, body=body),
                android=messaging.AndroidConfig(
                    priority="high",
                    notification=messaging.AndroidNotification(
                        channel_id="founderhq_high_priority",
                        sound="default",
                        priority="high",
                        default_sound=True,
                    ),
                ),
                apns=messaging.APNSConfig(
                    payload=messaging.APNSPayload(
                        aps=messaging.Aps(
                            alert=messaging.ApsAlert(title=title, body=body),
                            sound="default",
                        )
                    )
                ),
                data=str_data,
            )
            msg_id = await asyncio.to_thread(messaging.send, msg)
            fcm_sent = True
            LAST_FCM_ERROR = None
            print(f"[Firebase] Direct FCM push sent to user {user_id}: {msg_id}")
        except (messaging.UnregisteredError, messaging.SenderIdMismatchError) as token_err:
            LAST_FCM_ERROR = f"{type(token_err).__name__}: {token_err}"
            print(f"[Firebase] Clearing invalid/unregistered FCM token for user {user_id}: {token_err}")
            try:
                user.fcm_token = None
                await user.save()
            except Exception:
                pass
        except Exception as e:
            LAST_FCM_ERROR = f"{type(e).__name__}: {e}"
            print(f"[Firebase] Direct FCM send failed for user {user_id}: {e}")
    else:
        print(f"[Firebase] User {getattr(user, 'name', user_id)} ({user_id}) has no registered FCM token.")

    return fcm_sent
