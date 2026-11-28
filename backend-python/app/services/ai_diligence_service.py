import os
import json
import httpx
from pathlib import Path
from typing import Dict, Any, List
from dotenv import load_dotenv

for parent in [Path(__file__).resolve()] + list(Path(__file__).resolve().parents):
    env_path = parent / ".env"
    if env_path.exists():
        load_dotenv(dotenv_path=env_path)
        break

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()


def _safe_float(val: Any, default: float = 0.0) -> float:
    try:
        return float(val) if val is not None else default
    except (TypeError, ValueError):
        return default


def _compute_quantitative_diligence(app_details: Dict[str, Any]) -> Dict[str, Any]:
    """
    Compute deterministic, transparent quantitative underwriting scores strictly from
    verified campaign data, reported financials, governance controls, and compliance docs.
    No random seeds or fabricated benchmarks.
    """
    company_name = app_details.get("company_name") or app_details.get("title") or "Venture"
    sector = str(app_details.get("sector") or "Technology")
    instrument = str(app_details.get("instrument_type") or "safe").upper()

    valuation = _safe_float(app_details.get("valuation") or app_details.get("safe_valuation_cap"), 0.0)
    funding_goal = _safe_float(app_details.get("funding_goal") or app_details.get("funding_goal_hard_cap"), 0.0)
    equity_offered = _safe_float(app_details.get("equity_offered"), 0.0)
    amount_raised = _safe_float(app_details.get("amount_raised"), 0.0)
    min_threshold = _safe_float(app_details.get("min_threshold_percentage"), 70.0)

    financials = app_details.get("financials") or {}
    mrr = _safe_float(financials.get("mrr") or app_details.get("mrr"), 0.0)
    arr = _safe_float(financials.get("arr"), mrr * 12.0)
    burn_rate = _safe_float(financials.get("burn_rate") or app_details.get("burn_rate"), 0.0)
    runway = _safe_float(financials.get("runway_months") or app_details.get("runway"), 0.0)
    paying_customers = int(_safe_float(financials.get("paying_customers"), 0))
    mom_growth = _safe_float(financials.get("mom_growth_pct"), 0.0)

    docs = app_details.get("documents") or []
    tranches = app_details.get("tranches") or []
    kyb_verified = bool(app_details.get("kyb_verified"))
    has_cin = bool(app_details.get("cin_or_ein"))
    has_website = bool(app_details.get("website_url"))
    has_deck = bool(app_details.get("pitch_deck_url"))
    team_count = len(app_details.get("shareholders") or []) or int(_safe_float(app_details.get("team_size"), 0))

    # 1. Financial Health Score (0-100) based on real reported traction & runway
    fin_score = 30
    if arr > 0:
        if arr >= 10_000_000:
            fin_score += 25
        elif arr >= 2_400_000:
            fin_score += 18
        elif arr >= 600_000:
            fin_score += 12
        else:
            fin_score += 6
    if runway >= 18:
        fin_score += 20
    elif runway >= 12:
        fin_score += 14
    elif runway >= 6:
        fin_score += 8
    if burn_rate > 0 and mrr > 0:
        burn_multiple = burn_rate / mrr
        if burn_multiple <= 1.0:
            fin_score += 15
        elif burn_multiple <= 2.0:
            fin_score += 10
        elif burn_multiple <= 3.5:
            fin_score += 5
    if mom_growth >= 15:
        fin_score += 10
    elif mom_growth >= 5:
        fin_score += 5
    fin_score = max(15, min(98, fin_score))

    # 2. Compliance & Governance Score (KYB, docs, escrow tranches, min threshold)
    gov_score = 20
    if kyb_verified:
        gov_score += 25
    if has_cin:
        gov_score += 15
    if len(docs) >= 3:
        gov_score += 20
    elif len(docs) >= 1:
        gov_score += 10
    if len(tranches) >= 2:
        gov_score += 15
    if min_threshold >= 60:
        gov_score += 5
    gov_score = max(15, min(100, gov_score))

    # 3. Valuation & Deal Structure Discipline (raise-to-valuation ratio & traction multiple)
    structure_score = 45
    if valuation > 0 and funding_goal > 0:
        dilution_ratio = funding_goal / valuation
        if 0.05 <= dilution_ratio <= 0.25:
            structure_score += 25
        elif dilution_ratio <= 0.35:
            structure_score += 15
        else:
            structure_score += 5
        if arr > 0:
            arr_multiple = valuation / arr
            if arr_multiple <= 15:
                structure_score += 20
            elif arr_multiple <= 30:
                structure_score += 12
            else:
                structure_score += 4
    if paying_customers >= 20:
        structure_score += 10
    elif paying_customers >= 5:
        structure_score += 5
    structure_score = max(20, min(98, structure_score))

    # 4. Team & Disclosure Readiness
    cred_score = 35
    if team_count >= 3:
        cred_score += 20
    elif team_count >= 1:
        cred_score += 10
    if has_website:
        cred_score += 15
    if has_deck:
        cred_score += 15
    if kyb_verified:
        cred_score += 15
    cred_score = max(20, min(98, cred_score))

    quality_score = int(round(
        fin_score * 0.30 + gov_score * 0.30 + structure_score * 0.25 + cred_score * 0.15
    ))

    # Risk Index (lower is better, 0-100)
    risk_flags: List[str] = []
    risk_score = 20
    if not kyb_verified:
        risk_score += 20
        risk_flags.append("Corporate KYB verification not yet completed.")
    if arr == 0 and mrr == 0:
        risk_score += 18
        risk_flags.append("Pre-revenue or revenue figures not yet reported.")
    if 0 < runway < 6:
        risk_score += 20
        risk_flags.append(f"Short cash runway reported ({runway:.1f} months).")
    elif runway == 0:
        risk_score += 10
        risk_flags.append("Cash runway not disclosed in financial schedule.")
    if len(docs) < 3:
        risk_score += 12
        risk_flags.append(f"Incomplete compliance vault ({len(docs)}/3 core documents attached).")
    if len(tranches) == 0:
        risk_score += 10
        risk_flags.append("No milestone-based escrow release tranches configured.")
    if valuation > 0 and funding_goal > 0 and (funding_goal / valuation) > 0.35:
        risk_score += 10
        risk_flags.append("High target raise relative to stated valuation (>35% implied dilution).")
    risk_score = max(10, min(95, risk_score))

    # Build grounded executive summary
    raise_pct = round((amount_raised / funding_goal) * 100, 1) if funding_goal > 0 else 0.0
    financial_clause = (
        f"Reported MRR is ₹{mrr:,.0f} (ARR ₹{arr:,.0f}) across {paying_customers} paying customers with {runway:.1f} months of runway."
        if (mrr > 0 or arr > 0)
        else "Financial telemetry has not yet been populated with recurring revenue figures; review attached MIS/P&L documents in the Deal Room."
    )
    summary = (
        f"{company_name} ({sector}) is raising ₹{funding_goal:,.0f} via {instrument} "
        f"at a ₹{valuation:,.0f} valuation ({equity_offered:.2f}% indicative equity, {raise_pct}% committed in escrow). "
        f"{financial_clause} "
        f"Compliance readiness is {gov_score}/100 with {len(docs)} data-room document(s) and {len(tranches)} escrow release tranche(s)."
    )

    return {
        "quality_score": quality_score,
        "founder_credibility_score": cred_score,
        "market_potential_score": structure_score,
        "financial_health_score": fin_score,
        "investment_risk_score": risk_score,
        "fraud_detection_score": gov_score,
        "governance_score": gov_score,
        "risk_flags": risk_flags,
        "metrics_snapshot": {
            "valuation": valuation,
            "funding_goal": funding_goal,
            "amount_raised": amount_raised,
            "mrr": mrr,
            "arr": arr,
            "burn_rate": burn_rate,
            "runway_months": runway,
            "paying_customers": paying_customers,
            "mom_growth_pct": mom_growth,
            "docs_count": len(docs),
            "tranches_count": len(tranches),
            "kyb_verified": kyb_verified,
        },
        "investment_summary": summary,
        "analysis_source": "quantitative_underwriting",
    }


