from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import List, Optional, Dict, Any
import os
import httpx
from datetime import datetime
from app.models.user import User
from app.models.market import MarketAlert, NewsArticle
from app.models.campaign import Campaign
from app.models.poc import POC
from app.models.community import CommunityPost
from app.models.schemas import AlertCreate
from app.auth import get_current_user
from app.services.market_service import get_market_snapshot, get_stocks_list
from app.services.news_scraper import get_cached_news, scrape_and_store
from app.services.sentiment_service import get_market_sentiment_score
from app.services.cache_service import cache_service

router = APIRouter(prefix="/market", tags=["market"])

_CATEGORY_RULES = [
    ("Policy", ["sebi", "rbi", "compliance", "regulation", "regulatory", "tax", "ministry", "law", "gst", "policy", "ipo framework"]),
    ("Fundraise", ["raise", "raises", "raised", "funding", "seed", "series a", "series b", "series g", "venture", "valuation", "unicorn", "investor", "capital"]),
    ("AI & Tech", ["ai", "llm", "model", "genai", "machine learning", "saas", "cloud", "software", "gpu", "tech"]),
    ("FinTech", ["fintech", "upi", "payment", "banking", "lending", "credit", "neobank", "razorpay", "phonepe"]),
    ("Markets", ["stock", "ipo", "nifty", "sensex", "market", "gdp", "economy", "trading", "shares"]),
]


def _classify_signal(text_lower: str) -> str:
    for cat, kws in _CATEGORY_RULES:
        if any(k in text_lower for k in kws):
            return cat
    return "Ecosystem"


def _build_article_intel(
    title: str,
    summary: str,
    sentiment_label: str,
    user: User,
    active_campaigns: list,
) -> Dict[str, Any]:
    text_lower = f"{title} {summary or ''}".lower()
    category = _classify_signal(text_lower)
    role = (getattr(user, "role", None) or "founder").lower()
    interests = [str(i).strip() for i in (getattr(user, "interests", None) or []) if str(i).strip()]
    holdings = getattr(user, "holdings", None) or {}
    holding_tickers = [str(t).upper() for t in holdings.keys()] if isinstance(holdings, dict) else []

    matched_tags: list[str] = []
    reasons: list[str] = []

    # 1. Check portfolio holdings overlap
    for t in holding_tickers:
        clean_t = t.replace("BINANCE:", "").replace("USDT", "").lower()
        if len(clean_t) >= 3 and clean_t in text_lower:
            matched_tags.append(f"Holding: {clean_t.upper()}")
            reasons.append(f"Touches your {clean_t.upper()} position")

    # 2. Check user profile interests / sectors
    for interest in interests:
        if interest.lower() in text_lower:
            matched_tags.append(interest)
            reasons.append(f"Matches your {interest} focus")

    # 3. Check active fundraising campaigns on FounderHQ
    campaign_sectors = {
        str(getattr(c, "sector", "") or "").strip()
        for c in active_campaigns
        if getattr(c, "sector", None)
    }
    for sec in campaign_sectors:
        if sec.lower() in text_lower and sec not in matched_tags:
            matched_tags.append(f"Round: {sec}")
            reasons.append(f"Active deal-flow overlap in {sec}")

    if not reasons:
        if category == "Policy":
            reasons.append("SEBI / RBI compliance & governance update")
        elif category == "Fundraise":
            reasons.append("Private-market valuation & term benchmark")
        elif category == "AI & Tech":
            reasons.append("Product moat & GTM infrastructure shift")
        elif category == "FinTech":
            reasons.append("Payments rail & financial infrastructure move")
        else:
            reasons.append("Macro capital liquidity indicator")

    # Tailor concise founder/investor takeaway
    is_bullish = (sentiment_label or "").lower() in ("positive", "bullish")
    is_bearish = (sentiment_label or "").lower() in ("negative", "bearish")
    if role == "investor":
        if category == "Fundraise":
            takeaway = "Use this round as a live valuation comp when pricing SAFE/CCPS deals in FounderHQ."
        elif category == "Policy":
            takeaway = "Review KYB/regulatory clauses in active Deal Rooms before wiring next tranche."
        elif is_bearish:
            takeaway = "Downside signal — favor capital-efficient founders with 18+ months runway."
        else:
            takeaway = "Sector tailwind — inspect active vetted rounds and live POC reels in this theme."
    else:
        if category == "Fundraise":
            takeaway = "Benchmark your target raise and equity dilution against active investor appetite."
        elif category == "Policy":
            takeaway = "Verify compliance readiness early — clean governance accelerates investor diligence."
        elif is_bullish:
            takeaway = "Positive sentiment window — good timing to pitch active syndicates and warm prospects."
        elif is_bearish:
            takeaway = "Preserve cash runway and highlight unit economics in your Deal Room KPIs."
        else:
            takeaway = "Run an R&D moat check or prospect scan to position ahead of this shift."

    return {
        "signal_category": category,
        "impact_reason": " · ".join(reasons[:2]),
        "founder_takeaway": takeaway,
        "matched_tags": matched_tags[:3],
        "has_direct_match": len(matched_tags) > 0,
    }


