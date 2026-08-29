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
            prompt_version=PromptService.get_active_version("griller_opening_question")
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
    
    transcript = f"Startup: {session.startup_name} ({session.industry})\nPitch: {session.elevator_pitch}\n\nBoardroom Transcript:\n"
    for msg in session.history:
        if msg["role"] == "founder":
            to_j = msg.get("judge_id", "")
            to_n = JUDGES_PROFILES.get(to_j, {}).get("name", "VC Partner")
            transcript += f"Founder (to {to_n}): {msg['content']}\n\n"
        else:
            j_id = msg.get("judge_id", "")
            j_name = JUDGES_PROFILES.get(j_id, {}).get("name", "VC Partner")
            transcript += f"{j_name}: {msg['content']}\n\n"
            
    res = await get_judge_response(
        session.active_speaker,
        transcript,
        session.startup_name,
        session.industry,
        session.elevator_pitch,
        session.judge_scores.get(session.active_speaker, 50.0),
        api_key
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
        candidates = [j for j in active_judges if j != session.active_speaker]
        if not candidates:
            candidates = active_judges
        next_speaker = random.choice(candidates)
        
        updated_transcript = transcript + f"{JUDGES_PROFILES[session.active_speaker]['name']}: {response_text}\n\n"
        
        next_question = await get_next_speaker_question(
            next_speaker,
            updated_transcript,
            session.startup_name,
            session.industry,
            session.elevator_pitch,
            session.current_question_index + 2,
            api_key
        )
        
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
        verdicts = {}
        
        for j_id in ["vikram", "garry", "aarav"]:
            if session.judge_status.get(j_id) != "active":
                verdicts[j_id] = {
                    "verdict": "REJECTED",
                    "verdict_reason": "Walked out during grilling due to critical concerns.",
                    "term_sheet": None,
                    "grades": {"market": "D", "product": "F", "financials": "F", "team": "D"},
                    "final_score": session.judge_scores[j_id]
                }
        
        for j_id in ["vikram", "garry", "aarav"]:
            if session.judge_status.get(j_id) == "active":
                t_str = f"Startup: {session.startup_name} ({session.industry})\nPitch: {session.elevator_pitch}\n\nBoardroom Transcript:\n"
                for msg in session.history:
                    if msg["role"] == "founder":
                        to_j = msg.get("judge_id", "")
                        to_n = JUDGES_PROFILES.get(to_j, {}).get("name", "VC Partner")
                        t_str += f"Founder (to {to_n}): {msg['content']}\n\n"
                    else:
                        m_id = msg.get("judge_id", "")
                        m_name = JUDGES_PROFILES.get(m_id, {}).get("name", "VC Partner")
                        t_str += f"{m_name}: {msg['content']}\n\n"
                
                t_str += "Delivered Verdicts:\n"
                for dec_id, dec_v in verdicts.items():
                    if session.judge_status.get(dec_id) == "active" or dec_v["verdict"] == "ACCEPTED":
                        dec_name = JUDGES_PROFILES[dec_id]["name"]
                        t_str += f"- {dec_name}: {dec_v['verdict']} because {dec_v['verdict_reason']}\n"
                t_str += "\n"
                
                res_v = await get_judge_verdict(
                    j_id, 
                    t_str, 
                    session.startup_name, 
                    session.industry, 
                    session.elevator_pitch,
                    session.judge_scores.get(j_id, 50.0), 
                    api_key
                )
                
                verdicts[j_id] = res_v
                session.judge_scores[j_id] = res_v["final_score"]
                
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
        session.report = await generate_final_report(session, api_key)
        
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
