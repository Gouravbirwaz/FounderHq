"""Encrypted document vault for Startup League verification uploads."""

import os
import re
import uuid
from pathlib import Path
from typing import Tuple

from cryptography.fernet import Fernet
from fastapi import HTTPException, status

from app.config import Settings

MAGIC_SIGNATURES: dict[str, tuple[bytes, ...]] = {
    "application/pdf": (b"%PDF-",),
    "image/png": (b"\x89PNG\r\n\x1a\n",),
    "image/jpeg": (b"\xff\xd8\xff",),
}

EXTENSION_FOR_MIME: dict[str, tuple[str, ...]] = {
    "application/pdf": (".pdf",),
    "image/png": (".png",),
    "image/jpeg": (".jpg", ".jpeg"),
}

_SAFE_NAME_RE = re.compile(r"[^a-zA-Z0-9._-]+")


def _vault_root(settings: Settings) -> Path:
    root = Path(settings.vault_storage_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root


def validate_upload(
    raw_bytes: bytes,
    filename: str | None,
    content_type: str | None,
    settings: Settings,
) -> Tuple[str, str]:
    """Validate size, MIME type, extension, and file magic bytes."""
    if not raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )

    if len(raw_bytes) > settings.max_document_size_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds maximum allowed size of {settings.max_document_size_bytes} bytes.",
        )

    mime = (content_type or "").split(";")[0].strip().lower()
    if mime not in settings.allowed_document_mime_types:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{mime or 'unknown'}'. Allowed: {', '.join(settings.allowed_document_mime_types)}.",
        )

    safe_name = _SAFE_NAME_RE.sub("_", os.path.basename(filename or "document.bin"))
    ext = Path(safe_name).suffix.lower()
    allowed_exts = EXTENSION_FOR_MIME.get(mime, ())
    if ext and allowed_exts and ext not in allowed_exts:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File extension '{ext}' does not match content type '{mime}'.",
        )

    expected_sigs = MAGIC_SIGNATURES.get(mime, ())
    if expected_sigs and not any(raw_bytes.startswith(sig) for sig in expected_sigs):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File content does not match declared file format.",
        )

    return safe_name, mime


def save_encrypted_document(
    entry_id: str,
    raw_bytes: bytes,
    filename: str | None,
    content_type: str | None,
    settings: Settings,
) -> dict:
    """Validate, encrypt with Fernet, and store document outside static paths."""
    safe_name, mime = validate_upload(raw_bytes, filename, content_type, settings)
    fernet = Fernet(settings.doc_encryption_key)
    ciphertext = fernet.encrypt(raw_bytes)

    entry_dir = _vault_root(settings) / str(entry_id)
    entry_dir.mkdir(parents=True, exist_ok=True)
    blob_name = f"{uuid.uuid4().hex}.enc"
    blob_path = entry_dir / blob_name
    blob_path.write_bytes(ciphertext)

    return {
        "file_ref": f"enc://{entry_id}/{blob_name}",
        "original_filename": safe_name,
        "mime_type": mime,
        "size_bytes": len(raw_bytes),
    }


def read_decrypted_document(file_ref: str, settings: Settings) -> bytes:
    """Resolve encrypted reference inside vault directory and decrypt."""
    if not file_ref or not file_ref.startswith("enc://"):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document payload not found.")

    rel_part = file_ref[len("enc://"):].lstrip("/")
    root = _vault_root(settings)
    target = (root / rel_part).resolve()

    if not str(target).startswith(str(root) + os.sep) or not target.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Encrypted document blob missing.")

    fernet = Fernet(settings.doc_encryption_key)
    return fernet.decrypt(target.read_bytes())
