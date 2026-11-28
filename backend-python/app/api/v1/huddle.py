import random
import string
import os
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, HTTPException, Depends, status, Query
from fastapi.responses import HTMLResponse
from pydantic import BaseModel

from app.models.user import User
from app.models.transaction import Transaction
from app.models.huddle_booking import HuddleBooking
from app.models.notification import Notification
from app.auth import get_current_user
from app.database import client, get_sql_db
from sqlalchemy.orm import Session
from app.services.email_service import (
    send_huddle_proposal_email,
    send_huddle_confirmation_email,
)
from app.services.fcm_service import send_fcm_notification

router = APIRouter(prefix="/huddle", tags=["huddle"])

# Request/Response Schemas
class HuddleRequest(BaseModel):
    recipient_id: str
    proposed_time: datetime
    type: str = "video"  # "voice" | "video"
    duration_minutes: int = 30

class HuddleRespondRequest(BaseModel):
    status: str  # "accepted" | "rejected"

class HuddleConfirmRequest(BaseModel):
    duration_minutes: int = 30

class HuddleQuotaResponse(BaseModel):
    plan: str
    plan_name: str
    used_calls: int
    monthly_limit: Optional[int] = None
    remaining_calls: Optional[int] = None
    duration_cap_minutes: Optional[int] = None
    is_unlimited: bool
    vault_balance: float = 0.0

class BookingResponse(BaseModel):
    id: str
    requester_id: str
    requester_name: str
    recipient_id: str
    recipient_name: str
    proposed_time: datetime
    duration_minutes: int
    cost: float
    status: str
    meeting_code: Optional[str]
    meeting_link: Optional[str]
    type: str = "video"
    created_at: datetime


# Helper to generate unique room codes and save them in huddle_db
def generate_room_code() -> str:
    return "".join(random.choices(string.ascii_uppercase + string.digits, k=8))

async def create_db_room(creator_id: str, room_code: str, room_type: str = "video", duration_minutes: int = 30):
    try:
        db = client["huddle_db"]
        room_doc = {
            "roomCode": room_code,
            "creatorId": creator_id,
            "type": room_type,
            "active": True,
            "participants": [creator_id],
            "durationMinutes": duration_minutes,
            "createdAt": datetime.utcnow()
        }
        await db["huddlerooms"].insert_one(room_doc)
        print(f"Registered huddle room {room_code} in huddle_db")
    except Exception as e:
        print(f"Error registering room in huddle_db: {e}")


