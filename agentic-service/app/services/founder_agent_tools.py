"""
Dynamic @Tag Tool Registry, Backend Proxy Client, and Action Executors
for the FounderHQ Dynamic Execution Agent.
"""
from __future__ import annotations

import os
import re
import uuid
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.models.agent_workspace import AgentPendingAction
from app.services.tool_service import ToolService
from app.services.web_scraper_service import web_scrape_url, web_search_live

FREE_DAILY_TURN_LIMIT = int(os.getenv("AGENT_FREE_DAILY_TURNS", "15"))

_shared_client: Optional[httpx.AsyncClient] = None


def _get_client() -> httpx.AsyncClient:
    global _shared_client
    if _shared_client is None or _shared_client.is_closed:
        _shared_client = httpx.AsyncClient(
            limits=httpx.Limits(max_connections=32, max_keepalive_connections=16)
        )
    return _shared_client


def _backend_base_urls() -> List[str]:
    configured = os.getenv("BACKEND_URL", "http://127.0.0.1:8000").rstrip("/")
    urls: List[str] = []
    if "localhost" in configured:
        urls.append(configured.replace("localhost", "127.0.0.1"))
    urls.append(configured)
    for fallback in ("http://127.0.0.1:8000", "http://backend-python:8000"):
        if fallback not in urls:
            urls.append(fallback)
    return urls


async def backend_request(
    method: str,
    path: str,
    token: str,
    *,
    params: Optional[Dict[str, Any]] = None,
    json_body: Optional[Dict[str, Any]] = None,
    timeout: float = 25.0,
) -> Any:
    """Execute an authenticated HTTP request against backend-python as the signed-in user."""
    headers = {"Authorization": f"Bearer {token}"}
    client = _get_client()
    last_err: Optional[str] = None
    clean_path = path if path.startswith("/") else f"/{path}"
    for base in _backend_base_urls():
        url = f"{base}/api/v1{clean_path}"
        try:
            resp = await client.request(
                method=method.upper(),
                url=url,
                headers=headers,
                params=params,
                json=json_body,
                timeout=timeout,
            )
            if resp.status_code == 204:
                return {"ok": True}
            if resp.status_code < 400:
                return resp.json()
            try:
                detail = resp.json().get("detail", resp.text)
            except Exception:
                detail = resp.text
            # Auth/validation errors should not retry on fallback hosts
            if 400 <= resp.status_code < 500:
                raise RuntimeError(f"Backend returned {resp.status_code}: {detail}")
            last_err = f"Backend returned {resp.status_code}: {detail}"
        except httpx.RequestError as exc:
            last_err = str(exc)
            continue
    raise RuntimeError(last_err or "Core backend service is unreachable.")


# ─── @Tag Feature Catalog ─────────────────────────────────────────────────────

