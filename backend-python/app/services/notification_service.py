"""
Unified notification dispatcher for FounderHQ.

Every status change in the fundraise pipeline fires through this service,
which ensures both email + FCM push + DB notification are sent.
This follows the requirement: "never rely on only one channel".
"""

import asyncio
from typing import Optional
from app.models.notification import Notification
from app.services.fcm_service import send_fcm_notification


async def send_notification(
    user_id: str,
    title: str,
    content: str,
    notification_type: str = "general",
    link: Optional[str] = None,
    email_func=None,
    email_kwargs: dict = None,
) -> None:
    """
    Send a notification through all channels by delegating to RabbitMQ:
    1. In-app & FCM Push notifications (via send_fcm_notification publishing app/push events)
    2. Email notification (via email_func publishing raw_email events)
    """
    # 0. Always persist in-app Notification in database directly
    try:
        notif = Notification(
            user_id=str(user_id),
            title=title,
            content=content,
            type=notification_type,
            link=link
        )
        await notif.insert()
        print(f"💾 Saved in-app DB notification for user {user_id}: {title}")
    except Exception as db_err:
        print(f"⚠️ Failed to persist DB notification for {user_id}: {db_err}")

    # 1. Send In-App & FCM Push notifications (delegated to RabbitMQ / FCM)
    try:
        data = {"type": notification_type}
        if link:
            data["link"] = link
        await send_fcm_notification(
            user_id=user_id,
            title=title,
            body=content,
            notification_type=notification_type,
            data=data,
            persist_in_app=False,
        )
    except Exception as e:
        print(f"❌ Failed to delegate FCM/App notification for {user_id}: {e}")

    # 2. Send email notification (delegated to RabbitMQ)
    if email_func and email_kwargs:
        try:
            await email_func(**email_kwargs)
        except Exception as e:
            print(f"❌ Failed to delegate email notification for {user_id}: {e}")

    print(f"📣 Notification dispatched to {user_id}: {title}")


async def notify_admins(
    title: str,
    content: str,
    notification_type: str = "admin",
    link: Optional[str] = None,
) -> None:
    """
    Send notification to all admin users.
    Used for internal alerts like new application submissions.
    """
    from app.models.user import User
    
    admins = await User.find(User.role == "admin").to_list()
    
    if not admins:
        print("⚠️ No admin users found. Admin notification skipped.")
        # Fallback: publish a system app notification to RabbitMQ that any admin can see
        try:
            from app.services.queue_publisher import publish_event
            publish_event(
                event_type="app",
                user_id="system",
                recipient="system",
                template_id="custom",
                payload={
                    "title": title,
                    "body": content,
                    "type": notification_type,
                    "link": link
                }
            )
        except Exception as e:
            print(f"❌ Failed to publish system fallback notification: {e}")
        return

    tasks = []
    for admin in admins:
        tasks.append(
            send_notification(
                user_id=str(admin.id),
                title=title,
                content=content,
                notification_type=notification_type,
                link=link,
            )
        )
    
    await asyncio.gather(*tasks, return_exceptions=True)
