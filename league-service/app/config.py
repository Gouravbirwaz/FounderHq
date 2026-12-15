import base64
import hashlib
import os
from dataclasses import dataclass
from dotenv import load_dotenv

load_dotenv()


def _parse_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in ("1", "true", "yes", "on")


def _derive_fernet_key(raw_secret: str) -> bytes:
    """Return a valid 32-byte urlsafe base64 Fernet key."""
    candidate = raw_secret.strip().encode("utf-8")
    try:
        decoded = base64.urlsafe_b64decode(candidate)
        if len(decoded) == 32:
            return candidate
    except Exception:
        pass
    digest = hashlib.sha256(candidate).digest()
    return base64.urlsafe_b64encode(digest)


@dataclass(frozen=True)
class Settings:
    database_url: str
    database_read_url: str
    rabbitmq_url: str
    jwt_secret: str
    jwt_algorithm: str
    environment: str
    league_enabled: bool
    league_show_funding: bool
    internal_service_token: str
    required_document_types: tuple[str, ...]
    max_document_size_bytes: int
    allowed_document_mime_types: tuple[str, ...]
    vault_storage_dir: str
    doc_encryption_key: bytes


def get_settings() -> Settings:
    env = os.getenv("ENVIRONMENT", "development").strip().lower()
    jwt_secret = os.getenv("JWT_SECRET")
    if not jwt_secret:
        if env == "production":
            raise ValueError("CRITICAL: JWT_SECRET must be set in production")
        jwt_secret = "founderhq-super-secret-key-2024"

    raw_doc_secret = os.getenv("LEAGUE_DOC_ENCRYPTION_KEY")
    if not raw_doc_secret:
        if env == "production":
            raise ValueError("CRITICAL: LEAGUE_DOC_ENCRYPTION_KEY must be set in production")
        raw_doc_secret = f"{jwt_secret}-league-vault-dev-key"

    raw_doc_types = os.getenv(
        "LEAGUE_REQUIRED_DOCUMENT_TYPES",
        "incorporation_certificate,funding_proof,revenue_statement,traction_proof,signed_declaration",
    )
    doc_types = tuple(t.strip() for t in raw_doc_types.split(",") if t.strip())

    raw_mimes = os.getenv(
        "LEAGUE_ALLOWED_DOCUMENT_MIME_TYPES",
        "application/pdf,image/png,image/jpeg",
    )
    allowed_mimes = tuple(m.strip().lower() for m in raw_mimes.split(",") if m.strip())

    primary_db_url = os.getenv(
        "LEAGUE_DATABASE_URL",
        os.getenv("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/league_db"),
    )
    read_db_url = os.getenv(
        "LEAGUE_DATABASE_READ_URL",
        os.getenv("DATABASE_READ_URL", primary_db_url),
    )

    return Settings(
        database_url=primary_db_url,
        database_read_url=read_db_url,
        rabbitmq_url=os.getenv("RABBITMQ_URL", "amqp://guest:guest@localhost:5672/"),
        jwt_secret=jwt_secret,
        jwt_algorithm=os.getenv("JWT_ALGORITHM", "HS256"),
        environment=env,
        league_enabled=_parse_bool(os.getenv("LEAGUE_ENABLED"), default=True),
        league_show_funding=_parse_bool(os.getenv("LEAGUE_SHOW_FUNDING"), default=False),
        internal_service_token=os.getenv("LEAGUE_INTERNAL_TOKEN", ""),
        required_document_types=doc_types,
        max_document_size_bytes=int(os.getenv("LEAGUE_MAX_DOC_SIZE_BYTES", str(10 * 1024 * 1024))),
        allowed_document_mime_types=allowed_mimes,
        vault_storage_dir=os.getenv("LEAGUE_VAULT_DIR", "league_vault"),
        doc_encryption_key=_derive_fernet_key(raw_doc_secret),
    )
