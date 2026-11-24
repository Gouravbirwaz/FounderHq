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


# ─── n8n VAPI Cold-Calling Integration Endpoints ─────────────────────────────
import uuid as uuid_lib

class CallCampaignRequest(BaseModel):
    pitch: str
    objectives: str
    callDuration: Optional[int] = 600
    webhookUrl: str
    leadIds: List[str]

class CallSummaryPayload(BaseModel):
    """Payload POSTed back by n8n after call analysis."""
    is_meating_scheduled: Optional[bool] = False
    meeting_link: Optional[str] = Field(None, alias="meeting link")
    summary: Optional[List[str]] = Field(default_factory=list)
    intrest_score: Optional[int] = None
    next_step: Optional[List[str]] = Field(default_factory=list)
    recording: Optional[str] = None
    objection: Optional[List[str]] = Field(default_factory=list)
    # Additional fields the n8n workflow may send
    leadName: Optional[str] = None
    leadEmail: Optional[str] = None
    leadPhone: Optional[str] = None
    interestLevel: Optional[str] = None
    callId: Optional[str] = None
    transcript: Optional[str] = None

    class Config:
        populate_by_name = True

@router.post("/leads/call-campaign", response_model=Dict[str, Any])
async def launch_call_campaign(
    payload: CallCampaignRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_sql_db)
):
    """Trigger n8n cold-calling workflow and create CallResult records for tracking."""
    from app.models.lead import Lead
    from app.models.call_result import CallResult

    campaign_id = str(uuid_lib.uuid4())

    # Fetch leads from the database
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

    # Build n8n webhook payload
    user_email = current_user.email if hasattr(current_user, 'email') else ""
    n8n_leads = []
    for lead in leads_to_call:
        n8n_leads.append({
            "leadPhone": lead.phone,
            "leadName": lead.name,
            "leadEmail": lead.email or ""
        })

        # Create a CallResult record for each lead
        call_result = CallResult(
            user_id=str(current_user.id),
            lead_name=lead.name,
            lead_phone=lead.phone,
            lead_email=lead.email,
            lead_company=lead.company,
            call_status="queued",
            campaign_id=campaign_id,
            pitch=payload.pitch,
            objectives=payload.objectives
        )
        await call_result.insert()

    n8n_payload = {
        "userEmail": user_email,
        "pitch": payload.pitch,
        "objectives": payload.objectives,
        "callDuration": payload.callDuration,
        "leads": n8n_leads
    }

    # Trigger n8n webhook with smart network fallback (localhost -> n8n docker service -> 127.0.0.1)
    webhook_url = payload.webhookUrl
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

    webhook_status = 0
    async with httpx.AsyncClient(timeout=15.0) as client:
        for target_url in urls_to_try:
            try:
                print(f"📡 Dispatching lead call to n8n webhook at: {target_url}")
                resp = await client.post(target_url, json=n8n_payload)
                webhook_status = resp.status_code
                print(f"✅ n8n webhook response: status={webhook_status}")
                if 200 <= resp.status_code < 300:
                    break
            except Exception as e:
                print(f"⚠️ Failed to reach n8n webhook at {target_url}: {e}")

    return {
        "status": "success" if 200 <= webhook_status < 300 else "partial_success",
        "campaign_id": campaign_id,
        "leads_queued": len(leads_to_call),
        "webhook_status": webhook_status
    }


