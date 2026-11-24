from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import List, Optional, Dict, Any
import os
import httpx
from app.models.user import User
from app.models.market import MarketAlert, NewsArticle
from app.models.schemas import AlertCreate
from app.auth import get_current_user
from app.services.market_service import get_market_snapshot, get_stocks_list
from app.services.news_scraper import get_cached_news
from app.services.sentiment_service import get_market_sentiment_score
from app.services.cache_service import cache_service

router = APIRouter(prefix="/market", tags=["market"])


@router.get("/snapshot")
async def market_snapshot():
    """Real-time market snapshot (Nifty, Sensex, top tech stocks)."""
    return get_market_snapshot()


@router.get("/stocks")
async def stocks():
    return get_stocks_list()


@router.get("/news")
async def news(limit: int = 20, current_user: User = Depends(get_current_user)):
    user_id = str(current_user.id)
    cache_key = f"market:news:feed:{user_id}:{limit}"
    cached_feed = await cache_service.get(cache_key)
    if cached_feed is not None:
        return cached_feed

    articles = await get_cached_news()
    
    # 1. Prepare news items for recommendation microservice
    news_items = []
    for a in articles[:limit]:
        is_dict = isinstance(a, dict)
        a_id = a.get("id", "mock") if is_dict else str(a.id)
        title = a.get("title", "") if is_dict else a.title
        summary = a.get("summary", "") if is_dict else a.summary
        text_content = f"{title} {summary or ''}"
        news_items.append({"id": a_id, "text": text_content})

    # 2. Call recommendation microservice at port 8003 to do embedding-based matching
    should_note_map = {}
    recommendation_url = os.getenv("RECOMMENDATION_SERVICE_URL", "http://recommendation-service:8003")
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.post(
                f"{recommendation_url}/match-news",
                json={
                    "user_id": str(current_user.id),
                    "news": news_items,
                    "threshold": 0.35
                }
            )
            if resp.status_code == 200:
                rec_results = resp.json()
                for item in rec_results:
                    should_note_map[item["id"]] = {
                        "should_note": item["should_note"],
                        "score": item.get("score", 0.0)
                    }
    except Exception as e:
        print(f"⚠️ Recommendation microservice failed to match news: {e}")
        
    result = []
    for a in articles[:limit]:
        is_dict = isinstance(a, dict)
        a_id = a.get("id", "mock") if is_dict else str(a.id)
        title = a.get("title", "") if is_dict else a.title
        summary = a.get("summary", "") if is_dict else a.summary
        
        # Use semantic result from recommendation service or fallback to False
        rec_data = should_note_map.get(a_id, {"should_note": False, "score": 0.0})
        should_note = rec_data["should_note"]
        similarity_score = rec_data["score"]
        
        if is_dict:
            result.append({
                "id": a_id,
                "title": title,
                "url": a.get("url"),
                "source": a.get("source"),
                "summary": summary,
                "image_url": a.get("image_url"),
                "sentiment_score": a.get("sentiment_score", 0.0),
                "sentiment_label": a.get("sentiment_label", "neutral"),
                "published_at": a.get("published_at"),
                "should_note": should_note,
                "similarity_score": similarity_score
            })
        else: # Beanie model
            result.append({
                "id": a_id,
                "title": title,
                "url": a.url,
                "source": a.source,
                "summary": summary,
                "image_url": a.image_url,
                "sentiment_score": a.sentiment_score,
                "sentiment_label": a.sentiment_label,
                "published_at": a.published_at,
                "should_note": should_note,
                "similarity_score": similarity_score
            })
            
    # Sort news based on similarity score (descending)
    result.sort(key=lambda x: x["similarity_score"], reverse=True)
    # Cache user-personalized news feed for 10 minutes
    await cache_service.set(cache_key, result, ttl_seconds=600)
    return result


