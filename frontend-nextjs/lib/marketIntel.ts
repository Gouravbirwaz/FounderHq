export interface CandleBar {
    time: number;
    date: string;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
}

export interface HistoryStats {
    period_open: number;
    period_close: number;
    period_high: number;
    period_low: number;
    period_return_pct: number;
    avg_volume: number;
    total_volume: number;
    volatility_pct: number;
    best_bar_pct: number;
    worst_bar_pct: number;
}

export interface HistoryPayload {
    ticker: string;
    timeframe: string;
    source: string;
    candles: CandleBar[];
    stats: HistoryStats;
}

export interface IndicatorSignalRow {
    name: string;
    value: number;
    action: "BUY" | "SELL" | "NEUTRAL";
}

export interface SignalCount {
    buy: number;
    neutral: number;
    sell: number;
}

export interface AIRecommendation {
    rating: "STRONG BUY" | "BUY" | "NEUTRAL" | "SELL" | "STRONG SELL";
    confidence: number;
    score: number;
    summary_text: string;
    target_low: number;
    target_avg: number;
    target_high: number;
    upside_pct: number;
    risk_level: string;
    horizon: string;
    treasury_note: string;
    counts: {
        summary: SignalCount;
        oscillators: SignalCount;
        moving_averages: SignalCount;
    };
    oscillators: IndicatorSignalRow[];
    moving_averages: IndicatorSignalRow[];
    levels: {
        r2: number;
        r1: number;
        pivot: number;
        s1: number;
        s2: number;
    };
    bull_case: string[];
    bear_case: string[];
}

export interface StockNewsItem {
    id: string;
    title: string;
    source: string;
    summary: string;
    url: string;
    image_url?: string;
    sentiment: "bullish" | "bearish" | "neutral";
    tag: string;
    published_at: string;
}

export interface StockInfoData {
    sector: string;
    industry: string;
    hq: string;
    ceo: string;
    founded: string;
    employees: string;
    website: string;
    description: string;
    market_cap: number | null;
    shares_outstanding: number | null;
    pe_ratio: number | null;
    forward_pe: number | null;
    eps: number | null;
    revenue: number | null;
    net_income: number | null;
    profit_margin: number | null;
    roe: number | null;
    debt_to_equity: number | null;
    dividend_yield: number | null;
    beta: number | null;
    avg_volume: number | null;
    high_52w: number;
    low_52w: number;
    performance: Record<string, number>;
}

export interface StockOverviewBundle {
    ticker: string;
    name: string;
    display_name: string;
    category: string;
    exchange: string;
    price: number;
    change: number;
    change_pct: number;
    info: StockInfoData;
    history: HistoryPayload;
    ai_recommendation: AIRecommendation;
    news: StockNewsItem[];
}

