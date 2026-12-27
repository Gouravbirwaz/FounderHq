"""
Market Intelligence Service
Provides rich stock fundamentals, OHLCV historical candles, computed technical
indicators (SMA/EMA/RSI/MACD/Bollinger), AI recommendation consensus, and
company-related news for the TradingView-style Terminal.
Uses live Finnhub API data when FINHUB_API_KEY is configured and seamlessly
falls back to realistic deterministic datasets anchored to live spot prices.
"""

from __future__ import annotations

import hashlib
import math
import os
import random
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import httpx

from app.services.market_service import ASSET_CLASSES, _INITIAL_BASES, get_price

# Curated company & asset profiles for every supported symbol
ASSET_PROFILES: Dict[str, Dict[str, Any]] = {
    "AAPL": {
        "name": "Apple Inc.",
        "exchange": "NASDAQ",
        "sector": "Technology",
        "industry": "Consumer Electronics",
        "hq": "Cupertino, CA, USA",
        "ceo": "Tim Cook",
        "founded": "1976",
        "employees": "161,000",
        "website": "https://apple.com",
        "description": "Apple designs, manufactures, and markets smartphones, personal computers, tablets, wearables, and accessories worldwide alongside a fast-growing Services ecosystem spanning App Store, iCloud, Apple Pay, and Apple TV+.",
        "shares": 15.2e9,
        "pe": 31.4,
        "forward_pe": 27.8,
        "eps": 6.62,
        "revenue": 391.0e9,
        "net_income": 93.7e9,
        "profit_margin": 24.0,
        "roe": 147.2,
        "debt_to_equity": 1.45,
        "dividend_yield": 0.44,
        "beta": 1.21,
        "avg_volume": 54.2e6,
        "news_keywords": ["apple", "aapl", "iphone", "mac", "tim cook", "ios", "vision pro", "app store"],
        "bull_points": [
            "High-margin Services revenue (>70% gross margin) compounds recurring cash flow.",
            "Installed base exceeding 2.2B active devices strengthens ecosystem lock-in.",
            "Apple Intelligence rollout catalyzes multi-year iPhone & Mac upgrade cycle.",
        ],
        "bear_points": [
            "Elevated forward valuation multiple leaves narrow margin for revenue misses.",
            "Antitrust scrutiny around App Store fees in US and EU markets.",
            "China demand softness and intensifying local flagship competition.",
        ],
        "curated_news": [
            ("Apple expands on-device AI compute partnerships for enterprise Mac deployments", "Bloomberg", "bullish", "Enterprise & AI"),
            ("Services segment posts double-digit annual run-rate expansion led by iCloud+", "CNBC", "bullish", "Earnings"),
            ("EU regulators review updated App Store fee disclosures under DMA compliance", "Reuters", "neutral", "Regulation"),
            ("Supply-chain checks signal steady flagship shipments heading into next quarter", "WSJ", "bullish", "Supply Chain"),
        ],
    },
    "MSFT": {
        "name": "Microsoft Corporation",
        "exchange": "NASDAQ",
        "sector": "Technology",
        "industry": "Software — Infrastructure",
        "hq": "Redmond, WA, USA",
        "ceo": "Satya Nadella",
        "founded": "1975",
        "employees": "228,000",
        "website": "https://microsoft.com",
        "description": "Microsoft develops enterprise software, cloud infrastructure (Azure), productivity suites (Microsoft 365), developer platforms (GitHub), and AI copilots powering global digital transformation.",
        "shares": 7.43e9,
        "pe": 34.8,
        "forward_pe": 30.1,
        "eps": 12.14,
        "revenue": 254.2e9,
        "net_income": 90.5e9,
        "profit_margin": 35.6,
        "roe": 34.8,
        "debt_to_equity": 0.29,
        "dividend_yield": 0.72,
        "beta": 0.90,
        "avg_volume": 21.8e6,
        "news_keywords": ["microsoft", "msft", "azure", "copilot", "openai", "satya", "windows", "github"],
        "bull_points": [
            "Azure AI workloads driving sustained cloud infrastructure acceleration.",
            "Industry-leading 35%+ net profit margin with AAA-rated balance sheet.",
            "Copilot seat expansion across Fortune 500 Microsoft 365 contracts.",
        ],
        "bear_points": [
            "Heavy AI data-center CapEx compressing near-term free cash flow margins.",
            "Intense hyperscaler pricing competition with AWS and Google Cloud.",
            "Slowing enterprise IT budget growth could temper Copilot seat velocity.",
        ],
        "curated_news": [
            ("Microsoft Azure reports surge in enterprise GPU reservation commitments", "Reuters", "bullish", "Cloud"),
            ("Microsoft 365 Copilot adds autonomous workflow agents for finance teams", "TechCrunch", "bullish", "Product"),
            ("Capital expenditure forecast lifted to expand global AI datacenter footprint", "WSJ", "neutral", "CapEx"),
            ("GitHub Enterprise adoption hits milestone across high-growth SaaS startups", "CNBC", "bullish", "Developer"),
        ],
    },
    "NVDA": {
        "name": "NVIDIA Corporation",
        "exchange": "NASDAQ",
        "sector": "Semiconductors",
        "industry": "Semiconductors & AI Compute",
        "hq": "Santa Clara, CA, USA",
        "ceo": "Jensen Huang",
        "founded": "1993",
        "employees": "29,600",
        "website": "https://nvidia.com",
        "description": "NVIDIA pioneers accelerated computing platforms, GPUs, networking interconnects, and CUDA software powering AI model training, inference data centers, robotics, and professional visualization.",
        "shares": 24.5e9,
        "pe": 52.3,
        "forward_pe": 34.5,
        "eps": 2.94,
        "revenue": 113.3e9,
        "net_income": 63.1e9,
        "profit_margin": 55.7,
        "roe": 124.6,
        "debt_to_equity": 0.17,
        "dividend_yield": 0.03,
        "beta": 1.68,
        "avg_volume": 285.0e6,
        "news_keywords": ["nvidia", "nvda", "gpu", "cuda", "blackwell", "jensen", "ai chip", "semiconductor"],
        "bull_points": [
            "Unmatched CUDA developer ecosystem creates deep switching-cost moat.",
            "Next-generation rack-scale architecture boosts datacenter revenue per cluster.",
            "Sovereign AI and enterprise inference broaden demand beyond hyperscalers.",
        ],
        "bear_points": [
            "High customer concentration among top 5 cloud hyperscalers.",
            "Custom ASIC efforts (TPUs, Trainium) pose long-term inference competition.",
            "Export licensing restrictions restrict addressable revenue in key regions.",
        ],
        "curated_news": [
            ("NVIDIA ramps next-gen datacenter GPU shipments to meet sovereign AI orders", "Bloomberg", "bullish", "AI Compute"),
            ("Major cloud providers outline multi-billion-dollar cluster upgrades for inference", "CNBC", "bullish", "Demand"),
            ("Analysts highlight networking revenue growth as secondary margin catalyst", "Barron's", "bullish", "Research"),
            ("Semiconductor export policy updates remain in focus for Q4 guidance", "Reuters", "neutral", "Policy"),
        ],
    },
    "TSLA": {
        "name": "Tesla, Inc.",
        "exchange": "NASDAQ",
        "sector": "Automotive & Energy",
        "industry": "Electric Vehicles & Autonomy",
        "hq": "Austin, TX, USA",
        "ceo": "Elon Musk",
        "founded": "2003",
        "employees": "140,400",
        "website": "https://tesla.com",
        "description": "Tesla designs, manufactures, and sells electric vehicles, battery energy storage systems, solar generation products, and autonomous driving software across global markets.",
        "shares": 3.19e9,
        "pe": 68.2,
        "forward_pe": 54.0,
        "eps": 2.48,
        "revenue": 97.2e9,
        "net_income": 7.9e9,
        "profit_margin": 8.1,
        "roe": 12.6,
        "debt_to_equity": 0.14,
        "dividend_yield": 0.0,
        "beta": 2.28,
        "avg_volume": 78.4e6,
        "news_keywords": ["tesla", "tsla", "ev", "fsd", "megapack", "elon", "robotaxi", "cybertruck"],
        "bull_points": [
            "Energy storage (Megapack) scaling rapidly at higher gross margins than auto.",
            "Massive fleet video dataset accelerates end-to-end FSD autonomy stack.",
            "Leading North American charging network standard (NACS) creates platform leverage.",
        ],
        "bear_points": [
            "EV price competition compressing automotive hardware gross margins.",
            "Regulatory timelines for unsupervised autonomy remain uncertain.",
            "Elevated beta and valuation sensitivity to delivery volume swings.",
        ],
        "curated_news": [
            ("Tesla energy storage deployments hit record gigawatt-hour quarterly pace", "Reuters", "bullish", "Energy"),
            ("Updated FSD software release expands highway-to-city autonomous coverage", "Electrek", "bullish", "Autonomy"),
            ("Global EV pricing adjustments keep automotive margin recovery in spotlight", "CNBC", "bearish", "Margins"),
            ("Megafactory expansion schedule advances to meet utility grid backlog", "Bloomberg", "neutral", "Operations"),
        ],
    },
    "GOOGL": {
        "name": "Alphabet Inc.",
        "exchange": "NASDAQ",
        "sector": "Communication Services",
        "industry": "Internet Content & Cloud",
        "hq": "Mountain View, CA, USA",
        "ceo": "Sundar Pichai",
        "founded": "1998",
        "employees": "181,200",
        "website": "https://abc.xyz",
        "description": "Alphabet operates Google Search, YouTube, Android, Google Cloud, and DeepMind AI research, generating diversified revenue across digital advertising, cloud computing, and subscriptions.",
        "shares": 12.3e9,
        "pe": 22.8,
        "forward_pe": 19.6,
        "eps": 7.54,
        "revenue": 339.8e9,
        "net_income": 94.3e9,
        "profit_margin": 27.7,
        "roe": 31.4,
        "debt_to_equity": 0.09,
        "dividend_yield": 0.45,
        "beta": 1.05,
        "avg_volume": 27.5e6,
        "news_keywords": ["google", "alphabet", "googl", "youtube", "gemini", "deepmind", "android", "waymo"],
        "bull_points": [
            "Most attractive mega-cap P/E multiple relative to 27%+ net profit margin.",
            "Google Cloud operating margins expanding rapidly alongside Gemini AI APIs.",
            "Waymo autonomous ride-hailing scaling commercial trips in major metros.",
        ],
        "bear_points": [
            "DOJ antitrust remedies introduce structural headline risk for Search distribution.",
            "Generative AI search alternatives competing for high-intent commercial queries.",
            "Rising technical infrastructure depreciation expense from TPU buildout.",
        ],
        "curated_news": [
            ("Google Cloud margin expansion accelerates on Vertex AI and Gemini adoption", "CNBC", "bullish", "Cloud"),
            ("YouTube ad and subscription revenue sets new high on connected-TV growth", "WSJ", "bullish", "Media"),
            ("Antitrust court proceedings examine default search distribution agreements", "Reuters", "bearish", "Legal"),
            ("Waymo expands autonomous commercial coverage to additional US cities", "TechCrunch", "bullish", "Mobility"),
        ],
    },
    "AMZN": {
        "name": "Amazon.com, Inc.",
        "exchange": "NASDAQ",
        "sector": "Consumer Discretionary",
        "industry": "E-Commerce & Cloud (AWS)",
        "hq": "Seattle, WA, USA",
        "ceo": "Andy Jassy",
        "founded": "1994",
        "employees": "1,525,000",
        "website": "https://aboutamazon.com",
        "description": "Amazon operates global e-commerce marketplaces, Prime membership ecosystems, digital advertising, and Amazon Web Services (AWS) — the world's largest cloud infrastructure platform.",
        "shares": 10.5e9,
        "pe": 41.2,
        "forward_pe": 32.6,
        "eps": 4.92,
        "revenue": 620.1e9,
        "net_income": 49.9e9,
        "profit_margin": 8.0,
        "roe": 21.8,
        "debt_to_equity": 0.52,
        "dividend_yield": 0.0,
        "beta": 1.15,
        "avg_volume": 38.9e6,
        "news_keywords": ["amazon", "amzn", "aws", "prime", "bedrock", "jassy", "e-commerce"],
        "bull_points": [
            "AWS operating margins expanding strongly as enterprise cloud migrations resume.",
            "High-margin retail advertising business adds substantial operating profit leverage.",
            "Regionalized fulfillment network lowers per-unit shipping costs structurally.",
        ],
        "bear_points": [
            "Custom AI chip and datacenter CapEx surging to multi-year highs.",
            "Consumer discretionary spending sensitivity during macro slowdowns.",
            "Intensifying cross-border discount e-commerce competition.",
        ],
        "curated_news": [
            ("AWS expands Bedrock model library as startup AI workloads migrate at scale", "TechCrunch", "bullish", "Cloud"),
            ("Prime Video advertising tier unlocks fresh high-margin brand budgets", "Bloomberg", "bullish", "Advertising"),
            ("Amazon invests in fulfillment robotics to trim same-day delivery costs", "WSJ", "bullish", "Logistics"),
            ("Retail margin outlook faces scrutiny ahead of holiday promotional season", "Reuters", "neutral", "Retail"),
        ],
    },
    "META": {
        "name": "Meta Platforms, Inc.",
        "exchange": "NASDAQ",
        "sector": "Communication Services",
        "industry": "Social Media & AI",
        "hq": "Menlo Park, CA, USA",
        "ceo": "Mark Zuckerberg",
        "founded": "2004",
        "employees": "70,800",
        "website": "https://meta.com",
        "description": "Meta builds technologies that connect over 3.2 billion daily users across Facebook, Instagram, WhatsApp, and Messenger, while investing in open-weight Llama AI models and Reality Labs hardware.",
        "shares": 2.53e9,
        "pe": 27.4,
        "forward_pe": 23.1,
        "eps": 21.25,
        "revenue": 156.2e9,
        "net_income": 55.4e9,
        "profit_margin": 35.5,
        "roe": 36.1,
        "debt_to_equity": 0.24,
        "dividend_yield": 0.35,
        "beta": 1.24,
        "avg_volume": 13.8e6,
        "news_keywords": ["meta", "instagram", "whatsapp", "facebook", "llama", "zuckerberg", "reels"],
        "bull_points": [
            "AI-driven ad ranking (Advantage+) measurably boosts advertiser ROAS and pricing.",
            "WhatsApp Business messaging emerging as a multi-billion-dollar revenue pillar.",
            "Open-weight Llama ecosystem attracts top developer mindshare across AI startups.",
        ],
        "bear_points": [
            "Sustained annual operating losses inside Reality Labs hardware division.",
            "Escalating GPU infrastructure spend could weigh on free cash flow conversion.",
            "Global youth-safety and data-privacy regulatory proceedings.",
        ],
        "curated_news": [
            ("Meta reports rising ad impressions and pricing lift from AI ranking engine", "CNBC", "bullish", "Advertising"),
            ("WhatsApp Business API adoption surges across Indian and LatAm commerce teams", "Inc42", "bullish", "Growth"),
            ("Open-weight Llama enterprise downloads cross major developer adoption mark", "TechCrunch", "bullish", "AI"),
            ("Reality Labs investment roadmap reaffirmed for next-generation AR glasses", "Reuters", "neutral", "Hardware"),
        ],
    },
    "XAU": {
        "name": "Gold Spot (XAU/USD)",
        "exchange": "METAL",
        "sector": "Commodities",
        "industry": "Precious Metals",
        "hq": "Global OTC / LBMA",
        "ceo": "—",
        "founded": "—",
        "employees": "—",
        "website": "https://www.gold.org",
        "description": "Spot Gold tracks the global OTC price per troy ounce of physical gold — historically the premier reserve asset for inflation hedging, currency debasement protection, and central bank diversification.",
        "shares": 1.5e9,
        "pe": None,
        "forward_pe": None,
        "eps": None,
        "revenue": None,
        "net_income": None,
        "profit_margin": None,
        "roe": None,
        "debt_to_equity": None,
        "dividend_yield": 0.0,
        "beta": 0.12,
        "avg_volume": 180e6,
        "news_keywords": ["gold", "xau", "bullion", "fed", "inflation", "central bank", "rate cut"],
        "bull_points": [
            "Record sovereign central bank accumulation provides structural price floor.",
            "Lower real-yield expectations reduce opportunity cost of holding bullion.",
            "Low correlation to growth equities enhances startup treasury resilience.",
        ],
        "bear_points": [
            "Sustained US dollar strength can trigger short-term consolidation.",
            "Non-yielding asset competes against elevated short-term Treasury bills.",
        ],
        "curated_news": [
            ("Global central bank gold purchases maintain elevated multi-year pace", "Reuters", "bullish", "Macro"),
            ("Real-yield pullback lifts institutional demand across physical bullion ETFs", "Bloomberg", "bullish", "Flows"),
            ("Treasury managers weigh gold allocation alongside short-duration T-bills", "FT", "neutral", "Treasury"),
        ],
    },
    "XAG": {
        "name": "Silver Spot (XAG/USD)",
        "exchange": "METAL",
        "sector": "Commodities",
        "industry": "Precious & Industrial Metals",
        "hq": "Global OTC / LBMA",
        "ceo": "—",
        "founded": "—",
        "employees": "—",
        "website": "https://silverinstitute.org",
        "description": "Spot Silver prices one troy ounce of silver, combining precious-metal safe-haven demand with heavy industrial use in solar photovoltaics, EV electronics, and AI datacenter connectors.",
        "shares": 10e9,
        "pe": None,
        "forward_pe": None,
        "eps": None,
        "revenue": None,
        "net_income": None,
        "profit_margin": None,
        "roe": None,
        "debt_to_equity": None,
        "dividend_yield": 0.0,
        "beta": 0.45,
        "avg_volume": 92e6,
        "news_keywords": ["silver", "xag", "solar", "industrial metal", "precious"],
        "bull_points": [
            "Structural solar PV manufacturing deficit tightens annual physical supply.",
            "High gold-to-silver ratio signals potential catch-up volatility.",
        ],
        "bear_points": [
            "Higher drawdown beta than gold during industrial growth scares.",
        ],
        "curated_news": [
            ("Solar panel manufacturing accelerates industrial silver consumption forecast", "Reuters", "bullish", "Supply"),
            ("Silver tracks precious metals complex higher amid shifting rate outlook", "Bloomberg", "bullish", "Macro"),
        ],
    },
    "BINANCE:BTCUSDT": {
        "name": "Bitcoin / Tether (BTCUSDT)",
        "exchange": "CRYPTO",
        "sector": "Digital Assets",
        "industry": "Layer-1 Monetary Network",
        "hq": "Decentralized",
        "ceo": "Protocol",
        "founded": "2009",
        "employees": "—",
        "website": "https://bitcoin.org",
        "description": "Bitcoin is the largest decentralized peer-to-peer digital asset network secured by Proof-of-Work consensus with a hard-capped 21 million coin supply and broad institutional ETF access.",
        "shares": 19.75e6,
        "pe": None,
        "forward_pe": None,
        "eps": None,
        "revenue": None,
        "net_income": None,
        "profit_margin": None,
        "roe": None,
        "debt_to_equity": None,
        "dividend_yield": 0.0,
        "beta": 1.85,
        "avg_volume": 28.5e9,
        "news_keywords": ["bitcoin", "btc", "crypto", "etf", "halving", "binance", "digital asset"],
        "bull_points": [
            "Spot ETF inflows sustain institutional treasury and wealth-advisor adoption.",
            "Post-halving issuance reduction tightens liquid exchange supply.",
        ],
        "bear_points": [
            "Sharp sensitivity to global dollar liquidity and risk-off macro shocks.",
            "High realized volatility unsuitable for core operational runway cash.",
        ],
        "curated_news": [
            ("Spot Bitcoin ETFs record steady net institutional inflows this week", "Bloomberg", "bullish", "ETF Flows"),
            ("Exchange BTC reserves trend toward multi-year lows as long-term holders accumulate", "CoinDesk", "bullish", "On-Chain"),
            ("Macro traders monitor Fed liquidity commentary ahead of options expiry", "Reuters", "neutral", "Macro"),
        ],
    },
    "BINANCE:ETHUSDT": {
        "name": "Ethereum / Tether (ETHUSDT)",
        "exchange": "CRYPTO",
        "sector": "Digital Assets",
        "industry": "Smart Contract Platform",
        "hq": "Decentralized",
        "ceo": "Foundation",
        "founded": "2015",
        "employees": "—",
        "website": "https://ethereum.org",
        "description": "Ethereum is the leading programmable blockchain powering stablecoin settlement, decentralized finance (DeFi), tokenized real-world assets (RWAs), and Layer-2 rollup ecosystems.",
        "shares": 120.4e6,
        "pe": None,
        "forward_pe": None,
        "eps": None,
        "revenue": None,
        "net_income": None,
        "profit_margin": None,
        "roe": None,
        "debt_to_equity": None,
        "dividend_yield": 3.1,
        "beta": 2.05,
        "avg_volume": 14.2e9,
        "news_keywords": ["ethereum", "eth", "defi", "staking", "layer 2", "rollup", "stablecoin"],
        "bull_points": [
            "Dominant settlement layer for institutional stablecoins and RWA tokenization.",
            "Native staking yield plus EIP-1559 fee burn economics.",
        ],
        "bear_points": [
            "Layer-2 fee migration reduces near-term mainnet burn velocity.",
            "Active smart-contract competition from high-throughput Layer-1 chains.",
        ],
        "curated_news": [
            ("Tokenized Treasury assets on Ethereum cross new institutional adoption threshold", "CoinDesk", "bullish", "RWA"),
            ("Layer-2 transaction throughput hits record high with sub-cent user fees", "The Block", "bullish", "Scaling"),
        ],
    },
    "BINANCE:SOLUSDT": {
        "name": "Solana / Tether (SOLUSDT)",
        "exchange": "CRYPTO",
        "sector": "Digital Assets",
        "industry": "High-Throughput Layer-1",
        "hq": "Decentralized",
        "ceo": "Ecosystem",
        "founded": "2020",
        "employees": "—",
        "website": "https://solana.com",
        "description": "Solana is a high-speed monolithic blockchain designed for sub-second finality and ultra-low transaction costs across consumer apps, DePIN networks, and on-chain trading.",
        "shares": 468e6,
        "pe": None,
        "forward_pe": None,
        "eps": None,
        "revenue": None,
        "net_income": None,
        "profit_margin": None,
        "roe": None,
        "debt_to_equity": None,
        "dividend_yield": 0.0,
        "beta": 2.45,
        "avg_volume": 3.8e9,
        "news_keywords": ["solana", "sol", "depin", "dex", "crypto"],
        "bull_points": [
            "Leading daily active user growth and retail DEX trading volumes.",
            "Firedancer validator client upgrade expands network throughput headroom.",
        ],
        "bear_points": [
            "High cyclical volatility and beta to broader altcoin sentiment.",
        ],
        "curated_news": [
            ("Solana DEX trading volume leads peer networks for third straight week", "CoinDesk", "bullish", "DeFi"),
            ("DePIN hardware startups highlight sub-cent settlement advantage on Solana", "TechCrunch", "bullish", "Ecosystem"),
        ],
    },
    "SPY": {
        "name": "SPDR S&P 500 ETF Trust",
        "exchange": "NYSE",
        "sector": "Indices & ETFs",
        "industry": "US Large-Cap Blend",
        "hq": "New York, NY, USA",
        "ceo": "State Street Global Advisors",
        "founded": "1993",
        "employees": "—",
        "website": "https://ssga.com",
        "description": "SPY is the world's most liquid exchange-traded fund tracking the S&P 500 Index of 500 leading US large-cap companies across every major economic sector.",
        "shares": 960e6,
        "pe": 24.6,
        "forward_pe": 21.3,
        "eps": None,
        "revenue": None,
        "net_income": None,
        "profit_margin": None,
        "roe": None,
        "debt_to_equity": None,
        "dividend_yield": 1.24,
        "beta": 1.00,
        "avg_volume": 58.6e6,
        "news_keywords": ["s&p", "spy", "index", "equity", "fed", "earnings", "wall street"],
        "bull_points": [
            "Broad earnings growth across tech, healthcare, and financials.",
            "Unmatched liquidity and tightest bid-ask spread in equity markets.",
        ],
        "bear_points": [
            "Top-10 index concentration near historical highs increases mega-cap sensitivity.",
        ],
        "curated_news": [
            ("S&P 500 earnings season beats consensus estimates led by mega-cap margins", "CNBC", "bullish", "Earnings"),
            ("Fund managers track labor and inflation prints for rate-path clarity", "Bloomberg", "neutral", "Macro"),
        ],
    },
    "QQQ": {
        "name": "Invesco QQQ Trust (Nasdaq-100)",
        "exchange": "NASDAQ",
        "sector": "Indices & ETFs",
        "industry": "US Large-Cap Growth",
        "hq": "Downers Grove, IL, USA",
        "ceo": "Invesco",
        "founded": "1999",
        "employees": "—",
        "website": "https://invesco.com",
        "description": "QQQ tracks the Nasdaq-100 Index comprising the 100 largest non-financial companies listed on Nasdaq, heavily tilted toward global technology, AI, cloud, and biotech leaders.",
        "shares": 410e6,
        "pe": 31.8,
        "forward_pe": 26.4,
        "eps": None,
        "revenue": None,
        "net_income": None,
        "profit_margin": None,
        "roe": None,
        "debt_to_equity": None,
        "dividend_yield": 0.56,
        "beta": 1.18,
        "avg_volume": 36.4e6,
        "news_keywords": ["nasdaq", "qqq", "tech", "growth", "ai", "software"],
        "bull_points": [
            "Direct benchmark proxy for global AI, cloud, and SaaS valuation multiples.",
            "Strong free cash flow generation across top index constituents.",
        ],
        "bear_points": [
            "Higher duration sensitivity to long-term Treasury yield spikes.",
        ],
        "curated_news": [
            ("Nasdaq-100 leads global equity inflows on enterprise AI capex resilience", "Bloomberg", "bullish", "Flows"),
            ("Tech multiples stabilize as software earnings revisions turn positive", "Barron's", "bullish", "Valuation"),
        ],
    },
}


