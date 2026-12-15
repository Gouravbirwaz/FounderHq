"""
Research Worker — Consumes research.requested events from RabbitMQ and orchestrates
multi-agent research execution with parallel & sequential phases, checkpointing,
graceful cancellation, dead-letter handling, and progressive persistence.
"""
import asyncio
import json
import logging
import os
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import pika

from app.config import RABBITMQ_URL
from app.agents.supervisor import create_research_plan
from app.agents.executors import run_agent
from app.agents.job_updater import (
    get_job,
    is_job_cancelled,
    mark_event_processed,
    record_lifecycle_event,
    update_job_status,
    set_job_plan,
    update_agent_status,
    clear_agent_errors,
    add_intermediate_result,
    complete_job,
    fail_job,
    record_agent_error,
    save_research_report,
    update_token_usage,
    notify_founder_completion,
)

logger = logging.getLogger("agentic.research_worker")

RESEARCH_EXCHANGE = "research.exchange"
RESEARCH_DLX = "research.dlx"
RESEARCH_QUEUE = "research_jobs_queue"
RESEARCH_DLQ = "research_dlq"
RESEARCH_ROUTING_TRIGGER = "research.requested"

AGENT_TIMEOUT_SECONDS = int(os.getenv("AGENT_TIMEOUT_SECONDS", "240"))
MAX_RETRIES = int(os.getenv("RESEARCH_MAX_RETRIES", "3"))

_WORKER_STATUS: Dict[str, Any] = {
    "running": False,
    "rabbitmq_connected": False,
    "active_jobs": 0,
    "processed_jobs": 0,
    "last_error": None,
    "started_at": None,
}

_SECTION_META = {
    "research_agent": "Background Research & Sources",
    "market_intelligence_agent": "Market Intelligence (TAM / SAM / SOM)",
    "competitor_intelligence_agent": "Competitor Intelligence & Positioning",
    "case_study_agent": "Historical Startup Case Studies",
    "financial_analyst_agent": "Financial & Unit Economics Analysis",
    "customer_discovery_agent": "Customer Discovery & Interview Guide",
    "strategy_agent": "Strategic Recommendations & GTM",
    "validation_agent": "Evidence & Claim Validation",
    "execution_planner_agent": "Actionable Execution Plan",
}


def get_worker_health() -> Dict[str, Any]:
    return dict(_WORKER_STATUS)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _publish_telemetry_sync(
    event_type: str,
    job_id: str,
    founder_id: str,
    payload: Dict[str, Any],
    startup_id: Optional[str] = None,
    agent_id: Optional[str] = None,
    status: Optional[str] = None,
    progress: Optional[int] = None,
    execution_id: Optional[str] = None,
) -> None:
    """Publish non-trigger lifecycle telemetry events to RabbitMQ research.exchange (best-effort)."""
    try:
        params = pika.URLParameters(RABBITMQ_URL)
        params.socket_timeout = 2
        conn = pika.BlockingConnection(params)
        ch = conn.channel()
        ch.exchange_declare(exchange=RESEARCH_EXCHANGE, exchange_type="topic", durable=True)
        msg = {
            "event_id": str(uuid.uuid4()),
            "event_type": event_type,
            "job_id": job_id,
            "founder_id": founder_id,
            "startup_id": startup_id,
            "agent_id": agent_id,
            "status": status,
            "progress": progress,
            "execution_id": execution_id or str(uuid.uuid4()),
            "timestamp": _utcnow().isoformat(),
            "payload": payload,
        }
        ch.basic_publish(
            exchange=RESEARCH_EXCHANGE,
            routing_key=event_type,
            body=json.dumps(msg),
            properties=pika.BasicProperties(delivery_mode=2, content_type="application/json"),
        )
        conn.close()
    except Exception:
        pass


