import os
import httpx
from typing import Dict, Any

AGENTIC_SERVICE_URL = os.getenv("AGENTIC_SERVICE_URL", "http://agentic-service:8004")

def generate_ai_diligence_report(app_details: Dict[str, Any]) -> Dict[str, Any]:
    """Proxy AI diligence report generation to agentic-service."""
    try:
        with httpx.Client(timeout=10.0) as client:
            resp = client.post(
                f"{AGENTIC_SERVICE_URL}/api/v1/ai/diligence",
                json={"app_details": app_details}
            )
            if resp.status_code == 200:
                return resp.json()
    except Exception as e:
        print(f"Agentic service diligence report failed, using local fallback: {e}")
    
    # Fallback: return basic scores
    return {
        "quality_score": 60,
        "founder_credibility_score": 60,
        "market_potential_score": 70,
        "financial_health_score": 50,
        "investment_risk_score": 65,
        "fraud_detection_score": 90,
        "investment_summary": f"{app_details.get('company_name', 'Venture')} evaluation is pending full AI analysis."
    }
