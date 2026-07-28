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

class PayHuddleRequest(BaseModel):
    duration_minutes: int
    method: str  # "upi" | "razorpay"
    reference_id: str

class HuddleCheckoutRequest(BaseModel):
    duration_minutes: int

class HuddleVerifyRequest(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str
    duration_minutes: int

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
async def request_huddle(payload: HuddleRequest, current_user: User = Depends(get_current_user)):
    recipient = await User.get(payload.recipient_id)
    if not recipient:
        raise HTTPException(status_code=404, detail="Recipient user not found")
        
    if str(recipient.id) == str(current_user.id):
        raise HTTPException(status_code=400, detail="You cannot schedule a huddle with yourself")
        
    booking = HuddleBooking(
        requester_id=str(current_user.id),
        requester_name=current_user.name,
        recipient_id=str(recipient.id),
        recipient_name=recipient.name,
        proposed_time=payload.proposed_time,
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
            title="New Huddle Proposal",
            body=f"{current_user.name} proposed a huddle call with you on {time_str}.",
            notification_type="huddle"
        )
    except Exception as e:
        print(f"Failed to send huddle proposal FCM notification: {e}")
        
    return BookingResponse(
        id=str(booking.id),
        requester_id=booking.requester_id,
        requester_name=booking.requester_name or "Unknown",
        recipient_id=booking.recipient_id,
        recipient_name=booking.recipient_name or "Unknown",
        proposed_time=booking.proposed_time,
        duration_minutes=booking.duration_minutes or 0,
        cost=booking.cost or 0.0,
        status=booking.status or "proposed",
        meeting_code=booking.meeting_code,
        meeting_link=booking.meeting_link,
        type=getattr(booking, "type", "video"),
        created_at=booking.created_at or datetime.utcnow()
    )


@router.get("/{booking_id}/respond", response_class=HTMLResponse)
async def respond_huddle_proposal(
    booking_id: str,
    status: str = Query(..., regex="^(accepted|rejected)$")
):
    booking = await HuddleBooking.get(booking_id)
    if not booking:
        return HTMLResponse(
            content="<html><body><h1 style='color:red;'>Huddle Booking not found</h1></body></html>",
            status_code=404
        )
        
    if booking.status != "proposed":
        return HTMLResponse(
            content=f"<html><body><h1>Booking already processed. Current status: {booking.status.upper()}</h1></body></html>",
            status_code=400
        )
        
    booking.status = status
    await booking.save()
    
    requester = await User.get(booking.requester_id)
    base_url = os.getenv("BASE_URL", "http://localhost:3000").rstrip("/")
    
    if requester:
        subject = f"Huddle Request Response: {status.upper()}"
        if status == "accepted":
            content = f"""
            <h1>Huddle Call Proposal Accepted!</h1>
            <p>Dear <span class="accent">{requester.name}</span>,</p>
            <p><span class="accent">{booking.recipient_name}</span> has accepted your huddle request proposed for {booking.proposed_time.strftime("%d-%m-%Y %I:%M %p UTC")}.</p>
            <p>Please log in to your Huddle Desk to select the call duration and complete standard checkout to lock in the appointment.</p>
            <div style="margin-top: 30px; text-align: center;">
              <a href="{base_url}/huddle" class="btn">Proceed to Payment</a>
            </div>
            """
            try:
                await send_fcm_notification(
                    user_id=str(requester.id),
                    title="Huddle proposal accepted",
                    body=f"{booking.recipient_name} accepted your call request. Please complete payment.",
                    notification_type="huddle"
                )
            except Exception as e:
                print(f"Failed to send acceptance FCM notification: {e}")
        else:
            content = f"""
            <h1>Huddle Call Proposal Declined</h1>
            <p>Dear <span class="accent">{requester.name}</span>,</p>
            <p>Unfortunately, <span class="accent">{booking.recipient_name}</span> has declined your huddle call request proposed for {booking.proposed_time.strftime("%d-%m-%Y %I:%M %p UTC")}.</p>
            <p>Feel free to propose a different time or reach out to other verified peers in the ecosystem.</p>
            """
            try:
                await send_fcm_notification(
                    user_id=str(requester.id),
                    title="Huddle proposal declined",
                    body=f"{booking.recipient_name} declined your call request.",
                    notification_type="huddle"
                )
            except Exception as e:
                print(f"Failed to send rejection FCM notification: {e}")
            
        from app.services.email_service import save_and_log_email
        try:
            save_and_log_email(requester.email, subject, content)
        except Exception as e:
            print(f"Failed to email response notification: {e}")
            
    message = "Request accepted successfully. Requester has been notified." if status == "accepted" else "Request declined successfully."
    accent_color = "#10b981" if status == "accepted" else "#ef4444"
    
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
          max-width: 400px;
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
        <a href="{base_url}/dashboard" class="btn">Go to Dashboard</a>
      </div>
    </body>
    </html>
    """
    return HTMLResponse(content=html_content)


@router.post("/{booking_id}/create-checkout")
async def create_huddle_checkout(
    booking_id: str,
    body: HuddleCheckoutRequest,
    user: User = Depends(get_current_user)
):
    booking = await HuddleBooking.get(booking_id)
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.status != "accepted":
        raise HTTPException(status_code=400, detail=f"Booking is not accepted. Status: {booking.status}")
    if str(booking.requester_id) != str(user.id):
        raise HTTPException(status_code=403, detail="Unauthorized")
        
    cost = float(body.duration_minutes * 100)
    
    from app.services.razorpay_service import create_razorpay_order
    order = await create_razorpay_order(
        amount=cost,
        receipt=booking_id,
        notes={"type": "huddle_payment", "booking_id": booking_id, "duration_minutes": body.duration_minutes}
    )
    
    return {
        "gateway": "razorpay",
        "order_id": order["id"],
        "amount": order["amount"],
        "key_id": order["key_id"],
        "company_name": f"Huddle Call with {booking.recipient_name}",
        "simulated": False
    }


@router.post("/{booking_id}/verify-payment", response_model=BookingResponse)
async def verify_huddle_payment(
    booking_id: str,
    body: HuddleVerifyRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    booking = await HuddleBooking.get(booking_id)
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.status != "accepted":
        raise HTTPException(status_code=400, detail=f"Booking is not accepted. Status: {booking.status}")
    if str(booking.requester_id) != str(current_user.id):
        raise HTTPException(status_code=403, detail="Unauthorized")
        
    from app.services.razorpay_service import verify_razorpay_signature
    is_valid = verify_razorpay_signature(
        razorpay_order_id=body.razorpay_order_id,
        razorpay_payment_id=body.razorpay_payment_id,
        razorpay_signature=body.razorpay_signature
    )
    if not is_valid:
        raise HTTPException(status_code=400, detail="Invalid signature. Payment verification failed.")
        
    cost = float(body.duration_minutes * 100)
    room_code = generate_room_code()
    meeting_link = f"/huddle/{room_code}"
    
    booking.duration_minutes = body.duration_minutes
    booking.cost = cost
    booking.status = "paid"
    booking.meeting_code = room_code
    booking.meeting_link = meeting_link
    await booking.save()
    
    await create_db_room(
        creator_id=str(current_user.id),
        room_code=room_code,
        room_type=booking.type if hasattr(booking, "type") and booking.type else "video",
        duration_minutes=body.duration_minutes
    )
    
    tx = Transaction(
        user_id=str(current_user.id),
        amount=-cost,
        type="huddle_payment",
        method="razorpay",
        reference_id=body.razorpay_payment_id,
        status="success"
    )
    db.add(tx)
    db.commit()
    db.refresh(tx)
    
    # Notify both users via confirmation emails
    await _send_huddle_notifications(booking, current_user, cost, room_code)
    
    return BookingResponse(
        id=str(booking.id),
        requester_id=booking.requester_id,
        requester_name=booking.requester_name or "Unknown",
        recipient_id=booking.recipient_id,
        recipient_name=booking.recipient_name or "Unknown",
        proposed_time=booking.proposed_time,
        duration_minutes=booking.duration_minutes or 0,
        cost=booking.cost or 0.0,
        status=booking.status or "paid",
        meeting_code=booking.meeting_code,
        meeting_link=booking.meeting_link,
        type=booking.type if hasattr(booking, "type") and booking.type else "video",
        created_at=booking.created_at or datetime.utcnow()
    )


@router.post("/{booking_id}/pay", response_model=BookingResponse)
async def pay_huddle_booking(
    booking_id: str,
    payload: PayHuddleRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    """Fallback payment endpoint for mobile apps supporting direct UPI."""
    booking = await HuddleBooking.get(booking_id)
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
        
    if booking.status != "accepted":
        raise HTTPException(status_code=400, detail=f"Booking cannot be paid. Status is: {booking.status}")
        
    if str(booking.requester_id) != str(current_user.id):
        raise HTTPException(status_code=403, detail="You can only pay for bookings you requested")
        
    if payload.duration_minutes <= 0:
        raise HTTPException(status_code=400, detail="Duration must be positive")
        
    cost = float(payload.duration_minutes * 100)
    
    # Direct UPI payment from mobile app
    tx = Transaction(
        user_id=str(current_user.id),
        amount=-cost,
        type="huddle_payment",
        method=payload.method,
        reference_id=payload.reference_id,
        status="success"
    )
    db.add(tx)
    db.commit()
    db.refresh(tx)
    
    room_code = generate_room_code()
    meeting_link = f"/huddle/{room_code}"
    
    booking.duration_minutes = payload.duration_minutes
    booking.cost = cost
    booking.status = "paid"
    booking.meeting_code = room_code
    booking.meeting_link = meeting_link
    await booking.save()
    
    await create_db_room(
        creator_id=str(current_user.id),
        room_code=room_code,
        room_type=booking.type if hasattr(booking, "type") and booking.type else "video",
        duration_minutes=payload.duration_minutes
    )
    
    await _send_huddle_notifications(booking, current_user, cost, room_code)
    
    return BookingResponse(
        id=str(booking.id),
        requester_id=booking.requester_id,
        requester_name=booking.requester_name or "Unknown",
        recipient_id=booking.recipient_id,
        recipient_name=booking.recipient_name or "Unknown",
        proposed_time=booking.proposed_time,
        duration_minutes=booking.duration_minutes or 0,
        cost=booking.cost or 0.0,
        status=booking.status or "paid",
        meeting_code=booking.meeting_code,
        meeting_link=booking.meeting_link,
        type=booking.type if hasattr(booking, "type") and booking.type else "video",
        created_at=booking.created_at or datetime.utcnow()
    )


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
        if b.status == "paid" and b.meeting_code:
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
                    body=f"Your call with {requester.name} is paid and confirmed.",
                    notification_type="huddle"
                )
            except Exception as e:
                print(f"Failed to send recipient FCM: {e}")
                
            try:
                await send_fcm_notification(
                    user_id=str(requester.id),
                    title="Huddle confirmed",
                    body=f"Your call with {booking.recipient_name} is paid and confirmed.",
                    notification_type="huddle"
                )
            except Exception as e:
                print(f"Failed to send requester FCM: {e}")
    except Exception as e:
        print(f"Failed to send confirmation emails: {e}")