@router.get("/news/{article_id}")
async def get_news_detail(article_id: str, current_user: User = Depends(get_current_user)):
    user_id = str(current_user.id)
    cache_key = f"market:news:detail:{article_id}:{user_id}"
    cached_detail = await cache_service.get(cache_key)
    if cached_detail is not None:
        return cached_detail

    # Try fetching from database by ID
    article = await NewsArticle.get(article_id)
    if not article:
        # Fallback: search in cached articles (if mock data or not committed yet)
        articles = await get_cached_news()
        found = None
        for a in articles:
            a_id = a.get("id") if isinstance(a, dict) else str(a.id)
            if a_id == article_id:
                found = a
                break
        if not found:
            raise HTTPException(status_code=404, detail="News article not found")
        
        title = found.get("title") if isinstance(found, dict) else found.title
        summary = found.get("summary") if isinstance(found, dict) else found.summary
        url = found.get("url") if isinstance(found, dict) else found.url
        source = found.get("source") if isinstance(found, dict) else found.source
        image_url = found.get("image_url") if isinstance(found, dict) else found.image_url
        sentiment_score = found.get("sentiment_score", 0.0) if isinstance(found, dict) else found.sentiment_score
        sentiment_label = found.get("sentiment_label", "neutral") if isinstance(found, dict) else found.sentiment_label
        published_at = found.get("published_at") if isinstance(found, dict) else found.published_at
    else:
        title = article.title
        summary = article.summary
        url = article.url
        source = article.source
        image_url = article.image_url
        sentiment_score = article.sentiment_score
        sentiment_label = article.sentiment_label
        published_at = article.published_at

    # Call agentic-service for AI advisory note
    agentic_url = os.getenv("AGENTIC_SERVICE_URL", "http://localhost:8004")
    ai_note = ""
    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                f"{agentic_url}/api/v1/ai/news-advisory",
                json={
                    "title": title,
                    "summary": summary or "",
                    "user_name": current_user.name,
                    "user_role": current_user.role,
                    "user_company": current_user.company or "",
                    "user_interests": current_user.interests or [],
                    "user_looking_for": current_user.looking_for or []
                }
            )
            if resp.status_code == 200:
                ai_note = resp.json().get("ai_note", "")
    except Exception as e:
        print(f"Agentic service news advisory failed: {e}")

            
    if not ai_note:
        # Fallback personalized advisory note
        user_interests = current_user.interests or []
        ai_note = (
            f"This ecosystem development regarding '{title}' directly intersects with your profile "
            f"and interests ({', '.join(user_interests) if user_interests else 'general tech'}). As a {current_user.role}, "
            f"we advise monitoring this space for emerging trends, compliance guidelines, or strategic opportunities."
        )

    # Return full detail
    detail = {
        "id": article_id,
        "title": title,
        "summary": summary,
        "url": url,
        "source": source,
        "image_url": image_url,
        "sentiment_score": sentiment_score,
        "sentiment_label": sentiment_label,
        "published_at": published_at,
        "ai_note": ai_note
    }
    # Cache article detail + AI advisory note for 24 hours
    await cache_service.set(cache_key, detail, ttl_seconds=86400)
    return detail


@router.get("/sentiment")
async def sentiment():
    cache_key = "market:sentiment"
    cached = await cache_service.get(cache_key)
    if cached is not None:
        return cached

    score = await get_market_sentiment_score()
    label = "bullish" if score > 0.2 else "bearish" if score < -0.2 else "neutral"
    advice = (
        "Good time to raise funding — investor sentiment is positive."
        if score > 0.2
        else "Cautious market — consider waiting before approaching investors."
        if score < -0.2
        else "Mixed signals — evaluate carefully before making moves."
    )
    result = {"score": score, "label": label, "advice": advice}
    # Cache sentiment for 10 minutes
    await cache_service.set(cache_key, result, ttl_seconds=600)
    return result


@router.post("/alerts")
async def create_alert(body: AlertCreate, user: User = Depends(get_current_user)):
    alert = MarketAlert(
        user_id=user.id,
        ticker=body.ticker.upper(),
        threshold=body.threshold,
        direction=body.direction,
    )
    await alert.insert()
    return {"message": "Alert created", "id": str(alert.id)}


@router.get("/alerts")
async def get_alerts(user: User = Depends(get_current_user)):
    alerts = await MarketAlert.find(MarketAlert.user_id == user.id).to_list()
    return [
        {
            "id": str(a.id),
            "ticker": a.ticker,
            "threshold": a.threshold,
            "direction": a.direction,
            "is_active": a.is_active,
            "triggered": a.triggered,
        }
        for a in alerts
    ]


@router.delete("/alerts/{alert_id}")
async def delete_alert(alert_id: str, user: User = Depends(get_current_user)):
    alert = await MarketAlert.get(alert_id)
    if not alert or alert.user_id != user.id:
        raise HTTPException(status_code=404, detail="Alert not found")
    await alert.delete()
    return {"message": "Alert deleted"}