async def _emit_event(
    event_type: str,
    job_id: str,
    founder_id: str,
    payload: Dict[str, Any],
    startup_id: Optional[str] = None,
    agent_id: Optional[str] = None,
    status: Optional[str] = None,
    progress: Optional[int] = None,
    execution_id: Optional[str] = None,
) -> None:
    await record_lifecycle_event(
        event_type=event_type,
        job_id=job_id,
        founder_id=founder_id,
        payload=payload,
        agent_id=agent_id,
        status=status,
        progress=progress,
        execution_id=execution_id,
    )
    await asyncio.to_thread(
        _publish_telemetry_sync,
        event_type,
        job_id,
        founder_id,
        payload,
        startup_id,
        agent_id,
        status,
        progress,
        execution_id,
    )


def _publish_notification_event_sync(founder_id: str, job_id: str, title: str) -> None:
    """Also notify via notification.exchange so notification-service sends push/email if configured."""
    try:
        params = pika.URLParameters(RABBITMQ_URL)
        params.socket_timeout = 2
        conn = pika.BlockingConnection(params)
        ch = conn.channel()
        ch.exchange_declare(exchange="notification.exchange", exchange_type="direct", durable=True)
        msg = {
            "eventType": "app",
            "userId": str(founder_id),
            "recipient": str(founder_id),
            "templateId": "custom",
            "payload": {
                "title": f"Research Report Ready: {title[:60]}",
                "body": "Your multi-agent research intelligence dossier is ready for review.",
                "type": "deal_memo",
                "link": f"/rnd/{job_id}",
            },
            "retryCount": 0,
        }
        ch.basic_publish(
            exchange="notification.exchange",
            routing_key="notification",
            body=json.dumps(msg),
            properties=pika.BasicProperties(delivery_mode=2, content_type="application/json"),
        )
        conn.close()
    except Exception:
        pass


async def _run_single_agent_with_timeout(
    agent_id: str,
    job_id: str,
    founder_id: str,
    startup_id: Optional[str],
    original_request: str,
    context: Dict[str, Any],
    plan: Dict[str, Any],
    execution_id: str,
    timeout_seconds: Optional[int] = None,
) -> Optional[Dict[str, Any]]:
    """Run one agent with timeout, progressive DB updates, and partial-failure isolation."""
    effective_timeout = timeout_seconds or AGENT_TIMEOUT_SECONDS
    if await is_job_cancelled(job_id):
        await update_agent_status(job_id, agent_id, "cancelled", progress=0)
        return None

    desc = ((plan.get("agent_configs") or {}).get(agent_id) or {}).get("description", "")
    await update_agent_status(job_id, agent_id, "running", progress=15)
    # Persist description on agent status
    await update_job_status(
        job_id,
        status="validating" if agent_id == "validation_agent" else "running",
        **{f"agent_statuses.{agent_id}.description": desc},
    )
    await _emit_event(
        "research.agent.started",
        job_id,
        founder_id,
        {"description": desc},
        startup_id=startup_id,
        agent_id=agent_id,
        status="running",
        execution_id=execution_id,
    )

    try:
        agent_result = await asyncio.wait_for(
            run_agent(agent_id, job_id, original_request, context, plan),
            timeout=effective_timeout,
        )
        if agent_result.get("status") == "failed":
            err_msg = agent_result.get("error", f"{agent_id} returned failed status")
            await record_agent_error(job_id, agent_id, err_msg)
            await _emit_event(
                "research.agent.failed",
                job_id,
                founder_id,
                {"error": err_msg},
                startup_id=startup_id,
                agent_id=agent_id,
                status="failed",
                execution_id=execution_id,
            )
            return None

        await add_intermediate_result(job_id, agent_id, agent_result)
        if agent_result.get("token_usage"):
            await update_token_usage(job_id, agent_id, agent_result["token_usage"])

        await _emit_event(
            "research.agent.completed",
            job_id,
            founder_id,
            {"confidence": agent_result.get("confidence", 0.0)},
            startup_id=startup_id,
            agent_id=agent_id,
            status=agent_result.get("status", "completed"),
            execution_id=execution_id,
        )
        return agent_result

    except asyncio.TimeoutError:
        err_msg = f"{agent_id} timed out after {effective_timeout}s"
        await record_agent_error(job_id, agent_id, err_msg)
        await _emit_event(
            "research.agent.failed",
            job_id,
            founder_id,
            {"error": err_msg},
            startup_id=startup_id,
            agent_id=agent_id,
            status="failed",
            execution_id=execution_id,
        )
        return None
    except Exception as exc:
        err_msg = f"{agent_id} error: {exc}"
        await record_agent_error(job_id, agent_id, err_msg)
        await _emit_event(
            "research.agent.failed",
            job_id,
            founder_id,
            {"error": err_msg},
            startup_id=startup_id,
            agent_id=agent_id,
            status="failed",
            execution_id=execution_id,
        )
        return None


