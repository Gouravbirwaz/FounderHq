import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
LEAGUE_UI_COMPONENT = REPO_ROOT / "frontend-nextjs" / "components" / "market" / "StartupLeagueSection.tsx"
VAULT_PICKER_COMPONENT = REPO_ROOT / "frontend-nextjs" / "components" / "vault" / "VaultDocumentPicker.tsx"
MARKET_PAGE = REPO_ROOT / "frontend-nextjs" / "app" / "market" / "page.tsx"
PROXY_FILE = REPO_ROOT / "backend-python" / "app" / "api" / "v1" / "league.py"
LEAGUE_APP_DIR = REPO_ROOT / "league-service" / "app"

BANNED_WORD_RE = re.compile(
    r"\b(ipo|stock|stocks|share|shares|bond|bonds|invest|investing|investor|investors|share price)\b",
    re.IGNORECASE,
)


def test_league_screens_and_apis_contain_no_banned_words_or_vault_links():
    ui_text = LEAGUE_UI_COMPONENT.read_text(encoding="utf-8")
    proxy_text = PROXY_FILE.read_text(encoding="utf-8")

    # Verify required notice and pending legal review annotation are present
    required_notice = "Not an investment. Credits are free, have no money value and cannot be transferred or redeemed."
    assert required_notice in ui_text
    assert "pending legal review" in ui_text.lower()

    # Check UI component, VaultDocumentPicker, and backend files excluding "Not an investment"
    files_to_scan = [LEAGUE_UI_COMPONENT, VAULT_PICKER_COMPONENT, PROXY_FILE, *LEAGUE_APP_DIR.rglob("*.py")]
    for path in files_to_scan:
        content = path.read_text(encoding="utf-8")
        scrubbed = re.sub(r"Not an investment", "", content, flags=re.IGNORECASE)
        matches = BANNED_WORD_RE.findall(scrubbed)
        assert not matches, f"Banned terms {matches} found in {path}"

    # No Funding Vault links/CTAs, no rupee symbol, no price charts in League UI or Vault picker
    vault_picker_text = VAULT_PICKER_COMPONENT.read_text(encoding="utf-8")
    for text in (ui_text, vault_picker_text):
        assert "/funding" not in text
        assert "/fundraise" not in text
        assert "₹" not in text
        assert "LargeChart" not in text
        assert "Sparkline" not in text
        assert "razorpay" not in text.lower()

    # Confirm no new /league page was created and League is mounted directly inside /market terminal
    assert not (REPO_ROOT / "frontend-nextjs" / "app" / "league" / "page.tsx").exists()
    market_src = MARKET_PAGE.read_text(encoding="utf-8")
    assert "StartupLeagueSection" in market_src
    assert "LEAGUE_ENABLED" in proxy_text