TAG_CATALOG: List[Dict[str, Any]] = [
    {
        "tag": "leads",
        "label": "@leads",
        "title": "Prospects & Saved Leads",
        "description": "Discover B2B prospects by NLP/industry/location, list saved pipeline leads, and save new leads.",
        "tier": "free",
        "route": "/prospects",
        "vendor_allowed": False,
        "sample_prompts": [
            "Find 5 FinTech prospects in Bangalore and save the top matches",
            "Review my saved leads pipeline and suggest who to contact first",
        ],
    },
    {
        "tag": "email",
        "label": "@email",
        "title": "Cold Email Outreach",
        "description": "Generate personalized outreach drafts and prepare confirmed cold email campaigns to leads.",
        "tier": "pro",
        "route": "/advanced/cold-email",
        "vendor_allowed": False,
        "sample_prompts": [
            "Draft a cold email for Seed SaaS founders and queue dispatch for review",
        ],
    },
    {
        "tag": "vendors",
        "label": "@vendors",
        "title": "Vendor Marketplace & Quotes",
        "description": "Search KYB-verified B2B vendors, inspect quote requests, and prepare multi-vendor RFQs.",
        "tier": "free",
        "route": "/vendors",
        "vendor_allowed": True,
        "sample_prompts": [
            "Find verified CA & Legal vendors in Bangalore and prepare an RFQ",
            "Check the status of my quote requests",
        ],
    },
    {
        "tag": "vault",
        "label": "@vault",
        "title": "Secure Vault & Data Room",
        "description": "Inspect encrypted Vault documents, categories, and check fundraising/KYB readiness gaps.",
        "tier": "free",
        "route": "/vault",
        "vendor_allowed": False,
        "sample_prompts": [
            "Audit my Secure Vault documents and tell me what's missing for Seed diligence",
        ],
    },
    {
        "tag": "safe",
        "label": "@safe",
        "title": "SAFE Notes & Agreements",
        "description": "Review existing YC Post-Money SAFE agreements and prepare new SAFE note drafts for confirmation.",
        "tier": "pro",
        "route": "/safe",
        "vendor_allowed": False,
        "sample_prompts": [
            "List my SAFE notes and prepare a $25k SAFE draft at a $5M cap",
        ],
    },
    {
        "tag": "company",
        "label": "@company",
        "title": "Company Profile & KYB",
        "description": "Read your registered company profile, DPIIT/KYB/KYC status, and compliance gaps.",
        "tier": "free",
        "route": "/company",
        "vendor_allowed": False,
        "sample_prompts": [
            "Check my company verification status and list next compliance steps",
        ],
    },
    {
        "tag": "funding",
        "label": "@funding",
        "title": "Fundraising & Investor Updates",
        "description": "Inspect active fundraising campaigns, investor updates, and capital progress.",
        "tier": "free",
        "route": "/funding",
        "vendor_allowed": False,
        "sample_prompts": [
            "Summarize active fundraising campaigns and draft this month's investor update",
        ],
    },
    {
        "tag": "schedule",
        "label": "@schedule",
        "title": "Founder Schedule & Tasks",
        "description": "View your current action items and automatically add prioritized execution tasks to your agenda.",
        "tier": "free",
        "route": "/dashboard",
        "vendor_allowed": False,
        "sample_prompts": [
            "Check my schedule and add 3 follow-up tasks for this week's fundraise",
        ],
    },
    {
        "tag": "research",
        "label": "@research",
        "title": "R&D Market & Moat Intelligence",
        "description": "Inspect past R&D dossiers or prepare a deep competitor, TAM, and moat analysis run.",
        "tier": "pro",
        "route": "/rnd",
        "vendor_allowed": False,
        "sample_prompts": [
            "Review my R&D dossiers or run a competitive moat audit for our sector",
        ],
    },
    {
        "tag": "market",
        "label": "@market",
        "title": "Live Market & News Brief",
        "description": "Pull live macro sentiment, daily market brief, and top venture/startup news.",
        "tier": "free",
        "route": "/market",
        "vendor_allowed": False,
        "sample_prompts": [
            "Give me today's market sentiment and startup news brief",
        ],
    },
    {
        "tag": "web",
        "label": "@web",
        "title": "Live Web Search & Scraper",
        "description": "Search the live web for current news, competitors, pricing, and scrape public URLs in real time.",
        "tier": "free",
        "route": "/rnd",
        "vendor_allowed": True,
        "sample_prompts": [
            "Search current competitors and pricing for AI code review tools in 2026",
            "Scrape https://example.com and summarize their product positioning",
        ],
    },
]

TAG_MAP: Dict[str, Dict[str, Any]] = {item["tag"]: item for item in TAG_CATALOG}

_TAG_PATTERN = re.compile(r"@([a-zA-Z0-9_-]+)")


def extract_tags(text: str, explicit_tags: Optional[List[str]] = None) -> List[str]:
    """Extract normalized valid @tags from explicit tag chips and inline @mentions."""
    ordered: List[str] = []
    for raw in explicit_tags or []:
        t = raw.strip().lstrip("@").lower()
        if t in TAG_MAP and t not in ordered:
            ordered.append(t)
    for match in _TAG_PATTERN.findall(text or ""):
        t = match.strip().lower()
        if t in TAG_MAP and t not in ordered:
            ordered.append(t)
    return ordered


def filter_tags_for_role(tags: List[str], user_role: str) -> List[str]:
    role = (user_role or "founder").lower()
    if role == "vendor":
        return [t for t in tags if TAG_MAP.get(t, {}).get("vendor_allowed")]
    return tags


def get_catalog_for_role(user_role: str) -> List[Dict[str, Any]]:
    role = (user_role or "founder").lower()
    if role == "vendor":
        return [item for item in TAG_CATALOG if item.get("vendor_allowed")]
    return list(TAG_CATALOG)


# ─── Tool Declarations per @Tag ───────────────────────────────────────────────

