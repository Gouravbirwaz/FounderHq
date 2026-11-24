import io
import mimetypes
from datetime import datetime
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Form, Query, Request
from fastapi.responses import StreamingResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.models.user import User
from app.models.transaction import Transaction
from app.models.vault_document import VaultDocument, VaultAuditLog
from app.auth import get_current_user
from app.database import get_sql_db
from app.services.email_service import send_recharge_receipt_email
from app.services.fcm_service import send_fcm_notification
from app.services import vault_service

router = APIRouter(prefix="/vault", tags=["vault"])


# ─── Pydantic Schemas ─────────────────────────────────────────────────────────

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

class VaultNoteRequest(BaseModel):
    title: str
    content: str
    category: str = "note"
    tags: List[str] = []
    description: Optional[str] = None

class VaultDocumentResponse(BaseModel):
    id: str
    user_id: str
    title: str
    filename: str
    file_type: str
    mime_type: str
    file_size: int
    category: str
    tags: List[str] = []
    description: Optional[str] = None
    sha256_hash: Optional[str] = None
    is_secret_note: bool = False
    decrypted_content: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    last_accessed_at: Optional[datetime] = None

class VaultStatsResponse(BaseModel):
    total_documents: int
    files_count: int
    notes_count: int
    total_bytes_used: int
    total_size_formatted: str
    quota_limit_bytes: int
    quota_limit_formatted: str
    percent_used: float
    is_pro: bool
    category_counts: Dict[str, int]
    category_bytes: Dict[str, int]

class VaultAuditLogResponse(BaseModel):
    id: str
    doc_id: Optional[str] = None
    doc_title: Optional[str] = None
    action: str
    ip_address: Optional[str] = None
    details: Optional[str] = None
    timestamp: datetime


def _map_doc(doc: VaultDocument, include_note_content: bool = False) -> VaultDocumentResponse:
    content = None
    if doc.is_secret_note and include_note_content and doc.encrypted_content:
        try:
            content = vault_service.decrypt_text(doc.encrypted_content)
        except Exception:
            content = "[Decryption Error: Key or token mismatch]"

    return VaultDocumentResponse(
        id=str(doc.id),
        user_id=doc.user_id,
        title=doc.title,
        filename=doc.filename,
        file_type=doc.file_type,
        mime_type=doc.mime_type,
        file_size=doc.file_size,
        category=doc.category,
        tags=doc.tags or [],
        description=doc.description,
        sha256_hash=doc.sha256_hash,
        is_secret_note=doc.is_secret_note,
        decrypted_content=content,
        created_at=doc.created_at,
        updated_at=doc.updated_at,
        last_accessed_at=doc.last_accessed_at
    )


def _get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


# ─── Secure Document Vault Endpoints ─────────────────────────────────────────

@router.get("/stats", response_model=VaultStatsResponse)
async def get_vault_stats(current_user: User = Depends(get_current_user)):
    """Retrieve storage usage metrics, quota limits, and category breakdown."""
    user_id = str(current_user.id)
    is_pro = bool(getattr(current_user, "is_pro", False))
    stats = await vault_service.get_user_storage_stats(user_id, is_pro=is_pro)
    return VaultStatsResponse(**stats)


@router.get("/documents", response_model=List[VaultDocumentResponse])
async def list_vault_documents(
    category: Optional[str] = Query(None, description="Filter by category"),
    search: Optional[str] = Query(None, description="Search by title, tag, or filename"),
    sort_by: str = Query("date_desc", description="Sorting criteria: date_desc, date_asc, size_desc, size_asc, title_asc"),
    current_user: User = Depends(get_current_user)
):
    """List all documents stored in the authenticated user's secure vault."""
    user_id = str(current_user.id)
    query = VaultDocument.find(VaultDocument.user_id == user_id)

    if category and category.lower() != "all":
        query = query.find(VaultDocument.category == category.lower())

    docs = await query.to_list()

    # In-memory search filter for comprehensive field coverage
    if search:
        s = search.strip().lower()
        docs = [
            d for d in docs
            if s in d.title.lower()
            or s in d.filename.lower()
            or any(s in tag.lower() for tag in (d.tags or []))
            or (d.description and s in d.description.lower())
        ]

    # Sorting
    if sort_by == "date_asc":
        docs.sort(key=lambda d: d.created_at)
    elif sort_by == "size_desc":
        docs.sort(key=lambda d: d.file_size, reverse=True)
    elif sort_by == "size_asc":
        docs.sort(key=lambda d: d.file_size)
    elif sort_by == "title_asc":
        docs.sort(key=lambda d: d.title.lower())
    else:  # default date_desc
        docs.sort(key=lambda d: d.created_at, reverse=True)

    return [_map_doc(d, include_note_content=False) for d in docs]


