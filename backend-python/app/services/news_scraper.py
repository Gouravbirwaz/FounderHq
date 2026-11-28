import asyncio
import hashlib
import html
import os
import re
import xml.etree.ElementTree as ET
from datetime import datetime
from email.utils import parsedate_to_datetime
import httpx
from dotenv import load_dotenv
from app.models.market import NewsArticle
from app.services.cache_service import cache_service
from app.services.sentiment_service import analyze_text

load_dotenv()

FINHUB_API_KEY = os.getenv("FINHUB_API_KEY")

_STARTUP_RSS_FEEDS = [
    ("Inc42", "https://inc42.com/feed/", "https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?auto=format&fit=crop&q=80&w=800"),
    ("YourStory", "https://yourstory.com/feed", "https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&q=80&w=800"),
    ("Entrackr", "https://entrackr.com/feed/", "https://images.unsplash.com/photo-1559526324-4b87b5e36e44?auto=format&fit=crop&q=80&w=800"),
    ("TechCrunch", "https://techcrunch.com/category/startups/feed/", "https://images.unsplash.com/photo-1677442136019-21780ecad995?auto=format&fit=crop&q=80&w=800"),
]

_MOCK_NEWS = [
    {
        "title": "Zepto raises $350M Series G as Indian quick-commerce unit economics tighten",
        "source": "Inc42",
        "url": "https://inc42.com/",
        "summary": "Zepto's latest growth round values the company at $5B while accelerating dark-store profitability across tier-1 corridors.",
        "image_url": "https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?auto=format&fit=crop&q=80&w=800",
    },
    {
        "title": "SEBI streamlines SME & startup IPO disclosure norms with shorter lock-in windows",
        "source": "YourStory",
        "url": "https://sebi.gov.in/",
        "summary": "Updated capital markets framework reduces pre-IPO lock-in friction for ESOP holders and early seed syndicates.",
        "image_url": "https://images.unsplash.com/photo-1611974717483-9b43793014b1?auto=format&fit=crop&q=80&w=800",
    },
    {
        "title": "Sarvam AI closes $41M Series A for sovereign Indic foundational models",
        "source": "TechCrunch",
        "url": "https://sarvam.ai/",
        "summary": "Peak XV and Lightspeed back Indic voice-first enterprise models targeting BFSI, healthcare, and public infrastructure.",
        "image_url": "https://images.unsplash.com/photo-1677442136019-21780ecad995?auto=format&fit=crop&q=80&w=800",
    },
    {
        "title": "RBI tightens digital lending TSP transparency norms for FinTech infrastructure startups",
        "source": "Entrackr",
        "url": "https://rbi.org.in/",
        "summary": "Fintech platforms operating credit-line-on-UPI and B2B underwriting workflows must log explicit consent and APR disclosures.",
        "image_url": "https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&q=80&w=800",
    },
]

_cached_articles: list[dict] = []


def _clean_html(raw: str) -> str:
    if not raw:
        return ""
    unescaped = html.unescape(raw)
    stripped = re.sub(r"<[^>]+>", " ", unescaped)
    return re.sub(r"\s+", " ", stripped).strip()[:360]


async def _fetch_rss_feed(client: httpx.AsyncClient, source: str, url: str, fallback_img: str) -> list[dict]:
    items: list[dict] = []
    try:
        resp = await client.get(
            url,
            headers={"User-Agent": "FounderHQ-IntelBot/2.0 (+https://founderhq.app)"},
            follow_redirects=True,
        )
        if resp.status_code != 200 or not resp.text:
            return items
        root = ET.fromstring(resp.text)
        for node in root.findall(".//item")[:6]:
            title = _clean_html(node.findtext("title") or "")
            link = (node.findtext("link") or "").strip()
            desc = _clean_html(node.findtext("description") or "")
            pub_raw = (node.findtext("pubDate") or "").strip()
            pub_at = datetime.utcnow()
            if pub_raw:
                try:
                    dt = parsedate_to_datetime(pub_raw)
                    pub_at = dt.replace(tzinfo=None) if dt.tzinfo else dt
                except Exception:
                    pass
            img = fallback_img
            enclosure = node.find("enclosure")
            if enclosure is not None and enclosure.attrib.get("url"):
                img = enclosure.attrib["url"]
            else:
                for child in node:
                    if child.tag.endswith("content") and child.attrib.get("url"):
                        img = child.attrib["url"]
                        break
            if title:
                items.append({
                    "title": title,
                    "url": link,
                    "source": source,
                    "summary": desc,
                    "image_url": img,
                    "published_at": pub_at,
                })
    except Exception:
        pass
    return items


async def scrape_and_store():
    """Fetch Indian startup, policy, and global market signals with clean fallback."""
    global _cached_articles
    articles: list[dict] = []

    async with httpx.AsyncClient(timeout=8.0) as client:
        rss_tasks = [
            _fetch_rss_feed(client, src, url, img)
            for src, url, img in _STARTUP_RSS_FEEDS
        ]
        rss_results = await asyncio.gather(*rss_tasks, return_exceptions=True)
        for res in rss_results:
            if isinstance(res, list):
                articles.extend(res)

        if FINHUB_API_KEY:
            try:
                url = f"https://finnhub.io/api/v1/news?category=general&token={FINHUB_API_KEY}"
                resp = await client.get(url)
                if resp.status_code == 200:
                    for item in resp.json()[:8]:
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
        articles = [
            {
                "title": mn["title"],
                "url": mn["url"],
                "source": mn["source"],
                "summary": mn["summary"],
                "image_url": mn["image_url"],
                "published_at": datetime.utcnow(),
            }
            for mn in _MOCK_NEWS
        ]

    # Deduplicate by title hash
    seen_ids: set[str] = set()
    stored = []
    for art in articles:
        if not art.get("title"):
            continue
        art_id = hashlib.md5(art["title"].encode("utf-8")).hexdigest()[:24]
        if art_id in seen_ids:
            continue
        seen_ids.add(art_id)

        score, label = analyze_text(art["title"] + " " + (art.get("summary") or ""))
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
            pass
        stored.append(doc)
        if len(stored) >= 24:
            break

    _cached_articles = []
    for art in stored:
        d = art.model_dump() if hasattr(art, "model_dump") else art.dict()
        d["id"] = str(art.id)
        _cached_articles.append(d)

    await cache_service.set("market:news:articles", _cached_articles, ttl_seconds=1800)
    await cache_service.delete_pattern("market:news:feed:*")
    await cache_service.delete("market:sentiment")
    return stored


async def get_cached_news() -> list:
    """Return cached articles from Redis/memory cache, database, or live startup feeds."""
    global _cached_articles

    cached = await cache_service.get("market:news:articles")
    if cached and isinstance(cached, list) and len(cached) > 0:
        _cached_articles = cached
        return cached

    if _cached_articles:
        await cache_service.set("market:news:articles", _cached_articles, ttl_seconds=1800)
        return _cached_articles

    try:
        articles = await NewsArticle.find_all().sort(-NewsArticle.scraped_at).limit(24).to_list()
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

    await scrape_and_store()
    return _cached_articles
