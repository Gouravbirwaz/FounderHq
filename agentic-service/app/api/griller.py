from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
from datetime import datetime
import os
import httpx
import json
import asyncio
import random

from app.auth import get_current_user, TokenUser
from app.models.griller import GrillerSession
from app.gemini_client import call_gemini_api, get_api_key

router = APIRouter(prefix="/griller", tags=["griller"])

class StartRequest(BaseModel):
    startup_name: str
    industry: str
    elevator_pitch: str

class RespondRequest(BaseModel):
    message: str

JUDGES_PROFILES = {
    "vikram": {
        "name": "Vikram Malhotra",
        "title": "Managing Director, Sequoia Style",
        "description": "Metrics-obsessed, skeptical, and focused on unit economics and retention.",
        "focus": "Unit economics, CAC/LTV, gross margins, payback periods, retention curves.",
        "personality": "Skeptical, professional, demanding, wants hard numbers and data."
    },
    "garry": {
        "name": "Garry Tan",
        "title": "President, YC Style",
        "description": "User-obsessed, product-focused, and curious about organic loops and technical moats.",
        "focus": "Organic viral loops, shipping velocity, product depth, cohort retention, NPS, technical moat.",
        "personality": "Encouraging but extremely analytical about product details, shipping speed, and user love."
    },
    "aarav": {
        "name": "Aarav Sharma",
        "title": "Super Angel, Seed Style",
        "description": "Visionary, relationship-focused, seeks deep conviction and huge market potential.",
        "focus": "TAM (Total Addressable Market), founder story, team pedigree, long-term vision, 'why now?'.",
        "personality": "Visionary, warm but searching for extraordinary grit, passion, and massive scale."
    }
}

async def generate_judge_opening_question(
    judge_id: str, 
    startup_name: str, 
    industry: str, 
    elevator_pitch: str, 
    api_key: str
) -> str:
    profile = JUDGES_PROFILES[judge_id]
    from app.services.prompt_service import PromptService
    
    prompt, system_instruction = PromptService.render_prompt(
        "griller_opening_question",
        judge_name=profile["name"],
        judge_title=profile["title"],
        judge_description=profile["description"],
        judge_focus=profile["focus"],
        judge_personality=profile["personality"],
        startup_name=startup_name,
        industry=industry,
        elevator_pitch=elevator_pitch
    )
    
    try:
        res = await call_gemini_api(
            prompt, 
            system_instruction, 
            api_key,
            prompt_name="griller_opening_question",
            prompt_version=PromptService.get_active_version("griller_opening_question"),
            max_tokens=160,
            num_ctx=1024,
        )
        return res.get("question", f"Tell me more about how {startup_name} works.")
    except Exception:
        fallback_questions = {
            "vikram": f"Walk me through the unit economics of {startup_name}. What is the pricing structure?",
            "garry": f"What does the product for {startup_name} look like today, and how are you getting your first users?",
            "aarav": f"What is the founder story behind {startup_name}? Why are you the right team to build this?"
        }
        return fallback_questions[judge_id]

async def get_judge_response(
    judge_id: str, 
    transcript: str, 
    startup_name: str, 
    industry: str, 
    elevator_pitch: str,
    current_score: float, 
    api_key: str
) -> dict:
    profile = JUDGES_PROFILES[judge_id]
    from app.services.prompt_service import PromptService
    
    prompt, system_instruction = PromptService.render_prompt(
        "griller_judge_response",
        judge_name=profile["name"],
        judge_title=profile["title"],
        judge_description=profile["description"],
        judge_focus=profile["focus"],
        judge_personality=profile["personality"],
        startup_name=startup_name,
        industry=industry,
        current_score=current_score,
        transcript=transcript
    )
    
    try:
        res = await call_gemini_api(
            prompt, 
            system_instruction, 
            api_key,
            prompt_name="griller_judge_response",
            prompt_version=PromptService.get_active_version("griller_judge_response")
        )
        return {
            "reactive_feedback": res.get("reactive_feedback", "Interesting response."),
            "current_interest_score": max(10, min(100, int(res.get("current_interest_score", current_score)))),
            "answer_score": max(0, min(100, int(res.get("answer_score", 50)))),
            "answer_evaluation": res.get("answer_evaluation", "Answer received.")
        }
    except Exception:
        return {
            "reactive_feedback": "Thanks for clarifying.",
            "current_interest_score": int(current_score),
            "answer_score": 50,
            "answer_evaluation": "Response accepted for review."
        }

