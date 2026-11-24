import os
import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from typing import Dict, Any, Optional

router = APIRouter(prefix="/cold-email", tags=["cold-email"])
bearer_scheme = HTTPBearer(auto_error=False)

AGENTIC_SERVICE_URL = os.getenv("AGENTIC_SERVICE_URL", "http://agentic-service:8004")

def generate_fallback_email(company_info: dict, lead: dict, tone: str, instructions: str, campaign_type: str = "") -> dict:
    company_name = company_info.get("name") or "Our Enterprise"
    company_desc = company_info.get("description") or ""
    website = company_info.get("website") or ""
    sender_email = company_info.get("senderEmail") or ""
    lead_name = lead.get("name") or "there"
    lead_company = lead.get("company") or "your company"
    lead_role = lead.get("role") or "Leadership"
    lead_industry = lead.get("industry") or "Technology"

    # Tone modifier phrasing
    if tone == "Direct & Value-Driven":
        tone_phrase = "Reaching out directly with a focus on immediate, high-leverage outcomes."
    elif tone == "Urgent / High-Priority":
        tone_phrase = "Given time-sensitive expansion cycles this quarter, timely coordination is critical."
    elif tone == "Persuasive":
        tone_phrase = f"Top-performing founders and operators in {lead_industry} are adopting this approach to accelerate trajectory."
    else:
        tone_phrase = f"I am reaching out following a review of {lead_company}'s initiatives in {lead_industry}."

    # Determine angle from campaign_type or instructions
    if "fundrais" in campaign_type.lower() or "invest" in instructions.lower():
        subject = f"Intro & Briefing: {company_name} | Strategic Allocation"
        hook = f"I am contacting you in your capacity as an active leader and investor in {lead_industry}."
        value = instructions if instructions else f"We are scaling {company_name} — {company_desc or 'an institutional-grade venture platform built for accelerated market capture'}. We are finalizing our strategic allocation cohort."
        cta = "Would you be open to a 10-minute introductory call next week to review our traction and materials?"
    elif "partner" in campaign_type.lower() or "strategic" in instructions.lower():
        subject = f"Strategic Alignment: {company_name} & {lead_company}"
        hook = f"I follow {lead_company}'s positioning closely in {lead_industry} and see direct strategic complementarity with {company_name}."
        value = instructions if instructions else f"{company_desc or f'We provide specialized infrastructure built specifically for leading enterprises in {lead_industry}.'}"
        cta = f"Given your oversight as {lead_role}, do you have 10 minutes on Thursday or Friday to explore potential synergies?"
    elif "demo" in campaign_type.lower() or "product" in campaign_type.lower() or "saas" in instructions.lower():
        subject = f"Solving operational bottlenecks for {lead_company}"
        hook = f"{tone_phrase} Specifically looking at how your team handles core execution in {lead_industry}."
        value = instructions if instructions else (company_desc or f"We help leadership teams like yours automate complex workflows and eliminate operational overhead.")
        cta = "Could we schedule a concise 10-minute product demonstration next week to share relevant benchmarks from your peers?"
    else:
        subject = f"Inquiry: Strategic alignment between {lead_company} & {company_name}"
        hook = f"{tone_phrase} Given your leadership role as {lead_role} at {lead_company}, I wanted to share our work at {company_name}."
        value = instructions if instructions else (company_desc or f"We provide specialized infrastructure designed to accelerate operational execution and strategic visibility.")
        cta = "Please let me know if Thursday or Friday afternoon accommodates a brief 10-minute briefing."

    body_html = f"""
        <p style="margin-bottom: 16px;">Dear {lead_name},</p>
        <p style="margin-bottom: 16px;">{hook}</p>
        <p style="margin-bottom: 16px;">{value}</p>
        <p style="margin-bottom: 24px;">{cta}</p>
        <p style="margin-bottom: 4px; font-weight: 600;">Sincerely,</p>
        <p style="margin: 0; color: #64748b;">
            {sender_email or "Founder / Outbound Leadership"}<br/>
            <strong>{company_name}</strong> {f'· <a href="{website}" style="color: #6366f1; text-decoration: none;">{website}</a>' if website else ''}
        </p>
    """

    return {
        "subject": subject,
        "body_html": body_html,
        "preview_text": f"Outreach from {company_name} to {lead_company}",
        "cta_label": "Schedule Briefing",
        "cta_url": website or "#"
    }