class TradeRequest(BaseModel):
    ticker: str
    shares: int  # positive for buy, negative for sell
    price: float


@router.get("/portfolio")
async def get_portfolio(user: User = Depends(get_current_user)):
    return {
        "disabled": True,
        "holdings": {},
        "cash_balance": 0.0,
        "realized_pnl": 0.0
    }


@router.post("/trade")
async def execute_trade(body: TradeRequest, user: User = Depends(get_current_user)):
    raise HTTPException(
        status_code=400,
        detail="Stock trading is retired. Please refer to Founder Strategic Stock Analysis."
    )


@router.get("/stocks/{ticker}/analysis")
async def get_stock_analysis(ticker: str, user: User = Depends(get_current_user)):
    ticker = ticker.upper().strip()
    cache_key = f"market:stocks:analysis:{ticker}"
    cached = await cache_service.get(cache_key)
    if cached is not None:
        from app.services.market_service import get_price
        current_price = get_price(ticker)
        if current_price is not None:
            cached["price"] = current_price
        return cached

    from app.services.market_service import ASSET_CLASSES, get_price
    
    asset_name = None
    category = None
    for cat, symbols in ASSET_CLASSES.items():
        if ticker in symbols:
            asset_name = symbols[ticker]
            category = cat
            break
            
    if not asset_name:
        raise HTTPException(status_code=404, detail="Ticker not found in supported assets")
        
    current_price = get_price(ticker) or 0.0
    
    analysis = {}
    if category == "stocks":
        analysis = {
            "strategic_role": "Growth Asset / Core Tech Sector Alignment",
            "condition": "Strong Momentum" if current_price > 200 else "Consolidating Value",
            "founder_need": "Evaluate for corporate investment, strategic product integration, or monitoring sector valuation multiples.",
            "liquidity_rating": "High (T+1 Settlement)",
            "risk_profile": "Growth-oriented (Aggressive)",
            "capital_allocation_advice": "Limit corporate treasury exposure to 5-10% of idle capital to maintain runway liquidity.",
            "competitor_index": 88
        }
    elif category == "materials":
        analysis = {
            "strategic_role": "Inflation Hedge / Capital Preservation",
            "condition": "Safe Haven Accumulation",
            "founder_need": "Shielding reserves against currency depreciation and systemic startup ecosystem credit events.",
            "liquidity_rating": "Very High (Physical & Digital OTC markets)",
            "risk_profile": "Preservation-focused (Conservative)",
            "capital_allocation_advice": "Useful for long-term runway hedging. Keep up to 15% of surplus non-operating reserves.",
            "competitor_index": 95
        }
    elif category == "forex":
        analysis = {
            "strategic_role": "Foreign Exchange Risk Management",
            "condition": "Macro Drift",
            "founder_need": "Assessing cost impact for cross-border payroll, global SaaS vendors, and international client invoicing.",
            "liquidity_rating": "Infinite (Instant settlement)",
            "risk_profile": "Risk mitigation (Hedged)",
            "capital_allocation_advice": "Establish forward contracts or hold currency reserves matching upcoming 6-month foreign liabilities.",
            "competitor_index": 72
        }
    elif category == "crypto":
        analysis = {
            "strategic_role": "High-Beta Venture Speculation",
            "condition": "Speculative Volatility",
            "founder_need": "Monitoring decentralization tech trends or minor corporate experimentation pool.",
            "liquidity_rating": "High (24/7 instant)",
            "risk_profile": "Speculative (Extreme Risk)",
            "capital_allocation_advice": "Do not allocate operational runway. Restrict to research-and-development budget (<2%).",
            "competitor_index": 60
        }
    elif category == "indices":
        analysis = {
            "strategic_role": "Broad Market Benchmark",
            "condition": "Systemic Drift",
            "founder_need": "Tracking macroeconomic indices to align funding timing and macro investor sentiment.",
            "liquidity_rating": "Extremely High",
            "risk_profile": "Balanced / Index Weighted",
            "capital_allocation_advice": "Ideal for medium-term treasury management. Park operational buffer here if target return exceeds bank yield.",
            "competitor_index": 90
        }
        
    result = {
        "ticker": ticker,
        "name": asset_name,
        "category": category,
        "price": current_price,
        "analysis": analysis
    }
    # Cache static analysis for 30 minutes
    await cache_service.set(cache_key, result, ttl_seconds=1800)
    return result