async def get_next_speaker_question(
    judge_id: str,
    transcript: str,
    startup_name: str,
    industry: str,
    elevator_pitch: str,
    round_num: int,
    api_key: str
) -> str:
    profile = JUDGES_PROFILES[judge_id]
    from app.services.prompt_service import PromptService
    
    prompt, system_instruction = PromptService.render_prompt(
        "griller_next_question",
        judge_name=profile["name"],
        judge_title=profile["title"],
        judge_description=profile["description"],
        judge_focus=profile["focus"],
        judge_personality=profile["personality"],
        round_num=round_num,
        transcript=transcript
    )
    
    try:
        res = await call_gemini_api(
            prompt, 
            system_instruction, 
            api_key,
            prompt_name="griller_next_question",
            prompt_version=PromptService.get_active_version("griller_next_question")
        )
        return res.get("question", "Can you walk me through your growth loops?")
    except Exception:
        return f"Can you detail your strategy regarding my area of focus: {profile['focus']}?"

async def get_judge_verdict(
    judge_id: str, 
    transcript: str, 
    startup_name: str, 
    industry: str, 
    elevator_pitch: str,
    final_score: float, 
    api_key: str
) -> dict:
    profile = JUDGES_PROFILES[judge_id]
    from app.services.prompt_service import PromptService
    
    prompt, system_instruction = PromptService.render_prompt(
        "griller_judge_verdict",
        judge_name=profile["name"],
        judge_title=profile["title"],
        judge_description=profile["description"],
        judge_focus=profile["focus"],
        judge_personality=profile["personality"],
        startup_name=startup_name,
        industry=industry,
        final_score=final_score,
        transcript=transcript
    )
    
    try:
        res = await call_gemini_api(
            prompt, 
            system_instruction, 
            api_key,
            prompt_name="griller_judge_verdict",
            prompt_version=PromptService.get_active_version("griller_judge_verdict")
        )
        verdict = res.get("verdict", "REJECTED").upper()
        if final_score < 70:
            verdict = "REJECTED"
        
        return {
            "verdict": verdict,
            "verdict_reason": res.get("verdict_reason", "Pass due to lack of conviction in metrics/market fit."),
            "term_sheet": res.get("term_sheet") if verdict == "ACCEPTED" else None,
            "grades": res.get("grades", {"market": "C", "product": "C", "financials": "C", "team": "C"}),
            "final_score": max(10, min(100, int(res.get("final_score", final_score))))
        }
    except Exception:
        return {
            "verdict": "REJECTED",
            "verdict_reason": "Could not finalize due to evaluation timeout.",
            "term_sheet": None,
            "grades": {"market": "D", "product": "D", "financials": "D", "team": "D"},
            "final_score": int(final_score)
        }

async def generate_final_report(session: GrillerSession, api_key: str) -> dict:
    evaluations_text = ""
    for ev in session.evaluations:
        j_name = JUDGES_PROFILES.get(ev["judge_id"], {}).get("name", ev["judge_id"])
        evaluations_text += f"Round {ev['round']} - Question by {j_name}: \"{ev['question']}\"\n"
        evaluations_text += f"Founder Answer: \"{ev['answer']}\"\n"
        evaluations_text += f"Score: {ev['score']}/100\n"
        evaluations_text += f"Feedback: {ev['evaluation']}\n\n"

    verdicts_text = ""
    for j_id, v in session.judge_verdicts.items():
        j_name = JUDGES_PROFILES[j_id]["name"]
        verdicts_text += f"- {j_name}: Verdict={v['verdict']}, Reason=\"{v['verdict_reason']}\", Score={v['final_score']}\n"

    passed = sum(1 for v in session.judge_verdicts.values() if v.get("verdict") == "ACCEPTED") >= 2
    status_str = "ACCEPTED" if passed else "REJECTED"

    from app.services.prompt_service import PromptService
    prompt, system_instruction = PromptService.render_prompt(
        "griller_final_report",
        startup_name=session.startup_name,
        industry=session.industry,
        elevator_pitch=session.elevator_pitch,
        verdict_status=status_str,
        verdicts_text=verdicts_text,
        evaluations_text=evaluations_text
    )

    try:
        res = await call_gemini_api(
            prompt, 
            system_instruction, 
            api_key,
            prompt_name="griller_final_report",
            prompt_version=PromptService.get_active_version("griller_final_report")
        )
        res["passed"] = passed
        return res
    except Exception as e:
        return {
            "passed": passed,
            "verdict_title": f"Syndicate Panel: {status_str}",
            "executive_summary": f"The committee finished reviewing {session.startup_name}. A deal was {status_str.lower()} by a vote of {sum(1 for v in session.judge_verdicts.values() if v.get('verdict') == 'ACCEPTED')}/3.",
            "evidence_points": [
                {
                    "round": 1,
                    "judge": "Panel",
                    "statement": "Overall pitch evaluation",
                    "explanation": "Detailed evaluations are captured in the scorecard timeline below."
                }
            ],
            "strengths": ["General industry relevance."],
            "weaknesses": ["Vague financials or product differentiation."],
            "recommendations": ["Refine customer acquisition economics.", "Focus on core MVP shipping velocity."]
        }

