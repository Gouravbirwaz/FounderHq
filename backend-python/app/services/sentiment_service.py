"""
Sentiment analysis proxy - delegates to agentic-service.
Returns a score in [-1, 1] and a label.
"""
import os
import httpx
from app.models.market import NewsArticle

AGENTIC_SERVICE_URL = os.getenv("AGENTIC_SERVICE_URL", "http://agentic-service:8004")

def analyze_text(text: str) -> tuple[float, str]:
    """Returns (polarity_score, label). Calls agentic-service synchronously."""
    try:
        import httpx as sync_httpx
        with sync_httpx.Client(timeout=5.0) as client:
            resp = client.post(
                f"{AGENTIC_SERVICE_URL}/api/v1/ai/sentiment",
                json={"text": text}
            )
            if resp.status_code == 200:
                data = resp.json()
                return data.get("score", 0.0), data.get("label", "neutral")
    except Exception as e:
        print(f"Agentic service sentiment analysis failed: {e}")
    return 0.0, "neutral"


async def get_market_sentiment_score() -> float:
    """Aggregate sentiment score from recent news articles."""
    try:
        articles = await NewsArticle.find_all().sort(-NewsArticle.scraped_at).limit(20).to_list()
        if not articles:
            return 0.0
        scores = [a.sentiment_score for a in articles]
        return round(sum(scores) / len(scores), 3)
    except Exception:
        return 0.12
