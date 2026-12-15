"""
Job Updater — Direct MongoDB writes to research_jobs and research_reports collections.
Used by the research worker (which runs in a background thread) via asyncio.
"""
import asyncio
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
import motor.motor_asyncio

from app.config import MONGO_URL, DB_NAME


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


# ---------------------------------------------------------------------------
# Lazy motor client — created once per worker event loop
# ---------------------------------------------------------------------------
_motor_client: Optional[motor.motor_asyncio.AsyncIOMotorClient] = None
_motor_db = None
_motor_loop: Optional[asyncio.AbstractEventLoop] = None


def _get_db():
    global _motor_client, _motor_db, _motor_loop
    try:
        current_loop = asyncio.get_running_loop()
    except RuntimeError:
        current_loop = None

    if (
        _motor_client is None
        or (_motor_loop is not None and current_loop is not _motor_loop)
        or (_motor_loop is not None and _motor_loop.is_closed())
    ):
        _motor_client = motor.motor_asyncio.AsyncIOMotorClient(MONGO_URL)
        _motor_db = _motor_client[DB_NAME]
        _motor_loop = current_loop
    return _motor_db


def _jobs_col():
    return _get_db()["research_jobs"]


def _reports_col():
    return _get_db()["research_reports"]


def _events_col():
    return _get_db()["research_events"]


def _notifications_col():
    return _get_db()["notifications"]


async def get_job(job_id: str) -> Optional[Dict[str, Any]]:
    """Fetch the current ResearchJob document as a dict (used for checkpoint resumability)."""
    try:
        return await _jobs_col().find_one({"job_id": job_id})
    except Exception as e:
        print(f"[JobUpdater] get_job failed for {job_id}: {e}")
        return None


async def is_job_cancelled(job_id: str) -> bool:
    """Check if the founder has cancelled the job."""
    try:
        doc = await _jobs_col().find_one({"job_id": job_id}, {"status": 1})
        return bool(doc and doc.get("status") == "cancelled")
    except Exception:
        return False


async def mark_event_processed(event_id: str, job_id: str, event_type: str) -> bool:
    """
    Idempotent event check: returns True if this event_id has NOT been processed yet
    and marks it processed. Returns False if it is a duplicate delivery.
    """
    if not event_id:
        return True
    try:
        existing = await _events_col().find_one({"event_id": event_id, "kind": "dedup"})
        if existing:
            return False
        await _events_col().insert_one({
            "kind": "dedup",
            "event_id": event_id,
            "job_id": job_id,
            "event_type": event_type,
            "processed_at": _utcnow(),
        })
        return True
    except Exception as e:
        print(f"[JobUpdater] mark_event_processed error: {e}")
        return True


async def record_lifecycle_event(
    event_type: str,
    job_id: str,
    founder_id: str,
    payload: Dict[str, Any],
    agent_id: Optional[str] = None,
    status: Optional[str] = None,
    progress: Optional[int] = None,
    execution_id: Optional[str] = None,
) -> None:
    """Persist structured research lifecycle audit events in MongoDB."""
    try:
        await _events_col().insert_one({
            "kind": "lifecycle",
            "event_type": event_type,
            "job_id": job_id,
            "founder_id": founder_id,
            "agent_id": agent_id,
            "status": status,
            "progress": progress,
            "execution_id": execution_id,
            "payload": payload,
            "timestamp": _utcnow().isoformat(),
        })
    except Exception as e:
        print(f"[JobUpdater] record_lifecycle_event error: {e}")


# ---------------------------------------------------------------------------
# Public async helpers
# ---------------------------------------------------------------------------

async def update_job_status(job_id: str, status: str, **extra_fields) -> bool:
    """
    Update the status and any extra fields of a research job.
    Idempotent — safe to call multiple times.
    """
    try:
        update = {"status": status, "updated_at": _utcnow()}
        update.update(extra_fields)
        result = await _jobs_col().update_one(
            {"job_id": job_id},
            {"$set": update}
        )
        return result.matched_count > 0
    except Exception as e:
        print(f"[JobUpdater] update_job_status failed for {job_id}: {e}")
        return False