def _build_transcript(session: GrillerSession, max_messages: int = 8) -> str:
    transcript = (
        f"Startup: {session.startup_name} ({session.industry})\n"
        f"Pitch: {session.elevator_pitch}\n\n"
        "Recent Boardroom Exchange:\n"
    )
    recent_msgs = session.history[-max_messages:] if len(session.history) > max_messages else session.history
    for msg in recent_msgs:
        if msg["role"] == "founder":
            to_j = msg.get("judge_id", "")
            to_n = JUDGES_PROFILES.get(to_j, {}).get("name", "VC Partner")
            transcript += f"Founder (to {to_n}): {msg['content']}\n\n"
        else:
            j_id = msg.get("judge_id", "")
            j_name = JUDGES_PROFILES.get(j_id, {}).get("name", "VC Partner")
            transcript += f"{j_name}: {msg['content']}\n\n"
    return transcript


async def get_turn_evaluation_and_next_question(
    *,
    judge_id: str,
    next_judge_id: Optional[str],
    transcript: str,
    startup_name: str,
    industry: str,
    current_score: float,
    round_num: int,
    api_key: str,
) -> dict:
    """Evaluate active judge's turn and generate next judge's question in one single fast LLM call."""
    cur_prof = JUDGES_PROFILES[judge_id]
    next_prof = JUDGES_PROFILES[next_judge_id] if next_judge_id else None

    next_block = (
        f"\nThen switch roles to {next_prof['name']} ({next_prof['title']}, Focus: {next_prof['focus']}). "
        f"Ask 1 sharp, concise follow-up question (1-2 sentences) for Round {round_num} that hasn't been asked yet."
        if next_prof
        else ""
    )
    next_json_hint = (
        '\n  "next_question": "Sharp 1-2 sentence question from the next judge"'
        if next_prof
        else ""
    )

    system_instruction = (
        f"You are simulating a fast-paced VC boardroom for '{startup_name}' ({industry}).\n"
        f"First, as {cur_prof['name']} ({cur_prof['title']}, Focus: {cur_prof['focus']}, current interest {current_score}/100):\n"
        "- Give 'reactive_feedback': brief 1-2 sentence reaction directly addressing the founder's latest answer.\n"
        "- Update 'current_interest_score' (integer 0-100).\n"
        "- Score this specific answer 'answer_score' (integer 0-100) and give a 1-sentence 'answer_evaluation'."
        f"{next_block}\n\n"
        "Respond strictly with valid JSON matching:\n"
        "{\n"
        '  "reactive_feedback": "Brief 1-2 sentence critique...",\n'
        '  "current_interest_score": 60,\n'
        '  "answer_score": 68,\n'
        '  "answer_evaluation": "1-sentence evidence-based evaluation."'
        f"{',' if next_json_hint else ''}{next_json_hint}\n"
        "}"
    )

    try:
        res = await call_gemini_api(
            transcript,
            system_instruction,
            api_key,
            prompt_name="griller_judge_response",
            prompt_version="2.0.0-combined",
            max_tokens=320,
            num_ctx=1536,
        )
        fallback_q = (
            f"Can you detail your strategy regarding {next_prof['focus']}?"
            if next_prof
            else ""
        )
        return {
            "reactive_feedback": res.get("reactive_feedback") or "Interesting response.",
            "current_interest_score": max(10, min(100, int(res.get("current_interest_score", current_score)))),
            "answer_score": max(0, min(100, int(res.get("answer_score", 50)))),
            "answer_evaluation": res.get("answer_evaluation") or "Answer evaluated.",
            "next_question": res.get("next_question") or fallback_q,
        }
    except Exception:
        return {
            "reactive_feedback": "Thanks for clarifying.",
            "current_interest_score": int(current_score),
            "answer_score": 50,
            "answer_evaluation": "Response accepted for review.",
            "next_question": (
                f"Can you detail your strategy regarding {next_prof['focus']}?"
                if next_prof
                else ""
            ),
        }