def _resolve_asset(ticker: str) -> Optional[Dict[str, Any]]:
    t = ticker.upper().strip()
    for cat, symbols in ASSET_CLASSES.items():
        if t in symbols:
            base = _INITIAL_BASES.get(t, {})
            profile = ASSET_PROFILES.get(t, {})
            live_price = get_price(t) or base.get("price", 100.0)
            return {
                "ticker": t,
                "category": cat,
                "display_name": symbols[t],
                "live_price": float(live_price),
                "change": float(base.get("change", 0.0)),
                "change_pct": float(base.get("change_pct", 0.0)),
                "profile": profile,
            }
    return None


def _get_default_profile(ticker: str, display_name: str, category: str) -> Dict[str, Any]:
    exchange_map = {
        "stocks": "NASDAQ",
        "materials": "METAL",
        "forex": "FX",
        "crypto": "CRYPTO",
        "indices": "NYSE",
    }
    return {
        "name": display_name,
        "exchange": exchange_map.get(category, "GLOBAL"),
        "sector": category.title(),
        "industry": f"{category.title()} Instrument",
        "hq": "Global Market",
        "ceo": "—",
        "founded": "—",
        "employees": "—",
        "website": "",
        "description": f"{display_name} ({ticker}) is actively tracked on FounderHQ Terminal for strategic monitoring, historical volatility evaluation, and treasury benchmarking.",
        "shares": 100e6 if category == "materials" else 500e6,
        "pe": 22.4 if category in ("stocks", "indices") else None,
        "forward_pe": 19.8 if category in ("stocks", "indices") else None,
        "eps": 4.15 if category == "stocks" else None,
        "revenue": None,
        "net_income": None,
        "profit_margin": None,
        "roe": None,
        "debt_to_equity": None,
        "dividend_yield": 0.0,
        "beta": 0.35 if category == "forex" else 1.1,
        "avg_volume": 12.5e6,
        "news_keywords": [ticker.lower().replace("oanda:", "").replace("binance:", ""), display_name.lower()],
        "bull_points": [
            "Liquid market depth enables clean price discovery and hedging.",
            "Useful macro indicator for founder fundraising and runway planning.",
        ],
        "bear_points": [
            "Exposed to shifting central bank rate policy and macro liquidity cycles.",
        ],
        "curated_news": [
            (f"{display_name} holds active trading range amid evolving macro sentiment", "Reuters", "neutral", "Markets"),
            (f"Institutional desks monitor key technical levels for {display_name}", "Bloomberg", "bullish", "Technicals"),
        ],
    }