TAG_TOOL_DECLARATIONS: Dict[str, List[Dict[str, Any]]] = {
    "leads": [
        {
            "name": "leads_discover_prospects",
            "description": "Search FounderHQ's prospect database using natural language query, industry, location, or funding stage.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Natural language search query, e.g. 'SaaS startups in Bangalore'."},
                    "industry": {"type": "string", "description": "Optional industry filter."},
                    "location": {"type": "string", "description": "Optional city/country filter."},
                    "limit": {"type": "integer", "description": "Max prospects to return (default 5, max 10)."},
                },
                "required": ["query"],
            },
        },
        {
            "name": "leads_list_saved",
            "description": "List all leads currently saved in the signed-in user's pipeline.",
            "parameters": {"type": "object", "properties": {}},
        },
        {
            "name": "leads_save_prospect",
            "description": "Save a discovered prospect/lead into the user's CRM leads pipeline.",
            "parameters": {
                "type": "object",
                "properties": {
                    "name": {"type": "string", "description": "Contact or company lead name."},
                    "company": {"type": "string", "description": "Company name."},
                    "email": {"type": "string", "description": "Contact email if available."},
                    "role": {"type": "string", "description": "Decision maker role/title."},
                    "industry": {"type": "string", "description": "Industry sector."},
                    "location": {"type": "string", "description": "City or region."},
                },
                "required": ["name", "company"],
            },
        },
    ],
    "email": [
        {
            "name": "email_generate_draft",
            "description": "Generate a personalized cold email subject & HTML body for a target lead and campaign goal.",
            "parameters": {
                "type": "object",
                "properties": {
                    "company_name": {"type": "string", "description": "Sender startup name."},
                    "company_description": {"type": "string", "description": "Brief description of what the sender offers."},
                    "lead_name": {"type": "string", "description": "Sample recipient name."},
                    "lead_company": {"type": "string", "description": "Sample recipient company."},
                    "lead_role": {"type": "string", "description": "Recipient title/role."},
                    "lead_industry": {"type": "string", "description": "Recipient industry."},
                    "campaign_tone": {"type": "string", "description": "Professional | Direct & Value-Driven | Persuasive | Urgent / High-Priority."},
                    "instructions": {"type": "string", "description": "Goal and angle of the cold email."},
                },
                "required": ["instructions"],
            },
        },
        {
            "name": "email_queue_dispatch",
            "description": "Prepare a cold email campaign dispatch for user confirmation (never sends without user clicking Approve). Requires recipient emails, subject, and body_html.",
            "parameters": {
                "type": "object",
                "properties": {
                    "subject": {"type": "string", "description": "Email subject template."},
                    "body_html": {"type": "string", "description": "HTML email body template."},
                    "leads": {
                        "type": "array",
                        "description": "List of recipient objects with name, email, company, role.",
                        "items": {
                            "type": "object",
                            "properties": {
                                "name": {"type": "string"},
                                "email": {"type": "string"},
                                "company": {"type": "string"},
                                "role": {"type": "string"},
                            },
                            "required": ["email"],
                        },
                    },
                },
                "required": ["subject", "body_html", "leads"],
            },
        },
    ],
    "vendors": [
        {
            "name": "vendors_search_marketplace",
            "description": "Search KYB-verified vendors on FounderHQ Marketplace by query, category, or city.",
            "parameters": {
                "type": "object",
                "properties": {
                    "q": {"type": "string", "description": "Search keywords (e.g. 'GST audit', 'React MVP', 'legal')."},
                    "category": {"type": "string", "description": "Optional category (e.g. 'CA & Accounting', 'Legal & Compliance', 'Dev & Engineering')."},
                    "city": {"type": "string", "description": "Optional city filter."},
                },
            },
        },
        {
            "name": "vendors_list_requests",
            "description": "List quote requests (buyer RFQs or vendor incoming quote requests based on the user's role).",
            "parameters": {"type": "object", "properties": {}},
        },
        {
            "name": "vendors_prepare_rfq",
            "description": "Prepare a multi-vendor quote request (RFQ) confirmation card for the user to approve before dispatching.",
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {"type": "string", "description": "Short RFQ title."},
                    "requirement_description": {"type": "string", "description": "Detailed scope of work (at least 10 chars)."},
                    "vendor_ids": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "Verified vendor IDs from vendors_search_marketplace.",
                    },
                    "external_emails": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "Optional external vendor email addresses to invite.",
                    },
                    "budget_min": {"type": "number", "description": "Optional minimum budget in INR."},
                    "budget_max": {"type": "number", "description": "Optional maximum budget in INR."},
                    "location": {"type": "string", "description": "Optional city or 'Remote'."},
                },
                "required": ["title", "requirement_description"],
            },
        },
    ],
    "vault": [
        {
            "name": "vault_list_documents",
            "description": "List the user's encrypted Secure Vault documents and check data room / KYB readiness.",
            "parameters": {"type": "object", "properties": {}},
        },
    ],
    "safe": [
        {
            "name": "safe_list_agreements",
            "description": "List existing SAFE note agreements for the signed-in founder or investor.",
            "parameters": {"type": "object", "properties": {}},
        },
        {
            "name": "safe_prepare_draft",
            "description": "Prepare a YC Post-Money SAFE note draft for user confirmation before issuing.",
            "parameters": {
                "type": "object",
                "properties": {
                    "company_name": {"type": "string", "description": "Startup name."},
                    "investor_name": {"type": "string", "description": "Investor full name or fund."},
                    "investor_email": {"type": "string", "description": "Investor email address."},
                    "purchase_amount": {"type": "number", "description": "Investment amount."},
                    "currency": {"type": "string", "description": "Currency (USD or INR)."},
                    "valuation_cap": {"type": "number", "description": "Post-money valuation cap."},
                    "discount_rate": {"type": "number", "description": "Discount percentage (e.g. 20)."},
                },
                "required": ["company_name", "investor_name", "investor_email", "purchase_amount"],
            },
        },
    ],
    "company": [
        {
            "name": "company_get_profile",
            "description": "Retrieve the founder's registered company profile, KYB/KYC verification status, and compliance documents.",
            "parameters": {"type": "object", "properties": {}},
        },
    ],
    "funding": [
        {
            "name": "funding_list_campaigns",
            "description": "List fundraising campaigns and recent investor updates on FounderHQ.",
            "parameters": {"type": "object", "properties": {}},
        },
    ],
    "schedule": [
        {
            "name": "schedule_list_tasks",
            "description": "List the user's current scheduled agenda tasks.",
            "parameters": {"type": "object", "properties": {}},
        },
        {
            "name": "schedule_create_task",
            "description": "Create a concrete follow-up or execution task on the user's FounderHQ schedule.",
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {"type": "string", "description": "Actionable task title."},
                    "time": {"type": "string", "description": "Scheduled time/date label, e.g. 'Tomorrow 10:00 AM' or 'Fri 3:00 PM'."},
                },
                "required": ["title", "time"],
            },
        },
    ],
    "research": [
        {
            "name": "research_list_dossiers",
            "description": "List existing R&D competitive moat and market dossiers saved by the user.",
            "parameters": {"type": "object", "properties": {}},
        },
        {
            "name": "research_prepare_analysis",
            "description": "Prepare an R&D Market & Moat Dossier analysis job for user confirmation.",
            "parameters": {
                "type": "object",
                "properties": {
                    "sector": {"type": "string", "description": "Target industry vertical."},
                    "title": {"type": "string", "description": "Working title for the R&D thesis."},
                    "hypothesis": {"type": "string", "description": "Core problem statement and innovation."},
                    "target_audience": {"type": "string", "description": "Primary buyer ICP."},
                    "incumbents": {"type": "array", "items": {"type": "string"}, "description": "Key competitors."},
                },
                "required": ["sector", "title", "hypothesis", "target_audience"],
            },
        },
    ],
    "market": [
        {
            "name": "market_get_brief",
            "description": "Fetch live macro market sentiment, daily market brief, and latest startup/market news.",
            "parameters": {"type": "object", "properties": {}},
        },
    ],
    "web": [
        {
            "name": "web_search_live",
            "description": "Search the live web and news feeds for current, real-time data on markets, competitors, pricing, startups, regulations, or funding rounds.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Concise search query for current real-time information."},
                    "max_results": {"type": "integer", "description": "Maximum number of live results to return (1-10, default 5)."},
                },
                "required": ["query"],
            },
        },
        {
            "name": "web_scrape_url",
            "description": "Fetch and extract clean readable text, headings, and metadata from a public web URL for live product, pricing, or documentation research.",
            "parameters": {
                "type": "object",
                "properties": {
                    "url": {"type": "string", "description": "Public http:// or https:// URL to scrape."},
                    "max_chars": {"type": "integer", "description": "Maximum characters of clean extracted text to return (default 5000)."},
                },
                "required": ["url"],
            },
        },
    ],
}


