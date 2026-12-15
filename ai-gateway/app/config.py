import json
import os
from typing import Dict


def _int_env(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, str(default)))
    except ValueError:
        return default


def _float_env(name: str, default: float) -> float:
    try:
        return float(os.getenv(name, str(default)))
    except ValueError:
        return default


def _bool_env(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def _json_dict_env(name: str) -> Dict[str, str]:
    raw = os.getenv(name, "").strip()
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            return {str(k): str(v) for k, v in parsed.items()}
    except Exception:
        pass
    return {}


SERVICE_PORT = _int_env("SERVICE_PORT", 8006)

# Inference provider configuration
AI_PROVIDER = os.getenv("AI_PROVIDER", "ollama").strip().lower()  # ollama | gemini | hybrid
OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://ollama:11434").rstrip("/")
AI_MODEL_DEFAULT = os.getenv("AI_MODEL_DEFAULT", "qwen2.5:1.5b").strip()
AI_MODEL_PLANNING = os.getenv("AI_MODEL_PLANNING", AI_MODEL_DEFAULT).strip()
AI_MODEL_JSON = os.getenv("AI_MODEL_JSON", AI_MODEL_DEFAULT).strip()
AI_MODEL_CHAT = os.getenv("AI_MODEL_CHAT", "qwen2.5:3b").strip()
AI_FALLBACK_MODELS = [
    m.strip()
    for m in os.getenv("AI_FALLBACK_MODELS", "qwen2.5:1.5b,llama3.2:1b").split(",")
    if m.strip()
]

# Hybrid per-task routing overrides (e.g. {"research_synthesis": "gemini"})
AI_TASK_PROVIDER_OVERRIDES = _json_dict_env("AI_TASK_PROVIDER_OVERRIDES")
AI_TASK_MODEL_OVERRIDES = _json_dict_env("AI_TASK_MODEL_OVERRIDES")

# Optional Gemini fallback / hybrid provider
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODELS = [
    m.strip()
    for m in os.getenv("GEMINI_MODELS", "gemini-2.5-flash,gemini-2.5-flash-lite").split(",")
    if m.strip()
]

# 4 GB VRAM resource management & concurrency controls
AI_MAX_CONCURRENT_INFERENCE = max(1, _int_env("AI_MAX_CONCURRENT_INFERENCE", 1))
AI_MAX_QUEUE_SIZE = max(1, _int_env("AI_MAX_QUEUE_SIZE", 32))
AI_QUEUE_TIMEOUT_SECONDS = _float_env("AI_QUEUE_TIMEOUT_SECONDS", 120.0)
AI_REQUEST_TIMEOUT_SECONDS = _float_env("AI_REQUEST_TIMEOUT_SECONDS", 90.0)
AI_DEFAULT_NUM_CTX = _int_env("AI_DEFAULT_NUM_CTX", 3072)
AI_CPU_FALLBACK_NUM_CTX = _int_env("AI_CPU_FALLBACK_NUM_CTX", 1536)
AI_OLLAMA_KEEP_ALIVE = os.getenv("AI_OLLAMA_KEEP_ALIVE", "-1").strip()
AI_OLLAMA_NUM_GPU = os.getenv("AI_OLLAMA_NUM_GPU", "").strip()  # blank = Ollama auto-offload
AI_CPU_FALLBACK_ON_OOM = _bool_env("AI_CPU_FALLBACK_ON_OOM", True)
AI_ENABLE_GEMINI_FAILOVER = _bool_env("AI_ENABLE_GEMINI_FAILOVER", bool(GEMINI_API_KEY))
AI_FAST_GRILLER_USE_GEMINI = _bool_env("AI_FAST_GRILLER_USE_GEMINI", True)

# Redis caching
REDIS_URL = os.getenv("REDIS_URL", "redis://redis:6379")
AI_CACHE_ENABLED = _bool_env("AI_CACHE_ENABLED", True)
AI_CACHE_TTL_SECONDS = _int_env("AI_CACHE_TTL_SECONDS", 1800)
AI_CACHE_MAX_TEMPERATURE = _float_env("AI_CACHE_MAX_TEMPERATURE", 0.5)

# PostgreSQL & RabbitMQ
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://postgres:postgres@postgres:5432/founderhq")
RABBITMQ_URL = os.getenv("RABBITMQ_URL", "amqp://guest:guest@rabbitmq:5672/")
AI_WORKER_ENABLED = _bool_env("AI_WORKER_ENABLED", True)
AI_WORKER_PREFETCH = max(1, _int_env("AI_WORKER_PREFETCH", 1))

# Voice STT (faster-whisper) & Neural TTS (piper-tts)
AI_STT_ENABLED = _bool_env("AI_STT_ENABLED", True)
AI_TTS_ENABLED = _bool_env("AI_TTS_ENABLED", True)
AI_WHISPER_MODEL = os.getenv("AI_WHISPER_MODEL", "tiny.en").strip()
AI_WHISPER_DEVICE = os.getenv("AI_WHISPER_DEVICE", "cpu").strip()
AI_WHISPER_COMPUTE_TYPE = os.getenv("AI_WHISPER_COMPUTE_TYPE", "int8").strip()
AI_PIPER_VOICES_DIR = os.getenv(
    "AI_PIPER_VOICES_DIR",
    os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "voices"),
).strip()
