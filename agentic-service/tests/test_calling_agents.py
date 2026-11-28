"""
Unit tests for agentic-service Autonomous AI Calling 3-stage multi-agent pipeline.

Covers:
  1. generate_pre_call_strategy fallback & structured LLM parsing
  2. analyze_call_outcome BANT extraction, meeting link generation, and follow-up email drafting
  3. execute_single_call_session stage progression:
     strategizing -> dialing -> conversing (progressive transcript) -> analyzing -> completed
"""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.agents.calling_agents import (
    analyze_call_outcome,
    execute_single_call_session,
    generate_pre_call_strategy,
)


@pytest.mark.asyncio
async def test_generate_pre_call_strategy_uses_llm_and_falls_back():
    mock_llm_strategy = {
        "opening_hook": "Hi Jane, saw Acme SaaS expanded engineering this quarter.",
        "value_prop": "Cut manual QA ops by 70%.",
        "predicted_objections": [{"objection": "No bandwidth", "rebuttal": "Takes 30 mins to connect."}],
        "qualification_questions": ["Who signs off?", "What is Q3 timeline?"],
        "target_cta": "Book 20-minute architecture review",
    }
    with patch("app.agents.calling_agents._call_gemini_json", AsyncMock(return_value=mock_llm_strategy)):
        res = await generate_pre_call_strategy(
            lead_name="Jane Doe",
            lead_company="Acme SaaS",
            lead_details="VP Engineering",
            pitch="AI QA agents",
            objectives="Book discovery demo",
            persona="technical_sdr",
        )
    assert res["opening_hook"] == mock_llm_strategy["opening_hook"]
    assert res["target_cta"] == "Book 20-minute architecture review"

    with patch("app.agents.calling_agents._call_gemini_json", AsyncMock(return_value=None)):
        fallback = await generate_pre_call_strategy(
            lead_name="Jane Doe",
            lead_company="Acme SaaS",
            lead_details="",
            pitch="AI QA agents",
            objectives="Book discovery demo",
        )
    assert "Jane Doe" in fallback["opening_hook"]
    assert len(fallback["predicted_objections"]) >= 1
    assert len(fallback["qualification_questions"]) >= 1


@pytest.mark.asyncio
async def test_analyze_call_outcome_bant_and_followup_email():
    mock_analysis = {
        "interest_score": 9,
        "interest_level": "High",
        "sentiment_score": 0.82,
        "sentiment_label": "positive",
        "meeting_scheduled": True,
        "bant_scores": {
            "budget": {"score": 8, "status": "qualified", "evidence": "Allocated Q3 tooling budget"},
            "authority": {"score": 9, "status": "qualified", "evidence": "VP Eng decision maker"},
            "need": {"score": 9, "status": "qualified", "evidence": "High manual QA bottlenecks"},
            "timeline": {"score": 8, "status": "qualified", "evidence": "Starting pilot this month"},
        },
        "summary_bullets": ["Strong buying intent confirmed."],
        "objections": ["SOC2 review"],
        "next_steps": ["Send SOC2 pack and Thursday invite"],
        "follow_up_email": {
            "subject": "Recap & Thursday Demo — Acme SaaS",
            "body": "Hi Jane, thanks for the call today.",
        },
    }
    with patch("app.agents.calling_agents._call_gemini_json", AsyncMock(return_value=mock_analysis)):
        res = await analyze_call_outcome(
            lead_name="Jane Doe",
            lead_company="Acme SaaS",
            lead_email="jane@acme.io",
            objectives="Book discovery demo",
            transcript_text="AI Agent: Hi Jane\nJane Doe: Let's book Thursday.",
            auto_schedule=True,
        )
    assert res["interest_score"] == 9
    assert res["interest_level"] == "High"
    assert res["meeting_scheduled"] is True
    assert res["meeting_link"].startswith("/huddle/")
    assert res["bant_scores"]["authority"]["status"] == "qualified"
    assert "subject" in res["follow_up_email"]


@pytest.mark.asyncio
async def test_execute_single_call_session_stage_transitions():
    oid_str = "665000000000000000000090"
    stages_seen = []

    fake_col = MagicMock()
    fake_col.find_one = AsyncMock(
        return_value={
            "_id": oid_str,
            "lead_name": "Jane Doe",
            "lead_company": "Acme SaaS",
            "lead_email": "jane@acme.io",
            "lead_details_snapshot": "VP Engineering",
            "pitch": "Autonomous AI QA platform",
            "objectives": "Book demo",
            "agent_persona": "executive_ae",
        }
    )

    async def _fake_update_one(_filt, update_doc):
        st = update_doc.get("$set", {}).get("agent_stage")
        if st:
            stages_seen.append(st)
        return MagicMock(modified_count=1)

    fake_col.update_one = AsyncMock(side_effect=_fake_update_one)

    with (
        patch("app.agents.calling_agents._calls_col", return_value=fake_col),
        patch("app.agents.calling_agents._call_gemini_json", AsyncMock(return_value=None)),
        patch("app.agents.calling_agents.asyncio.sleep", AsyncMock(return_value=None)),
    ):
        await execute_single_call_session(oid_str, auto_schedule_meetings=True)

    assert stages_seen == ["strategizing", "dialing", "conversing", "analyzing", "completed"]
    final_set = fake_col.update_one.await_args_list[-1].args[1]["$set"]
    assert final_set["call_status"] == "completed"
    assert final_set["interest_score"] == 7
    assert "bant_scores" in final_set
    assert "follow_up_email" in final_set
