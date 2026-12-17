import asyncio
from pathlib import Path
import sys
from unittest.mock import AsyncMock, patch

AGENTIC_DIR = Path(__file__).resolve().parents[1]
if str(AGENTIC_DIR) not in sys.path:
    sys.path.insert(0, str(AGENTIC_DIR))

from app.models.agent_workspace import AgentPendingAction  # noqa: E402
from app.services import founder_agent_tools as tools  # noqa: E402


def _run(coro):
    return asyncio.run(coro)


def test_extract_and_filter_tags():
    extracted = tools.extract_tags(
        "Use @leads and @email to outreach @unknown_tag startups",
        explicit_tags=["vendors", "leads"],
    )
    assert extracted == ["vendors", "leads", "email"]

    assert tools.filter_tags_for_role(extracted, "founder") == ["vendors", "leads", "email"]
    assert tools.filter_tags_for_role(extracted, "vendor") == ["vendors"]


def test_declarations_for_tags():
    decls = tools.get_declarations_for_tags(["leads", "vendors"], is_pro=True)
    names = {d["name"] for d in decls}
    assert "leads_discover_prospects" in names
    assert "leads_save_prospect" in names
    assert "vendors_search_marketplace" in names
    assert "vendors_prepare_rfq" in names
    assert "sentiment_analysis_tool" in names


def test_execute_tools_and_confirmation_cards():
    async def fake_backend(method, path, token, *, params=None, json_body=None, timeout=25.0):
        if path == "/prospects/discover":
            return {"prospects": [{"id": "p1", "name": "FinStack", "industry": "FinTech", "location": "Bangalore"}]}
        if path == "/vendors":
            return {"total": 1, "vendors": [{"id": "v1", "business_name": "LexCounsel LLP", "city": "Bengaluru", "state": "KA"}]}
        if path == "/schedule/":
            return {"id": "s1", "title": json_body["title"], "time": json_body["time"]}
        if path == "/cold-email/dispatch":
            return {"success": True, "sent": len(json_body.get("leads", []))}
        if path == "/vendors/requests":
            return {"request": {"id": "rfq-123", "title": json_body["title"]}}
        raise AssertionError(f"Unexpected backend call: {method} {path}")

    pending = []
    with (
        patch.object(tools, "backend_request", side_effect=fake_backend),
        patch.object(AgentPendingAction, "insert", AsyncMock(return_value=None)),
    ):
        res_leads = _run(
            tools.execute_agent_tool(
                tool_name="leads_discover_prospects",
                arguments={"query": "fintech bangalore", "limit": 3},
                token="tok",
                user_id="u1",
                user_role="founder",
                user_name="Founder",
                user_company="Acme",
                is_pro=False,
                session_id="sess-1",
                pending_collector=pending,
            )
        )
        assert res_leads["count"] == 1
        assert res_leads["prospects"][0]["name"] == "FinStack"

        res_sched = _run(
            tools.execute_agent_tool(
                tool_name="schedule_create_task",
                arguments={"title": "Follow up FinStack", "time": "Tomorrow 10 AM"},
                token="tok",
                user_id="u1",
                user_role="founder",
                user_name="Founder",
                user_company="Acme",
                is_pro=False,
                session_id="sess-1",
                pending_collector=pending,
            )
        )
        assert res_sched["created"] is True

        # Free user gated on email dispatch
        res_free_email = _run(
            tools.execute_agent_tool(
                tool_name="email_queue_dispatch",
                arguments={"subject": "Hi", "body_html": "<p>Hello</p>", "leads": [{"email": "a@b.com"}]},
                token="tok",
                user_id="u1",
                user_role="founder",
                user_name="Founder",
                user_company="Acme",
                is_pro=False,
                session_id="sess-1",
                pending_collector=pending,
            )
        )
        assert res_free_email["upgrade_required"] is True
        assert len(pending) == 0

        # Pro user creates a confirmation card instead of auto-sending
        res_pro_email = _run(
            tools.execute_agent_tool(
                tool_name="email_queue_dispatch",
                arguments={"subject": "Hi", "body_html": "<p>Hello</p>", "leads": [{"email": "a@b.com"}]},
                token="tok",
                user_id="u1",
                user_role="founder",
                user_name="Founder",
                user_company="Acme",
                is_pro=True,
                session_id="sess-1",
                pending_collector=pending,
            )
        )
        assert res_pro_email["status"] == "awaiting_user_confirmation"
        assert len(pending) == 1

        # RFQ confirmation card + confirmed execution
        res_rfq = _run(
            tools.execute_agent_tool(
                tool_name="vendors_prepare_rfq",
                arguments={
                    "title": "Audit FY26",
                    "requirement_description": "Need annual statutory audit and GST filing.",
                    "vendor_ids": ["v1"],
                },
                token="tok",
                user_id="u1",
                user_role="founder",
                user_name="Founder",
                user_company="Acme",
                is_pro=True,
                session_id="sess-1",
                pending_collector=pending,
            )
        )
        assert res_rfq["status"] == "awaiting_user_confirmation"
        assert len(pending) == 2

        action_obj = AgentPendingAction.model_construct(
            action_id=pending[1]["action_id"],
            session_id="sess-1",
            user_id="u1",
            tag="vendors",
            tool_name="vendors_prepare_rfq",
            title=pending[1]["title"],
            summary=pending[1]["summary"],
            target_route="/vendors/requests",
            estimated_credits=0.0,
            payload=pending[1]["payload"],
            status="pending",
        )
        exec_res, route = _run(tools.execute_confirmed_action(action_obj, "tok"))
        assert exec_res["request"]["id"] == "rfq-123"
        assert route == "/vendors/requests/rfq-123"