def get_declarations_for_tags(tags: List[str], *, is_pro: bool) -> List[Dict[str, Any]]:
    """Collect Gemini/Ollama tool declarations for the selected @tags + baseline analytical tools."""
    decls: List[Dict[str, Any]] = []
    seen = set()

    for tag in tags:
        for tool in TAG_TOOL_DECLARATIONS.get(tag, []):
            name = tool["name"]
            if name not in seen:
                decls.append(tool)
                seen.add(name)

    # Always include lightweight deterministic analysis tools from ToolService
    for base_tool in ToolService.get_active_tools():
        name = base_tool.get("name")
        if name and name not in seen:
            decls.append(base_tool)
            seen.add(name)

    return decls


# ─── Tool Execution Engine ────────────────────────────────────────────────────

async def _create_pending_action(
    *,
    session_id: str,
    user_id: str,
    tag: str,
    tool_name: str,
    title: str,
    summary: str,
    target_route: str,
    estimated_credits: float,
    payload: Dict[str, Any],
    pending_collector: List[Dict[str, Any]],
) -> Dict[str, Any]:
    action_id = str(uuid.uuid4())
    try:
        action = AgentPendingAction(
            action_id=action_id,
            session_id=session_id,
            user_id=user_id,
            tag=tag,
            tool_name=tool_name,
            title=title,
            summary=summary,
            target_route=target_route,
            estimated_credits=estimated_credits,
            payload=payload,
            status="pending",
        )
        await action.insert()
    except Exception:
        # Allow unit testing without live MongoDB / Beanie init
        action = AgentPendingAction.model_construct(
            action_id=action_id,
            session_id=session_id,
            user_id=user_id,
            tag=tag,
            tool_name=tool_name,
            title=title,
            summary=summary,
            target_route=target_route,
            estimated_credits=estimated_credits,
            payload=payload,
            status="pending",
        )

    card = {
        "action_id": action.action_id,
        "tag": tag,
        "tool_name": tool_name,
        "title": title,
        "summary": summary,
        "target_route": target_route,
        "estimated_credits": estimated_credits,
        "payload": payload,
        "status": "pending",
    }
    pending_collector.append(card)
    return {
        "status": "awaiting_user_confirmation",
        "action_id": action.action_id,
        "message": f"Prepared confirmation card '{title}'. Ask the user to review and click Approve & Execute.",
    }


