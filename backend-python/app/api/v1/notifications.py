"""
FounderHQ Notifications API
Provides real-time in-app notification inbox, unread counts, and read state management.
"""

from datetime import datetime, timezone
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from app.models.user import User
from app.models.notification import Notification
from app.auth import get_optional_user

router = APIRouter(prefix="/notifications", tags=["notifications"])


class NotificationResponse(BaseModel):
    id: str
    title: str
    content: str
    type: str
    link: Optional[str] = None
    read: bool
    created_at: datetime
    time_ago: Optional[str] = None


class NotificationsListResponse(BaseModel):
    notifications: List[NotificationResponse]
    unread_count: int
    total: int


def _format_time_ago(dt: datetime) -> str:
    """Produce human-friendly relative time strings (e.g. 5m ago, 2h ago, 3d ago)."""
    now = datetime.now(timezone.utc)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    delta = now - dt
    total_seconds = int(delta.total_seconds())

    if total_seconds < 60:
        return "Just now"
    elif total_seconds < 3600:
        mins = total_seconds // 60
        return f"{mins}m ago"
    elif total_seconds < 86400:
        hours = total_seconds // 3600
        return f"{hours}h ago"
    elif total_seconds < 604800:
        days = total_seconds // 86400
        return f"{days}d ago"
    else:
        return dt.strftime("%b %d")


def _map_notification(n: Notification) -> NotificationResponse:
    return NotificationResponse(
        id=str(n.id),
        title=n.title,
        content=n.content,
        type=n.type or "general",
        link=n.link,
        read=n.read,
        created_at=n.created_at,
        time_ago=_format_time_ago(n.created_at)
    )


@router.get("", response_model=NotificationsListResponse)
@router.get("/", response_model=NotificationsListResponse)
async def list_notifications(
    limit: int = Query(50, ge=1, le=200),
    unread_only: bool = Query(False),
    user: Optional[User] = Depends(get_optional_user)
):
    """
    Fetch in-app notifications for the user, with unread badge count and relative timestamps.
    Falls back gracefully to latest system alerts if unauthenticated in dev preview.
    """
    if user:
        user_id_str = str(user.id)
        # Count unread (exclude huddle notifications)
        unread_count = await Notification.find(
            Notification.user_id == user_id_str,
            Notification.read == False,
            Notification.type != "huddle",
        ).count()
        
        query = Notification.find(
            Notification.user_id == user_id_str,
            Notification.type != "huddle",
        )
        if unread_only:
            query = query.find(Notification.read == False)
    else:
        # Development / preview fallback: show most recent system notifications
        unread_count = await Notification.find(
            Notification.read == False,
            Notification.type != "huddle",
        ).count()
        query = Notification.find(Notification.type != "huddle")
        if unread_only:
            query = query.find(Notification.read == False)

    notifs = await query.sort("-created_at").limit(limit).to_list()
    items = [_map_notification(n) for n in notifs]
    
    return NotificationsListResponse(
        notifications=items,
        unread_count=unread_count,
        total=len(items)
    )


@router.post("/{notif_id}/read")
async def mark_notification_read(
    notif_id: str,
    user: Optional[User] = Depends(get_optional_user)
):
    """Mark a single notification as read."""
    notif = await Notification.get(notif_id)
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
        
    notif.read = True
    await notif.save()
    return {"status": "success", "id": notif_id, "read": True}


@router.post("/mark-all-read")
async def mark_all_notifications_read(
    user: Optional[User] = Depends(get_optional_user)
):
    """Mark all unread notifications as read for current user."""
    if user:
        user_id_str = str(user.id)
        unread_notifs = await Notification.find(
            Notification.user_id == user_id_str,
            Notification.read == False
        ).to_list()
    else:
        unread_notifs = await Notification.find(Notification.read == False).to_list()

    for n in unread_notifs:
        n.read = True
        await n.save()

    return {"status": "success", "marked_read_count": len(unread_notifs)}


@router.delete("/{notif_id}")
async def delete_notification(
    notif_id: str,
    user: Optional[User] = Depends(get_optional_user)
):
    """Delete a single notification."""
    notif = await Notification.get(notif_id)
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
        
    await notif.delete()
    return {"status": "success", "id": notif_id, "deleted": True}


@router.post("/test")
async def trigger_test_notification(
    user: Optional[User] = Depends(get_optional_user)
):
    """Create a sample test alert and dispatch an FCM push to verify mobile delivery."""
    from app.services import fcm_service

    user_id_str = str(user.id) if user else "test_founder_1"
    title = "Institutional Alert Test"
    content = "Dual-channel notification engine is operational: in-app telemetry & mobile push active."

    test_notif = Notification(
        user_id=user_id_str,
        title=title,
        content=content,
        type="general",
        link="/safe",
        read=False
    )
    await test_notif.insert()

    fcm_sent = False
    has_fcm_token = bool(getattr(user, "fcm_token", None)) if user else False
    if user:
        fcm_sent = await fcm_service.send_fcm_notification(
            user_id=user_id_str,
            title=title,
            body=content,
            notification_type="general",
            data={"link": "/safe"},
            persist_in_app=False,
        )

    return {
        "status": "success",
        "fcm_sent": fcm_sent,
        "has_fcm_token": has_fcm_token,
        "fcm_error": None if fcm_sent else fcm_service.LAST_FCM_ERROR,
        "notification": _map_notification(test_notif),
    }
