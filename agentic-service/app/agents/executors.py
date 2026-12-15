"""
Agent Executors — Individual research agents powered by the centralized AI Gateway.
Each agent performs a specific analysis and returns structured JSON findings.
"""
import json
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app import ai_gateway_client
from app.services.web_scraper_service import research_web_topic

DISCLAIMER = (
    "DISCLAIMER: This analysis is AI-generated based on model training data. "
    "Market data and financials are estimates, not verified facts."
)


def _utcnow() -> str:
    return datetime.now(timezone.utc).isoformat()


def _ai_source(
    title: str,
    confidence: float = 0.7,
    claim: str = "",
    excerpt: str = "",
    verification_status: str = "ai_estimate",
) -> Dict:
    return {
        "url": None,
        "title": title,
        "publisher": "FounderHQ AI Research Intelligence (AI Gateway)",
        "publication_date": None,
        "retrieval_date": _utcnow(),
        "excerpt": excerpt or title,
        "claim": claim or title,
        "verification_status": verification_status,
        "source_type": "ai_analysis",
        "confidence": confidence,
    }


def _startup_context_block(context: dict) -> str:
    sc = context.get("startup_context") or {}
    if not sc:
        return ""
    compact = {k: v for k, v in sc.items() if k != "previous_research" and v}
    if not compact:
        return ""
    return f"\nStartup & Founder Context:\n{json.dumps(compact, indent=2)[:900]}\n"


async def _call_gemini(
    prompt: str,
    temperature: float = 0.3,
    max_tokens: int = 1200,
    usage_out: Optional[Dict[str, int]] = None,
    task_name: str = "research_agent_execution",
) -> str | None:
    """Route structured JSON research inference through the centralized AI Gateway."""
    try:
        res = await ai_gateway_client.generate_json(
            prompt=prompt,
            task_name=task_name,
            temperature=temperature,
            max_tokens=max_tokens,
            use_cache=True,
        )
        if usage_out is not None:
            usage_out["prompt_tokens"] = int(res.get("prompt_tokens") or 0)
            usage_out["output_tokens"] = int(res.get("completion_tokens") or 0)
            usage_out["total_tokens"] = int(res.get("total_tokens") or 0)
            usage_out["model"] = str(res.get("model") or "ollama")
        parsed_json = res.get("parsed_json")
        if isinstance(parsed_json, dict):
            return json.dumps(parsed_json)
        return res.get("text") or None
    except Exception as e:
        print(f"[Executors] AI Gateway call failed ({task_name}): {e}")
    return None


def _extract_json(text: str) -> Dict | None:
    """Extract the first JSON object from a text string."""
    try:
        start = text.find("{")
        end = text.rfind("}") + 1
        if start >= 0 and end > start:
            return json.loads(text[start:end])
    except Exception:
        pass
    return None


def _base_result(agent_id: str, status: str = "completed") -> Dict:
    return {
        "agent_id": agent_id,
        "status": status,
        "findings": {},
        "sources": [],
        "confidence": 0.0,
        "timestamp": _utcnow(),
        "disclaimer": DISCLAIMER,
    }


def _web_source(item: Dict[str, Any], confidence: float = 0.85) -> Dict:
    return {
        "url": item.get("url"),
        "title": item.get("title") or "Live Web Source",
        "publisher": item.get("source") or "Live Web Scraper",
        "publication_date": item.get("published_at"),
        "retrieval_date": _utcnow(),
        "excerpt": item.get("snippet") or item.get("description") or item.get("content", "")[:260],
        "claim": item.get("title") or "",
        "verification_status": "live_web_scraped",
        "source_type": "web_scraped",
        "confidence": confidence,
    }


_FILLER_PHRASES = re.compile(
    r"\b(i want to|we want to|i need to|help me|please|launch|launching|build|building|"
    r"analyze the market|identify competitors|understand pricing models|suggest a practical|"
    r"market-entry strategy|go-to-market|gtm plan|evaluate|assess|cover buyer pain points|"
    r"pricing benchmarks)\b",
    re.IGNORECASE,
)
_SEARCH_STOPWORDS = {"a", "an", "and", "for", "in", "of", "on", "the", "to", "with", "my", "our"}