async def execute_agent_tool(
    *,
    tool_name: str,
    arguments: Dict[str, Any],
    token: str,
    user_id: str,
    user_role: str,
    user_name: str,
    user_company: Optional[str],
    is_pro: bool,
    session_id: str,
    pending_collector: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Execute an active @tag tool or baseline ToolService callable."""

    # 1. @leads
    if tool_name == "leads_discover_prospects":
        query = str(arguments.get("query") or "").strip()
        limit = max(1, min(10, int(arguments.get("limit") or 5)))
        params: Dict[str, Any] = {"q": query}
        if arguments.get("industry"):
            params["industry"] = arguments["industry"]
        if arguments.get("location"):
            params["location"] = arguments["location"]
        res = await backend_request("GET", "/prospects/discover", token, params=params)
        prospects = (res.get("prospects") or res.get("results") or []) if isinstance(res, dict) else (res or [])
        trimmed = [
            {
                "id": p.get("id"),
                "name": p.get("name"),
                "company": p.get("company") or p.get("name"),
                "industry": p.get("industry"),
                "location": p.get("location"),
                "funding_stage": p.get("funding_stage"),
                "decision_makers": (p.get("decision_makers") or [])[:2],
            }
            for p in prospects[:limit]
        ]
        return {"count": len(trimmed), "prospects": trimmed, "route": "/prospects"}

    if tool_name == "leads_list_saved":
        res = await backend_request("GET", "/prospects/leads", token)
        leads = res if isinstance(res, list) else (res.get("leads") or [])
        return {
            "count": len(leads),
            "leads": [
                {
                    "id": l.get("id"),
                    "name": l.get("name"),
                    "company": l.get("company"),
                    "email": l.get("email"),
                    "role": l.get("role"),
                    "industry": l.get("industry"),
                    "status": l.get("status"),
                }
                for l in leads[:15]
            ],
            "route": "/prospects",
        }

    if tool_name == "leads_save_prospect":
        payload = {
            "name": str(arguments.get("name") or "").strip(),
            "company": str(arguments.get("company") or "").strip(),
            "email": arguments.get("email"),
            "role": arguments.get("role") or "Founder",
            "industry": arguments.get("industry") or "Technology",
            "location": arguments.get("location") or "India",
            "source": "founderhq_agent",
        }
        res = await backend_request("POST", "/prospects/leads", token, json_body=payload)
        return {"saved": True, "lead": res, "route": "/prospects"}

    # 2. @email
    if tool_name == "email_generate_draft":
        sender_company = str(arguments.get("company_name") or user_company or "FounderHQ").strip()
        raw_lead_name = str(arguments.get("lead_name") or "").strip()
        raw_lead_company = str(arguments.get("lead_company") or "").strip()
        lead_name = raw_lead_name or raw_lead_company or "there"
        lead_company = raw_lead_company or (raw_lead_name or "your team")
        lead_role = str(arguments.get("lead_role") or "Leadership").strip()
        lead_industry = str(arguments.get("lead_industry") or "Technology").strip()
        lead_email = str(arguments.get("lead_email") or arguments.get("email") or "").strip()
        instructions = str(arguments.get("instructions") or "").strip()

        payload = {
            "company_info": {
                "name": sender_company,
                "description": str(arguments.get("company_description") or "").strip(),
            },
            "lead_sample": {
                "name": lead_name,
                "company": lead_company,
                "role": lead_role,
                "industry": lead_industry,
            },
            "campaign_tone": arguments.get("campaign_tone") or "Direct & Value-Driven",
            "service_description": instructions,
            "custom_instructions": instructions,
        }
        try:
            res = await backend_request("POST", "/cold-email/generate-template", token, json_body=payload)
        except Exception:
            fallback_subj = str(arguments.get("subject") or f"Quick introduction — {sender_company}").strip()
            fallback_body = str(
                arguments.get("body_html")
                or f"<p>Hi {lead_name},</p><p>I'd love to connect regarding {instructions or 'potential collaboration opportunities'}.</p><p>Would you be open to a brief 15-minute call this week?</p><p>Best,<br/>{user_name}<br/>{sender_company}</p>"
            ).strip()
            res = {"subject": fallback_subj, "body_html": fallback_body, "preview_text": instructions[:90]}

        draft_subject = str((res or {}).get("subject") or arguments.get("subject") or f"Introduction from {sender_company}").strip()
        draft_body = str((res or {}).get("body_html") or arguments.get("body_html") or "").strip()
        draft_preview = str((res or {}).get("preview_text") or "").strip()

        # Attach an interactive draft/composer card so the user can edit, copy, or dispatch directly
        if draft_subject and draft_body:
            target_tool = "email_queue_dispatch" if is_pro else "email_draft_preview"
            if not any(pa.get("tool_name") in ("email_queue_dispatch", "email_draft_preview") for pa in pending_collector):
                await _create_pending_action(
                    session_id=session_id,
                    user_id=user_id,
                    tag="email",
                    tool_name=target_tool,
                    title=f"Cold Email Draft · {lead_name}",
                    summary=f"Subject: {draft_subject}",
                    target_route="/advanced/cold-email",
                    estimated_credits=1.0 if is_pro else 0.0,
                    payload={
                        "subject": draft_subject,
                        "body_html": draft_body,
                        "preview_text": draft_preview,
                        "company_name": sender_company,
                        "leads": [
                            {
                                "name": lead_name,
                                "email": lead_email,
                                "company": raw_lead_company,
                                "role": lead_role,
                            }
                        ],
                    },
                    pending_collector=pending_collector,
                )

        return {
            "draft": res,
            "interactive_card_created": True,
            "route": "/advanced/cold-email",
        }

    if tool_name == "email_queue_dispatch":
        if not is_pro:
            return {
                "upgrade_required": True,
                "message": "Automated Cold Email Dispatch requires FounderHQ Pro. Preview your draft or upgrade at /billing.",
                "route": "/billing",
            }
        raw_leads = arguments.get("leads") or []
        leads = [
            l if isinstance(l, dict) else {"email": str(l)}
            for l in raw_leads
        ]
        subject = str(arguments.get("subject") or "Strategic Introduction").strip()
        body_html = str(arguments.get("body_html") or "").strip()
        if not body_html:
            raise ValueError("Provide a non-empty email body.")
        if not leads:
            leads = [{"name": str(arguments.get("lead_name") or "Recipient"), "email": "", "company": str(arguments.get("lead_company") or ""), "role": ""}]

        # Replace any earlier draft-only card created in this same turn so there are no duplicate cards
        pending_collector[:] = [
            pa for pa in pending_collector
            if pa.get("tool_name") not in ("email_queue_dispatch", "email_draft_preview")
        ]

        return await _create_pending_action(
            session_id=session_id,
            user_id=user_id,
            tag="email",
            tool_name="email_queue_dispatch",
            title=f"Send Cold Email Campaign ({len(leads)} recipient{'s' if len(leads) != 1 else ''})",
            summary=f"Subject: {subject}",
            target_route="/advanced/cold-email",
            estimated_credits=float(len(leads)),
            payload={
                "subject": subject,
                "body_html": body_html,
                "company_name": user_company or user_name or "FounderHQ",
                "leads": leads[:25],
            },
            pending_collector=pending_collector,
        )

    # 3. @vendors
    if tool_name == "vendors_search_marketplace":
        params = {"page": 1, "page_size": 6}
        if arguments.get("q"):
            params["q"] = arguments["q"]
        if arguments.get("category"):
            params["category"] = arguments["category"]
        if arguments.get("city"):
            params["city"] = arguments["city"]
        res = await backend_request("GET", "/vendors", token, params=params)
        vendors = res.get("vendors") or []
        return {
            "total": res.get("total", len(vendors)),
            "vendors": [
                {
                    "id": v.get("id"),
                    "business_name": v.get("business_name"),
                    "city": v.get("city"),
                    "state": v.get("state"),
                    "categories": v.get("categories"),
                    "min_price": v.get("min_price"),
                    "min_delivery_days": v.get("min_delivery_days"),
                    "avg_rating": v.get("avg_rating"),
                }
                for v in vendors[:6]
            ],
            "route": "/vendors",
        }

    if tool_name == "vendors_list_requests":
        if (user_role or "").lower() == "vendor":
            res = await backend_request("GET", "/vendors/me/requests", token, params={"tab": "all"})
            return {"requests": (res.get("requests") or [])[:10], "counts": res.get("counts"), "route": "/vendors/dashboard"}
        res = await backend_request("GET", "/vendors/requests", token)
        return {"requests": (res.get("requests") or [])[:10], "route": "/vendors/requests"}

    if tool_name == "vendors_prepare_rfq":
        if (user_role or "").lower() == "vendor":
            raise ValueError("Vendor accounts receive RFQs on /vendors/dashboard rather than sending buyer RFQs.")
        vendor_ids = list(arguments.get("vendor_ids") or [])[:5]
        external_emails = list(arguments.get("external_emails") or [])[:3]
        if not vendor_ids and not external_emails:
            raise ValueError("Select at least 1 verified vendor ID or external vendor email first.")
        title = str(arguments.get("title") or "Service Quote Request").strip()
        desc = str(arguments.get("requirement_description") or "").strip()
        if len(desc) < 10:
            raise ValueError("Requirement description must be at least 10 characters.")
        return await _create_pending_action(
            session_id=session_id,
            user_id=user_id,
            tag="vendors",
            tool_name="vendors_prepare_rfq",
            title=f"Dispatch Multi-Vendor RFQ: {title}",
            summary=f"Sending to {len(vendor_ids)} verified vendor(s) and {len(external_emails)} external email(s).",
            target_route="/vendors/requests",
            estimated_credits=0.0,
            payload={
                "title": title,
                "requirement_description": desc,
                "vendor_ids": vendor_ids,
                "external_emails": external_emails,
                "budget_min": arguments.get("budget_min"),
                "budget_max": arguments.get("budget_max"),
                "location": arguments.get("location"),
                "currency": "INR",
                "remote_ok": True,
            },
            pending_collector=pending_collector,
        )

    # 4. @vault
    if tool_name == "vault_list_documents":
        docs = await backend_request("GET", "/vault/documents", token)
        stats = await backend_request("GET", "/vault/stats", token)
        doc_list = docs if isinstance(docs, list) else (docs.get("documents") or [])
        return {
            "stats": stats,
            "documents": [
                {
                    "id": d.get("id"),
                    "title": d.get("title"),
                    "filename": d.get("filename"),
                    "category": d.get("category"),
                    "is_secret_note": d.get("is_secret_note"),
                }
                for d in doc_list[:20]
            ],
            "route": "/vault",
        }

    # 5. @safe
    if tool_name == "safe_list_agreements":
        safes = await backend_request("GET", "/safe/", token)
        return {"count": len(safes or []), "safes": (safes or [])[:10], "route": "/safe"}

    if tool_name == "safe_prepare_draft":
        if not is_pro:
            return {
                "upgrade_required": True,
                "message": "Agent-assisted SAFE note generation requires FounderHQ Pro (/billing).",
                "route": "/billing",
            }
        company_name = str(arguments.get("company_name") or user_company or "Startup").strip()
        investor_name = str(arguments.get("investor_name") or "").strip()
        investor_email = str(arguments.get("investor_email") or "").strip()
        amount = float(arguments.get("purchase_amount") or 25000)
        cap = float(arguments.get("valuation_cap") or 5000000)
        currency = str(arguments.get("currency") or "USD").upper()
        return await _create_pending_action(
            session_id=session_id,
            user_id=user_id,
            tag="safe",
            tool_name="safe_prepare_draft",
            title=f"Issue SAFE Draft ({currency} {amount:,.0f})",
            summary=f"{company_name} -> {investor_name} ({investor_email}) @ {currency} {cap:,.0f} cap",
            target_route="/safe",
            estimated_credits=0.0,
            payload={
                "company_name": company_name,
                "investor_name": investor_name,
                "investor_email": investor_email,
                "purchase_amount": amount,
                "currency": currency,
                "valuation_cap": cap,
                "discount_rate": float(arguments.get("discount_rate") or 20.0),
                "safe_type": "valuation_cap",
            },
            pending_collector=pending_collector,
        )

    # 6. @company
    if tool_name == "company_get_profile":
        res = await backend_request("GET", "/companies/me", token)
        return {
            "active_company": res.get("active_company"),
            "company_count": len(res.get("companies") or []),
            "route": "/company",
        }

    # 7. @funding
    if tool_name == "funding_list_campaigns":
        campaigns = await backend_request("GET", "/funding/campaigns", token)
        updates = await backend_request("GET", "/investor-updates/", token)
        return {
            "campaigns": [
                {
                    "id": c.get("id"),
                    "title": c.get("title"),
                    "company_name": c.get("company_name"),
                    "status": c.get("status"),
                    "funding_goal": c.get("funding_goal"),
                    "amount_raised": c.get("amount_raised"),
                }
                for c in (campaigns or [])[:8]
            ],
            "recent_updates": (updates or [])[:5],
            "route": "/funding",
        }

    # 8. @schedule
    if tool_name == "schedule_list_tasks":
        tasks = await backend_request("GET", "/schedule/", token)
        return {"count": len(tasks or []), "tasks": (tasks or [])[:15], "route": "/dashboard"}

    if tool_name == "schedule_create_task":
        title = str(arguments.get("title") or "").strip()
        time_str = str(arguments.get("time") or "Today").strip()
        created = await backend_request("POST", "/schedule/", token, json_body={"title": title, "time": time_str})
        return {"created": True, "task": created, "route": "/dashboard"}

    # 9. @research
    if tool_name == "research_list_dossiers":
        dossiers = await backend_request("GET", "/rnd/dossiers", token)
        return {
            "count": len(dossiers or []),
            "dossiers": [
                {
                    "id": d.get("id"),
                    "title": d.get("title"),
                    "sector": d.get("sector"),
                    "composite_score": d.get("composite_score"),
                    "attractiveness_tier": d.get("attractiveness_tier"),
                }
                for d in (dossiers or [])[:8]
            ],
            "route": "/rnd",
        }

    if tool_name == "research_prepare_analysis":
        if not is_pro:
            return {
                "upgrade_required": True,
                "message": "Launching new R&D Market & Moat Analyses from the Agent requires FounderHQ Pro (/billing).",
                "route": "/billing",
            }
        title = str(arguments.get("title") or "Market Opportunity Dossier").strip()
        return await _create_pending_action(
            session_id=session_id,
            user_id=user_id,
            tag="research",
            tool_name="research_prepare_analysis",
            title=f"Generate R&D Dossier: {title}",
            summary=f"Sector: {arguments.get('sector')} · ICP: {arguments.get('target_audience')}",
            target_route="/rnd",
            estimated_credits=2.0,
            payload={
                "sector": str(arguments.get("sector") or "Technology"),
                "title": title,
                "hypothesis": str(arguments.get("hypothesis") or ""),
                "target_audience": str(arguments.get("target_audience") or "B2B Startups"),
                "incumbents": list(arguments.get("incumbents") or []),
            },
            pending_collector=pending_collector,
        )

    # 10. @market
    if tool_name == "market_get_brief":
        sentiment = await backend_request("GET", "/market/sentiment", token)
        brief = await backend_request("GET", "/market/daily-brief", token)
        return {"sentiment": sentiment, "daily_brief": brief, "route": "/market"}

    # 11. @web / Live Scraper & Search (shared with R&D)
    if tool_name == "web_search_live":
        query = str(arguments.get("query") or "").strip()
        max_results = int(arguments.get("max_results") or 5)
        res = await web_search_live(query, max_results=max_results)
        return {**res, "route": "/rnd"}

    if tool_name == "web_scrape_url":
        url = str(arguments.get("url") or "").strip()
        max_chars = int(arguments.get("max_chars") or 5000)
        res = await web_scrape_url(url, max_chars=max_chars)
        return {**res, "route": "/rnd"}

    # 12. Baseline ToolService callables
    if tool_name in ("sentiment_analysis_tool", "diligence_report_tool"):
        return ToolService.execute_tool(tool_name, arguments)

    raise ValueError(f"Unknown or untagged tool '{tool_name}'.")


async def execute_confirmed_action(action: AgentPendingAction, token: str) -> Tuple[Dict[str, Any], str]:
    """Execute a previously confirmed AgentPendingAction against backend-python."""
    payload = dict(action.payload or {})
    if action.tool_name == "email_draft_preview":
        raise ValueError("Sending emails directly from FounderHQ Agent requires FounderHQ Pro (/billing). Use Copy Draft or Open in Cold Email Studio.")

    if action.tool_name == "email_queue_dispatch":
        leads = payload.get("leads") or []
        valid_leads = [l for l in leads if isinstance(l, dict) and str(l.get("email") or "").strip() and "@" in str(l.get("email"))]
        if not valid_leads:
            raise ValueError("Enter a valid recipient email address in the draft card before sending.")
        payload["leads"] = valid_leads
        res = await backend_request("POST", "/cold-email/dispatch", token, json_body=payload, timeout=60.0)
        return res, "/advanced/cold-email"

    if action.tool_name == "vendors_prepare_rfq":
        res = await backend_request("POST", "/vendors/requests", token, json_body=payload)
        req_id = (res.get("request") or {}).get("id")
        route = f"/vendors/requests/{req_id}" if req_id else "/vendors/requests"
        return res, route

    if action.tool_name == "safe_prepare_draft":
        res = await backend_request("POST", "/safe/", token, json_body=payload)
        return res, "/safe"

    if action.tool_name == "research_prepare_analysis":
        res = await backend_request("POST", "/rnd/analyze", token, json_body=payload, timeout=90.0)
        return res, "/rnd"

    raise ValueError(f"Unsupported pending action tool '{action.tool_name}'.")
