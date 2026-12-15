"""
Tests for the Research Intelligence API endpoints.

Covers:
  1. POST /rnd/research/jobs        — returns 200 with job_id immediately
  2. GET  /rnd/research/jobs/{id}   — returns job status
  3. GET  /rnd/research/history     — returns list
  4. POST /rnd/research/jobs/{id}/cancel  — cancels job
  5. Auth enforcement               — 401 without token
  6. Ownership check                — 403 for another user's job

MongoDB calls are patched so no real database is required.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import FastAPI
from httpx import AsyncClient, ASGITransport

# ── Minimal stubs to satisfy imports without a live DB ───────────────────────

# Stub User so app.auth and the router can import it
import sys, types

# Create lightweight stub modules before importing project code
def _stub_module(name):
    mod = types.ModuleType(name)
    sys.modules[name] = mod
    return mod


# Import app.database first (matching main.py import order) to avoid circular User<->Community import
import app.database  # noqa: E402,F401


# ── Build a minimal FastAPI app for testing ───────────────────────────────────

@pytest.fixture
def sample_job_id():
    return str(uuid.uuid4())


@pytest.fixture
def founder_id():
    return str(uuid.uuid4())


@pytest.fixture
def other_founder_id():
    return str(uuid.uuid4())


def _make_job(job_id: str, founder_id: str, status: str = "pending") -> MagicMock:
    """Create a mock ResearchJob object."""
    job = MagicMock()
    job.job_id = job_id
    job.founder_id = founder_id
    job.status = status
    job.overall_progress = 0
    job.agent_statuses = {}
    job.errors = []
    job.interpreted_intent = None
    job.selected_agents = []
    job.intermediate_results = {}
    job.source_references = []
    job.retry_count = 0
    job.startup_id = None
    job.original_request = "Tell me about AI trends"
    job.created_at = datetime.utcnow()
    job.updated_at = datetime.utcnow()
    job.completed_at = None
    # save / insert are async
    job.save = AsyncMock()
    job.insert = AsyncMock()
    return job


# ─────────────────────────────────────────────────────────────────────────────
# App + client fixtures
# ─────────────────────────────────────────────────────────────────────────────

@pytest.fixture
def mock_user(founder_id):
    user = MagicMock()
    user.id = founder_id
    return user


@pytest.fixture
def other_user(other_founder_id):
    user = MagicMock()
    user.id = other_founder_id
    return user


@pytest.fixture
def app(mock_user):
    """
    Returns a FastAPI test app with auth dependency overridden to return mock_user
    and MongoDB / RabbitMQ calls mocked out.
    """
    # Import here so stubs are in place first
    from app.api.v1.rnd import router
    from app.auth import get_current_user

    _app = FastAPI()
    _app.include_router(router)
    _app.dependency_overrides[get_current_user] = lambda: mock_user
    return _app


@pytest.fixture
def app_other_user(other_user):
    """App where the authenticated user is 'other_user'."""
    from app.api.v1.rnd import router
    from app.auth import get_current_user

    _app = FastAPI()
    _app.include_router(router)
    _app.dependency_overrides[get_current_user] = lambda: other_user
    return _app


@pytest.fixture
def app_no_auth():
    """App with NO auth override — returns 403/401 on protected routes."""
    from app.api.v1.rnd import router
    _app = FastAPI()
    _app.include_router(router)
    return _app


# ─────────────────────────────────────────────────────────────────────────────
# 1. POST /rnd/research/jobs — returns 200 with job_id immediately
# ─────────────────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_create_research_job_returns_job_id(app, founder_id, sample_job_id):
    """Creating a job should return 200 with job_id, status=pending immediately."""
    mock_job = _make_job(sample_job_id, founder_id)

    with (
        patch("app.api.v1.rnd.ResearchJob", autospec=False) as MockResearchJob,
        patch("app.api.v1.rnd._gather_founder_context", AsyncMock(return_value={"company": "Acme"})),
        patch("app.api.v1.rnd.cache_service.set", AsyncMock(return_value=True)),
        patch("app.api.v1.rnd.publish_research_event", return_value=True),
    ):
        MockResearchJob.return_value = mock_job

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post(
                "/rnd/research/jobs",
                json={"request": "Tell me about AI trends"},
            )

    assert response.status_code == 200
    body = response.json()
    assert "job_id" in body
    assert body["status"] == "pending"
    assert "message" in body
    assert "created_at" in body


# ─────────────────────────────────────────────────────────────────────────────
# 2. GET /rnd/research/jobs/{job_id} — returns job status
# ─────────────────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_get_research_job_returns_status(app, founder_id, sample_job_id):
    mock_job = _make_job(sample_job_id, founder_id, status="running")
    mock_job.overall_progress = 42

    with patch("app.api.v1.rnd.ResearchJob") as MockResearchJob:
        MockResearchJob.find_one = AsyncMock(return_value=mock_job)
        # Patch the class used in the find_one call chain
        MockResearchJob.job_id = MagicMock()

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.get(f"/rnd/research/jobs/{sample_job_id}")

    assert response.status_code == 200
    body = response.json()
    assert body["job_id"] == sample_job_id
    assert body["status"] == "running"
    assert body["overall_progress"] == 42


# ─────────────────────────────────────────────────────────────────────────────
# 3. GET /rnd/research/history — returns list
# ─────────────────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_get_research_history_returns_list(app, founder_id):
    job1 = _make_job(str(uuid.uuid4()), founder_id, status="completed")
    job2 = _make_job(str(uuid.uuid4()), founder_id, status="pending")

    mock_query = MagicMock()
    mock_query.sort = MagicMock(return_value=mock_query)
    mock_query.limit = MagicMock(return_value=mock_query)
    mock_query.to_list = AsyncMock(return_value=[job1, job2])

    with patch("app.api.v1.rnd.ResearchJob") as MockResearchJob:
        MockResearchJob.find = MagicMock(return_value=mock_query)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.get("/rnd/research/history")

    assert response.status_code == 200
    body = response.json()
    assert isinstance(body, list)
    assert len(body) == 2
    for item in body:
        assert "job_id" in item
        assert "status" in item
        assert "original_request" in item
        assert "overall_progress" in item


# ─────────────────────────────────────────────────────────────────────────────
# 4. POST /rnd/research/jobs/{job_id}/cancel — cancels job
# ─────────────────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_cancel_research_job(app, founder_id, sample_job_id):
    mock_job = _make_job(sample_job_id, founder_id, status="running")

    with (
        patch("app.api.v1.rnd.ResearchJob") as MockResearchJob,
        patch("app.api.v1.rnd.publish_research_event", return_value=True),
    ):
        MockResearchJob.find_one = AsyncMock(return_value=mock_job)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post(f"/rnd/research/jobs/{sample_job_id}/cancel")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "cancelled"
    # Verify save was called on the job
    mock_job.save.assert_awaited_once()


# ─────────────────────────────────────────────────────────────────────────────
# 5. Auth enforcement — 401 without token
# ─────────────────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_create_job_requires_auth(app_no_auth):
    """POST /rnd/research/jobs without auth should return 403 (HTTPBearer raises 403 when missing)."""
    async with AsyncClient(transport=ASGITransport(app=app_no_auth), base_url="http://test") as client:
        response = await client.post(
            "/rnd/research/jobs",
            json={"request": "unauthorized request"},
        )
    # FastAPI HTTPBearer returns 403 when no credentials are provided
    assert response.status_code in (401, 403)


@pytest.mark.asyncio
async def test_get_history_requires_auth(app_no_auth):
    async with AsyncClient(transport=ASGITransport(app=app_no_auth), base_url="http://test") as client:
        response = await client.get("/rnd/research/history")
    assert response.status_code in (401, 403)


# ─────────────────────────────────────────────────────────────────────────────
# 6. Ownership check — 403 for another user's job
# ─────────────────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_get_job_forbidden_for_other_user(app_other_user, founder_id, other_founder_id, sample_job_id):
    """A job owned by founder_id should return 403 when accessed by other_founder_id."""
    # Job belongs to founder_id, but the app authenticates other_founder_id
    mock_job = _make_job(sample_job_id, founder_id, status="pending")

    with patch("app.api.v1.rnd.ResearchJob") as MockResearchJob:
        MockResearchJob.find_one = AsyncMock(return_value=mock_job)

        async with AsyncClient(transport=ASGITransport(app=app_other_user), base_url="http://test") as client:
            response = await client.get(f"/rnd/research/jobs/{sample_job_id}")

    assert response.status_code == 403


# ─────────────────────────────────────────────────────────────────────────────
# 7. Idempotency, Resume, Results, Agents, Report & Workspace Task Creation
# ─────────────────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_idempotent_job_creation_returns_existing(app, founder_id, sample_job_id):
    existing_job = _make_job(sample_job_id, founder_id, status="running")

    with (
        patch("app.api.v1.rnd.ResearchJob") as MockResearchJob,
        patch("app.api.v1.rnd.publish_research_event", return_value=True) as mock_pub,
    ):
        MockResearchJob.find_one = AsyncMock(return_value=existing_job)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post(
                "/rnd/research/jobs",
                json={"request": "AI recruitment SaaS India", "idempotency_key": "idem-123"},
            )

    assert response.status_code == 200
    body = response.json()
    assert body["job_id"] == sample_job_id
    assert body["idempotent_replay"] is True
    mock_pub.assert_not_called()


@pytest.mark.asyncio
async def test_resume_failed_job(app, founder_id, sample_job_id):
    mock_job = _make_job(sample_job_id, founder_id, status="failed")
    mock_job.startup_context = {}

    with (
        patch("app.api.v1.rnd.ResearchJob") as MockResearchJob,
        patch("app.api.v1.rnd.publish_research_event", return_value=True) as mock_pub,
    ):
        MockResearchJob.find_one = AsyncMock(return_value=mock_job)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post(f"/rnd/research/jobs/{sample_job_id}/resume")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "pending"
    assert body["retry_count"] == 1
    mock_pub.assert_called_once()


@pytest.mark.asyncio
async def test_resume_running_job_rejected(app, founder_id, sample_job_id):
    mock_job = _make_job(sample_job_id, founder_id, status="running")

    with patch("app.api.v1.rnd.ResearchJob") as MockResearchJob:
        MockResearchJob.find_one = AsyncMock(return_value=mock_job)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post(f"/rnd/research/jobs/{sample_job_id}/resume")

    assert response.status_code == 400


@pytest.mark.asyncio
async def test_get_results_and_agents(app, founder_id, sample_job_id):
    mock_job = _make_job(sample_job_id, founder_id, status="running")
    mock_job.selected_agents = ["market_intelligence_agent", "validation_agent"]
    mock_job.intermediate_results = {"market_intelligence_agent": {"findings": {"tam": "$10B"}}}
    mock_job.source_references = [{"title": "AI Market Estimate", "source_type": "ai_analysis"}]

    with patch("app.api.v1.rnd.ResearchJob") as MockResearchJob:
        MockResearchJob.find_one = AsyncMock(return_value=mock_job)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res_r = await client.get(f"/rnd/research/jobs/{sample_job_id}/results")
            ag_r = await client.get(f"/rnd/research/jobs/{sample_job_id}/agents")

    assert res_r.status_code == 200
    assert "market_intelligence_agent" in res_r.json()["intermediate_results"]
    assert len(res_r.json()["source_references"]) == 1
    assert ag_r.status_code == 200
    assert ag_r.json()["selected_agents"] == ["market_intelligence_agent", "validation_agent"]


@pytest.mark.asyncio
async def test_create_workspace_tasks_from_execution_plan(app, founder_id, sample_job_id):
    mock_job = _make_job(sample_job_id, founder_id, status="completed")
    mock_job.converted_task_ids = []
    mock_job.intermediate_results = {
        "execution_planner_agent": {
            "findings": {
                "tasks": [
                    {"task_id": "T1", "title": "Interview 10 HR managers in Bengaluru", "timeline": "Week 1"},
                    {"task_id": "T2", "title": "Ship ATS webhook integration MVP", "timeline": "Week 2-3"},
                ]
            }
        }
    }

    mock_sched = MagicMock()
    mock_sched.id = str(uuid.uuid4())
    mock_sched.insert = AsyncMock()

    with (
        patch("app.api.v1.rnd.ResearchJob") as MockResearchJob,
        patch("app.api.v1.rnd.Schedule", return_value=mock_sched),
    ):
        MockResearchJob.find_one = AsyncMock(return_value=mock_job)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post(
                f"/rnd/research/jobs/{sample_job_id}/create-tasks",
                json={"approve_all": True},
            )

    assert response.status_code == 200
    body = response.json()
    assert body["created_count"] == 2


@pytest.mark.asyncio
async def test_sse_requires_token(app_no_auth, sample_job_id):
    async with AsyncClient(transport=ASGITransport(app=app_no_auth), base_url="http://test") as client:
        response = await client.get(f"/rnd/research/jobs/{sample_job_id}/events")
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_resume_partial_job(app, founder_id, sample_job_id):
    mock_job = _make_job(sample_job_id, founder_id, status="partial")
    mock_job.startup_context = {}
    mock_job.intermediate_results = {"competitor_intelligence_agent": {"status": "completed"}}
    mock_job.agent_statuses = {
        "competitor_intelligence_agent": {"status": "completed"},
        "research_agent": {"status": "failed", "error": "timed out"},
    }
    mock_job.errors = [{"agent_id": "research_agent", "message": "timed out"}]

    with (
        patch("app.api.v1.rnd.ResearchJob") as MockResearchJob,
        patch("app.api.v1.rnd.publish_research_event", return_value=True) as mock_pub,
    ):
        MockResearchJob.find_one = AsyncMock(return_value=mock_job)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post(f"/rnd/research/jobs/{sample_job_id}/resume")

    assert response.status_code == 200
    assert mock_job.errors == []
    assert mock_job.agent_statuses["research_agent"]["status"] == "pending"
    mock_pub.assert_called_once()



@pytest.mark.asyncio
async def test_cancel_job_forbidden_for_other_user(app_other_user, founder_id, sample_job_id):
    mock_job = _make_job(sample_job_id, founder_id, status="running")

    with (
        patch("app.api.v1.rnd.ResearchJob") as MockResearchJob,
        patch("app.api.v1.rnd.publish_research_event", return_value=True),
    ):
        MockResearchJob.find_one = AsyncMock(return_value=mock_job)

        async with AsyncClient(transport=ASGITransport(app=app_other_user), base_url="http://test") as client:
            response = await client.post(f"/rnd/research/jobs/{sample_job_id}/cancel")

    assert response.status_code == 403


# ─────────────────────────────────────────────────────────────────────────────
# 7. Idempotency, Resume, Results, Agents, Report & Workspace Task Creation
# ─────────────────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_idempotent_job_creation_returns_existing(app, founder_id, sample_job_id):
    existing_job = _make_job(sample_job_id, founder_id, status="running")

    with (
        patch("app.api.v1.rnd.ResearchJob") as MockResearchJob,
        patch("app.api.v1.rnd.publish_research_event", return_value=True) as mock_pub,
    ):
        MockResearchJob.find_one = AsyncMock(return_value=existing_job)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post(
                "/rnd/research/jobs",
                json={"request": "AI recruitment SaaS India", "idempotency_key": "idem-123"},
            )

    assert response.status_code == 200
    body = response.json()
    assert body["job_id"] == sample_job_id
    assert body["idempotent_replay"] is True
    mock_pub.assert_not_called()


@pytest.mark.asyncio
async def test_resume_failed_job(app, founder_id, sample_job_id):
    mock_job = _make_job(sample_job_id, founder_id, status="failed")
    mock_job.startup_context = {}

    with (
        patch("app.api.v1.rnd.ResearchJob") as MockResearchJob,
        patch("app.api.v1.rnd.publish_research_event", return_value=True) as mock_pub,
    ):
        MockResearchJob.find_one = AsyncMock(return_value=mock_job)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post(f"/rnd/research/jobs/{sample_job_id}/resume")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "pending"
    assert body["retry_count"] == 1
    mock_pub.assert_called_once()


@pytest.mark.asyncio
async def test_resume_running_job_rejected(app, founder_id, sample_job_id):
    mock_job = _make_job(sample_job_id, founder_id, status="running")

    with patch("app.api.v1.rnd.ResearchJob") as MockResearchJob:
        MockResearchJob.find_one = AsyncMock(return_value=mock_job)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post(f"/rnd/research/jobs/{sample_job_id}/resume")

    assert response.status_code == 400


@pytest.mark.asyncio
async def test_get_results_and_agents(app, founder_id, sample_job_id):
    mock_job = _make_job(sample_job_id, founder_id, status="running")
    mock_job.selected_agents = ["market_intelligence_agent", "validation_agent"]
    mock_job.intermediate_results = {"market_intelligence_agent": {"findings": {"tam": "$10B"}}}
    mock_job.source_references = [{"title": "AI Market Estimate", "source_type": "ai_analysis"}]

    with patch("app.api.v1.rnd.ResearchJob") as MockResearchJob:
        MockResearchJob.find_one = AsyncMock(return_value=mock_job)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res_r = await client.get(f"/rnd/research/jobs/{sample_job_id}/results")
            ag_r = await client.get(f"/rnd/research/jobs/{sample_job_id}/agents")

    assert res_r.status_code == 200
    assert "market_intelligence_agent" in res_r.json()["intermediate_results"]
    assert len(res_r.json()["source_references"]) == 1
    assert ag_r.status_code == 200
    assert ag_r.json()["selected_agents"] == ["market_intelligence_agent", "validation_agent"]


@pytest.mark.asyncio
async def test_create_workspace_tasks_from_execution_plan(app, founder_id, sample_job_id):
    mock_job = _make_job(sample_job_id, founder_id, status="completed")
    mock_job.converted_task_ids = []
    mock_job.intermediate_results = {
        "execution_planner_agent": {
            "findings": {
                "tasks": [
                    {"task_id": "T1", "title": "Interview 10 HR managers in Bengaluru", "timeline": "Week 1"},
                    {"task_id": "T2", "title": "Ship ATS webhook integration MVP", "timeline": "Week 2-3"},
                ]
            }
        }
    }

    mock_sched = MagicMock()
    mock_sched.id = str(uuid.uuid4())
    mock_sched.insert = AsyncMock()

    with (
        patch("app.api.v1.rnd.ResearchJob") as MockResearchJob,
        patch("app.api.v1.rnd.Schedule", return_value=mock_sched),
    ):
        MockResearchJob.find_one = AsyncMock(return_value=mock_job)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post(
                f"/rnd/research/jobs/{sample_job_id}/create-tasks",
                json={"approve_all": True},
            )

    assert response.status_code == 200
    body = response.json()
    assert body["created_count"] == 2


@pytest.mark.asyncio
async def test_sse_requires_token(app_no_auth, sample_job_id):
    async with AsyncClient(transport=ASGITransport(app=app_no_auth), base_url="http://test") as client:
        response = await client.get(f"/rnd/research/jobs/{sample_job_id}/events")
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_resume_partial_job(app, founder_id, sample_job_id):
    mock_job = _make_job(sample_job_id, founder_id, status="partial")
    mock_job.startup_context = {}
    mock_job.intermediate_results = {"competitor_intelligence_agent": {"status": "completed"}}
    mock_job.agent_statuses = {
        "competitor_intelligence_agent": {"status": "completed"},
        "research_agent": {"status": "failed", "error": "timed out"},
    }
    mock_job.errors = [{"agent_id": "research_agent", "message": "timed out"}]

    with (
        patch("app.api.v1.rnd.ResearchJob") as MockResearchJob,
        patch("app.api.v1.rnd.publish_research_event", return_value=True) as mock_pub,
    ):
        MockResearchJob.find_one = AsyncMock(return_value=mock_job)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post(f"/rnd/research/jobs/{sample_job_id}/resume")

    assert response.status_code == 200
    assert mock_job.errors == []
    assert mock_job.agent_statuses["research_agent"]["status"] == "pending"
    mock_pub.assert_called_once()