def _build_search_query(request: str, plan: Optional[Dict] = None, suffix: str = "") -> str:
    """Distill a conversational research prompt into a concise web search query."""
    # Strip boilerplate instructions after the first sentence if the first sentence describes the venture
    first_clause = re.split(r"[.?!;\n]", (request or "").strip())[0]
    cleaned = _FILLER_PHRASES.sub(" ", first_clause)
    cleaned = re.sub(r"[^A-Za-z0-9\s\-\+/&]", " ", cleaned)
    tokens = [t for t in cleaned.split() if len(t) > 1 and t.lower() not in _SEARCH_STOPWORDS]
    if len(tokens) < 3 and isinstance(plan, dict) and plan.get("research_scope"):
        tokens = [
            t for t in re.sub(r"[^A-Za-z0-9\s\-]", " ", str(plan["research_scope"])).split()
            if len(t) > 1 and t.lower() not in _SEARCH_STOPWORDS
        ]
    base = " ".join(tokens[:8]).strip() or (request or "").strip()[:80]
    return f"{base} {suffix}".strip()


async def _gather_live_web_context(topic: str, max_results: int = 4, scrape_top: int = 1) -> tuple[str, List[Dict]]:
    """Fetch live web search & scraped excerpts to ground research agents in current data."""
    try:
        bundle = await research_web_topic(
            topic,
            max_results=max_results,
            scrape_top_pages=scrape_top,
        )
        results = bundle.get("results") or []
        pages = bundle.get("scraped_pages") or []
        if not results and not pages:
            return "", []
        lines = ["Live Web Intelligence (scraped just now):"]
        sources: List[Dict] = []
        for r in results:
            lines.append(f"- [{r.get('source')}] {r.get('title')} ({r.get('url')}): {r.get('snippet')}")
            sources.append(_web_source(r))
        for p in pages:
            lines.append(f"\nScraped Page Excerpt ({p.get('url')} - {p.get('title')}):\n{p.get('content', '')[:1200]}")
        return "\n".join(lines) + "\n", sources
    except Exception:
        return "", []


# ---------------------------------------------------------------------------
# 1. research_agent
# ---------------------------------------------------------------------------
async def run_research_agent(job_id: str, request: str, context: dict, plan: dict) -> Dict:
    result = _base_result("research_agent")
    usage: Dict[str, Any] = {}
    search_q = _build_search_query(request, plan)
    web_ctx, web_sources = await _gather_live_web_context(search_q, max_results=4, scrape_top=1)
    prompt = f"""You are a research agent for a startup intelligence platform.

Research request: "{request}"
{_startup_context_block(context)}
{web_ctx}
Gather key factual background information relevant to this topic. Ground facts in the live web intelligence above when relevant. Provide:
- Overview of the domain/industry
- Key facts and data points (clearly labelled as estimates where uncertain)
- Relevant terminology and concepts
- Key players and stakeholders mentioned in public sources
- Recent trends and developments

Respond ONLY with valid JSON:
{{
  "overview": "2-3 sentence domain overview",
  "key_facts": ["fact1", "fact2", "fact3", "fact4", "fact5"],
  "key_concepts": {{"term": "definition"}},
  "key_stakeholders": ["stakeholder1", "stakeholder2"],
  "trends": ["trend1", "trend2", "trend3"],
  "data_gaps": ["gap1", "gap2"],
  "confidence": 0.75
}}"""

    text = await _call_gemini(prompt, usage_out=usage)
    if text:
        parsed = _extract_json(text)
        if parsed:
            result["findings"] = parsed
            result["confidence"] = float(parsed.get("confidence", 0.7))
            result["token_usage"] = usage
            result["sources"] = web_sources + [
                _ai_source(
                    "AI background research on domain",
                    0.7,
                    claim=parsed.get("overview", ""),
                    excerpt=(parsed.get("key_facts") or [""])[0],
                ),
                _ai_source("Domain terminology and concepts analysis", 0.65),
            ]
            return result

    # Fallback
    result["status"] = "partial"
    result["findings"] = {
        "overview": f"Research on: {request[:200]}",
        "key_facts": ["No data available — Gemini API not reachable"],
        "key_concepts": {},
        "key_stakeholders": [],
        "trends": [],
        "data_gaps": ["Full research unavailable"],
        "confidence": 0.1,
    }
    result["confidence"] = 0.1
    result["sources"] = [_ai_source("Fallback placeholder", 0.1)]
    return result


