import os
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit


def _with_local_direct_connection(uri: str) -> str:
    """Force directConnection=true for localhost URIs so host processes bypass Docker rs0 DNS names."""
    parts = urlsplit(uri)
    if parts.hostname not in {"localhost", "127.0.0.1"}:
        return uri
    query_params = dict(parse_qsl(parts.query, keep_blank_values=True))
    if "directConnection" in query_params or "replicaSet" in query_params:
        return uri
    query_params["directConnection"] = "true"
    path = parts.path or "/"
    return urlunsplit((parts.scheme, parts.netloc, path, urlencode(query_params), parts.fragment))


GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
AI_GATEWAY_URL = os.getenv("AI_GATEWAY_URL", "http://ai-gateway:8006").rstrip("/")
MONGO_URL = _with_local_direct_connection(os.getenv("MONGO_URL", "mongodb://localhost:27017"))
DB_NAME = os.getenv("DB_NAME", "founderhq")
RABBITMQ_URL = os.getenv("RABBITMQ_URL", "amqp://guest:guest@localhost:5672/")
JWT_SECRET = os.getenv("JWT_SECRET", "founderhq-super-secret-key-2024")
SERVICE_PORT = int(os.getenv("SERVICE_PORT", "8004"))
