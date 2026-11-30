from datetime import datetime, timezone
import os
from pathlib import Path
import re
from typing import Literal, Optional
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_roles
from app.database import get_sql_db
from app.models.company import Company
from app.models.user import User
from app.models.vault_document import VaultDocument
from app.services import vault_service

router = APIRouter(prefix="/companies", tags=["Companies"])

ALLOWED_DOC_TYPES = {
    "cert_incorporation",
    "company_pan",
    "gst_certificate",
    "company_address_proof",
    "founder_pan",
    "founder_aadhaar",
    "founder_selfie",
    "board_resolution",
}

MAX_DOC_BYTES = 10 * 1024 * 1024  # 10 MB
MAGIC_SIGNATURES = {
    "application/pdf": (b"%PDF-",),
    "image/png": (b"\x89PNG\r\n\x1a\n",),
    "image/jpeg": (b"\xff\xd8\xff",),
}
EXT_FOR_MIME = {
    "application/pdf": (".pdf",),
    "image/png": (".png",),
    "image/jpeg": (".jpg", ".jpeg"),
}
_SAFE_NAME_RE = re.compile(r"[^a-zA-Z0-9._-]+")


class CompanyCreateRequest(BaseModel):
    company_name: str = Field(min_length=1, max_length=255)
    legal_entity_name: str = Field(min_length=1, max_length=255)
    entity_type: str = Field(default="Private Limited", max_length=64)
    cin_or_ein: str = Field(min_length=3, max_length=128)
    company_pan: Optional[str] = Field(default=None, max_length=64)
    gst_number: Optional[str] = Field(default=None, max_length=64)
    incorporation_date: Optional[str] = Field(default=None, max_length=32)
    dpiit_recognized: bool = False
    dpiit_number: Optional[str] = Field(default=None, max_length=100)
    sector: str = Field(default="Technology", max_length=128)
    stage: str = Field(default="Seed", max_length=64)
    country: str = Field(default="India", max_length=64)
    state: Optional[str] = Field(default=None, max_length=128)
    registered_address: Optional[str] = Field(default=None, max_length=2000)
    website_url: Optional[str] = Field(default=None, max_length=512)
    linkedin_url: Optional[str] = Field(default=None, max_length=512)
    product_demo_url: Optional[str] = Field(default=None, max_length=512)
    profile_summary: Optional[str] = Field(default=None, max_length=4000)

    primary_contact_name: str = Field(min_length=1, max_length=255)
    primary_contact_email: str = Field(min_length=3, max_length=255)
    primary_contact_phone: str = Field(min_length=4, max_length=64)
    primary_contact_role: str = Field(default="Founder & CEO", max_length=128)
    primary_contact_linkedin: Optional[str] = Field(default=None, max_length=512)
    set_as_default: bool = True


class CompanyUpdateRequest(BaseModel):
    company_name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    legal_entity_name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    entity_type: Optional[str] = Field(default=None, max_length=64)
    cin_or_ein: Optional[str] = Field(default=None, min_length=3, max_length=128)
    company_pan: Optional[str] = Field(default=None, max_length=64)
    gst_number: Optional[str] = Field(default=None, max_length=64)
    incorporation_date: Optional[str] = Field(default=None, max_length=32)
    dpiit_recognized: Optional[bool] = None
    dpiit_number: Optional[str] = Field(default=None, max_length=100)
    sector: Optional[str] = Field(default=None, max_length=128)
    stage: Optional[str] = Field(default=None, max_length=64)
    country: Optional[str] = Field(default=None, max_length=64)
    state: Optional[str] = Field(default=None, max_length=128)
    registered_address: Optional[str] = Field(default=None, max_length=2000)
    website_url: Optional[str] = Field(default=None, max_length=512)
    linkedin_url: Optional[str] = Field(default=None, max_length=512)
    product_demo_url: Optional[str] = Field(default=None, max_length=512)
    profile_summary: Optional[str] = Field(default=None, max_length=4000)

    primary_contact_name: Optional[str] = Field(default=None, max_length=255)
    primary_contact_email: Optional[str] = Field(default=None, max_length=255)
    primary_contact_phone: Optional[str] = Field(default=None, max_length=64)
    primary_contact_role: Optional[str] = Field(default=None, max_length=128)
    primary_contact_linkedin: Optional[str] = Field(default=None, max_length=512)
    set_as_default: Optional[bool] = None


