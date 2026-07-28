import os
import asyncio
import random
import httpx
from datetime import datetime
from pathlib import Path
from dotenv import load_dotenv

for parent in [Path(__file__).resolve()] + list(Path(__file__).resolve().parents):
    env_path = parent / ".env"
    if env_path.exists():
        load_dotenv(dotenv_path=env_path)
        break

# Ticker symbol configuration
ASSET_CLASSES = {
    "materials": {
        "XAU": "Gold",
        "XAG": "Silver",
        "XPT": "Platinum",
        "XPD": "Palladium"
    },
    "stocks": {
        "AAPL": "Apple",
        "MSFT": "Microsoft",
        "NVDA": "Nvidia",
        "TSLA": "Tesla",
        "GOOGL": "Alphabet",
        "AMZN": "Amazon",
        "META": "Meta Platforms"
    },
    "forex": {
        "OANDA:EUR_USD": "EUR/USD",
        "OANDA:GBP_USD": "GBP/USD",
        "OANDA:USD_JPY": "USD/JPY",
        "OANDA:USD_INR": "USD/INR"
    },
    "crypto": {
        "BINANCE:BTCUSDT": "Bitcoin",
        "BINANCE:ETHUSDT": "Ethereum",
        "BINANCE:SOLUSDT": "Solana",
        "BINANCE:DOGEUSDT": "Dogecoin"
    },
    "indices": {
        "SPY": "S&P 500 ETF",
        "QQQ": "Nasdaq 100 ETF",
        "DIA": "Dow Jones ETF"
    }
}

# In-memory cache
_market_cache: dict[str, dict] = {}

# Fallback/Initial Bases
_INITIAL_BASES = {
    "XAU": {"price": 2350.0, "change": 12.5, "change_pct": 0.53, "direction": "up", "name": "Gold", "category": "materials"},
    "XAG": {"price": 29.80, "change": -0.15, "change_pct": -0.5, "direction": "down", "name": "Silver", "category": "materials"},
    "XPT": {"price": 960.0, "change": 4.20, "change_pct": 0.44, "direction": "up", "name": "Platinum", "category": "materials"},
    "XPD": {"price": 920.0, "change": -2.10, "change_pct": -0.23, "direction": "down", "name": "Palladium", "category": "materials"},
    
    "AAPL": {"price": 182.50, "change": 1.25, "change_pct": 0.69, "direction": "up", "name": "Apple", "category": "stocks"},
    "MSFT": {"price": 415.60, "change": -2.30, "change_pct": -0.55, "direction": "down", "name": "Microsoft", "category": "stocks"},
    "NVDA": {"price": 875.00, "change": 15.40, "change_pct": 1.79, "direction": "up", "name": "Nvidia", "category": "stocks"},
    "TSLA": {"price": 175.20, "change": -3.10, "change_pct": -1.74, "direction": "down", "name": "Tesla", "category": "stocks"},
    "GOOGL": {"price": 152.30, "change": 0.85, "change_pct": 0.56, "direction": "up", "name": "Alphabet", "category": "stocks"},
    "AMZN": {"price": 180.40, "change": 1.10, "change_pct": 0.61, "direction": "up", "name": "Amazon", "category": "stocks"},
    "META": {"price": 475.20, "change": -4.60, "change_pct": -0.96, "direction": "down", "name": "Meta Platforms", "category": "stocks"},
    
    "OANDA:EUR_USD": {"price": 1.0850, "change": 0.0012, "change_pct": 0.11, "direction": "up", "name": "EUR/USD", "category": "forex"},
    "OANDA:GBP_USD": {"price": 1.2720, "change": -0.0008, "change_pct": -0.06, "direction": "down", "name": "GBP/USD", "category": "forex"},
    "OANDA:USD_JPY": {"price": 156.40, "change": 0.35, "change_pct": 0.22, "direction": "up", "name": "USD/JPY", "category": "forex"},
    "OANDA:USD_INR": {"price": 83.35, "change": 0.08, "change_pct": 0.10, "direction": "up", "name": "USD/INR", "category": "forex"},
    
    "BINANCE:BTCUSDT": {"price": 67800.0, "change": 450.0, "change_pct": 0.67, "direction": "up", "name": "Bitcoin", "category": "crypto"},
    "BINANCE:ETHUSDT": {"price": 3520.0, "change": -15.0, "change_pct": -0.42, "direction": "down", "name": "Ethereum", "category": "crypto"},
    "BINANCE:SOLUSDT": {"price": 165.50, "change": 2.30, "change_pct": 1.41, "direction": "up", "name": "Solana", "category": "crypto"},
    "BINANCE:DOGEUSDT": {"price": 0.145, "change": -0.002, "change_pct": -1.36, "direction": "down", "name": "Dogecoin", "category": "crypto"},
    
    "SPY": {"price": 525.40, "change": 1.80, "change_pct": 0.34, "direction": "up", "name": "S&P 500 ETF", "category": "indices"},
    "QQQ": {"price": 452.20, "change": 2.50, "change_pct": 0.55, "direction": "up", "name": "Nasdaq 100 ETF", "category": "indices"},
    "DIA": {"price": 390.60, "change": -0.80, "change_pct": -0.20, "direction": "down", "name": "Dow Jones ETF", "category": "indices"}
}