async def get_panel_verdicts_and_report(
    session: GrillerSession,
    active_judges: List[str],
    api_key: str,
) -> tuple[dict, dict]:
    """Generate final verdicts for all active judges and the committee report in one single LLM call."""
    eval_lines = []
    for ev in session.evaluations:
        j_name = JUDGES_PROFILES.get(ev["judge_id"], {}).get("name", ev["judge_id"])
        eval_lines.append(
            f"R{ev['round']} ({j_name}) Q: {ev['question']}\nA: {ev['answer']}\nScore: {ev['score']}/100 ({ev['evaluation']})"
        )
    scores_summary = ", ".join(
        f"{j}: {round(float(session.judge_scores.get(j, 50.0)), 1)}/100 ({session.judge_status.get(j, 'active')})"
        for j in ["vikram", "garry", "aarav"]
    )
    prompt = (
        f"Startup: {session.startup_name} ({session.industry})\n"
        f"Pitch: {session.elevator_pitch}\n"
        f"Judge Interest Scores: {scores_summary}\n\n"
        "Round Evaluations:\n" + "\n\n".join(eval_lines)
    )
    system_instruction = (
        "You are the Venture Capital Investment Syndicate (Vikram Malhotra, Garry Tan, Aarav Sharma).\n"
        f"Active judges voting now: {', '.join(active_judges)}.\n"
        "For each active judge, rule ACCEPTED if their interest score >= 70 else REJECTED.\n"
        "If ACCEPTED, include term_sheet {amount (INR float 20000000-100000000), post_money_val (INR float), equity_dilution (10-25), instrument, conditions}; if REJECTED, term_sheet MUST be null.\n"
        "Return strict JSON:\n"
        "{\n"
        '  "judges": {\n'
        '    "vikram": {"verdict": "ACCEPTED|REJECTED", "verdict_reason": "1-2 sentences", "term_sheet": null, "grades": {"market":"B","product":"B","financials":"B","team":"B"}, "final_score": 65},\n'
        '    "garry": {...},\n'
        '    "aarav": {...}\n'
        "  },\n"
        '  "report": {\n'
        '    "verdict_title": "Syndicate Consensus ...",\n'
        '    "executive_summary": "2-3 sentence summary citing founder answers.",\n'
        '    "evidence_points": [{"round": 1, "judge": "Vikram Malhotra", "statement": "Topic", "explanation": "Evidence from answer"}],\n'
        '    "strengths": ["Strength 1", "Strength 2"],\n'
        '    "weaknesses": ["Gap 1", "Gap 2"],\n'
        '    "recommendations": ["Recommendation 1", "Recommendation 2"]\n'
        "  }\n"
        "}"
    )

    try:
        res = await call_gemini_api(
            prompt,
            system_instruction,
            api_key,
            prompt_name="griller_final_report",
            prompt_version="2.0.0-combined",
            max_tokens=750,
            num_ctx=2048,
        )
    except Exception:
        res = {}

    raw_judges = res.get("judges") if isinstance(res.get("judges"), dict) else {}
    verdicts: dict = {}
    for j_id in ["vikram", "garry", "aarav"]:
        score = max(10, min(100, int(round(float(session.judge_scores.get(j_id, 50.0))))))
        if session.judge_status.get(j_id) != "active":
            verdicts[j_id] = {
                "verdict": "REJECTED",
                "verdict_reason": "Walked out during grilling due to critical concerns.",
                "term_sheet": None,
                "grades": {"market": "D", "product": "F", "financials": "F", "team": "D"},
                "final_score": score,
            }
            continue

        rj = raw_judges.get(j_id) if isinstance(raw_judges.get(j_id), dict) else {}
        final_s = max(10, min(100, int(rj.get("final_score", score))))
        v_str = str(rj.get("verdict") or ("ACCEPTED" if final_s >= 70 else "REJECTED")).upper()
        if final_s < 70:
            v_str = "REJECTED"
        verdicts[j_id] = {
            "verdict": v_str,
            "verdict_reason": rj.get("verdict_reason") or "Evaluated across pitch metrics, product moat, and market scale.",
            "term_sheet": rj.get("term_sheet") if v_str == "ACCEPTED" and isinstance(rj.get("term_sheet"), dict) else None,
            "grades": rj.get("grades") if isinstance(rj.get("grades"), dict) else {"market": "B" if final_s >= 70 else "C", "product": "B" if final_s >= 70 else "C", "financials": "B" if final_s >= 70 else "C", "team": "B"},
            "final_score": final_s,
        }

    deals = sum(1 for v in verdicts.values() if v["verdict"] == "ACCEPTED")
    passed = deals >= 2
    status_str = "ACCEPTED" if passed else "REJECTED"
    raw_report = res.get("report") if isinstance(res.get("report"), dict) else {}
    report = {
        "passed": passed,
        "verdict_title": raw_report.get("verdict_title") or f"Syndicate Panel: {status_str}",
        "executive_summary": raw_report.get("executive_summary") or (
            f"The committee completed reviewing {session.startup_name}. Decision: {status_str} ({deals}/3 partners in favor)."
        ),
        "evidence_points": raw_report.get("evidence_points") if isinstance(raw_report.get("evidence_points"), list) and raw_report.get("evidence_points") else [
            {
                "round": ev["round"],
                "judge": JUDGES_PROFILES.get(ev["judge_id"], {}).get("name", ev["judge_id"]),
                "statement": ev["question"][:90],
                "explanation": ev["evaluation"],
            }
            for ev in session.evaluations[:3]
        ],
        "strengths": raw_report.get("strengths") if isinstance(raw_report.get("strengths"), list) else ["Clear problem framing."],
        "weaknesses": raw_report.get("weaknesses") if isinstance(raw_report.get("weaknesses"), list) else ["Deepen quantitative unit economics."],
        "recommendations": raw_report.get("recommendations") if isinstance(raw_report.get("recommendations"), list) else ["Validate CAC payback and retention cohorts."],
    }
    return verdicts, report


