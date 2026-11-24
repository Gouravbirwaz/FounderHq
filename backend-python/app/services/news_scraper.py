import os
import httpx
from datetime import datetime
from app.models.market import NewsArticle
from app.services.sentiment_service import analyze_text
from app.services.cache_service import cache_service
from dotenv import load_dotenv

load_dotenv()

# Finnhub API Configuration
FINHUB_API_KEY = os.getenv("FINHUB_API_KEY")

# Lightweight mock news fallback
_MOCK_NEWS = [
    {"title": "Zepto raises $350M in Series G, eyes quick commerce dominance", "source": "Zepto", "url": "https://zepto.com/", "summary": "Zepto's latest funding round values the company at $5B, making it one of India's fastest-growing unicorns.", "image_url": "https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?auto=format&fit=crop&q=80&w=800"},
    {"title": "SEBI approves new framework for startup IPOs in India", "source": "SEBI", "url": "https://sebi.gov.in/", "summary": "New regulations ease the path for Indian tech startups to go public with reduced lock-in periods.", "image_url": "https://images.unsplash.com/photo-1611974717483-9b43793014b1?auto=format&fit=crop&q=80&w=800"},
    {"title": "AI startup Sarvam raises $41M to build India's foundational model", "source": "Sarvam AI", "url": "https://sarvam.ai/", "summary": "Sarvam AI is building LLMs trained entirely on Indic languages, backed by Lightspeed and Peak XV.", "image_url": "https://images.unsplash.com/photo-1677442136019-21780ecad995?auto=format&fit=crop&q=80&w=800"},
    {"title": "PhonePe crosses 550M registered users, becomes India's largest fintech", "source": "PhonePe", "url": "https://phonepe.com/", "summary": "PhonePe now processes over 50% of all UPI transactions in India monthly.", "image_url": "https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&q=80&w=800"},
]

_cached_articles: list[dict] = []

async def scrape_and_store():
    """Attempt to fetch from Finnhub news; fall back to mock data."""
    global _cached_articles
    articles = []

    if FINHUB_API_KEY:
        try:
            async with httpx.AsyncClient(timeout=15) as client:
                url = f"https://finnhub.io/api/v1/news?category=general&token={FINHUB_API_KEY}"
                resp = await client.get(url)
                if resp.status_code == 200:
                    data = resp.json()
                    for item in data[:15]:
                        # Map timestamp to ISO
                        ts = item.get("datetime")
                        pub_at = datetime.fromtimestamp(ts) if ts else datetime.utcnow()
                        articles.append({
                            "title": item.get("headline", ""),
                            "url": item.get("url", ""),
                            "source": item.get("source", "Finnhub"),
                            "summary": item.get("summary", ""),
                            "image_url": item.get("image", ""),
                            "published_at": pub_at,
                        })
        except Exception as e:
            print(f"Finnhub News API request failed: {e}")

    if len(articles) < 3:
        articles = []
        for mn in _MOCK_NEWS:
            articles.append({
                "title": mn["title"],
                "url": mn["url"],
                "source": mn["source"],
                "summary": mn["summary"],
                "image_url": mn["image_url"],
                "published_at": datetime.utcnow()
            })

    stored = []
    for art in articles[:15]:
        score, label = analyze_text(art["title"] + " " + (art.get("summary") or ""))
        
        # Generate a stable 24-character hex ID based on title for detail lookups
        import hashlib
        art_id = hashlib.md5(art["title"].encode("utf-8")).hexdigest()[:24]
        
        doc = NewsArticle(
            id=art_id,
            title=art["title"],
            url=art["url"],
            source=art["source"],
            summary=art.get("summary"),
            image_url=art.get("image_url"),
            sentiment_score=score,
            sentiment_label=label,
            published_at=art["published_at"],
        )
        try:
            await doc.insert()
        except Exception:
            # If it already exists, fetch the existing one or just use the current doc in memory
            pass
        stored.append(doc)

    # Convert to dict representation including the string ID
    _cached_articles = []
    for art in stored:
        d = art.model_dump() if hasattr(art, "model_dump") else art.dict()
        d["id"] = str(art.id)
        _cached_articles.append(d)

    # Persist in Redis / memory cache for 30 minutes
    await cache_service.set("market:news:articles", _cached_articles, ttl_seconds=1800)
    # Invalidate old user feeds and sentiment when new articles are stored
    await cache_service.delete_pattern("market:news:feed:*")
    await cache_service.delete("market:sentiment")

    return stored

async def get_cached_news() -> list:
    """Return cached articles from Redis/memory cache, database, or scraper."""
    global _cached_articles

    # 1. Check Redis / in-memory cache
    cached = await cache_service.get("market:news:articles")
    if cached and isinstance(cached, list) and len(cached) > 0:
        _cached_articles = cached
        return cached

    # 2. Check local memory variable
    if _cached_articles:
        await cache_service.set("market:news:articles", _cached_articles, ttl_seconds=1800)
        return _cached_articles

    # 3. Check MongoDB for existing articles before scraping
    try:
        articles = await NewsArticle.find_all().sort(-NewsArticle.scraped_at).limit(20).to_list()
        if articles and len(articles) >= 3:
            docs = []
            for art in articles:
                d = art.model_dump() if hasattr(art, "model_dump") else art.dict()
                d["id"] = str(art.id)
                docs.append(d)
            _cached_articles = docs
            await cache_service.set("market:news:articles", docs, ttl_seconds=1800)
            return docs
    except Exception as e:
        print(f"MongoDB news lookup fallback: {e}")

    # 4. Scrape fresh articles
    await scrape_and_store()
    return _cached_articles