def _seed_from_string(key: str) -> int:
    return int(hashlib.sha256(key.encode("utf-8")).hexdigest()[:12], 16)


def _timeframe_config(timeframe: str) -> Dict[str, Any]:
    tf = timeframe.upper()
    configs = {
        "1D": {"bars": 78, "step_minutes": 5, "vol": 0.0028, "drift": 0.00018, "finnhub_res": "5", "lookback_sec": 86400 * 2},
        "1W": {"bars": 56, "step_minutes": 180, "vol": 0.0065, "drift": 0.0006, "finnhub_res": "60", "lookback_sec": 86400 * 7},
        "1M": {"bars": 30, "step_minutes": 1440, "vol": 0.017, "drift": 0.0014, "finnhub_res": "D", "lookback_sec": 86400 * 32},
        "3M": {"bars": 65, "step_minutes": 1440, "vol": 0.018, "drift": 0.0016, "finnhub_res": "D", "lookback_sec": 86400 * 95},
        "6M": {"bars": 90, "step_minutes": 2880, "vol": 0.023, "drift": 0.0021, "finnhub_res": "D", "lookback_sec": 86400 * 185},
        "1Y": {"bars": 120, "step_minutes": 4320, "vol": 0.027, "drift": 0.0028, "finnhub_res": "W", "lookback_sec": 86400 * 370},
        "ALL": {"bars": 100, "step_minutes": 21600, "vol": 0.052, "drift": 0.009, "finnhub_res": "M", "lookback_sec": 86400 * 365 * 5},
    }
    return configs.get(tf, configs["1M"])


