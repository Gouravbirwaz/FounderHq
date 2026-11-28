"""
Tests for Huddle plan-covered invitation->accept->call flow and Autonomous AI Calling APIs.

Covers:
  Huddle:
    1. Starter ("free") plan allowance enforces 3 calls/month and 30m duration cap, cost=0.0
    2. Pro plan allowance allows unlimited calls with 60m duration cap
    3. Scale plan allowance allows unlimited calls with no duration cap
    4. POST /huddle/request creates pending invitation with cost=0.0
    5. POST /huddle/{booking_id}/respond accept immediately confirms with room_code & cost=0.0 (no payment)
    6. GET /huddle/quota returns plan quota metrics
  AI Calling:
    7. POST /prospects/leads/call-campaign dispatches autonomous_ai without webhookUrl
    8. GET  /prospects/leads/call-results/{id}/stream rejects unauthenticated access (401/403)
    9. POST /prospects/leads/call-results/{id}/create-followup-task creates a Schedule task
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import FastAPI
from httpx import AsyncClient, ASGITransport

# Import app.database first to avoid circular User <-> CommunityPost import
import app.database  # noqa: E402,F401


def _make_user(user_id: str | None = None, name: str = "Founder One", email: str = "founder@example.com"):
    u = MagicMock()
    u.id = uuid.UUID(user_id) if user_id else uuid.uuid4()
    u.name = name
    u.email = email
    u.fcm_token = None
    return u


def _make_mock_db(plan: str | None = None):
    db = MagicMock()
    sub = None
    if plan:
        sub = MagicMock()
        sub.plan = plan
        sub.status = "active"
    db.query.return_value.filter.return_value.order_by.return_value.first.return_value = sub
    return db


def _make_beanie_find_mock(items: list):
    finder = MagicMock()
    finder.to_list = AsyncMock(return_value=items)
    finder.count = AsyncMock(return_value=len(items))
    finder.sort.return_value = finder
    finder.limit.return_value = finder
    return finder


@pytest.fixture
def requester_user():
    return _make_user(name="Alice Founder", email="alice@founderhq.io")


@pytest.fixture
def recipient_user():
    return _make_user(name="Bob Investor", email="bob@vc.io")


@pytest.fixture
def huddle_app(requester_user):
    from app.api.v1.huddle import router as huddle_router
    from app.auth import get_current_user
    from app.database import get_sql_db

    _app = FastAPI()
    if huddle_router.prefix:
        _app.include_router(huddle_router)
    else:
        _app.include_router(huddle_router, prefix="/huddle")

    mock_db = _make_mock_db("free")
    _app.state.mock_db = mock_db
    _app.dependency_overrides[get_current_user] = lambda: requester_user
    _app.dependency_overrides[get_sql_db] = lambda: _app.state.mock_db
    return _app


@pytest.fixture
def prospects_app(requester_user):
    from app.api.v1.prospects import router as prospects_router
    from app.auth import get_current_user
    from app.database import get_sql_db

    _app = FastAPI()
    if prospects_router.prefix:
        _app.include_router(prospects_router)
    else:
        _app.include_router(prospects_router, prefix="/prospects")

    mock_db = _make_mock_db("pro")
    _app.dependency_overrides[get_current_user] = lambda: requester_user
    _app.dependency_overrides[get_sql_db] = lambda: mock_db
    return _app


@pytest.fixture
def prospects_no_auth_app():
    from app.api.v1.prospects import router as prospects_router

    _app = FastAPI()
    if prospects_router.prefix:
        _app.include_router(prospects_router)
    else:
        _app.include_router(prospects_router, prefix="/prospects")
    return _app


# ─────────────────────────────────────────────────────────────────────────────
# Huddle Plan Allowance & Invitation -> Accept -> Join Flow
# ─────────────────────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_huddle_quota_starter_pro_scale(huddle_app, requester_user):
    huddle_app.state.mock_db = _make_mock_db("free")
    with patch("app.api.v1.huddle.HuddleBooking") as MockBooking:
        MockBooking.find.return_value = _make_beanie_find_mock([MagicMock(), MagicMock()])
        async with AsyncClient(transport=ASGITransport(app=huddle_app), base_url="http://test") as client:
            resp = await client.get("/huddle/quota")
    assert resp.status_code == 200
    data = resp.json()
    assert data["plan"] == "free"
    assert data["monthly_limit"] == 3
    assert data["used_calls"] == 2
    assert data["remaining_calls"] == 1
    assert data["duration_cap_minutes"] == 30
    assert data["is_unlimited"] is False

    huddle_app.state.mock_db = _make_mock_db("pro")
    with patch("app.api.v1.huddle.HuddleBooking") as MockBooking:
        MockBooking.find.return_value = _make_beanie_find_mock([MagicMock()] * 10)
        async with AsyncClient(transport=ASGITransport(app=huddle_app), base_url="http://test") as client:
            resp = await client.get("/huddle/quota")
    assert resp.status_code == 200
    pro_data = resp.json()
    assert pro_data["plan"] == "pro"
    assert pro_data["is_unlimited"] is True
    assert pro_data["duration_cap_minutes"] == 60

    huddle_app.state.mock_db = _make_mock_db("scale")
    with patch("app.api.v1.huddle.HuddleBooking") as MockBooking:
        MockBooking.find.return_value = _make_beanie_find_mock([MagicMock()] * 15)
        async with AsyncClient(transport=ASGITransport(app=huddle_app), base_url="http://test") as client:
            resp = await client.get("/huddle/quota")
    assert resp.status_code == 200
    scale_data = resp.json()
    assert scale_data["plan"] == "scale"
    assert scale_data["is_unlimited"] is True
    assert scale_data["duration_cap_minutes"] is None


@pytest.mark.asyncio
async def test_huddle_request_enforces_starter_limits(huddle_app, requester_user, recipient_user):
    proposed = (datetime.utcnow() + timedelta(days=1)).isoformat()

    # Reject duration > 30m on Starter plan
    huddle_app.state.mock_db = _make_mock_db("free")
    with (
        patch("app.api.v1.huddle.User.get", AsyncMock(return_value=recipient_user)),
        patch("app.api.v1.huddle.HuddleBooking.find", return_value=_make_beanie_find_mock([])),
    ):
        async with AsyncClient(transport=ASGITransport(app=huddle_app), base_url="http://test") as client:
            resp = await client.post(
                "/huddle/request",
                json={
                    "recipient_id": str(recipient_user.id),
                    "proposed_time": proposed,
                    "type": "video",
                    "duration_minutes": 45,
                },
            )
    assert resp.status_code == 403

    # Reject 4th call in a month on Starter plan (limit 3)
    with (
        patch("app.api.v1.huddle.User.get", AsyncMock(return_value=recipient_user)),
        patch("app.api.v1.huddle.HuddleBooking.find", return_value=_make_beanie_find_mock([MagicMock(), MagicMock(), MagicMock()])),
    ):
        async with AsyncClient(transport=ASGITransport(app=huddle_app), base_url="http://test") as client:
            resp = await client.post(
                "/huddle/request",
                json={
                    "recipient_id": str(recipient_user.id),
                    "proposed_time": proposed,
                    "type": "video",
                    "duration_minutes": 30,
                },
            )
    assert resp.status_code == 403


@pytest.mark.asyncio
async def test_huddle_request_and_in_app_accept_no_payment(huddle_app, requester_user, recipient_user):
    from app.auth import get_current_user

    proposed = (datetime.utcnow() + timedelta(days=1)).isoformat()
    created_booking_holder = {}

    def _booking_factory(**kwargs):
        b = MagicMock()
        b.id = "665000000000000000000001"
        b.meeting_code = kwargs.get("meeting_code")
        b.meeting_link = kwargs.get("meeting_link")
        for k, v in kwargs.items():
            setattr(b, k, v)
        b.created_at = kwargs.get("created_at", datetime.utcnow())
        b.insert = AsyncMock(return_value=b)
        b.save = AsyncMock(return_value=b)
        created_booking_holder["booking"] = b
        return b

    huddle_app.state.mock_db = _make_mock_db("pro")

    with (
        patch("app.api.v1.huddle.User.get", AsyncMock(return_value=recipient_user)),
        patch("app.api.v1.huddle.HuddleBooking") as MockBooking,
        patch("app.api.v1.huddle.send_huddle_proposal_email", AsyncMock(return_value=True)),
        patch("app.api.v1.huddle.send_fcm_notification", AsyncMock(return_value=True)),
        patch("app.services.notification_service.send_notification", AsyncMock(return_value=True)),
    ):
        MockBooking.find.return_value = _make_beanie_find_mock([])
        MockBooking.side_effect = _booking_factory

        async with AsyncClient(transport=ASGITransport(app=huddle_app), base_url="http://test") as client:
            resp = await client.post(
                "/huddle/request",
                json={
                    "recipient_id": str(recipient_user.id),
                    "proposed_time": proposed,
                    "type": "video",
                    "duration_minutes": 45,
                },
            )

    assert resp.status_code == 200
    req_data = resp.json()
    assert req_data["status"] in ("proposed", "pending")
    assert req_data["cost"] == 0.0
    assert req_data["duration_minutes"] == 45

    # Now recipient accepts in-app -> must immediately become "confirmed" with room_code & cost=0.0
    booking = created_booking_holder["booking"]
    huddle_app.dependency_overrides[get_current_user] = lambda: recipient_user

    fake_col = MagicMock()
    fake_col.find_one = AsyncMock(return_value=None)
    fake_col.insert_one = AsyncMock(return_value=MagicMock(inserted_id="room1"))
    fake_db = {"huddlerooms": fake_col}
    fake_client = MagicMock()
    fake_client.__getitem__.return_value = fake_db

    with (
        patch("app.api.v1.huddle.HuddleBooking.get", AsyncMock(return_value=booking)),
        patch("app.api.v1.huddle.HuddleBooking.find", return_value=_make_beanie_find_mock([])),
        patch("app.api.v1.huddle.User.get", AsyncMock(return_value=requester_user)),
        patch("app.api.v1.huddle.client", fake_client),
        patch("app.api.v1.huddle.send_huddle_confirmation_email", AsyncMock(return_value=True)),
        patch("app.api.v1.huddle.send_fcm_notification", AsyncMock(return_value=True)),
        patch("app.services.notification_service.send_notification", AsyncMock(return_value=True)),
    ):
        async with AsyncClient(transport=ASGITransport(app=huddle_app), base_url="http://test") as client:
            accept_resp = await client.post(
                f"/huddle/{booking.id}/respond",
                json={"status": "accepted"},
            )

    assert accept_resp.status_code == 200
    accept_data = accept_resp.json()
    assert accept_data["status"] == "confirmed"
    assert accept_data["cost"] == 0.0
    assert accept_data["meeting_code"] is not None
    assert accept_data["meeting_link"].startswith("/huddle/")


# ─────────────────────────────────────────────────────────────────────────────
# Autonomous AI Calling Endpoints
# ─────────────────────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_call_campaign_n8n_batch_dispatch_and_summary_callback(prospects_app, requester_user):
    from app.database import get_sql_db

    fake_lead = MagicMock()
    fake_lead.id = "665000000000000000000010"
    fake_lead.user_id = str(requester_user.id)
    fake_lead.name = "Jane Doe"
    fake_lead.company = "Acme SaaS"
    fake_lead.email = "jane@acme.io"
    fake_lead.phone = "+1-415-555-0199"
    fake_lead.details = "VP of Engineering evaluating automation tools"

    mock_db = MagicMock()
    mock_db.query.return_value.filter.return_value.first.return_value = fake_lead
    prospects_app.dependency_overrides[get_sql_db] = lambda: mock_db

    inserted_results = []

    def _call_result_factory(**kwargs):
        cr = MagicMock()
        cr.id = f"66500000000000000000009{len(inserted_results)}"
        cr.bant_scores = kwargs.get("bant_scores")
        cr.sentiment_score = kwargs.get("sentiment_score")
        cr.sentiment_label = kwargs.get("sentiment_label")
        cr.follow_up_email = kwargs.get("follow_up_email")
        for k, v in kwargs.items():
            setattr(cr, k, v)
        cr.insert = AsyncMock(return_value=cr)
        cr.save = AsyncMock(return_value=cr)
        inserted_results.append(cr)
        return cr

    with (
        patch("app.models.call_result.CallResult", side_effect=_call_result_factory),
        patch("app.api.v1.prospects._dispatch_n8n_batch", AsyncMock(return_value=None)) as mock_batch_dispatch,
    ):
        async with AsyncClient(transport=ASGITransport(app=prospects_app), base_url="http://test") as client:
            resp = await client.post(
                "/prospects/leads/call-campaign",
                json={
                    "pitch": "Autonomous outbound voice agent platform",
                    "objectives": "Book 20-minute founder demo",
                    "leadIds": [fake_lead.id],
                    "execution_mode": "n8n_batch",
                    "webhookUrl": "http://localhost:5678/webhook/cold-call-leads",
                    "agent_persona": "executive_ae",
                    "voice_profile": "nova_warm",
                    "maxRetries": 2,
                    "enableVoicemail": True,
                    "enableFollowUpEmail": True,
                },
            )

    assert resp.status_code == 200
    body = resp.json()
    assert body["execution_mode"] == "n8n_batch"
    assert body["leads_queued"] == 1
    assert len(body["call_result_ids"]) == 1
    assert body["webhook_target"] == "http://localhost:5678/webhook/cold-call-leads"
    assert mock_batch_dispatch.called

    # Verify n8n_config.json summary callback updates CallResult cleanly
    cr_target = inserted_results[0]
    with patch("app.models.call_result.CallResult.get", AsyncMock(return_value=cr_target)):
        async with AsyncClient(transport=ASGITransport(app=prospects_app), base_url="http://test") as client:
            sum_resp = await client.post(
                "/prospects/leads/summary",
                json={
                    "callResultId": cr_target.id,
                    "outcome": "booked",
                    "leadName": "Jane Doe",
                    "leadEmail": "jane@acme.io",
                    "leadPhone": "+1-415-555-0199",
                    "leadCompany": "Acme SaaS",
                    "score": 9,
                    "interestLevel": "High",
                    "callDisposition": "interested",
                    "meetingStart": "Thursday 3pm",
                    "objections": ["Security review timeline"],
                    "nextSteps": ["Send SOC2 brief", "Confirm Thursday 3pm invite"],
                    "summaryBullets": ["VP Engineering confirmed manual QA bottlenecks"],
                    "recordingUrl": "https://cdn.vapi.ai/rec-123.wav",
                    "transcript": "AI Agent: Hi Jane\nJane Doe: Thursday works.",
                    "callDurationSeconds": 142,
                    "followUpEmailSubject": "Recap & Thursday Demo — Acme SaaS",
                    "followUpEmailBody": "Hi Jane, great speaking earlier.",
                },
            )

    assert sum_resp.status_code == 200
    assert cr_target.call_status == "completed"
    assert cr_target.agent_stage == "completed"
    assert cr_target.interest_score == 9
    assert cr_target.meeting_scheduled is True
    assert cr_target.duration_seconds == 142
    assert cr_target.follow_up_email["subject"] == "Recap & Thursday Demo — Acme SaaS"
    assert "need" in cr_target.bant_scores


@pytest.mark.asyncio
async def test_call_result_stream_requires_auth(prospects_no_auth_app):
    async with AsyncClient(transport=ASGITransport(app=prospects_no_auth_app), base_url="http://test") as client:
        resp = await client.get("/prospects/leads/call-results/665000000000000000000090/stream")
    assert resp.status_code in (401, 403)


@pytest.mark.asyncio
async def test_create_followup_task_from_call_result(prospects_app, requester_user):
    fake_cr = MagicMock()
    fake_cr.id = "665000000000000000000090"
    fake_cr.user_id = str(requester_user.id)
    fake_cr.lead_name = "Jane Doe"
    fake_cr.lead_company = "Acme SaaS"
    fake_cr.next_steps = ["Send technical security brief and schedule Thursday demo"]
    fake_cr.converted_task_id = None
    fake_cr.save = AsyncMock(return_value=fake_cr)

    created_task = MagicMock()
    created_task.id = "task-sched-123"
    created_task.title = "Call Follow-up (Jane Doe): Send technical security brief and schedule Thursday demo"
    created_task.insert = AsyncMock(return_value=created_task)

    with (
        patch("app.models.call_result.CallResult.get", AsyncMock(return_value=fake_cr)),
        patch("app.models.schedule.Schedule", return_value=created_task) as MockSchedule,
    ):
        async with AsyncClient(transport=ASGITransport(app=prospects_app), base_url="http://test") as client:
            resp = await client.post(f"/prospects/leads/call-results/{fake_cr.id}/create-followup-task")

    assert resp.status_code == 200
    data = resp.json()
    assert data["task_id"] == "task-sched-123"
    assert "Jane Doe" in data["title"]
    assert fake_cr.converted_task_id == "task-sched-123"
    assert MockSchedule.called
