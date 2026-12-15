import asyncio
from contextlib import asynccontextmanager
from typing import Dict

from app.config import (
    AI_MAX_CONCURRENT_INFERENCE,
    AI_MAX_QUEUE_SIZE,
    AI_QUEUE_TIMEOUT_SECONDS,
)


class QueueFullError(RuntimeError):
    """Raised when the inference queue is at capacity."""


class QueueTimeoutError(TimeoutError):
    """Raised when a request waits too long in the inference queue."""


class InferenceLimiter:
    """
    Bounded concurrency + FIFO waiting queue protecting low-VRAM GPUs (e.g. 4 GB RTX 2050)
    from simultaneous multi-agent inference stampedes.
    """

    def __init__(
        self,
        max_concurrent: int = AI_MAX_CONCURRENT_INFERENCE,
        max_queue_size: int = AI_MAX_QUEUE_SIZE,
        queue_timeout: float = AI_QUEUE_TIMEOUT_SECONDS,
    ):
        self.max_concurrent = max(1, max_concurrent)
        self.max_queue_size = max(1, max_queue_size)
        self.queue_timeout = max(1.0, queue_timeout)
        self._semaphore = asyncio.Semaphore(self.max_concurrent)
        self._active = 0
        self._queued = 0
        self._rejected = 0

    def stats(self) -> Dict[str, int]:
        return {
            "max_concurrent": self.max_concurrent,
            "max_queue_size": self.max_queue_size,
            "active_inferences": self._active,
            "queued_requests": self._queued,
            "rejected_requests": self._rejected,
        }

    @asynccontextmanager
    async def acquire(self, timeout_override: float | None = None):
        if self._queued >= self.max_queue_size:
            self._rejected += 1
            raise QueueFullError(
                f"Inference queue is full ({self._queued}/{self.max_queue_size} waiting)."
            )

        effective_wait = self.queue_timeout if timeout_override is None else max(0.1, min(self.queue_timeout, timeout_override))
        self._queued += 1
        acquired = False
        try:
            await asyncio.wait_for(self._semaphore.acquire(), timeout=effective_wait)
            acquired = True
            self._queued = max(0, self._queued - 1)
            self._active += 1
            yield
        except asyncio.TimeoutError as exc:
            self._queued = max(0, self._queued - 1)
            self._rejected += 1
            raise QueueTimeoutError(
                f"Timed out waiting in inference queue after {effective_wait:.1f}s."
            ) from exc
        except Exception:
            if not acquired:
                self._queued = max(0, self._queued - 1)
            raise
        finally:
            if acquired:
                self._active = max(0, self._active - 1)
                self._semaphore.release()