async def _fetch_finnhub_candles(ticker: str, timeframe: str) -> Optional[List[Dict[str, Any]]]:
    api_key = os.getenv("FINHUB_API_KEY")
    if not api_key or ticker.startswith("X"):
        return None
    cfg = _timeframe_config(timeframe)
    now_ts = int(datetime.now(timezone.utc).timestamp())
    from_ts = now_ts - cfg["lookback_sec"]
    endpoint = "crypto/candle" if ticker.startswith("BINANCE:") else "forex/candle" if ticker.startswith("OANDA:") else "stock/candle"
    url = f"https://finnhub.io/api/v1/{endpoint}?symbol={ticker}&resolution={cfg['finnhub_res']}&from={from_ts}&to={now_ts}&token={api_key}"
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(url)
            if resp.status_code != 200:
                return None
            data = resp.json()
            if data.get("s") != "ok" or not data.get("t"):
                return None
            candles = []
            for i in range(len(data["t"])):
                ts = int(data["t"][i])
                candles.append({
                    "time": ts,
                    "date": datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%d %H:%M" if timeframe in ("1D", "1W") else "%Y-%m-%d"),
                    "open": round(float(data["o"][i]), 4),
                    "high": round(float(data["h"][i]), 4),
                    "low": round(float(data["l"][i]), 4),
                    "close": round(float(data["c"][i]), 4),
                    "volume": int(data["v"][i]) if data.get("v") else 0,
                })
            return candles if len(candles) >= 5 else None
    except Exception:
        return None