class CompanyAdminReviewRequest(BaseModel):
    kyb_status: Literal["verified", "rejected"]
    kyc_status: Optional[Literal["verified", "rejected"]] = None
    verification_notes: Optional[str] = Field(default=None, max_length=1000)


class LinkVaultDocumentRequest(BaseModel):
    doc_type: str = Field(min_length=1, max_length=64)
    vault_doc_id: str = Field(min_length=1, max_length=128)


def serialize_company(company: Company) -> dict:
    docs_meta = {}
    for k, meta in (company.compliance_docs or {}).items():
        docs_meta[k] = {
            "doc_type": k,
            "vault_doc_id": meta.get("vault_doc_id"),
            "original_filename": meta.get("original_filename"),
            "mime_type": meta.get("mime_type"),
            "size_bytes": meta.get("size_bytes"),
            "sha256_hash": meta.get("sha256_hash"),
            "uploaded_at": meta.get("uploaded_at"),
        }

    return {
        "id": company.id,
        "owner_user_id": company.owner_user_id,
        "is_default": bool(company.is_default),
        "company_name": company.company_name,
        "legal_entity_name": company.legal_entity_name,
        "entity_type": company.entity_type,
        "cin_or_ein": company.cin_or_ein,
        "company_pan": company.company_pan,
        "gst_number": company.gst_number,
        "incorporation_date": company.incorporation_date,
        "dpiit_recognized": bool(company.dpiit_recognized),
        "dpiit_number": company.dpiit_number,
        "sector": company.sector,
        "stage": company.stage,
        "country": company.country,
        "state": company.state,
        "registered_address": company.registered_address,
        "website_url": company.website_url,
        "linkedin_url": company.linkedin_url,
        "product_demo_url": company.product_demo_url,
        "profile_summary": company.profile_summary,
        "primary_contact_name": company.primary_contact_name,
        "primary_contact_email": company.primary_contact_email,
        "primary_contact_phone": company.primary_contact_phone,
        "primary_contact_role": company.primary_contact_role,
        "primary_contact_linkedin": company.primary_contact_linkedin,
        "compliance_docs": docs_meta,
        "kyb_status": company.kyb_status,
        "kyc_status": company.kyc_status,
        "verification_notes": company.verification_notes,
        "created_at": company.created_at.isoformat() if company.created_at else None,
        "updated_at": company.updated_at.isoformat() if company.updated_at else None,
    }


def resolve_user_company(db: Session, user: User, company_id: Optional[str] = None) -> Optional[Company]:
    """Resolve explicit or default Company belonging to the founder (or any if admin)."""
    is_admin = getattr(user, "role", "founder") == "admin"
    if company_id:
        company = db.query(Company).filter(Company.id == company_id).first()
        if not company:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Registered company not found.")
        if company.owner_user_id != str(user.id) and not is_admin:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not own this company.")
        return company

    owned = (
        db.query(Company)
        .filter(Company.owner_user_id == str(user.id))
        .order_by(Company.is_default.desc(), Company.created_at.asc())
        .first()
    )
    return owned


def vault_download_url(doc_id: str) -> str:
    return f"/api/v1/vault/documents/{doc_id}/download"


