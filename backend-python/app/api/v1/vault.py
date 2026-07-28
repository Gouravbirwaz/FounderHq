import random
import string
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.models.user import User
from app.models.transaction import Transaction
from app.auth import get_current_user
from app.database import get_sql_db
from app.services.email_service import send_recharge_receipt_email
from app.services.fcm_service import send_fcm_notification

router = APIRouter(prefix="/vault", tags=["vault"])

# Request/Response Schemas
class RechargeRequest(BaseModel):
    amount: float
    method: str  # "razorpay" | "upi"
    reference_id: str

class TransactionResponse(BaseModel):
    id: str
    amount: float
    type: str
    method: str
    reference_id: str
    status: str
    timestamp: datetime
    receipt_number: str

class VaultBalanceResponse(BaseModel):
    cash_balance: float
    transactions: List[TransactionResponse]

# Endpoints
@router.get("/balance", response_model=VaultBalanceResponse)
async def get_vault_balance(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    # Fetch user transactions
    txs = db.query(Transaction).filter(Transaction.user_id == str(current_user.id)).order_by(Transaction.timestamp.desc()).all()
    
    tx_list = [
        TransactionResponse(
            id=str(tx.id),
            amount=tx.amount,
            type=tx.type,
            method=tx.method,
            reference_id=tx.reference_id,
            status=tx.status,
            timestamp=tx.timestamp,
            receipt_number=tx.receipt_number
        ) for tx in txs
    ]
    
    return VaultBalanceResponse(
        cash_balance=current_user.cash_balance,
        transactions=tx_list
    )


@router.post("/recharge", response_model=TransactionResponse)
async def recharge_vault(
    payload: RechargeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    if payload.amount <= 0:
        raise HTTPException(status_code=400, detail="Recharge amount must be greater than zero")
        
    # Increment user cash balance
    current_user.cash_balance += payload.amount
    await current_user.save()
    
    # Create transaction record
    tx = Transaction(
        user_id=str(current_user.id),
        amount=payload.amount,
        type="recharge",
        method=payload.method,
        reference_id=payload.reference_id,
        status="success"
    )
    db.add(tx)
    db.commit()
    db.refresh(tx)
    
    # Send confirmation email
    try:
        await send_recharge_receipt_email(
            email=current_user.email,
            name=current_user.name,
            amount=payload.amount,
            method=payload.method,
            receipt_no=tx.receipt_number,
            new_balance=current_user.cash_balance
        )
    except Exception as e:
        print(f"Failed to send recharge receipt email: {e}")
        
    # Send FCM notification
    try:
        await send_fcm_notification(
            user_id=str(current_user.id),
            title="Vault Recharged",
            body=f"Successfully recharged ₹{payload.amount:,.2f} into your vault."
        )
    except Exception as e:
        print(f"Failed to send recharge FCM notification: {e}")
        
    return TransactionResponse(
        id=str(tx.id),
        amount=tx.amount,
        type=tx.type,
        method=tx.method,
        reference_id=tx.reference_id,
        status=tx.status,
        timestamp=tx.timestamp,
        receipt_number=tx.receipt_number
    )