@router.post("/start")
async def start_session(
    payload: StartRequest, 
    current_user: TokenUser = Depends(get_current_user),
    api_key: str = Depends(get_api_key)
):
    first_speaker = random.choice(["vikram", "garry", "aarav"])
    
    question = await generate_judge_opening_question(
        first_speaker, 
        payload.startup_name, 
        payload.industry, 
        payload.elevator_pitch, 
        api_key
    )
    
    session = GrillerSession(
        user_id=str(current_user.id),
        startup_name=payload.startup_name,
        industry=payload.industry,
        elevator_pitch=payload.elevator_pitch,
        current_question_index=0,
        judge_scores={"vikram": 50.0, "garry": 50.0, "aarav": 50.0},
        judge_status={"vikram": "active", "garry": "active", "aarav": "active"},
        active_speaker=first_speaker,
        history=[
            {"role": "vc", "judge_id": first_speaker, "content": question}
        ],
        is_completed=False
    )
    await session.insert()
    
    judges = []
    for j_id, profile in JUDGES_PROFILES.items():
        judges.append({
            "id": j_id,
            "name": profile["name"],
            "title": profile["title"],
            "score": 50.0,
            "status": "active"
        })
        
    return {
        "session_id": str(session.id),
        "startup_name": session.startup_name,
        "active_speaker": first_speaker,
        "first_question": question,
        "judges": judges,
        "sentiment_score": session.sentiment_score
    }