async def resolve_vault_document(
    vault_doc_id: str,
    user: User,
    action: str = "link",
    details: Optional[str] = None,
) -> VaultDocument:
    """Verify Secure Vault ownership of a VaultDocument and record an audit log."""
    doc = await VaultDocument.get(vault_doc_id)
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Vault document '{vault_doc_id}' not found. Upload documents to Secure Vault first.",
        )
    is_admin = getattr(user, "role", "founder") == "admin"
    if doc.user_id != str(user.id) and not is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not own this Secure Vault document.",
        )
    if doc.is_secret_note or not doc.encrypted_file_path:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Secret text notes cannot be attached as compliance files.",
        )
    await vault_service.log_vault_action(
        user_id=str(user.id),
        action=action,
        doc_id=str(doc.id),
        doc_title=doc.title or doc.filename,
        details=details or f"Attached {doc.filename} via Secure Vault",
    )
    return doc


def _assert_company_owner_or_admin(company: Company, user: User) -> None:
    if getattr(user, "role", "founder") == "admin":
        return
    if company.owner_user_id == str(user.id):
        return
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized for this company.")


@router.get("/me")
def list_my_companies(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    rows = (
        db.query(Company)
        .filter(Company.owner_user_id == str(user.id))
        .order_by(Company.is_default.desc(), Company.created_at.asc())
        .all()
    )
    serialized = [serialize_company(c) for c in rows]
    return {
        "companies": serialized,
        "active_company": serialized[0] if serialized else None,
    }


@router.get("/active")
def get_active_company(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    company = resolve_user_company(db, user, None)
    if not company:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No registered company found. Register your startup in My Company first.",
        )
    return serialize_company(company)


@router.get("/admin/list")
def admin_list_companies(
    user: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_sql_db),
):
    rows = db.query(Company).order_by(Company.created_at.desc()).all()
    return [serialize_company(c) for c in rows]