# ---------------------------------------------------------------------------
# 2. market_intelligence_agent
# ---------------------------------------------------------------------------
async def run_market_intelligence_agent(job_id: str, request: str, context: dict, plan: dict) -> Dict:
    result = _base_result("market_intelligence_agent")
    search_q = _build_search_query(request, plan, "market size TAM growth")
    web_ctx, web_sources = await _gather_live_web_context(search_q, max_results=4, scrape_top=1)
    prompt = f"""You are a market intelligence analyst for a startup intelligence platform.

Research request: "{request}"
{web_ctx}
Analyze the market size and opportunity. Use the live web intelligence above where relevant; label estimates clearly.

Respond ONLY with valid JSON:
{{
  "market_summary": "2-3 sentence market summary",
  "tam_estimate": {{"value": "e.g. $50B", "assumption": "explanation of how estimated"}},
  "sam_estimate": {{"value": "e.g. $5B", "assumption": "explanation"}},
  "som_estimate": {{"value": "e.g. $500M", "assumption": "explanation"}},
  "market_segments": [{{"name": "segment", "size_estimate": "e.g. $2B", "growth_rate": "e.g. 15% YoY"}}],
  "growth_drivers": ["driver1", "driver2"],
  "market_barriers": ["barrier1", "barrier2"],
  "market_maturity": "emerging|growing|mature|declining",
  "geographic_focus": ["region1", "region2"],
  "confidence": 0.65
}}"""

    text = await _call_gemini(prompt)
    if text:
        parsed = _extract_json(text)
        if parsed:
            result["findings"] = parsed
            result["confidence"] = float(parsed.get("confidence", 0.65))
            result["sources"] = web_sources + [
                _ai_source("AI market size estimation", 0.65),
                _ai_source("Market segment analysis (AI-generated)", 0.6),
            ]
            return result

    result["status"] = "partial"
    result["findings"] = {
        "market_summary": "Market data unavailable",
        "tam_estimate": {"value": "Unknown", "assumption": "API unavailable"},
        "sam_estimate": {"value": "Unknown", "assumption": "API unavailable"},
        "som_estimate": {"value": "Unknown", "assumption": "API unavailable"},
        "market_segments": [],
        "growth_drivers": [],
        "market_barriers": [],
        "market_maturity": "unknown",
        "geographic_focus": [],
        "confidence": 0.0,
    }
    result["confidence"] = 0.0
    result["sources"] = [_ai_source("Fallback — API unavailable", 0.0)]
    return result