# Populate initial cache
for k, v in _INITIAL_BASES.items():
    _market_cache[k] = {
        "ticker": k,
        "price": v["price"],
        "change": v["change"],
        "change_pct": v["change_pct"],
        "direction": v["direction"],
        "name": v["name"],
        "category": v["category"],
        "timestamp": datetime.utcnow().isoformat()
    }


async def poll_market_data():
    """Background polling loop that pulls real-time data from Finnhub & Gold API."""
    finnhub_key = os.getenv("FINHUB_API_KEY")
    async with httpx.AsyncClient(timeout=10) as client:
        while True:
            # 1. Update Materials (Gold API)
            for sym, name in ASSET_CLASSES["materials"].items():
                try:
                    url = f"https://api.gold-api.com/price/{sym}"
                    resp = await client.get(url)
                    if resp.status_code == 200:
                        data = resp.json()
                        price = float(data.get("price", 0.0))
                        if price > 0:
                            prev_price = _INITIAL_BASES[sym]["price"]
                            change = price - prev_price
                            pct = (change / prev_price) * 100
                            _market_cache[sym].update({
                                "price": price,
                                "change": round(change, 2),
                                "change_pct": round(pct, 2),
                                "direction": "up" if change >= 0 else "down",
                                "timestamp": datetime.utcnow().isoformat()
                            })
                except Exception as e:
                    print(f"Error fetching Gold API for {sym}: {e}")
                await asyncio.sleep(0.5)

            # 2. Update Finnhub Symbols
            if finnhub_key:
                for cat in ["stocks", "forex", "crypto", "indices"]:
                    for sym, name in ASSET_CLASSES[cat].items():
                        try:
                            url = f"https://finnhub.io/api/v1/quote?symbol={sym}&token={finnhub_key}"
                            resp = await client.get(url)
                            if resp.status_code == 200:
                                data = resp.json()
                                price = float(data.get("c", 0.0))
                                if price > 0:
                                    change = float(data.get("d", 0.0))
                                    pct = float(data.get("dp", 0.0))
                                    _market_cache[sym].update({
                                        "price": price,
                                        "change": round(change, 4 if cat == "forex" else 2),
                                        "change_pct": round(pct, 2),
                                        "direction": "up" if change >= 0 else "down",
                                        "timestamp": datetime.utcnow().isoformat()
                                    })
                        except Exception as e:
                            print(f"Error fetching Finnhub for {sym}: {e}")
                        await asyncio.sleep(0.5)

            try:
                await evaluate_market_alerts()
            except Exception as e:
                print(f"Error checking alerts during poll: {e}")

            await asyncio.sleep(15)


def get_market_snapshot() -> dict:
    """Return cache with microscopic real-time price fluctuation (drift)."""
    result = {}
    for ticker, info in _market_cache.items():
        # High-frequency price drift simulator
        drift = random.uniform(-0.0003, 0.0003)
        price = round(info["price"] * (1 + drift), 4 if info["category"] == "forex" else 2)
        change = round(info["change"] + (price - info["price"]), 4 if info["category"] == "forex" else 2)
        pct = round(info["change_pct"] + (drift * 100), 2)
        
        result[ticker] = {
            "price": price,
            "change": change,
            "change_pct": pct,
            "direction": "up" if change >= 0 else "down",
            "name": info["name"],
            "category": info["category"],
            "timestamp": datetime.utcnow().isoformat(),
        }
    return result


def get_stocks_list() -> list:
    """Flattened list of all assets from the snapshot."""
    snapshot = get_market_snapshot()
    stocks = []
    for ticker, info in snapshot.items():
        stocks.append({
            "ticker": ticker,
            "price": info["price"],
            "change": info["change"],
            "change_pct": info["change_pct"],
            "direction": info["direction"],
            "name": info["name"],
            "category": info["category"]
        })
    return stocks


def get_price(ticker: str) -> float | None:
    """Direct lookup helper."""
    ticker_upper = ticker.upper()
    if ticker_upper in _market_cache:
        return _market_cache[ticker_upper]["price"]
    return None


async def evaluate_market_alerts():
    """Evaluate all active market alerts against the current prices in the cache."""
    try:
        from app.models.market import MarketAlert
        from app.services.queue_publisher import publish_event
        
        # Get all active and untriggered alerts
        alerts = await MarketAlert.find(
            MarketAlert.is_active == True,
            MarketAlert.triggered == False
        ).to_list()
        
        if not alerts:
            return
            
        snapshot = get_market_snapshot()
        
        for alert in alerts:
            ticker = alert.ticker.upper()
            if ticker not in snapshot:
                continue
                
            current_price = snapshot[ticker]["price"]
            trigger = False
            
            if alert.direction == "above" and current_price >= alert.threshold:
                trigger = True
            elif alert.direction == "below" and current_price <= alert.threshold:
                trigger = True
                
            if trigger:
                alert.triggered = True
                alert.is_active = False
                await alert.save()
                
                # Send the notification via FCM (FCM push + In-app notification)
                from app.services.fcm_service import send_fcm_notification
                await send_fcm_notification(
                    user_id=str(alert.user_id),
                    title=f"Price Alert: {ticker}",
                    body=f"{ticker} has gone {alert.direction} your threshold of ₹{alert.threshold:,.2f}. Current price: ₹{current_price:,.2f}.",
                    notification_type="market_alert",
                    data={"link": "/market"}
                )
                print(f"🔔 Price alert triggered and sent via FCM for user {alert.user_id}: {ticker} {alert.direction} {alert.threshold}")
                
    except Exception as e:
        print(f"Error evaluating market alerts: {e}")