async def run_research_job(message_body: Dict[str, Any]) -> None:
    """
    Execute a full multi-agent research workflow asynchronously.
    Supports checkpoint resumability, parallel phase execution, sequential dependencies,
    validation, and final report synthesis.
    """
    event_id = message_body.get("event_id")
    job_id = message_body.get("job_id")
    founder_id = message_body.get("founder_id", "")
    startup_id = message_body.get("startup_id")
    execution_id = message_body.get("execution_id") or str(uuid.uuid4())
    payload = message_body.get("payload") or {}

    if not job_id:
        logger.warning("[ResearchWorker] Received message without job_id; ignoring.")
        return

    # Idempotent deduplication check
    if event_id and not await mark_event_processed(event_id, job_id, message_body.get("event_type", "research.requested")):
        logger.info("[ResearchWorker] Duplicate event %s for job %s skipped.", event_id, job_id)
        return

    _WORKER_STATUS["active_jobs"] += 1
    try:
        existing_job = await get_job(job_id)
        if not existing_job:
            logger.warning("[ResearchWorker] Job %s not found in MongoDB.", job_id)
            return

        if existing_job.get("status") == "cancelled":
            logger.info("[ResearchWorker] Job %s already cancelled; skipping.", job_id)
            return

        if existing_job.get("status") == "completed" and existing_job.get("final_report_id"):
            logger.info("[ResearchWorker] Job %s already completed; skipping duplicate.", job_id)
            return

        original_request = payload.get("original_request") or existing_job.get("original_request", "")
        startup_context = payload.get("startup_context") or existing_job.get("startup_context") or {}

        # Step 1: Planning (reuse existing plan on resume if already generated)
        plan = existing_job.get("research_plan")
        if not plan or not plan.get("selected_agents"):
            await update_job_status(job_id, "planning", overall_progress=5, current_stage="planning")
            plan = await create_research_plan(
                original_request=original_request,
                founder_profile=startup_context,
                previous_research=startup_context.get("previous_research"),
            )
            await set_job_plan(job_id, plan)

            # Initialize agent_statuses as pending / waiting for dependency
            deps = plan.get("task_dependencies") or {}
            configs = plan.get("agent_configs") or {}
            init_statuses = {}
            for aid in plan.get("selected_agents", []):
                has_deps = len(deps.get(aid) or []) > 0
                init_statuses[aid] = {
                    "status": "waiting_for_dependency" if has_deps else "pending",
                    "progress": 0,
                    "description": (configs.get(aid) or {}).get("description", f"Execute {aid}"),
                    "started_at": None,
                    "completed_at": None,
                }
            await update_job_status(
                job_id,
                "planning",
                overall_progress=10,
                current_stage="plan_ready",
                agent_statuses=init_statuses,
            )
            await _emit_event(
                "research.plan.generated",
                job_id,
                founder_id,
                {"selected_agents": plan.get("selected_agents", []), "phases": plan.get("execution_phases", [])},
                startup_id=startup_id,
                status="planning",
                progress=10,
                execution_id=execution_id,
            )

        selected_agents: List[str] = plan.get("selected_agents") or []
        phases: List[List[str]] = plan.get("execution_phases") or [selected_agents]
        if not selected_agents:
            await fail_job(job_id, "Supervisor produced empty agent plan")
            return

        # Rehydrate any already-completed intermediate results (checkpoint resumability)
        intermediate_results: Dict[str, Any] = dict(existing_job.get("intermediate_results") or {})
        completed_count = len([a for a in selected_agents if a in intermediate_results])

        await update_job_status(job_id, "running", current_stage="executing_agents")

        # Step 2: Execute phases (parallel within phase, sequential across phases)
        for phase in phases:
            if await is_job_cancelled(job_id):
                await _emit_event("research.cancelled", job_id, founder_id, {}, startup_id=startup_id, status="cancelled")
                return

            agents_to_run = [a for a in phase if a not in intermediate_results]
            if not agents_to_run:
                continue

            if existing_job.get("errors"):
                await clear_agent_errors(job_id, agents_to_run)

            is_validation_phase = agents_to_run == ["validation_agent"]
            if is_validation_phase:
                await update_job_status(job_id, "validating", current_stage="validating")
                await _emit_event(
                    "research.validation.started",
                    job_id,
                    founder_id,
                    {"agents_reviewed": list(intermediate_results.keys())},
                    startup_id=startup_id,
                    agent_id="validation_agent",
                    status="validating",
                    execution_id=execution_id,
                )

            context = {
                "startup_context": startup_context,
                "intermediate_results": intermediate_results,
            }

            phase_agent_timeout = min(450, max(AGENT_TIMEOUT_SECONDS, 150 * len(agents_to_run)))
            tasks = [
                _run_single_agent_with_timeout(
                    agent_id=aid,
                    job_id=job_id,
                    founder_id=founder_id,
                    startup_id=startup_id,
                    original_request=original_request,
                    context=context,
                    plan=plan,
                    execution_id=execution_id,
                    timeout_seconds=phase_agent_timeout,
                )
                for aid in agents_to_run
            ]
            results = await asyncio.gather(*tasks, return_exceptions=True)

            for aid, res in zip(agents_to_run, results):
                if isinstance(res, dict):
                    intermediate_results[aid] = res
                    completed_count += 1

            # Derive progress strictly from completed agents (10% planning -> 90% agents done)
            progress_pct = min(92, 10 + round((completed_count / max(1, len(selected_agents))) * 80))
            await update_job_status(
                job_id,
                "validating" if is_validation_phase else "running",
                overall_progress=progress_pct,
            )

            if is_validation_phase:
                await _emit_event(
                    "research.validation.completed",
                    job_id,
                    founder_id,
                    {"overall_confidence": (intermediate_results.get("validation_agent") or {}).get("confidence", 0.0)},
                    startup_id=startup_id,
                    agent_id="validation_agent",
                    status="validating",
                    progress=progress_pct,
                    execution_id=execution_id,
                )

        if await is_job_cancelled(job_id):
            return

        succeeded_agents = [
            aid for aid in selected_agents
            if aid in intermediate_results and (intermediate_results[aid] or {}).get("status") != "failed"
        ]
        failed_agents = [aid for aid in selected_agents if aid not in succeeded_agents]

        if not succeeded_agents:
            err_summary = "All selected research agents failed or timed out."
            await fail_job(job_id, err_summary)
            await _emit_event(
                "research.failed",
                job_id,
                founder_id,
                {"error": err_summary, "failed_agents": failed_agents},
                startup_id=startup_id,
                status="failed",
                execution_id=execution_id,
            )
            logger.warning("[ResearchWorker] Job %s failed: no agent produced results.", job_id)
            return

        # Step 3: Synthesize final ResearchReport
        await update_job_status(job_id, "running", overall_progress=95, current_stage="generating_report")
        await _emit_event(
            "research.report.generating",
            job_id,
            founder_id,
            {},
            startup_id=startup_id,
            status="running",
            progress=95,
            execution_id=execution_id,
        )

        validation_data = (intermediate_results.get("validation_agent") or {}).get("findings") or {}
        is_validated = (
            "validation_agent" in intermediate_results
            and (intermediate_results["validation_agent"].get("status") not in ("failed", "partial"))
        )

        sections = []
        all_sources: List[Dict[str, Any]] = []
        for aid in selected_agents:
            res = intermediate_results.get(aid)
            if not res:
                continue
            srcs = res.get("sources") or []
            all_sources.extend(srcs)
            sections.append({
                "section_name": _SECTION_META.get(aid, aid.replace("_", " ").title()),
                "agent_id": aid,
                "content": res.get("findings") or {},
                "sources": srcs,
                "is_validated": is_validated,
                "confidence": res.get("confidence", 0.0),
            })

        strat_f = (intermediate_results.get("strategy_agent") or {}).get("findings") or {}
        market_f = (intermediate_results.get("market_intelligence_agent") or {}).get("findings") or {}
        comp_f = (intermediate_results.get("competitor_intelligence_agent") or {}).get("findings") or {}
        fin_f = (intermediate_results.get("financial_analyst_agent") or {}).get("findings") or {}
        case_f = (intermediate_results.get("case_study_agent") or {}).get("findings") or {}
        cust_f = (intermediate_results.get("customer_discovery_agent") or {}).get("findings") or {}
        exec_f = (intermediate_results.get("execution_planner_agent") or {}).get("findings") or {}
        research_f = (intermediate_results.get("research_agent") or {}).get("findings") or {}

        exec_summary = (
            strat_f.get("strategic_summary")
            or market_f.get("market_summary")
            or research_f.get("overview")
            or plan.get("interpreted_intent")
            or original_request[:300]
        )

        confidences = [r.get("confidence", 0.0) for r in intermediate_results.values() if isinstance(r, dict) and r.get("confidence")]
        overall_conf = float(validation_data.get("overall_confidence") or (sum(confidences) / len(confidences) if confidences else 0.65))

        report_id = str(uuid.uuid4())
        report_doc = {
            "report_id": report_id,
            "job_id": job_id,
            "founder_id": founder_id,
            "title": plan.get("interpreted_intent") or f"Research Report: {original_request[:80]}",
            "executive_summary": exec_summary,
            "sections": sections,
            "market_analysis": market_f or None,
            "competitor_analysis": comp_f or None,
            "financial_analysis": fin_f or None,
            "case_studies": case_f.get("case_studies") or [],
            "customer_discovery": cust_f or None,
            "strategy_recommendations": strat_f.get("recommendations") or [],
            "execution_plan": exec_f or None,
            "validation_summary": validation_data or None,
            "sources": all_sources,
            "overall_confidence_score": round(overall_conf, 3),
            "created_at": _utcnow(),
        }
        saved_id = await save_research_report(report_doc)

        is_partial = len(failed_agents) > 0
        final_status = "partial" if is_partial else "completed"
        final_stage = "completed_partial" if is_partial else "completed"
        final_progress = (
            max(10, min(95, round((len(succeeded_agents) / max(1, len(selected_agents))) * 100)))
            if is_partial
            else 100
        )

        await complete_job(
            job_id=job_id,
            report_id=saved_id or report_id,
            validation_results=validation_data,
            overall_progress=final_progress,
            status=final_status,
            current_stage=final_stage,
        )
        await notify_founder_completion(founder_id, job_id, report_doc["title"], saved_id or report_id)
        await asyncio.to_thread(_publish_notification_event_sync, founder_id, job_id, report_doc["title"])
        await _emit_event(
            "research.completed",
            job_id,
            founder_id,
            {
                "report_id": saved_id or report_id,
                "overall_confidence": overall_conf,
                "status": final_status,
                "failed_agents": failed_agents,
            },
            startup_id=startup_id,
            status=final_status,
            progress=final_progress,
            execution_id=execution_id,
        )
        _WORKER_STATUS["processed_jobs"] += 1
        logger.info(
            "[ResearchWorker] Finished job %s (%s, %d/%d agents) -> report %s",
            job_id,
            final_status,
            len(succeeded_agents),
            len(selected_agents),
            saved_id or report_id,
        )

    except Exception as exc:
        logger.exception("[ResearchWorker] Unhandled failure for job %s: %s", job_id, exc)
        await fail_job(job_id, "Research execution failed", str(exc))
        await _emit_event(
            "research.failed",
            job_id,
            founder_id,
            {"error": str(exc)},
            startup_id=startup_id,
            status="failed",
            execution_id=execution_id,
        )
        raise
    finally:
        _WORKER_STATUS["active_jobs"] = max(0, _WORKER_STATUS["active_jobs"] - 1)