# ---------------------------------------------------------------------------
# 3. competitor_intelligence_agent
# ---------------------------------------------------------------------------
async def run_competitor_intelligence_agent(job_id: str, request: str, context: dict, plan: dict) -> Dict:
    result = _base_result("competitor_intelligence_agent")
    search_q = _build_search_query(request, plan, "software competitors pricing alternatives")
    web_ctx, web_sources = await _gather_live_web_context(search_q, max_results=4, scrape_top=1)
    prompt = f"""You are a competitive intelligence analyst for a startup platform.

Research request: "{request}"
{web_ctx}
Identify and analyze the top competitors in this space. Ground competitor details in the live scraped data above when present — do not state unverified funding or revenue as verified facts.

Respond ONLY with valid JSON:
{{
  "competitive_landscape": "2-3 sentence overview of competition",
  "competitors": [
    {{
      "name": "Company Name",
      "description": "what they do",
      "founded": "year or unknown",
      "positioning": "their market positioning",
      "strengths": ["s1", "s2"],
      "weaknesses": ["w1", "w2"],
      "pricing_model": "freemium|subscription|usage-based|enterprise|unknown",
      "estimated_funding": "rough estimate or unknown",
      "target_customer": "who they serve"
    }}
  ],
  "competitive_gaps": ["gap1 — opportunity", "gap2"],
  "differentiation_opportunities": ["opportunity1", "opportunity2"],
  "market_concentration": "fragmented|concentrated|oligopoly",
  "confidence": 0.65
}}"""

    text = await _call_gemini(prompt)
    if text:
        parsed = _extract_json(text)
        if parsed:
            result["findings"] = parsed
            result["confidence"] = float(parsed.get("confidence", 0.65))
            result["sources"] = web_sources + [
                _ai_source("Competitive landscape analysis (AI-generated)", 0.65),
                _ai_source("Competitor profile research", 0.6),
            ]
            return result

    result["status"] = "partial"
    result["findings"] = {
        "competitive_landscape": "Competitor data unavailable",
        "competitors": [],
        "competitive_gaps": [],
        "differentiation_opportunities": [],
        "market_concentration": "unknown",
        "confidence": 0.0,
    }
    result["confidence"] = 0.0
    return result


# ---------------------------------------------------------------------------
# 4. case_study_agent
# ---------------------------------------------------------------------------
async def run_case_study_agent(job_id: str, request: str, context: dict, plan: dict) -> Dict:
    result = _base_result("case_study_agent")
    prompt = f"""You are a startup case study analyst.

Research request: "{request}"

Identify 2-3 real, historically documented startup cases relevant to this space. Only cite companies that are genuinely known to exist. Clearly note when details are approximated.

Respond ONLY with valid JSON:
{{
  "case_studies": [
    {{
      "company": "Company Name",
      "founded": "year",
      "outcome": "acquired|IPO|failed|operating",
      "relevance": "why this case is relevant",
      "key_decisions": ["decision1", "decision2"],
      "growth_patterns": "description of growth trajectory",
      "lessons": ["lesson1", "lesson2"],
      "approximate_scale": "rough description of scale reached",
      "confidence": 0.7
    }}
  ],
  "patterns_across_cases": ["pattern1", "pattern2"],
  "failure_modes": ["failure1", "failure2"],
  "success_factors": ["factor1", "factor2"],
  "overall_confidence": 0.65
}}"""

    text = await _call_gemini(prompt)
    if text:
        parsed = _extract_json(text)
        if parsed:
            result["findings"] = parsed
            result["confidence"] = float(parsed.get("overall_confidence", 0.65))
            result["sources"] = [
                _ai_source("Historical startup case analysis", 0.65),
            ]
            return result

    result["status"] = "partial"
    result["findings"] = {
        "case_studies": [],
        "patterns_across_cases": [],
        "failure_modes": [],
        "success_factors": [],
        "overall_confidence": 0.0,
    }
    result["confidence"] = 0.0
    return result


