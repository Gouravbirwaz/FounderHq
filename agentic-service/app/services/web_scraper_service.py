"""
SSRF-safe Live Web Search & Scraper Service.
Shared by FounderHQ Agent (@web, @research, @market, @leads) and R&D Intelligence workflows.
"""
from __future__ import annotations

import asyncio
import html
import ipaddress
import re
import socket
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from html.parser import HTMLParser
from typing import Any, Dict, List, Optional
from urllib.parse import parse_qs, quote_plus, unquote, urljoin, urlparse

import httpx

_USER_AGENT = (
    "Mozilla/5.0 (compatible; FounderHQ-ResearchBot/2.0; +https://founderhq.app)"
)
_MAX_HTML_BYTES = 512 * 1024  # 512 KB cap per page
_DEFAULT_TIMEOUT = 10.0


def _is_public_ip(ip_str: str) -> bool:
    try:
        ip_obj = ipaddress.ip_address(ip_str)
    except ValueError:
        return False
    return not (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
    )


def validate_public_url(raw_url: str) -> str:
    """Validate HTTP(S) URL and block SSRF targets (localhost, metadata, private LAN IPs)."""
    url = (raw_url or "").strip()
    if not url:
        raise ValueError("URL must not be empty.")
    if not url.startswith(("http://", "https://")):
        url = f"https://{url}"

    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("Only valid http:// or https:// URLs are allowed.")

    host = (parsed.hostname or "").strip().lower()
    if not host or host in ("localhost", "ip6-localhost") or host.endswith(".local"):
        raise ValueError("Internal or localhost URLs are blocked.")

    try:
        infos = socket.getaddrinfo(host, None)
    except socket.gaierror as exc:
        raise ValueError(f"Could not resolve hostname '{host}': {exc}") from exc

    ips = {info[4][0] for info in infos if info and info[4]}
    if not ips or not all(_is_public_ip(ip) for ip in ips):
        raise ValueError(f"Access to non-public IP for '{host}' is blocked.")

    return url


class _ReadableHtmlParser(HTMLParser):
    """Lightweight stdlib HTML text/metadata extractor skipping script/style/nav boilerplate."""

    _SKIP_TAGS = {"script", "style", "noscript", "svg", "iframe", "header", "footer", "nav"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self._skip_depth = 0
        self._in_title = False
        self._heading_tag: Optional[str] = None
        self.title_parts: List[str] = []
        self.meta_description: str = ""
        self.headings: List[str] = []
        self._current_heading: List[str] = []
        self.text_chunks: List[str] = []
        self.links: List[Dict[str, str]] = []
        self._current_link_href: Optional[str] = None
        self._current_link_text: List[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, Optional[str]]]) -> None:
        t = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        if t in self._SKIP_TAGS:
            self._skip_depth += 1
            return
        if self._skip_depth > 0:
            return
        if t == "title":
            self._in_title = True
        elif t == "meta":
            name = attr_map.get("name", "").lower()
            prop = attr_map.get("property", "").lower()
            if name == "description" or prop == "og:description":
                content = attr_map.get("content", "").strip()
                if content and not self.meta_description:
                    self.meta_description = content
        elif t in ("h1", "h2", "h3"):
            self._heading_tag = t
            self._current_heading = []
        elif t == "a":
            href = attr_map.get("href", "").strip()
            if href.startswith(("http://", "https://")) and len(self.links) < 15:
                self._current_link_href = href
                self._current_link_text = []

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in self._SKIP_TAGS:
            if self._skip_depth > 0:
                self._skip_depth -= 1
            return
        if t == "title":
            self._in_title = False
        elif t == self._heading_tag:
            heading_txt = re.sub(r"\s+", " ", "".join(self._current_heading)).strip()
            if heading_txt and len(self.headings) < 12:
                self.headings.append(heading_txt[:160])
            self._heading_tag = None
            self._current_heading = []
        elif t == "a" and self._current_link_href:
            label = re.sub(r"\s+", " ", "".join(self._current_link_text)).strip()
            if label:
                self.links.append({"title": label[:100], "url": self._current_link_href})
            self._current_link_href = None
            self._current_link_text = []

    def handle_data(self, data: str) -> None:
        if self._skip_depth > 0:
            return
        cleaned = re.sub(r"\s+", " ", data).strip()
        if not cleaned:
            return
        if self._in_title:
            self.title_parts.append(cleaned)
        if self._heading_tag:
            self._current_heading.append(cleaned)
        if self._current_link_href:
            self._current_link_text.append(cleaned)
        self.text_chunks.append(cleaned)


