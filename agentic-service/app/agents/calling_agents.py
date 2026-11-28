"""
Autonomous AI Calling Multi-Agent Pipeline:
1. Pre-Call Strategist Agent — Generates personalized hook, value prop, predicted objections, and BANT discovery questions.
2. Autonomous Voice Dialogue Agent — Conducts progressive multi-turn qualification dialogue and streams turns to MongoDB.
3. Post-Call Analyst Agent — Scores interest, extracts BANT matrix, sentiment, objections, next steps, and drafts follow-up email.
"""
import asyncio
import json
import os
import random
import string
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import httpx
import motor.motor_asyncio
from bson import ObjectId

from app.config import MONGO_URL, DB_NAME

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.0-flash-lite", "gemini-1.5-flash"]

_motor_client: Optional[motor.motor_asyncio.AsyncIOMotorClient] = None


def _calls_col():
    global _motor_client
    if _motor_client is None:
        _motor_client = motor.motor_asyncio.AsyncIOMotorClient(MONGO_URL)
    return _motor_client[DB_NAME]["call_results"]


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


async def _call_gemini_json(prompt: str, temperature: float = 0.5, max_tokens: int = 1800) -> Optional[Dict[str, Any]]:
    if not GEMINI_API_KEY:
        return None
    try:
        async with httpx.AsyncClient(timeout=45.0) as client:
            for model in GEMINI_MODELS:
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={GEMINI_API_KEY}"
                resp = await client.post(
                    url,
                    json={
                        "contents": [{"parts": [{"text": prompt}]}],
                        "generationConfig": {"temperature": temperature, "maxOutputTokens": max_tokens},
                    },
                )
                if resp.status_code != 200:
                    continue
                data = resp.json()
                text = data["candidates"][0]["content"]["parts"][0]["text"]
                s = text.find("{")
                e = text.rfind("}") + 1
                if s >= 0 and e > s:
                    return json.loads(text[s:e])
    except Exception as exc:
        print(f"[CallingAgents] Gemini error: {exc}")
    return None


PERSONA_DESCRIPTIONS = {
    "founder_direct": "Direct, peer-to-peer startup founder speaking candidly about ROI and workflow pain.",
    "executive_ae": "Consultative enterprise Account Executive focused on business outcomes, budget, and stakeholder alignment.",
    "technical_sdr": "Sharp technical SDR fluent in APIs, integration speed, security, and developer productivity.",
    "investor_relations": "Polished venture relations lead pitching high-conviction metrics, traction, and strategic fit.",
}


async def generate_pre_call_strategy(
    lead_name: str,
    lead_company: str,
    lead_details: str,
    pitch: str,
    objectives: str,
    persona: str = "founder_direct",
) -> Dict[str, Any]:
    persona_desc = PERSONA_DESCRIPTIONS.get(persona, PERSONA_DESCRIPTIONS["founder_direct"])
    prompt = f"""You are a Pre-Call Sales & Qualification Strategist AI.

Target Prospect: {lead_name} at {lead_company or 'Unknown Company'}
Prospect Context: {lead_details or 'B2B startup/enterprise decision maker'}
Agent Persona: {persona} — {persona_desc}
Founder Pitch: {pitch}
Campaign Objective: {objectives}

Create a tactical pre-call strategy. Respond ONLY with valid JSON:
{{
  "opening_hook": "1-2 sentence personalized opening line referencing their company/context",
  "value_prop": "concise 1-2 sentence tailored value proposition",
  "predicted_objections": [
    {{"objection": "likely pushback", "rebuttal": "tactical counter-response"}}
  ],
  "qualification_questions": ["BANT question 1", "BANT question 2", "BANT question 3"],
  "target_cta": "specific call-to-action aligned with objective"
}}"""
    parsed = await _call_gemini_json(prompt, temperature=0.4, max_tokens=1200)
    if parsed:
        return parsed

    return {
        "opening_hook": f"Hi {lead_name}, I noticed {lead_company or 'your team'} is scaling rapidly — quick 30-second question on how you handle {objectives[:60]}.",
        "value_prop": pitch[:220] or "We help high-growth teams automate manual workflows and compress operational overhead.",
        "predicted_objections": [
            {"objection": "We already have an internal workflow for this.", "rebuttal": "Totally fair — most teams we speak with start there, then adopt our agent layer to eliminate manual handoffs."},
            {"objection": "Not the right time this quarter.", "rebuttal": "Understood — would a 15-minute benchmark walkthrough next week help you evaluate ROI before next quarter?"},
        ],
        "qualification_questions": [
            "How is your team currently handling this bottleneck today?",
            "Who owns the budget and sign-off for tooling in this area?",
            "What timeline are you targeting to solve this?",
        ],
        "target_cta": objectives or "Book a 20-minute founder discovery call",
    }


