"use client";
import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import {
    TrendingUp, TrendingDown, Plus, Bell, Star,
    ArrowUpRight, ArrowDownRight, BarChart3,
    Flame, Search, ChevronRight, Activity
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import { useFCSSocket, SECTORS, type PriceData } from "@/hooks/useFCSSocket";
import { toast } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/api";

/* ─── Outstanding shares mapping ─── */
const OUTSTANDING_SHARES: Record<string, number> = {
    "XAU": 1.5e9, "XAG": 10e9, "XPT": 100e6, "XPD": 100e6,
    "AAPL": 15.6e9, "MSFT": 7.4e9, "NVDA": 24.6e9, "TSLA": 3.1e9,
    "GOOGL": 12.5e9, "AMZN": 10.4e9, "META": 2.5e9,
    "BINANCE:BTCUSDT": 19.7e6, "BINANCE:ETHUSDT": 120e6,
    "BINANCE:SOLUSDT": 460e6, "BINANCE:DOGEUSDT": 144e9,
    "SPY": 960e6, "QQQ": 410e6, "DIA": 80e6,
};

const ALL_SYMBOLS = SECTORS.flatMap(s =>
    s.symbols.map(sym => ({ ...sym, sector: s.label, sectorColor: s.color }))
);

/* ─── Design tokens ─── */
const T = {
    gold: "#F5C563",
    goldMuted: "#F5C56322",
    navy: "#0B0F1A",
    surface1: "var(--surface-1, #10141F)",
    surface2: "var(--surface-2, #161B2A)",
    border: "rgba(255,255,255,0.07)",
    borderStrong: "rgba(255,255,255,0.13)",
    text: "var(--text-primary, #F0EDE6)",
    textMuted: "var(--text-secondary, #8A8F9E)",
    textDim: "var(--text-tertiary, #4D5265)",
    up: "#5BAF85",
    down: "#C46A6A",
    upBg: "rgba(91,175,133,0.08)",
    downBg: "rgba(196,106,106,0.08)",
};

/* ────────── Sparkline ────────── */
function Sparkline({ data, color, width = 80, height = 28 }: {
    data: number[]; color: string; width?: number; height?: number;
}) {
    if (!data || data.length < 2) return (
        <div style={{ width, height, opacity: 0.2, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <BarChart3 size={12} color={color} />
        </div>
    );
    const min = Math.min(...data), max = Math.max(...data);
    const range = max - min || 1;
    const pts = data.map((v, i) => {
        const x = (i / (data.length - 1)) * width;
        const y = height - ((v - min) / range) * (height - 4) - 2;
        return `${x},${y}`;
    }).join(" ");
    return (
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ overflow: "visible", display: "block" }}>
            <polyline points={`0,${height} ${pts} ${width},${height}`} fill={color + "18"} />
            <polyline points={pts} fill="none" stroke={color} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

/* ────────── Flash price ────────── */
function FlashPrice({ price, direction }: { price: number; direction: "up" | "down" | "flat" }) {
    const [flash, setFlash] = useState(false);
    useEffect(() => {
        setFlash(true);
        const t = setTimeout(() => setFlash(false), 400);
        return () => clearTimeout(t);
    }, [price]);
    const col = flash ? (direction === "up" ? T.up : direction === "down" ? T.down : T.text) : T.text;
    return (
        <span style={{ fontFamily: "'DM Mono', monospace", fontWeight: 500, color: col, transition: "color 0.3s" }}>
            ${price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
        </span>
    );
}

/* ────────── Ticker badge ────────── */
function TickerBadge({ symbol, color }: { symbol: string; color: string }) {
    const abbr = symbol.includes(":") ? symbol.split(":")[1].slice(0, 3) : symbol.slice(0, 3);
    return (
        <div style={{
            width: 36, height: 36, display: "flex", alignItems: "center", justifyContent: "center",
            border: `1px solid ${color}30`, background: `${color}0D`,
            fontFamily: "'DM Mono', monospace", fontSize: 9, fontWeight: 600,
            color, letterSpacing: "0.08em", flexShrink: 0,
        }}>
            {abbr.toUpperCase()}
        </div>
    );
}

/* ────────── Large chart ────────── */
function LargeChart({ data, color = T.gold, height = 240 }: { data: number[]; color?: string; height?: number }) {
    const [width, setWidth] = useState(600);
    useEffect(() => {
        const el = document.getElementById("lc-wrap");
        if (el) setWidth(el.clientWidth);
        const ro = new ResizeObserver(() => { if (el) setWidth(el.clientWidth); });
        if (el) ro.observe(el);
        return () => ro.disconnect();
    }, []);
    if (!data || data.length < 2) return (
        <div style={{ height, display: "flex", alignItems: "center", justifyContent: "center", color: T.textDim, fontSize: 11, fontFamily: "monospace" }}>
            NO DATA
        </div>
    );
    const min = Math.min(...data), max = Math.max(...data), range = max - min || 1;
    const pts = data.map((v, i) => {
        const x = (i / (data.length - 1)) * width;
        const y = height - ((v - min) / range) * (height - 24) - 12;
        return `${x},${y}`;
    }).join(" ");
    const gridVals = [0.25, 0.5, 0.75].map(f => ({ y: height - f * (height - 24) - 12, v: min + f * range }));
    return (
        <div id="lc-wrap" style={{ width: "100%", position: "relative" }}>
            <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ overflow: "visible" }}>
                <defs>
                    <linearGradient id="lg-area" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={color} stopOpacity="0.12" />
                        <stop offset="100%" stopColor={color} stopOpacity="0" />
                    </linearGradient>
                </defs>
                {gridVals.map((g, i) => (
                    <g key={i}>
                        <line x1={0} y1={g.y} x2={width} y2={g.y} stroke={T.border} strokeDasharray="3,4" strokeWidth={0.5} />
                        <text x={width - 4} y={g.y - 5} textAnchor="end" fill={T.textDim} style={{ fontSize: 9, fontFamily: "monospace" }}>
                            ${g.v.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                        </text>
                    </g>
                ))}
                <line x1={0} y1={height - ((data[0] - min) / range) * (height - 24) - 12} x2={width} y2={height - ((data[0] - min) / range) * (height - 24) - 12} stroke={T.borderStrong} strokeDasharray="4,4" strokeWidth={0.5} />
                <polygon points={`0,${height} ${pts} ${width},${height}`} fill="url(#lg-area)" />
                <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                {/* Last price dot */}
                {(() => {
                    const lp = pts.split(" ").pop()!;
                    const [lx, ly] = lp.split(",").map(Number);
                    return <circle cx={lx} cy={ly} r={3} fill={color} />;
                })()}
            </svg>
        </div>
    );
}

/* ────────── Section label ────────── */
function SectionLabel({ children }: { children: React.ReactNode }) {
    return (
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <span style={{ width: 2, height: 10, background: T.gold, display: "inline-block" }} />
            <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, fontWeight: 600, letterSpacing: "0.14em", color: T.textMuted, textTransform: "uppercase" }}>
                {children}
            </span>
        </div>
    );
}

/* ────────── Column header ────────── */
function ColHeader({ children, onClick, active, dir }: { children: React.ReactNode; onClick?: () => void; active?: boolean; dir?: "asc" | "desc" }) {
    return (
        <th
            onClick={onClick}
            style={{
                padding: "10px 16px", textAlign: "left", cursor: onClick ? "pointer" : "default",
                fontFamily: "'DM Mono', monospace", fontSize: 9, fontWeight: 600,
                letterSpacing: "0.12em", textTransform: "uppercase",
                color: active ? T.gold : T.textDim,
                borderBottom: `1px solid ${T.border}`,
                userSelect: "none", whiteSpace: "nowrap",
            }}
        >
            {children} {active && (dir === "asc" ? "↑" : "↓")}
        </th>
    );
}

/* ────────── Stat pill ────────── */
function ChangePill({ pct }: { pct: number }) {
    const up = pct > 0;
    const flat = pct === 0;
    return (
        <span style={{
            display: "inline-flex", alignItems: "center", gap: 3,
            padding: "3px 8px",
            background: flat ? "transparent" : up ? T.upBg : T.downBg,
            color: flat ? T.textDim : up ? T.up : T.down,
            fontFamily: "'DM Mono', monospace", fontSize: 10, fontWeight: 500,
            border: `1px solid ${flat ? T.border : up ? T.up + "28" : T.down + "28"}`,
            letterSpacing: "0.04em",
        }}>
            {up ? <ArrowUpRight size={10} /> : flat ? null : <ArrowDownRight size={10} />}
            {pct > 0 ? "+" : ""}{pct.toFixed(2)}%
        </span>
    );
}

/* ═══════════════════════ MAIN PAGE ═══════════════════════ */
export default function MarketPage() {
    const router = useRouter();
    const [mounted, setMounted] = useState(false);
    const [activeSector, setActiveSector] = useState("All");
    const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
    const [alertThreshold, setAlertThreshold] = useState("");
    const [alertDir, setAlertDir] = useState("above");
    const [searchQuery, setSearchQuery] = useState("");
    const [sortField, setSortField] = useState<"name" | "price" | "change" | "marketCap" | "volume" | null>(null);
    const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
    const [favorites, setFavorites] = useState<string[]>([]);
    const [loading, setLoading] = useState(false);
    const [tradeType, setTradeType] = useState<"BUY" | "SELL">("BUY");
    const [buyQty, setBuyQty] = useState<number>(0);
    const [spendAmt, setSpendAmt] = useState<number>(0);
    const [portfolioCash, setPortfolioCash] = useState<number>(1000000);
    const [portfolioHoldings, setPortfolioHoldings] = useState<Record<string, any>>({});
    const [analysisData, setAnalysisData] = useState<any>(null);
    const [loadingAnalysis, setLoadingAnalysis] = useState(false);
    const [settingAlert, setSettingAlert] = useState(false);
    const { prices } = useFCSSocket("Materials", true);

    useEffect(() => {
        setMounted(true);
        const saved = localStorage.getItem("market-favorites");
        if (saved) { try { setFavorites(JSON.parse(saved)); } catch {} }
        fetchPortfolio();
    }, []);

    useEffect(() => { setBuyQty(0); setSpendAmt(0); setTradeType("BUY"); }, [selectedSymbol]);

    useEffect(() => {
        if (!selectedSymbol) return;
        const fetchAnalysis = async () => {
            setLoadingAnalysis(true);
            try {
                const data = await apiFetch(`/market/stocks/${selectedSymbol}/analysis`);
                setAnalysisData(data);
            } catch (err) {
                console.error("Failed to fetch stock analysis:", err);
            } finally {
                setLoadingAnalysis(false);
            }
        };
        fetchAnalysis();
    }, [selectedSymbol]);

    const handleSetAlert = async () => {
        if (!selectedSymbol || !alertThreshold) return;
        setSettingAlert(true);
        try {
            await apiFetch("/market/alerts", {
                method: "POST",
                body: JSON.stringify({
                    ticker: selectedSymbol,
                    threshold: parseFloat(alertThreshold),
                    direction: alertDir
                })
            });
            const displayName = selectedDef?.displayName || selectedSymbol;
            toast("success", "Alert set", `${displayName} ${alertDir} $${alertThreshold}`);
            setAlertThreshold("");
        } catch (err: any) {
            toast("error", "Failed to set alert", err.message || "Execution error.");
        } finally {
            setSettingAlert(false);
        }
    };

    const toggleFavorite = (symbol: string) => {
        setFavorites(prev => {
            const next = prev.includes(symbol) ? prev.filter(s => s !== symbol) : [...prev, symbol];
            localStorage.setItem("market-favorites", JSON.stringify(next));
            toast(next.includes(symbol) ? "success" : "info", next.includes(symbol) ? "Added to watchlist" : "Removed from watchlist", "");
            return next;
        });
    };

    const fetchPortfolio = async () => {
        try {
            const data = await apiFetch("/market/portfolio");
            setPortfolioCash(data.cash_balance ?? 1000000);
            setPortfolioHoldings(data.holdings ?? {});
        } catch {}
    };

    const handleBuyQtyChange = (qty: number) => {
        setBuyQty(qty);
        if (selectedPrice) setSpendAmt(qty * selectedPrice.price);
    };

    const handleSpendAmtChange = (amt: number) => {
        setSpendAmt(amt);
        if (selectedPrice && selectedPrice.price > 0) setBuyQty(amt / selectedPrice.price);
    };

    const executeWebTrade = async () => {
        if (!selectedSymbol || buyQty <= 0) return;
        setLoading(true);
        const qty = Math.floor(buyQty) || 1;
        const currentPrice = selectedPrice?.price ?? 0;
        try {
            const res = await apiFetch("/market/trade", {
                method: "POST",
                body: JSON.stringify({ ticker: selectedSymbol, shares: tradeType === "BUY" ? qty : -qty, price: currentPrice })
            });
            setBuyQty(0); setSpendAmt(0);
            await fetchPortfolio();
            router.push(`/market/trade-success?ticker=${selectedSymbol}&shares=${qty}&price=${currentPrice}&type=${tradeType}&cash=${res.cash_balance}&realized_pnl=${res.realized_pnl || 0}`);
        } catch (err: any) {
            toast("error", "Trade failed", err.message || "Execution error.");
        } finally { setLoading(false); }
    };

    const fmt = {
        pct: (v: number) => (v > 0 ? "+" : "") + v.toFixed(2) + "%",
        large: (n: number) => {
            if (!n || isNaN(n)) return "—";
            if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
            if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
            if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
            return `$${n.toLocaleString()}`;
        }
    };

    const selectedDef = useMemo(() => ALL_SYMBOLS.find(s => s.symbol === selectedSymbol) || null, [selectedSymbol]);
    const selectedPrice = useMemo(() => selectedSymbol ? prices[selectedSymbol] || null : null, [selectedSymbol, prices]);

    const quickLists = useMemo(() => {
        const hot = ["XAU", "BINANCE:BTCUSDT", "AAPL"];
        const recent = ["BINANCE:SOLUSDT", "NVDA", "QQQ"];
        const gainers = [...ALL_SYMBOLS].filter(d => prices[d.symbol]?.changePct !== undefined)
            .sort((a, b) => (prices[b.symbol]?.changePct ?? 0) - (prices[a.symbol]?.changePct ?? 0)).slice(0, 3);
        const byVol = [...ALL_SYMBOLS].filter(d => prices[d.symbol]?.volume !== undefined)
            .sort((a, b) => (prices[b.symbol]?.volume ?? 0) - (prices[a.symbol]?.volume ?? 0)).slice(0, 3);
        return { hot, recent, gainers, byVol };
    }, [prices]);

    const filteredSymbols = useMemo(() => {
        let list = activeSector === "Favorites" ? ALL_SYMBOLS.filter(s => favorites.includes(s.symbol))
            : activeSector === "All" ? ALL_SYMBOLS : ALL_SYMBOLS.filter(s => s.sector === activeSector);
        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase();
            list = list.filter(s => s.displayName.toLowerCase().includes(q) || s.symbol.toLowerCase().includes(q));
        }
        if (sortField) {
            list = [...list].sort((a, b) => {
                const ap = prices[a.symbol], bp = prices[b.symbol];
                let av: any = 0, bv: any = 0;
                if (sortField === "name") { av = a.displayName; bv = b.displayName; }
                else if (sortField === "price") { av = ap?.price ?? 0; bv = bp?.price ?? 0; }
                else if (sortField === "change") { av = ap?.changePct ?? -99999; bv = bp?.changePct ?? -99999; }
                else if (sortField === "marketCap") { av = (ap?.price ?? 0) * (OUTSTANDING_SHARES[a.symbol] ?? 0); bv = (bp?.price ?? 0) * (OUTSTANDING_SHARES[b.symbol] ?? 0); }
                else if (sortField === "volume") { av = ap?.volume ?? 0; bv = bp?.volume ?? 0; }
                return av < bv ? (sortDirection === "asc" ? -1 : 1) : av > bv ? (sortDirection === "asc" ? 1 : -1) : 0;
            });
        }
        return list;
    }, [activeSector, favorites, searchQuery, sortField, sortDirection, prices]);

    const handleSort = (field: typeof sortField) => {
        if (sortField === field) setSortDirection(p => p === "desc" ? "asc" : "desc");
        else { setSortField(field); setSortDirection("desc"); }
    };

    if (!mounted) return null;

    /* ── shared input style ── */
    const inputStyle: React.CSSProperties = {
        background: "transparent", border: "none", outline: "none",
        fontFamily: "'DM Mono', monospace", fontSize: 18, fontWeight: 500,
        color: T.text, width: "60%",
    };

    const borderLine = `1px solid ${T.border}`;
    const borderLineStrong = `1px solid ${T.borderStrong}`;

    return (
        <DashboardLayout>
            {/* Google Font */}
            <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&display=swap');`}</style>

            <div style={{ maxWidth: 1400, margin: "0 auto", padding: "28px 24px 80px" }}>
                <AnimatePresence mode="wait">

                    {/* ══════════════ LIST VIEW ══════════════ */}
                    {!selectedSymbol && (
                        <motion.div key="list" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>

                            {/* Header */}
                            <div style={{ borderBottom: borderLine, paddingBottom: 20, marginBottom: 32 }}>
                                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
                                    <div>
                                        <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, color: T.gold, letterSpacing: "0.18em", textTransform: "uppercase", marginBottom: 6 }}>
                                            FOUNDERHQ · MARKETS
                                        </p>
                                        <h1 style={{ fontSize: 22, fontWeight: 600, color: T.text, margin: 0, letterSpacing: "-0.02em" }}>
                                            Markets Terminal
                                        </h1>
                                    </div>
                                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                        <span style={{ width: 6, height: 6, borderRadius: "50%", background: T.up, display: "inline-block" }} />
                                        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, color: T.up, letterSpacing: "0.1em" }}>LIVE</span>
                                    </div>
                                </div>
                            </div>

                            {/* Quick-list grid */}
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 1, border: borderLine, marginBottom: 32 }}>
                                {[
                                    { label: "Hot List", icon: <Flame size={11} color={T.gold} />, items: quickLists.hot.map(sym => ({ sym, def: ALL_SYMBOLS.find(s => s.symbol === sym), pd: prices[sym] })), valueKey: "price" as const },
                                    { label: "Recent Listings", icon: <Plus size={11} color="#9B7FE8" />, items: quickLists.recent.map(sym => ({ sym, def: ALL_SYMBOLS.find(s => s.symbol === sym), pd: prices[sym] })), valueKey: "price" as const },
                                    { label: "Top Gainers", icon: <TrendingUp size={11} color={T.up} />, items: quickLists.gainers.map(def => ({ sym: def.symbol, def, pd: prices[def.symbol] })), valueKey: "change" as const },
                                    { label: "Top Volume", icon: <BarChart3 size={11} color="#5B8FE8" />, items: quickLists.byVol.map(def => ({ sym: def.symbol, def, pd: prices[def.symbol] })), valueKey: "volume" as const },
                                ].map((panel, pi) => (
                                    <div key={pi} style={{ borderRight: pi < 3 ? borderLine : "none" }}>
                                        <div style={{ padding: "12px 16px 10px", borderBottom: borderLine, display: "flex", alignItems: "center", gap: 7 }}>
                                            {panel.icon}
                                            <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, fontWeight: 600, letterSpacing: "0.13em", color: T.textDim, textTransform: "uppercase" }}>{panel.label}</span>
                                        </div>
                                        <div style={{ padding: "6px 0" }}>
                                            {panel.items.map((item, ii) => {
                                                const name = item.def?.displayName || item.sym.split(":")[1] || item.sym;
                                                const val = panel.valueKey === "price" ? (item.pd ? `$${item.pd.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : "—")
                                                    : panel.valueKey === "change" ? (item.pd ? fmt.pct(item.pd.changePct) : "—")
                                                    : (item.pd ? `${(item.pd.volume / 1e6).toFixed(1)}M` : "—");
                                                const valColor = panel.valueKey === "change" && item.pd ? (item.pd.changePct > 0 ? T.up : T.down) : T.textMuted;
                                                return (
                                                    <div key={ii} onClick={() => setSelectedSymbol(item.sym)}
                                                        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 16px", cursor: "pointer", transition: "background 0.15s" }}
                                                        onMouseEnter={e => (e.currentTarget.style.background = T.goldMuted)}
                                                        onMouseLeave={e => (e.currentTarget.style.background = "transparent")}
                                                    >
                                                        <span style={{ fontSize: 12, fontWeight: 500, color: T.text }}>{name}</span>
                                                        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: valColor, fontWeight: 500 }}>{val}</span>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {/* Filter row */}
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, flexWrap: "wrap", gap: 12 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 0, overflowX: "auto", borderBottom: borderLine }}>
                                    {["Favorites", "All", ...SECTORS.map(s => s.label)].map((label) => {
                                        const active = activeSector === label;
                                        return (
                                            <button key={label} onClick={() => setActiveSector(label)}
                                                style={{
                                                    padding: "8px 14px", background: "transparent", border: "none",
                                                    borderBottom: active ? `1px solid ${T.gold}` : "1px solid transparent",
                                                    marginBottom: -1, cursor: "pointer", whiteSpace: "nowrap",
                                                    fontFamily: "'DM Mono', monospace", fontSize: 10, fontWeight: 500,
                                                    letterSpacing: "0.08em", textTransform: "uppercase",
                                                    color: active ? T.gold : T.textDim,
                                                    display: "flex", alignItems: "center", gap: 5,
                                                }}>
                                                {label === "Favorites" && <Star size={10} style={{ fill: active ? T.gold : "none", color: active ? T.gold : T.textDim }} />}
                                                {label}
                                            </button>
                                        );
                                    })}
                                </div>
                                <div style={{ position: "relative" }}>
                                    <Search size={12} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: T.textDim }} />
                                    <input type="text" placeholder="Search symbol…" value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                                        style={{
                                            paddingLeft: 28, paddingRight: 12, paddingTop: 7, paddingBottom: 7,
                                            background: "transparent", border: borderLine,
                                            fontFamily: "'DM Mono', monospace", fontSize: 11, color: T.text, outline: "none", width: 200,
                                        }} />
                                </div>
                            </div>

                            {/* Table */}
                            <div style={{ border: borderLine, overflow: "hidden" }}>
                                <div style={{ overflowX: "auto" }}>
                                    <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
                                        <thead>
                                            <tr>
                                                <th style={{ width: 36, padding: "10px 16px", borderBottom: borderLine }}></th>
                                                <ColHeader onClick={() => handleSort("name")} active={sortField === "name"} dir={sortDirection}>Asset</ColHeader>
                                                <ColHeader onClick={() => handleSort("price")} active={sortField === "price"} dir={sortDirection}>Last Price</ColHeader>
                                                <ColHeader onClick={() => handleSort("change")} active={sortField === "change"} dir={sortDirection}>24h Change</ColHeader>
                                                <th style={{ padding: "10px 16px", fontFamily: "'DM Mono', monospace", fontSize: 9, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: T.textDim, borderBottom: borderLine, textAlign: "right" as const }} className="hidden-lg">High / Low</th>
                                                <ColHeader onClick={() => handleSort("marketCap")} active={sortField === "marketCap"} dir={sortDirection}>Mkt Cap</ColHeader>
                                                <ColHeader onClick={() => handleSort("volume")} active={sortField === "volume"} dir={sortDirection}>Volume</ColHeader>
                                                <th style={{ padding: "10px 16px", fontFamily: "'DM Mono', monospace", fontSize: 9, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: T.textDim, borderBottom: borderLine, textAlign: "center" as const }}>24h Trend</th>
                                                <th style={{ padding: "10px 16px", borderBottom: borderLine, width: 80 }}></th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {filteredSymbols.map((sym, ri) => {
                                                const pd = prices[sym.symbol];
                                                const isFav = favorites.includes(sym.symbol);
                                                const trendColor = pd ? (pd.changePct > 0 ? T.up : pd.changePct < 0 ? T.down : T.textDim) : T.textDim;
                                                const marketCap = pd ? pd.price * (OUTSTANDING_SHARES[sym.symbol] ?? 0) : 0;
                                                return (
                                                    <tr key={sym.symbol} onClick={() => setSelectedSymbol(sym.symbol)}
                                                        style={{ borderBottom: borderLine, cursor: "pointer", transition: "background 0.12s" }}
                                                        onMouseEnter={e => (e.currentTarget.style.background = T.goldMuted)}
                                                        onMouseLeave={e => (e.currentTarget.style.background = "transparent")}
                                                    >
                                                        <td style={{ padding: "12px 16px" }} onClick={e => e.stopPropagation()}>
                                                            <button onClick={() => toggleFavorite(sym.symbol)}
                                                                style={{ background: "none", border: "none", cursor: "pointer", padding: 0, display: "flex" }}>
                                                                <Star size={12} style={{ color: isFav ? "#F5C563" : T.textDim, fill: isFav ? "#F5C563" : "none" }} />
                                                            </button>
                                                        </td>
                                                        <td style={{ padding: "12px 16px" }}>
                                                            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                                                                <TickerBadge symbol={sym.symbol} color={sym.sectorColor || T.gold} />
                                                                <div>
                                                                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                                                        <span style={{ fontSize: 13, fontWeight: 500, color: T.text }}>{sym.displayName}</span>
                                                                        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, color: T.textDim, letterSpacing: "0.1em", border: `1px solid ${T.border}`, padding: "1px 5px" }}>{sym.exchange}</span>
                                                                    </div>
                                                                    <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, color: T.textDim }}>{sym.symbol}</span>
                                                                </div>
                                                            </div>
                                                        </td>
                                                        <td style={{ padding: "12px 16px", textAlign: "right" }}>
                                                            {pd ? <FlashPrice price={pd.price} direction={pd.direction} /> : <span style={{ color: T.textDim }}>—</span>}
                                                        </td>
                                                        <td style={{ padding: "12px 16px", textAlign: "right" }}>
                                                            {pd ? <ChangePill pct={pd.changePct} /> : <span style={{ color: T.textDim, fontFamily: "monospace", fontSize: 11 }}>—</span>}
                                                        </td>
                                                        <td style={{ padding: "12px 16px", textAlign: "right" }}>
                                                            <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: T.textMuted }}>
                                                                {pd ? `$${pd.high.toLocaleString(undefined, { maximumFractionDigits: 2 })} · $${pd.low.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : "—"}
                                                            </span>
                                                        </td>
                                                        <td style={{ padding: "12px 16px", textAlign: "right" }}>
                                                            <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: T.textMuted }}>{pd ? fmt.large(marketCap) : "—"}</span>
                                                        </td>
                                                        <td style={{ padding: "12px 16px", textAlign: "right" }}>
                                                            <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: T.textMuted }}>{pd ? fmt.large(pd.volume) : "—"}</span>
                                                        </td>
                                                        <td style={{ padding: "12px 16px" }}>
                                                            <div style={{ display: "flex", justifyContent: "center" }}>
                                                                <Sparkline data={pd?.history ?? []} color={trendColor} />
                                                            </div>
                                                        </td>
                                                        <td style={{ padding: "12px 16px", textAlign: "right" }} onClick={e => e.stopPropagation()}>
                                                            <button onClick={() => setSelectedSymbol(sym.symbol)}
                                                                style={{
                                                                    background: "transparent", border: borderLine,
                                                                    color: T.textMuted, fontFamily: "'DM Mono', monospace",
                                                                    fontSize: 9, letterSpacing: "0.1em", padding: "5px 10px",
                                                                    cursor: "pointer", textTransform: "uppercase" as const,
                                                                    transition: "all 0.15s",
                                                                }}
                                                                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.gold; (e.currentTarget as HTMLButtonElement).style.color = T.gold; }}
                                                                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.border; (e.currentTarget as HTMLButtonElement).style.color = T.textMuted; }}
                                                            >
                                                                View
                                                            </button>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </motion.div>
                    )}

                    {/* ══════════════ DETAIL VIEW ══════════════ */}
                    {selectedSymbol && selectedDef && (
                        <motion.div key="detail" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>

                            {/* Breadcrumb */}
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: borderLine, paddingBottom: 16, marginBottom: 28 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                    <button onClick={() => setSelectedSymbol(null)}
                                        style={{ background: "transparent", border: borderLine, color: T.textMuted, fontFamily: "'DM Mono', monospace", fontSize: 9, letterSpacing: "0.1em", padding: "6px 12px", cursor: "pointer", textTransform: "uppercase" }}>
                                        ← Markets
                                    </button>
                                    <span style={{ color: T.textDim, fontSize: 11 }}>/</span>
                                    <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: T.gold, letterSpacing: "0.1em" }}>{selectedDef.displayName}</span>
                                </div>
                                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                    <span style={{ width: 6, height: 6, borderRadius: "50%", background: T.up, display: "inline-block" }} />
                                    <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, color: T.up, letterSpacing: "0.1em" }}>LIVE</span>
                                </div>
                            </div>

                            <div style={{ display: "grid", gridTemplateColumns: "1fr 340px", gap: 24, alignItems: "start" }}>

                                {/* ── Left: chart + stats ── */}
                                <div>
                                    {/* Title row */}
                                    <div style={{ display: "flex", alignItems: "flex-start", gap: 16, marginBottom: 24 }}>
                                        <TickerBadge symbol={selectedDef.symbol} color={selectedDef.sectorColor || T.gold} />
                                        <div style={{ flex: 1 }}>
                                            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                                                <h2 style={{ fontSize: 18, fontWeight: 600, color: T.text, margin: 0, letterSpacing: "-0.01em" }}>{selectedDef.displayName}</h2>
                                                <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, border: `1px solid ${T.gold}40`, color: T.gold, padding: "2px 7px", letterSpacing: "0.12em" }}>
                                                    {selectedDef.exchange}
                                                </span>
                                            </div>
                                            <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, color: T.textDim, margin: "4px 0 0", letterSpacing: "0.06em" }}>
                                                {selectedDef.symbol} · {selectedDef.sector}
                                            </p>
                                        </div>
                                    </div>

                                    {/* Price headline */}
                                    <div style={{ display: "flex", alignItems: "baseline", gap: 14, marginBottom: 20 }}>
                                        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 36, fontWeight: 500, color: T.text, letterSpacing: "-0.02em" }}>
                                            {selectedPrice ? `$${selectedPrice.price.toLocaleString(undefined, { minimumFractionDigits: 2 })}` : "—"}
                                        </span>
                                        {selectedPrice && <ChangePill pct={selectedPrice.changePct} />}
                                        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: T.textDim, marginLeft: "auto" }}>24h change</span>
                                    </div>

                                    {/* Time range tabs */}
                                    <div style={{ display: "flex", gap: 0, borderBottom: borderLine, marginBottom: 20 }}>
                                        {["1D", "7D", "1M", "3M", "1Y", "YTD"].map((tl, i) => (
                                            <button key={tl}
                                                style={{
                                                    padding: "6px 14px", background: "transparent", border: "none",
                                                    borderBottom: i === 0 ? `1px solid ${T.gold}` : "1px solid transparent",
                                                    marginBottom: -1, cursor: "pointer",
                                                    fontFamily: "'DM Mono', monospace", fontSize: 10, fontWeight: 500,
                                                    letterSpacing: "0.08em", color: i === 0 ? T.gold : T.textDim,
                                                }}>
                                                {tl}
                                            </button>
                                        ))}
                                    </div>

                                    {/* Chart */}
                                    <div style={{ border: borderLine, padding: "20px 16px 16px" }}>
                                        <LargeChart data={selectedPrice?.history ?? []} color={selectedDef.sectorColor || T.gold} />

                                        {/* Stat bar */}
                                        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 0, borderTop: borderLine, marginTop: 16, paddingTop: 16 }}>
                                            {[
                                                { label: "24h High", value: selectedPrice ? `$${selectedPrice.high.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : "—" },
                                                { label: "24h Low", value: selectedPrice ? `$${selectedPrice.low.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : "—" },
                                                { label: "Volume", value: selectedPrice ? fmt.large(selectedPrice.volume) : "—" },
                                            ].map((s, i) => (
                                                <div key={i} style={{ borderRight: i < 2 ? borderLine : "none", paddingLeft: i > 0 ? 16 : 0, paddingRight: 16 }}>
                                                    <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", textTransform: "uppercase", color: T.textDim, margin: "0 0 6px" }}>{s.label}</p>
                                                    <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 14, fontWeight: 500, color: T.text, margin: 0 }}>{s.value}</p>
                                                </div>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Alert panel */}
                                    <div style={{ border: borderLine, borderTop: "none", padding: "16px" }}>
                                        <SectionLabel>Price Alert</SectionLabel>
                                        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                                            <select value={alertDir} onChange={e => setAlertDir(e.target.value)}
                                                style={{ background: "transparent", border: borderLine, color: T.textMuted, fontFamily: "'DM Mono', monospace", fontSize: 10, padding: "7px 10px", letterSpacing: "0.06em", outline: "none" }}>
                                                <option value="above">Above</option>
                                                <option value="below">Below</option>
                                            </select>
                                            <input type="number" placeholder="0.00" value={alertThreshold} onChange={e => setAlertThreshold(e.target.value)}
                                                style={{ flex: 1, background: "transparent", border: borderLine, color: T.text, fontFamily: "'DM Mono', monospace", fontSize: 12, padding: "7px 12px", outline: "none" }} />
                                            <button onClick={handleSetAlert} disabled={settingAlert}
                                                style={{ background: "transparent", border: borderLine, color: T.gold, fontFamily: "'DM Mono', monospace", fontSize: 9, letterSpacing: "0.1em", padding: "7px 16px", cursor: "pointer", textTransform: "uppercase" }}>
                                                {settingAlert ? "Setting..." : "Set Alert"}
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                {/* ── Right: Founder Analysis panel ── */}
                                <div style={{ border: borderLine, position: "sticky", top: 24, background: T.surface2 }}>
                                    {/* Panel Title */}
                                    <div style={{ borderBottom: borderLine, padding: "13px 20px", display: "flex", alignItems: "center", gap: 8 }}>
                                        <Activity size={14} color={T.gold} />
                                        <span style={{
                                            fontFamily: "'DM Mono', monospace", fontSize: 10, fontWeight: 600,
                                            letterSpacing: "0.15em", textTransform: "uppercase", color: T.gold
                                        }}>
                                            Founder Strategic Analysis
                                        </span>
                                    </div>

                                    <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 20 }}>
                                        {loadingAnalysis ? (
                                            <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: T.textMuted, textAlign: "center", margin: "20px 0" }}>
                                                Generating strategic report...
                                            </p>
                                        ) : analysisData?.analysis ? (
                                            <>
                                                {/* Strategic Role */}
                                                <div>
                                                    <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, color: T.textDim, letterSpacing: "0.14em", textTransform: "uppercase", margin: "0 0 6px" }}>
                                                        Strategic Role
                                                    </p>
                                                    <p style={{ fontSize: 12, fontWeight: 500, color: T.text, margin: 0, lineHeight: 1.5 }}>
                                                        {analysisData.analysis.strategic_role}
                                                    </p>
                                                </div>

                                                {/* Condition */}
                                                <div>
                                                    <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, color: T.textDim, letterSpacing: "0.14em", textTransform: "uppercase", margin: "0 0 6px" }}>
                                                        Asset Condition
                                                    </p>
                                                    <span style={{
                                                        fontFamily: "'DM Mono', monospace", fontSize: 9, fontWeight: 600,
                                                        background: T.goldMuted, color: T.gold, padding: "2px 7px", letterSpacing: "0.08em"
                                                    }}>
                                                        {analysisData.analysis.condition.toUpperCase()}
                                                    </span>
                                                </div>

                                                {/* Founder's Need */}
                                                <div>
                                                    <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, color: T.textDim, letterSpacing: "0.14em", textTransform: "uppercase", margin: "0 0 6px" }}>
                                                        Founder's Core Purpose
                                                    </p>
                                                    <p style={{ fontSize: 11, color: T.textMuted, margin: 0, lineHeight: 1.5 }}>
                                                        {analysisData.analysis.founder_need}
                                                    </p>
                                                </div>

                                                {/* Liquidity & Risk */}
                                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, borderTop: borderLine, borderBottom: borderLine, padding: "12px 0" }}>
                                                    <div>
                                                        <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, color: T.textDim, letterSpacing: "0.12em", textTransform: "uppercase", margin: "0 0 4px" }}>
                                                            Liquidity
                                                        </p>
                                                        <p style={{ fontSize: 11, fontWeight: 500, color: T.text, margin: 0 }}>
                                                            {analysisData.analysis.liquidity_rating}
                                                        </p>
                                                    </div>
                                                    <div>
                                                        <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, color: T.textDim, letterSpacing: "0.12em", textTransform: "uppercase", margin: "0 0 4px" }}>
                                                            Risk Profile
                                                        </p>
                                                        <p style={{ fontSize: 11, fontWeight: 500, color: T.text, margin: 0 }}>
                                                            {analysisData.analysis.risk_profile}
                                                        </p>
                                                    </div>
                                                </div>

                                                {/* Capital Allocation advice */}
                                                <div>
                                                    <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, color: T.textDim, letterSpacing: "0.14em", textTransform: "uppercase", margin: "0 0 6px" }}>
                                                        Capital Allocation Advice
                                                    </p>
                                                    <p style={{ fontSize: 11, color: T.textMuted, margin: 0, lineHeight: 1.5, fontStyle: "italic" }}>
                                                        "{analysisData.analysis.capital_allocation_advice}"
                                                    </p>
                                                </div>

                                                {/* Sector Dominance / Competitor Index Gauge */}
                                                <div>
                                                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                                                        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, color: T.textDim, letterSpacing: "0.12em", textTransform: "uppercase" }}>
                                                            Domain Dominance
                                                        </span>
                                                        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, color: T.gold, fontWeight: 600 }}>
                                                            {analysisData.analysis.competitor_index}/100
                                                        </span>
                                                    </div>
                                                    <div style={{ width: "100%", height: 3, background: T.border, borderRadius: 1 }}>
                                                        <div style={{ width: `${analysisData.analysis.competitor_index}%`, height: "100%", background: T.gold }} />
                                                    </div>
                                                </div>
                                            </>
                                        ) : (
                                            <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: T.textMuted, textAlign: "center", margin: "20px 0" }}>
                                                Select a stock to view analysis.
                                            </p>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </DashboardLayout>
    );
}