async def web_scrape_url(url: str, *, max_chars: int = 5000, timeout: float = _DEFAULT_TIMEOUT) -> Dict[str, Any]:
    """Fetch a public URL safely (with SSRF checks) and extract clean readable text and metadata."""
    safe_url = await asyncio.to_thread(validate_public_url, url)
    max_chars = max(500, min(15000, int(max_chars or 5000)))

    async with httpx.AsyncClient(
        timeout=timeout,
        follow_redirects=False,
        headers={"User-Agent": _USER_AGENT, "Accept": "text/html,application/xhtml+xml,text/plain"},
    ) as client:
        current_url = safe_url
        resp: Optional[httpx.Response] = None
        for _ in range(4):
            resp = await client.get(current_url)
            if resp.status_code in (301, 302, 303, 307, 308):
                loc = resp.headers.get("location")
                if not loc:
                    break
                current_url = await asyncio.to_thread(validate_public_url, urljoin(current_url, loc))
                continue
            break

    if resp is None:
        raise RuntimeError("No response received from target URL.")
    if resp.status_code >= 400:
        raise RuntimeError(f"Target URL returned HTTP {resp.status_code}")

    content_type = (resp.headers.get("content-type") or "").lower()
    raw_bytes = resp.content[:_MAX_HTML_BYTES]
    text_body = raw_bytes.decode(resp.encoding or "utf-8", errors="replace")

    if "text/plain" in content_type or "application/json" in content_type:
        excerpt = re.sub(r"\s+", " ", text_body).strip()[:max_chars]
        return {
            "url": current_url,
            "title": urlparse(current_url).netloc,
            "description": excerpt[:220],
            "headings": [],
            "content": excerpt,
            "links": [],
            "retrieved_at": datetime.now(timezone.utc).isoformat(),
        }

    parser = _ReadableHtmlParser()
    parser.feed(text_body)
    title = re.sub(r"\s+", " ", " ".join(parser.title_parts)).strip()[:200]
    joined_text = re.sub(r"\s+", " ", " ".join(parser.text_chunks)).strip()

    return {
        "url": current_url,
        "title": title or urlparse(current_url).netloc,
        "description": parser.meta_description[:300] or joined_text[:240],
        "headings": parser.headings,
        "content": joined_text[:max_chars],
        "links": parser.links[:10],
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
    }


def _decode_ddg_url(href: str) -> str:
    if "uddg=" in href:
        parsed = urlparse(href)
        qs = parse_qs(parsed.query)
        if qs.get("uddg"):
            return unquote(qs["uddg"][0])
    return href


async def _search_duckduckgo(client: httpx.AsyncClient, query: str, limit: int) -> List[Dict[str, Any]]:
    results: List[Dict[str, Any]] = []
    try:
        resp = await client.get(
            f"https://html.duckduckgo.com/html/?q={quote_plus(query)}",
            headers={"User-Agent": _USER_AGENT},
            follow_redirects=True,
        )
        if resp.status_code != 200 or not resp.text:
            return results

        # Extract result links and snippets
        link_matches = re.findall(
            r'<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>(.*?)</a>',
            resp.text,
            re.IGNORECASE | re.DOTALL,
        )
        snippet_matches = re.findall(
            r'<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>(.*?)</a>|<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>(.*?)</div>',
            resp.text,
            re.IGNORECASE | re.DOTALL,
        )
        for idx, (raw_href, raw_title) in enumerate(link_matches[: limit * 2]):
            clean_url = _decode_ddg_url(html.unescape(raw_href))
            if not clean_url.startswith(("http://", "https://")):
                continue
            title = re.sub(r"<[^>]+>", " ", html.unescape(raw_title))
            title = re.sub(r"\s+", " ", title).strip()
            snippet_raw = ""
            if idx < len(snippet_matches):
                snippet_raw = snippet_matches[idx][0] or snippet_matches[idx][1] or ""
            snippet = re.sub(r"<[^>]+>", " ", html.unescape(snippet_raw))
            snippet = re.sub(r"\s+", " ", snippet).strip()
            if title:
                results.append({
                    "title": title[:200],
                    "url": clean_url,
                    "snippet": snippet[:360],
                    "source": urlparse(clean_url).netloc or "web",
                    "published_at": None,
                })
            if len(results) >= limit:
                break
    except Exception:
        pass
    return results