@router.post("/generate-template")
async def generate_template(request: Request, credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme)):
    body = await request.json()
    company_info = body.get("company_info") or {}
    lead_sample = body.get("lead_sample") or {}
    campaign_tone = body.get("campaign_tone") or "Professional"
    service_description = body.get("service_description") or ""
    custom_instructions = body.get("custom_instructions") or service_description
    campaign_type = body.get("campaign_type") or ""

    # Attempt to call Agentic Service first if accessible
    headers = {}
    if credentials and credentials.credentials:
        headers["Authorization"] = f"Bearer {credentials.credentials}"

    target_urls = [AGENTIC_SERVICE_URL.rstrip("/")]
    if "agentic-service" in AGENTIC_SERVICE_URL:
        target_urls.append("http://127.0.0.1:8004")

    combined_desc = f"{service_description}\n\nFounder Custom Instructions & Objective: {custom_instructions}".strip()

    payload = {
        "company_info": company_info,
        "lead_sample": lead_sample,
        "campaign_tone": campaign_tone,
        "service_description": combined_desc
    }

    for target_url in target_urls:
        if "localhost" in target_url:
            target_url = target_url.replace("localhost", "127.0.0.1")
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(
                    f"{target_url}/api/v1/cold-email/generate-template",
                    json=payload,
                    headers=headers
                )
                if resp.status_code == 200:
                    data = resp.json()
                    if isinstance(data, dict) and "subject" in data and "body_html" in data:
                        return data
        except Exception:
            continue

    # Intelligent fallback generation honoring the entrepreneur's instructions and customization
    return generate_fallback_email(
        company_info=company_info,
        lead=lead_sample,
        tone=campaign_tone,
        instructions=custom_instructions or service_description,
        campaign_type=campaign_type
    )

@router.post("/dispatch")
async def dispatch_cold_emails(request: Request, credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme)):
    """
    Sends personalized cold emails with full multi-file attachment support to pipeline leads.
    """
    body = await request.json()
    leads = body.get("leads") or []
    subject_template = body.get("subject") or "Strategic Alignment & Briefing"
    body_template = body.get("body_html") or ""
    sender_email = body.get("sender_email")
    company_name = body.get("company_name") or "FounderHQ"
    attachments = body.get("attachments") or []

    if not leads:
        raise HTTPException(status_code=400, detail="No leads provided for campaign dispatch.")
    if not body_template:
        raise HTTPException(status_code=400, detail="Email body is empty.")

    from app.services.email_service import send_direct_smtp

    sent_count = 0
    failed_count = 0
    results = []

    print(f"\n🚀 [COLD EMAIL DISPATCH] Starting campaign to {len(leads)} lead(s) with {len(attachments)} attachment(s)...")

    for lead in leads:
        recipient = lead.get("email")
        if not recipient:
            continue
        lead_name = lead.get("name") or "there"
        lead_company = lead.get("company") or "your company"
        lead_role = lead.get("role") or "Leadership"

        personalized_subject = subject_template.replace("{{lead_name}}", lead_name)\
            .replace("{{company_name}}", company_name)\
            .replace("{{lead_company}}", lead_company)\
            .replace("{{lead_role}}", lead_role)

        personalized_body = body_template.replace("{{lead_name}}", lead_name)\
            .replace("{{company_name}}", company_name)\
            .replace("{{lead_company}}", lead_company)\
            .replace("{{lead_role}}", lead_role)

        try:
            ok = send_direct_smtp(
                recipient=recipient,
                subject=personalized_subject,
                html_content=personalized_body,
                attachments=attachments
            )
            if ok:
                sent_count += 1
                results.append({"email": recipient, "status": "sent"})
            else:
                failed_count += 1
                results.append({"email": recipient, "status": "failed", "error": "SMTP delivery failed"})
        except Exception as ex:
            print(f"❌ Error sending cold email to {recipient}: {ex}")
            failed_count += 1
            results.append({"email": recipient, "status": "failed", "error": str(ex)})

    return {
        "success": sent_count > 0,
        "total": len(leads),
        "sent": sent_count,
        "failed": failed_count,
        "results": results
    }