def generate_ohlcv_series(
    ticker: str,
    timeframe: str,
    live_price: float,
    category: str = "stocks",
    avg_volume: float = 15e6,
) -> List[Dict[str, Any]]:
    """Deterministic OHLCV series ending exactly at live_price."""
    cfg = _timeframe_config(timeframe)
    rng = random.Random(_seed_from_string(f"{ticker}:{timeframe.upper()}"))
    bars = cfg["bars"]
    vol = cfg["vol"]
    if category == "forex":
        vol *= 0.25
    elif category == "crypto":
        vol *= 1.65
    elif category == "materials":
        vol *= 0.65

    # Random walk backward from 1.0 then normalize to live_price
    closes_norm = [1.0]
    for _ in range(bars - 1):
        shock = rng.gauss(cfg["drift"], vol)
        prev = closes_norm[-1]
        closes_norm.append(max(0.18, prev / (1.0 + shock)))
    closes_norm.reverse()

    decimals = 4 if (category == "forex" or live_price < 5) else 2
    now = datetime.now(timezone.utc).replace(second=0, microsecond=0)
    candles: List[Dict[str, Any]] = []

    for i, mult in enumerate(closes_norm):
        bar_dt = now - timedelta(minutes=cfg["step_minutes"] * (bars - 1 - i))
        ts = int(bar_dt.timestamp())
        close_px = round(live_price * mult, decimals)
        if i == bars - 1:
            close_px = round(live_price, decimals)
        open_px = candles[-1]["close"] if candles else round(close_px * (1 + rng.gauss(0, vol * 0.45)), decimals)
        body_max = max(open_px, close_px)
        body_min = min(open_px, close_px)
        wick_up = abs(rng.gauss(0, vol * 0.55)) * close_px
        wick_dn = abs(rng.gauss(0, vol * 0.55)) * close_px
        high_px = round(body_max + wick_up, decimals)
        low_px = round(max(0.0001, body_min - wick_dn), decimals)
        vol_factor = 0.6 + abs(close_px - open_px) / max(open_px, 0.0001) * 18 + rng.random() * 0.8
        volume = int((avg_volume / max(1, bars / 30)) * vol_factor * (0.04 if timeframe == "1D" else 1.0))

        fmt_date = bar_dt.strftime("%Y-%m-%d %H:%M" if timeframe in ("1D", "1W") else "%Y-%m-%d")
        candles.append({
            "time": ts,
            "date": fmt_date,
            "open": open_px,
            "high": high_px,
            "low": low_px,
            "close": close_px,
            "volume": max(1000, volume),
        })
    return candles