# ---------------------------------------------------------------------------
# 5. financial_analyst_agent
# ---------------------------------------------------------------------------
async def run_financial_analyst_agent(job_id: str, request: str, context: dict, plan: dict) -> Dict:
    result = _base_result("financial_analyst_agent")
    prompt = f"""You are a startup financial analyst.

Research request: "{request}"

Analyze pricing models and unit economics typical for this type of business. All figures are ESTIMATES based on AI training data — clearly label them as such.

Respond ONLY with valid JSON:
{{
  "pricing_models": [
    {{
      "model": "subscription|usage-based|freemium|transactional|enterprise",
      "description": "how it works",
      "typical_price_range": "e.g. $10-$100/month per seat (estimate)",
      "pros": ["pro1"],
      "cons": ["con1"]
    }}
  ],
  "unit_economics": {{
    "cac_estimate": "rough CAC range (estimate only)",
    "ltv_estimate": "rough LTV range (estimate only)",
    "ltv_cac_ratio": "typical ratio for this space",
    "gross_margin_estimate": "typical gross margin % (estimate)",
    "payback_period": "typical months to payback CAC"
  }},
  "revenue_milestones": ["milestone1", "milestone2"],
  "cost_drivers": ["driver1", "driver2"],
  "funding_considerations": ["point1", "point2"],
  "confidence": 0.6
}}"""

    text = await _call_gemini(prompt)
    if text:
        parsed = _extract_json(text)
        if parsed:
            result["findings"] = parsed
            result["confidence"] = float(parsed.get("confidence", 0.6))
            result["sources"] = [
                _ai_source("Financial model analysis (AI estimates)", 0.6),
                _ai_source("Unit economics benchmarks (AI-generated)", 0.55),
            ]
            return result

    result["status"] = "partial"
    result["findings"] = {
        "pricing_models": [],
        "unit_economics": {},
        "revenue_milestones": [],
        "cost_drivers": [],
        "funding_considerations": [],
        "confidence": 0.0,
    }
    result["confidence"] = 0.0
    return result


# ---------------------------------------------------------------------------
# 6. customer_discovery_agent
# ---------------------------------------------------------------------------
async def run_customer_discovery_agent(job_id: str, request: str, context: dict, plan: dict) -> Dict:
    result = _base_result("customer_discovery_agent")
    prompt = f"""You are a customer discovery specialist for startups.

Research request: "{request}"

Identify customer segments, pain points, and design discovery interview questions.

Respond ONLY with valid JSON:
{{
  "customer_segments": [
    {{
      "segment": "segment name",
      "description": "who they are",
      "size_estimate": "rough estimate",
      "pain_points": ["pain1", "pain2"],
      "buying_triggers": ["trigger1", "trigger2"],
      "willingness_to_pay": "low|medium|high",
      "current_alternatives": ["alt1", "alt2"]
    }}
  ],
  "primary_segment": "most important segment to focus on",
  "validation_interview_questions": [
    "Question 1?",
    "Question 2?",
    "Question 3?",
    "Question 4?",
    "Question 5?"
  ],
  "jobs_to_be_done": ["JTBD1", "JTBD2"],
  "early_adopter_profile": "description of ideal early adopter",
  "confidence": 0.7
}}"""

    text = await _call_gemini(prompt)
    if text:
        parsed = _extract_json(text)
        if parsed:
            result["findings"] = parsed
            result["confidence"] = float(parsed.get("confidence", 0.7))
            result["sources"] = [
                _ai_source("Customer segment analysis (AI-generated)", 0.7),
                _ai_source("Jobs-to-be-done framework analysis", 0.65),
            ]
            return result

    result["status"] = "partial"
    result["findings"] = {
        "customer_segments": [],
        "primary_segment": "Unknown",
        "validation_interview_questions": [],
        "jobs_to_be_done": [],
        "early_adopter_profile": "Unknown",
        "confidence": 0.0,
    }
    result["confidence"] = 0.0
    return result


