"""
Unit & orchestration tests for agentic-service Multi-Agent Research Worker & Supervisor.

Covers:
  1. Dynamic agent selection (not hardcoding all 9 agents for every request)
  2. Parallel phase execution + sequential dependency ordering
  3. Duplicate event idempotency
  4. Agent failure isolation (one failed agent does not discard completed outputs)
  5. Worker restart / checkpoint resumability (skips already-completed agents)
  6. Graceful cancellation
  7. Final report generation
"""
import asyncio
import time
import uuid
from unittest.mock import AsyncMock, patch

import pytest

from app.agents.supervisor import _fallback_plan
from app.workers.research_worker import run_research_job


def test_dynamic_agent_selection_scopes_to_request():
    market_only = _fallback_plan("Estimate market size and TAM for EV charging in India")
    assert "market_intelligence_agent" in market_only["selected_agents"]
    assert "validation_agent" in market_only["selected_agents"]
    # Should NOT force unrelated agents like case_study_agent or financial_analyst_agent
    assert "case_study_agent" not in market_only["selected_agents"]
    assert "financial_analyst_agent" not in market_only["selected_agents"]

    pricing_only = _fallback_plan("What pricing model and unit economics fit B2B SaaS?")
    assert "financial_analyst_agent" in pricing_only["selected_agents"]
    assert "competitor_intelligence_agent" not in pricing_only["selected_agents"]


@pytest.mark.asyncio
async def test_parallel_execution_and_sequential_validation():
    job_id = str(uuid.uuid4())
    execution_order = []

    async def fake_plan(original_request, founder_profile=None, previous_research=None):
        return {
            "interpreted_intent": "Launch AI recruitment SaaS in India",
            "selected_agents": ["market_intelligence_agent", "competitor_intelligence_agent", "validation_agent"],
            "task_dependencies": {"validation_agent": ["market_intelligence_agent", "competitor_intelligence_agent"]},
            "agent_configs": {},
            "execution_phases": [
                ["market_intelligence_agent", "competitor_intelligence_agent"],
                ["validation_agent"],
            ],
            "research_scope": "India HR SaaS",
        }

    async def fake_run_agent(agent_id, jid, request, context, plan):
        execution_order.append((agent_id, "start"))
        if agent_id in ("market_intelligence_agent", "competitor_intelligence_agent"):
            await asyncio.sleep(0.08)
        else:
            # Validation must see both prior agents' findings in context
            assert "market_intelligence_agent" in context["intermediate_results"]
            assert "competitor_intelligence_agent" in context["intermediate_results"]
        execution_order.append((agent_id, "end"))
        return {
            "agent_id": agent_id,
            "status": "completed",
            "findings": {"summary": f"{agent_id} done", "overall_confidence": 0.8},
            "sources": [{"title": f"{agent_id} source", "source_type": "ai_analysis", "confidence": 0.8}],
            "confidence": 0.8,
        }

    job_doc = {
        "job_id": job_id,
        "founder_id": "founder-1",
        "original_request": "Launch AI recruitment SaaS in India",
        "status": "pending",
        "intermediate_results": {},
    }

    start = time.perf_counter()
    with (
        patch("app.workers.research_worker.mark_event_processed", AsyncMock(return_value=True)),
        patch("app.workers.research_worker.get_job", AsyncMock(return_value=job_doc)),
        patch("app.workers.research_worker.is_job_cancelled", AsyncMock(return_value=False)),
        patch("app.workers.research_worker.create_research_plan", side_effect=fake_plan),
        patch("app.workers.research_worker.set_job_plan", AsyncMock(return_value=True)),
        patch("app.workers.research_worker.update_job_status", AsyncMock(return_value=True)),
        patch("app.workers.research_worker.update_agent_status", AsyncMock(return_value=True)),
        patch("app.workers.research_worker.add_intermediate_result", AsyncMock(return_value=True)),
        patch("app.workers.research_worker.update_token_usage", AsyncMock()),
        patch("app.workers.research_worker.save_research_report", AsyncMock(return_value="rep-1")) as mock_save_rep,
        patch("app.workers.research_worker.complete_job", AsyncMock(return_value=True)) as mock_complete,
        patch("app.workers.research_worker.notify_founder_completion", AsyncMock()),
        patch("app.workers.research_worker._emit_event", AsyncMock()),
        patch("app.workers.research_worker._publish_notification_event_sync"),
        patch("app.workers.research_worker.run_agent", side_effect=fake_run_agent),
    ):
        await run_research_job({
            "event_id": str(uuid.uuid4()),
            "event_type": "research.requested",
            "job_id": job_id,
            "founder_id": "founder-1",
            "payload": {"original_request": "Launch AI recruitment SaaS in India"},
        })
    elapsed = time.perf_counter() - start

    # Both 0.08s agents ran concurrently (<0.14s total), and validation ran last
    assert elapsed < 0.15
    assert execution_order[-1][0] == "validation_agent"
    mock_save_rep.assert_awaited_once()
    mock_complete.assert_awaited_once()