async def set_job_plan(job_id: str, plan: Dict[str, Any]) -> bool:
    """Store the supervisor's research plan on the job document."""
    try:
        result = await _jobs_col().update_one(
            {"job_id": job_id},
            {"$set": {
                "research_plan": plan,
                "selected_agents": plan.get("selected_agents", []),
                "task_dependencies": plan.get("task_dependencies", {}),
                "interpreted_intent": plan.get("interpreted_intent", ""),
                "updated_at": _utcnow(),
            }}
        )
        return result.matched_count > 0
    except Exception as e:
        print(f"[JobUpdater] set_job_plan failed for {job_id}: {e}")
        return False


async def update_agent_status(job_id: str, agent_id: str, status: str, progress: int = 0) -> bool:
    """Update the per-agent status entry on the job."""
    try:
        result = await _jobs_col().update_one(
            {"job_id": job_id},
            {"$set": {
                f"agent_statuses.{agent_id}": {
                    "status": status,
                    "started_at": _utcnow().isoformat() if status == "running" else None,
                    "completed_at": _utcnow().isoformat() if status in ("completed", "failed") else None,
                    "progress": progress,
                    "error": None,
                },
                "updated_at": _utcnow(),
            }}
        )
        return result.matched_count > 0
    except Exception as e:
        print(f"[JobUpdater] update_agent_status failed for {job_id}/{agent_id}: {e}")
        return False


async def clear_agent_errors(job_id: str, agent_ids: List[str]) -> bool:
    """Remove stale error entries for agents that are being re-executed on resume."""
    if not agent_ids:
        return True
    try:
        unset_ops = {f"agent_statuses.{aid}.error": "" for aid in agent_ids}
        await _jobs_col().update_one(
            {"job_id": job_id},
            {
                "$pull": {"errors": {"agent_id": {"$in": agent_ids}}},
                "$unset": unset_ops,
                "$set": {"updated_at": _utcnow()},
            },
        )
        return True
    except Exception as e:
        print(f"[JobUpdater] clear_agent_errors failed for {job_id}: {e}")
        return False


async def add_intermediate_result(job_id: str, agent_id: str, agent_result: Dict[str, Any]) -> bool:
    """
    Store one agent's result in the job's intermediate_results map.
    Also appends any source references to source_references list.
    """
    try:
        sources = agent_result.get("sources", [])
        update_ops: Dict[str, Any] = {
            "$set": {
                f"intermediate_results.{agent_id}": agent_result,
                f"agent_statuses.{agent_id}.status": agent_result.get("status", "completed"),
                f"agent_statuses.{agent_id}.progress": 100,
                f"agent_statuses.{agent_id}.completed_at": _utcnow().isoformat(),
                f"agent_statuses.{agent_id}.confidence": agent_result.get("confidence", 0.0),
                "updated_at": _utcnow(),
            }
        }
        if sources:
            update_ops["$push"] = {"source_references": {"$each": sources}}

        result = await _jobs_col().update_one({"job_id": job_id}, update_ops)
        return result.matched_count > 0
    except Exception as e:
        print(f"[JobUpdater] add_intermediate_result failed for {job_id}/{agent_id}: {e}")
        return False


async def add_source_reference(job_id: str, source: Dict[str, Any]) -> bool:
    """Append a single source reference to the job."""
    try:
        result = await _jobs_col().update_one(
            {"job_id": job_id},
            {
                "$push": {"source_references": source},
                "$set": {"updated_at": _utcnow()},
            }
        )
        return result.matched_count > 0
    except Exception as e:
        print(f"[JobUpdater] add_source_reference failed for {job_id}: {e}")
        return False