# ---------------------------------------------------------------------------
# 7. strategy_agent (depends on other agents' findings)
# ---------------------------------------------------------------------------
async def run_strategy_agent(job_id: str, request: str, context: dict, plan: dict) -> Dict:
    result = _base_result("strategy_agent")

    # Pull in prior findings from context if available
    prior_findings_summary = ""
    intermediate = context.get("intermediate_results", {})
    if intermediate:
        summaries = []
        for agent_id, agent_result in intermediate.items():
            if isinstance(agent_result, dict) and "findings" in agent_result:
                f = agent_result["findings"]
                summaries.append(f"[{agent_id}]: {json.dumps(f)[:600]}")
        if summaries:
            prior_findings_summary = "\n\nPrior research findings:\n" + "\n".join(summaries)

    prompt = f"""You are a startup strategy consultant synthesizing research into actionable recommendations.

Research request: "{request}"{prior_findings_summary}

Based on the research context and your knowledge, provide 3-5 strategic recommendations.

Respond ONLY with valid JSON:
{{
  "strategic_summary": "2-3 sentence strategic overview",
  "recommendations": [
    {{
      "title": "Recommendation title",
      "rationale": "why this is important",
      "action": "specific action to take",
      "priority": "high|medium|low",
      "timeframe": "0-3 months|3-6 months|6-12 months|12+ months",
      "risk_level": "low|medium|high",
      "expected_outcome": "what success looks like"
    }}
  ],
  "go_to_market_approach": "recommended GTM strategy",
  "key_risks": ["risk1", "risk2"],
  "quick_wins": ["quick win 1 — achievable in 30 days", "quick win 2"],
  "confidence": 0.7
}}"""

    text = await _call_gemini(prompt)
    if text:
        parsed = _extract_json(text)
        if parsed:
            result["findings"] = parsed
            result["confidence"] = float(parsed.get("confidence", 0.7))
            result["sources"] = [
                _ai_source("Strategic synthesis from research findings", 0.7),
                _ai_source("Go-to-market strategy analysis", 0.65),
            ]
            return result

    result["status"] = "partial"
    result["findings"] = {
        "strategic_summary": "Strategy analysis unavailable",
        "recommendations": [],
        "go_to_market_approach": "Unknown",
        "key_risks": [],
        "quick_wins": [],
        "confidence": 0.0,
    }
    result["confidence"] = 0.0
    return result


# ---------------------------------------------------------------------------
# 8. validation_agent (runs last — reviews all findings)
# ---------------------------------------------------------------------------
async def run_validation_agent(job_id: str, request: str, context: dict, plan: dict) -> Dict:
    result = _base_result("validation_agent")

    # Collect all intermediate results for review
    intermediate = context.get("intermediate_results", {})
    all_findings = {}
    for agent_id, agent_result in intermediate.items():
        if isinstance(agent_result, dict) and "findings" in agent_result:
            all_findings[agent_id] = agent_result["findings"]

    if not all_findings:
        result["status"] = "partial"
        result["findings"] = {
            "overall_confidence": 0.0,
            "flags": [{"type": "warning", "message": "No prior agent findings to validate"}],
            "conflicts": [],
            "unsupported_claims": [],
            "confidence_by_agent": {},
            "validated_summary": "No data to validate",
        }
        return result

    findings_text = json.dumps(all_findings, indent=2)[:3000]

    prompt = f"""You are a research validation specialist. Your job is to critically review research findings and flag issues.

Original request: "{request}"

Research findings from multiple agents:
{findings_text}

Review these findings and:
1. Flag any unsupported or speculative claims presented as facts
2. Identify conflicts or contradictions between agents
3. Assess overall confidence levels
4. Note data gaps that could mislead decision-making

Respond ONLY with valid JSON:
{{
  "overall_confidence": 0.65,
  "validation_summary": "2-3 sentence validation overview",
  "flags": [
    {{"agent": "agent_id", "type": "unsupported_claim|conflict|speculation|data_gap", "message": "description", "severity": "low|medium|high"}}
  ],
  "conflicts": [
    {{"agents": ["agent1", "agent2"], "description": "what conflicts"}}
  ],
  "unsupported_claims": ["claim1 from agent_id", "claim2"],
  "confidence_by_agent": {{"agent_id": 0.7}},
  "validated_facts": ["fact1 that is well-supported", "fact2"],
  "recommendations_for_user": ["point1 — user should verify", "point2"]
}}"""

    text = await _call_gemini(prompt)
    if text:
        parsed = _extract_json(text)
        if parsed:
            result["findings"] = parsed
            result["confidence"] = float(parsed.get("overall_confidence", 0.65))
            result["sources"] = [
                _ai_source("Cross-agent validation review", 0.75),
            ]
            return result

    result["status"] = "partial"
    result["findings"] = {
        "overall_confidence": 0.5,
        "validation_summary": "Validation could not be completed (API unavailable)",
        "flags": [{"agent": "all", "type": "data_gap", "message": "Validation API call failed", "severity": "medium"}],
        "conflicts": [],
        "unsupported_claims": [],
        "confidence_by_agent": {aid: 0.5 for aid in all_findings.keys()},
        "validated_facts": [],
        "recommendations_for_user": ["Verify all data points with primary sources"],
    }
    result["confidence"] = 0.5
    return result