@router.post("/leads/summary")
async def receive_call_summary(payload: CallSummaryPayload):
    """
    Public callback endpoint (no auth) for n8n to POST call results back.
    Matches by lead phone/email and updates the CallResult document.
    """
    from app.models.call_result import CallResult
    from datetime import datetime

    # Try to find a matching queued/in-progress CallResult
    call_result = None

    if payload.leadPhone:
        call_result = await CallResult.find_one(
            {"lead_phone": payload.leadPhone, "call_status": {"$in": ["queued", "in-progress"]}}
        )

    if not call_result and payload.leadEmail:
        call_result = await CallResult.find_one(
            {"lead_email": payload.leadEmail, "call_status": {"$in": ["queued", "in-progress"]}}
        )

    # Fallback to suffix-based phone matching (comparing last 10 digits) if no direct match is found
    if not call_result and payload.leadPhone:
        target_digits = "".join(c for c in payload.leadPhone if c.isdigit())
        target_suffix = target_digits[-10:] if len(target_digits) >= 10 else target_digits
        if target_suffix:
            candidates = await CallResult.find(
                {"call_status": {"$in": ["queued", "in-progress"]}}
            ).to_list()
            for cand in candidates:
                cand_digits = "".join(c for c in cand.lead_phone if c.isdigit())
                cand_suffix = cand_digits[-10:] if len(cand_digits) >= 10 else cand_digits
                if cand_suffix == target_suffix:
                    call_result = cand
                    break

    if not call_result:
        # Create orphaned result if no match found (still store the data)
        call_result = CallResult(
            user_id="unknown",
            lead_name=payload.leadName or "Unknown",
            lead_phone=payload.leadPhone or "",
            lead_email=payload.leadEmail,
            call_status="completed"
        )

    # Update the call result with n8n analysis data
    call_result.call_status = "completed"
    call_result.interest_score = payload.intrest_score
    call_result.interest_level = payload.interestLevel
    call_result.meeting_scheduled = payload.is_meating_scheduled or False
    call_result.meeting_link = payload.meeting_link
    call_result.summary_bullets = payload.summary or []
    call_result.objections = payload.objection or []
    call_result.next_steps = payload.next_step or []
    call_result.recording_url = payload.recording
    call_result.transcript = payload.transcript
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
        to_delete = results[5:]
        for r in to_delete:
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

    return [
        {
            "id": str(r.id),
            "lead_name": r.lead_name,
            "lead_phone": r.lead_phone,
            "lead_email": r.lead_email,
            "lead_company": r.lead_company,
            "call_status": r.call_status,
            "interest_score": r.interest_score,
            "interest_level": r.interest_level,
            "meeting_scheduled": r.meeting_scheduled,
            "meeting_link": r.meeting_link,
            "summary_bullets": r.summary_bullets,
            "objections": r.objections,
            "next_steps": r.next_steps,
            "recording_url": r.recording_url,
            "transcript": r.transcript,
            "campaign_id": r.campaign_id,
            "notes": getattr(r, "notes", None),
            "created_at": r.created_at.isoformat() if r.created_at else None,
            "updated_at": r.updated_at.isoformat() if r.updated_at else None
        } for r in results
    ]


@router.get("/leads/call-results/{result_id}", response_model=Dict[str, Any])
async def get_call_result_detail(
    result_id: str,
    current_user: User = Depends(get_current_user)
):
    """Return details of a specific call result."""
    from app.models.call_result import CallResult
    from fastapi import HTTPException

    r = await CallResult.get(result_id)
    if not r or r.user_id != str(current_user.id):
        raise HTTPException(status_code=404, detail="Call result not found")

    return {
        "id": str(r.id),
        "lead_name": r.lead_name,
        "lead_phone": r.lead_phone,
        "lead_email": r.lead_email,
        "lead_company": r.lead_company,
        "call_status": r.call_status,
        "interest_score": r.interest_score,
        "interest_level": r.interest_level,
        "meeting_scheduled": r.meeting_scheduled,
        "meeting_link": r.meeting_link,
        "summary_bullets": r.summary_bullets,
        "objections": r.objections,
        "next_steps": r.next_steps,
        "recording_url": r.recording_url,
        "transcript": r.transcript,
        "campaign_id": r.campaign_id,
        "notes": getattr(r, "notes", None),
        "created_at": r.created_at.isoformat() if r.created_at else None,
        "updated_at": r.updated_at.isoformat() if r.updated_at else None
    }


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
    from fastapi import HTTPException
    from datetime import datetime

    r = await CallResult.get(result_id)
    if not r or r.user_id != str(current_user.id):
        raise HTTPException(status_code=404, detail="Call result not found")

    r.notes = payload.notes
    r.updated_at = datetime.utcnow()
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