def generate_ai_diligence_report(app_details: Dict[str, Any]) -> Dict[str, Any]:
    """
    Generates quantitative underwriting scores from real campaign data, and optionally
    enriches the executive investment summary using Gemini if GEMINI_API_KEY is configured.
    """
    report = _compute_quantitative_diligence(app_details)

    if not GEMINI_API_KEY:
        return report

    try:
        prompt = (
            "You are an institutional venture capital analyst writing a concise, factual 3-sentence "
            "diligence summary for an accredited investor. Use ONLY the provided JSON metrics—do NOT "
            "invent TAM, revenue, or certifications not present in the input.\n\n"
            f"Campaign Metrics:\n{json.dumps(report['metrics_snapshot'], indent=2)}\n"
            f"Company: {app_details.get('company_name') or app_details.get('title')}\n"
            f"Sector: {app_details.get('sector')}\n"
            f"Instrument: {app_details.get('instrument_type')}\n"
            f"Risk Flags: {report['risk_flags']}\n"
        )
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"gemini-2.0-flash:generateContent?key={GEMINI_API_KEY}"
        )
        with httpx.Client(timeout=8.0) as client:
            resp = client.post(
                url,
                json={"contents": [{"parts": [{"text": prompt}]}]},
            )
            if resp.status_code == 200:
                data = resp.json()
                text = (
                    data.get("candidates", [{}])[0]
                    .get("content", {})
                    .get("parts", [{}])[0]
                    .get("text", "")
                    .strip()
                )
                if text:
                    report["investment_summary"] = text
                    report["analysis_source"] = "gemini_underwriting"
    except Exception as e:
        print(f"Gemini diligence enrichment skipped, using quantitative summary: {e}")

    return report