@router.post("/documents/upload", response_model=VaultDocumentResponse)
async def upload_vault_document(
    request: Request,
    file: UploadFile = File(...),
    title: Optional[str] = Form(None),
    category: str = Form("pitch_deck"),
    tags: Optional[str] = Form(""),
    description: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user)
):
    """
    Encrypt and store a document in the user's secure zero-knowledge vault.
    Enforces quota limits, performs AES-256 encryption, computes SHA-256 checksum,
    and logs an audit trail event.
    """
    user_id = str(current_user.id)
    is_pro = bool(getattr(current_user, "is_pro", False))

    raw_data = await file.read()
    file_size = len(raw_data)
    if file_size == 0:
        raise HTTPException(status_code=400, detail="Cannot upload an empty file.")

    # Check quota limit
    stats = await vault_service.get_user_storage_stats(user_id, is_pro=is_pro)
    if stats["total_bytes_used"] + file_size > stats["quota_limit_bytes"]:
        raise HTTPException(
            status_code=400,
            detail=f"Storage quota exceeded. Your current limit is {stats['quota_limit_formatted']}. Please upgrade to Pro for 5 GB."
        )

    # Determine file attributes
    filename = file.filename or "uploaded_document.bin"
    doc_title = title.strip() if title and title.strip() else filename
    ext = filename.split(".")[-1].lower() if "." in filename else "bin"
    mime_type = file.content_type or mimetypes.guess_type(filename)[0] or "application/octet-stream"

    # Encrypt and save file
    try:
        relative_path, sha256_hash, plain_size = vault_service.save_encrypted_file(
            user_id=user_id,
            filename=filename,
            data=raw_data
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Encryption and storage failed: {str(e)}")

    # Parse tags
    parsed_tags = [t.strip() for t in tags.split(",") if t.strip()] if tags else []

    # Create document record
    vault_doc = VaultDocument(
        user_id=user_id,
        title=doc_title,
        filename=filename,
        file_type=ext,
        mime_type=mime_type,
        file_size=plain_size,
        category=category.lower(),
        tags=parsed_tags,
        description=description,
        encrypted_file_path=relative_path,
        sha256_hash=sha256_hash,
        is_secret_note=False,
        last_accessed_at=datetime.utcnow()
    )
    await vault_doc.insert()

    # Log audit event
    await vault_service.log_vault_action(
        user_id=user_id,
        action="upload",
        doc_id=str(vault_doc.id),
        doc_title=vault_doc.title,
        ip_address=_get_client_ip(request),
        user_agent=request.headers.get("user-agent"),
        details=f"Uploaded {filename} ({plain_size} bytes, SHA-256: {sha256_hash[:8]}...)"
    )

    return _map_doc(vault_doc)


@router.post("/notes", response_model=VaultDocumentResponse)
async def create_vault_secret_note(
    payload: VaultNoteRequest,
    request: Request,
    current_user: User = Depends(get_current_user)
):
    """
    Store an encrypted confidential note (credentials, cap table memos, emergency backup info).
    Encrypted with AES-256 at rest.
    """
    user_id = str(current_user.id)
    if not payload.title.strip() or not payload.content.strip():
        raise HTTPException(status_code=400, detail="Title and content are required.")

    encrypted_content = vault_service.encrypt_text(payload.content)
    content_bytes = payload.content.encode("utf-8")
    sha256_hash = vault_service.compute_sha256(content_bytes)

    vault_doc = VaultDocument(
        user_id=user_id,
        title=payload.title.strip(),
        filename="confidential_note.txt",
        file_type="note",
        mime_type="text/plain",
        file_size=len(content_bytes),
        category=payload.category.lower(),
        tags=payload.tags,
        description=payload.description,
        sha256_hash=sha256_hash,
        is_secret_note=True,
        encrypted_content=encrypted_content,
        last_accessed_at=datetime.utcnow()
    )
    await vault_doc.insert()

    # Log audit event
    await vault_service.log_vault_action(
        user_id=user_id,
        action="create_note",
        doc_id=str(vault_doc.id),
        doc_title=vault_doc.title,
        ip_address=_get_client_ip(request),
        user_agent=request.headers.get("user-agent"),
        details="Created encrypted confidential note"
    )

    return _map_doc(vault_doc, include_note_content=True)


@router.get("/documents/{doc_id}", response_model=VaultDocumentResponse)
async def get_vault_document_details(
    doc_id: str,
    request: Request,
    current_user: User = Depends(get_current_user)
):
    """Retrieve metadata and decrypted content (if secret note) for a document."""
    user_id = str(current_user.id)
    doc = await VaultDocument.get(doc_id)
    if not doc or doc.user_id != user_id:
        raise HTTPException(status_code=404, detail="Document not found in your vault.")

    doc.last_accessed_at = datetime.utcnow()
    await doc.save()

    # Log audit event
    await vault_service.log_vault_action(
        user_id=user_id,
        action="view",
        doc_id=str(doc.id),
        doc_title=doc.title,
        ip_address=_get_client_ip(request),
        user_agent=request.headers.get("user-agent"),
        details=f"Viewed metadata/note for {doc.title}"
    )

    return _map_doc(doc, include_note_content=True)


@router.get("/documents/{doc_id}/download")
async def download_vault_document(
    doc_id: str,
    request: Request,
    current_user: User = Depends(get_current_user)
):
    """
    Stream and decrypt document on-the-fly directly to the user as a file download.
    Zero decrypted data is saved or retained on disk.
    """
    user_id = str(current_user.id)
    doc = await VaultDocument.get(doc_id)
    if not doc or doc.user_id != user_id:
        raise HTTPException(status_code=404, detail="Document not found in your vault.")

    # If secret note, stream plain text
    if doc.is_secret_note and doc.encrypted_content:
        plain_text = vault_service.decrypt_text(doc.encrypted_content)
        plain_bytes = plain_text.encode("utf-8")
        filename = f"{doc.title.replace(' ', '_')}.txt"
        mime_type = "text/plain; charset=utf-8"
    elif doc.encrypted_file_path:
        try:
            plain_bytes = vault_service.read_decrypted_file(
                user_id=user_id,
                relative_path=doc.encrypted_file_path,
                expected_hash=doc.sha256_hash
            )
            filename = doc.filename
            mime_type = doc.mime_type or "application/octet-stream"
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Failed to decrypt document: {str(e)}")
    else:
        raise HTTPException(status_code=404, detail="Document has no stored file content.")

    doc.last_accessed_at = datetime.utcnow()
    await doc.save()

    # Log audit event
    await vault_service.log_vault_action(
        user_id=user_id,
        action="download",
        doc_id=str(doc.id),
        doc_title=doc.title,
        ip_address=_get_client_ip(request),
        user_agent=request.headers.get("user-agent"),
        details=f"Downloaded decrypted file {filename} ({len(plain_bytes)} bytes)"
    )

    headers = {
        "Content-Disposition": f'attachment; filename="{filename}"',
        "Content-Type": mime_type,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store, no-cache, must-revalidate, private",
        "X-Integrity-SHA256": doc.sha256_hash or ""
    }
    return StreamingResponse(io.BytesIO(plain_bytes), media_type=mime_type, headers=headers)


@router.get("/documents/{doc_id}/preview")
async def preview_vault_document(
    doc_id: str,
    request: Request,
    current_user: User = Depends(get_current_user)
):
    """
    Stream decrypted document with inline Content-Disposition for native browser rendering
    (PDF viewer, images, etc.) without downloading to local disk.
    """
    user_id = str(current_user.id)
    doc = await VaultDocument.get(doc_id)
    if not doc or doc.user_id != user_id:
        raise HTTPException(status_code=404, detail="Document not found in your vault.")

    if doc.is_secret_note and doc.encrypted_content:
        plain_text = vault_service.decrypt_text(doc.encrypted_content)
        plain_bytes = plain_text.encode("utf-8")
        filename = f"{doc.title.replace(' ', '_')}.txt"
        mime_type = "text/plain; charset=utf-8"
    elif doc.encrypted_file_path:
        try:
            plain_bytes = vault_service.read_decrypted_file(
                user_id=user_id,
                relative_path=doc.encrypted_file_path,
                expected_hash=doc.sha256_hash
            )
            filename = doc.filename
            mime_type = doc.mime_type or "application/octet-stream"
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Failed to decrypt document: {str(e)}")
    else:
        raise HTTPException(status_code=404, detail="Document has no stored file content.")

    doc.last_accessed_at = datetime.utcnow()
    await doc.save()

    # Log audit event
    await vault_service.log_vault_action(
        user_id=user_id,
        action="view",
        doc_id=str(doc.id),
        doc_title=doc.title,
        ip_address=_get_client_ip(request),
        user_agent=request.headers.get("user-agent"),
        details=f"Rendered inline preview for {filename}"
    )

    headers = {
        "Content-Disposition": f'inline; filename="{filename}"',
        "Content-Type": mime_type,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store, no-cache, must-revalidate, private",
        "X-Integrity-SHA256": doc.sha256_hash or ""
    }
    return StreamingResponse(io.BytesIO(plain_bytes), media_type=mime_type, headers=headers)


@router.delete("/documents/{doc_id}")
async def delete_vault_document(
    doc_id: str,
    request: Request,
    current_user: User = Depends(get_current_user)
):
    """Securely and permanently wipe a document from disk and database."""
    user_id = str(current_user.id)
    doc = await VaultDocument.get(doc_id)
    if not doc or doc.user_id != user_id:
        raise HTTPException(status_code=404, detail="Document not found in your vault.")

    # Securely delete physical file
    if doc.encrypted_file_path:
        vault_service.delete_encrypted_file(user_id=user_id, relative_path=doc.encrypted_file_path)

    doc_title = doc.title
    await doc.delete()

    # Log audit event
    await vault_service.log_vault_action(
        user_id=user_id,
        action="delete",
        doc_id=doc_id,
        doc_title=doc_title,
        ip_address=_get_client_ip(request),
        user_agent=request.headers.get("user-agent"),
        details=f"Permanently wiped document {doc_title}"
    )

    return {"status": "success", "message": f"Document '{doc_title}' has been permanently wiped from the vault."}


@router.get("/audit-logs", response_model=List[VaultAuditLogResponse])
async def get_vault_audit_logs(
    limit: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_current_user)
):
    """Retrieve immutable security audit trail logs for the authenticated user's vault."""
    user_id = str(current_user.id)
    logs = await VaultAuditLog.find(VaultAuditLog.user_id == user_id).sort("-timestamp").limit(limit).to_list()
    return [
        VaultAuditLogResponse(
            id=str(log.id),
            doc_id=log.doc_id,
            doc_title=log.doc_title,
            action=log.action,
            ip_address=log.ip_address,
            details=log.details,
            timestamp=log.timestamp
        )
        for log in logs
    ]


# ─── Legacy Wallet Endpoints (Retained for Backward Compatibility) ────────────

@router.get("/balance", response_model=VaultBalanceResponse)
async def get_vault_balance(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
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
        
    current_user.cash_balance += payload.amount
    await current_user.save()
    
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
