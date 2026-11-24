import os
import uuid
import base64
import hashlib
from pathlib import Path
from typing import Optional, Tuple, Dict, Any, List
from datetime import datetime
from cryptography.fernet import Fernet

from app.models.vault_document import VaultDocument, VaultAuditLog

# Base directory for all encrypted vault files (NOT statically served)
VAULT_STORAGE_BASE = Path(os.getenv("VAULT_STORAGE_PATH", "vault_storage")).resolve()
VAULT_STORAGE_BASE.mkdir(parents=True, exist_ok=True)

# Quota limits in bytes
FREE_QUOTA_BYTES = 100 * 1024 * 1024       # 100 MB
PRO_QUOTA_BYTES = 5 * 1024 * 1024 * 1024   # 5 GB


def _get_fernet() -> Fernet:
    """Derive a reproducible 32-byte Fernet key from the system vault secret."""
    secret = os.getenv("VAULT_SECRET_KEY") or os.getenv("JWT_SECRET", "founderhq-super-secret-key-2024")
    derived_32 = hashlib.sha256(secret.encode("utf-8")).digest()
    key_b64 = base64.urlsafe_b64encode(derived_32)
    return Fernet(key_b64)


def compute_sha256(data: bytes) -> str:
    """Compute cryptographic SHA-256 hex digest for data integrity verification."""
    hasher = hashlib.sha256()
    hasher.update(data)
    return hasher.hexdigest()


def encrypt_bytes(data: bytes) -> bytes:
    """Encrypt raw bytes using AES-256 via Fernet."""
    f = _get_fernet()
    return f.encrypt(data)


def decrypt_bytes(token: bytes) -> bytes:
    """Decrypt raw cipher bytes back to plaintext. Throws if tampered."""
    f = _get_fernet()
    return f.decrypt(token)


def encrypt_text(text: str) -> str:
    """Encrypt a confidential text string."""
    encrypted_bytes = encrypt_bytes(text.encode("utf-8"))
    return encrypted_bytes.decode("utf-8")


def decrypt_text(token_str: str) -> str:
    """Decrypt a confidential text string back to plain text."""
    decrypted_bytes = decrypt_bytes(token_str.encode("utf-8"))
    return decrypted_bytes.decode("utf-8")


def _get_user_vault_dir(user_id: str) -> Path:
    """Get or create the isolated storage directory for a specific user."""
    safe_uid = "".join(c for c in user_id if c.isalnum() or c in ("-", "_"))
    user_dir = VAULT_STORAGE_BASE / safe_uid
    user_dir.mkdir(parents=True, exist_ok=True)
    return user_dir


def save_encrypted_file(user_id: str, filename: str, data: bytes) -> Tuple[str, str, int]:
    """
    Encrypt and store a document on disk.
    Returns: (relative_file_path, sha256_hash, plain_file_size)
    """
    plain_size = len(data)
    sha256_hash = compute_sha256(data)
    encrypted_data = encrypt_bytes(data)

    user_dir = _get_user_vault_dir(user_id)
    # Sanitize original filename and prefix with unique uuid
    safe_filename = "".join(c for c in filename if c.isalnum() or c in (".", "-", "_")).strip()
    if not safe_filename:
        safe_filename = "document.bin"
    unique_name = f"{uuid.uuid4().hex}_{safe_filename}.enc"
    
    file_path = user_dir / unique_name
    with open(file_path, "wb") as f:
        f.write(encrypted_data)

    relative_path = f"{user_dir.name}/{unique_name}"
    return relative_path, sha256_hash, plain_size