@router.get("/{company_id}")
def get_company(
    company_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    company = db.query(Company).filter(Company.id == company_id).first()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Company not found.")
    _assert_company_owner_or_admin(company, user)
    return serialize_company(company)


@router.post("", status_code=status.HTTP_201_CREATED)
def register_company(
    body: CompanyCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    existing_count = db.query(Company).filter(Company.owner_user_id == str(user.id)).count()
    should_default = body.set_as_default or existing_count == 0
    if should_default and existing_count > 0:
        db.query(Company).filter(Company.owner_user_id == str(user.id)).update({"is_default": False})

    company = Company(
        id=str(uuid.uuid4()),
        owner_user_id=str(user.id),
        is_default=should_default,
        company_name=body.company_name.strip(),
        legal_entity_name=body.legal_entity_name.strip(),
        entity_type=body.entity_type.strip(),
        cin_or_ein=body.cin_or_ein.strip().upper(),
        company_pan=body.company_pan.strip().upper() if body.company_pan else None,
        gst_number=body.gst_number.strip().upper() if body.gst_number else None,
        incorporation_date=body.incorporation_date,
        dpiit_recognized=bool(body.dpiit_recognized),
        dpiit_number=body.dpiit_number.strip() if body.dpiit_number else None,
        sector=body.sector.strip(),
        stage=body.stage.strip(),
        country=body.country.strip(),
        state=body.state.strip() if body.state else None,
        registered_address=body.registered_address.strip() if body.registered_address else None,
        website_url=body.website_url.strip() if body.website_url else None,
        linkedin_url=body.linkedin_url.strip() if body.linkedin_url else None,
        product_demo_url=body.product_demo_url.strip() if body.product_demo_url else None,
        profile_summary=body.profile_summary.strip() if body.profile_summary else None,
        primary_contact_name=body.primary_contact_name.strip(),
        primary_contact_email=body.primary_contact_email.strip(),
        primary_contact_phone=body.primary_contact_phone.strip(),
        primary_contact_role=body.primary_contact_role.strip(),
        primary_contact_linkedin=body.primary_contact_linkedin.strip() if body.primary_contact_linkedin else None,
        compliance_docs={},
        kyb_status="unverified",
        kyc_status="unverified",
    )
    db.add(company)
    db.commit()
    db.refresh(company)
    return serialize_company(company)


@router.put("/{company_id}")
def update_company(
    company_id: str,
    body: CompanyUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    company = db.query(Company).filter(Company.id == company_id).first()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Company not found.")
    _assert_company_owner_or_admin(company, user)

    updates = body.model_dump(exclude_unset=True)
    set_default = updates.pop("set_as_default", None)
    if set_default:
        db.query(Company).filter(Company.owner_user_id == company.owner_user_id).update({"is_default": False})
        company.is_default = True

    for field_name, val in updates.items():
        if isinstance(val, str):
            val = val.strip() or None
        if field_name in ("cin_or_ein", "company_pan", "gst_number") and isinstance(val, str):
            val = val.upper()
        setattr(company, field_name, val)

    company.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(company)
    return serialize_company(company)


@router.post("/{company_id}/set-default")
def set_default_company(
    company_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    company = db.query(Company).filter(Company.id == company_id).first()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Company not found.")
    _assert_company_owner_or_admin(company, user)

    db.query(Company).filter(Company.owner_user_id == company.owner_user_id).update({"is_default": False})
    company.is_default = True
    company.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(company)
    return serialize_company(company)


async def _attach_vault_doc_to_company(
    company: Company,
    slot: str,
    vault_doc: VaultDocument,
    actor_user_id: str,
    db: Session,
) -> dict:
    docs = dict(company.compliance_docs or {})
    docs[slot] = {
        "vault_doc_id": str(vault_doc.id),
        "storage_path": vault_doc.encrypted_file_path,
        "original_filename": vault_doc.filename,
        "mime_type": vault_doc.mime_type,
        "size_bytes": vault_doc.file_size,
        "sha256_hash": vault_doc.sha256_hash,
        "uploaded_at": datetime.now(timezone.utc).isoformat(),
    }
    company.compliance_docs = docs
    if slot.startswith("founder_") and company.kyc_status == "unverified":
        company.kyc_status = "pending"
    elif company.kyb_status == "unverified":
        company.kyb_status = "pending"

    company.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(company)

    await vault_service.log_vault_action(
        user_id=actor_user_id,
        action="link_company",
        doc_id=str(vault_doc.id),
        doc_title=vault_doc.title,
        details=f"Linked Vault document to company {company.id} slot '{slot}'",
    )
    return serialize_company(company)


@router.post("/{company_id}/link-vault-document")
async def link_company_vault_document(
    company_id: str,
    body: LinkVaultDocumentRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    """Attach an existing Secure Vault document to a Company legal compliance slot."""
    company = db.query(Company).filter(Company.id == company_id).first()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Company not found.")
    _assert_company_owner_or_admin(company, user)

    slot = body.doc_type.strip().lower()
    if slot not in ALLOWED_DOC_TYPES:
        raise HTTPException(status_code=400, detail=f"Unsupported company document type '{slot}'.")

    vault_doc = await VaultDocument.get(body.vault_doc_id)
    if not vault_doc or (vault_doc.user_id != str(user.id) and getattr(user, "role", "founder") != "admin"):
        raise HTTPException(status_code=404, detail="Document not found in your Secure Vault.")
    if not vault_doc.encrypted_file_path:
        raise HTTPException(status_code=400, detail="Selected Vault item is not a file upload.")

    return await _attach_vault_doc_to_company(company, slot, vault_doc, str(user.id), db)


@router.post("/{company_id}/documents")
async def upload_company_document(
    company_id: str,
    doc_type: str = Form(...),
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    """Store document in Secure Vault first, then attach it to the Company slot."""
    company = db.query(Company).filter(Company.id == company_id).first()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Company not found.")
    _assert_company_owner_or_admin(company, user)

    slot = doc_type.strip().lower()
    if slot not in ALLOWED_DOC_TYPES:
        raise HTTPException(status_code=400, detail=f"Unsupported company document type '{slot}'.")

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(raw_bytes) > MAX_DOC_BYTES:
        raise HTTPException(status_code=413, detail="Document exceeds 10 MB size limit.")

    mime = (file.content_type or "").split(";")[0].strip().lower()
    if mime not in MAGIC_SIGNATURES:
        raise HTTPException(status_code=400, detail="Only PDF, PNG, or JPEG documents are allowed.")

    safe_name = _SAFE_NAME_RE.sub("_", os.path.basename(file.filename or "document.bin"))
    ext = Path(safe_name).suffix.lower()
    if ext and ext not in EXT_FOR_MIME[mime]:
        raise HTTPException(status_code=400, detail="File extension does not match MIME type.")
    if not any(raw_bytes.startswith(sig) for sig in MAGIC_SIGNATURES[mime]):
        raise HTTPException(status_code=400, detail="File content failed signature check.")

    relative_path, sha256_hash, plain_size = vault_service.save_encrypted_file(
        user_id=str(user.id),
        filename=safe_name,
        data=raw_bytes,
    )
    vault_doc = VaultDocument(
        user_id=str(user.id),
        title=f"{company.company_name} — {slot}",
        filename=safe_name,
        file_type=ext.lstrip(".") or "bin",
        mime_type=mime,
        file_size=plain_size,
        category="compliance",
        tags=["company", slot, company.id],
        encrypted_file_path=relative_path,
        sha256_hash=sha256_hash,
        is_secret_note=False,
        last_accessed_at=datetime.utcnow(),
    )
    await vault_doc.insert()
    await vault_service.log_vault_action(
        user_id=str(user.id),
        action="upload",
        doc_id=str(vault_doc.id),
        doc_title=vault_doc.title,
        details=f"Uploaded via Company compliance slot '{slot}'",
    )
    return await _attach_vault_doc_to_company(company, slot, vault_doc, str(user.id), db)


@router.get("/{company_id}/documents/{doc_type}")
async def download_company_document(
    company_id: str,
    doc_type: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db),
):
    company = db.query(Company).filter(Company.id == company_id).first()
    if not company:
        raise HTTPException(status_code=404, detail="Company not found.")
    _assert_company_owner_or_admin(company, user)

    slot = doc_type.strip().lower()
    meta = (company.compliance_docs or {}).get(slot)
    if not meta:
        raise HTTPException(status_code=404, detail="Compliance document not found.")

    vault_doc_id = meta.get("vault_doc_id")
    if vault_doc_id:
        vdoc = await VaultDocument.get(vault_doc_id)
        if not vdoc or not vdoc.encrypted_file_path:
            raise HTTPException(status_code=404, detail="Vault file missing.")
        plaintext = vault_service.read_decrypted_file(
            user_id=vdoc.user_id,
            relative_path=vdoc.encrypted_file_path,
            expected_hash=vdoc.sha256_hash,
        )
        await vault_service.log_vault_action(
            user_id=str(user.id),
            action="download",
            doc_id=str(vdoc.id),
            doc_title=vdoc.title,
            details=f"Downloaded from Company {company.id} slot '{slot}'",
        )
    else:
        raise HTTPException(status_code=404, detail="Vault document reference missing.")

    return Response(
        content=plaintext,
        media_type=meta.get("mime_type") or "application/octet-stream",
        headers={
            "Content-Disposition": f'attachment; filename="{meta.get("original_filename") or "document"}"',
            "Cache-Control": "no-store",
        },
    )


@router.post("/admin/{company_id}/review")
def admin_review_company(
    company_id: str,
    body: CompanyAdminReviewRequest,
    user: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_sql_db),
):
    company = db.query(Company).filter(Company.id == company_id).first()
    if not company:
        raise HTTPException(status_code=404, detail="Company not found.")

    company.kyb_status = body.kyb_status
    if body.kyc_status is not None:
        company.kyc_status = body.kyc_status
    company.verification_notes = body.verification_notes
    company.verified_by = str(user.id)
    company.verified_at = datetime.now(timezone.utc)
    company.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(company)
    return serialize_company(company)
