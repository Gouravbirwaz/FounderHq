"""
Shared Scraper & Live Web Search API for Agentic Service & R&D Lab.
"""
from typing import List, Optional
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.web_scraper_service import (
    research_web_topic,
    web_scrape_url,
    web_search_live,
)

router = APIRouter(prefix="/tools", tags=["agent-tools"])


class ScrapeUrlRequest(BaseModel):
    url: str = Field(..., min_length=4, max_length=2048)
    max_chars: int = Field(default=5000, ge=500, le=15000)


class WebSearchRequest(BaseModel):
    query: str = Field(..., min_length=2, max_length=500)
    max_results: int = Field(default=5, ge=1, le=10)


class ResearchWebBundleRequest(BaseModel):
    topic: str = Field(..., min_length=2, max_length=500)
    competitors: Optional[List[str]] = Field(default_factory=list)
    max_results: int = Field(default=4, ge=1, le=10)
    scrape_top_pages: int = Field(default=1, ge=0, le=3)


@router.post("/scrape")
async def scrape_url_endpoint(payload: ScrapeUrlRequest):
    try:
        return await web_scrape_url(payload.url, max_chars=payload.max_chars)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Scrape failed: {exc}") from exc


@router.post("/search")
async def web_search_endpoint(payload: WebSearchRequest):
    try:
        return await web_search_live(payload.query, max_results=payload.max_results)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Web search failed: {exc}") from exc


@router.post("/research-bundle")
async def research_web_bundle_endpoint(payload: ResearchWebBundleRequest):
    try:
        return await research_web_topic(
            payload.topic,
            competitors=payload.competitors,
            max_results=payload.max_results,
            scrape_top_pages=payload.scrape_top_pages,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Research bundle failed: {exc}") from exc