def _sma(values: List[float], period: int) -> Optional[float]:
    if len(values) < period:
        return None
    return sum(values[-period:]) / period


def _ema(values: List[float], period: int) -> Optional[float]:
    if len(values) < period:
        return None
    k = 2 / (period + 1)
    ema = sum(values[:period]) / period
    for v in values[period:]:
        ema = v * k + ema * (1 - k)
    return ema


def _rsi(values: List[float], period: int = 14) -> float:
    if len(values) < period + 1:
        return 50.0
    gains = []
    losses = []
    for i in range(1, len(values)):
        diff = values[i] - values[i - 1]
        gains.append(max(0.0, diff))
        losses.append(max(0.0, -diff))
    avg_gain = sum(gains[-period:]) / period
    avg_loss = sum(losses[-period:]) / period
    if avg_loss == 0:
        return 100.0
    rs = avg_gain / avg_loss
    return 100.0 - (100.0 / (1.0 + rs))


def compute_history_stats(candles: List[Dict[str, Any]]) -> Dict[str, Any]:
    if not candles:
        return {}
    closes = [c["close"] for c in candles]
    highs = [c["high"] for c in candles]
    lows = [c["low"] for c in candles]
    vols = [c["volume"] for c in candles]
    start = closes[0]
    end = closes[-1]
    pct_change = ((end - start) / start * 100) if start > 0 else 0.0

    returns = []
    best_day = -999.0
    worst_day = 999.0
    for i in range(1, len(closes)):
        if closes[i - 1] > 0:
            r = (closes[i] - closes[i - 1]) / closes[i - 1] * 100
            returns.append(r)
            best_day = max(best_day, r)
            worst_day = min(worst_day, r)
    mean_r = sum(returns) / len(returns) if returns else 0.0
    variance = sum((r - mean_r) ** 2 for r in returns) / len(returns) if returns else 0.0
    volatility = math.sqrt(variance)

    return {
        "period_open": round(start, 4),
        "period_close": round(end, 4),
        "period_high": round(max(highs), 4),
        "period_low": round(min(lows), 4),
        "period_return_pct": round(pct_change, 2),
        "avg_volume": int(sum(vols) / len(vols)) if vols else 0,
        "total_volume": int(sum(vols)),
        "volatility_pct": round(volatility, 2),
        "best_bar_pct": round(best_day if best_day > -999 else 0.0, 2),
        "worst_bar_pct": round(worst_day if worst_day < 999 else 0.0, 2),
    }