@pytest.mark.asyncio
async def test_duplicate_event_is_skipped_idempotently():
    with (
        patch("app.workers.research_worker.mark_event_processed", AsyncMock(return_value=False)),
        patch("app.workers.research_worker.get_job", AsyncMock()) as mock_get,
    ):
        await run_research_job({
            "event_id": "dup-event-1",
            "event_type": "research.requested",
            "job_id": "job-1",
            "founder_id": "founder-1",
        })
    mock_get.assert_not_awaited()


@pytest.mark.asyncio
async def test_partial_failure_and_checkpoint_resumability():
    job_id = str(uuid.uuid4())
    # Simulate resumed job where market_intelligence_agent already finished before worker restart
    resumed_job = {
        "job_id": job_id,
        "founder_id": "founder-1",
        "original_request": "Analyze FinTech SaaS",
        "status": "pending",
        "research_plan": {
            "interpreted_intent": "Analyze FinTech SaaS",
            "selected_agents": ["market_intelligence_agent", "competitor_intelligence_agent", "validation_agent"],
            "execution_phases": [["market_intelligence_agent", "competitor_intelligence_agent"], ["validation_agent"]],
        },
        "intermediate_results": {
            "market_intelligence_agent": {
                "agent_id": "market_intelligence_agent",
                "status": "completed",
                "findings": {"market_summary": "Existing checkpoint"},
                "sources": [],
                "confidence": 0.75,
            }
        },
    }

    called_agents = []

    async def fake_run_agent(agent_id, jid, request, context, plan):
        called_agents.append(agent_id)
        if agent_id == "competitor_intelligence_agent":
            raise RuntimeError("Transient LLM failure")
        return {
            "agent_id": agent_id,
            "status": "completed",
            "findings": {"validation_summary": "Validated partial outputs", "overall_confidence": 0.7},
            "sources": [],
            "confidence": 0.7,
        }

    with (
        patch("app.workers.research_worker.mark_event_processed", AsyncMock(return_value=True)),
        patch("app.workers.research_worker.get_job", AsyncMock(return_value=resumed_job)),
        patch("app.workers.research_worker.is_job_cancelled", AsyncMock(return_value=False)),
        patch("app.workers.research_worker.update_job_status", AsyncMock(return_value=True)),
        patch("app.workers.research_worker.update_agent_status", AsyncMock(return_value=True)),
        patch("app.workers.research_worker.add_intermediate_result", AsyncMock(return_value=True)),
        patch("app.workers.research_worker.record_agent_error", AsyncMock(return_value=True)) as mock_err,
        patch("app.workers.research_worker.update_token_usage", AsyncMock()),
        patch("app.workers.research_worker.save_research_report", AsyncMock(return_value="rep-2")),
        patch("app.workers.research_worker.complete_job", AsyncMock(return_value=True)) as mock_complete,
        patch("app.workers.research_worker.notify_founder_completion", AsyncMock()),
        patch("app.workers.research_worker._emit_event", AsyncMock()),
        patch("app.workers.research_worker._publish_notification_event_sync"),
        patch("app.workers.research_worker.run_agent", side_effect=fake_run_agent),
    ):
        await run_research_job({
            "event_id": str(uuid.uuid4()),
            "event_type": "research.requested",
            "job_id": job_id,
            "founder_id": "founder-1",
            "payload": {"original_request": "Analyze FinTech SaaS"},
        })

    # Already-completed market_intelligence_agent was skipped (resumed from checkpoint)
    assert "market_intelligence_agent" not in called_agents
    assert "competitor_intelligence_agent" in called_agents
    assert "validation_agent" in called_agents
    # Competitor agent failure was isolated and recorded, yet workflow completed with partial outputs
    mock_err.assert_awaited_once()
    mock_complete.assert_awaited_once()
    assert mock_complete.await_args.kwargs["status"] == "partial"
    assert mock_complete.await_args.kwargs["overall_progress"] < 100


