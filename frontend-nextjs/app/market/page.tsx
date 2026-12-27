"use client";

import React, { useEffect, useMemo, useState, useCallback } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import {
    Star,
    Search,
    Bell,
    TrendingUp,
    TrendingDown,
    Sparkles,
    Newspaper,
    History,
    Info,
    List,
    Trash2,
    RefreshCw,
} from "lucide-react";
import { useFCSSocket, SECTORS } from "@/hooks/useFCSSocket";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/api";
import { StartupLeagueSection, type LeagueConfigResponse } from "@/components/market/StartupLeagueSection";
import { TradingViewChart } from "@/components/market/TradingViewChart";
import { CompactGaugeCard, FullTechnicalsPanel } from "@/components/market/TechnicalsGauge";
import { CompanyNewsPanel } from "@/components/market/CompanyNewsPanel";
import { StockInfoPanel, HistoricalDataPanel } from "@/components/market/StockInfoAndHistory";
import {
    buildLocalHistory,
    buildLocalOverviewBundle,
    formatCompact,
    type HistoryPayload,
    type StockOverviewBundle,
} from "@/lib/marketIntel";

const ALL_SYMBOLS = SECTORS.flatMap(s =>
    s.symbols.map(sym => ({
        ...sym,
        sector: s.label,
        category: s.label.toLowerCase(),
        sectorColor: s.color,
    }))
);

