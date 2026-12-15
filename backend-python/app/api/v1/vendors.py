from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import re
import secrets
from typing import Any, Dict, List, Literal, Optional
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_roles
from app.database import get_sql_db
from app.models.user import User
from app.models.vault_document import VaultDocument
from app.models.vendor_marketplace import (
    QuoteRequest,
    QuoteRequestTarget,
    VendorProfile,
    VendorQuote,
    VendorReview,
    VendorShortlistItem,
)
from app.services import vault_service
from app.services.email_service import send_direct_smtp
from app.services.notification_service import notify_admins, send_notification
from app.services.vendor_marketplace_service import (
    generate_ai_comparison_summary,
    generate_ai_scope,
    is_paid_user,
)

router = APIRouter(prefix="/vendors", tags=["Vendor Marketplace"])

VENDOR_CATEGORIES = [
    "CA & Accounting",
    "Legal & Compliance",
    "Dev & Engineering",
    "Design & Brand",
    "Marketing & Growth",
    "Cloud & DevOps",
    "HR & Payroll",
    "Fundraising & Advisory",
]

VENDOR_KYB_SLOTS = {
    "gst_certificate",
    "company_pan",
    "cert_incorporation",
    "bank_proof",
}

MAX_KYB_DOC_BYTES = 10 * 1024 * 1024     # 10 MB
MAX_LOGO_BYTES = 5 * 1024 * 1024         # 5 MB
MAX_PORTFOLIO_BYTES = 10 * 1024 * 1024   # 10 MB
MAX_QUOTE_PDF_BYTES = 10 * 1024 * 1024   # 10 MB
MAX_SHORTLIST_VENDORS = 5
MAX_REQUESTS_PER_HOUR = 5
DEFAULT_REQUEST_EXPIRY_DAYS = 7

DOC_MAGIC_SIGNATURES = {
    "application/pdf": (b"%PDF-",),
    "image/png": (b"\x89PNG\r\n\x1a\n",),
    "image/jpeg": (b"\xff\xd8\xff",),
}
DOC_EXT_FOR_MIME = {
    "application/pdf": (".pdf",),
    "image/png": (".png",),
    "image/jpeg": (".jpg", ".jpeg"),
}
PDF_ONLY_SIGNATURES = {"application/pdf": (b"%PDF-",)}
PDF_ONLY_EXTS = {"application/pdf": (".pdf",)}
IMAGE_MAGIC_SIGNATURES = {
    "image/png": (b"\x89PNG\r\n\x1a\n",),
    "image/jpeg": (b"\xff\xd8\xff",),
    "image/webp": (b"RIFF",),
}
IMAGE_EXT_FOR_MIME = {
    "image/png": (".png",),
    "image/jpeg": (".jpg", ".jpeg"),
    "image/webp": (".webp",),
}
_SAFE_NAME_RE = re.compile(r"[^a-zA-Z0-9._-]+")
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


# ─── Schemas ──────────────────────────────────────────────────────────────────

class VendorServiceInput(BaseModel):
    id: Optional[str] = None
    title: str = Field(..., min_length=1, max_length=160)
    description: str = Field(default="", max_length=2000)
    price_min: float = Field(..., ge=0)
    price_max: float = Field(..., ge=0)
    currency: str = Field(default="INR", max_length=8)
    delivery_days_min: int = Field(default=3, ge=1, le=365)
    delivery_days_max: int = Field(default=7, ge=1, le=365)
    unit: str = Field(default="project", max_length=40)


class VendorPortfolioInput(BaseModel):
    id: Optional[str] = None
    title: str = Field(..., min_length=1, max_length=160)
    description: str = Field(default="", max_length=2000)
    client_name: str = Field(default="", max_length=160)
    external_url: Optional[str] = Field(default=None, max_length=512)
    attachment_vault_doc_id: Optional[str] = Field(default=None, max_length=128)
    attachment_filename: Optional[str] = Field(default=None, max_length=255)
    attachment_mime_type: Optional[str] = Field(default=None, max_length=128)


class VendorDraftRequest(BaseModel):
    business_name: Optional[str] = Field(default=None, max_length=255)
    description: Optional[str] = Field(default=None, max_length=4000)
    city: Optional[str] = Field(default=None, max_length=128)
    state: Optional[str] = Field(default=None, max_length=128)
    serves_remote: Optional[bool] = None
    team_size: Optional[str] = Field(default=None, max_length=64)
    years_in_business: Optional[int] = Field(default=None, ge=0, le=150)
    website: Optional[str] = Field(default=None, max_length=512)
    contact_email: Optional[str] = Field(default=None, max_length=255)
    contact_phone: Optional[str] = Field(default=None, max_length=64)
    company_id: Optional[str] = Field(default=None, max_length=64)
    categories: Optional[List[str]] = None
    services: Optional[List[VendorServiceInput]] = None
    gst_number: Optional[str] = Field(default=None, max_length=64)
    pan_number: Optional[str] = Field(default=None, max_length=64)
    cin_number: Optional[str] = Field(default=None, max_length=128)
    portfolio: Optional[List[VendorPortfolioInput]] = None
    current_step: Optional[int] = Field(default=None, ge=1, le=5)


class VendorLinkVaultDocRequest(BaseModel):
    doc_type: str = Field(..., min_length=2, max_length=64)
    vault_doc_id: str = Field(..., min_length=2, max_length=128)


class VendorAdminReviewRequest(BaseModel):
    action: Literal["approve", "reject", "suspend", "reinstate"]
    reason: Optional[str] = Field(default=None, max_length=2000)
    admin_notes: Optional[str] = Field(default=None, max_length=2000)


class AiScopeRequest(BaseModel):
    title: Optional[str] = Field(default=None, max_length=255)
    requirement_description: str = Field(..., min_length=10, max_length=6000)


class QuoteRequestCreateInput(BaseModel):
    title: str = Field(..., min_length=3, max_length=255)
    requirement_description: str = Field(..., min_length=10, max_length=8000)
    structured_scope: Optional[Dict[str, Any]] = None
    budget_min: Optional[float] = Field(default=None, ge=0)
    budget_max: Optional[float] = Field(default=None, ge=0)
    currency: str = Field(default="INR", max_length=8)
    deadline_date: Optional[str] = Field(default=None, max_length=64)
    location: Optional[str] = Field(default=None, max_length=255)
    remote_ok: bool = True
    vendor_ids: List[str] = Field(default_factory=list)
    external_emails: List[str] = Field(default_factory=list)
    use_shortlist: bool = False


class DeclineRequestInput(BaseModel):
    reason: Optional[str] = Field(default=None, max_length=1000)