# ---------------------------------------------------------------------------
# 9. execution_planner_agent
# ---------------------------------------------------------------------------
async def run_execution_planner_agent(job_id: str, request: str, context: dict, plan: dict) -> Dict:
    result = _base_result("execution_planner_agent")

    intermediate = context.get("intermediate_results", {})
    strategy_findings = {}
    if "strategy_agent" in intermediate:
        strategy_findings = intermediate["strategy_agent"].get("findings", {})

    strategy_text = json.dumps(strategy_findings, indent=2)[:1500] if strategy_findings else "No strategy findings available"

    prompt = f"""You are an execution planning specialist for startups.

Research request: "{request}"

Strategy findings:
{strategy_text}

Convert the strategy into 5-10 concrete, actionable tasks.

Respond ONLY with valid JSON:
{{
  "execution_plan_summary": "1-2 sentence plan overview",
  "tasks": [
    {{
      "task_id": "T1",
      "title": "Task title",
      "description": "detailed description of what to do",
      "owner": "founder|co-founder|engineer|designer|marketer|advisor|hire",
      "timeline": "Week 1|Week 2-3|Month 1|Month 2|Month 3|Q2|Q3|Q4",
      "dependencies": ["T1"],
      "success_metric": "how to know this is done",
      "resources_needed": ["resource1", "resource2"],
      "priority": "critical|high|medium|low",
      "estimated_effort": "hours or days estimate"
    }}
  ],
  "30_day_sprint": ["T1", "T2"],
  "90_day_milestones": ["milestone1", "milestone2"],
  "critical_path": ["T1", "T3", "T5"],
  "confidence": 0.7
}}"""

    text = await _call_gemini(prompt)
    if text:
        parsed = _extract_json(text)
        if parsed:
            result["findings"] = parsed
            result["confidence"] = float(parsed.get("confidence", 0.7))
            result["sources"] = [
                _ai_source("Execution plan derived from strategy", 0.7),
            ]
            return result

    result["status"] = "partial"
    result["findings"] = {
        "execution_plan_summary": "Execution plan unavailable",
        "tasks": [],
        "30_day_sprint": [],
        "90_day_milestones": [],
        "critical_path": [],
        "confidence": 0.0,
    }
    result["confidence"] = 0.0
    return result


# ---------------------------------------------------------------------------
# Dispatcher
# ---------------------------------------------------------------------------
_AGENT_MAP = {
    "research_agent": run_research_agent,
    "market_intelligence_agent": run_market_intelligence_agent,
    "competitor_intelligence_agent": run_competitor_intelligence_agent,
    "case_study_agent": run_case_study_agent,
    "financial_analyst_agent": run_financial_analyst_agent,
    "customer_discovery_agent": run_customer_discovery_agent,
    "strategy_agent": run_strategy_agent,
    "validation_agent": run_validation_agent,
    "execution_planner_agent": run_execution_planner_agent,
}


async def run_agent(agent_id: str, job_id: str, request: str, context: dict, plan: dict) -> Dict:
    """Dispatch to the correct agent executor by agent_id."""
    fn = _AGENT_MAP.get(agent_id)
    if fn is None:
        return {
            "agent_id": agent_id,
            "status": "failed",
            "findings": {},
            "sources": [],
            "confidence": 0.0,
            "timestamp": _utcnow(),
            "error": f"Unknown agent: {agent_id}",
        }
    try:
        return await fn(job_id, request, context, plan)
    except Exception as exc:
        print(f"[Executor] Agent {agent_id} raised exception: {exc}")
        return {
            "agent_id": agent_id,
            "status": "failed",
            "findings": {},
            "sources": [],
            "confidence": 0.0,
            "timestamp": _utcnow(),
            "error": str(exc),
        }