function MiniSparkline({ data, up }: { data: number[]; up: boolean }) {
    if (!data || data.length < 2) return null;
    const w = 44, h = 18;
    const min = Math.min(...data), max = Math.max(...data);
    const range = max - min || 1;
    const pts = data.map((v, i) => {
        const x = (i / (data.length - 1)) * w;
        const y = h - ((v - min) / range) * (h - 2) - 1;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(" ");
    return (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ display: "block", flexShrink: 0 }}>
            <polyline points={pts} fill="none" stroke={up ? "#089981" : "#F23645"} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

function SymbolBadge({ symbol, color }: { symbol: string; color: string }) {
    const abbr = symbol.includes(":") ? symbol.split(":")[1].slice(0, 3) : symbol.slice(0, 4);
    return (
        <div style={{
            width: 34,
            height: 34,
            borderRadius: 10,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: `color-mix(in srgb, ${color} 14%, transparent)`,
            border: `1px solid color-mix(in srgb, ${color} 32%, transparent)`,
            color,
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: 9.5,
            fontWeight: 800,
            flexShrink: 0,
        }}>
            {abbr.toUpperCase()}
        </div>
    );
}

function fmtSpot(price: number, category?: string): string {
    if (category === "forex" || price < 5) return price.toFixed(4);
    return price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function MarketPage() {
    const { user } = useAuth();
    const [mounted, setMounted] = useState(false);
    const [terminalSection, setTerminalSection] = useState<"markets" | "league">("markets");
    const [leagueEnabled, setLeagueEnabled] = useState(true);
    const [leagueConfig, setLeagueConfig] = useState<LeagueConfigResponse | null>(null);

    // Active selected stock — default immediately to NVDA like TradingView Supercharts
    const [selectedSymbol, setSelectedSymbol] = useState<string>("NVDA");
    const [timeframe, setTimeframe] = useState<string>("3M");
    const [bottomTab, setBottomTab] = useState<"info" | "history" | "technicals" | "news" | "alerts">("info");
    const [rightTab, setRightTab] = useState<"watchlist" | "ai" | "alerts">("watchlist");

    // Watchlist filters
    const [activeSector, setActiveSector] = useState<string>("All");
    const [searchQuery, setSearchQuery] = useState<string>("");
    const [favorites, setFavorites] = useState<string[]>(["NVDA", "AAPL", "MSFT", "BINANCE:BTCUSDT", "XAU"]);

    // Overview bundle & timeframe history
    const [overview, setOverview] = useState<StockOverviewBundle | null>(null);
    const [historyOverride, setHistoryOverride] = useState<HistoryPayload | null>(null);
    const [loadingOverview, setLoadingOverview] = useState<boolean>(false);
    const [loadingHistory, setLoadingHistory] = useState<boolean>(false);

    // Alerts & treasury calculator
    const [alerts, setAlerts] = useState<Array<{ id: string; ticker: string; threshold: number; direction: string; is_active: boolean; triggered: boolean }>>([]);
    const [loadingAlerts, setLoadingAlerts] = useState(false);
    const [alertThreshold, setAlertThreshold] = useState("");
    const [alertDir, setAlertDir] = useState<"above" | "below">("above");
    const [settingAlert, setSettingAlert] = useState(false);
    const [calcAllocUsd, setCalcAllocUsd] = useState("50000");
    const treasuryReserveUsd = 1_000_000;

    const { prices, connected } = useFCSSocket("Stocks", true);

    const selectedDef = useMemo(
        () => ALL_SYMBOLS.find(s => s.symbol === selectedSymbol) || ALL_SYMBOLS[0],
        [selectedSymbol]
    );
    const liveData = prices[selectedDef.symbol];
    const livePx = liveData?.price ?? 0;

    const fetchAlerts = useCallback(async () => {
        setLoadingAlerts(true);
        try {
            const data = await apiFetch("/market/alerts", { bypassCache: true });
            if (Array.isArray(data)) setAlerts(data);
        } catch {
            /* unauthenticated or offline */
        } finally {
            setLoadingAlerts(false);
        }
    }, []);

    useEffect(() => {
        setMounted(true);
        const saved = localStorage.getItem("market-favorites");
        if (saved) {
            try {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed) && parsed.length > 0) setFavorites(parsed);
            } catch { /* ignore */ }
        }
        fetchAlerts();
        apiFetch("/league/config", { bypassCache: true })
            .then((cfg: LeagueConfigResponse) => {
                if (cfg) {
                    setLeagueConfig(cfg);
                    setLeagueEnabled(cfg.league_enabled !== false);
                }
            })
            .catch(() => { /* keep tab visible */ });
    }, [fetchAlerts]);

    // Fetch full overview bundle when selected stock changes (with instant local fallback)
    const loadOverview = useCallback(async (symbol: string, tf: string) => {
        const def = ALL_SYMBOLS.find(s => s.symbol === symbol);
        if (!def) return;
        const p = prices[symbol];
        const fallback = buildLocalOverviewBundle(
            def.symbol,
            def.displayName,
            def.exchange,
            def.category,
            p?.price ?? 100,
            p?.change ?? 0,
            p?.changePct ?? 0,
            tf
        );
        setOverview(fallback);
        setHistoryOverride(null);
        setLoadingOverview(true);
        try {
            const enc = encodeURIComponent(symbol);
            const data = await apiFetch(`/market/stocks/${enc}/overview?timeframe=${tf}`, { bypassCache: true });
            if (data && data.ticker) {
                setOverview(data as StockOverviewBundle);
            }
        } catch {
            /* stay smoothly on deterministic fallback */
        } finally {
            setLoadingOverview(false);
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (!mounted) return;
        loadOverview(selectedSymbol, timeframe);
    }, [mounted, selectedSymbol, loadOverview]);

    // Fetch fresh OHLCV candles when timeframe changes
    const handleTimeframeChange = async (tf: string) => {
        setTimeframe(tf);
        const def = selectedDef;
        const localHist = buildLocalHistory(
            def.symbol,
            tf,
            livePx || overview?.price || 100,
            def.category,
            overview?.info?.avg_volume ?? 18e6
        );
        setHistoryOverride(localHist);
        setLoadingHistory(true);
        try {
            const enc = encodeURIComponent(def.symbol);
            const data = await apiFetch(`/market/stocks/${enc}/history?timeframe=${tf}`, { bypassCache: true });
            if (data && Array.isArray(data.candles) && data.candles.length > 0) {
                setHistoryOverride(data as HistoryPayload);
            }
        } catch {
            /* keep localHist */
        } finally {
            setLoadingHistory(false);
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

    const handleSetAlert = async () => {
        if (!selectedSymbol || !alertThreshold) return;
        setSettingAlert(true);
        try {
            await apiFetch("/market/alerts", {
                method: "POST",
                body: JSON.stringify({
                    ticker: selectedSymbol,
                    threshold: parseFloat(alertThreshold),
                    direction: alertDir,
                }),
            });
            toast("success", "Alert created", `${selectedDef.displayName} ${alertDir} $${alertThreshold}`);
            setAlertThreshold("");
            await fetchAlerts();
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Sign in to persist price alerts.";
            toast("error", "Alert failed", msg);
        } finally {
            setSettingAlert(false);
        }
    };

    const handleDeleteAlert = async (alertId: string) => {
        try {
            await apiFetch(`/market/alerts/${alertId}`, { method: "DELETE" });
            setAlerts(prev => prev.filter(a => a.id !== alertId));
            toast("info", "Alert deleted", "");
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Request failed.";
            toast("error", "Delete failed", msg);
        }
    };

    const filteredWatchlist = useMemo(() => {
        let list = activeSector === "Fav"
            ? ALL_SYMBOLS.filter(s => favorites.includes(s.symbol))
            : activeSector === "All"
            ? ALL_SYMBOLS
            : ALL_SYMBOLS.filter(s => s.sector === activeSector);
        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase();
            list = list.filter(s =>
                s.displayName.toLowerCase().includes(q) ||
                s.symbol.toLowerCase().includes(q) ||
                s.sector.toLowerCase().includes(q)
            );
        }
        return list;
    }, [activeSector, favorites, searchQuery]);

    const activeHistory = historyOverride || overview?.history;
    const symbolAlerts = useMemo(
        () => alerts.filter(a => a.ticker?.toUpperCase() === selectedSymbol.toUpperCase()),
        [alerts, selectedSymbol]
    );

    const displayPrice = livePx || overview?.price || 0;
    const displayChange = liveData?.change ?? overview?.change ?? 0;
    const displayChangePct = liveData?.changePct ?? overview?.change_pct ?? 0;
    const isUp = displayChangePct >= 0;
    const isFav = favorites.includes(selectedDef.symbol);
    const parsedAlloc = Math.max(0, parseFloat(calcAllocUsd) || 0);
    const estUnits = displayPrice > 0 ? parsedAlloc / displayPrice : 0;
    const reservePct = treasuryReserveUsd > 0 ? (parsedAlloc / treasuryReserveUsd) * 100 : 0;

    if (!mounted) return null;

    return (
        <DashboardLayout>
            <style>{`
                .tv-workspace { display: grid; grid-template-columns: minmax(0, 1fr) 332px; gap: 14px; align-items: start; }
                .tv-ticker-scroll::-webkit-scrollbar { height: 0; }
                @media (max-width: 1120px) {
                    .tv-workspace { grid-template-columns: 1fr; }
                }
            `}</style>

            <div style={{ maxWidth: 1620, margin: "0 auto", padding: "12px 16px 64px" }}>
                {/* ── Top Live Scrolling Ticker Strip (TradingView-style) ── */}
                <div
                    className="tv-ticker-scroll"
                    style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        overflowX: "auto",
                        paddingBottom: 10,
                        marginBottom: 12,
                        borderBottom: "1px solid var(--border-default)",
                    }}
                >
                    {ALL_SYMBOLS.slice(0, 14).map(sym => {
                        const pd = prices[sym.symbol];
                        const up = (pd?.changePct ?? 0) >= 0;
                        const active = sym.symbol === selectedSymbol && terminalSection === "markets";
                        return (
                            <button
                                key={sym.symbol}
                                onClick={() => { setTerminalSection("markets"); setSelectedSymbol(sym.symbol); }}
                                style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 7,
                                    padding: "5px 10px",
                                    borderRadius: 999,
                                    border: active ? "1px solid var(--accent-border)" : "1px solid var(--border-default)",
                                    background: active ? "var(--accent-soft)" : "var(--card-bg)",
                                    cursor: "pointer",
                                    whiteSpace: "nowrap",
                                    flexShrink: 0,
                                }}
                            >
                                <span style={{ fontSize: 10.5, fontWeight: 700, color: active ? "var(--accent-violet)" : "var(--text-primary)" }}>
                                    {sym.displayName}
                                </span>
                                <span style={{ fontSize: 10, fontFamily: "monospace", color: "var(--text-secondary)" }}>
                                    {pd ? fmtSpot(pd.price, sym.category) : "—"}
                                </span>
                                <span style={{ fontSize: 10, fontWeight: 700, fontFamily: "monospace", color: up ? "#089981" : "#F23645" }}>
                                    {pd ? `${up ? "+" : ""}${pd.changePct.toFixed(2)}%` : ""}
                                </span>
                            </button>
                        );
                    })}
                </div>

                {/* ── Terminal Header & Markets/League Switcher ── */}
                <div style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 12,
                    marginBottom: 14,
                }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <div>
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <h1 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "var(--text-primary)", letterSpacing: "-0.02em" }}>
                                    {terminalSection === "league" && leagueEnabled ? "Startup League" : "Market Terminal"}
                                </h1>
                                <span style={{
                                    display: "inline-flex", alignItems: "center", gap: 5,
                                    fontSize: 9.5, fontWeight: 700, fontFamily: "monospace",
                                    padding: "2px 8px", borderRadius: 999,
                                    background: connected ? "rgba(8,153,129,0.14)" : "rgba(245,158,11,0.14)",
                                    color: connected ? "#089981" : "#F59E0B",
                                }}>
                                    <span style={{ width: 6, height: 6, borderRadius: "50%", background: connected ? "#089981" : "#F59E0B" }} />
                                    {connected ? "LIVE FEED" : "STREAMING"}
                                </span>
                            </div>
                        </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        {terminalSection === "markets" && (
                            <button
                                onClick={() => loadOverview(selectedSymbol, timeframe)}
                                title="Refresh market intelligence"
                                style={{
                                    display: "inline-flex", alignItems: "center", gap: 5,
                                    padding: "6px 11px", borderRadius: 8,
                                    border: "1px solid var(--border-default)", background: "var(--card-bg)",
                                    color: "var(--text-secondary)", fontSize: 11, fontWeight: 600, cursor: "pointer",
                                }}
                            >
                                <RefreshCw size={12} className={loadingOverview ? "animate-spin" : ""} />
                                Sync
                            </button>
                        )}
                        {leagueEnabled && (
                            <div style={{ display: "flex", border: "1px solid var(--border-default)", borderRadius: 9, background: "var(--card-bg)", overflow: "hidden" }}>
                                <button
                                    onClick={() => setTerminalSection("markets")}
                                    style={{
                                        padding: "6px 13px", border: "none", cursor: "pointer",
                                        background: terminalSection === "markets" ? "var(--accent-cta)" : "transparent",
                                        color: terminalSection === "markets" ? "var(--accent-contrast)" : "var(--text-secondary)",
                                        fontSize: 11, fontWeight: 700,
                                    }}
                                >
                                    Supercharts
                                </button>
                                <button
                                    onClick={() => setTerminalSection("league")}
                                    style={{
                                        padding: "6px 13px", border: "none", borderLeft: "1px solid var(--border-default)", cursor: "pointer",
                                        background: terminalSection === "league" ? "var(--accent-cta)" : "transparent",
                                        color: terminalSection === "league" ? "var(--accent-contrast)" : "var(--text-secondary)",
                                        fontSize: 11, fontWeight: 700,
                                    }}
                                >
                                    Startup League
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                {leagueEnabled && terminalSection === "league" ? (
                    <StartupLeagueSection leagueConfig={leagueConfig} userRole={user?.role} />
                ) : (
                    <div className="tv-workspace">
                        {/* ══════════ LEFT MAIN COLUMN: Header + Chart + Research Tabs ══════════ */}
                        <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
                            {/* Active Stock Header Ribbon */}
                            <div style={{
                                border: "1px solid var(--border-default)",
                                borderRadius: 12,
                                background: "var(--card-bg)",
                                padding: "14px 18px",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                flexWrap: "wrap",
                                gap: 16,
                            }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                                    <SymbolBadge symbol={selectedDef.symbol} color={selectedDef.sectorColor} />
                                    <div>
                                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "var(--text-primary)", letterSpacing: "-0.02em" }}>
                                                {overview?.name || selectedDef.displayName}
                                            </h2>
                                            <span style={{
                                                fontSize: 10, fontFamily: "monospace", fontWeight: 700,
                                                padding: "2px 7px", borderRadius: 6,
                                                background: "var(--surface-2)", color: "var(--text-secondary)",
                                                border: "1px solid var(--border-default)",
                                            }}>
                                                {selectedDef.exchange} : {selectedDef.symbol.includes(":") ? selectedDef.symbol.split(":")[1] : selectedDef.symbol}
                                            </span>
                                            {overview?.ai_recommendation && (
                                                <button
                                                    onClick={() => setBottomTab("technicals")}
                                                    style={{
                                                        display: "inline-flex", alignItems: "center", gap: 4,
                                                        fontSize: 9.5, fontWeight: 800, fontFamily: "monospace",
                                                        padding: "2px 8px", borderRadius: 999, border: "none", cursor: "pointer",
                                                        background: overview.ai_recommendation.rating.includes("BUY")
                                                            ? "rgba(8,153,129,0.18)"
                                                            : overview.ai_recommendation.rating.includes("SELL")
                                                            ? "rgba(242,54,69,0.18)"
                                                            : "rgba(148,163,184,0.18)",
                                                        color: overview.ai_recommendation.rating.includes("BUY")
                                                            ? "#089981"
                                                            : overview.ai_recommendation.rating.includes("SELL")
                                                            ? "#F23645"
                                                            : "var(--text-secondary)",
                                                    }}
                                                >
                                                    <Sparkles size={10} />
                                                    AI: {overview.ai_recommendation.rating}
                                                </button>
                                            )}
                                        </div>
                                        <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginTop: 4, flexWrap: "wrap" }}>
                                            <span style={{ fontSize: 26, fontWeight: 800, fontFamily: "'JetBrains Mono', monospace", color: "var(--text-primary)", letterSpacing: "-0.02em" }}>
                                                ${fmtSpot(displayPrice, selectedDef.category)}
                                            </span>
                                            <span style={{
                                                display: "inline-flex", alignItems: "center", gap: 3,
                                                fontSize: 12, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace",
                                                color: isUp ? "#089981" : "#F23645",
                                            }}>
                                                {isUp ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                                                {displayChange >= 0 ? "+" : ""}{fmtSpot(Math.abs(displayChange), selectedDef.category)} ({isUp ? "+" : ""}{displayChangePct.toFixed(2)}%)
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
                                    <div style={{ display: "flex", gap: 16, fontSize: 11 }}>
                                        {[
                                            { label: "HIGH", val: liveData ? `$${fmtSpot(liveData.high, selectedDef.category)}` : "—" },
                                            { label: "LOW", val: liveData ? `$${fmtSpot(liveData.low, selectedDef.category)}` : "—" },
                                            { label: "MKT CAP", val: formatCompact(overview?.info?.market_cap) },
                                            { label: "VOL", val: formatCompact(liveData?.volume ?? overview?.info?.avg_volume, "") },
                                        ].map(m => (
                                            <div key={m.label}>
                                                <div style={{ fontSize: 9, color: "var(--text-tertiary)", fontFamily: "monospace", letterSpacing: "0.08em" }}>{m.label}</div>
                                                <div style={{ fontSize: 12, fontWeight: 700, fontFamily: "monospace", color: "var(--text-primary)", marginTop: 2 }}>{m.val}</div>
                                            </div>
                                        ))}
                                    </div>

                                    <div style={{ display: "flex", gap: 6 }}>
                                        <button
                                            onClick={() => toggleFavorite(selectedDef.symbol)}
                                            title={isFav ? "Remove from watchlist" : "Add to watchlist"}
                                            style={{
                                                display: "inline-flex", alignItems: "center", gap: 5,
                                                padding: "6px 10px", borderRadius: 8, cursor: "pointer",
                                                border: isFav ? "1px solid var(--accent-border)" : "1px solid var(--border-default)",
                                                background: isFav ? "var(--accent-soft)" : "var(--surface-1)",
                                                color: isFav ? "var(--accent-violet)" : "var(--text-secondary)",
                                                fontSize: 11, fontWeight: 600,
                                            }}
                                        >
                                            <Star size={13} fill={isFav ? "currentColor" : "none"} />
                                        </button>
                                        <button
                                            onClick={() => setRightTab("alerts")}
                                            title="Price Alerts"
                                            style={{
                                                display: "inline-flex", alignItems: "center", gap: 5,
                                                padding: "6px 10px", borderRadius: 8, cursor: "pointer",
                                                border: "1px solid var(--border-default)",
                                                background: "var(--surface-1)",
                                                color: "var(--text-secondary)",
                                                fontSize: 11, fontWeight: 600,
                                            }}
                                        >
                                            <Bell size={13} />
                                            <span>{symbolAlerts.length}</span>
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* TradingView Superchart */}
                            <TradingViewChart
                                ticker={selectedDef.symbol}
                                displayName={selectedDef.displayName}
                                exchange={selectedDef.exchange}
                                candles={activeHistory?.candles || []}
                                timeframe={timeframe}
                                onTimeframeChange={handleTimeframeChange}
                                livePrice={displayPrice}
                                pivotLevels={overview?.ai_recommendation?.levels}
                                loading={loadingHistory && !activeHistory?.candles?.length}
                            />

                            {/* Bottom Tabbed Intelligence Deck */}
                            <div style={{
                                border: "1px solid var(--border-default)",
                                borderRadius: 12,
                                background: "var(--card-bg)",
                                overflow: "hidden",
                            }}>
                                <div style={{
                                    display: "flex",
                                    alignItems: "center",
                                    borderBottom: "1px solid var(--border-default)",
                                    background: "var(--surface-1)",
                                    overflowX: "auto",
                                    padding: "0 10px",
                                }}>
                                    {([
                                        { id: "info", label: "Overview & Stock Info", Icon: Info },
                                        { id: "history", label: "Historical Data", Icon: History },
                                        { id: "technicals", label: "AI Recommendation & Technicals", Icon: Sparkles },
                                        { id: "news", label: `News (${overview?.news?.length ?? 0})`, Icon: Newspaper },
                                        { id: "alerts", label: `Alerts (${symbolAlerts.length})`, Icon: Bell },
                                    ] as const).map(({ id, label, Icon }) => {
                                        const active = bottomTab === id;
                                        return (
                                            <button
                                                key={id}
                                                onClick={() => setBottomTab(id)}
                                                style={{
                                                    display: "inline-flex",
                                                    alignItems: "center",
                                                    gap: 6,
                                                    padding: "12px 14px",
                                                    border: "none",
                                                    borderBottom: active ? "2px solid var(--accent-violet)" : "2px solid transparent",
                                                    marginBottom: -1,
                                                    background: "transparent",
                                                    color: active ? "var(--accent-violet)" : "var(--text-secondary)",
                                                    fontSize: 12,
                                                    fontWeight: active ? 700 : 500,
                                                    whiteSpace: "nowrap",
                                                    cursor: "pointer",
                                                }}
                                            >
                                                <Icon size={13} />
                                                {label}
                                            </button>
                                        );
                                    })}
                                </div>

                                <div style={{ padding: 18 }}>
                                    {bottomTab === "info" && overview && (
                                        <StockInfoPanel
                                            name={overview.name}
                                            ticker={overview.ticker}
                                            exchange={overview.exchange}
                                            price={displayPrice}
                                            info={overview.info}
                                        />
                                    )}

                                    {bottomTab === "history" && activeHistory && (
                                        <HistoricalDataPanel
                                            ticker={selectedDef.symbol}
                                            timeframe={timeframe}
                                            candles={activeHistory.candles}
                                            stats={activeHistory.stats}
                                        />
                                    )}

                                    {bottomTab === "technicals" && overview && (
                                        <FullTechnicalsPanel rec={overview.ai_recommendation} price={displayPrice} />
                                    )}

                                    {bottomTab === "news" && overview && (
                                        <CompanyNewsPanel news={overview.news} companyName={overview.name} />
                                    )}

                                    {bottomTab === "alerts" && (
                                        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                                <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-primary)" }}>
                                                    Active Price Alerts for {selectedDef.displayName}
                                                </span>
                                                <button
                                                    onClick={fetchAlerts}
                                                    style={{
                                                        padding: "4px 10px", borderRadius: 7,
                                                        border: "1px solid var(--border-default)", background: "var(--surface-1)",
                                                        color: "var(--text-secondary)", fontSize: 10.5, fontWeight: 600, cursor: "pointer",
                                                    }}
                                                >
                                                    {loadingAlerts ? "Syncing…" : "Refresh"}
                                                </button>
                                            </div>
                                            {symbolAlerts.length === 0 ? (
                                                <div style={{ padding: 24, textAlign: "center", fontSize: 12, color: "var(--text-tertiary)", border: "1px solid var(--border-default)", borderRadius: 10 }}>
                                                    No price alerts configured for {selectedDef.displayName}. Use the right-side Alerts tab to add one.
                                                </div>
                                            ) : (
                                                symbolAlerts.map(al => (
                                                    <div key={al.id} style={{
                                                        display: "flex", alignItems: "center", justifyContent: "space-between",
                                                        padding: "10px 14px", borderRadius: 10,
                                                        border: "1px solid var(--border-default)", background: "var(--surface-1)",
                                                    }}>
                                                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                                            <span style={{
                                                                fontSize: 10, fontWeight: 700, fontFamily: "monospace", textTransform: "uppercase",
                                                                padding: "2px 8px", borderRadius: 999,
                                                                background: al.direction === "above" ? "rgba(8,153,129,0.16)" : "rgba(242,54,69,0.16)",
                                                                color: al.direction === "above" ? "#089981" : "#F23645",
                                                            }}>
                                                                {al.direction}
                                                            </span>
                                                            <span style={{ fontSize: 13, fontWeight: 700, fontFamily: "monospace", color: "var(--text-primary)" }}>
                                                                ${al.threshold.toLocaleString()}
                                                            </span>
                                                            <span style={{ fontSize: 10, fontFamily: "monospace", color: "var(--text-tertiary)" }}>
                                                                {al.triggered ? "TRIGGERED" : al.is_active ? "ARMED" : "PAUSED"}
                                                            </span>
                                                        </div>
                                                        <button
                                                            onClick={() => handleDeleteAlert(al.id)}
                                                            style={{
                                                                padding: 6, borderRadius: 7, border: "1px solid var(--border-default)",
                                                                background: "transparent", color: "#F23645", cursor: "pointer",
                                                            }}
                                                        >
                                                            <Trash2 size={13} />
                                                        </button>
                                                    </div>
                                                ))
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* ══════════ RIGHT STICKY RAIL: Watchlist | AI Signal | Alerts ══════════ */}
                        <div style={{
                            border: "1px solid var(--border-default)",
                            borderRadius: 12,
                            background: "var(--card-bg)",
                            position: "sticky",
                            top: 16,
                            overflow: "hidden",
                            display: "flex",
                            flexDirection: "column",
                            maxHeight: "calc(100vh - 36px)",
                        }}>
                            {/* Rail Tab Switcher */}
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", borderBottom: "1px solid var(--border-default)", background: "var(--surface-1)" }}>
                                {([
                                    { id: "watchlist", label: "Watchlist", Icon: List },
                                    { id: "ai", label: "AI Signal", Icon: Sparkles },
                                    { id: "alerts", label: "Alerts", Icon: Bell },
                                ] as const).map(({ id, label, Icon }) => {
                                    const active = rightTab === id;
                                    return (
                                        <button
                                            key={id}
                                            onClick={() => setRightTab(id)}
                                            style={{
                                                display: "flex", alignItems: "center", justifyContent: "center", gap: 5,
                                                padding: "11px 6px", border: "none",
                                                borderBottom: active ? "2px solid var(--accent-violet)" : "2px solid transparent",
                                                background: active ? "var(--card-bg)" : "transparent",
                                                color: active ? "var(--accent-violet)" : "var(--text-secondary)",
                                                fontSize: 11, fontWeight: 700, cursor: "pointer",
                                            }}
                                        >
                                            <Icon size={12} />
                                            {label}
                                        </button>
                                    );
                                })}
                            </div>

                            <div style={{ overflowY: "auto", flex: 1 }}>
                                {rightTab === "watchlist" && (
                                    <div style={{ display: "flex", flexDirection: "column" }}>
                                        {/* Search + Filter Chips */}
                                        <div style={{ padding: "10px 12px", borderBottom: "1px solid var(--border-default)", display: "flex", flexDirection: "column", gap: 8 }}>
                                            <div style={{ position: "relative" }}>
                                                <Search size={13} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--text-tertiary)" }} />
                                                <input
                                                    type="text"
                                                    placeholder="Search symbol (AAPL, BTC, Gold)…"
                                                    value={searchQuery}
                                                    onChange={e => setSearchQuery(e.target.value)}
                                                    style={{
                                                        width: "100%",
                                                        padding: "7px 10px 7px 30px",
                                                        borderRadius: 8,
                                                        border: "1px solid var(--border-default)",
                                                        background: "var(--surface-1)",
                                                        color: "var(--text-primary)",
                                                        fontSize: 11.5,
                                                        outline: "none",
                                                    }}
                                                />
                                            </div>
                                            <div style={{ display: "flex", gap: 4, overflowX: "auto", paddingBottom: 2 }}>
                                                {["All", "Fav", ...SECTORS.map(s => s.label)].map(label => {
                                                    const active = activeSector === label;
                                                    return (
                                                        <button
                                                            key={label}
                                                            onClick={() => setActiveSector(label)}
                                                            style={{
                                                                padding: "3px 8px",
                                                                borderRadius: 6,
                                                                border: active ? "1px solid var(--accent-border)" : "1px solid var(--border-default)",
                                                                background: active ? "var(--accent-soft)" : "transparent",
                                                                color: active ? "var(--accent-violet)" : "var(--text-secondary)",
                                                                fontSize: 10,
                                                                fontWeight: 600,
                                                                whiteSpace: "nowrap",
                                                                cursor: "pointer",
                                                            }}
                                                        >
                                                            {label}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        {/* Watchlist Rows */}
                                        <div>
                                            {filteredWatchlist.map(sym => {
                                                const pd = prices[sym.symbol];
                                                const up = (pd?.changePct ?? 0) >= 0;
                                                const selected = sym.symbol === selectedSymbol;
                                                const fav = favorites.includes(sym.symbol);
                                                return (
                                                    <div
                                                        key={sym.symbol}
                                                        onClick={() => setSelectedSymbol(sym.symbol)}
                                                        style={{
                                                            display: "flex",
                                                            alignItems: "center",
                                                            justifyContent: "space-between",
                                                            gap: 8,
                                                            padding: "9px 12px",
                                                            borderBottom: "1px solid var(--border-subtle)",
                                                            background: selected ? "var(--accent-soft)" : "transparent",
                                                            borderLeft: selected ? "3px solid var(--accent-violet)" : "3px solid transparent",
                                                            cursor: "pointer",
                                                        }}
                                                    >
                                                        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1 }}>
                                                            <button
                                                                onClick={e => { e.stopPropagation(); toggleFavorite(sym.symbol); }}
                                                                style={{ background: "none", border: "none", padding: 0, cursor: "pointer", display: "flex", color: fav ? "var(--accent-violet)" : "var(--text-tertiary)" }}
                                                            >
                                                                <Star size={11} fill={fav ? "currentColor" : "none"} />
                                                            </button>
                                                            <div style={{ minWidth: 0 }}>
                                                                <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-primary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                                                    {sym.displayName}
                                                                </div>
                                                                <div style={{ fontSize: 9.5, color: "var(--text-tertiary)", fontFamily: "monospace" }}>
                                                                    {sym.symbol.includes(":") ? sym.symbol.split(":")[1] : sym.symbol} · {sym.exchange}
                                                                </div>
                                                            </div>
                                                        </div>

                                                        <MiniSparkline data={pd?.history ?? []} up={up} />

                                                        <div style={{ textAlign: "right", minWidth: 64, fontFamily: "'JetBrains Mono', monospace" }}>
                                                            <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-primary)" }}>
                                                                {pd ? fmtSpot(pd.price, sym.category) : "—"}
                                                            </div>
                                                            <div style={{ fontSize: 10, fontWeight: 700, color: up ? "#089981" : "#F23645" }}>
                                                                {pd ? `${up ? "+" : ""}${pd.changePct.toFixed(2)}%` : "—"}
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>

                                        {/* Quick Snapshot Footer inside Watchlist Rail */}
                                        {overview && (
                                            <div style={{ padding: 12, borderTop: "1px solid var(--border-default)", background: "var(--surface-1)", display: "flex", flexDirection: "column", gap: 8 }}>
                                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                                    <span style={{ fontSize: 10, fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase" }}>
                                                        AI Signal · {selectedDef.displayName}
                                                    </span>
                                                    <button
                                                        onClick={() => setRightTab("ai")}
                                                        style={{ background: "none", border: "none", color: "var(--accent-violet)", fontSize: 10.5, fontWeight: 700, cursor: "pointer", padding: 0 }}
                                                    >
                                                        Details →
                                                    </button>
                                                </div>
                                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                                    <span style={{
                                                        fontSize: 12, fontWeight: 800,
                                                        color: overview.ai_recommendation.rating.includes("BUY") ? "#089981" : overview.ai_recommendation.rating.includes("SELL") ? "#F23645" : "var(--text-secondary)",
                                                    }}>
                                                        {overview.ai_recommendation.rating}
                                                    </span>
                                                    <span style={{ fontSize: 10.5, fontFamily: "monospace", color: "var(--text-secondary)" }}>
                                                        Target ${overview.ai_recommendation.target_avg.toLocaleString()} ({overview.ai_recommendation.upside_pct >= 0 ? "+" : ""}{overview.ai_recommendation.upside_pct}%)
                                                    </span>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {rightTab === "ai" && overview && (
                                    <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 18 }}>
                                        <CompactGaugeCard rec={overview.ai_recommendation} price={displayPrice} />
                                        <div style={{ borderTop: "1px solid var(--border-default)", paddingTop: 14 }}>
                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                                                <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-primary)", display: "inline-flex", alignItems: "center", gap: 5 }}>
                                                    <Newspaper size={12} style={{ color: "var(--accent-violet)" }} />
                                                    Related News
                                                </span>
                                                <button
                                                    onClick={() => setBottomTab("news")}
                                                    style={{ background: "none", border: "none", color: "var(--accent-violet)", fontSize: 10.5, fontWeight: 700, cursor: "pointer" }}
                                                >
                                                    View all
                                                </button>
                                            </div>
                                            <CompanyNewsPanel news={overview.news} companyName={overview.name} compact />
                                        </div>
                                    </div>
                                )}

                                {rightTab === "alerts" && (
                                    <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 18 }}>
                                        <div>
                                            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-primary)", marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                                                Price Alert · {selectedDef.displayName}
                                            </div>
                                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", border: "1px solid var(--border-default)", borderRadius: 8, overflow: "hidden", marginBottom: 10 }}>
                                                {(["above", "below"] as const).map(dir => {
                                                    const active = alertDir === dir;
                                                    return (
                                                        <button
                                                            key={dir}
                                                            onClick={() => setAlertDir(dir)}
                                                            style={{
                                                                padding: "8px 0", border: "none", cursor: "pointer",
                                                                background: active ? (dir === "above" ? "rgba(8,153,129,0.18)" : "rgba(242,54,69,0.18)") : "transparent",
                                                                color: active ? (dir === "above" ? "#089981" : "#F23645") : "var(--text-secondary)",
                                                                fontSize: 11, fontWeight: 700, textTransform: "uppercase",
                                                            }}
                                                        >
                                                            {dir}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                            <div style={{ display: "flex", alignItems: "center", border: "1px solid var(--border-default)", borderRadius: 8, background: "var(--surface-1)", padding: "8px 10px", marginBottom: 8 }}>
                                                <span style={{ fontSize: 11, fontFamily: "monospace", color: "var(--text-tertiary)", marginRight: 8 }}>USD</span>
                                                <input
                                                    type="number"
                                                    value={alertThreshold}
                                                    onChange={e => setAlertThreshold(e.target.value)}
                                                    placeholder={displayPrice ? fmtSpot(displayPrice, selectedDef.category) : "0.00"}
                                                    style={{ flex: 1, background: "transparent", border: "none", outline: "none", color: "var(--text-primary)", fontFamily: "monospace", fontSize: 14 }}
                                                />
                                            </div>
                                            {displayPrice > 0 && (
                                                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, marginBottom: 10 }}>
                                                    {[-5, -2, 2, 5].map(pct => (
                                                        <button
                                                            key={pct}
                                                            onClick={() => {
                                                                setAlertDir(pct >= 0 ? "above" : "below");
                                                                setAlertThreshold((displayPrice * (1 + pct / 100)).toFixed(2));
                                                            }}
                                                            style={{
                                                                padding: "5px 0", borderRadius: 6,
                                                                border: "1px solid var(--border-default)", background: "transparent",
                                                                color: pct >= 0 ? "#089981" : "#F23645",
                                                                fontSize: 10, fontFamily: "monospace", fontWeight: 700, cursor: "pointer",
                                                            }}
                                                        >
                                                            {pct > 0 ? `+${pct}%` : `${pct}%`}
                                                        </button>
                                                    ))}
                                                </div>
                                            )}
                                            <button
                                                onClick={handleSetAlert}
                                                disabled={settingAlert || !alertThreshold}
                                                style={{
                                                    width: "100%", padding: "9px 12px", borderRadius: 8,
                                                    border: "none", background: "var(--accent-cta)", color: "var(--accent-contrast)",
                                                    fontSize: 11.5, fontWeight: 800, cursor: "pointer",
                                                    opacity: settingAlert || !alertThreshold ? 0.55 : 1,
                                                }}
                                            >
                                                {settingAlert ? "Creating Alert…" : "Set Price Alert"}
                                            </button>
                                        </div>

                                        {/* Treasury Allocation Sizing Calculator */}
                                        <div style={{ borderTop: "1px solid var(--border-default)", paddingTop: 14 }}>
                                            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-primary)", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                                                Treasury Sizing
                                            </div>
                                            <p style={{ fontSize: 11, color: "var(--text-secondary)", margin: "0 0 8px", lineHeight: 1.4 }}>
                                                Estimate surplus reserve allocation vs. ${treasuryReserveUsd.toLocaleString()} baseline.
                                            </p>
                                            <div style={{ display: "flex", alignItems: "center", border: "1px solid var(--border-default)", borderRadius: 8, background: "var(--surface-1)", padding: "7px 10px", marginBottom: 8 }}>
                                                <span style={{ fontSize: 10, fontFamily: "monospace", color: "var(--text-tertiary)", marginRight: 8 }}>$</span>
                                                <input
                                                    type="number"
                                                    value={calcAllocUsd}
                                                    onChange={e => setCalcAllocUsd(e.target.value)}
                                                    style={{ flex: 1, background: "transparent", border: "none", outline: "none", color: "var(--text-primary)", fontFamily: "monospace", fontSize: 13 }}
                                                />
                                            </div>
                                            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, marginBottom: 10 }}>
                                                {[5, 10, 15, 25].map(pct => (
                                                    <button
                                                        key={pct}
                                                        onClick={() => setCalcAllocUsd(String(Math.round(treasuryReserveUsd * (pct / 100))))}
                                                        style={{
                                                            padding: "4px 0", borderRadius: 6,
                                                            border: "1px solid var(--border-default)", background: "transparent",
                                                            color: "var(--text-secondary)", fontSize: 10, fontFamily: "monospace", cursor: "pointer",
                                                        }}
                                                    >
                                                        {pct}%
                                                    </button>
                                                ))}
                                            </div>
                                            <div style={{ padding: 10, borderRadius: 8, border: "1px solid var(--border-default)", background: "var(--surface-1)", display: "flex", flexDirection: "column", gap: 6, fontSize: 11, fontFamily: "monospace" }}>
                                                <div style={{ display: "flex", justifyContent: "space-between" }}>
                                                    <span style={{ color: "var(--text-tertiary)" }}>EST. UNITS</span>
                                                    <span style={{ color: "var(--text-primary)", fontWeight: 700 }}>{estUnits.toLocaleString(undefined, { maximumFractionDigits: 4 })}</span>
                                                </div>
                                                <div style={{ display: "flex", justifyContent: "space-between" }}>
                                                    <span style={{ color: "var(--text-tertiary)" }}>RESERVE %</span>
                                                    <span style={{ color: reservePct > 25 ? "#F23645" : "var(--accent-violet)", fontWeight: 700 }}>{reservePct.toFixed(1)}%</span>
                                                </div>
                                                <div style={{ display: "flex", justifyContent: "space-between" }}>
                                                    <span style={{ color: "var(--text-tertiary)" }}>CASH LEFT</span>
                                                    <span style={{ color: "#089981", fontWeight: 700 }}>${Math.max(0, treasuryReserveUsd - parsedAlloc).toLocaleString()}</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </DashboardLayout>
    );
}