class QuoteLineItemInput(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    amount: float = Field(..., ge=0)
    notes: Optional[str] = Field(default=None, max_length=500)


class VendorReviewInput(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    review_text: str = Field(default="", max_length=3000)


# ─── Helpers ──────────────────────────────────────────────────────────────────

def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _validate_upload(
    raw_bytes: bytes,
    filename: str,
    content_type: str,
    *,
    max_bytes: int,
    allowed_signatures: Dict[str, tuple],
    allowed_exts: Dict[str, tuple],
    error_label: str,
) -> tuple[str, str, str]:
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(raw_bytes) > max_bytes:
        limit_mb = max_bytes // (1024 * 1024)
        raise HTTPException(status_code=413, detail=f"File exceeds {limit_mb} MB limit.")

    mime = (content_type or "").split(";")[0].strip().lower()
    if mime not in allowed_signatures:
        raise HTTPException(status_code=400, detail=error_label)

    safe_name = _SAFE_NAME_RE.sub("_", os.path.basename(filename or "file.bin"))
    ext = Path(safe_name).suffix.lower()
    if ext and ext not in allowed_exts[mime]:
        raise HTTPException(status_code=400, detail="File extension does not match MIME type.")
    if not any(raw_bytes.startswith(sig) for sig in allowed_signatures[mime]):
        raise HTTPException(status_code=400, detail="File content failed signature verification.")
    if mime == "image/webp" and (len(raw_bytes) < 12 or raw_bytes[8:12] != b"WEBP"):
        raise HTTPException(status_code=400, detail="Invalid WEBP file content.")
    return safe_name, ext, mime


def _recompute_service_aggregates(vendor: VendorProfile) -> None:
    services = vendor.services or []
    prices_min = [float(s["price_min"]) for s in services if s.get("price_min") is not None]
    prices_max = [float(s["price_max"]) for s in services if s.get("price_max") is not None]
    deliv_min = [int(s["delivery_days_min"]) for s in services if s.get("delivery_days_min") is not None]
    vendor.min_price = min(prices_min) if prices_min else None
    vendor.max_price = max(prices_max) if prices_max else None
    vendor.min_delivery_days = min(deliv_min) if deliv_min else None


def serialize_vendor_for_owner_or_admin(vendor: VendorProfile, include_kyb: bool = True) -> Dict[str, Any]:
    kyb_summary: Dict[str, Any] = {}
    if include_kyb:
        for slot, meta in (vendor.kyb_docs or {}).items():
            if isinstance(meta, dict):
                kyb_summary[slot] = {
                    "vault_doc_id": meta.get("vault_doc_id"),
                    "original_filename": meta.get("original_filename"),
                    "mime_type": meta.get("mime_type"),
                    "size_bytes": meta.get("size_bytes"),
                    "uploaded_at": meta.get("uploaded_at"),
                }

    data: Dict[str, Any] = {
        "id": vendor.id,
        "owner_user_id": vendor.owner_user_id,
        "company_id": vendor.company_id,
        "business_name": vendor.business_name,
        "description": vendor.description,
        "logo_url": vendor.logo_url,
        "logo_vault_doc_id": vendor.logo_vault_doc_id,
        "city": vendor.city,
        "state": vendor.state,
        "serves_remote": bool(vendor.serves_remote),
        "team_size": vendor.team_size,
        "years_in_business": vendor.years_in_business,
        "website": vendor.website,
        "contact_email": vendor.contact_email,
        "contact_phone": vendor.contact_phone,
        "categories": vendor.categories or [],
        "services": vendor.services or [],
        "min_price": vendor.min_price,
        "max_price": vendor.max_price,
        "min_delivery_days": vendor.min_delivery_days,
        "portfolio": vendor.portfolio or [],
        "current_step": vendor.current_step,
        "status": vendor.status,
        "verified_badge": bool(vendor.verified_badge),
        "rejection_reason": vendor.rejection_reason,
        "admin_notes": vendor.admin_notes,
        "reviewed_by": vendor.reviewed_by,
        "submitted_at": vendor.submitted_at.isoformat() if vendor.submitted_at else None,
        "reviewed_at": vendor.reviewed_at.isoformat() if vendor.reviewed_at else None,
        "avg_rating": round(float(vendor.avg_rating or 0.0), 2),
        "review_count": int(vendor.review_count or 0),
        "created_at": vendor.created_at.isoformat() if vendor.created_at else None,
        "updated_at": vendor.updated_at.isoformat() if vendor.updated_at else None,
    }
    if include_kyb:
        data["gst_number"] = vendor.gst_number
        data["pan_number"] = vendor.pan_number
        data["cin_number"] = vendor.cin_number
        data["kyb_docs"] = kyb_summary
    return data


def serialize_vendor_for_buyer(
    vendor: VendorProfile,
    *,
    reveal_contact: bool = False,
    shortlisted: bool = False,
    reviews: Optional[List[VendorReview]] = None,
) -> Dict[str, Any]:
    """Buyer-facing projection: never exposes kyb_docs, and redacts phone/email until quote accepted."""
    payload: Dict[str, Any] = {
        "id": vendor.id,
        "business_name": vendor.business_name,
        "description": vendor.description,
        "logo_url": vendor.logo_url,
        "logo_vault_doc_id": vendor.logo_vault_doc_id,
        "city": vendor.city,
        "state": vendor.state,
        "serves_remote": bool(vendor.serves_remote),
        "team_size": vendor.team_size,
        "years_in_business": vendor.years_in_business,
        "website": vendor.website,
        "categories": vendor.categories or [],
        "services": vendor.services or [],
        "min_price": vendor.min_price,
        "max_price": vendor.max_price,
        "min_delivery_days": vendor.min_delivery_days,
        "portfolio": vendor.portfolio or [],
        "status": vendor.status,
        "verified_badge": bool(vendor.verified_badge),
        "avg_rating": round(float(vendor.avg_rating or 0.0), 2),
        "review_count": int(vendor.review_count or 0),
        "shortlisted": shortlisted,
        "contact_revealed": reveal_contact,
        "contact_email": vendor.contact_email if reveal_contact else None,
        "contact_phone": vendor.contact_phone if reveal_contact else None,
    }
    if reviews is not None:
        payload["reviews"] = [
            {
                "id": r.id,
                "quote_id": r.quote_id,
                "buyer_name": r.buyer_name,
                "rating": r.rating,
                "review_text": r.review_text,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in reviews
        ]
    return payload


def _serialize_quote(
    quote: VendorQuote,
    *,
    vendor_profile: Optional[VendorProfile] = None,
    reveal_contact: bool = False,
    review: Optional[VendorReview] = None,
) -> Dict[str, Any]:
    contact_email = None
    contact_phone = None
    if reveal_contact:
        contact_email = (vendor_profile.contact_email if vendor_profile else None) or quote.external_email
        contact_phone = (vendor_profile.contact_phone if vendor_profile else None) or quote.external_phone

    return {
        "id": quote.id,
        "request_id": quote.request_id,
        "target_id": quote.target_id,
        "vendor_id": quote.vendor_id,
        "vendor_name": quote.vendor_name,
        "verified_badge": bool(vendor_profile.verified_badge) if vendor_profile else False,
        "vendor_rating": round(float(vendor_profile.avg_rating or 0.0), 2) if vendor_profile else 0.0,
        "vendor_review_count": int(vendor_profile.review_count or 0) if vendor_profile else 0,
        "is_external": quote.vendor_id is None,
        "line_items": quote.line_items or [],
        "total_price": float(quote.total_price),
        "currency": quote.currency,
        "tax_included": bool(quote.tax_included),
        "inclusions": quote.inclusions or [],
        "exclusions": quote.exclusions or [],
        "delivery_days": int(quote.delivery_days),
        "payment_terms": quote.payment_terms,
        "valid_until": quote.valid_until,
        "notes": quote.notes,
        "has_pdf": bool(quote.pdf_vault_doc_id),
        "pdf_filename": quote.pdf_filename,
        "status": quote.status,
        "contact_revealed": reveal_contact,
        "contact_email": contact_email,
        "contact_phone": contact_phone,
        "review": {
            "id": review.id,
            "rating": review.rating,
            "review_text": review.review_text,
            "created_at": review.created_at.isoformat() if review.created_at else None,
        } if review else None,
        "created_at": quote.created_at.isoformat() if quote.created_at else None,
        "updated_at": quote.updated_at.isoformat() if quote.updated_at else None,
    }


def _buyer_has_accepted_vendor(db: Session, buyer_user_id: str, vendor_id: str) -> bool:
    accepted_quotes = (
        db.query(VendorQuote)
        .filter(VendorQuote.vendor_id == vendor_id, VendorQuote.status == "accepted")
        .all()
    )
    if not accepted_quotes:
        return False
    req_ids = [q.request_id for q in accepted_quotes]
    match = (
        db.query(QuoteRequest)
        .filter(QuoteRequest.id.in_(req_ids), QuoteRequest.buyer_user_id == buyer_user_id)
        .first()
    )
    return match is not None


def _get_or_create_vendor(db: Session, user: User) -> VendorProfile:
    vendor = db.query(VendorProfile).filter(VendorProfile.owner_user_id == str(user.id)).first()
    if vendor:
        return vendor
    vendor = VendorProfile(
        id=str(uuid.uuid4()),
        owner_user_id=str(user.id),
        business_name=(getattr(user, "company", None) or getattr(user, "name", "") or "").strip(),
        contact_email=(getattr(user, "email", "") or "").strip(),
        contact_phone=(getattr(user, "phone_number", "") or "").strip(),
        status="pending",
        verified_badge=False,
        current_step=1,
        categories=[],
        services=[],
        kyb_docs={},
        portfolio=[],
    )
    db.add(vendor)
    db.commit()
    db.refresh(vendor)
    return vendor


def _parse_json_list(raw: Optional[str]) -> List[Any]:
    if not raw or not raw.strip():
        return []
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return parsed
    except Exception:
        pass
    return [line.strip() for line in raw.splitlines() if line.strip()]


# ─── Step 1: Categories & Vendor Onboarding / Dashboard ──────────────────────

@router.get("/categories")
def list_vendor_categories():
    return {"categories": VENDOR_CATEGORIES}


@router.get("/me")
def get_my_vendor_profile(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    vendor = db.query(VendorProfile).filter(VendorProfile.owner_user_id == str(user.id)).first()
    if not vendor:
        return {"vendor": None}
    return {"vendor": serialize_vendor_for_owner_or_admin(vendor, include_kyb=True)}


@router.post("/me/draft")
@router.put("/me/draft")
def save_vendor_draft(
    body: VendorDraftRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    vendor = _get_or_create_vendor(db, user)
    if vendor.status == "suspended":
        raise HTTPException(
            status_code=403,
            detail="Suspended vendor profiles cannot be edited. Contact FounderHQ support.",
        )

    if body.business_name is not None:
        vendor.business_name = body.business_name.strip()
    if body.description is not None:
        vendor.description = body.description.strip()
    if body.city is not None:
        vendor.city = body.city.strip()
    if body.state is not None:
        vendor.state = body.state.strip()
    if body.serves_remote is not None:
        vendor.serves_remote = bool(body.serves_remote)
    if body.team_size is not None:
        vendor.team_size = body.team_size.strip()
    if body.years_in_business is not None:
        vendor.years_in_business = int(body.years_in_business)
    if body.website is not None:
        vendor.website = body.website.strip() or None
    if body.contact_email is not None:
        vendor.contact_email = body.contact_email.strip()
    if body.contact_phone is not None:
        vendor.contact_phone = body.contact_phone.strip()
    if body.company_id is not None:
        vendor.company_id = body.company_id.strip() or None

    if body.categories is not None:
        cleaned_cats = []
        for cat in body.categories:
            c = cat.strip()
            if c and c not in cleaned_cats:
                cleaned_cats.append(c)
        vendor.categories = cleaned_cats

    if body.services is not None:
        normalized_services: List[Dict[str, Any]] = []
        for svc in body.services:
            if svc.price_max < svc.price_min:
                raise HTTPException(
                    status_code=400,
                    detail=f"Service '{svc.title}': max price must be >= min price.",
                )
            if svc.delivery_days_max < svc.delivery_days_min:
                raise HTTPException(
                    status_code=400,
                    detail=f"Service '{svc.title}': max delivery days must be >= min delivery days.",
                )
            normalized_services.append(
                {
                    "id": svc.id or str(uuid.uuid4()),
                    "title": svc.title.strip(),
                    "description": svc.description.strip(),
                    "price_min": float(svc.price_min),
                    "price_max": float(svc.price_max),
                    "currency": (svc.currency or "INR").strip().upper(),
                    "delivery_days_min": int(svc.delivery_days_min),
                    "delivery_days_max": int(svc.delivery_days_max),
                    "unit": (svc.unit or "project").strip(),
                }
            )
        vendor.services = normalized_services
        _recompute_service_aggregates(vendor)

    if body.gst_number is not None:
        vendor.gst_number = body.gst_number.strip().upper() or None
    if body.pan_number is not None:
        vendor.pan_number = body.pan_number.strip().upper() or None
    if body.cin_number is not None:
        vendor.cin_number = body.cin_number.strip().upper() or None

    if body.portfolio is not None:
        normalized_portfolio: List[Dict[str, Any]] = []
        for item in body.portfolio:
            normalized_portfolio.append(
                {
                    "id": item.id or str(uuid.uuid4()),
                    "title": item.title.strip(),
                    "description": item.description.strip(),
                    "client_name": item.client_name.strip(),
                    "external_url": item.external_url.strip() if item.external_url else None,
                    "attachment_vault_doc_id": item.attachment_vault_doc_id,
                    "attachment_filename": item.attachment_filename,
                    "attachment_mime_type": item.attachment_mime_type,
                }
            )
        vendor.portfolio = normalized_portfolio

    if body.current_step is not None:
        vendor.current_step = int(body.current_step)

    vendor.updated_at = _utcnow()
    db.commit()
    db.refresh(vendor)
    return {"vendor": serialize_vendor_for_owner_or_admin(vendor, include_kyb=True)}


@router.post("/me/logo")
async def upload_vendor_logo(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    vendor = _get_or_create_vendor(db, user)
    if vendor.status == "suspended":
        raise HTTPException(status_code=403, detail="Suspended vendor profiles cannot be edited.")

    raw_bytes = await file.read()
    safe_name, ext, mime = _validate_upload(
        raw_bytes,
        file.filename or "logo.png",
        file.content_type or "",
        max_bytes=MAX_LOGO_BYTES,
        allowed_signatures=IMAGE_MAGIC_SIGNATURES,
        allowed_exts=IMAGE_EXT_FOR_MIME,
        error_label="Logo must be PNG, JPEG, or WEBP.",
    )

    relative_path, sha256_hash, plain_size = vault_service.save_encrypted_file(
        user_id=str(user.id),
        filename=safe_name,
        data=raw_bytes,
    )
    vdoc = VaultDocument(
        user_id=str(user.id),
        title=f"{vendor.business_name or 'Vendor'} — Logo",
        filename=safe_name,
        file_type=ext.lstrip(".") or "png",
        mime_type=mime,
        file_size=plain_size,
        category="vendor_logo",
        tags=["vendor", "logo", vendor.id],
        encrypted_file_path=relative_path,
        sha256_hash=sha256_hash,
        is_secret_note=False,
        last_accessed_at=datetime.utcnow(),
    )
    await vdoc.insert()

    vendor.logo_vault_doc_id = str(vdoc.id)
    vendor.logo_url = f"/vendors/{vendor.id}/logo"
    vendor.updated_at = _utcnow()
    db.commit()
    db.refresh(vendor)
    return {"vendor": serialize_vendor_for_owner_or_admin(vendor, include_kyb=True)}


@router.post("/me/kyb-document")
async def upload_vendor_kyb_document(
    doc_type: str = Form(...),
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    slot = doc_type.strip().lower()
    if slot not in VENDOR_KYB_SLOTS:
        raise HTTPException(status_code=400, detail=f"Unsupported vendor KYB document type '{slot}'.")

    vendor = _get_or_create_vendor(db, user)
    if vendor.status == "suspended":
        raise HTTPException(status_code=403, detail="Suspended vendor profiles cannot upload documents.")

    raw_bytes = await file.read()
    safe_name, ext, mime = _validate_upload(
        raw_bytes,
        file.filename or "document.pdf",
        file.content_type or "",
        max_bytes=MAX_KYB_DOC_BYTES,
        allowed_signatures=DOC_MAGIC_SIGNATURES,
        allowed_exts=DOC_EXT_FOR_MIME,
        error_label="Only PDF, PNG, or JPEG verification documents are allowed.",
    )

    relative_path, sha256_hash, plain_size = vault_service.save_encrypted_file(
        user_id=str(user.id),
        filename=safe_name,
        data=raw_bytes,
    )
    vdoc = VaultDocument(
        user_id=str(user.id),
        title=f"{vendor.business_name or 'Vendor'} — {slot}",
        filename=safe_name,
        file_type=ext.lstrip(".") or "pdf",
        mime_type=mime,
        file_size=plain_size,
        category="compliance",
        tags=["vendor_kyb", slot, vendor.id],
        encrypted_file_path=relative_path,
        sha256_hash=sha256_hash,
        is_secret_note=False,
        last_accessed_at=datetime.utcnow(),
    )
    await vdoc.insert()
    await vault_service.log_vault_action(
        user_id=str(user.id),
        action="upload",
        doc_id=str(vdoc.id),
        doc_title=vdoc.title,
        details=f"Uploaded Vendor KYB document slot '{slot}'",
    )

    docs = dict(vendor.kyb_docs or {})
    docs[slot] = {
        "vault_doc_id": str(vdoc.id),
        "storage_path": vdoc.encrypted_file_path,
        "original_filename": vdoc.filename,
        "mime_type": vdoc.mime_type,
        "size_bytes": vdoc.file_size,
        "sha256_hash": vdoc.sha256_hash,
        "uploaded_at": _utcnow().isoformat(),
    }
    vendor.kyb_docs = docs
    vendor.updated_at = _utcnow()
    db.commit()
    db.refresh(vendor)
    return {"vendor": serialize_vendor_for_owner_or_admin(vendor, include_kyb=True)}


@router.post("/me/link-vault-document")
async def link_vendor_vault_document(
    body: VendorLinkVaultDocRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    slot = body.doc_type.strip().lower()
    if slot not in VENDOR_KYB_SLOTS:
        raise HTTPException(status_code=400, detail=f"Unsupported vendor KYB document type '{slot}'.")

    vendor = _get_or_create_vendor(db, user)
    if vendor.status == "suspended":
        raise HTTPException(status_code=403, detail="Suspended vendor profiles cannot link documents.")

    vdoc = await VaultDocument.get(body.vault_doc_id)
    if not vdoc or (vdoc.user_id != str(user.id) and getattr(user, "role", "") != "admin"):
        raise HTTPException(status_code=404, detail="Document not found in your Secure Vault.")
    if not vdoc.encrypted_file_path:
        raise HTTPException(status_code=400, detail="Selected Vault item is not a file upload.")
    if (vdoc.mime_type or "").lower() not in DOC_MAGIC_SIGNATURES:
        raise HTTPException(status_code=400, detail="Only PDF, PNG, or JPEG documents can be linked for KYB.")

    docs = dict(vendor.kyb_docs or {})
    docs[slot] = {
        "vault_doc_id": str(vdoc.id),
        "storage_path": vdoc.encrypted_file_path,
        "original_filename": vdoc.filename,
        "mime_type": vdoc.mime_type,
        "size_bytes": vdoc.file_size,
        "sha256_hash": vdoc.sha256_hash,
        "uploaded_at": _utcnow().isoformat(),
    }
    vendor.kyb_docs = docs
    vendor.updated_at = _utcnow()
    db.commit()
    db.refresh(vendor)

    await vault_service.log_vault_action(
        user_id=str(user.id),
        action="link_vendor_kyb",
        doc_id=str(vdoc.id),
        doc_title=vdoc.title,
        details=f"Linked Vault document to Vendor {vendor.id} slot '{slot}'",
    )
    return {"vendor": serialize_vendor_for_owner_or_admin(vendor, include_kyb=True)}


@router.get("/me/kyb-document/{doc_type}")
async def download_my_vendor_kyb_document(
    doc_type: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    vendor = db.query(VendorProfile).filter(VendorProfile.owner_user_id == str(user.id)).first()
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor profile not found.")
    return await _stream_kyb_doc(vendor, doc_type, user)


@router.post("/me/portfolio-file")
async def upload_vendor_portfolio_file(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    vendor = _get_or_create_vendor(db, user)
    if vendor.status == "suspended":
        raise HTTPException(status_code=403, detail="Suspended vendor profiles cannot upload portfolio assets.")

    raw_bytes = await file.read()
    combined_sigs = {**DOC_MAGIC_SIGNATURES, **IMAGE_MAGIC_SIGNATURES}
    combined_exts = {**DOC_EXT_FOR_MIME, **IMAGE_EXT_FOR_MIME}
    safe_name, ext, mime = _validate_upload(
        raw_bytes,
        file.filename or "portfolio.pdf",
        file.content_type or "",
        max_bytes=MAX_PORTFOLIO_BYTES,
        allowed_signatures=combined_sigs,
        allowed_exts=combined_exts,
        error_label="Portfolio attachments must be PDF, PNG, JPEG, or WEBP.",
    )

    relative_path, sha256_hash, plain_size = vault_service.save_encrypted_file(
        user_id=str(user.id),
        filename=safe_name,
        data=raw_bytes,
    )
    vdoc = VaultDocument(
        user_id=str(user.id),
        title=f"{vendor.business_name or 'Vendor'} — Portfolio Asset",
        filename=safe_name,
        file_type=ext.lstrip(".") or "pdf",
        mime_type=mime,
        file_size=plain_size,
        category="vendor_portfolio",
        tags=["vendor", "portfolio", vendor.id],
        encrypted_file_path=relative_path,
        sha256_hash=sha256_hash,
        is_secret_note=False,
        last_accessed_at=datetime.utcnow(),
    )
    await vdoc.insert()
    return {
        "attachment_vault_doc_id": str(vdoc.id),
        "attachment_filename": safe_name,
        "attachment_mime_type": mime,
        "size_bytes": plain_size,
    }


@router.post("/me/submit")
async def submit_vendor_for_review(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    vendor = db.query(VendorProfile).filter(VendorProfile.owner_user_id == str(user.id)).first()
    if not vendor:
        raise HTTPException(status_code=404, detail="Complete vendor registration steps before submitting.")
    if vendor.status == "suspended":
        raise HTTPException(status_code=403, detail="Suspended vendors cannot submit for review.")
    if vendor.status == "verified":
        raise HTTPException(status_code=400, detail="Vendor profile is already verified.")

    missing: List[str] = []
    if not (vendor.business_name or "").strip():
        missing.append("business_name")
    if not (vendor.description or "").strip():
        missing.append("description")
    if not (vendor.city or "").strip() or not (vendor.state or "").strip():
        missing.append("city/state")
    if not (vendor.contact_email or "").strip() or not (vendor.contact_phone or "").strip():
        missing.append("contact_email/contact_phone")
    if not (vendor.categories or []):
        missing.append("categories")
    if not (vendor.services or []):
        missing.append("services")

    kyb_docs = vendor.kyb_docs or {}
    missing_docs = [slot for slot in sorted(VENDOR_KYB_SLOTS) if not kyb_docs.get(slot)]
    if missing_docs:
        missing.extend(missing_docs)

    if missing:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot submit incomplete application. Missing: {', '.join(missing)}",
        )

    vendor.status = "under_review"
    vendor.verified_badge = False
    vendor.rejection_reason = None
    vendor.current_step = 5
    vendor.submitted_at = _utcnow()
    vendor.updated_at = _utcnow()
    db.commit()
    db.refresh(vendor)

    try:
        await notify_admins(
            title=f"Vendor Verification Submitted: {vendor.business_name}",
            content=f"{vendor.business_name} ({vendor.city}, {vendor.state}) submitted KYB documents and services for marketplace review.",
            notification_type="vendor_review",
            link="/admin/vendors",
        )
    except Exception:
        pass

    return {"vendor": serialize_vendor_for_owner_or_admin(vendor, include_kyb=True)}


# ─── Step 3: Vendor Incoming Requests, Quote Submission, Decline & Reviews ───

def _serialize_target_for_vendor(
    target: QuoteRequestTarget,
    req: QuoteRequest,
    quote: Optional[VendorQuote] = None,
) -> Dict[str, Any]:
    return {
        "target_id": target.id,
        "request_id": req.id,
        "title": req.title,
        "requirement_description": req.requirement_description,
        "structured_scope": req.structured_scope,
        "budget_min": req.budget_min,
        "budget_max": req.budget_max,
        "currency": req.currency,
        "deadline_date": req.deadline_date,
        "location": req.location,
        "remote_ok": bool(req.remote_ok),
        "buyer_name": req.buyer_name,
        "target_status": target.status,
        "request_status": req.status,
        "decline_reason": target.decline_reason,
        "expires_at": target.expires_at.isoformat() if target.expires_at else None,
        "viewed_at": target.viewed_at.isoformat() if target.viewed_at else None,
        "responded_at": target.responded_at.isoformat() if target.responded_at else None,
        "created_at": target.created_at.isoformat() if target.created_at else None,
        "quote": _serialize_quote(quote, reveal_contact=True) if quote else None,
    }


@router.get("/me/requests")
def vendor_list_incoming_requests(
    tab: Literal["new", "quoted", "accepted", "expired", "all"] = Query(default="all"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    vendor = db.query(VendorProfile).filter(VendorProfile.owner_user_id == str(user.id)).first()
    if not vendor:
        return {"requests": [], "counts": {"new": 0, "quoted": 0, "accepted": 0, "expired": 0}}

    targets = (
        db.query(QuoteRequestTarget)
        .filter(QuoteRequestTarget.vendor_id == vendor.id)
        .order_by(QuoteRequestTarget.created_at.desc())
        .all()
    )
    if not targets:
        return {"requests": [], "counts": {"new": 0, "quoted": 0, "accepted": 0, "expired": 0}}

    req_ids = [t.request_id for t in targets]
    reqs = {r.id: r for r in db.query(QuoteRequest).filter(QuoteRequest.id.in_(req_ids)).all()}
    quotes = {q.target_id: q for q in db.query(VendorQuote).filter(VendorQuote.target_id.in_([t.id for t in targets])).all()}

    counts = {"new": 0, "quoted": 0, "accepted": 0, "expired": 0}
    items = []
    for t in targets:
        req = reqs.get(t.request_id)
        if not req:
            continue
        q = quotes.get(t.id)
        if q and q.status == "accepted":
            bucket = "accepted"
        elif t.status == "quoted":
            bucket = "quoted"
        elif t.status == "expired":
            bucket = "expired"
        elif t.status in ("sent", "viewed"):
            bucket = "new"
        else:
            bucket = "expired"

        if bucket in counts:
            counts[bucket] += 1
        if tab == "all" or tab == bucket:
            item = _serialize_target_for_vendor(t, req, q)
            item["bucket"] = bucket
            items.append(item)

    return {"requests": items, "counts": counts}


@router.get("/me/requests/{target_id}")
def vendor_view_incoming_request(
    target_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    vendor = db.query(VendorProfile).filter(VendorProfile.owner_user_id == str(user.id)).first()
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor profile not found.")
    target = db.query(QuoteRequestTarget).filter(QuoteRequestTarget.id == target_id).first()
    if not target or target.vendor_id != vendor.id:
        raise HTTPException(status_code=404, detail="Quote request not found.")

    req = db.query(QuoteRequest).filter(QuoteRequest.id == target.request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Parent request missing.")

    if target.status == "sent":
        target.status = "viewed"
        target.viewed_at = _utcnow()
        target.updated_at = _utcnow()
        db.commit()
        db.refresh(target)

    quote = db.query(VendorQuote).filter(VendorQuote.target_id == target.id).first()
    return {"request": _serialize_target_for_vendor(target, req, quote)}


@router.post("/me/requests/{target_id}/decline")
def vendor_decline_request(
    target_id: str,
    body: DeclineRequestInput,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    vendor = db.query(VendorProfile).filter(VendorProfile.owner_user_id == str(user.id)).first()
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor profile not found.")
    target = db.query(QuoteRequestTarget).filter(QuoteRequestTarget.id == target_id).first()
    if not target or target.vendor_id != vendor.id:
        raise HTTPException(status_code=404, detail="Quote request not found.")
    if target.status in ("quoted", "expired"):
        raise HTTPException(status_code=400, detail=f"Cannot decline a request in '{target.status}' state.")

    target.status = "declined"
    target.decline_reason = (body.reason or "").strip() or None
    target.responded_at = _utcnow()
    target.updated_at = _utcnow()
    db.commit()
    db.refresh(target)

    req = db.query(QuoteRequest).filter(QuoteRequest.id == target.request_id).first()
    return {"request": _serialize_target_for_vendor(target, req, None)}


async def _create_quote_for_target(
    *,
    db: Session,
    target: QuoteRequestTarget,
    req: QuoteRequest,
    vendor_profile: Optional[VendorProfile],
    uploader_user_id: str,
    line_items_raw: str,
    total_price: float,
    currency: str,
    tax_included: bool,
    inclusions_raw: str,
    exclusions_raw: str,
    delivery_days: int,
    payment_terms: str,
    valid_until: str,
    notes: Optional[str],
    external_phone: Optional[str],
    vendor_name_override: Optional[str],
    pdf_file: Optional[UploadFile],
) -> VendorQuote:
    if target.status == "expired":
        raise HTTPException(status_code=400, detail="This quote request has expired.")
    if target.status == "declined":
        raise HTTPException(status_code=400, detail="This quote request was declined.")
    if req.status in ("awarded", "closed", "expired"):
        raise HTTPException(status_code=400, detail=f"Parent request is already '{req.status}'.")

    existing = db.query(VendorQuote).filter(VendorQuote.target_id == target.id).first()
    if existing:
        raise HTTPException(status_code=400, detail="A quote has already been submitted for this request.")
    if total_price <= 0:
        raise HTTPException(status_code=400, detail="Total price must be greater than 0.")
    if delivery_days < 1 or delivery_days > 365:
        raise HTTPException(status_code=400, detail="Delivery days must be between 1 and 365.")

    parsed_items = _parse_json_list(line_items_raw)
    line_items: List[Dict[str, Any]] = []
    for item in parsed_items:
        if isinstance(item, dict) and str(item.get("title", "")).strip():
            line_items.append(
                {
                    "title": str(item["title"]).strip(),
                    "amount": float(item.get("amount") or 0.0),
                    "notes": str(item.get("notes") or "").strip(),
                }
            )
        elif isinstance(item, str) and item.strip():
            line_items.append({"title": item.strip(), "amount": 0.0, "notes": ""})

    inclusions = [str(x).strip() for x in _parse_json_list(inclusions_raw) if str(x).strip()]
    exclusions = [str(x).strip() for x in _parse_json_list(exclusions_raw) if str(x).strip()]

    pdf_vdoc_id = None
    pdf_filename = None
    if pdf_file is not None and (pdf_file.filename or "").strip():
        raw_bytes = await pdf_file.read()
        safe_name, _ext, mime = _validate_upload(
            raw_bytes,
            pdf_file.filename or "quote.pdf",
            pdf_file.content_type or "",
            max_bytes=MAX_QUOTE_PDF_BYTES,
            allowed_signatures=PDF_ONLY_SIGNATURES,
            allowed_exts=PDF_ONLY_EXTS,
            error_label="Quote attachment must be a valid PDF under 10 MB.",
        )
        rel_path, sha_hash, plain_size = vault_service.save_encrypted_file(
            user_id=uploader_user_id,
            filename=safe_name,
            data=raw_bytes,
        )
        vdoc = VaultDocument(
            user_id=uploader_user_id,
            title=f"Quote PDF — {req.title}",
            filename=safe_name,
            file_type="pdf",
            mime_type=mime,
            file_size=plain_size,
            category="vendor_quote",
            tags=["vendor_quote", req.id, target.id],
            encrypted_file_path=rel_path,
            sha256_hash=sha_hash,
            is_secret_note=False,
            last_accessed_at=datetime.utcnow(),
        )
        await vdoc.insert()
        pdf_vdoc_id = str(vdoc.id)
        pdf_filename = safe_name

    resolved_vendor_name = (
        (vendor_profile.business_name if vendor_profile else None)
        or (vendor_name_override or "").strip()
        or target.vendor_name_snapshot
        or target.external_email
        or "Vendor"
    )
    quote = VendorQuote(
        id=str(uuid.uuid4()),
        request_id=req.id,
        target_id=target.id,
        vendor_id=vendor_profile.id if vendor_profile else None,
        vendor_owner_user_id=vendor_profile.owner_user_id if vendor_profile else None,
        vendor_name=resolved_vendor_name,
        external_email=target.external_email,
        external_phone=(external_phone or "").strip() or None,
        line_items=line_items,
        total_price=float(total_price),
        currency=(currency or "INR").strip().upper(),
        tax_included=bool(tax_included),
        inclusions=inclusions,
        exclusions=exclusions,
        delivery_days=int(delivery_days),
        payment_terms=payment_terms.strip(),
        valid_until=valid_until.strip(),
        notes=(notes or "").strip() or None,
        pdf_vault_doc_id=pdf_vdoc_id,
        pdf_filename=pdf_filename,
        status="submitted",
    )
    db.add(quote)

    target.status = "quoted"
    target.responded_at = _utcnow()
    target.updated_at = _utcnow()
    if vendor_name_override and not target.vendor_id:
        target.vendor_name_snapshot = resolved_vendor_name
    db.commit()
    db.refresh(quote)
    db.refresh(target)

    try:
        await send_notification(
            user_id=req.buyer_user_id,
            title=f"New Quote Received from {resolved_vendor_name}",
            content=f"{resolved_vendor_name} quoted {quote.currency} {quote.total_price:,.0f} ({quote.delivery_days} days) for '{req.title}'.",
            notification_type="vendor_quote_received",
            link=f"/vendors/requests/{req.id}",
        )
    except Exception:
        pass

    return quote


@router.post("/me/requests/{target_id}/quote")
async def vendor_submit_quote(
    target_id: str,
    line_items: str = Form(default="[]"),
    total_price: float = Form(...),
    currency: str = Form(default="INR"),
    tax_included: bool = Form(default=False),
    inclusions: str = Form(default="[]"),
    exclusions: str = Form(default="[]"),
    delivery_days: int = Form(...),
    payment_terms: str = Form(default=""),
    valid_until: str = Form(default=""),
    notes: Optional[str] = Form(default=None),
    pdf_file: Optional[UploadFile] = File(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    vendor = db.query(VendorProfile).filter(VendorProfile.owner_user_id == str(user.id)).first()
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor profile not found.")
    if vendor.status != "verified":
        raise HTTPException(status_code=403, detail="Only verified vendors can submit quotes.")
    target = db.query(QuoteRequestTarget).filter(QuoteRequestTarget.id == target_id).first()
    if not target or target.vendor_id != vendor.id:
        raise HTTPException(status_code=404, detail="Quote request not found.")
    req = db.query(QuoteRequest).filter(QuoteRequest.id == target.request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Parent request not found.")

    quote = await _create_quote_for_target(
        db=db,
        target=target,
        req=req,
        vendor_profile=vendor,
        uploader_user_id=str(user.id),
        line_items_raw=line_items,
        total_price=total_price,
        currency=currency,
        tax_included=tax_included,
        inclusions_raw=inclusions,
        exclusions_raw=exclusions,
        delivery_days=delivery_days,
        payment_terms=payment_terms,
        valid_until=valid_until,
        notes=notes,
        external_phone=None,
        vendor_name_override=None,
        pdf_file=pdf_file,
    )
    return {"quote": _serialize_quote(quote, vendor_profile=vendor, reveal_contact=True)}


@router.get("/me/reviews")
def vendor_list_my_reviews(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    vendor = db.query(VendorProfile).filter(VendorProfile.owner_user_id == str(user.id)).first()
    if not vendor:
        return {"reviews": [], "avg_rating": 0.0, "review_count": 0}
    reviews = (
        db.query(VendorReview)
        .filter(VendorReview.vendor_id == vendor.id)
        .order_by(VendorReview.created_at.desc())
        .all()
    )
    return {
        "avg_rating": round(float(vendor.avg_rating or 0.0), 2),
        "review_count": int(vendor.review_count or 0),
        "reviews": [
            {
                "id": r.id,
                "quote_id": r.quote_id,
                "buyer_name": r.buyer_name,
                "rating": r.rating,
                "review_text": r.review_text,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in reviews
        ],
    }


# ─── Step 3: Buyer Shortlist & Multi-Vendor Quote Requests ────────────────────

@router.get("/shortlist")
def get_buyer_shortlist(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    rows = (
        db.query(VendorShortlistItem)
        .filter(VendorShortlistItem.buyer_user_id == str(user.id))
        .order_by(VendorShortlistItem.created_at.asc())
        .all()
    )
    if not rows:
        return {"shortlist": [], "count": 0, "max": MAX_SHORTLIST_VENDORS}

    vendor_ids = [r.vendor_id for r in rows]
    vendors = {
        v.id: v
        for v in db.query(VendorProfile)
        .filter(VendorProfile.id.in_(vendor_ids), VendorProfile.status == "verified")
        .all()
    }
    items = []
    for r in rows:
        v = vendors.get(r.vendor_id)
        if v:
            items.append(serialize_vendor_for_buyer(v, reveal_contact=False, shortlisted=True))
    return {"shortlist": items, "count": len(items), "max": MAX_SHORTLIST_VENDORS}


@router.post("/shortlist/{vendor_id}")
def add_to_shortlist(
    vendor_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    vendor = db.query(VendorProfile).filter(VendorProfile.id == vendor_id).first()
    if not vendor or vendor.status != "verified":
        raise HTTPException(status_code=404, detail="Verified vendor not found.")

    existing = (
        db.query(VendorShortlistItem)
        .filter(VendorShortlistItem.buyer_user_id == str(user.id), VendorShortlistItem.vendor_id == vendor_id)
        .first()
    )
    if existing:
        return get_buyer_shortlist(user=user, db=db)

    current_count = (
        db.query(VendorShortlistItem)
        .filter(VendorShortlistItem.buyer_user_id == str(user.id))
        .count()
    )
    if current_count >= MAX_SHORTLIST_VENDORS:
        raise HTTPException(
            status_code=400,
            detail=f"You can shortlist up to {MAX_SHORTLIST_VENDORS} vendors at once.",
        )

    item = VendorShortlistItem(
        id=str(uuid.uuid4()),
        buyer_user_id=str(user.id),
        vendor_id=vendor_id,
    )
    db.add(item)
    db.commit()
    return get_buyer_shortlist(user=user, db=db)


@router.delete("/shortlist/{vendor_id}")
def remove_from_shortlist(
    vendor_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    db.query(VendorShortlistItem).filter(
        VendorShortlistItem.buyer_user_id == str(user.id),
        VendorShortlistItem.vendor_id == vendor_id,
    ).delete()
    db.commit()
    return get_buyer_shortlist(user=user, db=db)


@router.post("/requests/ai-scope")
async def ai_structure_requirement_scope(
    body: AiScopeRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    if not is_paid_user(user, db):
        raise HTTPException(
            status_code=403,
            detail="AI Scope Assist is a Pro feature. Upgrade your FounderHQ plan to unlock AI scope structuring.",
        )
    scope = await generate_ai_scope(body.requirement_description, body.title)
    return {"scope": scope}


@router.post("/requests", status_code=status.HTTP_201_CREATED)
async def create_quote_request(
    body: QuoteRequestCreateInput,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    # Rate limit how many quote requests a buyer can send in a short window
    one_hour_ago = _utcnow() - timedelta(hours=1)
    recent_count = (
        db.query(QuoteRequest)
        .filter(
            QuoteRequest.buyer_user_id == str(user.id),
            QuoteRequest.created_at >= one_hour_ago,
        )
        .count()
    )
    if recent_count >= MAX_REQUESTS_PER_HOUR:
        raise HTTPException(
            status_code=429,
            detail=f"Rate limit exceeded: maximum {MAX_REQUESTS_PER_HOUR} quote requests per hour.",
        )

    if body.budget_min is not None and body.budget_max is not None and body.budget_max < body.budget_min:
        raise HTTPException(status_code=400, detail="Budget max must be >= budget min.")

    selected_vendor_ids = [vid.strip() for vid in (body.vendor_ids or []) if vid.strip()]
    if body.use_shortlist and not selected_vendor_ids:
        shortlist_rows = (
            db.query(VendorShortlistItem)
            .filter(VendorShortlistItem.buyer_user_id == str(user.id))
            .all()
        )
        selected_vendor_ids = [r.vendor_id for r in shortlist_rows]

    # Deduplicate keeping order
    selected_vendor_ids = list(dict.fromkeys(selected_vendor_ids))
    external_emails = []
    for em in (body.external_emails or []):
        cleaned = em.strip().lower()
        if cleaned:
            if not _EMAIL_RE.match(cleaned):
                raise HTTPException(status_code=400, detail=f"Invalid external vendor email '{cleaned}'.")
            if cleaned not in external_emails:
                external_emails.append(cleaned)

    if not selected_vendor_ids and not external_emails:
        raise HTTPException(status_code=400, detail="Select at least 1 verified vendor or invite an external vendor email.")
    if len(selected_vendor_ids) > MAX_SHORTLIST_VENDORS:
        raise HTTPException(status_code=400, detail=f"Maximum {MAX_SHORTLIST_VENDORS} marketplace vendors per request.")
    if len(selected_vendor_ids) + len(external_emails) > 8:
        raise HTTPException(status_code=400, detail="Maximum 8 total vendors (shortlist + external) per request.")

    verified_vendors: List[VendorProfile] = []
    if selected_vendor_ids:
        verified_vendors = (
            db.query(VendorProfile)
            .filter(VendorProfile.id.in_(selected_vendor_ids), VendorProfile.status == "verified")
            .all()
        )
        if len(verified_vendors) != len(selected_vendor_ids):
            raise HTTPException(status_code=400, detail="All selected marketplace vendors must be verified.")

    now = _utcnow()
    expires_at = now + timedelta(days=DEFAULT_REQUEST_EXPIRY_DAYS)
    req = QuoteRequest(
        id=str(uuid.uuid4()),
        buyer_user_id=str(user.id),
        buyer_name=(getattr(user, "name", None) or getattr(user, "company", None) or "Buyer").strip(),
        buyer_email=(getattr(user, "email", "") or "").strip(),
        title=body.title.strip(),
        requirement_description=body.requirement_description.strip(),
        structured_scope=body.structured_scope,
        budget_min=body.budget_min,
        budget_max=body.budget_max,
        currency=(body.currency or "INR").strip().upper(),
        deadline_date=(body.deadline_date or "").strip() or None,
        location=(body.location or "").strip() or None,
        remote_ok=bool(body.remote_ok),
        status="open",
        expires_at=expires_at,
    )
    db.add(req)

    targets: List[QuoteRequestTarget] = []
    for v in verified_vendors:
        t = QuoteRequestTarget(
            id=str(uuid.uuid4()),
            request_id=req.id,
            vendor_id=v.id,
            vendor_owner_user_id=v.owner_user_id,
            vendor_name_snapshot=v.business_name,
            status="sent",
            expires_at=expires_at,
        )
        db.add(t)
        targets.append(t)

    for ext_email in external_emails:
        token = secrets.token_urlsafe(24)
        t = QuoteRequestTarget(
            id=str(uuid.uuid4()),
            request_id=req.id,
            vendor_id=None,
            vendor_owner_user_id=None,
            vendor_name_snapshot=ext_email,
            external_email=ext_email,
            external_token=token,
            status="sent",
            expires_at=expires_at,
        )
        db.add(t)
        targets.append(t)

    db.commit()
    db.refresh(req)

    # Notify verified vendors + send 1-click magic link email to external vendors
    base_url = os.getenv("BASE_URL", "http://localhost:3000").rstrip("/")
    for t in targets:
        if t.vendor_owner_user_id:
            try:
                await send_notification(
                    user_id=t.vendor_owner_user_id,
                    title=f"New Quote Request: {req.title}",
                    content=f"{req.buyer_name} requested a quote for '{req.title}'. Submit within {DEFAULT_REQUEST_EXPIRY_DAYS} days.",
                    notification_type="vendor_rfq_new",
                    link="/vendors/dashboard",
                )
            except Exception:
                pass
        elif t.external_email and t.external_token:
            quote_link = f"{base_url}/vendors/quote/{t.external_token}"
            try:
                await send_direct_smtp(
                    to_email=t.external_email,
                    subject=f"Quote Request on FounderHQ: {req.title}",
                    html_body=(
                        f"<p>Hello,</p>"
                        f"<p><strong>{req.buyer_name}</strong> invited you to submit a quotation for <strong>{req.title}</strong> on FounderHQ.</p>"
                        f"<p><a href='{quote_link}'>Submit your quote in 1 click (no signup required)</a></p>"
                    ),
                )
            except Exception:
                pass

    return {
        "request": _serialize_buyer_request(req, targets, [], {}),
    }


def _serialize_buyer_request(
    req: QuoteRequest,
    targets: List[QuoteRequestTarget],
    quotes: List[VendorQuote],
    vendor_map: Dict[str, VendorProfile],
    review_map: Optional[Dict[str, VendorReview]] = None,
) -> Dict[str, Any]:
    quote_by_target = {q.target_id: q for q in quotes}
    return {
        "id": req.id,
        "title": req.title,
        "requirement_description": req.requirement_description,
        "structured_scope": req.structured_scope,
        "budget_min": req.budget_min,
        "budget_max": req.budget_max,
        "currency": req.currency,
        "deadline_date": req.deadline_date,
        "location": req.location,
        "remote_ok": bool(req.remote_ok),
        "status": req.status,
        "accepted_quote_id": req.accepted_quote_id,
        "ai_comparison_cache": req.ai_comparison_cache,
        "expires_at": req.expires_at.isoformat() if req.expires_at else None,
        "created_at": req.created_at.isoformat() if req.created_at else None,
        "targets": [
            {
                "id": t.id,
                "vendor_id": t.vendor_id,
                "vendor_name": t.vendor_name_snapshot,
                "is_external": t.vendor_id is None,
                "external_email": t.external_email,
                "external_quote_path": f"/vendors/quote/{t.external_token}" if t.external_token else None,
                "status": t.status,
                "decline_reason": t.decline_reason,
                "quote_id": quote_by_target[t.id].id if t.id in quote_by_target else None,
            }
            for t in targets
        ],
        "quotes": [
            _serialize_quote(
                q,
                vendor_profile=vendor_map.get(q.vendor_id) if q.vendor_id else None,
                reveal_contact=(q.status == "accepted"),
                review=(review_map or {}).get(q.id),
            )
            for q in quotes
        ],
    }


@router.get("/requests")
def buyer_list_quote_requests(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    reqs = (
        db.query(QuoteRequest)
        .filter(QuoteRequest.buyer_user_id == str(user.id))
        .order_by(QuoteRequest.created_at.desc())
        .all()
    )
    if not reqs:
        return {"requests": []}

    req_ids = [r.id for r in reqs]
    targets = db.query(QuoteRequestTarget).filter(QuoteRequestTarget.request_id.in_(req_ids)).all()
    quotes = db.query(VendorQuote).filter(VendorQuote.request_id.in_(req_ids)).all()
    vendor_ids = [q.vendor_id for q in quotes if q.vendor_id]
    vendor_map = {v.id: v for v in db.query(VendorProfile).filter(VendorProfile.id.in_(vendor_ids)).all()} if vendor_ids else {}

    t_by_req: Dict[str, List[QuoteRequestTarget]] = {}
    for t in targets:
        t_by_req.setdefault(t.request_id, []).append(t)
    q_by_req: Dict[str, List[VendorQuote]] = {}
    for q in quotes:
        q_by_req.setdefault(q.request_id, []).append(q)

    return {
        "requests": [
            _serialize_buyer_request(r, t_by_req.get(r.id, []), q_by_req.get(r.id, []), vendor_map)
            for r in reqs
        ]
    }


@router.get("/requests/{request_id}")
def buyer_get_quote_request(
    request_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    req = db.query(QuoteRequest).filter(QuoteRequest.id == request_id).first()
    if not req or req.buyer_user_id != str(user.id):
        raise HTTPException(status_code=404, detail="Quote request not found.")
    targets = db.query(QuoteRequestTarget).filter(QuoteRequestTarget.request_id == req.id).all()
    quotes = db.query(VendorQuote).filter(VendorQuote.request_id == req.id).all()
    vendor_ids = [q.vendor_id for q in quotes if q.vendor_id]
    vendor_map = {v.id: v for v in db.query(VendorProfile).filter(VendorProfile.id.in_(vendor_ids)).all()} if vendor_ids else {}
    quote_ids = [q.id for q in quotes]
    review_map = {r.quote_id: r for r in db.query(VendorReview).filter(VendorReview.quote_id.in_(quote_ids)).all()} if quote_ids else {}
    return {"request": _serialize_buyer_request(req, targets, quotes, vendor_map, review_map)}


# ─── Step 4 & 5: Comparison Table, AI Comparison Summary, Accept & Reviews ──

@router.get("/requests/{request_id}/compare")
def compare_request_quotes(
    request_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    req = db.query(QuoteRequest).filter(QuoteRequest.id == request_id).first()
    if not req or req.buyer_user_id != str(user.id):
        raise HTTPException(status_code=404, detail="Quote request not found.")

    targets = db.query(QuoteRequestTarget).filter(QuoteRequestTarget.request_id == req.id).all()
    quotes = (
        db.query(VendorQuote)
        .filter(VendorQuote.request_id == req.id)
        .order_by(VendorQuote.total_price.asc())
        .all()
    )
    vendor_ids = [q.vendor_id for q in quotes if q.vendor_id]
    vendor_map = {v.id: v for v in db.query(VendorProfile).filter(VendorProfile.id.in_(vendor_ids)).all()} if vendor_ids else {}
    quote_ids = [q.id for q in quotes]
    review_map = {r.quote_id: r for r in db.query(VendorReview).filter(VendorReview.quote_id.in_(quote_ids)).all()} if quote_ids else {}

    min_price = min((float(q.total_price) for q in quotes), default=None)
    min_days = min((int(q.delivery_days) for q in quotes), default=None)

    serialized_quotes = []
    for q in quotes:
        sq = _serialize_quote(
            q,
            vendor_profile=vendor_map.get(q.vendor_id) if q.vendor_id else None,
            reveal_contact=(q.status == "accepted"),
            review=review_map.get(q.id),
        )
        sq["is_lowest_price"] = (min_price is not None and float(q.total_price) == min_price)
        sq["is_fastest_delivery"] = (min_days is not None and int(q.delivery_days) == min_days)
        serialized_quotes.append(sq)

    req_payload = _serialize_buyer_request(req, targets, [], vendor_map, review_map)
    req_payload["quotes"] = serialized_quotes
    return {
        "request": req_payload,
        "lowest_price": min_price,
        "fastest_delivery_days": min_days,
        "is_pro": is_paid_user(user, db),
    }


@router.post("/requests/{request_id}/ai-summary")
async def ai_compare_request_quotes(
    request_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    if not is_paid_user(user, db):
        raise HTTPException(
            status_code=403,
            detail="AI Comparison Summary is a Pro feature. Upgrade your FounderHQ plan to unlock AI risk flags.",
        )

    req = db.query(QuoteRequest).filter(QuoteRequest.id == request_id).first()
    if not req or req.buyer_user_id != str(user.id):
        raise HTTPException(status_code=404, detail="Quote request not found.")

    quotes = db.query(VendorQuote).filter(VendorQuote.request_id == req.id).all()
    if not quotes:
        raise HTTPException(status_code=400, detail="At least 1 submitted quote is required for AI comparison.")

    serialized = [_serialize_quote(q) for q in quotes]
    summary = await generate_ai_comparison_summary(
        req_title=req.title,
        requirement_description=req.requirement_description,
        structured_scope=req.structured_scope,
        quotes=serialized,
    )
    req.ai_comparison_cache = summary
    req.updated_at = _utcnow()
    db.commit()
    return {"ai_summary": summary}


@router.post("/quotes/{quote_id}/shortlist")
def shortlist_quote(
    quote_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    quote = db.query(VendorQuote).filter(VendorQuote.id == quote_id).first()
    if not quote:
        raise HTTPException(status_code=404, detail="Quote not found.")
    req = db.query(QuoteRequest).filter(QuoteRequest.id == quote.request_id).first()
    if not req or req.buyer_user_id != str(user.id):
        raise HTTPException(status_code=403, detail="Unauthorized to shortlist this quote.")
    if quote.status in ("accepted", "rejected"):
        raise HTTPException(status_code=400, detail=f"Cannot shortlist quote in '{quote.status}' state.")

    quote.status = "shortlisted" if quote.status == "submitted" else "submitted"
    quote.updated_at = _utcnow()
    db.commit()
    db.refresh(quote)
    return {"quote": _serialize_quote(quote, reveal_contact=False)}


@router.post("/quotes/{quote_id}/accept")
async def accept_quote(
    quote_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    quote = db.query(VendorQuote).filter(VendorQuote.id == quote_id).first()
    if not quote:
        raise HTTPException(status_code=404, detail="Quote not found.")
    req = db.query(QuoteRequest).filter(QuoteRequest.id == quote.request_id).first()
    if not req or req.buyer_user_id != str(user.id):
        raise HTTPException(status_code=403, detail="Unauthorized to accept this quote.")
    if req.status == "awarded" and req.accepted_quote_id != quote.id:
        raise HTTPException(status_code=400, detail="Another quote has already been accepted for this request.")
    if quote.status == "rejected":
        raise HTTPException(status_code=400, detail="Rejected quotes cannot be accepted.")

    now = _utcnow()
    all_quotes = db.query(VendorQuote).filter(VendorQuote.request_id == req.id).all()
    rejected_quotes: List[VendorQuote] = []
    for q in all_quotes:
        if q.id == quote.id:
            q.status = "accepted"
        else:
            q.status = "rejected"
            rejected_quotes.append(q)
        q.updated_at = now

    # Mark any unquoted open targets as expired since award is finalized
    open_targets = (
        db.query(QuoteRequestTarget)
        .filter(QuoteRequestTarget.request_id == req.id, QuoteRequestTarget.status.in_(["sent", "viewed"]))
        .all()
    )
    for t in open_targets:
        t.status = "expired"
        t.updated_at = now

    req.status = "awarded"
    req.accepted_quote_id = quote.id
    req.updated_at = now
    db.commit()
    db.refresh(quote)

    vendor_profile = db.query(VendorProfile).filter(VendorProfile.id == quote.vendor_id).first() if quote.vendor_id else None

    # Notify accepted vendor + rejected vendors
    if quote.vendor_owner_user_id:
        try:
            await send_notification(
                user_id=quote.vendor_owner_user_id,
                title=f"Quote Accepted: {req.title}",
                content=f"{req.buyer_name} accepted your quote of {quote.currency} {quote.total_price:,.0f} for '{req.title}'.",
                notification_type="vendor_quote_accepted",
                link="/vendors/dashboard",
            )
        except Exception:
            pass
    elif quote.external_email:
        try:
            await send_direct_smtp(
                to_email=quote.external_email,
                subject=f"Your Quote Was Accepted on FounderHQ: {req.title}",
                html_body=f"<p><strong>{req.buyer_name}</strong> accepted your quote for <strong>{req.title}</strong> ({quote.currency} {quote.total_price:,.0f}).</p>",
            )
        except Exception:
            pass

    for rq in rejected_quotes:
        if rq.vendor_owner_user_id:
            try:
                await send_notification(
                    user_id=rq.vendor_owner_user_id,
                    title=f"Quote Closed: {req.title}",
                    content=f"{req.buyer_name} selected another vendor for '{req.title}'.",
                    notification_type="vendor_quote_rejected",
                    link="/vendors/dashboard",
                )
            except Exception:
                pass
        elif rq.external_email:
            try:
                await send_direct_smtp(
                    to_email=rq.external_email,
                    subject=f"Quote Update on FounderHQ: {req.title}",
                    html_body=f"<p>Thank you for quoting on <strong>{req.title}</strong>. The buyer has selected another proposal.</p>",
                )
            except Exception:
                pass

    return {
        "quote": _serialize_quote(quote, vendor_profile=vendor_profile, reveal_contact=True),
        "request_status": req.status,
    }


@router.post("/quotes/{quote_id}/review", status_code=status.HTTP_201_CREATED)
def submit_quote_review(
    quote_id: str,
    body: VendorReviewInput,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    quote = db.query(VendorQuote).filter(VendorQuote.id == quote_id).first()
    if not quote:
        raise HTTPException(status_code=404, detail="Quote not found.")
    req = db.query(QuoteRequest).filter(QuoteRequest.id == quote.request_id).first()
    if not req or req.buyer_user_id != str(user.id):
        raise HTTPException(status_code=403, detail="Unauthorized to review this quote.")
    if quote.status != "accepted":
        raise HTTPException(status_code=400, detail="Only accepted quotes can be reviewed.")
    if not quote.vendor_id:
        raise HTTPException(status_code=400, detail="Only registered marketplace vendors can be reviewed.")

    existing = db.query(VendorReview).filter(VendorReview.quote_id == quote.id).first()
    if existing:
        raise HTTPException(status_code=400, detail="You have already submitted a review for this accepted quote.")

    review = VendorReview(
        id=str(uuid.uuid4()),
        quote_id=quote.id,
        request_id=req.id,
        vendor_id=quote.vendor_id,
        buyer_user_id=str(user.id),
        buyer_name=(getattr(user, "name", None) or getattr(user, "company", None) or "FounderHQ Buyer").strip(),
        rating=int(body.rating),
        review_text=body.review_text.strip(),
    )
    db.add(review)
    db.flush()

    vendor = db.query(VendorProfile).filter(VendorProfile.id == quote.vendor_id).first()
    if vendor:
        all_reviews = db.query(VendorReview).filter(VendorReview.vendor_id == vendor.id).all()
        vendor.review_count = len(all_reviews)
        vendor.avg_rating = round(sum(r.rating for r in all_reviews) / len(all_reviews), 2) if all_reviews else 0.0
        vendor.updated_at = _utcnow()

    db.commit()
    db.refresh(review)
    return {
        "review": {
            "id": review.id,
            "quote_id": review.quote_id,
            "vendor_id": review.vendor_id,
            "buyer_name": review.buyer_name,
            "rating": review.rating,
            "review_text": review.review_text,
            "created_at": review.created_at.isoformat() if review.created_at else None,
        },
        "vendor_avg_rating": vendor.avg_rating if vendor else 0.0,
        "vendor_review_count": vendor.review_count if vendor else 0,
    }


@router.get("/quotes/{quote_id}/pdf")
async def download_quote_pdf(
    quote_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    quote = db.query(VendorQuote).filter(VendorQuote.id == quote_id).first()
    if not quote or not quote.pdf_vault_doc_id:
        raise HTTPException(status_code=404, detail="Quote PDF not found.")
    req = db.query(QuoteRequest).filter(QuoteRequest.id == quote.request_id).first()
    is_buyer = bool(req and req.buyer_user_id == str(user.id))
    is_vendor = quote.vendor_owner_user_id == str(user.id)
    is_admin = getattr(user, "role", "") == "admin"
    if not (is_buyer or is_vendor or is_admin):
        raise HTTPException(status_code=403, detail="Unauthorized to access this quote PDF.")

    vdoc = await VaultDocument.get(quote.pdf_vault_doc_id)
    if not vdoc or not vdoc.encrypted_file_path:
        raise HTTPException(status_code=404, detail="Quote PDF missing from Vault.")
    plaintext = vault_service.read_decrypted_file(
        user_id=vdoc.user_id,
        relative_path=vdoc.encrypted_file_path,
        expected_hash=vdoc.sha256_hash,
    )
    return Response(
        content=plaintext,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{quote.pdf_filename or "quote.pdf"}"',
            "Cache-Control": "no-store",
        },
    )


# ─── Hybrid Quote Hub: 1-Click External Vendor Magic-Link Quoting ─────────────

@router.get("/external-quote/{token}")
def get_external_quote_invitation(
    token: str,
    db: Session = Depends(get_sql_db),
):
    target = db.query(QuoteRequestTarget).filter(QuoteRequestTarget.external_token == token).first()
    if not target:
        raise HTTPException(status_code=404, detail="Quote invitation link is invalid.")
    req = db.query(QuoteRequest).filter(QuoteRequest.id == target.request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Parent request not found.")

    if target.status == "sent":
        target.status = "viewed"
        target.viewed_at = _utcnow()
        target.updated_at = _utcnow()
        db.commit()
        db.refresh(target)

    existing_quote = db.query(VendorQuote).filter(VendorQuote.target_id == target.id).first()
    return {
        "invitation": {
            "target_id": target.id,
            "external_email": target.external_email,
            "status": target.status,
            "expires_at": target.expires_at.isoformat() if target.expires_at else None,
            "request_title": req.title,
            "requirement_description": req.requirement_description,
            "structured_scope": req.structured_scope,
            "budget_min": req.budget_min,
            "budget_max": req.budget_max,
            "currency": req.currency,
            "deadline_date": req.deadline_date,
            "location": req.location,
            "remote_ok": bool(req.remote_ok),
            "buyer_name": req.buyer_name,
            "already_quoted": existing_quote is not None,
        }
    }


@router.post("/external-quote/{token}")
async def submit_external_quote_by_token(
    token: str,
    vendor_name: str = Form(...),
    external_phone: Optional[str] = Form(default=None),
    line_items: str = Form(default="[]"),
    total_price: float = Form(...),
    currency: str = Form(default="INR"),
    tax_included: bool = Form(default=False),
    inclusions: str = Form(default="[]"),
    exclusions: str = Form(default="[]"),
    delivery_days: int = Form(...),
    payment_terms: str = Form(default=""),
    valid_until: str = Form(default=""),
    notes: Optional[str] = Form(default=None),
    pdf_file: Optional[UploadFile] = File(default=None),
    db: Session = Depends(get_sql_db),
):
    target = db.query(QuoteRequestTarget).filter(QuoteRequestTarget.external_token == token).first()
    if not target:
        raise HTTPException(status_code=404, detail="Quote invitation link is invalid.")
    req = db.query(QuoteRequest).filter(QuoteRequest.id == target.request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Parent request not found.")

    quote = await _create_quote_for_target(
        db=db,
        target=target,
        req=req,
        vendor_profile=None,
        uploader_user_id=f"external_{target.id}",
        line_items_raw=line_items,
        total_price=total_price,
        currency=currency,
        tax_included=tax_included,
        inclusions_raw=inclusions,
        exclusions_raw=exclusions,
        delivery_days=delivery_days,
        payment_terms=payment_terms,
        valid_until=valid_until,
        notes=notes,
        external_phone=external_phone,
        vendor_name_override=vendor_name,
        pdf_file=pdf_file,
    )
    return {"quote": _serialize_quote(quote, reveal_contact=True)}


# ─── Admin Vendor Queue, Document Viewer & Approval ───────────────────────────

async def _stream_kyb_doc(vendor: VendorProfile, doc_type: str, actor: User) -> Response:
    slot = doc_type.strip().lower()
    if slot not in VENDOR_KYB_SLOTS:
        raise HTTPException(status_code=400, detail=f"Unsupported KYB document slot '{slot}'.")
    meta = (vendor.kyb_docs or {}).get(slot)
    if not meta or not meta.get("vault_doc_id"):
        raise HTTPException(status_code=404, detail="KYB document not uploaded.")

    vdoc = await VaultDocument.get(meta["vault_doc_id"])
    if not vdoc or not vdoc.encrypted_file_path:
        raise HTTPException(status_code=404, detail="Encrypted KYB document missing from Vault.")
    plaintext = vault_service.read_decrypted_file(
        user_id=vdoc.user_id,
        relative_path=vdoc.encrypted_file_path,
        expected_hash=vdoc.sha256_hash,
    )
    await vault_service.log_vault_action(
        user_id=str(actor.id),
        action="download",
        doc_id=str(vdoc.id),
        doc_title=vdoc.title,
        details=f"Accessed Vendor {vendor.id} KYB slot '{slot}'",
    )
    return Response(
        content=plaintext,
        media_type=meta.get("mime_type") or "application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{meta.get("original_filename") or slot}"',
            "Cache-Control": "no-store",
        },
    )


@router.get("/admin/queue")
def admin_list_vendors(
    status_filter: Optional[str] = Query(default=None),
    admin: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_sql_db),
):
    query = db.query(VendorProfile)
    if status_filter and status_filter != "all":
        query = query.filter(VendorProfile.status == status_filter)
    rows = query.order_by(VendorProfile.updated_at.desc()).all()

    priority = {"under_review": 0, "pending": 1, "rejected": 2, "verified": 3, "suspended": 4}
    rows.sort(key=lambda v: priority.get(v.status, 99))
    return {"vendors": [serialize_vendor_for_owner_or_admin(v, include_kyb=True) for v in rows]}


@router.get("/admin/{vendor_id}/kyb-document/{doc_type}")
async def admin_view_vendor_kyb_document(
    vendor_id: str,
    doc_type: str,
    admin: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_sql_db),
):
    vendor = db.query(VendorProfile).filter(VendorProfile.id == vendor_id).first()
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor not found.")
    return await _stream_kyb_doc(vendor, doc_type, admin)


@router.post("/admin/{vendor_id}/review")
async def admin_review_vendor(
    vendor_id: str,
    body: VendorAdminReviewRequest,
    admin: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_sql_db),
):
    vendor = db.query(VendorProfile).filter(VendorProfile.id == vendor_id).first()
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor not found.")

    action = body.action
    reason = (body.reason or "").strip()

    if action == "approve":
        if vendor.status not in ("under_review", "pending", "rejected"):
            raise HTTPException(status_code=400, detail=f"Cannot approve vendor in '{vendor.status}' status.")
        vendor.status = "verified"
        vendor.verified_badge = True
        vendor.rejection_reason = None
        notif_title = "Vendor Approved: Verified on FounderHQ"
        notif_body = f"Congratulations! {vendor.business_name} is now verified and live in the FounderHQ Vendor Marketplace."
    elif action == "reject":
        if not reason:
            raise HTTPException(status_code=400, detail="A rejection reason is required.")
        vendor.status = "rejected"
        vendor.verified_badge = False
        vendor.rejection_reason = reason
        notif_title = "Vendor Verification Update: Action Required"
        notif_body = f"{vendor.business_name} was not approved. Reason: {reason}"
    elif action == "suspend":
        vendor.status = "suspended"
        vendor.verified_badge = False
        if reason:
            vendor.rejection_reason = reason
        notif_title = "Vendor Account Suspended"
        notif_body = f"{vendor.business_name} has been suspended from the Vendor Marketplace." + (f" Reason: {reason}" if reason else "")
    elif action == "reinstate":
        if vendor.status != "suspended":
            raise HTTPException(status_code=400, detail="Only suspended vendors can be reinstated.")
        vendor.status = "verified"
        vendor.verified_badge = True
        vendor.rejection_reason = None
        notif_title = "Vendor Reinstated: Verified on FounderHQ"
        notif_body = f"{vendor.business_name} has been reinstated in the FounderHQ Vendor Marketplace."
    else:
        raise HTTPException(status_code=400, detail="Unsupported review action.")

    if body.admin_notes is not None:
        vendor.admin_notes = body.admin_notes.strip() or None
    vendor.reviewed_by = str(admin.id)
    vendor.reviewed_at = _utcnow()
    vendor.updated_at = _utcnow()
    db.commit()
    db.refresh(vendor)

    try:
        await send_notification(
            user_id=vendor.owner_user_id,
            title=notif_title,
            content=notif_body,
            notification_type="vendor_status",
            link="/vendors/dashboard",
        )
    except Exception:
        pass

    return {"vendor": serialize_vendor_for_owner_or_admin(vendor, include_kyb=True)}


# ─── Step 2: Buyer Marketplace Search & Public Vendor Profile ─────────────────

@router.get("")
def search_verified_vendors(
    q: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    city: Optional[str] = Query(default=None),
    remote_only: bool = Query(default=False),
    min_price: Optional[float] = Query(default=None, ge=0),
    max_price: Optional[float] = Query(default=None, ge=0),
    max_delivery_days: Optional[int] = Query(default=None, ge=1),
    min_rating: Optional[float] = Query(default=None, ge=0, le=5),
    sort: Literal["rating", "price", "delivery"] = Query(default="rating"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=50),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    rows = (
        db.query(VendorProfile)
        .filter(VendorProfile.status == "verified")
        .all()
    )

    q_low = (q or "").strip().lower()
    cat_low = (category or "").strip().lower()
    city_low = (city or "").strip().lower()

    filtered: List[VendorProfile] = []
    for v in rows:
        if remote_only and not v.serves_remote:
            continue
        if city_low and city_low not in (v.city or "").lower() and city_low not in (v.state or "").lower():
            continue
        if cat_low and not any(cat_low == str(c).lower() for c in (v.categories or [])):
            continue
        if min_rating is not None and float(v.avg_rating or 0.0) < min_rating:
            continue
        if max_delivery_days is not None:
            if v.min_delivery_days is None or int(v.min_delivery_days) > max_delivery_days:
                continue
        if min_price is not None:
            v_hi = v.max_price if v.max_price is not None else v.min_price
            if v_hi is None or float(v_hi) < min_price:
                continue
        if max_price is not None:
            v_lo = v.min_price
            if v_lo is None or float(v_lo) > max_price:
                continue
        if q_low:
            haystack = " ".join([
                v.business_name or "",
                v.description or "",
                v.city or "",
                v.state or "",
                " ".join(v.categories or []),
                " ".join(f"{s.get('title', '')} {s.get('description', '')}" for s in (v.services or [])),
            ]).lower()
            if q_low not in haystack:
                continue
        filtered.append(v)

    if sort == "price":
        filtered.sort(key=lambda v: (v.min_price is None, float(v.min_price or 1e12), -float(v.avg_rating or 0.0)))
    elif sort == "delivery":
        filtered.sort(key=lambda v: (v.min_delivery_days is None, int(v.min_delivery_days or 9999), -float(v.avg_rating or 0.0)))
    else:
        filtered.sort(key=lambda v: (-float(v.avg_rating or 0.0), -int(v.review_count or 0), v.business_name or ""))

    total = len(filtered)
    start = (page - 1) * page_size
    paged = filtered[start: start + page_size]

    shortlist_ids = {
        r.vendor_id
        for r in db.query(VendorShortlistItem).filter(VendorShortlistItem.buyer_user_id == str(user.id)).all()
    }

    return {
        "vendors": [
            serialize_vendor_for_buyer(
                v,
                reveal_contact=False,
                shortlisted=(v.id in shortlist_ids),
            )
            for v in paged
        ],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": max(1, (total + page_size - 1) // page_size),
    }


@router.get("/{vendor_id}")
def get_public_vendor_profile(
    vendor_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    vendor = db.query(VendorProfile).filter(VendorProfile.id == vendor_id).first()
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor not found.")
    is_owner = vendor.owner_user_id == str(user.id)
    is_admin = getattr(user, "role", "") == "admin"
    if vendor.status != "verified" and not is_owner and not is_admin:
        raise HTTPException(status_code=404, detail="Vendor not found.")

    shortlisted = (
        db.query(VendorShortlistItem)
        .filter(VendorShortlistItem.buyer_user_id == str(user.id), VendorShortlistItem.vendor_id == vendor.id)
        .first()
        is not None
    )
    reveal_contact = is_owner or is_admin or _buyer_has_accepted_vendor(db, str(user.id), vendor.id)
    reviews = (
        db.query(VendorReview)
        .filter(VendorReview.vendor_id == vendor.id)
        .order_by(VendorReview.created_at.desc())
        .all()
    )
    return {
        "vendor": serialize_vendor_for_buyer(
            vendor,
            reveal_contact=reveal_contact,
            shortlisted=shortlisted,
            reviews=reviews,
        )
    }


@router.get("/{vendor_id}/logo")
async def get_vendor_logo(
    vendor_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    vendor = db.query(VendorProfile).filter(VendorProfile.id == vendor_id).first()
    if not vendor or not vendor.logo_vault_doc_id:
        raise HTTPException(status_code=404, detail="Vendor logo not found.")
    is_owner = vendor.owner_user_id == str(user.id)
    is_admin = getattr(user, "role", "") == "admin"
    if vendor.status != "verified" and not is_owner and not is_admin:
        raise HTTPException(status_code=403, detail="Unauthorized to view unverified vendor logo.")

    vdoc = await VaultDocument.get(vendor.logo_vault_doc_id)
    if not vdoc or not vdoc.encrypted_file_path:
        raise HTTPException(status_code=404, detail="Logo asset missing.")
    plaintext = vault_service.read_decrypted_file(
        user_id=vdoc.user_id,
        relative_path=vdoc.encrypted_file_path,
        expected_hash=vdoc.sha256_hash,
    )
    return Response(content=plaintext, media_type=vdoc.mime_type or "image/png", headers={"Cache-Control": "private, max-age=300"})


@router.get("/{vendor_id}/portfolio-file/{doc_id}")
async def download_vendor_portfolio_file(
    vendor_id: str,
    doc_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    vendor = db.query(VendorProfile).filter(VendorProfile.id == vendor_id).first()
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor not found.")
    is_owner = vendor.owner_user_id == str(user.id)
    is_admin = getattr(user, "role", "") == "admin"
    if vendor.status != "verified" and not is_owner and not is_admin:
        raise HTTPException(status_code=403, detail="Unauthorized to access unverified vendor portfolio.")

    attached_ids = {p.get("attachment_vault_doc_id") for p in (vendor.portfolio or []) if p.get("attachment_vault_doc_id")}
    if doc_id not in attached_ids:
        raise HTTPException(status_code=404, detail="Portfolio attachment not found on vendor profile.")

    vdoc = await VaultDocument.get(doc_id)
    if not vdoc or not vdoc.encrypted_file_path:
        raise HTTPException(status_code=404, detail="Portfolio asset missing.")
    plaintext = vault_service.read_decrypted_file(
        user_id=vdoc.user_id,
        relative_path=vdoc.encrypted_file_path,
        expected_hash=vdoc.sha256_hash,
    )
    return Response(
        content=plaintext,
        media_type=vdoc.mime_type or "application/octet-stream",
        headers={
            "Content-Disposition": f'inline; filename="{vdoc.filename or "portfolio"}"',
            "Cache-Control": "private, max-age=300",
        },
    )
