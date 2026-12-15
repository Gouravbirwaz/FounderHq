from fastapi import APIRouter, Depends, Query, HTTPException
from typing import List, Optional, Dict, Any
from app.models.user import User
from app.auth import get_current_user, get_optional_user
from sqlalchemy.orm import Session
from app.database import get_sql_db
import re
import datetime
import os
import httpx
import json
import hashlib
import struct
from dotenv import load_dotenv,find_dotenv
from pathlib import Path

load_dotenv(find_dotenv())

router = APIRouter(prefix="/prospects", tags=["prospects"])

# Simple NLP & Rule-based Matcher
def analyze_query(query: str) -> Dict[str, Any]:
    q = query.lower()
    
    # Industries
    extracted_industries = []
    if "saas" in q or "software" in q:
        extracted_industries.append("SaaS")
    if "fintech" in q or "finance" in q or "pay" in q or "lending" in q:
        extracted_industries.append("FinTech")
    if "health" in q or "medical" in q or "clinical" in q or "bio" in q:
        extracted_industries.append("HealthTech")
    if "ecommerce" in q or "e-commerce" in q or "d2c" in q or "retail" in q:
        extracted_industries.append("E-commerce")
    if "deeptech" in q or "ai" in q or "artificial" in q or "drone" in q or "iot" in q:
        extracted_industries.append("AI & DeepTech")
        
    # Locations
    extracted_locations = []
    if "bangalore" in q or "bengaluru" in q:
        extracted_locations.append("Bangalore")
    if "mumbai" in q or "bombay" in q:
        extracted_locations.append("Mumbai")
    if "gurugram" in q or "gurgaon" in q or "delhi" in q:
        extracted_locations.append("Gurugram")
    if "chennai" in q:
        extracted_locations.append("Chennai")
    if "hyderabad" in q:
        extracted_locations.append("Hyderabad")
    if "pune" in q:
        extracted_locations.append("Pune")
    if "india" in q:
        extracted_locations.append("India")
    if "usa" in q or "san francisco" in q or "sf" in q or "us" in q:
        extracted_locations.append("USA")
        
    # Sizes
    extracted_sizes = []
    if "10-50" in q or "small" in q or "under 50" in q:
        extracted_sizes.append("10-50")
    if "50-200" in q or "mid" in q:
        extracted_sizes.append("50-200")
    if "200-500" in q or "large" in q:
        extracted_sizes.append("200-500")
        
    # Funding
    extracted_funding = []
    if "seed" in q:
        extracted_funding.append("Seed")
    if "pre-seed" in q or "pre seed" in q:
        extracted_funding.append("Pre-Seed")
    if "series a" in q:
        extracted_funding.append("Series A")
    if "series b" in q:
        extracted_funding.append("Series B")
    if "bootstrapped" in q or "profitable" in q:
        extracted_funding.append("Bootstrapped")
    elif "funding" in q or "raised" in q or "funded" in q:
        extracted_funding.extend(["Seed", "Series A", "Series B", "Pre-Seed"])
        
    # Tech Needs
    extracted_needs = []
    if "automation" in q or "automate" in q or "agent" in q:
        extracted_needs.append("AI automation")
    if "security" in q or "cyber" in q or "compliance" in q or "audit" in q:
        extracted_needs.extend(["Cybersecurity auditing", "Cloud security compliance"])
    if "gpu" in q or "compute" in q or "server" in q or "infrastructure" in q:
        extracted_needs.extend(["GPU compute", "Bioinformatics compute", "GPU server infrastructure", "Cloud storage pipeline"])
    if "marketing" in q or "sales" in q or "coaching" in q or "growth" in q:
        extracted_needs.extend(["B2B sales coaching", "B2B marketing support"])
        
    return {
        "industries": extracted_industries,
        "locations": extracted_locations,
        "sizes": extracted_sizes,
        "funding": extracted_funding,
        "needs": extracted_needs
    }





def _team_size_to_range(team_size) -> str:
    """Convert a numeric team_size to a size range string."""
    if team_size is None:
        return "10-50"
    try:
        ts = int(team_size)
    except (ValueError, TypeError):
        return "10-50"
    if ts < 10:
        return "1-10"
    elif ts < 50:
        return "10-50"
    elif ts < 200:
        return "50-200"
    elif ts < 500:
        return "200-500"
    elif ts < 1000:
        return "500-1000"
    else:
        return "1000+"


def _derive_needs(details_text: str, industry: str = "") -> list:
    """Derive a list of needs from details text and industry."""
    needs = []
    details_lower = (details_text or "").lower()
    industry_lower = (industry or "").lower()

    if "ai" in details_lower or "ml" in details_lower or "automation" in details_lower:
        needs.append("AI automation")
    if "security" in details_lower or "audit" in details_lower or "malware" in details_lower:
        needs.extend(["Cybersecurity auditing", "Cloud security compliance"])
    if "cloud" in details_lower or "infrastructure" in details_lower:
        needs.append("Cloud storage pipeline")
    if "gpu" in details_lower or "compute" in details_lower:
        needs.append("GPU compute")
    if "payment" in details_lower or "upi" in details_lower or "checkout" in details_lower:
        needs.append("Merchant acquisition partners")
    if "genomic" in details_lower or "bio" in details_lower:
        needs.append("Bioinformatics compute")
    if "drone" in details_lower or "iot" in details_lower:
        needs.append("Drone component sourcing")
    if "hospital" in details_lower or "health" in details_lower or "medical" in details_lower:
        needs.append("HIPAA cloud hosting")

    # Industry-based defaults
    if not needs:
        industry_needs_map = {
            "saas": ["AI automation", "B2B sales coaching", "Cloud storage pipeline"],
            "fintech": ["Cybersecurity auditing", "Cloud security compliance", "AI automation"],
            "healthtech": ["HIPAA cloud hosting", "Bioinformatics compute", "AI automation"],
            "e-commerce": ["Route optimization API", "Customer service automation", "AI automation"],
            "edtech": ["AI automation", "B2B marketing support", "Payment gateway integration"],
            "ai & deeptech": ["GPU compute", "Cloud storage pipeline", "AI automation"],
        }
        needs = industry_needs_map.get(industry_lower, ["AI automation", "B2B growth"])

    return needs