async def complete_job(
    job_id: str,
    report_id: str,
    validation_results: Optional[Dict] = None,
    overall_progress: int = 100,
    status: str = "completed",
    current_stage: Optional[str] = None,
) -> bool:
    """Mark a job as completed (or partial) and link the final report."""
    try:
        result = await _jobs_col().update_one(
            {"job_id": job_id},
            {"$set": {
                "status": status,
                "current_stage": current_stage or status,
                "overall_progress": overall_progress,
                "final_report_id": report_id,
                "validation_results": validation_results or {},
                "completed_at": _utcnow(),
                "updated_at": _utcnow(),
            }}
        )
        return result.matched_count > 0
    except Exception as e:
        print(f"[JobUpdater] complete_job failed for {job_id}: {e}")
        return False


async def fail_job(job_id: str, error_message: str, error_detail: Optional[str] = None) -> bool:
    """Mark a job as failed and record the error."""
    try:
        error_entry = {
            "message": error_message,
            "detail": error_detail or "",
            "timestamp": _utcnow().isoformat(),
        }
        result = await _jobs_col().update_one(
            {"job_id": job_id},
            {
                "$set": {
                    "status": "failed",
                    "updated_at": _utcnow(),
                },
                "$push": {"errors": error_entry},
            }
        )
        return result.matched_count > 0
    except Exception as e:
        print(f"[JobUpdater] fail_job failed for {job_id}: {e}")
        return False


async def save_research_report(report: Dict[str, Any]) -> str:
    """
    Upsert a research report document by report_id and return its report_id.
    Idempotent across retries.
    """
    try:
        await _reports_col().replace_one(
            {"report_id": report["report_id"]},
            report,
            upsert=True,
        )
        return report["report_id"]
    except Exception as e:
        print(f"[JobUpdater] save_research_report failed: {e}")
        return ""


async def increment_retry_count(job_id: str) -> int:
    """Atomically increment retry_count and return the new value."""
    try:
        result = await _jobs_col().find_one_and_update(
            {"job_id": job_id},
            {"$inc": {"retry_count": 1}, "$set": {"updated_at": _utcnow()}},
            return_document=True,
        )
        return result.get("retry_count", 1) if result else 1
    except Exception as e:
        print(f"[JobUpdater] increment_retry_count failed for {job_id}: {e}")
        return 1


async def record_agent_error(job_id: str, agent_id: str, error_msg: str) -> bool:
    """Mark a single agent as failed without failing the whole job."""
    try:
        err_entry = {
            "agent_id": agent_id,
            "message": error_msg,
            "timestamp": _utcnow().isoformat(),
        }
        result = await _jobs_col().update_one(
            {"job_id": job_id},
            {
                "$set": {
                    f"agent_statuses.{agent_id}.status": "failed",
                    f"agent_statuses.{agent_id}.error": error_msg,
                    f"agent_statuses.{agent_id}.completed_at": _utcnow().isoformat(),
                    "updated_at": _utcnow(),
                },
                "$push": {"errors": err_entry},
            },
        )
        return result.matched_count > 0
    except Exception as e:
        print(f"[JobUpdater] record_agent_error failed for {job_id}/{agent_id}: {e}")
        return False


async def update_token_usage(job_id: str, agent_id: str, usage: Dict[str, Any]) -> None:
    """Accumulate token usage metrics on the ResearchJob document."""
    if not usage:
        return
    try:
        await _jobs_col().update_one(
            {"job_id": job_id},
            {
                "$set": {
                    f"token_usage.{agent_id}": usage,
                    "updated_at": _utcnow(),
                }
            },
        )
    except Exception as e:
        print(f"[JobUpdater] update_token_usage failed for {job_id}: {e}")


async def notify_founder_completion(founder_id: str, job_id: str, title: str, report_id: str) -> None:
    """Create an in-app notification in MongoDB when a research report completes."""
    try:
        await _notifications_col().insert_one({
            "user_id": str(founder_id),
            "title": f"Research Intelligence Ready: {title[:60]}",
            "content": "Multi-agent research and validation completed. Open your workspace to inspect the full report.",
            "type": "deal_memo",
            "link": f"/rnd/{job_id}",
            "is_read": False,
            "created_at": _utcnow(),
        })
    except Exception as e:
        print(f"[JobUpdater] notify_founder_completion failed for {job_id}: {e}")