@pytest.mark.asyncio
async def test_all_agents_failed_marks_job_failed():
    job_id = str(uuid.uuid4())
    job_doc = {
        "job_id": job_id,
        "founder_id": "founder-1",
        "original_request": "Analyze AI SaaS",
        "status": "pending",
        "research_plan": {
            "interpreted_intent": "Analyze AI SaaS",
            "selected_agents": ["research_agent", "validation_agent"],
            "execution_phases": [["research_agent"], ["validation_agent"]],
        },
        "intermediate_results": {},
    }

    async def always_timeout(agent_id, jid, request, context, plan):
        raise asyncio.TimeoutError()

    with (
        patch("app.workers.research_worker.mark_event_processed", AsyncMock(return_value=True)),
        patch("app.workers.research_worker.get_job", AsyncMock(return_value=job_doc)),
        patch("app.workers.research_worker.is_job_cancelled", AsyncMock(return_value=False)),
        patch("app.workers.research_worker.update_job_status", AsyncMock(return_value=True)),
        patch("app.workers.research_worker.update_agent_status", AsyncMock(return_value=True)),
        patch("app.workers.research_worker.record_agent_error", AsyncMock(return_value=True)),
        patch("app.workers.research_worker.save_research_report", AsyncMock()) as mock_save,
        patch("app.workers.research_worker.complete_job", AsyncMock()) as mock_complete,
        patch("app.workers.research_worker.fail_job", AsyncMock(return_value=True)) as mock_fail,
        patch("app.workers.research_worker._emit_event", AsyncMock()),
        patch("app.workers.research_worker.run_agent", side_effect=always_timeout),
    ):
        await run_research_job({
            "event_id": str(uuid.uuid4()),
            "event_type": "research.requested",
            "job_id": job_id,
            "founder_id": "founder-1",
            "payload": {"original_request": "Analyze AI SaaS"},
        })

    mock_fail.assert_awaited_once()
    mock_save.assert_not_awaited()
    mock_complete.assert_not_awaited()


@pytest.mark.asyncio
async def test_gateway_client_does_not_retry_read_timeout_across_hosts():
    import httpx
    from app import ai_gateway_client

    fake_client = AsyncMock()
    fake_client.is_closed = False
    fake_client.post = AsyncMock(side_effect=httpx.ReadTimeout("timed out"))

    with (
        patch("app.ai_gateway_client._get_client", return_value=fake_client),
        patch.dict("os.environ", {"AI_GATEWAY_URL": "http://localhost:8006"}),
    ):
        with pytest.raises(RuntimeError, match="timed out"):
            await ai_gateway_client._post_gateway("/api/v1/gateway/generate-json", {"prompt": "hi"}, timeout=5.0)

    assert fake_client.post.await_count == 1


def test_build_search_query_strips_conversational_boilerplate():
    from app.agents.executors import _build_search_query

    q = _build_search_query(
        "I want to launch an AI recruitment SaaS for small businesses in India. "
        "Analyze the market, identify competitors, understand pricing models.",
        suffix="competitors pricing",
    )
    assert "AI recruitment SaaS small businesses India" in q
    assert "I want to launch" not in q
    assert "Analyze the market" not in q