# Endpoints
@router.post("/request", response_model=BookingResponse)
async def request_huddle(
    payload: HuddleRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    recipient = await User.get(payload.recipient_id)
    if not recipient:
        raise HTTPException(status_code=404, detail="Recipient user not found")

    if str(recipient.id) == str(current_user.id):
        raise HTTPException(status_code=400, detail="You cannot schedule a huddle with yourself")

    duration = max(15, min(180, payload.duration_minutes or 30))
    allowance = await evaluate_huddle_allowance(current_user, duration, db)
    if not allowance["allowed"]:
        raise HTTPException(status_code=403, detail=allowance["reason"])

    booking = HuddleBooking(
        requester_id=str(current_user.id),
        requester_name=current_user.name,
        recipient_id=str(recipient.id),
        recipient_name=recipient.name,
        proposed_time=payload.proposed_time,
        duration_minutes=duration,
        cost=0.0,
        status="proposed",
        type=payload.type
    )
    await booking.insert()

    time_str = payload.proposed_time.strftime("%d-%m-%Y %I:%M %p UTC")
    try:
        await send_huddle_proposal_email(
            recipient_email=recipient.email,
            recipient_name=recipient.name,
            requester_name=current_user.name,
            proposed_time=time_str,
            booking_id=str(booking.id)
        )
    except Exception as e:
        print(f"Failed to send huddle proposal email: {e}")

    try:
        await send_fcm_notification(
            user_id=str(recipient.id),
            title="New Huddle Invitation",
            body=f"{current_user.name} invited you to a {duration}m {payload.type} huddle on {time_str}.",
            notification_type="huddle"
        )
    except Exception as e:
        print(f"Failed to send huddle proposal FCM notification: {e}")

    try:
        from app.services.notification_service import send_notification
        await send_notification(
            user_id=str(recipient.id),
            title=f"Huddle Invitation from {current_user.name}",
            content=f"{current_user.name} invited you to a {duration}m {payload.type} huddle on {time_str}. Accept in Huddle to start.",
            notification_type="huddle",
            link="/huddle",
        )
    except Exception as e:
        print(f"Failed to send in-app huddle invitation notification: {e}")

    return BookingResponse(
        id=str(booking.id),
        requester_id=booking.requester_id,
        requester_name=booking.requester_name or "Unknown",
        recipient_id=booking.recipient_id,
        recipient_name=booking.recipient_name or "Unknown",
        proposed_time=booking.proposed_time,
        duration_minutes=booking.duration_minutes or duration,
        cost=0.0,
        status=booking.status or "proposed",
        meeting_code=booking.meeting_code,
        meeting_link=booking.meeting_link,
        type=getattr(booking, "type", "video"),
        created_at=booking.created_at or datetime.utcnow()
    )


async def _finalize_huddle_acceptance(booking: HuddleBooking, requester: Optional[User], db: Session) -> BookingResponse:
    """Provision the huddle room immediately on invitation acceptance based on the requester's plan."""
    duration = booking.duration_minutes or 30
    if requester is not None:
        allowance = await evaluate_huddle_allowance(requester, duration, db)
        if not allowance["allowed"]:
            raise HTTPException(status_code=403, detail=allowance["reason"])

    room_code = booking.meeting_code or generate_room_code()
    meeting_link = f"/huddle/{room_code}"

    booking.duration_minutes = duration
    booking.cost = 0.0
    booking.status = "confirmed"
    booking.meeting_code = room_code
    booking.meeting_link = meeting_link
    await booking.save()

    await create_db_room(
        creator_id=str(booking.requester_id),
        room_code=room_code,
        room_type=booking.type if hasattr(booking, "type") and booking.type else "video",
        duration_minutes=duration,
    )

    if requester:
        await _send_huddle_notifications(booking, requester, 0.0, room_code)

    return BookingResponse(
        id=str(booking.id),
        requester_id=booking.requester_id,
        requester_name=booking.requester_name or "Unknown",
        recipient_id=booking.recipient_id,
        recipient_name=booking.recipient_name or "Unknown",
        proposed_time=booking.proposed_time,
        duration_minutes=booking.duration_minutes or duration,
        cost=0.0,
        status=booking.status,
        meeting_code=booking.meeting_code,
        meeting_link=booking.meeting_link,
        type=getattr(booking, "type", "video"),
        created_at=booking.created_at or datetime.utcnow(),
    )


@router.post("/{booking_id}/respond", response_model=BookingResponse)
async def respond_huddle_in_app(
    booking_id: str,
    body: HuddleRespondRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    """In-app invitation response: recipient accepts (creates room immediately) or declines."""
    if body.status not in ("accepted", "rejected"):
        raise HTTPException(status_code=400, detail="status must be 'accepted' or 'rejected'")

    booking = await HuddleBooking.get(booking_id)
    if not booking:
        raise HTTPException(status_code=404, detail="Huddle invitation not found")
    if str(booking.recipient_id) != str(current_user.id):
        raise HTTPException(status_code=403, detail="Only the invited recipient can respond to this invitation")
    if booking.status != "proposed":
        raise HTTPException(status_code=400, detail=f"Invitation already processed ({booking.status})")

    requester = await User.get(booking.requester_id)
    if body.status == "accepted":
        return await _finalize_huddle_acceptance(booking, requester, db)

    booking.status = "rejected"
    await booking.save()
    if requester:
        try:
            await send_fcm_notification(
                user_id=str(requester.id),
                title="Huddle invitation declined",
                body=f"{booking.recipient_name} declined your huddle invitation.",
                notification_type="huddle",
            )
        except Exception:
            pass
    return BookingResponse(
        id=str(booking.id),
        requester_id=booking.requester_id,
        requester_name=booking.requester_name or "Unknown",
        recipient_id=booking.recipient_id,
        recipient_name=booking.recipient_name or "Unknown",
        proposed_time=booking.proposed_time,
        duration_minutes=booking.duration_minutes or 0,
        cost=0.0,
        status=booking.status,
        meeting_code=booking.meeting_code,
        meeting_link=booking.meeting_link,
        type=getattr(booking, "type", "video"),
        created_at=booking.created_at or datetime.utcnow(),
    )


@router.get("/{booking_id}/respond", response_class=HTMLResponse)
async def respond_huddle_proposal(
    booking_id: str,
    status: str = Query(..., regex="^(accepted|rejected)$"),
    db: Session = Depends(get_sql_db),
):
    booking = await HuddleBooking.get(booking_id)
    if not booking:
        return HTMLResponse(
            content="<html><body><h1 style='color:red;'>Huddle Booking not found</h1></body></html>",
            status_code=404
        )

    if booking.status != "proposed":
        return HTMLResponse(
            content=f"<html><body><h1>Invitation already processed. Current status: {booking.status.upper()}</h1></body></html>",
            status_code=400
        )

    requester = await User.get(booking.requester_id)
    base_url = os.getenv("BASE_URL", "http://localhost:3000").rstrip("/")

    if status == "accepted":
        try:
            res = await _finalize_huddle_acceptance(booking, requester, db)
            room_url = f"{base_url}{res.meeting_link}"
            message = f"Invitation accepted! Your Huddle room ({res.meeting_code}) is ready to join."
        except HTTPException as exc:
            return HTMLResponse(
                content=f"<html><body><h1 style='color:orange;'>Plan Limit Reached</h1><p>{exc.detail}</p></body></html>",
                status_code=exc.status_code,
            )
    else:
        booking.status = "rejected"
        await booking.save()
        room_url = f"{base_url}/huddle"
        if requester:
            try:
                await send_fcm_notification(
                    user_id=str(requester.id),
                    title="Huddle invitation declined",
                    body=f"{booking.recipient_name} declined your huddle request.",
                    notification_type="huddle"
                )
            except Exception as e:
                print(f"Failed to send rejection FCM notification: {e}")
        message = "Invitation declined successfully."

    accent_color = "#10b981" if status == "accepted" else "#ef4444"
    cta_label = "Join Huddle Room" if status == "accepted" else "Open Huddle"

    html_content = f"""
    <!DOCTYPE html>
    <html>
    <head>
      <title>FounderHQ Huddle response</title>
      <style>
        body {{
          background-color: #090a0c;
          color: #ffffff;
          font-family: sans-serif;
          display: flex;
          align-items: center;
          justify-content: center;
          height: 100vh;
          margin: 0;
        }}
        .card {{
          background: #0c0c0e;
          border: 1px solid #1e1e22;
          border-radius: 20px;
          padding: 40px;
          text-align: center;
          box-shadow: 0 10px 30px rgba(0,0,0,0.5);
          max-width: 420px;
        }}
        h1 {{ color: {accent_color}; margin-bottom: 16px; font-size: 24px; }}
        p {{ color: #a1a1aa; line-height: 1.6; font-size: 14px; }}
        .btn {{
          display: inline-block;
          margin-top: 24px;
          background: linear-gradient(135deg, #8b5cf6 0%, #06b6d4 100%);
          color: white;
          text-decoration: none;
          padding: 12px 24px;
          border-radius: 10px;
          font-weight: bold;
          font-size: 13px;
        }}
      </style>
    </head>
    <body>
      <div class="card">
        <h1>{status.upper()}</h1>
        <p>{message}</p>
        <a href="{room_url}" class="btn">{cta_label}</a>
      </div>
    </body>
    </html>
    """
    return HTMLResponse(content=html_content)


# ─── Plan & Quota Allowance Engine ──────────────────────────────────────────

async def evaluate_huddle_allowance(user: User, duration_minutes: int, db: Session) -> dict:
    from app.models.subscription import Subscription
    
    # 1. Determine active plan
    sub = db.query(Subscription).filter(
        Subscription.user_id == str(user.id),
        Subscription.status == "active"
    ).order_by(Subscription.id.desc()).first()
    
    user_plan = "free"
    if sub and sub.plan:
        user_plan = sub.plan.lower()
    elif getattr(user, "is_pro", False):
        user_plan = "pro"
    elif getattr(user, "plan", None):
        user_plan = str(user.plan).lower()
        
    now = datetime.utcnow()
    start_of_month = datetime(now.year, now.month, 1)
    used_count = await HuddleBooking.find(
        {"requester_id": str(user.id), "status": {"$in": ["confirmed", "paid", "completed"]}, "created_at": {"$gte": start_of_month}}
    ).count()

    # Scale plan: unlimited calls, no duration cap
    if user_plan == "scale":
        return {
            "allowed": True,
            "covered_by_plan": True,
            "plan": "scale",
            "plan_name": "Startup Scale",
            "cost": 0.0,
            "duration_cap": None,
            "used_calls": used_count,
            "monthly_limit": None,
            "remaining_calls": None,
            "reason": "Included in Startup Scale (Unlimited Huddles, no duration cap)"
        }

    # Pro plan: unlimited calls, 60m cap
    if user_plan == "pro":
        if duration_minutes <= 60:
            return {
                "allowed": True,
                "covered_by_plan": True,
                "plan": "pro",
                "plan_name": "Founder Pro",
                "cost": 0.0,
                "duration_cap": 60,
                "used_calls": used_count,
                "monthly_limit": None,
                "remaining_calls": None,
                "reason": "Included in Founder Pro (Unlimited Huddles, 60m cap)"
            }
        return {
            "allowed": False,
            "covered_by_plan": False,
            "plan": "pro",
            "plan_name": "Founder Pro",
            "cost": 0.0,
            "duration_cap": 60,
            "used_calls": used_count,
            "monthly_limit": None,
            "remaining_calls": None,
            "reason": f"Requested duration ({duration_minutes}m) exceeds Founder Pro's 60-minute cap. Select up to 60m or upgrade to Startup Scale."
        }

    # Free plan: 3 calls / month, 30m cap
    if used_count < 3 and duration_minutes <= 30:
        return {
            "allowed": True,
            "covered_by_plan": True,
            "plan": "free",
            "plan_name": "Starter",
            "cost": 0.0,
            "duration_cap": 30,
            "used_calls": used_count,
            "monthly_limit": 3,
            "remaining_calls": max(0, 3 - used_count),
            "reason": f"Included in Starter plan ({used_count}/3 monthly calls used, 30m cap)"
        }

    reason = (
        "Starter monthly Huddle limit reached (3 of 3 calls used). Upgrade to Founder Pro for unlimited Huddles."
        if used_count >= 3
        else f"Requested duration ({duration_minutes}m) exceeds Starter plan's 30-minute cap. Select up to 30m or upgrade to Founder Pro."
    )
    return {
        "allowed": False,
        "covered_by_plan": False,
        "plan": "free",
        "plan_name": "Starter",
        "cost": 0.0,
        "duration_cap": 30,
        "used_calls": used_count,
        "monthly_limit": 3,
        "remaining_calls": max(0, 3 - used_count),
        "reason": reason
    }


@router.get("/quota", response_model=HuddleQuotaResponse)
async def get_huddle_quota(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    """Retrieve current user's monthly huddle quota and remaining plan allowance."""
    allowance = await evaluate_huddle_allowance(current_user, 30, db)
    return HuddleQuotaResponse(
        plan=allowance["plan"],
        plan_name=allowance["plan_name"],
        used_calls=allowance["used_calls"],
        monthly_limit=allowance["monthly_limit"],
        remaining_calls=allowance["remaining_calls"],
        duration_cap_minutes=allowance["duration_cap"],
        is_unlimited=(allowance["plan"] in ["pro", "scale"]),
        vault_balance=0.0,
    )


@router.post("/{booking_id}/confirm", response_model=BookingResponse)
async def confirm_huddle_under_plan(
    booking_id: str,
    body: HuddleConfirmRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    """Confirm any legacy accepted booking under the user's active subscription plan."""
    booking = await HuddleBooking.get(booking_id)
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.status not in ("accepted", "proposed"):
        raise HTTPException(status_code=400, detail=f"Booking cannot be confirmed. Current status: {booking.status}")
    if str(booking.requester_id) != str(current_user.id):
        raise HTTPException(status_code=403, detail="Unauthorized")

    booking.duration_minutes = body.duration_minutes or booking.duration_minutes or 30
    return await _finalize_huddle_acceptance(booking, current_user, db)


@router.get("/bookings", response_model=List[BookingResponse])
async def get_huddle_bookings(current_user: User = Depends(get_current_user)):
    from datetime import timedelta
    user_id_str = str(current_user.id)
    bookings = await HuddleBooking.find(
        {"$or": [{"requester_id": user_id_str}, {"recipient_id": user_id_str}]}
    ).sort("-proposed_time").to_list()
    
    db = client["huddle_db"]
    filtered_bookings = []
    
    for b in bookings:
        if b.status in ("confirmed", "paid") and b.meeting_code:
            try:
                room = await db["huddlerooms"].find_one({"roomCode": b.meeting_code})
                if room:
                    is_active = room.get("active", True)
                    started_at = room.get("startedAt")
                    duration = room.get("durationMinutes", 30)
                    
                    if not is_active:
                        b.status = "completed"
                        await b.save()
                    elif started_at:
                        now = datetime.utcnow()
                        if now - started_at > timedelta(minutes=duration):
                            b.status = "completed"
                            await b.save()
                            await db["huddlerooms"].update_one(
                                {"roomCode": b.meeting_code},
                                {"$set": {"active": False, "endedAt": now}}
                            )
            except Exception as e:
                print(f"Error checking room status: {e}")
        
        if b.status not in ["completed", "rejected"]:
            filtered_bookings.append(b)
            
    return [
        BookingResponse(
            id=str(b.id),
            requester_id=b.requester_id,
            requester_name=b.requester_name or "Unknown",
            recipient_id=b.recipient_id,
            recipient_name=b.recipient_name or "Unknown",
            proposed_time=b.proposed_time,
            duration_minutes=b.duration_minutes or 0,
            cost=b.cost or 0.0,
            status=b.status or "proposed",
            meeting_code=b.meeting_code,
            meeting_link=b.meeting_link,
            type=b.type if hasattr(b, "type") and b.type else "video",
            created_at=b.created_at or datetime.utcnow()
        ) for b in filtered_bookings
    ]


@router.get("/notifications")
async def get_notifications(current_user: User = Depends(get_current_user)):
    """In-app notifications fetch (moved from vault)"""
    notifs = await Notification.find(
        Notification.user_id == str(current_user.id),
        Notification.read == False
    ).sort("-created_at").to_list()
    
    return [{
        "id": str(n.id),
        "title": n.title,
        "content": n.content,
        "type": n.type,
        "read": n.read,
        "created_at": n.created_at
    } for n in notifs]


@router.post("/notifications/{notif_id}/read")
async def read_notification(notif_id: str, current_user: User = Depends(get_current_user)):
    """In-app notification read confirm (moved from vault)"""
    notif = await Notification.get(notif_id)
    if not notif or notif.user_id != str(current_user.id):
        raise HTTPException(status_code=404, detail="Notification not found")
        
    notif.read = True
    await notif.save()
    return {"status": "success"}


# Helper notification dispatcher
async def _send_huddle_notifications(booking, requester, cost, room_code):
    recipient = await User.get(booking.recipient_id)
    time_str = booking.proposed_time.strftime("%d-%m-%Y %I:%M %p UTC")
    base_url = os.getenv("BASE_URL", "http://localhost:3000").rstrip("/")
    full_room_url = f"{base_url}/huddle/{room_code}"
    
    try:
        await send_huddle_confirmation_email(
            email=requester.email,
            name=requester.name,
            counterparty_name=booking.recipient_name,
            proposed_time=time_str,
            duration=booking.duration_minutes,
            cost=cost,
            link=full_room_url
        )
        
        if recipient:
            await send_huddle_confirmation_email(
                email=recipient.email,
                name=recipient.name,
                counterparty_name=requester.name,
                proposed_time=time_str,
                duration=booking.duration_minutes,
                cost=cost,
                link=full_room_url
            )
            
            try:
                await send_fcm_notification(
                    user_id=str(recipient.id),
                    title="Huddle confirmed",
                    body=f"Your call with {requester.name} is confirmed and ready to join.",
                    notification_type="huddle"
                )
            except Exception as e:
                print(f"Failed to send recipient FCM: {e}")

            try:
                await send_fcm_notification(
                    user_id=str(requester.id),
                    title="Huddle confirmed",
                    body=f"Your call with {booking.recipient_name} is confirmed and ready to join.",
                    notification_type="huddle"
                )
            except Exception as e:
                print(f"Failed to send requester FCM: {e}")

        # Dispatch In-App DB Notifications for TopBar
        try:
            from app.services.notification_service import send_notification
            await send_notification(
                user_id=str(requester.id),
                title=f"Huddle Confirmed: {booking.recipient_name}",
                content=f"Your {booking.duration_minutes}m meeting with {booking.recipient_name} is confirmed for {time_str}.",
                notification_type="huddle",
                link=f"/huddle/{room_code}"
            )
            if recipient:
                await send_notification(
                    user_id=str(recipient.id),
                    title=f"Huddle Confirmed: {requester.name}",
                    content=f"Your {booking.duration_minutes}m meeting with {requester.name} is confirmed for {time_str}.",
                    notification_type="huddle",
                    link=f"/huddle/{room_code}"
                )
        except Exception as notif_err:
            print(f"Failed to record in-app huddle DB notifications: {notif_err}")
    except Exception as e:
        print(f"Failed to send confirmation emails: {e}")
