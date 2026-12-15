import hashlib
import json
import logging
import socket
import time
import urllib.parse
from typing import Any, Optional

from app.config import REDIS_URL

logger = logging.getLogger("ai_gateway.cache")


def _is_redis_socket_available(url: str, timeout: float = 0.25) -> bool:
    try:
        parsed = urllib.parse.urlparse(url)
        host = parsed.hostname or "127.0.0.1"
        if host == "localhost":
            host = "127.0.0.1"
        port = parsed.port or 6379
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.settimeout(timeout)
            return sock.connect_ex((host, port)) == 0
    except Exception:
        return False


class GatewayCache:
    """Redis cache with non-blocking health probe and automatic in-memory TTL fallback."""

    def __init__(self, redis_url: str = REDIS_URL, max_memory_items: int = 512):
        self.redis_url = redis_url
        self.max_memory_items = max_memory_items
        self._redis = None
        self._redis_available: Optional[bool] = None
        self._last_probe = 0.0
        self._memory: dict[str, tuple[str, float]] = {}

    def _get_redis(self):
        now = time.time()
        if self._redis_available is False and (now - self._last_probe < 30.0):
            return None
        if self._redis is None or self._redis_available is False:
            self._last_probe = now
            if not _is_redis_socket_available(self.redis_url):
                self._redis_available = False
                self._redis = None
                return None
            try:
                import redis
                from redis.backoff import NoBackoff
                from redis.retry import Retry

                client = redis.from_url(
                    self.redis_url,
                    decode_responses=True,
                    socket_connect_timeout=0.5,
                    socket_timeout=1.0,
                    retry=Retry(NoBackoff(), 0),
                )
                client.ping()
                self._redis = client
                self._redis_available = True
                logger.info("Connected to Redis cache at %s", self.redis_url)
            except Exception as exc:
                self._redis_available = False
                self._redis = None
                logger.debug("Redis unavailable (%s); using in-memory fallback.", exc)
        return self._redis

    @staticmethod
    def build_key(payload: dict[str, Any]) -> str:
        canonical = json.dumps(payload, sort_keys=True, ensure_ascii=False, default=str)
        digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
        return f"ai_gateway:resp:{digest}"

    def get(self, key: str) -> Optional[dict[str, Any]]:
        client = self._get_redis()
        if client is not None:
            try:
                raw = client.get(key)
                if raw is not None:
                    return json.loads(raw)
            except Exception as exc:
                self._redis_available = False
                logger.warning("Redis get failed (%s); falling back to memory cache.", exc)

        entry = self._memory.get(key)
        if entry:
            raw, expires_at = entry
            if expires_at > time.time():
                return json.loads(raw)
            self._memory.pop(key, None)
        return None

    def set(self, key: str, value: dict[str, Any], ttl_seconds: int = 1800) -> bool:
        try:
            serialized = json.dumps(value, ensure_ascii=False, default=str)
        except Exception:
            return False

        client = self._get_redis()
        if client is not None:
            try:
                client.setex(key, ttl_seconds, serialized)
            except Exception as exc:
                self._redis_available = False
                logger.warning("Redis set failed (%s); writing to memory cache.", exc)

        self._memory[key] = (serialized, time.time() + ttl_seconds)
        if len(self._memory) > self.max_memory_items:
            oldest_key = min(self._memory.items(), key=lambda item: item[1][1])[0]
            self._memory.pop(oldest_key, None)
        return True

    def publish_event(self, channel: str, message: dict[str, Any]) -> bool:
        client = self._get_redis()
        if client is None:
            return False
        try:
            client.publish(channel, json.dumps(message, default=str))
            return True
        except Exception:
            return False

    def ping_status(self) -> dict[str, Any]:
        client = self._get_redis()
        if client is None:
            return {"connected": False, "backend": "memory_fallback", "memory_keys": len(self._memory)}
        try:
            client.ping()
            return {"connected": True, "backend": "redis"}
        except Exception as exc:
            self._redis_available = False
            return {"connected": False, "backend": "memory_fallback", "error": str(exc)}


gateway_cache = GatewayCache()
