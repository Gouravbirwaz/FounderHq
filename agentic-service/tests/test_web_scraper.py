import pytest

from app.services.web_scraper_service import (
    _ReadableHtmlParser,
    validate_public_url,
)
from app.services.founder_agent_tools import (
    TAG_MAP,
    get_declarations_for_tags,
)


def test_ssrf_blocks_localhost_and_private_ips():
    for bad in (
        "http://localhost:8000/secret",
        "http://127.0.0.1:5001/health",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.1/admin",
        "http://192.168.1.1/",
        "ftp://example.com/file",
    ):
        with pytest.raises(ValueError):
            validate_public_url(bad)


def test_html_parser_strips_scripts_and_extracts_metadata():
    html_doc = """
    <html>
      <head>
        <title>Test Startup Pricing</title>
        <meta name="description" content="Cloud cost optimization for startups." />
        <script>console.log("ignore me");</script>
      </head>
      <body>
        <nav>Skip navigation</nav>
        <h1>Transparent Plans</h1>
        <p>Starter plan costs $49/month.</p>
      </body>
    </html>
    """
    parser = _ReadableHtmlParser()
    parser.feed(html_doc)
    assert "Test Startup Pricing" in " ".join(parser.title_parts)
    assert parser.meta_description == "Cloud cost optimization for startups."
    assert "Transparent Plans" in parser.headings
    body = " ".join(parser.text_chunks)
    assert "Starter plan costs $49/month." in body
    assert "ignore me" not in body
    assert "Skip navigation" not in body


def test_agent_catalog_and_tools_include_live_scraper():
    assert "web" in TAG_MAP
    decls = get_declarations_for_tags(["web"], is_pro=False)
    names = {d["name"] for d in decls}
    assert "web_search_live" in names
    assert "web_scrape_url" in names

    # Also included in baseline tools for @research and general mode
    research_decls = get_declarations_for_tags(["research"], is_pro=True)
    research_names = {d["name"] for d in research_decls}
    assert "web_search_live" in research_names
    assert "web_scrape_url" in research_names