def lead_to_prospect(lead) -> dict:
    import json

    # If the lead has the new `industry` column populated, use direct columns
    if getattr(lead, "industry", None):
        entity_type = "organization" if (lead.company and lead.company != "Unknown Company") else "people"
        website = getattr(lead, "website_url", None) or (
            f"https://{lead.company.lower().replace(' ', '')}.com"
            if lead.company and lead.company != "Unknown Company"
            else "https://founderhq.com"
        )
        location = getattr(lead, "country", None) or "India"
        size = _team_size_to_range(getattr(lead, "team_size", None))
        funding_stage = getattr(lead, "startup_stage", None) or "Seed"
        description = lead.details or f"Lead prospect {lead.name} from {lead.company or 'Unknown Company'}."
        needs = _derive_needs(lead.details or "", lead.industry)

        decision_makers = [
            {
                "name": lead.name,
                "role": "Point of Contact",
                "email": lead.email or "",
                "linkedin": "https://linkedin.com"
            }
        ]

        return {
            "id": str(lead.id),
            "entity_type": entity_type,
            "name": lead.company if entity_type == "organization" else lead.name,
            "website": website,
            "description": description,
            "industry": lead.industry,
            "size": size,
            "location": location,
            "funding_stage": funding_stage,
            "funding_detail": "",
            "contact_email": lead.email or "hello@company.com",
            "needs": needs,
            "decision_makers": decision_makers,
        }

    # ── Backward compatibility: old leads with only `details` JSON blob ──
    # Try parsing details as JSON first
    parsed_details = {}
    if lead.details:
        try:
            if lead.details.strip().startswith("{"):
                parsed_details = json.loads(lead.details)
        except Exception:
            pass
            
    if parsed_details:
        result = parsed_details.copy()
        result["id"] = str(lead.id)
        if lead.company and lead.company != "Unknown Company":
            result["name"] = lead.company
            if result.get("decision_makers") and len(result["decision_makers"]) > 0:
                result["decision_makers"][0]["name"] = lead.name
                result["decision_makers"][0]["email"] = lead.email or ""
        else:
            result["name"] = lead.name
            
        result["contact_email"] = lead.email or ""
        result["phone"] = lead.phone
        return result
        
    # Unstructured / User-uploaded lead conversion
    p_entity = "organization" if lead.company and lead.company != "Unknown Company" else "people"
    details_str = lead.details or ""
    details_lower = details_str.lower()
    
    industry = "SaaS"
    location = "India"
    size = "10-50"
    funding_stage = "Seed"
    funding_detail = ""
    website = f"https://{lead.company.lower().replace(' ', '')}.com" if lead.company and lead.company != "Unknown Company" else "https://founderhq.com"
    description = lead.details or f"Lead prospect {lead.name} from {lead.company or 'Unknown Company'}."
    needs = ["AI automation", "B2B growth"]
    
    # Industry detection
    for ind in ["fintech", "healthtech", "edtech", "saas", "ecommerce", "deeptech", "ai", "logistics"]:
        if ind in details_lower:
            industry = ind.capitalize() if ind not in ["saas", "ecommerce"] else ("SaaS" if ind == "saas" else "E-commerce")
            break
            
    # Funding stage detection
    for fnd in ["pre-seed", "seed", "series a", "series b", "series c", "bootstrapped"]:
        if fnd in details_lower:
            funding_stage = fnd.title()
            break
            
    # Size detection
    size_match = re.search(r'\b\d+-\d+\b|\b\d+\+\b', details_str)
    if size_match:
        size = size_match.group(0)
        
    decision_makers = [
        {
            "name": lead.name,
            "role": "Point of Contact",
            "email": lead.email or "",
            "linkedin": "https://linkedin.com"
        }
    ]
    
    return {
        "id": str(lead.id),
        "entity_type": p_entity,
        "name": lead.company if p_entity == "organization" else lead.name,
        "website": website,
        "description": description,
        "industry": industry,
        "size": size,
        "location": location,
        "funding_stage": funding_stage,
        "funding_detail": funding_detail,
        "contact_email": lead.email or "hello@company.com",
        "needs": needs,
        "decision_makers": decision_makers
    }