def compute_ai_recommendation(
    ticker: str,
    live_price: float,
    candles: List[Dict[str, Any]],
    profile: Dict[str, Any],
    category: str,
) -> Dict[str, Any]:
    closes = [c["close"] for c in candles]
    highs = [c["high"] for c in candles]
    lows = [c["low"] for c in candles]
    decimals = 4 if (category == "forex" or live_price < 5) else 2

    # --- Moving Averages Signals ---
    ma_specs = [
        ("EMA (10)", _ema(closes, 10)),
        ("SMA (10)", _sma(closes, 10)),
        ("EMA (20)", _ema(closes, 20)),
        ("SMA (20)", _sma(closes, 20)),
        ("EMA (50)", _ema(closes, 50)),
        ("SMA (50)", _sma(closes, 50)),
        ("SMA (100)", _sma(closes, min(len(closes), 100))),
    ]
    ma_rows = []
    ma_buy = ma_sell = ma_neutral = 0
    for name, val in ma_specs:
        if val is None:
            continue
        diff_pct = (live_price - val) / val * 100 if val else 0.0
        if diff_pct > 0.25:
            sig = "BUY"
            ma_buy += 1
        elif diff_pct < -0.25:
            sig = "SELL"
            ma_sell += 1
        else:
            sig = "NEUTRAL"
            ma_neutral += 1
        ma_rows.append({"name": name, "value": round(val, decimals), "action": sig})

    # --- Oscillator Signals ---
    rsi_val = _rsi(closes, 14)
    ema12 = _ema(closes, 12) or live_price
    ema26 = _ema(closes, 26) or live_price
    macd_val = ema12 - ema26
    mom_val = closes[-1] - closes[-min(10, len(closes))]
    recent_high = max(highs[-14:]) if len(highs) >= 14 else max(highs)
    recent_low = min(lows[-14:]) if len(lows) >= 14 else min(lows)
    stoch_k = ((live_price - recent_low) / max(0.0001, recent_high - recent_low)) * 100
    cci_proxy = ((live_price - (_sma(closes, 20) or live_price)) / max(0.0001, live_price * 0.015)) * 100
    williams_r = -100 + stoch_k

    osc_specs = [
        ("RSI (14)", round(rsi_val, 2), "BUY" if rsi_val < 38 else "SELL" if rsi_val > 68 else "NEUTRAL"),
        ("Stochastic %K (14)", round(stoch_k, 2), "BUY" if stoch_k < 25 else "SELL" if stoch_k > 80 else "NEUTRAL"),
        ("MACD Level (12, 26)", round(macd_val, decimals), "BUY" if macd_val > 0 else "SELL" if macd_val < 0 else "NEUTRAL"),
        ("Momentum (10)", round(mom_val, decimals), "BUY" if mom_val > 0 else "SELL" if mom_val < 0 else "NEUTRAL"),
        ("Williams %R (14)", round(williams_r, 2), "BUY" if williams_r < -80 else "SELL" if williams_r > -20 else "NEUTRAL"),
        ("CCI (20)", round(cci_proxy, 2), "BUY" if cci_proxy < -100 else "SELL" if cci_proxy > 100 else "NEUTRAL"),
    ]
    osc_rows = [{"name": n, "value": v, "action": a} for n, v, a in osc_specs]
    osc_buy = sum(1 for _, _, a in osc_specs if a == "BUY")
    osc_sell = sum(1 for _, _, a in osc_specs if a == "SELL")
    osc_neutral = sum(1 for _, _, a in osc_specs if a == "NEUTRAL")

    # --- Overall Consensus ---
    total_buy = ma_buy + osc_buy
    total_sell = ma_sell + osc_sell
    total_neutral = ma_neutral + osc_neutral
    total_signals = max(1, total_buy + total_sell + total_neutral)
    net_score = (total_buy - total_sell) / total_signals  # -1..+1

    if net_score >= 0.42:
        rating = "STRONG BUY"
    elif net_score >= 0.14:
        rating = "BUY"
    elif net_score <= -0.42:
        rating = "STRONG SELL"
    elif net_score <= -0.14:
        rating = "SELL"
    else:
        rating = "NEUTRAL"

    confidence = min(94, max(54, int(58 + abs(net_score) * 38)))

    # Target prices anchored to live_price & consensus
    upside_base = 0.14 if rating == "STRONG BUY" else 0.08 if rating == "BUY" else 0.02 if rating == "NEUTRAL" else -0.06 if rating == "SELL" else -0.12
    target_avg = round(live_price * (1 + upside_base), decimals)
    target_high = round(live_price * (1 + max(0.06, upside_base + 0.14)), decimals)
    target_low = round(live_price * (1 + min(-0.04, upside_base - 0.11)), decimals)
    upside_pct = round(((target_avg - live_price) / live_price) * 100, 1) if live_price else 0.0

    # Key pivot levels
    pivot_h = max(highs[-20:]) if highs else live_price * 1.03
    pivot_l = min(lows[-20:]) if lows else live_price * 0.97
    pivot = (pivot_h + pivot_l + live_price) / 3
    r1 = 2 * pivot - pivot_l
    r2 = pivot + (pivot_h - pivot_l)
    s1 = 2 * pivot - pivot_h
    s2 = pivot - (pivot_h - pivot_l)

    if rating in ("STRONG BUY", "BUY"):
        headline_summary = f"AI models tilt constructive on {profile.get('name', ticker)} with {total_buy}/{total_signals} technical indicators flashing Buy and price holding above key moving averages."
    elif rating in ("STRONG SELL", "SELL"):
        headline_summary = f"AI models advise caution on {profile.get('name', ticker)} as {total_sell}/{total_signals} indicators signal near-term distribution below short-term trend resistance."
    else:
        headline_summary = f"AI models show balanced consolidation on {profile.get('name', ticker)} ({total_buy} Buy / {total_neutral} Neutral / {total_sell} Sell). Await breakout above R1 or support retest near S1."

    risk_score = "High" if (profile.get("beta") or 1.0) >= 1.55 else "Moderate" if (profile.get("beta") or 1.0) >= 0.85 else "Low"
    treasury_note = (
        "Inflation hedge / reserve buffer candidate. Suitable up to 10–15% of non-operating surplus."
        if category == "materials"
        else "Keep speculative exposure strictly capped (<2% of treasury); monitor macro liquidity."
        if category == "crypto"
        else "Benchmark exposure ideal for surplus cash staging; watch yield curve and earnings momentum."
        if category == "indices"
        else "Hedge cross-border payroll & SaaS vendor exposure using rolling 6-month forward bands."
        if category == "forex"
        else "Core sector benchmark for founders; maintain max 5–10% treasury exposure outside operating runway."
    )

    return {
        "rating": rating,
        "confidence": confidence,
        "score": round(net_score, 3),  # -1 to +1
        "summary_text": headline_summary,
        "target_low": target_low,
        "target_avg": target_avg,
        "target_high": target_high,
        "upside_pct": upside_pct,
        "risk_level": risk_score,
        "horizon": "3–6 Months",
        "treasury_note": treasury_note,
        "counts": {
            "summary": {"buy": total_buy, "neutral": total_neutral, "sell": total_sell},
            "oscillators": {"buy": osc_buy, "neutral": osc_neutral, "sell": osc_sell},
            "moving_averages": {"buy": ma_buy, "neutral": ma_neutral, "sell": ma_sell},
        },
        "oscillators": osc_rows,
        "moving_averages": ma_rows,
        "levels": {
            "r2": round(r2, decimals),
            "r1": round(r1, decimals),
            "pivot": round(pivot, decimals),
            "s1": round(s1, decimals),
            "s2": round(s2, decimals),
        },
        "bull_case": profile.get("bull_points", []),
        "bear_case": profile.get("bear_points", []),
    }


async def fetch_company_news(ticker: str, profile: Dict[str, Any], cached_articles: List[dict]) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    api_key = os.getenv("FINHUB_API_KEY")

    # 1. Live Finnhub company-news (for standard equities/ETFs)
    if api_key and ":" not in ticker and not ticker.startswith("X"):
        now = datetime.now(timezone.utc)
        from_date = (now - timedelta(days=14)).strftime("%Y-%m-%d")
        to_date = now.strftime("%Y-%m-%d")
        url = f"https://finnhub.io/api/v1/company-news?symbol={ticker}&from={from_date}&to={to_date}&token={api_key}"
        try:
            async with httpx.AsyncClient(timeout=4.5) as client:
                resp = await client.get(url)
                if resp.status_code == 200:
                    for raw in (resp.json() or [])[:6]:
                        ts = raw.get("datetime")
                        pub = datetime.fromtimestamp(ts, tz=timezone.utc).isoformat() if ts else now.isoformat()
                        headline = raw.get("headline", "")
                        if not headline:
                            continue
                        low_txt = headline.lower()
                        sent = "bullish" if any(w in low_txt for w in ("beat", "surge", "rise", "up", "record", "growth", "buy", "launch", "expand")) else "bearish" if any(w in low_txt for w in ("fall", "drop", "miss", "cut", "lawsuit", "probe", "down", "loss", "fine")) else "neutral"
                        items.append({
                            "id": f"fh-{raw.get('id', hashlib.md5(headline.encode()).hexdigest()[:10])}",
                            "title": headline,
                            "source": raw.get("source", "Finnhub"),
                            "summary": (raw.get("summary") or "")[:240],
                            "url": raw.get("url", "#"),
                            "image_url": raw.get("image") or "",
                            "sentiment": sent,
                            "tag": "Market Wire",
                            "published_at": pub,
                        })
        except Exception:
            pass

    # 2. Filter FounderHQ scraped RSS/global news matching company keywords
    keywords = [k.lower() for k in profile.get("news_keywords", [ticker.lower()])]
    for art in cached_articles or []:
        is_dict = isinstance(art, dict)
        title = art.get("title", "") if is_dict else getattr(art, "title", "")
        summary = (art.get("summary") or "") if is_dict else (getattr(art, "summary", "") or "")
        blob = f"{title} {summary}".lower()
        if any(len(k) >= 3 and k in blob for k in keywords):
            raw_sent = ((art.get("sentiment_label") if is_dict else getattr(art, "sentiment_label", "neutral")) or "neutral").lower()
            sent = "bullish" if raw_sent in ("positive", "bullish") else "bearish" if raw_sent in ("negative", "bearish") else "neutral"
            pub_raw = art.get("published_at") if is_dict else getattr(art, "published_at", None)
            pub_iso = pub_raw.isoformat() if isinstance(pub_raw, datetime) else str(pub_raw or datetime.now(timezone.utc).isoformat())
            items.append({
                "id": str(art.get("id") if is_dict else getattr(art, "id", "")),
                "title": title,
                "source": (art.get("source") if is_dict else getattr(art, "source", "News")) or "News",
                "summary": summary[:220],
                "url": (art.get("url") if is_dict else getattr(art, "url", "#")) or "#",
                "image_url": (art.get("image_url") if is_dict else getattr(art, "image_url", "")) or "",
                "sentiment": sent,
                "tag": "Ecosystem Intel",
                "published_at": pub_iso,
            })

    # 3. Curated company-specific catalysts so every ticker always has rich relevant headlines
    now = datetime.now(timezone.utc)
    seen_titles = {i["title"].lower() for i in items}
    for idx, (headline, src, sent, tag) in enumerate(profile.get("curated_news", [])):
        if headline.lower() in seen_titles:
            continue
        pub_dt = now - timedelta(hours=idx * 7 + 2)
        items.append({
            "id": f"cur-{ticker}-{idx}",
            "title": headline,
            "source": src,
            "summary": f"Key catalyst impacting {profile.get('name', ticker)} ({ticker}) across {tag.lower()} and institutional positioning.",
            "url": profile.get("website") or "#",
            "image_url": "",
            "sentiment": sent,
            "tag": tag,
            "published_at": pub_dt.isoformat(),
        })

    return items[:10]