@router.post("/{session_id}/respond")
async def respond_session(
    session_id: str, 
    payload: RespondRequest, 
    current_user: TokenUser = Depends(get_current_user),
    api_key: str = Depends(get_api_key)
):
    try:
        from bson import ObjectId
        session = await GrillerSession.get(ObjectId(session_id))
    except Exception:
        session = await GrillerSession.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Griller session not found")
        
    if session.is_completed:
        raise HTTPException(status_code=400, detail="Griller session is already completed")
        
    if session.user_id != str(current_user.id):
        raise HTTPException(status_code=403, detail="Unauthorized session access")
        
    user_msg = payload.message.strip()
    if not user_msg:
        raise HTTPException(status_code=400, detail="Message content cannot be empty")
        
    session.history.append({"role": "founder", "judge_id": session.active_speaker, "content": user_msg})
    
    current_idx = session.current_question_index
    transcript = _build_transcript(session, max_messages=8)

    candidate_next: Optional[str] = None
    if current_idx < 4:
        active_now = [j for j, st in session.judge_status.items() if st == "active"]
        others = [j for j in active_now if j != session.active_speaker]
        pool = others if others else active_now
        candidate_next = random.choice(pool) if pool else None

    res = await get_turn_evaluation_and_next_question(
        judge_id=session.active_speaker,
        next_judge_id=candidate_next,
        transcript=transcript,
        startup_name=session.startup_name,
        industry=session.industry,
        current_score=session.judge_scores.get(session.active_speaker, 50.0),
        round_num=current_idx + 2,
        api_key=api_key,
    )
    
    active_speaker_question = "Tell me more about your startup."
    for msg in reversed(session.history[:-1]):
        if msg.get("role") == "vc" and msg.get("judge_id") == session.active_speaker:
            active_speaker_question = msg.get("content", "")
            break

    session.evaluations.append({
        "round": session.current_question_index + 1,
        "judge_id": session.active_speaker,
        "question": active_speaker_question,
        "answer": user_msg,
        "score": res.get("answer_score", 50),
        "evaluation": res.get("answer_evaluation", "Response evaluated.")
    })
    
    new_score = res["current_interest_score"]
    reactive_feedback = res["reactive_feedback"]
    
    if new_score < 25:
        session.judge_status[session.active_speaker] = "dropped_out"
        session.judge_scores[session.active_speaker] = new_score
        response_text = f"I'm out. {reactive_feedback}"
    else:
        session.judge_scores[session.active_speaker] = new_score
        response_text = reactive_feedback
        
    session.history.append({"role": "vc", "judge_id": session.active_speaker, "content": response_text})
    
    active_judges = [j for j, status in session.judge_status.items() if status == "active"]
    if not active_judges:
        verdicts = {}
        for j_id in ["vikram", "garry", "aarav"]:
            verdicts[j_id] = {
                "verdict": "REJECTED",
                "verdict_reason": "Walked out during grilling due to critical concerns.",
                "term_sheet": None,
                "grades": {"market": "F", "product": "F", "financials": "F", "team": "F"},
                "final_score": session.judge_scores[j_id]
            }
        session.judge_verdicts = verdicts
        session.is_completed = True
        session.report = await generate_final_report(session, api_key)
        
        final_report = "Session completed. All judges have walked out. Verdict: REJECTED."
        session.history.append({"role": "vc", "content": final_report})
        await session.save()
        
        judges_output = []
        for j_id, v in verdicts.items():
            judges_output.append({
                "id": j_id,
                "name": JUDGES_PROFILES[j_id]["name"],
                "verdict": v["verdict"],
                "verdict_reason": v["verdict_reason"],
                "grades": v["grades"],
                "term_sheet": v["term_sheet"],
                "score": v["final_score"],
                "status": session.judge_status[j_id]
            })
            
        return {
            "session_id": str(session.id),
            "is_completed": True,
            "verdict": "REJECTED",
            "judges": judges_output,
            "combined_term_sheet": None,
            "sentiment_score": session.sentiment_score,
            "history": session.history,
            "evaluations": session.evaluations,
            "report": session.report
        }

    if current_idx < 4:
        next_speaker = candidate_next if (candidate_next and session.judge_status.get(candidate_next) == "active") else active_judges[0]
        next_question = res.get("next_question") or f"Can you detail your strategy regarding {JUDGES_PROFILES[next_speaker]['focus']}?"
        
        session.history.append({"role": "vc", "judge_id": next_speaker, "content": next_question})
        
        previous_speaker = session.active_speaker
        session.active_speaker = next_speaker
        session.current_question_index = current_idx + 1
        await session.save()
        
        judges_output = []
        for j_id in ["vikram", "garry", "aarav"]:
            judges_output.append({
                "id": j_id,
                "name": JUDGES_PROFILES[j_id]["name"],
                "score": session.judge_scores[j_id],
                "status": session.judge_status[j_id]
            })
            
        return {
            "session_id": str(session.id),
            "is_completed": False,
            "current_question_index": session.current_question_index,
            "active_speaker": next_speaker,
            "previous_speaker": previous_speaker,
            "previous_feedback": response_text,
            "next_question": next_question,
            "sentiment_score": session.sentiment_score,
            "judges": judges_output
        }
    else:
        verdicts, combined_report = await get_panel_verdicts_and_report(
            session=session,
            active_judges=active_judges,
            api_key=api_key,
        )
        for j_id, res_v in verdicts.items():
            session.judge_scores[j_id] = res_v["final_score"]
            if session.judge_status.get(j_id) == "active":
                decision_text = f"My Verdict is {res_v['verdict']}. Reason: {res_v['verdict_reason']}"
                session.history.append({"role": "vc", "judge_id": j_id, "content": decision_text})
                
        deals = sum(1 for v in verdicts.values() if v["verdict"] == "ACCEPTED")
        is_deal = deals >= 2
        overall_verdict = "ACCEPTED" if is_deal else "REJECTED"
        
        accepting_terms = [v["term_sheet"] for v in verdicts.values() if v["verdict"] == "ACCEPTED" and v.get("term_sheet")]
        if accepting_terms:
            avg_amount = sum(t["amount"] for t in accepting_terms) / len(accepting_terms)
            avg_val = sum(t["post_money_val"] for t in accepting_terms) / len(accepting_terms)
            avg_dilution = sum(t["equity_dilution"] for t in accepting_terms) / len(accepting_terms)
            instruments = [t.get("instrument", "Convertible SAFE") for t in accepting_terms]
            instrument = max(set(instruments), key=instruments.count) if instruments else "Convertible SAFE"
            conditions_list = [t.get("conditions", "") for t in accepting_terms if t.get("conditions")]
            conditions = "; ".join(set(conditions_list)) if conditions_list else "Standard venture capital terms."
            combined_term_sheet = {
                "amount": round(avg_amount, 2),
                "post_money_val": round(avg_val, 2),
                "equity_dilution": round(avg_dilution, 2),
                "instrument": instrument,
                "conditions": conditions
            }
        else:
            combined_term_sheet = None
            
        session.judge_verdicts = verdicts
        session.is_completed = True
        session.report = combined_report
        
        final_report = f"Session completed. Overall Verdict: {overall_verdict}. Total investments: {deals}/3"
        session.history.append({"role": "vc", "content": final_report})
        await session.save()
        
        judges_output = []
        for j_id, v in verdicts.items():
            judges_output.append({
                "id": j_id,
                "name": JUDGES_PROFILES[j_id]["name"],
                "verdict": v["verdict"],
                "verdict_reason": v["verdict_reason"],
                "grades": v["grades"],
                "term_sheet": v["term_sheet"],
                "score": v["final_score"],
                "status": session.judge_status[j_id]
            })
            
        return {
            "session_id": str(session.id),
            "is_completed": True,
            "verdict": overall_verdict,
            "judges": judges_output,
            "combined_term_sheet": combined_term_sheet,
            "sentiment_score": session.sentiment_score,
            "history": session.history,
            "evaluations": session.evaluations,
            "report": session.report
        }

@router.get("/{session_id}/stats")
async def get_session_stats(session_id: str, current_user: TokenUser = Depends(get_current_user)):
    try:
        from bson import ObjectId
        session = await GrillerSession.get(ObjectId(session_id))
    except Exception:
        session = await GrillerSession.get(session_id)
    if not session or session.user_id != str(current_user.id):
        raise HTTPException(status_code=404, detail="Session not found")
        
    return {
        "session_id": str(session.id),
        "startup_name": session.startup_name,
        "industry": session.industry,
        "elevator_pitch": session.elevator_pitch,
        "current_question_index": session.current_question_index,
        "judge_scores": session.judge_scores,
        "judge_status": session.judge_status,
        "active_speaker": session.active_speaker,
        "sentiment_score": session.sentiment_score,
        "is_completed": session.is_completed,
        "history": session.history,
        "judge_verdicts": session.judge_verdicts,
        "evaluations": session.evaluations,
        "report": session.report
    }
