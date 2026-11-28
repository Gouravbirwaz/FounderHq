"""
Supervisor Agent — Dynamically plans and coordinates research execution.
Calls Gemini API to analyze the request and decide agent selection + ordering.
"""
import os
import json
import httpx
from typing import Dict, List, Any, Optional

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.0-flash-lite", "gemini-1.5-flash"]

AVAILABLE_AGENTS = [
    "research_agent",
    "market_intelligence_agent",
    "competitor_intelligence_agent",
    "case_study_agent",
    "financial_analyst_agent",
    "customer_discovery_agent",
    "strategy_agent",
    "validation_agent",
    "execution_planner_agent"
]


async def create_research_plan(
    original_request: str,
    founder_profile: Optional[Dict] = None,
    previous_research: Optional[List[Dict]] = None
) -> Dict[str, Any]:
    """
    Use Gemini to analyze the request and create a structured execution plan.
    Returns:
    {
        "interpreted_intent": str,
        "selected_agents": List[str],
        "task_dependencies": {agent: [depends_on_agents]},
        "agent_configs": {agent: {description, priority, estimated_tokens}},
        "execution_phases": [[agents_in_parallel], [next_phase_agents], ...],
        "research_scope": str
    }
    """
    # Build the prompt
    context = ""
    if founder_profile:
        context += f"\nFounder & startup context:\n{json.dumps(founder_profile, indent=2)[:1500]}"
    if previous_research:
        context += f"\nPrevious research:\n{json.dumps(previous_research, indent=2)[:800]}"

    prompt = f"""You are a research planning supervisor for a startup intelligence platform.

A founder has submitted this research request:
"{original_request}"
{context}

Your job is to create a structured research execution plan. You must:
1. Understand the core intent
2. Select ONLY the agents needed (not all agents every time)
3. Define which agents can run in parallel and which must run sequentially
4. validation_agent should ALWAYS be included if research agents are selected

Available agents:
- research_agent: Searches and collects documents, facts, sources
- market_intelligence_agent: Analyzes market size, segments, TAM/SAM/SOM
- competitor_intelligence_agent: Discovers and analyzes competitors
- case_study_agent: Analyzes real startup journeys and historical cases
- financial_analyst_agent: Pricing models, unit economics, revenue analysis
- customer_discovery_agent: Customer segments, pain points, interview questions
- strategy_agent: Converts findings to practical recommendations
- validation_agent: Verifies claims, detects conflicts, flags unsupported assumptions
- execution_planner_agent: Converts recommendations to actionable tasks

Respond ONLY with valid JSON in this exact format:
{{
  "interpreted_intent": "one sentence describing what the founder actually wants",
  "selected_agents": ["agent1", "agent2"],
  "task_dependencies": {{
    "agent1": [],
    "agent2": ["agent1"],
    "validation_agent": ["agent1", "agent2"]
  }},
  "agent_configs": {{
    "agent1": {{"description": "what this agent will do", "priority": 1}}
  }},
  "execution_phases": [
    ["agent1", "agent2"],
    ["agent3"],
    ["validation_agent"]
  ],
  "research_scope": "brief description of research scope"
}}"""

    if not GEMINI_API_KEY:
        # Fallback plan if no API key
        return _fallback_plan(original_request)

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            for model in GEMINI_MODELS:
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
                resp = await client.post(
                    f"{url}?key={GEMINI_API_KEY}",
                    json={
                        "contents": [{"parts": [{"text": prompt}]}],
                        "generationConfig": {"temperature": 0.3, "maxOutputTokens": 1500}
                    }
                )
                if resp.status_code != 200:
                    print(f"[Supervisor] Gemini ({model}) returned {resp.status_code}: {resp.text[:200]}")
                    continue

                data = resp.json()
                text = data["candidates"][0]["content"]["parts"][0]["text"]
                start = text.find("{")
                end = text.rfind("}") + 1
                if start >= 0 and end > start:
                    plan = json.loads(text[start:end])
                    plan["selected_agents"] = [
                        a for a in plan.get("selected_agents", []) if a in AVAILABLE_AGENTS
                    ]
                    if not plan["selected_agents"]:
                        return _fallback_plan(original_request)
                    if "validation_agent" not in plan["selected_agents"]:
                        plan["selected_agents"].append("validation_agent")

                    # Ensure every selected agent is scheduled in execution_phases & validation runs before execution_planner
                    raw_phases = plan.get("execution_phases") or []
                    cleaned_phases = []
                    seen = set()
                    for phase in raw_phases:
                        valid = [a for a in phase if a in plan["selected_agents"] and a not in seen and a not in ("validation_agent", "execution_planner_agent")]
                        if valid:
                            cleaned_phases.append(valid)
                            seen.update(valid)

                    remaining_core = [a for a in plan["selected_agents"] if a not in seen and a not in ("strategy_agent", "validation_agent", "execution_planner_agent")]
                    if remaining_core:
                        cleaned_phases.insert(0, remaining_core)
                        seen.update(remaining_core)
                    if "strategy_agent" in plan["selected_agents"] and "strategy_agent" not in seen:
                        cleaned_phases.append(["strategy_agent"])
                        seen.add("strategy_agent")
                    if "validation_agent" in plan["selected_agents"]:
                        cleaned_phases.append(["validation_agent"])
                    if "execution_planner_agent" in plan["selected_agents"]:
                        cleaned_phases.append(["execution_planner_agent"])

                    plan["execution_phases"] = cleaned_phases
                    return plan
    except Exception as e:
        print(f"[Supervisor] Gemini planning failed: {e}")

    return _fallback_plan(original_request)


def _fallback_plan(request: str) -> Dict[str, Any]:
    """Deterministic fallback plan when Gemini is unavailable."""
    request_lower = request.lower()
    agents = ["research_agent"]

    if any(w in request_lower for w in ["market", "industry", "size", "tam", "demand"]):
        agents.append("market_intelligence_agent")
    if any(w in request_lower for w in ["competitor", "competition", "rival", "alternative"]):
        agents.append("competitor_intelligence_agent")
    if any(w in request_lower for w in ["price", "pricing", "revenue", "financial", "cost", "unit economics"]):
        agents.append("financial_analyst_agent")
    if any(w in request_lower for w in ["customer", "user", "buyer", "segment", "pain"]):
        agents.append("customer_discovery_agent")
    if any(w in request_lower for w in ["strategy", "entry", "launch", "go-to-market", "gtm"]):
        agents.append("strategy_agent")
    if any(w in request_lower for w in ["case study", "startup", "example", "success", "failure"]):
        agents.append("case_study_agent")

    agents.append("validation_agent")

    # Simple sequential dependency: validation waits for all others
    deps = {a: [] for a in agents}
    deps["validation_agent"] = [a for a in agents if a != "validation_agent"]

    # Parallel phase: all except validation, then validation
    non_validation = [a for a in agents if a != "validation_agent"]
    phases = [non_validation, ["validation_agent"]] if non_validation else [["validation_agent"]]

    return {
        "interpreted_intent": f"Research request: {request[:200]}",
        "selected_agents": agents,
        "task_dependencies": deps,
        "agent_configs": {a: {"description": f"Execute {a} tasks", "priority": 1} for a in agents},
        "execution_phases": phases,
        "research_scope": "Comprehensive research based on the request"
    }