def _setup_queues(channel: pika.adapters.blocking_connection.BlockingChannel) -> None:
    channel.exchange_declare(exchange=RESEARCH_DLX, exchange_type="topic", durable=True)
    channel.queue_declare(queue=RESEARCH_DLQ, durable=True)
    channel.queue_bind(exchange=RESEARCH_DLX, queue=RESEARCH_DLQ, routing_key="#")

    channel.exchange_declare(exchange=RESEARCH_EXCHANGE, exchange_type="topic", durable=True)
    channel.queue_declare(
        queue=RESEARCH_QUEUE,
        durable=True,
        arguments={"x-dead-letter-exchange": RESEARCH_DLX},
    )
    channel.queue_bind(
        exchange=RESEARCH_EXCHANGE,
        queue=RESEARCH_QUEUE,
        routing_key=RESEARCH_ROUTING_TRIGGER,
    )


def start_worker() -> None:
    """
    Blocking RabbitMQ consumer entry point (run inside a daemon thread).
    Reconnects automatically with backoff if RabbitMQ is unavailable or restarts.
    """
    _WORKER_STATUS["running"] = True
    _WORKER_STATUS["started_at"] = _utcnow().isoformat()
    backoff = 2

    while True:
        connection = None
        try:
            params = pika.URLParameters(RABBITMQ_URL)
            params.heartbeat = 60
            params.blocked_connection_timeout = 30
            connection = pika.BlockingConnection(params)
            channel = connection.channel()
            _setup_queues(channel)
            channel.basic_qos(prefetch_count=1)

            _WORKER_STATUS["rabbitmq_connected"] = True
            _WORKER_STATUS["last_error"] = None
            backoff = 2
            print(f"[ResearchWorker] Listening on queue '{RESEARCH_QUEUE}' at {RABBITMQ_URL}")

            def on_message(ch, method, properties, body):
                headers = dict(properties.headers or {}) if properties and properties.headers else {}
                retry_count = int(headers.get("x-retry-count", 0))
                try:
                    msg = json.loads(body.decode("utf-8"))
                    event_type = msg.get("event_type", "")
                    if event_type != RESEARCH_ROUTING_TRIGGER:
                        ch.basic_ack(delivery_tag=method.delivery_tag)
                        return

                    asyncio.run(run_research_job(msg))
                    ch.basic_ack(delivery_tag=method.delivery_tag)
                except Exception as exc:
                    print(f"[ResearchWorker] Error processing message (retry {retry_count}/{MAX_RETRIES}): {exc}")
                    if retry_count < MAX_RETRIES - 1:
                        headers["x-retry-count"] = retry_count + 1
                        ch.basic_publish(
                            exchange=RESEARCH_EXCHANGE,
                            routing_key=RESEARCH_ROUTING_TRIGGER,
                            body=body,
                            properties=pika.BasicProperties(
                                delivery_mode=2,
                                content_type="application/json",
                                headers=headers,
                            ),
                        )
                        ch.basic_ack(delivery_tag=method.delivery_tag)
                    else:
                        # Exhausted retries -> dead-letter queue via DLX
                        ch.basic_nack(delivery_tag=method.delivery_tag, requeue=False)

            channel.basic_consume(queue=RESEARCH_QUEUE, on_message_callback=on_message)
            channel.start_consuming()

        except Exception as exc:
            _WORKER_STATUS["rabbitmq_connected"] = False
            _WORKER_STATUS["last_error"] = str(exc)
            print(f"[ResearchWorker] RabbitMQ connection unavailable ({exc}); retrying in {backoff}s...")
            time.sleep(backoff)
            backoff = min(30, backoff * 2)
        finally:
            try:
                if connection and connection.is_open:
                    connection.close()
            except Exception:
                pass
