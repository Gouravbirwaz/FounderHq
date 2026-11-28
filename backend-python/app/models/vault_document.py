from datetime import datetime
from typing import Optional, List, Dict, Any
from beanie import Document
from pydantic import Field


class VaultDocument(Document):
    """
    Represents an encrypted document or confidential record stored in the user's Secure Vault.
    Files are encrypted at rest with AES-256 and verified with SHA-256 checksums.
    """
    user_id: str
    title: str
    filename: str
    file_type: str  # "pdf", "docx", "xlsx", "png", "jpg", "txt", "note", "csv", "json", "other"
    mime_type: str = "application/octet-stream"
    file_size: int = 0  # in bytes
    category: str = "pitch_deck"  # "pitch_deck" | "legal" | "financial" | "compliance" | "ip" | "note" | "other"
    tags: List[str] = []
    description: Optional[str] = None
    encrypted_file_path: Optional[str] = None  # Relative path in vault_storage/{user_id}/
    sha256_hash: Optional[str] = None
    is_secret_note: bool = False
    encrypted_content: Optional[str] = None  # Encrypted text for confidential notes
    metadata: Dict[str, Any] = {}
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)
    last_accessed_at: Optional[datetime] = None

    class Settings:
        name = "vault_documents"


class VaultAuditLog(Document):
    """
    Zero-trust audit trail of all access, decryption, download, and modification actions in the Vault.
    """
    user_id: str
    doc_id: Optional[str] = None
    doc_title: Optional[str] = None
    action: str  # "upload" | "view" | "download" | "create_note" | "delete" | "update"
    ip_address: Optional[str] = None
    user_agent: Optional[str] = None
    details: Optional[str] = None
    timestamp: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "vault_audit_logs"


class DocSendSession(Document):
    """
    DocSend 2.0 analytics record: tracks individual viewer engagement,
    slide-by-slide duration heatmap, completion rate, and anti-leak watermark state.
    """
    doc_id: str
    owner_id: str
    viewer_email: str
    viewer_firm: Optional[str] = None
    viewer_ip: Optional[str] = None
    total_seconds: int = 0
    slides_viewed: int = 0
    total_slides: int = 10
    completion_percent: float = 0.0
    slide_durations: Dict[str, int] = {}  # e.g. {"slide_1": 12, "slide_2": 35}
    watermark_enabled: bool = True
    watermark_label: Optional[str] = None
    access_revoked: bool = False
    started_at: datetime = Field(default_factory=datetime.utcnow)
    last_ping_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "docsend_sessions"