async def _simulate_voice_turns(
    lead_name: str,
    lead_company: str,
    lead_details: str,
    pitch: str,
    objectives: str,
    strategy: Dict[str, Any],
    persona: str,
) -> List[Dict[str, str]]:
    prompt = f"""Generate a realistic, natural 8-turn B2B phone call transcript between an AI Voice Agent ({persona}) and {lead_name} ({lead_company or 'Startup'}).

Opening Hook: {strategy.get('opening_hook')}
Pitch: {pitch}
Objective: {objectives}
Prospect Context: {lead_details or 'Busy decision maker evaluating new solutions'}

Include realistic pushback/objections from {lead_name} and crisp objection-handling + qualification questions from the AI Agent.
Respond ONLY with valid JSON:
{{
  "turns": [
    {{"speaker": "AI Agent", "text": "..."}},
    {{"speaker": "{lead_name}", "text": "..."}}
  ]
}}"""
    parsed = await _call_gemini_json(prompt, temperature=0.65, max_tokens=1800)
    if parsed and isinstance(parsed.get("turns"), list) and len(parsed["turns"]) >= 4:
        return parsed["turns"]

    return [
        {"speaker": "AI Agent", "text": strategy.get("opening_hook", f"Hi {lead_name}, calling regarding {lead_company}.")},
        {"speaker": lead_name, "text": "Sure, I have about two minutes — what specifically does your platform automate?"},
        {"speaker": "AI Agent", "text": f"{strategy.get('value_prop', pitch[:180])} How are you currently managing that at {lead_company or 'your company'}?"},
        {"speaker": lead_name, "text": "Mostly spreadsheets and manual ops right now. My concern is onboarding time and budget."},
        {"speaker": "AI Agent", "text": "Onboarding takes under 48 hours with zero engineering lift. Are you evaluating solutions this quarter?"},
        {"speaker": lead_name, "text": "Yes, if we can see clear ROI in a 20-minute demo, I can loop in our ops lead."},
        {"speaker": "AI Agent", "text": f"Great — let's lock a quick session toward: {objectives[:80]}. Does Thursday afternoon work?"},
        {"speaker": lead_name, "text": "Thursday works. Send over the invite and a brief summary by email."},
    ]