async def get_stock_history_payload(ticker: str, timeframe: str = "1M") -> Optional[Dict[str, Any]]:
    asset = _resolve_asset(ticker)
    if not asset:
        return None
    profile = asset["profile"] or _get_default_profile(asset["ticker"], asset["display_name"], asset["category"])
    tf = timeframe.upper()
    candles = await _fetch_finnhub_candles(asset["ticker"], tf)
    source = "finnhub"
    if not candles:
        candles = generate_ohlcv_series(
            asset["ticker"],
            tf,
            asset["live_price"],
            category=asset["category"],
            avg_volume=float(profile.get("avg_volume") or 15e6),
        )
        source = "synthesized_anchored"
    stats = compute_history_stats(candles)
    return {
        "ticker": asset["ticker"],
        "timeframe": tf,
        "source": source,
        "candles": candles,
        "stats": stats,
    }


async def get_stock_overview_bundle(ticker: str, timeframe: str = "1M", cached_articles: Optional[List[dict]] = None) -> Optional[Dict[str, Any]]:
    asset = _resolve_asset(ticker)
    if not asset:
        return None
    t = asset["ticker"]
    cat = asset["category"]
    live_price = asset["live_price"]
    profile = asset["profile"] or _get_default_profile(t, asset["display_name"], cat)

    # Fetch requested timeframe candles + 1Y series for 52W range & AI technicals
    history = await get_stock_history_payload(t, timeframe)
    one_year = history if timeframe.upper() == "1Y" else await get_stock_history_payload(t, "1Y")
    candles_1y = one_year["candles"] if one_year else (history["candles"] if history else [])
    candles_tf = history["candles"] if history else []

    high_52w = max((c["high"] for c in candles_1y), default=live_price * 1.18)
    low_52w = min((c["low"] for c in candles_1y), default=live_price * 0.76)

    shares = float(profile.get("shares") or 0)
    mkt_cap = live_price * shares if shares > 0 else None

    # Performance across horizons using deterministic anchor ratios
    def _calc_perf(bars_slice: List[Dict[str, Any]]) -> float:
        if len(bars_slice) < 2 or bars_slice[0]["close"] <= 0:
            return asset["change_pct"]
        return round((bars_slice[-1]["close"] - bars_slice[0]["close"]) / bars_slice[0]["close"] * 100, 2)

    perf = {
        "1D": round(asset["change_pct"], 2),
        "1W": _calc_perf(candles_1y[-3:]) if len(candles_1y) >= 3 else round(asset["change_pct"] * 1.6, 2),
        "1M": _calc_perf(candles_1y[-10:]) if len(candles_1y) >= 10 else round(asset["change_pct"] * 3.1, 2),
        "3M": _calc_perf(candles_1y[-30:]) if len(candles_1y) >= 30 else round(asset["change_pct"] * 5.2, 2),
        "6M": _calc_perf(candles_1y[-60:]) if len(candles_1y) >= 60 else round(asset["change_pct"] * 7.4, 2),
        "1Y": _calc_perf(candles_1y) if candles_1y else round(asset["change_pct"] * 9.0, 2),
    }

    ai_rec = compute_ai_recommendation(t, live_price, candles_1y if len(candles_1y) >= 20 else candles_tf, profile, cat)
    news_items = await fetch_company_news(t, profile, cached_articles or [])

    return {
        "ticker": t,
        "name": profile.get("name", asset["display_name"]),
        "display_name": asset["display_name"],
        "category": cat,
        "exchange": profile.get("exchange", "GLOBAL"),
        "price": live_price,
        "change": asset["change"],
        "change_pct": asset["change_pct"],
        "info": {
            "sector": profile.get("sector", cat.title()),
            "industry": profile.get("industry", cat.title()),
            "hq": profile.get("hq", "—"),
            "ceo": profile.get("ceo", "—"),
            "founded": profile.get("founded", "—"),
            "employees": profile.get("employees", "—"),
            "website": profile.get("website", ""),
            "description": profile.get("description", ""),
            "market_cap": mkt_cap,
            "shares_outstanding": shares or None,
            "pe_ratio": profile.get("pe"),
            "forward_pe": profile.get("forward_pe"),
            "eps": profile.get("eps"),
            "revenue": profile.get("revenue"),
            "net_income": profile.get("net_income"),
            "profit_margin": profile.get("profit_margin"),
            "roe": profile.get("roe"),
            "debt_to_equity": profile.get("debt_to_equity"),
            "dividend_yield": profile.get("dividend_yield"),
            "beta": profile.get("beta"),
            "avg_volume": profile.get("avg_volume"),
            "high_52w": round(high_52w, 4 if (cat == "forex" or live_price < 5) else 2),
            "low_52w": round(low_52w, 4 if (cat == "forex" or live_price < 5) else 2),
            "performance": perf,
        },
        "history": history,
        "ai_recommendation": ai_rec,
        "news": news_items,
    }