@router.get("/snapshot")
async def market_snapshot():
    """Real-time market snapshot (Nifty, Sensex, top tech stocks)."""
    return get_market_snapshot()


@router.get("/stocks")
async def stocks():
    return get_stocks_list()


@router.get("/news")
async def news(
    limit: int = 24,
    refresh: bool = False,
    current_user: User = Depends(get_current_user),
):
    user_id = str(current_user.id)
    cache_key = f"market:news:feed:v2:{user_id}:{limit}"
    if not refresh:
        cached_feed = await cache_service.get(cache_key)
        if cached_feed is not None:
            return cached_feed

    if refresh:
        await scrape_and_store()
    articles = await get_cached_news()

    try:
        active_campaigns = await Campaign.find(Campaign.status == "active").limit(20).to_list()
    except Exception:
        active_campaigns = []

    # 1. Prepare news items for recommendation microservice
    news_items = []
    for a in articles[:limit]:
        is_dict = isinstance(a, dict)
        a_id = a.get("id", "mock") if is_dict else str(a.id)
        title = a.get("title", "") if is_dict else a.title
        summary = a.get("summary", "") if is_dict else a.summary
        news_items.append({"id": a_id, "text": f"{title} {summary or ''}"})

    # 2. Embedding matching via recommendation microservice
    should_note_map = {}
    recommendation_url = os.getenv("RECOMMENDATION_SERVICE_URL", "http://recommendation-service:8003")
    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            resp = await client.post(
                f"{recommendation_url}/match-news",
                json={"user_id": user_id, "news": news_items, "threshold": 0.35},
            )
            if resp.status_code == 200:
                for item in resp.json():
                    should_note_map[item["id"]] = {
                        "should_note": item["should_note"],
                        "score": item.get("score", 0.0),
                    }
    except Exception as e:
        print(f"⚠️ Recommendation microservice failed to match news: {e}")

    result = []
    for a in articles[:limit]:
        is_dict = isinstance(a, dict)
        a_id = a.get("id", "mock") if is_dict else str(a.id)
        title = a.get("title", "") if is_dict else a.title
        summary = a.get("summary", "") if is_dict else a.summary
        sentiment_label = (a.get("sentiment_label", "neutral") if is_dict else a.sentiment_label) or "neutral"

        intel = _build_article_intel(title, summary or "", sentiment_label, current_user, active_campaigns)
        rec_data = should_note_map.get(a_id, {"should_note": False, "score": 0.0})
        sim_score = float(rec_data["score"] or 0.0)
        if intel["has_direct_match"] and sim_score < 0.72:
            sim_score = 0.78
        should_note = bool(rec_data["should_note"] or intel["has_direct_match"])

        item_payload = {
            "id": a_id,
            "title": title,
            "url": a.get("url") if is_dict else a.url,
            "source": a.get("source") if is_dict else a.source,
            "summary": summary,
            "image_url": a.get("image_url") if is_dict else a.image_url,
            "sentiment_score": a.get("sentiment_score", 0.0) if is_dict else a.sentiment_score,
            "sentiment_label": sentiment_label,
            "published_at": a.get("published_at") if is_dict else a.published_at,
            "should_note": should_note,
            "similarity_score": round(sim_score, 3),
            "signal_category": intel["signal_category"],
            "impact_reason": intel["impact_reason"],
            "founder_takeaway": intel["founder_takeaway"],
            "matched_tags": intel["matched_tags"],
        }
        result.append(item_payload)

    result.sort(key=lambda x: (x["should_note"], x["similarity_score"]), reverse=True)
    await cache_service.set(cache_key, result, ttl_seconds=600)
    return result