async def _search_google_news_rss(client: httpx.AsyncClient, query: str, limit: int) -> List[Dict[str, Any]]:
    results: List[Dict[str, Any]] = []
    try:
        url = f"https://news.google.com/rss/search?q={quote_plus(query)}&hl=en-IN&gl=IN&ceid=IN:en"
        resp = await client.get(
            url,
            headers={"User-Agent": _USER_AGENT},
            follow_redirects=True,
        )
        if resp.status_code != 200 or not resp.text:
            return results
        root = ET.fromstring(resp.text)
        for item in root.findall(".//item")[:limit]:
            title = re.sub(r"\s+", " ", html.unescape(item.findtext("title") or "")).strip()
            link = (item.findtext("link") or "").strip()
            desc_raw = item.findtext("description") or ""
            snippet = re.sub(r"<[^>]+>", " ", html.unescape(desc_raw))
            snippet = re.sub(r"\s+", " ", snippet).strip()[:320]
            pub_date = (item.findtext("pubDate") or "").strip() or None
            source_el = item.find("source")
            source_name = (source_el.text.strip() if source_el is not None and source_el.text else "Google News")
            if title and link:
                results.append({
                    "title": title[:200],
                    "url": link,
                    "snippet": snippet or title,
                    "source": source_name,
                    "published_at": pub_date,
                })
    except Exception:
        pass
    return results


async def web_search_live(query: str, *, max_results: int = 5, timeout: float = _DEFAULT_TIMEOUT) -> Dict[str, Any]:
    """Search the live web & news feeds for current real-time information on a topic."""
    clean_query = (query or "").strip()
    if not clean_query:
        raise ValueError("Search query must not be empty.")
    limit = max(1, min(10, int(max_results or 5)))

    async with httpx.AsyncClient(timeout=timeout) as client:
        ddg_task = _search_duckduckgo(client, clean_query, limit)
        news_task = _search_google_news_rss(client, clean_query, limit)
        ddg_res, news_res = await asyncio.gather(ddg_task, news_task, return_exceptions=True)

    combined: List[Dict[str, Any]] = []
    seen_urls = set()
    for bucket in (ddg_res, news_res):
        if not isinstance(bucket, list):
            continue
        for item in bucket:
            u = item.get("url")
            if not u or u in seen_urls:
                continue
            seen_urls.add(u)
            combined.append(item)

    return {
        "query": clean_query,
        "count": len(combined[:limit]),
        "results": combined[:limit],
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
    }


async def research_web_topic(
    topic: str,
    *,
    competitors: Optional[List[str]] = None,
    max_results: int = 4,
    scrape_top_pages: int = 1,
) -> Dict[str, Any]:
    """Run live search + optional top-page scraping for R&D intelligence & agent research."""
    query = topic.strip()
    if competitors:
        comp_str = " ".join(c.strip() for c in competitors[:3] if c.strip())
        if comp_str:
            query = f"{query} {comp_str}".strip()

    search_out = await web_search_live(query, max_results=max_results)
    scraped_pages: List[Dict[str, Any]] = []

    if scrape_top_pages > 0:
        for item in search_out.get("results", [])[:scrape_top_pages]:
            url = item.get("url") or ""
            if not url or "news.google.com/rss/articles" in url:
                continue
            try:
                page = await web_scrape_url(url, max_chars=2500, timeout=6.0)
                scraped_pages.append(page)
            except Exception:
                continue

    return {
        "query": query,
        "results": search_out.get("results", []),
        "scraped_pages": scraped_pages,
        "retrieved_at": search_out.get("retrieved_at"),
    }