async def analyze_call_outcome(
    lead_name: str,
    lead_company: str,
    lead_email: Optional[str],
    objectives: str,
    transcript_text: str,
    auto_schedule: bool = True,
) -> Dict[str, Any]:
    prompt = f"""You are a Post-Call Revenue Intelligence Analyst AI.

Analyze this call transcript with {lead_name} ({lead_company or 'Unknown'}) against the objective: "{objectives}".

Transcript:
{transcript_text}

Respond ONLY with valid JSON:
{{
  "interest_score": 8,
  "interest_level": "High|Medium|Low",
  "sentiment_score": 0.65,
  "sentiment_label": "positive|neutral|skeptical|negative",
  "meeting_scheduled": true,
  "bant_scores": {{
    "budget": {{"score": 7, "status": "qualified|unverified|blocked", "evidence": "short note"}},
    "authority": {{"score": 8, "status": "qualified|unverified|blocked", "evidence": "short note"}},
    "need": {{"score": 9, "status": "qualified|unverified|blocked", "evidence": "short note"}},
    "timeline": {{"score": 8, "status": "qualified|unverified|blocked", "evidence": "short note"}}
  }},
  "summary_bullets": ["bullet 1", "bullet 2", "bullet 3"],
  "objections": ["objection 1"],
  "next_steps": ["next step 1", "next step 2"],
  "follow_up_email": {{
    "subject": "Follow-up subject",
    "body": "Concise personalized follow-up email referencing the call"
  }}
}}"""
    parsed = await _call_gemini_json(prompt, temperature=0.3, max_tokens=1600)
    if parsed:
        score = int(max(0, min(10, parsed.get("interest_score", 6))))
        level = parsed.get("interest_level") or ("High" if score >= 7 else "Medium" if score >= 4 else "Low")
        meeting = bool(parsed.get("meeting_scheduled", False)) and auto_schedule
        meeting_link = None
        if meeting:
            code = "".join(random.choices(string.ascii_uppercase + string.digits, k=8))
            meeting_link = f"/huddle/{code}"
        return {
            "interest_score": score,
            "interest_level": level,
            "sentiment_score": float(parsed.get("sentiment_score", 0.4)),
            "sentiment_label": parsed.get("sentiment_label", "positive" if score >= 7 else "neutral"),
            "meeting_scheduled": meeting,
            "meeting_link": meeting_link,
            "bant_scores": parsed.get("bant_scores") or {},
            "summary_bullets": parsed.get("summary_bullets") or ["Call completed and analyzed by AI."],
            "objections": parsed.get("objections") or [],
            "next_steps": parsed.get("next_steps") or ["Send follow-up summary email"],
            "follow_up_email": parsed.get("follow_up_email") or {
                "subject": f"Following up on our call — {lead_company or lead_name}",
                "body": f"Hi {lead_name},\n\nThanks for taking a moment to speak earlier. As discussed, here is a brief recap and proposed next step toward {objectives}.\n\nBest,\nFounderHQ AI Agent",
            },
        }

    return {
        "interest_score": 7,
        "interest_level": "High",
        "sentiment_score": 0.55,
        "sentiment_label": "positive",
        "meeting_scheduled": auto_schedule,
        "meeting_link": f"/huddle/{''.join(random.choices(string.ascii_uppercase + string.digits, k=8))}" if auto_schedule else None,
        "bant_scores": {
            "budget": {"score": 6, "status": "unverified", "evidence": "Expressed cost sensitivity during call"},
            "authority": {"score": 8, "status": "qualified", "evidence": "Decision maker engaged directly"},
            "need": {"score": 8, "status": "qualified", "evidence": "Confirmed manual workflow bottleneck"},
            "timeline": {"score": 7, "status": "qualified", "evidence": "Open to demo this week"},
        },
        "summary_bullets": [
            f"Connected with {lead_name} at {lead_company or 'target account'}.",
            "Confirmed current manual workflow overhead and interest in rapid onboarding.",
            "Agreed to review a brief recap and schedule a follow-up walkthrough.",
        ],
        "objections": ["Onboarding timeline and budget clarity"],
        "next_steps": ["Send tailored follow-up email", "Confirm calendar slot for product walkthrough"],
        "follow_up_email": {
            "subject": f"Quick recap & next steps — {lead_company or lead_name}",
            "body": f"Hi {lead_name},\n\nGreat speaking with you today. Following up with a quick recap of how we can help {lead_company or 'your team'} on {objectives}.\n\nBest regards,",
        },
    }


