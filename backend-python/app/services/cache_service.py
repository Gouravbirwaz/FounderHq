import os
import json
import time
import socket
import logging
import fnmatch
import urllib.parse
from typing import Any, Optional, Callable
from datetime import datetime, date

logger = logging.getLogger("founderhq.cache")

class CustomJSONEncoder(json.JSONEncoder):
    def default(self, obj):
        if isinstance(obj, (datetime, date)):
            return obj.isoformat()
        if hasattr(obj, "model_dump"):
            return obj.model_dump()
        if hasattr(obj, "dict"):
            return obj.dict()
        return super().default(obj)

def _is_redis_socket_available(url: str, timeout: float = 0.2) -> bool:
    """Fast non-blocking TCP socket probe to verify Redis port availability without blocking."""
    try:
        parsed = urllib.parse.urlparse(url)
        host = parsed.hostname or "127.0.0.1"
        if host == "localhost":
            host = "127.0.0.1"
        port = parsed.port or 6379
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.settimeout(timeout)
            return s.connect_ex((host, port)) == 0
    except Exception:
        return False

class CacheService:
    """
    Robust caching service supporting both Redis and an in-memory TTL fallback.
    If Redis is down, unreachable, or in a restricted sandbox environment, it seamlessly
    falls back to in-memory cache with zero latency overhead.
    """
    def __init__(self):
        self.redis_url = os.getenv("REDIS_URL", "redis://localhost:6379")
        self._redis = None
        self._redis_available = None  # None = untried, True = ok, False = unavailable
        self._last_redis_try = 0
        self._memory_cache: dict[str, tuple[Any, float]] = {}

    def _get_redis(self):
        now = time.time()
        # If Redis was previously unavailable, only re-probe once every 60s
        if self._redis_available is False and (now - self._last_redis_try < 60):
            return None

        if self._redis is None or self._redis_available is False:
            self._last_redis_try = now
            # Fast socket probe before creating client
            if not _is_redis_socket_available(self.redis_url, timeout=0.2):
                self._redis_available = False
                self._redis = None
                return None

            try:
                import redis
                from redis.retry import Retry
                from redis.backoff import NoBackoff

                client = redis.from_url(
                    self.redis_url,
                    decode_responses=True,
                    socket_connect_timeout=0.5,
                    socket_timeout=1.0,
                    retry=Retry(NoBackoff(), 0)
                )
                client.ping()
                self._redis = client
                self._redis_available = True
                logger.info(f"Connected to Redis cache at {self.redis_url}")
            except Exception as e:
                self._redis_available = False
                self._redis = None
                logger.debug(f"Redis unavailable ({e}), using in-memory cache.")
        return self._redis

    def get_sync(self, key: str) -> Optional[Any]:
        """Synchronously retrieve a cached value by key from Redis or memory fallback."""
        r = self._get_redis()
        if r:
            try:
                raw = r.get(key)
                if raw is not None:
                    return json.loads(raw)
            except Exception as e:
                self._redis_available = False
                logger.warning(f"Redis get failed for '{key}', checking in-memory fallback: {e}")

        # In-memory fallback
        now = time.time()
        entry = self._memory_cache.get(key)
        if entry:
            val, exp = entry
            if exp > now:
                return val
            else:
                del self._memory_cache[key]
        return None

    async def get(self, key: str) -> Optional[Any]:
        """Asynchronously retrieve a cached value by key."""
        return self.get_sync(key)

    def set_sync(self, key: str, value: Any, ttl_seconds: int = 900) -> bool:
        """Synchronously store a value in cache with a TTL (default 15 minutes = 900s)."""
        try:
            serialized = json.dumps(value, cls=CustomJSONEncoder)
            val_for_memory = json.loads(serialized)
        except Exception as err:
            logger.error(f"Failed to serialize value for cache key '{key}': {err}")
            return False

        r = self._get_redis()
        if r:
            try:
                r.setex(key, ttl_seconds, serialized)
            except Exception as e:
                self._redis_available = False
                logger.warning(f"Redis set failed for '{key}', storing in memory: {e}")

        # Store in memory cache as well
        self._memory_cache[key] = (val_for_memory, time.time() + ttl_seconds)
        self._prune_memory_cache_if_needed()
        return True

    async def set(self, key: str, value: Any, ttl_seconds: int = 900) -> bool:
        """Asynchronously store a value in cache."""
        return self.set_sync(key, value, ttl_seconds)

    def delete_sync(self, key: str) -> bool:
        """Synchronously delete a key from Redis and memory."""
        r = self._get_redis()
        if r:
            try:
                r.delete(key)
            except Exception:
                pass
        self._memory_cache.pop(key, None)
        return True

    async def delete(self, key: str) -> bool:
        """Asynchronously delete a key from Redis and memory."""
        return self.delete_sync(key)

    def delete_pattern_sync(self, pattern: str) -> int:
        """Synchronously delete keys matching pattern from Redis and memory."""
        count = 0
        r = self._get_redis()
        if r:
            try:
                for key in r.scan_iter(pattern):
                    r.delete(key)
                    count += 1
            except Exception:
                pass

        # Memory pattern matching
        keys_to_del = [k for k in self._memory_cache.keys() if fnmatch.fnmatch(k, pattern)]
        for k in keys_to_del:
            self._memory_cache.pop(k, None)
            count += 1
        return count

    async def delete_pattern(self, pattern: str) -> int:
        """Asynchronously delete keys matching pattern."""
        return self.delete_pattern_sync(pattern)

    def _prune_memory_cache_if_needed(self):
        """Cleanup expired keys if cache grows large."""
        if len(self._memory_cache) > 2000:
            now = time.time()
            expired = [k for k, (_, exp) in self._memory_cache.items() if exp <= now]
            for k in expired:
                self._memory_cache.pop(k, None)

    async def get_or_set(self, key: str, coroutine_fn: Callable, ttl_seconds: int = 900, *args, **kwargs) -> Any:
        """Helper to get from cache or compute and cache."""
        cached = await self.get(key)
        if cached is not None:
            return cached
        val = await coroutine_fn(*args, **kwargs)
        if val is not None:
            await self.set(key, val, ttl_seconds)
        return val


# Singleton instance
cache_service = CacheService()