def test_email_generate_draft_creates_interactive_card_and_leaked_recovery():
    from app.api import copilot

    async def fake_backend(method, path, token, *, params=None, json_body=None, timeout=25.0):
        if path == "/cold-email/generate-template":
            return {
                "subject": "Meeting Invitation — FounderHQ",
                "body_html": "<p>Hi Gourav, let's connect.</p>",
                "preview_text": "Quick meeting invite",
            }
        raise AssertionError(f"Unexpected backend call: {method} {path}")

    pending = []
    with (
        patch.object(tools, "backend_request", side_effect=fake_backend),
        patch.object(AgentPendingAction, "insert", AsyncMock(return_value=None)),
    ):
        res_draft = _run(
            tools.execute_agent_tool(
                tool_name="email_generate_draft",
                arguments={"company_name": "FounderHQ", "lead_company": "Gourav Birwaaz", "instructions": "Meeting"},
                token="tok",
                user_id="u1",
                user_role="founder",
                user_name="Founder",
                user_company="FounderHQ",
                is_pro=True,
                session_id="sess-2",
                pending_collector=pending,
            )
        )
        assert res_draft["interactive_card_created"] is True
        assert len(pending) == 1
        assert pending[0]["tool_name"] == "email_queue_dispatch"
        assert pending[0]["payload"]["subject"] == "Meeting Invitation — FounderHQ"

    leaked = copilot._extract_leaked_tool_calls(
        '{"name":"email_generate_draft","parameters":{"instructions":"hi","body_html":"<p>\nhi\n</p>",subject":"Meet"}}',
        {"email_generate_draft"},
    )
    assert len(leaked) == 1
    assert leaked[0]["name"] == "email_generate_draft"
    assert leaked[0]["arguments"]["subject"] == "Meet"


def test_copilot_stream_fast_path_and_tool_intent():
    from app.api import copilot

    assert copilot._should_enable_tools("What is a good burn multiple at Seed stage?", []) is False
    assert copilot._should_enable_tools("Check my vault metrics", []) is True
    assert copilot._should_enable_tools("Say hi", ["leads"]) is True
    assert copilot._looks_like_potential_tool_prefix('{"name": "foo"') is True
    assert copilot._looks_like_potential_tool_prefix("Here is your breakdown:") is False