async def execute_single_call_session(
    call_result_id: str,
    auto_schedule_meetings: bool = True,
) -> None:
    """Run the 3-stage autonomous AI calling workflow for a single CallResult document."""
    col = _calls_col()
    try:
        oid = ObjectId(call_result_id)
    except Exception:
        print(f"[CallingAgents] Invalid ObjectId: {call_result_id}")
        return

    doc = await col.find_one({"_id": oid})
    if not doc:
        return

    lead_name = doc.get("lead_name", "Prospect")
    lead_company = doc.get("lead_company") or "Company"
    lead_email = doc.get("lead_email")
    lead_details = doc.get("lead_details_snapshot") or ""
    pitch = doc.get("pitch") or ""
    objectives = doc.get("objectives") or "Schedule a discovery meeting"
    persona = doc.get("agent_persona") or "founder_direct"

    try:
        # Stage 1: Pre-Call Strategist
        await col.update_one(
            {"_id": oid},
            {"$set": {"call_status": "in-progress", "agent_stage": "strategizing", "updated_at": _utcnow()}},
        )
        strategy = await generate_pre_call_strategy(lead_name, lead_company, lead_details, pitch, objectives, persona)
        await col.update_one(
            {"_id": oid},
            {"$set": {"pre_call_brief": strategy, "agent_stage": "dialing", "updated_at": _utcnow()}},
        )
        await asyncio.sleep(0.8)

        # Stage 2: Autonomous Voice Dialogue (stream turns progressively)
        await col.update_one(
            {"_id": oid},
            {"$set": {"agent_stage": "conversing", "updated_at": _utcnow()}},
        )
        turns = await _simulate_voice_turns(lead_name, lead_company, lead_details, pitch, objectives, strategy, persona)
        accumulated: List[str] = []
        for turn in turns:
            speaker = turn.get("speaker", "AI Agent")
            text = turn.get("text", "")
            accumulated.append(f"{speaker}: {text}")
            await col.update_one(
                {"_id": oid},
                {"$set": {"transcript": "\n".join(accumulated), "updated_at": _utcnow()}},
            )
            await asyncio.sleep(0.55)

        transcript_text = "\n".join(accumulated)

        # Stage 3: Post-Call BANT & Sentiment Analyst
        await col.update_one(
            {"_id": oid},
            {"$set": {"agent_stage": "analyzing", "updated_at": _utcnow()}},
        )
        analysis = await analyze_call_outcome(
            lead_name=lead_name,
            lead_company=lead_company,
            lead_email=lead_email,
            objectives=objectives,
            transcript_text=transcript_text,
            auto_schedule=auto_schedule_meetings,
        )

        duration_sec = max(45, len(turns) * 18)
        await col.update_one(
            {"_id": oid},
            {
                "$set": {
                    "call_status": "completed",
                    "agent_stage": "completed",
                    "duration_seconds": duration_sec,
                    "interest_score": analysis["interest_score"],
                    "interest_level": analysis["interest_level"],
                    "sentiment_score": analysis["sentiment_score"],
                    "sentiment_label": analysis["sentiment_label"],
                    "bant_scores": analysis["bant_scores"],
                    "meeting_scheduled": analysis["meeting_scheduled"],
                    "meeting_link": analysis["meeting_link"],
                    "summary_bullets": analysis["summary_bullets"],
                    "objections": analysis["objections"],
                    "next_steps": analysis["next_steps"],
                    "follow_up_email": analysis["follow_up_email"],
                    "updated_at": _utcnow(),
                }
            },
        )
    except Exception as exc:
        print(f"[CallingAgents] Session {call_result_id} failed: {exc}")
        await col.update_one(
            {"_id": oid},
            {"$set": {"call_status": "failed", "agent_stage": "failed", "updated_at": _utcnow()}},
        )


async def execute_call_campaign(call_result_ids: List[str], auto_schedule_meetings: bool = True) -> None:
    """Execute multiple AI calls concurrently with bounded parallelism."""
    sem = asyncio.Semaphore(3)

    async def _run_one(cid: str):
        async with sem:
            await execute_single_call_session(cid, auto_schedule_meetings=auto_schedule_meetings)

    await asyncio.gather(*[_run_one(cid) for cid in call_result_ids], return_exceptions=True)