@router.get("/daily-brief")
async def daily_executive_brief(current_user: User = Depends(get_current_user)):
    """Returns a focused 3-card daily brief combining personalized signals and live platform deal flow."""
    feed = await news(limit=20, current_user=current_user)
    top_priority = next((n for n in feed if n.get("should_note")), feed[0] if feed else None)
    top_fundraise = next(
        (n for n in feed if n.get("signal_category") == "Fundraise" and n != top_priority),
        feed[1] if len(feed) > 1 else top_priority,
    )

    active_campaigns = []
    top_pocs = []
    try:
        active_campaigns = await Campaign.find(Campaign.status == "active").sort(-Campaign.amount_raised).limit(3).to_list()
    except Exception:
        pass
    try:
        top_pocs = await POC.find_all().sort(-POC.upvotes).limit(3).to_list()
    except Exception:
        pass

    platform_title = "Live Deal Flow"
    platform_summary = "Browse vetted startup raise rounds and product reels across FounderHQ."
    platform_route = "/funding"
    if active_campaigns:
        top_c = active_campaigns[0]
        platform_title = f"{top_c.company_name or top_c.title} ({top_c.sector or 'Venture'})"
        platform_summary = (
            f"Active {top_c.instrument_type.upper()} round raising ₹{top_c.funding_goal:,.0f} · "
            f"₹{top_c.amount_raised:,.0f} settled in escrow."
        )
        platform_route = f"/funding/{top_c.id}"
    elif top_pocs:
        top_p = top_pocs[0]
        platform_title = f"Trending Reel: {top_p.title}"
        platform_summary = f"{top_p.stage.upper()} seeking {top_p.seeking} · {top_p.upvotes} upvotes."
        platform_route = "/incubator"

    return {
        "generated_at": datetime.utcnow().isoformat(),
        "role": (getattr(current_user, "role", None) or "founder"),
        "signals_tracked": len(feed),
        "priority_matches": sum(1 for n in feed if n.get("should_note")),
        "active_rounds_count": len(active_campaigns),
        "cards": [
            {
                "slot": "01 · SECTOR & POLICY",
                "article_id": top_priority.get("id") if top_priority else None,
                "headline": top_priority.get("title") if top_priority else "No sector alerts right now",
                "takeaway": top_priority.get("impact_reason") if top_priority else "Monitoring startup & SEBI/RBI channels.",
                "tag": top_priority.get("signal_category") if top_priority else "Ecosystem",
            },
            {
                "slot": "02 · PRIVATE MARKETS",
                "article_id": top_fundraise.get("id") if top_fundraise else None,
                "headline": top_fundraise.get("title") if top_fundraise else "Tracking private capital rounds",
                "takeaway": top_fundraise.get("founder_takeaway") if top_fundraise else "Valuation benchmarks updating.",
                "tag": top_fundraise.get("signal_category") if top_fundraise else "Fundraise",
            },
            {
                "slot": "03 · ON FOUNDERHQ",
                "article_id": None,
                "route": platform_route,
                "headline": platform_title,
                "takeaway": platform_summary,
                "tag": "Deal Flow",
            },
        ],
    }


@router.post("/news/{article_id}/discuss")
async def share_news_to_community(
    article_id: str,
    current_user: User = Depends(get_current_user),
):
    """Publishes an intelligence signal straight into the FounderHQ Community Feed for debate."""
    articles = await get_cached_news()
    found = None
    for a in articles:
        a_id = a.get("id") if isinstance(a, dict) else str(a.id)
        if a_id == article_id:
            found = a
            break
    if not found:
        art = await NewsArticle.get(article_id)
        if not art:
            raise HTTPException(status_code=404, detail="News article not found")
        title, summary, url, source, sentiment_label = (
            art.title,
            art.summary or "",
            art.url,
            art.source,
            art.sentiment_label,
        )
    else:
        is_dict = isinstance(found, dict)
        title = found.get("title", "") if is_dict else found.title
        summary = (found.get("summary") or "") if is_dict else (found.summary or "")
        url = found.get("url", "") if is_dict else found.url
        source = found.get("source", "Intel") if is_dict else found.source
        sentiment_label = found.get("sentiment_label", "neutral") if is_dict else found.sentiment_label

    intel = _build_article_intel(title, summary, sentiment_label, current_user, [])
    post_text = (
        f"[Intel Signal · {source}] {title}\n\n"
        f"Takeaway: {intel['founder_takeaway']}\n"
        f"Source: {url}"
    )
    post = CommunityPost(
        author_id=str(current_user.id),
        author_name=current_user.name,
        author_role=current_user.role or "founder",
        author_avatar=getattr(current_user, "avatar_url", None),
        content=post_text,
        tags=[intel["signal_category"], "MarketIntel"],
    )
    await post.insert()
    return {"status": "shared", "post_id": str(post.id)}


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

    try:
        active_campaigns = await Campaign.find(Campaign.status == "active").limit(20).to_list()
    except Exception:
        active_campaigns = []
    intel = _build_article_intel(title, summary or "", sentiment_label, current_user, active_campaigns)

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
        "ai_note": ai_note,
        "signal_category": intel["signal_category"],
        "impact_reason": intel["impact_reason"],
        "founder_takeaway": intel["founder_takeaway"],
        "matched_tags": intel["matched_tags"],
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