/* ── Deterministic seeded PRNG for consistent client-side fallback ── */
function hashStr(s: string): number {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

function mulberry32(seed: number) {
    let a = seed >>> 0;
    return () => {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function gauss(rng: () => number): number {
    let u = 0, v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

const TF_CONFIG: Record<string, { bars: number; stepMin: number; vol: number; drift: number }> = {
    "1D": { bars: 78, stepMin: 5, vol: 0.0028, drift: 0.00018 },
    "1W": { bars: 56, stepMin: 180, vol: 0.0065, drift: 0.0006 },
    "1M": { bars: 30, stepMin: 1440, vol: 0.017, drift: 0.0014 },
    "3M": { bars: 65, stepMin: 1440, vol: 0.018, drift: 0.0016 },
    "6M": { bars: 90, stepMin: 2880, vol: 0.023, drift: 0.0021 },
    "1Y": { bars: 120, stepMin: 4320, vol: 0.027, drift: 0.0028 },
    "ALL": { bars: 100, stepMin: 21600, vol: 0.052, drift: 0.009 },
};

export function buildLocalHistory(
    ticker: string,
    timeframe: string,
    livePrice: number,
    category: string,
    avgVolume = 18e6
): HistoryPayload {
    const tf = timeframe.toUpperCase();
    const cfg = TF_CONFIG[tf] || TF_CONFIG["1M"];
    const rng = mulberry32(hashStr(`${ticker}:${tf}`));
    let vol = cfg.vol;
    if (category === "forex") vol *= 0.25;
    else if (category === "crypto") vol *= 1.65;
    else if (category === "materials") vol *= 0.65;

    const dec = category === "forex" || livePrice < 5 ? 4 : 2;
    const norm: number[] = [1];
    for (let i = 1; i < cfg.bars; i++) {
        const shock = gauss(rng) * vol + cfg.drift;
        norm.push(Math.max(0.18, norm[norm.length - 1] / (1 + shock)));
    }
    norm.reverse();

    const nowMs = Date.now();
    const candles: CandleBar[] = [];
    for (let i = 0; i < norm.length; i++) {
        const dt = new Date(nowMs - cfg.stepMin * 60_000 * (norm.length - 1 - i));
        const close = i === norm.length - 1 ? Number(livePrice.toFixed(dec)) : Number((livePrice * norm[i]).toFixed(dec));
        const open = candles.length ? candles[candles.length - 1].close : Number((close * (1 + gauss(rng) * vol * 0.45)).toFixed(dec));
        const bodyMax = Math.max(open, close);
        const bodyMin = Math.min(open, close);
        const high = Number((bodyMax + Math.abs(gauss(rng) * vol * 0.55) * close).toFixed(dec));
        const low = Number(Math.max(0.0001, bodyMin - Math.abs(gauss(rng) * vol * 0.55) * close).toFixed(dec));
        const volume = Math.max(1000, Math.round((avgVolume / Math.max(1, cfg.bars / 30)) * (0.6 + rng() * 1.1) * (tf === "1D" ? 0.04 : 1)));
        const date = tf === "1D" || tf === "1W"
            ? `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")} ${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`
            : `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
        candles.push({ time: Math.floor(dt.getTime() / 1000), date, open, high, low, close, volume });
    }

    const closes = candles.map(c => c.close);
    const highs = candles.map(c => c.high);
    const lows = candles.map(c => c.low);
    const vols = candles.map(c => c.volume);
    const start = closes[0] || livePrice;
    const end = closes[closes.length - 1] || livePrice;
    const rets: number[] = [];
    let best = -999, worst = 999;
    for (let i = 1; i < closes.length; i++) {
        const r = closes[i - 1] > 0 ? ((closes[i] - closes[i - 1]) / closes[i - 1]) * 100 : 0;
        rets.push(r);
        if (r > best) best = r;
        if (r < worst) worst = r;
    }
    const mean = rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
    const variance = rets.length ? rets.reduce((a, b) => a + (b - mean) ** 2, 0) / rets.length : 0;

    return {
        ticker,
        timeframe: tf,
        source: "live_anchored",
        candles,
        stats: {
            period_open: start,
            period_close: end,
            period_high: Math.max(...highs),
            period_low: Math.min(...lows),
            period_return_pct: Number((start > 0 ? ((end - start) / start) * 100 : 0).toFixed(2)),
            avg_volume: Math.round(vols.reduce((a, b) => a + b, 0) / Math.max(1, vols.length)),
            total_volume: vols.reduce((a, b) => a + b, 0),
            volatility_pct: Number(Math.sqrt(variance).toFixed(2)),
            best_bar_pct: Number((best > -999 ? best : 0).toFixed(2)),
            worst_bar_pct: Number((worst < 999 ? worst : 0).toFixed(2)),
        },
    };
}

const LOCAL_PROFILES: Record<string, Partial<StockInfoData> & { name: string; description: string; bull: string[]; bear: string[]; news: Array<[string, string, "bullish" | "bearish" | "neutral", string]> }> = {
    AAPL: {
        name: "Apple Inc.", sector: "Technology", industry: "Consumer Electronics",
        hq: "Cupertino, CA, USA", ceo: "Tim Cook", founded: "1976", employees: "161,000", website: "https://apple.com",
        description: "Apple designs and markets iPhone, Mac, iPad, wearables, and high-margin recurring Services including App Store, iCloud, and Apple Pay.",
        shares_outstanding: 15.2e9, pe_ratio: 31.4, forward_pe: 27.8, eps: 6.62, revenue: 391e9, net_income: 93.7e9, profit_margin: 24.0, roe: 147.2, debt_to_equity: 1.45, dividend_yield: 0.44, beta: 1.21, avg_volume: 54.2e6,
        bull: ["High-margin Services revenue (>70%) compounds recurring cash flow.", "2.2B+ installed active device base strengthens ecosystem retention.", "On-device AI capabilities spur multi-year hardware upgrade cycle."],
        bear: ["Elevated valuation multiple leaves slim margin for earnings misses.", "Global App Store antitrust scrutiny.", "Competitive flagship pressure in Greater China."],
        news: [
            ["Apple expands on-device AI compute partnerships for enterprise Mac deployments", "Bloomberg", "bullish", "AI & Tech"],
            ["Services segment posts double-digit annual run-rate expansion led by iCloud+", "CNBC", "bullish", "Earnings"],
            ["EU regulators review updated App Store fee disclosures under DMA compliance", "Reuters", "neutral", "Policy"],
        ],
    },
    MSFT: {
        name: "Microsoft Corporation", sector: "Technology", industry: "Software — Infrastructure",
        hq: "Redmond, WA, USA", ceo: "Satya Nadella", founded: "1975", employees: "228,000", website: "https://microsoft.com",
        description: "Microsoft leads enterprise cloud (Azure), productivity (Microsoft 365), developer tooling (GitHub), and enterprise AI copilots worldwide.",
        shares_outstanding: 7.43e9, pe_ratio: 34.8, forward_pe: 30.1, eps: 12.14, revenue: 254.2e9, net_income: 90.5e9, profit_margin: 35.6, roe: 34.8, debt_to_equity: 0.29, dividend_yield: 0.72, beta: 0.90, avg_volume: 21.8e6,
        bull: ["Azure AI workloads sustain cloud infrastructure momentum.", "35%+ net profit margin backed by AAA balance sheet.", "Copilot enterprise seat expansion across Fortune 500 contracts."],
        bear: ["Heavy AI datacenter CapEx weighs on near-term free cash flow.", "Intense hyperscaler competition with AWS and Google Cloud."],
        news: [
            ["Microsoft Azure reports surge in enterprise GPU reservation commitments", "Reuters", "bullish", "Cloud"],
            ["Microsoft 365 Copilot adds autonomous workflow agents for finance teams", "TechCrunch", "bullish", "Product"],
            ["Capital expenditure forecast lifted for global AI datacenter footprint", "WSJ", "neutral", "CapEx"],
        ],
    },
    NVDA: {
        name: "NVIDIA Corporation", sector: "Semiconductors", industry: "Semiconductors & AI Compute",
        hq: "Santa Clara, CA, USA", ceo: "Jensen Huang", founded: "1993", employees: "29,600", website: "https://nvidia.com",
        description: "NVIDIA pioneers accelerated computing GPUs, interconnects, and CUDA software powering AI training, inference data centers, and robotics.",
        shares_outstanding: 24.5e9, pe_ratio: 52.3, forward_pe: 34.5, eps: 2.94, revenue: 113.3e9, net_income: 63.1e9, profit_margin: 55.7, roe: 124.6, debt_to_equity: 0.17, dividend_yield: 0.03, beta: 1.68, avg_volume: 285e6,
        bull: ["Deep CUDA developer ecosystem establishes durable switching-cost moat.", "Next-gen rack-scale architecture boosts revenue per cluster.", "Sovereign AI expands demand beyond top cloud hyperscalers."],
        bear: ["Customer concentration among top cloud providers.", "Custom silicon ASIC competition for inference workloads."],
        news: [
            ["NVIDIA ramps next-gen datacenter GPU shipments for sovereign AI orders", "Bloomberg", "bullish", "AI Compute"],
            ["Cloud providers outline multi-billion cluster upgrades for inference", "CNBC", "bullish", "Demand"],
            ["Semiconductor export policy updates remain in focus for guidance", "Reuters", "neutral", "Policy"],
        ],
    },
    TSLA: {
        name: "Tesla, Inc.", sector: "Automotive & Energy", industry: "EVs & Autonomy",
        hq: "Austin, TX, USA", ceo: "Elon Musk", founded: "2003", employees: "140,400", website: "https://tesla.com",
        description: "Tesla manufactures electric vehicles, Megapack energy storage systems, solar solutions, and full self-driving autonomy software.",
        shares_outstanding: 3.19e9, pe_ratio: 68.2, forward_pe: 54.0, eps: 2.48, revenue: 97.2e9, net_income: 7.9e9, profit_margin: 8.1, roe: 12.6, debt_to_equity: 0.14, dividend_yield: 0, beta: 2.28, avg_volume: 78.4e6,
        bull: ["Megapack energy storage growing strongly at higher gross margins.", "Massive fleet dataset fuels end-to-end autonomy stack."],
        bear: ["EV price competition pressures automotive gross margins.", "High volatility and regulatory timelines for robotaxi rollout."],
        news: [
            ["Tesla energy storage deployments hit record gigawatt-hour pace", "Reuters", "bullish", "Energy"],
            ["Updated FSD software expands highway-to-city autonomous coverage", "Electrek", "bullish", "Autonomy"],
            ["EV pricing adjustments keep automotive margin recovery in spotlight", "CNBC", "bearish", "Margins"],
        ],
    },
};

function calcSMA(vals: number[], n: number): number | null {
    if (vals.length < n) return null;
    return vals.slice(-n).reduce((a, b) => a + b, 0) / n;
}

function calcEMA(vals: number[], n: number): number | null {
    if (vals.length < n) return null;
    const k = 2 / (n + 1);
    let ema = vals.slice(0, n).reduce((a, b) => a + b, 0) / n;
    for (let i = n; i < vals.length; i++) ema = vals[i] * k + ema * (1 - k);
    return ema;
}

function calcRSI(vals: number[], period = 14): number {
    if (vals.length < period + 1) return 50;
    let gain = 0, loss = 0;
    for (let i = vals.length - period; i < vals.length; i++) {
        const d = vals[i] - vals[i - 1];
        if (d >= 0) gain += d; else loss -= d;
    }
    const ag = gain / period, al = loss / period;
    return al === 0 ? 100 : 100 - 100 / (1 + ag / al);
}

export function buildLocalOverviewBundle(
    ticker: string,
    displayName: string,
    exchange: string,
    category: string,
    livePrice: number,
    change: number,
    changePct: number,
    timeframe = "1M"
): StockOverviewBundle {
    const lp = LOCAL_PROFILES[ticker];
    const dec = category === "forex" || livePrice < 5 ? 4 : 2;
    const history = buildLocalHistory(ticker, timeframe, livePrice, category, lp?.avg_volume ?? 18e6);
    const yearHist = timeframe === "1Y" ? history : buildLocalHistory(ticker, "1Y", livePrice, category, lp?.avg_volume ?? 18e6);
    const closes = yearHist.candles.map(c => c.close);
    const highs = yearHist.candles.map(c => c.high);
    const lows = yearHist.candles.map(c => c.low);

    const maSpecs: Array<[string, number | null]> = [
        ["EMA (10)", calcEMA(closes, 10)],
        ["SMA (10)", calcSMA(closes, 10)],
        ["EMA (20)", calcEMA(closes, 20)],
        ["SMA (20)", calcSMA(closes, 20)],
        ["EMA (50)", calcEMA(closes, 50)],
        ["SMA (50)", calcSMA(closes, 50)],
        ["SMA (100)", calcSMA(closes, Math.min(closes.length, 100))],
    ];
    let maBuy = 0, maSell = 0, maNeutral = 0;
    const maRows: IndicatorSignalRow[] = maSpecs.filter(([, v]) => v !== null).map(([name, val]) => {
        const diff = val ? ((livePrice - val) / val) * 100 : 0;
        const action: "BUY" | "SELL" | "NEUTRAL" = diff > 0.25 ? "BUY" : diff < -0.25 ? "SELL" : "NEUTRAL";
        if (action === "BUY") maBuy++; else if (action === "SELL") maSell++; else maNeutral++;
        return { name, value: Number((val as number).toFixed(dec)), action };
    });

    const rsi = calcRSI(closes, 14);
    const macd = (calcEMA(closes, 12) ?? livePrice) - (calcEMA(closes, 26) ?? livePrice);
    const mom = closes[closes.length - 1] - (closes[closes.length - 10] ?? closes[0]);
    const rh = Math.max(...highs.slice(-14)), rl = Math.min(...lows.slice(-14));
    const stoch = ((livePrice - rl) / Math.max(0.0001, rh - rl)) * 100;
    const wr = -100 + stoch;
    const cci = ((livePrice - (calcSMA(closes, 20) ?? livePrice)) / Math.max(0.0001, livePrice * 0.015)) * 100;

    const oscRows: IndicatorSignalRow[] = [
        { name: "RSI (14)", value: Number(rsi.toFixed(2)), action: rsi < 38 ? "BUY" : rsi > 68 ? "SELL" : "NEUTRAL" },
        { name: "Stochastic %K (14)", value: Number(stoch.toFixed(2)), action: stoch < 25 ? "BUY" : stoch > 80 ? "SELL" : "NEUTRAL" },
        { name: "MACD Level (12, 26)", value: Number(macd.toFixed(dec)), action: macd > 0 ? "BUY" : macd < 0 ? "SELL" : "NEUTRAL" },
        { name: "Momentum (10)", value: Number(mom.toFixed(dec)), action: mom > 0 ? "BUY" : mom < 0 ? "SELL" : "NEUTRAL" },
        { name: "Williams %R (14)", value: Number(wr.toFixed(2)), action: wr < -80 ? "BUY" : wr > -20 ? "SELL" : "NEUTRAL" },
        { name: "CCI (20)", value: Number(cci.toFixed(2)), action: cci < -100 ? "BUY" : cci > 100 ? "SELL" : "NEUTRAL" },
    ];
    const oscBuy = oscRows.filter(r => r.action === "BUY").length;
    const oscSell = oscRows.filter(r => r.action === "SELL").length;
    const oscNeutral = oscRows.filter(r => r.action === "NEUTRAL").length;

    const tb = maBuy + oscBuy, ts = maSell + oscSell, tn = maNeutral + oscNeutral;
    const score = (tb - ts) / Math.max(1, tb + ts + tn);
    const rating: AIRecommendation["rating"] =
        score >= 0.42 ? "STRONG BUY" : score >= 0.14 ? "BUY" : score <= -0.42 ? "STRONG SELL" : score <= -0.14 ? "SELL" : "NEUTRAL";
    const upsideBase = rating === "STRONG BUY" ? 0.14 : rating === "BUY" ? 0.08 : rating === "NEUTRAL" ? 0.02 : rating === "SELL" ? -0.06 : -0.12;
    const pivotH = Math.max(...highs.slice(-20)), pivotL = Math.min(...lows.slice(-20));
    const pivot = (pivotH + pivotL + livePrice) / 3;

    const perfSlice = (k: number) => {
        if (closes.length <= k || closes[closes.length - k] <= 0) return Number(changePct.toFixed(2));
        return Number((((closes[closes.length - 1] - closes[closes.length - k]) / closes[closes.length - k]) * 100).toFixed(2));
    };

    const name = lp?.name || displayName;
    const shares = lp?.shares_outstanding ?? 250e6;
    const now = Date.now();
    const news: StockNewsItem[] = (lp?.news || [
        [`${name} holds active trading range amid shifting macro sentiment`, "Reuters", "neutral", "Markets"],
        [`Institutional desks watch key moving average levels for ${name}`, "Bloomberg", "bullish", "Technicals"],
        [`Sector rotation puts focus on valuation multiples and liquidity for ${displayName}`, "CNBC", "neutral", "Research"],
    ]).map(([title, source, sentiment, tag], idx) => ({
        id: `loc-${ticker}-${idx}`,
        title,
        source,
        sentiment,
        tag,
        url: lp?.website || "#",
        summary: `Key catalyst monitoring for ${name} (${ticker}) covering ${tag.toLowerCase()} positioning and institutional flow.`,
        published_at: new Date(now - (idx * 6 + 2) * 3600_000).toISOString(),
    }));

    return {
        ticker,
        name,
        display_name: displayName,
        category,
        exchange,
        price: livePrice,
        change,
        change_pct: changePct,
        info: {
            sector: lp?.sector || category.charAt(0).toUpperCase() + category.slice(1),
            industry: lp?.industry || `${category} Instrument`,
            hq: lp?.hq || "Global Market",
            ceo: lp?.ceo || "—",
            founded: lp?.founded || "—",
            employees: lp?.employees || "—",
            website: lp?.website || "",
            description: lp?.description || `${name} (${ticker}) tracked live on FounderHQ Supercharts Terminal.`,
            market_cap: livePrice * shares,
            shares_outstanding: shares,
            pe_ratio: lp?.pe_ratio ?? null,
            forward_pe: lp?.forward_pe ?? null,
            eps: lp?.eps ?? null,
            revenue: lp?.revenue ?? null,
            net_income: lp?.net_income ?? null,
            profit_margin: lp?.profit_margin ?? null,
            roe: lp?.roe ?? null,
            debt_to_equity: lp?.debt_to_equity ?? null,
            dividend_yield: lp?.dividend_yield ?? 0,
            beta: lp?.beta ?? 1.05,
            avg_volume: lp?.avg_volume ?? 18e6,
            high_52w: Number(Math.max(...highs).toFixed(dec)),
            low_52w: Number(Math.min(...lows).toFixed(dec)),
            performance: {
                "1D": Number(changePct.toFixed(2)),
                "1W": perfSlice(3),
                "1M": perfSlice(10),
                "3M": perfSlice(30),
                "6M": perfSlice(60),
                "1Y": perfSlice(closes.length),
            },
        },
        history,
        ai_recommendation: {
            rating,
            confidence: Math.min(94, Math.max(54, Math.round(58 + Math.abs(score) * 38))),
            score: Number(score.toFixed(3)),
            summary_text: rating.includes("BUY")
                ? `AI technical models tilt bullish on ${name} with ${tb}/${tb + ts + tn} indicators flashing Buy.`
                : rating.includes("SELL")
                ? `AI technical models signal caution on ${name} with ${ts}/${tb + ts + tn} indicators leaning Sell.`
                : `AI technical models are balanced on ${name} (${tb} Buy / ${tn} Neutral / ${ts} Sell). Watch R1/S1 breakout levels.`,
            target_low: Number((livePrice * (1 + Math.min(-0.04, upsideBase - 0.11))).toFixed(dec)),
            target_avg: Number((livePrice * (1 + upsideBase)).toFixed(dec)),
            target_high: Number((livePrice * (1 + Math.max(0.06, upsideBase + 0.14))).toFixed(dec)),
            upside_pct: Number((upsideBase * 100).toFixed(1)),
            risk_level: (lp?.beta ?? 1.0) >= 1.55 ? "High" : (lp?.beta ?? 1.0) >= 0.85 ? "Moderate" : "Low",
            horizon: "3–6 Months",
            treasury_note: category === "materials"
                ? "Inflation hedge candidate — suitable up to 10–15% of surplus non-operating reserves."
                : category === "crypto"
                ? "High-beta speculative exposure — cap below 2% of treasury outside runway."
                : "Maintain disciplined sizing (<5–10% of idle capital) to preserve operating runway.",
            counts: {
                summary: { buy: tb, neutral: tn, sell: ts },
                oscillators: { buy: oscBuy, neutral: oscNeutral, sell: oscSell },
                moving_averages: { buy: maBuy, neutral: maNeutral, sell: maSell },
            },
            oscillators: oscRows,
            moving_averages: maRows,
            levels: {
                r2: Number((pivot + (pivotH - pivotL)).toFixed(dec)),
                r1: Number((2 * pivot - pivotL).toFixed(dec)),
                pivot: Number(pivot.toFixed(dec)),
                s1: Number((2 * pivot - pivotH).toFixed(dec)),
                s2: Number((pivot - (pivotH - pivotL)).toFixed(dec)),
            },
            bull_case: lp?.bull || ["Liquid institutional market depth.", "Constructive relative momentum trend."],
            bear_case: lp?.bear || ["Sensitive to macro rate and liquidity shifts."],
        },
        news,
    };
}

export function formatCompact(n: number | null | undefined, prefix = "$"): string {
    if (n === null || n === undefined || isNaN(n)) return "—";
    const abs = Math.abs(n);
    const sign = n < 0 ? "-" : "";
    if (abs >= 1e12) return `${sign}${prefix}${(abs / 1e12).toFixed(2)}T`;
    if (abs >= 1e9) return `${sign}${prefix}${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${sign}${prefix}${(abs / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${sign}${prefix}${(abs / 1e3).toFixed(1)}K`;
    return `${sign}${prefix}${abs.toFixed(2)}`;
}