@router.get("/discover")
async def discover_prospects(
    q: Optional[str] = "",
    search_mode: Optional[str] = "nlp", # "nlp" | "name"
    industry: Optional[str] = None,
    location: Optional[str] = None,
    size: Optional[str] = None,
    funding_stage: Optional[str] = None,
    entity_type: Optional[str] = None, # "people" | "organization" | None
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    from app.models.lead import Lead

    # Retrieve all leads in the platform
    db_leads = db.query(Lead).all()
    prospects_list = [lead_to_prospect(l) for l in db_leads]

    # Analyze natural language query
    analysis = {"industries": [], "locations": [], "sizes": [], "funding": [], "needs": []}
    if q and search_mode == "nlp":
        analysis = analyze_query(q)
    
    matched_prospects = []
    recommendation_success = False

    # Try fetching recommended matches from the recommendation microservice
    if search_mode == "nlp":
        import os
        import httpx
        RECOMMENDATION_SERVICE_URL = os.getenv("RECOMMENDATION_SERVICE_URL", "http://recommendation-service:8003")
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                if q:
                    response = await client.post(
                        f"{RECOMMENDATION_SERVICE_URL}/search-leads",
                        json={"query": q, "limit": 100}
                    )
                else:
                    response = await client.post(
                        f"{RECOMMENDATION_SERVICE_URL}/match-user-leads",
                        json={"id": str(user.id), "page": 1, "page_size": 100}
                    )
                if response.status_code == 200:
                    rec_results = response.json()
                    lead_ids = [item["id"] for item in rec_results]
                    
                    # Fetch all matching leads from DB
                    leads_from_db = db.query(Lead).filter(Lead.id.in_(lead_ids)).all()
                    leads_map = {str(l.id): l for l in leads_from_db}
                    
                    for item in rec_results:
                        lead_obj = leads_map.get(str(item["id"]))
                        if lead_obj:
                            p = lead_to_prospect(lead_obj)
                            p_entity = p.get("entity_type", "organization")
                            if entity_type and entity_type != "all" and p_entity.lower() != entity_type.lower():
                                continue
                            
                            cosine_sim = item.get("score", 0.0)
                            p["lead_score"] = round(cosine_sim * 100, 2)
                            p["match_score"] = cosine_sim
                            if q:
                                p["ai_insight"] = (
                                    f"Semantic Match! Found with a cosine similarity of {cosine_sim:.4f} "
                                    f"via the recommendation microservice. This {p['industry']} company based in {p['location']} "
                                    f"actively matches your query requirements."
                                )
                            else:
                                p["ai_insight"] = (
                                    f"Recommended for you! Matched with {cosine_sim:.2%} relevance to your profile "
                                    f"based on your interests and industry focus."
                                )
                                p["is_personalized"] = True
                            matched_prospects.append(p)
                    
                    recommendation_success = True
                    print("✅ Recommendations successfully fetched from recommendation service!")
                else:
                    print(f"⚠️ Recommendation service returned status code {response.status_code}, falling back to local matching.")
        except Exception as e:
            print(f"🔌 Recommendation service unavailable, falling back to local matching: {e}")

    if not recommendation_success:
        for p in prospects_list:
            # Filter by entity type if specified
            p_entity = p.get("entity_type", "organization")
            if entity_type and entity_type != "all" and p_entity.lower() != entity_type.lower():
                continue
                
            # Match variables
            match_score = 0
            reasons = []
            
            if q and search_mode == "name":
                if q.lower() not in p["name"].lower():
                    continue
                else:
                    match_score = 10
                    reasons.append("Direct Name Match")
            else:
                # 1. Industry match
                if analysis["industries"]:
                    if p["industry"] in analysis["industries"] or any(ind in p["industry"] for ind in analysis["industries"]):
                        match_score += 3
                        reasons.append(f"Industry: {p['industry']}")
                elif industry:
                    if p["industry"].lower() == industry.lower():
                        match_score += 3
                        
                # 2. Location match
                if analysis["locations"]:
                    if any(loc.lower() in p["location"].lower() for loc in analysis["locations"]):
                        match_score += 3
                        reasons.append(f"Location: {p['location']}")
                elif location:
                    if location.lower() in p["location"].lower():
                        match_score += 3
                        
                # 3. Size match
                if analysis["sizes"]:
                    if p["size"] in analysis["sizes"]:
                        match_score += 2
                        reasons.append(f"Team Size: {p['size']}")
                elif size:
                    if p["size"] == size:
                        match_score += 2
                        
                # 4. Funding Stage match
                if analysis["funding"]:
                    if p["funding_stage"] in analysis["funding"]:
                        match_score += 2
                        reasons.append(f"Funding: {p['funding_stage']}")
                elif funding_stage:
                    if p["funding_stage"].lower() == funding_stage.lower():
                        match_score += 2
                        
                # 5. Needs match
                need_matches = []
                if analysis["needs"]:
                    for need in p["needs"]:
                        if need in analysis["needs"]:
                            match_score += 4
                            need_matches.append(need)
                    if need_matches:
                        reasons.append(f"Needs matched: {', '.join(need_matches)}")
                    
            # Determine if we should show it
            is_query_mode = bool(q or industry or location or size or funding_stage)
            
            if not is_query_mode or match_score > 0:
                # Default match score to 0 since it is not from recommendation service
                final_lead_score = 0
                match_score = 0
                
                # Generate AI Insights dynamically
                if match_score > 0:
                    insight = (
                        f"Strong Match! {p['name']} matches your request on: {', '.join(reasons)}. "
                        f"Given their status as a {p['funding_stage']} stage {p_entity} in {p['location']}, they are highly likely "
                        f"to benefit from your solutions, particularly concerning their active need for {', '.join(p['needs'][:2])}."
                    )
                else:
                    insight = (
                        f"Recommended Prospect: This {p['industry']} {p_entity} based in {p['location']} has a team size of {p['size']}. "
                        f"Their active stage indicates potential interest in scaling operations and software tooling integrations."
                    )
                    
                matched_prospects.append({
                    "id": p["id"],
                    "entity_type": p_entity,
                    "name": p["name"],
                    "website": p["website"],
                    "description": p["description"],
                    "industry": p["industry"],
                    "size": p["size"],
                    "location": p["location"],
                    "funding_stage": p["funding_stage"],
                    "funding_detail": p["funding_detail"],
                    "contact_email": p["contact_email"],
                    "needs": p["needs"],
                    "decision_makers": p["decision_makers"],
                    "lead_score": final_lead_score,
                    "ai_insight": insight,
                    "match_score": match_score
                })
            
    if q:
        matched_prospects.sort(key=lambda x: (-x["match_score"], -x["lead_score"]))
    else:
        matched_prospects.sort(key=lambda x: -x["lead_score"])
        
    return {
        "query_extracted": {
            "industries": analysis["industries"],
            "locations": analysis["locations"],
            "sizes": analysis["sizes"],
            "funding": analysis["funding"],
            "needs": analysis["needs"]
        },
        "results": matched_prospects
    }

def get_api_key() -> Optional[str]:
    # Returns a placeholder since API key is managed by agentic-service
    return "proxied"

async def generate_ai_insight_with_gemini(prospect_data: dict, api_key: str = None, user_query: Optional[str] = None) -> str:
    """Proxy AI insight generation to agentic-service."""
    agentic_url = os.getenv("AGENTIC_SERVICE_URL", "http://localhost:8004")
    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post(
                f"{agentic_url}/api/v1/ai/lead-intelligence",
                json={
                    "prospect_data": prospect_data,
                    "user_query": user_query
                }
            )
            if resp.status_code == 200:
                return resp.json().get("insight", "")
    except Exception as e:
        print(f"[Agentic Service] Lead intelligence failed: {e}")
    
    # Fallback
    needs_str = ", ".join(prospect_data.get('needs', [])[:2])
    return (
        f"Recommended Prospect: This {prospect_data.get('industry', '')} {prospect_data.get('entity_type', '')} based in {prospect_data.get('location', '')} "
        f"has a team size of {prospect_data.get('size', '')}. Their active stage indicates potential interest in scaling operations, specifically concerning {needs_str}."
    )


# ─── Custom Uploaded Leads Endpoints ─────────────────────────────────────────
from pydantic import BaseModel, Field

class CustomLeadCreate(BaseModel):
    name: str
    phone: str
    email: Optional[str] = None
    company: Optional[str] = "Unknown Company"
    details: Optional[str] = None
    industry: Optional[str] = None
    sub_industry: Optional[str] = None
    startup_stage: Optional[str] = None
    funding_required: Optional[str] = None
    valuation: Optional[str] = None
    business_model: Optional[str] = None
    country: Optional[str] = None
    target_market: Optional[str] = None
    technology_stack: Optional[str] = None
    monthly_revenue: Optional[str] = None
    monthly_growth: Optional[str] = None
    active_users: Optional[str] = None
    problem_statement: Optional[str] = None
    solution: Optional[str] = None
    pitch_summary: Optional[str] = None
    website_url: Optional[str] = None
    pitch_deck_url: Optional[str] = None
    startup_logo_url: Optional[str] = None
    founded_year: Optional[int] = None
    team_size: Optional[int] = None

class CustomLeadsBulkUpload(BaseModel):
    leads: List[CustomLeadCreate]

@router.post("/leads", response_model=Dict[str, Any])
async def add_single_lead(
    payload: CustomLeadCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    from app.models.lead import Lead
    lead = Lead(
        user_id=str(current_user.id),
        name=payload.name,
        phone=payload.phone,
        email=payload.email,
        company=payload.company,
        details=payload.details,
        industry=payload.industry,
        sub_industry=payload.sub_industry,
        startup_stage=payload.startup_stage,
        funding_required=payload.funding_required,
        valuation=payload.valuation,
        business_model=payload.business_model,
        country=payload.country,
        target_market=payload.target_market,
        technology_stack=payload.technology_stack,
        monthly_revenue=payload.monthly_revenue,
        monthly_growth=payload.monthly_growth,
        active_users=payload.active_users,
        problem_statement=payload.problem_statement,
        solution=payload.solution,
        pitch_summary=payload.pitch_summary,
        website_url=payload.website_url,
        pitch_deck_url=payload.pitch_deck_url,
        startup_logo_url=payload.startup_logo_url,
        founded_year=payload.founded_year,
        team_size=payload.team_size)
    db.add(lead)
    db.commit()
    
    # Publish event to RabbitMQ for asynchronous embedding calculation
    try:
        from app.services.queue_publisher import publish_lead_created
        text_to_embed = " ".join(filter(None, [
            lead.name, lead.company, lead.industry, lead.sub_industry,
            lead.problem_statement, lead.solution, lead.pitch_summary, lead.details
        ]))
        publish_lead_created(str(lead.id), text_to_embed)
    except Exception as e:
        print(f"⚠️ Failed to publish lead_created event: {e}")
        
    return {"status": "success", "id": str(lead.id), "name": lead.name}

@router.post("/leads/bulk", response_model=Dict[str, Any])
async def upload_bulk_leads(
    payload: CustomLeadsBulkUpload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    from app.models.lead import Lead
    inserted_count = 0
    inserted_leads = []
    for l in payload.leads:
        lead = Lead(
            user_id=str(current_user.id),
            name=l.name,
            phone=l.phone,
            email=l.email,
            company=l.company,
            details=l.details,
            industry=l.industry,
            sub_industry=l.sub_industry,
            startup_stage=l.startup_stage,
            funding_required=l.funding_required,
            valuation=l.valuation,
            business_model=l.business_model,
            country=l.country,
            target_market=l.target_market,
            technology_stack=l.technology_stack,
            monthly_revenue=l.monthly_revenue,
            monthly_growth=l.monthly_growth,
            active_users=l.active_users,
            problem_statement=l.problem_statement,
            solution=l.solution,
            pitch_summary=l.pitch_summary,
            website_url=l.website_url,
            pitch_deck_url=l.pitch_deck_url,
            startup_logo_url=l.startup_logo_url,
            founded_year=l.founded_year,
            team_size=l.team_size,
        )
        db.add(lead)
        inserted_leads.append(lead)
        inserted_count += 1
    db.commit()
    
    # Publish events to RabbitMQ for asynchronous embedding calculation
    try:
        from app.services.queue_publisher import publish_lead_created
        for lead in inserted_leads:
            text_to_embed = " ".join(filter(None, [
                lead.name, lead.company, lead.industry, lead.sub_industry,
                lead.problem_statement, lead.solution, lead.pitch_summary, lead.details
            ]))
            publish_lead_created(str(lead.id), text_to_embed)
    except Exception as e:
        print(f"⚠️ Failed to publish bulk lead_created events: {e}")
        
    return {"status": "success", "count": inserted_count}

@router.get("/leads", response_model=List[Dict[str, Any]])
async def get_all_leads(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    from app.models.lead import Lead
    leads = db.query(Lead).filter(Lead.user_id == str(current_user.id)).order_by(Lead.created_at.desc()).all()
    return [
        {
            "id": str(l.id),
            "name": l.name,
            "phone": l.phone,
            "email": l.email,
            "company": l.company,
            "details": l.details,
            "industry": l.industry,
            "sub_industry": l.sub_industry,
            "startup_stage": l.startup_stage,
            "funding_required": l.funding_required,
            "valuation": l.valuation,
            "business_model": l.business_model,
            "country": l.country,
            "target_market": l.target_market,
            "technology_stack": l.technology_stack,
            "monthly_revenue": l.monthly_revenue,
            "monthly_growth": l.monthly_growth,
            "active_users": l.active_users,
            "problem_statement": l.problem_statement,
            "solution": l.solution,
            "pitch_summary": l.pitch_summary,
            "website_url": l.website_url,
            "pitch_deck_url": l.pitch_deck_url,
            "startup_logo_url": l.startup_logo_url,
            "founded_year": l.founded_year,
            "team_size": l.team_size,
            "created_at": l.created_at.isoformat() if l.created_at else None,
            "updated_at": l.updated_at.isoformat() if l.updated_at else None,
        } for l in leads
    ]

@router.delete("/leads", response_model=Dict[str, Any])
async def delete_all_leads(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    from app.models.lead import Lead
    deleted = db.query(Lead).filter(Lead.user_id == str(current_user.id)).delete(synchronize_session=False)
    db.commit()
    try:
        from app.services.queue_publisher import publish_lead_deleted
        publish_lead_deleted("all")
    except Exception as e:
        print(f"Failed to publish lead deletion event: {e}")
    return {"status": "success", "deleted_count": deleted}

# ─── Apollo Lead Intelligence & Pull Endpoints ──────────────────────────────
class ApolloPullRequest(BaseModel):
    query: Optional[str] = ""
    leads: List[Dict[str, Any]]

@router.get("/apollo/search", response_model=Dict[str, Any])
async def search_apollo_leads(
    q: Optional[str] = "",
    entity_type: Optional[str] = "all",
    industry: Optional[str] = None,
    location: Optional[str] = None,
    size: Optional[str] = None,
    stage: Optional[str] = None,
    limit: Optional[int] = 20,
    current_user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_sql_db)
):
    """
    Search and pull prospect leads directly from the Apollo Database based on user query and filters.
    Cross-checks with user's existing leads database to indicate which ones are already saved.
    """
    from app.services.apollo_service import ApolloService
    from app.models.lead import Lead

    leads = await ApolloService.query_apollo_leads(
        query=q or "",
        entity_type=entity_type or "all",
        industry=industry if industry != "all" else None,
        location=location if location != "all" else None,
        size=size if size != "all" else None,
        stage=stage if stage != "all" else None,
        limit=limit or 20
    )

    user_phones = set()
    user_emails = set()
    if current_user:
        user_leads = db.query(Lead).filter(Lead.user_id == str(current_user.id)).all()
        user_phones = {l.phone.replace(" ", "").replace("-", "") for l in user_leads if l.phone}
        user_emails = {l.email.lower() for l in user_leads if l.email}

    enriched = []
    for l in leads:
        sanitized_p = l["phone"].replace(" ", "").replace("-", "")
        already_saved = (sanitized_p in user_phones) or (l.get("email") and l["email"].lower() in user_emails)
        enriched.append({
            **l,
            "already_saved": already_saved
        })

    return {
        "status": "success",
        "query": q or "",
        "total": len(enriched),
        "source": "apollo_io" if os.getenv("APOLLO_API_KEY") else "apollo_db",
        "leads": enriched
    }

@router.post("/apollo/pull", response_model=Dict[str, Any])
async def pull_apollo_leads_to_db(
    payload: ApolloPullRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    """
    Pull and save selected Apollo leads directly into the user's primary database leads pool.
    """
    from app.models.lead import Lead

    existing_leads = db.query(Lead).filter(Lead.user_id == str(current_user.id)).all()
    existing_phones = {l.phone.replace(" ", "").replace("-", "") for l in existing_leads if l.phone}
    existing_emails = {l.email.lower() for l in existing_leads if l.email}

    inserted_leads = []
    skipped_count = 0

    for item in payload.leads:
        phone = item.get("phone") or "+1 415 555 0100"
        email = item.get("email")
        sanitized_p = phone.replace(" ", "").replace("-", "")

        # Deduplicate
        if sanitized_p in existing_phones or (email and email.lower() in existing_emails):
            skipped_count += 1
            continue

        raw_size = item.get("size", "10-50")
        try:
            team_size = int(re.sub(r'\D', '', str(raw_size).split("-")[0])) if re.sub(r'\D', '', str(raw_size)) else 25
        except Exception:
            team_size = 25

        lead = Lead(
            user_id=str(current_user.id),
            name=item.get("name") or "Executive Lead",
            phone=phone,
            email=email,
            company=item.get("company") or "Unknown Company",
            details=item.get("details") or f"Pulled from Apollo DB based on query: '{payload.query}'",
            industry=item.get("industry") or "Technology",
            startup_stage=item.get("stage") or "Seed",
            country=item.get("location") or "India",
            website_url=item.get("website"),
            team_size=team_size,
        )
        db.add(lead)
        inserted_leads.append(lead)
        existing_phones.add(sanitized_p)
        if email:
            existing_emails.add(email.lower())

    db.commit()

    # Trigger async queue event for vector embeddings
    try:
        from app.services.queue_publisher import publish_lead_created
        for l in inserted_leads:
            text_to_embed = " ".join(filter(None, [
                l.name, l.company, l.industry, l.details
            ]))
            publish_lead_created(str(l.id), text_to_embed)
    except Exception as e:
        print(f"⚠️ Failed to publish pulled lead events: {e}")

    return {
        "status": "success",
        "pulled_count": len(inserted_leads),
        "skipped_count": skipped_count,
        "message": f"Successfully pulled {len(inserted_leads)} leads from Apollo DB into your prospects pool."
    }

@router.delete("/leads/{lead_id}", response_model=Dict[str, Any])
async def delete_single_lead(
    lead_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    from app.models.lead import Lead
    lead = db.query(Lead).filter(Lead.id == lead_id).first()
    if not lead or lead.user_id != str(current_user.id):
        raise HTTPException(status_code=404, detail="Lead not found")
        
    db.delete(lead)
    db.commit()
    try:
        from app.services.queue_publisher import publish_lead_deleted
        publish_lead_deleted(lead_id)
    except Exception as e:
        print(f"Failed to publish lead deletion event: {e}")
    return {"status": "success", "id": lead_id}


# ─── Autonomous AI Calling & n8n/VAPI Integration Endpoints ──────────────────
import uuid as uuid_lib
import asyncio as _asyncio
from fastapi import Request as _FastAPIRequest
from fastapi.responses import StreamingResponse as _StreamingResponse
from jose import JWTError as _JWTError, jwt as _jose_jwt
from app.auth import SECRET_KEY as _SECRET_KEY, ALGORITHM as _ALGORITHM

class CallCampaignRequest(BaseModel):
    pitch: str
    objectives: str
    callDuration: Optional[int] = 600
    webhookUrl: Optional[str] = None
    leadIds: List[str]
    execution_mode: Optional[str] = "n8n_batch"  # "n8n_batch" | "n8n_telephony" | "autonomous_ai"
    agent_persona: Optional[str] = "founder_direct"  # "founder_direct" | "executive_ae" | "technical_sdr" | "investor_relations"
    voice_profile: Optional[str] = "alloy_confident"
    auto_schedule_meetings: Optional[bool] = True
    maxRetries: Optional[int] = 2
    retryDelayMinutes: Optional[int] = 30
    enableVoicemail: Optional[bool] = True
    enableFollowUpEmail: Optional[bool] = True


class CallSummaryPayload(BaseModel):
    """Payload POSTed back by n8n after batch VAPI + Gemini call analysis (supports both n8n_config & legacy schemas)."""
    callResultId: Optional[str] = None
    campaignId: Optional[str] = None
    outcome: Optional[str] = None
    callDisposition: Optional[str] = None
    meetingStart: Optional[str] = None
    is_meating_scheduled: Optional[bool] = False
    interestedInMeeting: Optional[bool] = None
    meeting_link: Optional[str] = Field(None, alias="meeting link")
    summary: Optional[List[str]] = Field(default_factory=list)
    summaryBullets: Optional[List[str]] = Field(default_factory=list)
    intrest_score: Optional[int] = None
    score: Optional[int] = None
    next_step: Optional[List[str]] = Field(default_factory=list)
    nextSteps: Optional[List[str]] = Field(default_factory=list)
    recording: Optional[str] = None
    recordingUrl: Optional[str] = None
    objection: Optional[List[str]] = Field(default_factory=list)
    objections: Optional[List[str]] = Field(default_factory=list)
    leadName: Optional[str] = None
    leadEmail: Optional[str] = None
    leadPhone: Optional[str] = None
    leadCompany: Optional[str] = None
    interestLevel: Optional[str] = None
    callId: Optional[str] = None
    callStatus: Optional[str] = None
    transcript: Optional[str] = None
    callDurationSeconds: Optional[int] = None
    bantScores: Optional[Dict[str, Any]] = None
    sentimentScore: Optional[float] = None
    sentimentLabel: Optional[str] = None
    followUpEmailSubject: Optional[str] = None
    followUpEmailBody: Optional[str] = None
    urgency: Optional[str] = None
    buyingSignals: Optional[List[str]] = Field(default_factory=list)
    wantsCallback: Optional[bool] = None
    callbackTime: Optional[str] = None
    callbackReason: Optional[str] = None
    callbackSummary: Optional[str] = None

    class Config:
        populate_by_name = True


class CallProgressPayload(BaseModel):
    callResultId: Optional[str] = None
    leadPhone: Optional[str] = None
    agent_stage: str = "dialing"
    call_status: str = "in-progress"
    note: Optional[str] = None


def _normalize_e164_phone(raw_phone: Optional[str], default_cc: str = "+91") -> str:
    """Normalize phone strings (spaces, dashes, 0-prefix, missing country code) into E.164 format."""
    raw = str(raw_phone or "").strip()
    if not raw:
        return ""
    digits = "".join(ch for ch in raw if ch.isdigit())
    if not digits:
        return raw
    if raw.startswith("+"):
        return f"+{digits}"
    if raw.startswith("00") and len(digits) > 10:
        return f"+{digits[2:]}"
    if len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if len(digits) == 10:
        cc = default_cc if default_cc.startswith("+") else f"+{default_cc}"
        return f"{cc}{digits}"
    return f"+{digits}"


def _serialize_call_result(r) -> Dict[str, Any]:
    return {
        "id": str(r.id),
        "lead_name": r.lead_name,
        "lead_phone": r.lead_phone,
        "lead_email": r.lead_email,
        "lead_company": r.lead_company,
        "call_status": r.call_status,
        "agent_stage": getattr(r, "agent_stage", r.call_status),
        "execution_mode": getattr(r, "execution_mode", "autonomous_ai"),
        "agent_persona": getattr(r, "agent_persona", "founder_direct"),
        "voice_profile": getattr(r, "voice_profile", "alloy_confident"),
        "pre_call_brief": getattr(r, "pre_call_brief", None),
        "interest_score": r.interest_score,
        "interest_level": r.interest_level,
        "bant_scores": getattr(r, "bant_scores", None),
        "sentiment_score": getattr(r, "sentiment_score", None),
        "sentiment_label": getattr(r, "sentiment_label", None),
        "duration_seconds": getattr(r, "duration_seconds", None),
        "meeting_scheduled": r.meeting_scheduled,
        "meeting_link": r.meeting_link,
        "summary_bullets": r.summary_bullets or [],
        "objections": r.objections or [],
        "next_steps": r.next_steps or [],
        "follow_up_email": getattr(r, "follow_up_email", None),
        "recording_url": r.recording_url,
        "transcript": r.transcript,
        "campaign_id": r.campaign_id,
        "pitch": getattr(r, "pitch", None),
        "objectives": getattr(r, "objectives", None),
        "notes": getattr(r, "notes", None),
        "converted_task_id": getattr(r, "converted_task_id", None),
        "created_at": r.created_at.isoformat() if r.created_at else None,
        "updated_at": r.updated_at.isoformat() if r.updated_at else None,
    }


async def _dispatch_autonomous_calling(call_result_ids: List[str], auto_schedule: bool) -> None:
    agentic_url = os.getenv("AGENTIC_SERVICE_URL", "http://localhost:8004").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            await client.post(
                f"{agentic_url}/api/v1/calling/run-campaign",
                json={"call_result_ids": call_result_ids, "auto_schedule_meetings": auto_schedule},
            )
    except Exception as exc:
        print(f"⚠️ Failed to dispatch autonomous calling campaign to agentic-service: {exc}")


async def _fetch_pre_call_brief_safe(
    lead_name: str,
    lead_company: str,
    lead_details: str,
    pitch: str,
    objectives: str,
    persona: str,
) -> Optional[Dict[str, Any]]:
    agentic_url = os.getenv("AGENTIC_SERVICE_URL", "http://localhost:8004").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(
                f"{agentic_url}/api/v1/calling/pre-call-brief",
                json={
                    "lead_name": lead_name,
                    "lead_company": lead_company,
                    "lead_details": lead_details,
                    "pitch": pitch,
                    "objectives": objectives,
                    "agent_persona": persona,
                },
            )
            if resp.status_code == 200:
                return resp.json().get("pre_call_brief")
    except Exception:
        pass
    return {
        "opening_hook": f"Hi {lead_name}, quick question on how {lead_company or 'your team'} handles {objectives[:60]}.",
        "value_prop": pitch[:220],
        "predicted_objections": [
            {"objection": "Already have a workflow", "rebuttal": "Most teams adopt our layer to eliminate manual handoffs."},
        ],
        "qualification_questions": [
            "How is your team currently managing this bottleneck?",
            "What timeline are you targeting for evaluation?",
        ],
        "target_cta": objectives,
    }


async def _dispatch_n8n_batch(
    call_result_ids: List[str],
    n8n_payload: Dict[str, Any],
    webhook_url: str,
) -> None:
    """
    1. Generate AI Pre-Call Strategy Briefs for each queued lead in parallel.
    2. Attach callResultId + openingHook + valueProp onto each n8n batch item.
    3. POST the complete batch once to n8n webhook (/webhook/cold-call-leads) so n8n splits & dials in batch.
    """
    from app.models.call_result import CallResult
    from datetime import datetime

    leads_list = n8n_payload.get("leads", [])
    sem = _asyncio.Semaphore(4)

    async def _enrich_one(item: Dict[str, Any]):
        cid = item.get("callResultId")
        async with sem:
            cr = await CallResult.get(cid) if cid else None
            if cr:
                cr.call_status = "in-progress"
                cr.agent_stage = "strategizing"
                cr.updated_at = datetime.utcnow()
                await cr.save()

            brief = await _fetch_pre_call_brief_safe(
                lead_name=item.get("leadName", "Prospect"),
                lead_company=item.get("leadCompany", ""),
                lead_details=item.pop("leadDetails", ""),
                pitch=n8n_payload.get("pitch", ""),
                objectives=n8n_payload.get("objectives", ""),
                persona=n8n_payload.get("agentPersona", "founder_direct"),
            )
            if brief:
                item["openingHook"] = brief.get("opening_hook", "")
                item["valueProp"] = brief.get("value_prop", "")
                if cr:
                    cr.pre_call_brief = brief
                    cr.updated_at = datetime.utcnow()
                    await cr.save()

    await _asyncio.gather(*[_enrich_one(it) for it in leads_list], return_exceptions=True)

    urls_to_try = [webhook_url]
    if "localhost" in webhook_url:
        urls_to_try.append(webhook_url.replace("localhost", "n8n"))
        urls_to_try.append(webhook_url.replace("localhost", "127.0.0.1"))
    elif "127.0.0.1" in webhook_url:
        urls_to_try.append(webhook_url.replace("127.0.0.1", "n8n"))
        urls_to_try.append(webhook_url.replace("127.0.0.1", "localhost"))
    n8n_env_url = os.getenv("N8N_WEBHOOK_URL")
    if n8n_env_url and n8n_env_url not in urls_to_try:
        urls_to_try.append(n8n_env_url)

    dispatched = False
    last_err = ""
    async with httpx.AsyncClient(timeout=20.0) as client:
        for target_url in urls_to_try:
            # Determine callback URL reachable by that n8n host unless explicitly configured
            env_cb = os.getenv("BACKEND_CALLBACK_URL")
            if env_cb:
                n8n_payload["callbackUrl"] = env_cb
            elif "://n8n:" in target_url:
                n8n_payload["callbackUrl"] = "http://backend:8000/api/v1/prospects/leads/summary"
            else:
                n8n_payload["callbackUrl"] = os.getenv("BACKEND_LOCAL_CALLBACK_URL", "http://host.docker.internal:8000/api/v1/prospects/leads/summary")

            try:
                resp = await client.post(target_url, json=n8n_payload)
                if 200 <= resp.status_code < 300:
                    dispatched = True
                    break
                last_err = f"n8n HTTP {resp.status_code}: {resp.text[:160]}"
            except httpx.ReadTimeout:
                # n8n accepted webhook connection and started batch execution without early Respond node
                dispatched = True
                break
            except Exception as e:
                last_err = str(e)
                print(f"⚠️ Failed to reach n8n webhook at {target_url}: {e}")

    for cid in call_result_ids:
        cr = await CallResult.get(cid)
        if not cr or cr.call_status in ("completed", "failed"):
            continue
        if dispatched:
            cr.call_status = "in-progress"
            cr.agent_stage = "n8n_batch_running"
        else:
            cr.call_status = "failed"
            cr.agent_stage = "failed"
            cr.notes = f"n8n batch dispatch failed: {last_err or 'No reachable n8n webhook URL'}. Ensure n8n is running and workflow 'cold-call-leads' is active."
        cr.updated_at = datetime.utcnow()
        await cr.save()


@router.post("/leads/call-campaign", response_model=Dict[str, Any])
async def launch_call_campaign(
    payload: CallCampaignRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    """
    Launch a batch AI calling campaign.
    Primary mode (`n8n_batch` / `n8n_telephony`): Generates Pre-Call Strategist briefs per lead
    and dispatches the batch to n8n (`/webhook/cold-call-leads`), which orchestrates VAPI calling,
    retry loops, Gemini post-call analysis, and posts structured summaries back to `/prospects/leads/summary`.
    Optional sandbox mode (`autonomous_ai`): Runs multi-agent dry-run simulation inside agentic-service.
    """
    from app.models.lead import Lead
    from app.models.call_result import CallResult

    campaign_id = str(uuid_lib.uuid4())

    leads_to_call = []
    for lead_id in payload.leadIds:
        try:
            lead = db.query(Lead).filter(Lead.id == lead_id).first()
            if lead and lead.user_id == str(current_user.id):
                leads_to_call.append(lead)
        except Exception:
            continue

    if not leads_to_call:
        raise HTTPException(status_code=400, detail="No valid leads found for campaign")

    requested_mode = (payload.execution_mode or "n8n_batch").lower()
    mode = "autonomous_ai" if requested_mode == "autonomous_ai" else "n8n_batch"

    created_records = []
    n8n_leads = []
    for lead in leads_to_call:
        call_result = CallResult(
            user_id=str(current_user.id),
            lead_name=lead.name,
            lead_phone=lead.phone,
            lead_email=lead.email,
            lead_company=lead.company,
            lead_details_snapshot=lead.details,
            call_status="queued",
            agent_stage="queued",
            execution_mode=mode,
            agent_persona=payload.agent_persona or "founder_direct",
            voice_profile=payload.voice_profile or "alloy_confident",
            campaign_id=campaign_id,
            pitch=payload.pitch,
            objectives=payload.objectives,
        )
        await call_result.insert()
        created_records.append(call_result)
        n8n_leads.append({
            "callResultId": str(call_result.id),
            "leadId": str(lead.id),
            "leadPhone": _normalize_e164_phone(lead.phone),
            "leadName": lead.name,
            "leadEmail": lead.email or "",
            "leadCompany": lead.company or "",
            "leadTitle": "",
            "leadDetails": lead.details or "",
        })

    created_ids = [str(r.id) for r in created_records]

    if mode == "autonomous_ai":
        _asyncio.create_task(_dispatch_autonomous_calling(created_ids, bool(payload.auto_schedule_meetings)))
        return {
            "status": "success",
            "execution_mode": "autonomous_ai",
            "campaign_id": campaign_id,
            "leads_queued": len(created_ids),
            "call_result_ids": created_ids,
        }

    # Primary: n8n Batch Telephony + AI Enrichment Pipeline
    default_n8n_url = os.getenv("N8N_WEBHOOK_URL", "http://localhost:5678/webhook/cold-call-leads")
    webhook_url = (payload.webhookUrl or "").strip() or default_n8n_url
    user_email = current_user.email if hasattr(current_user, "email") else ""

    n8n_payload = {
        "userEmail": user_email,
        "campaignId": campaign_id,
        "agentPersona": payload.agent_persona or "founder_direct",
        "voiceProfile": payload.voice_profile or "alloy_confident",
        "pitch": payload.pitch,
        "objectives": payload.objectives,
        "callDuration": payload.callDuration or 600,
        "maxRetries": payload.maxRetries if payload.maxRetries is not None else 2,
        "retryDelayMinutes": payload.retryDelayMinutes if payload.retryDelayMinutes is not None else 30,
        "enableVoicemail": bool(payload.enableVoicemail if payload.enableVoicemail is not None else True),
        "enableFollowUpEmail": bool(payload.enableFollowUpEmail if payload.enableFollowUpEmail is not None else True),
        "leads": n8n_leads,
    }

    _asyncio.create_task(_dispatch_n8n_batch(created_ids, n8n_payload, webhook_url))

    return {
        "status": "accepted",
        "execution_mode": "n8n_batch",
        "campaign_id": campaign_id,
        "leads_queued": len(created_ids),
        "call_result_ids": created_ids,
        "webhook_target": webhook_url,
    }


@router.post("/leads/call-progress")
async def receive_call_progress(payload: CallProgressPayload):
    """Optional callback for n8n batch nodes to push live intermediate call stages (dialing/retrying/analyzing)."""
    from app.models.call_result import CallResult
    from datetime import datetime

    cr = None
    if payload.callResultId:
        cr = await CallResult.get(payload.callResultId)
    if not cr and payload.leadPhone:
        cr = await CallResult.find_one({"lead_phone": payload.leadPhone, "call_status": {"$in": ["queued", "in-progress"]}})
    if not cr:
        return {"status": "ignored"}

    cr.agent_stage = payload.agent_stage
    cr.call_status = payload.call_status
    if payload.note:
        cr.notes = payload.note
    cr.updated_at = datetime.utcnow()
    await cr.save()
    return {"status": "updated", "id": str(cr.id)}


@router.post("/leads/summary")
async def receive_call_summary(payload: CallSummaryPayload):
    """
    Public callback endpoint (no auth) for n8n batch workflow to POST analyzed call results back.
    Matches by callResultId first, then leadPhone / leadEmail / 10-digit suffix.
    """
    from app.models.call_result import CallResult
    from datetime import datetime

    call_result = None
    if payload.callResultId:
        try:
            call_result = await CallResult.get(payload.callResultId)
        except Exception:
            call_result = None

    if not call_result and payload.leadPhone:
        call_result = await CallResult.find_one(
            {"lead_phone": payload.leadPhone, "call_status": {"$in": ["queued", "in-progress"]}}
        )
    if not call_result and payload.leadEmail:
        call_result = await CallResult.find_one(
            {"lead_email": payload.leadEmail, "call_status": {"$in": ["queued", "in-progress"]}}
        )
    if not call_result and payload.leadPhone:
        target_digits = "".join(c for c in payload.leadPhone if c.isdigit())
        target_suffix = target_digits[-10:] if len(target_digits) >= 10 else target_digits
        if target_suffix:
            candidates = await CallResult.find({"call_status": {"$in": ["queued", "in-progress"]}}).to_list()
            for cand in candidates:
                cand_digits = "".join(c for c in cand.lead_phone if c.isdigit())
                cand_suffix = cand_digits[-10:] if len(cand_digits) >= 10 else cand_digits
                if cand_suffix == target_suffix:
                    call_result = cand
                    break

    if not call_result:
        call_result = CallResult(
            user_id="unknown",
            lead_name=payload.leadName or "Unknown",
            lead_phone=payload.leadPhone or "",
            lead_email=payload.leadEmail,
            lead_company=payload.leadCompany,
            execution_mode="n8n_batch",
            call_status="completed",
        )

    score_val = payload.score if payload.score is not None else payload.intrest_score
    summary_val = list(payload.summaryBullets or payload.summary or [])
    if payload.callbackSummary and payload.callbackSummary not in summary_val:
        summary_val.insert(0, payload.callbackSummary)
    objections_val = payload.objections or payload.objection or []
    next_steps_val = list(payload.nextSteps or payload.next_step or [])
    if payload.wantsCallback:
        cb_note = f"Callback requested{f' ({payload.callbackTime})' if payload.callbackTime else ''}{f': {payload.callbackReason}' if payload.callbackReason else ''}"
        if cb_note not in next_steps_val and not any("callback" in s.lower() or "call back" in s.lower() for s in next_steps_val):
            next_steps_val.insert(0, cb_note)
        call_result.notes = cb_note
    elif payload.callbackSummary and not call_result.notes:
        call_result.notes = payload.callbackSummary
    recording_val = payload.recordingUrl or payload.recording
    meeting_flag = bool(
        payload.interestedInMeeting
        if payload.interestedInMeeting is not None
        else (payload.is_meating_scheduled or (payload.outcome or "").lower() == "booked")
    )
    meeting_link_val = payload.meeting_link or (payload.meetingStart if meeting_flag else None)

    is_failed = (
        (payload.outcome or "").lower() == "failed"
        or (payload.callDisposition or "").lower() == "failed"
        or (payload.callStatus or "").lower() == "failed"
    )
    call_result.call_status = "failed" if is_failed else "completed"
    call_result.agent_stage = "failed" if is_failed else "completed"
    call_result.interest_score = score_val
    call_result.interest_level = payload.interestLevel or (
        "High" if (score_val or 0) >= 7 else "Medium" if (score_val or 0) >= 4 else "Low" if score_val is not None else None
    )
    call_result.meeting_scheduled = meeting_flag
    call_result.meeting_link = meeting_link_val
    call_result.summary_bullets = summary_val
    call_result.objections = objections_val
    call_result.next_steps = next_steps_val
    call_result.recording_url = recording_val
    if payload.transcript:
        call_result.transcript = payload.transcript
    if payload.callDurationSeconds is not None:
        call_result.duration_seconds = payload.callDurationSeconds
    if payload.bantScores:
        call_result.bant_scores = payload.bantScores
    elif score_val is not None and not call_result.bant_scores:
        base_need = min(10, max(1, int(score_val)))
        call_result.bant_scores = {
            "budget": {"score": max(1, base_need - 1), "status": "blocked" if any("price" in o.lower() or "budget" in o.lower() for o in objections_val) else "unverified", "evidence": "Derived from call outcome"},
            "authority": {"score": base_need, "status": "qualified" if base_need >= 6 else "unverified", "evidence": "Derived from VAPI conversation"},
            "need": {"score": base_need, "status": "qualified" if base_need >= 6 else "unverified", "evidence": summary_val[0] if summary_val else "Post-call summary"},
            "timeline": {"score": base_need if meeting_flag else max(2, base_need - 2), "status": "qualified" if meeting_flag else "unverified", "evidence": f"Disposition: {payload.callDisposition or payload.outcome or 'completed'}"},
        }
    if payload.sentimentScore is not None:
        call_result.sentiment_score = payload.sentimentScore
    elif score_val is not None:
        call_result.sentiment_score = round((score_val - 5) / 5.0, 2)
    call_result.sentiment_label = payload.sentimentLabel or (
        "positive" if (score_val or 0) >= 7 else "neutral" if (score_val or 0) >= 4 else "skeptical"
    )
    if payload.followUpEmailSubject or payload.followUpEmailBody:
        call_result.follow_up_email = {
            "subject": payload.followUpEmailSubject or f"Following up — {call_result.lead_company or call_result.lead_name}",
            "body": payload.followUpEmailBody or "",
        }
    call_result.updated_at = datetime.utcnow()

    if call_result.id:
        await call_result.save()
    else:
        await call_result.insert()

    return {"status": "received", "id": str(call_result.id)}


@router.delete("/leads/call-results/clear-keep-top-5", response_model=Dict[str, Any])
async def clear_call_history_keep_top_5(
    current_user: User = Depends(get_current_user)
):
    """Delete all call results except the 5 most recent ones."""
    from app.models.call_result import CallResult

    results = await CallResult.find(
        CallResult.user_id == str(current_user.id)
    ).sort("-created_at").to_list()

    deleted_count = 0
    if len(results) > 5:
        for r in results[5:]:
            await r.delete()
            deleted_count += 1

    return {"status": "success", "deleted_count": deleted_count}


@router.get("/leads/call-results", response_model=List[Dict[str, Any]])
async def get_call_results(current_user: User = Depends(get_current_user)):
    """Return all call results for the current user, sorted by most recent."""
    from app.models.call_result import CallResult

    results = await CallResult.find(
        CallResult.user_id == str(current_user.id)
    ).sort("-created_at").to_list()

    return [_serialize_call_result(r) for r in results]


@router.get("/leads/call-results/{result_id}", response_model=Dict[str, Any])
async def get_call_result_detail(
    result_id: str,
    current_user: User = Depends(get_current_user)
):
    """Return details of a specific call result."""
    from app.models.call_result import CallResult

    r = await CallResult.get(result_id)
    if not r or r.user_id != str(current_user.id):
        raise HTTPException(status_code=404, detail="Call result not found")

    return _serialize_call_result(r)


@router.get("/leads/call-results/{result_id}/stream")
async def stream_call_result_events(
    result_id: str,
    request: _FastAPIRequest,
    token: Optional[str] = Query(default=None),
):
    """SSE stream for real-time AI calling agent stage, transcript turns, and BANT updates."""
    from app.models.call_result import CallResult

    raw_token = token
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.lower().startswith("bearer "):
        raw_token = auth_header.split(" ", 1)[1].strip()
    if not raw_token:
        raise HTTPException(status_code=401, detail="Authentication token required")

    try:
        payload = _jose_jwt.decode(raw_token, _SECRET_KEY, algorithms=[_ALGORITHM])
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="Invalid token")
    except _JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    initial = await CallResult.get(result_id)
    if not initial or initial.user_id != str(user_id):
        raise HTTPException(status_code=404, detail="Call result not found")

    async def event_gen():
        try:
            while True:
                if await request.is_disconnected():
                    return
                doc = await CallResult.get(result_id)
                if not doc:
                    yield f"data: {json.dumps({'error': 'Not found'})}\n\n"
                    break
                yield f"data: {json.dumps(_serialize_call_result(doc))}\n\n"
                if doc.call_status in ("completed", "failed"):
                    break
                await _asyncio.sleep(1.5)
        except _asyncio.CancelledError:
            return

    return _StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"},
    )


@router.post("/leads/call-results/{result_id}/generate-brief")
async def generate_call_brief_on_demand(
    result_id: str,
    current_user: User = Depends(get_current_user),
):
    """Generate or refresh the Pre-Call Strategist AI brief for a call session."""
    from app.models.call_result import CallResult

    r = await CallResult.get(result_id)
    if not r or r.user_id != str(current_user.id):
        raise HTTPException(status_code=404, detail="Call result not found")

    agentic_url = os.getenv("AGENTIC_SERVICE_URL", "http://localhost:8004").rstrip("/")
    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.post(
            f"{agentic_url}/api/v1/calling/pre-call-brief",
            json={
                "lead_name": r.lead_name,
                "lead_company": r.lead_company or "",
                "lead_details": getattr(r, "lead_details_snapshot", "") or "",
                "pitch": getattr(r, "pitch", "") or "FounderHQ autonomous outreach",
                "objectives": getattr(r, "objectives", "") or "Schedule discovery call",
                "agent_persona": getattr(r, "agent_persona", "founder_direct"),
            },
        )
        if resp.status_code != 200:
            raise HTTPException(status_code=502, detail="Agentic pre-call strategist unavailable")
        brief = resp.json().get("pre_call_brief")

    r.pre_call_brief = brief
    r.updated_at = datetime.datetime.utcnow()
    await r.save()
    return {"status": "success", "pre_call_brief": brief}


@router.post("/leads/call-results/{result_id}/create-followup-task")
async def create_followup_task_from_call(
    result_id: str,
    current_user: User = Depends(get_current_user),
):
    """Convert AI call next steps into an actionable FounderHQ Schedule task."""
    from app.models.call_result import CallResult
    from app.models.schedule import Schedule

    r = await CallResult.get(result_id)
    if not r or r.user_id != str(current_user.id):
        raise HTTPException(status_code=404, detail="Call result not found")

    next_step = (r.next_steps or ["Follow up with prospect"])[0]
    sched = Schedule(
        user_id=str(current_user.id),
        title=f"[AI Call] {r.lead_name} ({r.lead_company or 'Lead'}): {next_step}",
        time="Follow-up Sprint",
        is_completed=False,
    )
    await sched.insert()

    r.converted_task_id = str(sched.id)
    r.updated_at = datetime.datetime.utcnow()
    await r.save()
    return {"status": "success", "task_id": str(sched.id), "title": sched.title}


class UpdateNotesRequest(BaseModel):
    notes: str


@router.put("/leads/call-results/{result_id}/notes")
async def update_call_result_notes(
    result_id: str,
    payload: UpdateNotesRequest,
    current_user: User = Depends(get_current_user)
):
    """Update user notes for a specific call result."""
    from app.models.call_result import CallResult

    r = await CallResult.get(result_id)
    if not r or r.user_id != str(current_user.id):
        raise HTTPException(status_code=404, detail="Call result not found")

    r.notes = payload.notes
    r.updated_at = datetime.datetime.utcnow()
    await r.save()

    return {"status": "success", "notes": r.notes}


@router.get("/{prospect_id}")
async def get_prospect_detail(
    prospect_id: str,
    q: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    from fastapi import HTTPException
    from app.models.lead import Lead

    # Try loading from the database
    lead = db.query(Lead).filter(Lead.id == prospect_id).first()

    if not lead:
        raise HTTPException(status_code=404, detail="Prospect not found")

    p = lead_to_prospect(lead)
    p_entity = p.get("entity_type", "organization")
    base_score = 72 if len(p.get("decision_makers", [])) > 1 else 68
    final_lead_score = min(base_score, 98)
    
    return {
        "id": p["id"],
        "entity_type": p_entity,
        "name": p["name"],
        "website": p["website"],
        "description": p["description"],
        "industry": p["industry"],
        "size": p["size"],
        "location": p["location"],
        "funding_stage": p["funding_stage"],
        "funding_detail": p.get("funding_detail", ""),
        "contact_email": p["contact_email"],
        "needs": p["needs"],
        "decision_makers": p["decision_makers"],
        "lead_score": final_lead_score,
        "ai_insight": None
    }


@router.get("/{prospect_id}/ai-insight")
async def get_prospect_ai_insight(
    prospect_id: str,
    q: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    from fastapi import HTTPException
    from app.models.lead import Lead

    lead = db.query(Lead).filter(Lead.id == prospect_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Prospect not found")

    p = lead_to_prospect(lead)
    api_key = get_api_key()
    insight = await generate_ai_insight_with_gemini(p, api_key, user_query=q)
    return {"ai_insight": insight}