@router.get("/stocks/{ticker}/overview")
async def get_stock_overview(ticker: str, timeframe: str = "1M"):
    """Full TradingView-style stock bundle: info/fundamentals, OHLCV history, AI recommendation, and company news."""
    from urllib.parse import unquote
    from app.services.market_intel_service import get_stock_overview_bundle

    decoded = unquote(ticker).upper().strip()
    cache_key = f"market:stocks:overview:v1:{decoded}:{timeframe.upper()}"
    cached = await cache_service.get(cache_key)
    if cached is not None:
        from app.services.market_service import get_price
        live = get_price(decoded)
        if live is not None:
            cached["price"] = live
        return cached

    try:
        articles = await get_cached_news()
    except Exception:
        articles = []

    bundle = await get_stock_overview_bundle(decoded, timeframe=timeframe, cached_articles=articles)
    if not bundle:
        raise HTTPException(status_code=404, detail="Ticker not found in supported assets")

    await cache_service.set(cache_key, bundle, ttl_seconds=300)
    return bundle


@router.get("/stocks/{ticker}/history")
async def get_stock_history(ticker: str, timeframe: str = "1M"):
    """Historical OHLCV candles and period statistics for the requested timeframe."""
    from urllib.parse import unquote
    from app.services.market_intel_service import get_stock_history_payload

    decoded = unquote(ticker).upper().strip()
    cache_key = f"market:stocks:history:v1:{decoded}:{timeframe.upper()}"
    cached = await cache_service.get(cache_key)
    if cached is not None:
        return cached

    payload = await get_stock_history_payload(decoded, timeframe=timeframe)
    if not payload:
        raise HTTPException(status_code=404, detail="Ticker not found in supported assets")

    await cache_service.set(cache_key, payload, ttl_seconds=180)
    return payload


@router.get("/stocks/{ticker}/ai-recommendation")
async def get_stock_ai_recommendation(ticker: str):
    """AI technical consensus, Buy/Neutral/Sell gauges, target prices, and bull/bear thesis."""
    from urllib.parse import unquote
    from app.services.market_intel_service import get_stock_overview_bundle

    decoded = unquote(ticker).upper().strip()
    bundle = await get_stock_overview_bundle(decoded, timeframe="1Y", cached_articles=[])
    if not bundle:
        raise HTTPException(status_code=404, detail="Ticker not found in supported assets")
    return {
        "ticker": bundle["ticker"],
        "name": bundle["name"],
        "price": bundle["price"],
        "ai_recommendation": bundle["ai_recommendation"],
    }


@router.get("/stocks/{ticker}/news")
async def get_stock_news(ticker: str):
    """Company- and ticker-related news catalysts with sentiment tags."""
    from urllib.parse import unquote
    from app.services.market_intel_service import _resolve_asset, _get_default_profile, fetch_company_news

    decoded = unquote(ticker).upper().strip()
    asset = _resolve_asset(decoded)
    if not asset:
        raise HTTPException(status_code=404, detail="Ticker not found in supported assets")
    profile = asset["profile"] or _get_default_profile(asset["ticker"], asset["display_name"], asset["category"])
    try:
        articles = await get_cached_news()
    except Exception:
        articles = []
    news_items = await fetch_company_news(asset["ticker"], profile, articles)
    return {"ticker": asset["ticker"], "name": profile.get("name", asset["display_name"]), "items": news_items}

