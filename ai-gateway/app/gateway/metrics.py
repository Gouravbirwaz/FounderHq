import shutil
import subprocess
import threading
from typing import Any, Dict, Optional

import psutil

from app.database import get_db_session, is_db_available
from app.models import AIInferenceLog


class MetricsTracker:
    """Thread-safe in-memory telemetry combined with best-effort PostgreSQL audit persistence."""

    def __init__(self):
        self._lock = threading.Lock()
        self.total_requests = 0
        self.successful_requests = 0
        self.failed_requests = 0
        self.cached_requests = 0
        self.total_latency_ms = 0.0
        self.total_tokens_per_sec = 0.0
        self.tps_samples = 0
        self.last_error: Optional[str] = None

    def record(
        self,
        *,
        task_name: str,
        provider: str,
        model: str,
        mode: str,
        cached: bool,
        success: bool,
        latency_ms: float,
        ttft_ms: Optional[float] = None,
        prompt_tokens: Optional[int] = None,
        completion_tokens: Optional[int] = None,
        tokens_per_sec: Optional[float] = None,
        error: Optional[str] = None,
    ) -> None:
        with self._lock:
            self.total_requests += 1
            if cached:
                self.cached_requests += 1
            if success:
                self.successful_requests += 1
                self.total_latency_ms += latency_ms
                if tokens_per_sec:
                    self.total_tokens_per_sec += tokens_per_sec
                    self.tps_samples += 1
            else:
                self.failed_requests += 1
                self.last_error = error

        if is_db_available():
            try:
                with get_db_session() as db:
                    db.add(
                        AIInferenceLog(
                            task_name=task_name,
                            provider=provider,
                            model=model,
                            mode=mode,
                            cached=cached,
                            success=success,
                            latency_ms=latency_ms,
                            ttft_ms=ttft_ms,
                            prompt_tokens=prompt_tokens,
                            completion_tokens=completion_tokens,
                            tokens_per_sec=tokens_per_sec,
                            error=error[:1000] if error else None,
                        )
                    )
                    db.commit()
            except Exception:
                pass

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            avg_latency = (
                round(self.total_latency_ms / self.successful_requests, 2)
                if self.successful_requests > 0
                else 0.0
            )
            avg_tps = (
                round(self.total_tokens_per_sec / self.tps_samples, 2)
                if self.tps_samples > 0
                else None
            )
            return {
                "total_requests": self.total_requests,
                "successful_requests": self.successful_requests,
                "failed_requests": self.failed_requests,
                "cached_requests": self.cached_requests,
                "avg_latency_ms": avg_latency,
                "avg_tokens_per_sec": avg_tps,
                "last_error": self.last_error,
            }


def probe_gpu_status() -> Dict[str, Any]:
    """Detect NVIDIA GPU availability and VRAM stats via nvidia-smi when available."""
    nvsmi = shutil.which("nvidia-smi")
    if not nvsmi:
        return {"available": False, "reason": "nvidia-smi not present in container"}
    try:
        proc = subprocess.run(
            [
                nvsmi,
                "--query-gpu=name,memory.total,memory.used,memory.free,utilization.gpu",
                "--format=csv,noheader,nounits",
            ],
            capture_output=True,
            text=True,
            timeout=3,
            check=False,
        )
        if proc.returncode != 0 or not proc.stdout.strip():
            return {"available": False, "reason": proc.stderr.strip() or "no GPU detected"}
        gpus = []
        for line in proc.stdout.strip().splitlines():
            parts = [p.strip() for p in line.split(",")]
            if len(parts) >= 5:
                gpus.append(
                    {
                        "name": parts[0],
                        "vram_total_mb": int(float(parts[1])),
                        "vram_used_mb": int(float(parts[2])),
                        "vram_free_mb": int(float(parts[3])),
                        "utilization_pct": int(float(parts[4])),
                    }
                )
        return {"available": len(gpus) > 0, "gpus": gpus}
    except Exception as exc:
        return {"available": False, "reason": str(exc)}


def system_memory_stats() -> Dict[str, Any]:
    vm = psutil.virtual_memory()
    return {
        "ram_total_mb": round(vm.total / (1024 * 1024), 1),
        "ram_used_mb": round(vm.used / (1024 * 1024), 1),
        "ram_available_mb": round(vm.available / (1024 * 1024), 1),
        "ram_percent": vm.percent,
    }


metrics_tracker = MetricsTracker()