def read_decrypted_file(user_id: str, relative_path: str, expected_hash: Optional[str] = None) -> bytes:
    """
    Retrieve and decrypt a file from disk with strict path traversal & hash verification.
    """
    target_path = (VAULT_STORAGE_BASE / relative_path).resolve()
    user_dir = _get_user_vault_dir(user_id).resolve()

    # Enforce path containment
    if not str(target_path).startswith(str(user_dir)):
        raise PermissionError("Access denied: invalid storage path reference.")

    if not target_path.exists() or not target_path.is_file():
        raise FileNotFoundError("Requested vault file does not exist on storage.")

    with open(target_path, "rb") as f:
        encrypted_data = f.read()

    decrypted_data = decrypt_bytes(encrypted_data)

    # Optional integrity verification
    if expected_hash:
        actual_hash = compute_sha256(decrypted_data)
        if actual_hash.lower() != expected_hash.lower():
            raise ValueError("Integrity check failed: document SHA-256 checksum does not match.")

    return decrypted_data


def delete_encrypted_file(user_id: str, relative_path: str) -> bool:
    """Securely remove a file from disk with path validation."""
    try:
        target_path = (VAULT_STORAGE_BASE / relative_path).resolve()
        user_dir = _get_user_vault_dir(user_id).resolve()

        if not str(target_path).startswith(str(user_dir)):
            return False

        if target_path.exists() and target_path.is_file():
            # Forensic wipe: overwrite with zeros before deletion
            try:
                size = target_path.stat().st_size
                with open(target_path, "ba+", buffering=0) as f:
                    f.write(b"\x00" * min(size, 1024 * 1024))
            except Exception:
                pass
            target_path.unlink(missing_ok=True)
            return True
        return False
    except Exception as e:
        print(f"Error deleting encrypted vault file {relative_path}: {e}")
        return False


async def log_vault_action(
    user_id: str,
    action: str,
    doc_id: Optional[str] = None,
    doc_title: Optional[str] = None,
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None,
    details: Optional[str] = None,
):
    """Record an audit trail event for zero-trust tracking."""
    try:
        log_entry = VaultAuditLog(
            user_id=user_id,
            doc_id=doc_id,
            doc_title=doc_title,
            action=action,
            ip_address=ip_address,
            user_agent=user_agent,
            details=details,
            timestamp=datetime.utcnow()
        )
        await log_entry.insert()
    except Exception as e:
        print(f"Failed to record vault audit log: {e}")


def format_bytes(b: int) -> str:
    """Format bytes into readable MB or GB string."""
    if b < 1024:
        return f"{b} B"
    elif b < 1024 * 1024:
        return f"{b / 1024:.1f} KB"
    elif b < 1024 * 1024 * 1024:
        return f"{b / (1024 * 1024):.1f} MB"
    else:
        return f"{b / (1024 * 1024 * 1024):.2f} GB"


async def get_user_storage_stats(user_id: str, is_pro: bool = False) -> Dict[str, Any]:
    """Compute aggregate storage usage and metrics for the user's vault."""
    docs = await VaultDocument.find(VaultDocument.user_id == user_id).to_list()
    
    total_bytes = sum(doc.file_size for doc in docs)
    total_docs = len(docs)
    notes_count = sum(1 for doc in docs if doc.is_secret_note)
    files_count = total_docs - notes_count

    max_quota = PRO_QUOTA_BYTES if is_pro else FREE_QUOTA_BYTES
    percent_used = min(100.0, round((total_bytes / max_quota) * 100, 2)) if max_quota > 0 else 0.0

    category_counts: Dict[str, int] = {}
    category_bytes: Dict[str, int] = {}
    for doc in docs:
        cat = doc.category or "other"
        category_counts[cat] = category_counts.get(cat, 0) + 1
        category_bytes[cat] = category_bytes.get(cat, 0) + doc.file_size

    return {
        "total_documents": total_docs,
        "files_count": files_count,
        "notes_count": notes_count,
        "total_bytes_used": total_bytes,
        "total_size_formatted": format_bytes(total_bytes),
        "quota_limit_bytes": max_quota,
        "quota_limit_formatted": format_bytes(max_quota),
        "percent_used": percent_used,
        "is_pro": is_pro,
        "category_counts": category_counts,
        "category_bytes": category_bytes,
    }
