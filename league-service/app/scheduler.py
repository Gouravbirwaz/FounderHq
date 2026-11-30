"""Background monthly score recompute helper for Startup League."""

import threading
import time
from datetime import datetime, timezone

from app.config import get_settings
from app.database import SessionLocal
from app.queue.publisher import publish_league_event
from app.services.scoring import recompute_monthly_scores

MONTHLY_INTERVAL_SECONDS = 30 * 24 * 60 * 60


def run_monthly_tick(session_factory=SessionLocal) -> int:
    settings = get_settings()
    if not settings.league_enabled:
        return 0
    with session_factory() as db:
        snapshots = recompute_monthly_scores(db, settings)
    publish_league_event(
        "score.monthly_tick",
        {
            "ran_at": datetime.now(timezone.utc).isoformat(),
            "recomputed_count": len(snapshots),
        },
    )
    return len(snapshots)


def start_monthly_scheduler(stop_event: threading.Event | None = None) -> threading.Thread:
    """Spawn a daemon thread that triggers monthly score recomputation."""
    halt = stop_event or threading.Event()

    def _loop():
        while not halt.wait(MONTHLY_INTERVAL_SECONDS):
            try:
                run_monthly_tick()
            except Exception:
                pass

    thread = threading.Thread(target=_loop, name="league-monthly-recompute", daemon=True)
    thread.start()
    return thread
