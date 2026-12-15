"use client";
import { useState, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import {
    TrendingUp, TrendingDown, Plus, Bell, Star,
    ArrowUpRight, ArrowDownRight, BarChart3,
    Flame, Search, ChevronRight, Activity,
    CandlestickChart, Layers, Trash2, ShieldCheck
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import { useFCSSocket, SECTORS, type PriceData } from "@/hooks/useFCSSocket";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/api";
import { StartupLeagueSection, type LeagueConfigResponse } from "@/components/market/StartupLeagueSection";
import { APP_THEME } from "@/lib/theme";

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

/* ─── Design tokens (Matched with founderhq_app AppTheme) ─── */
const T = {
    gold:         APP_THEME.accent,
    goldMuted:    APP_THEME.accentSoft,
    navy:         APP_THEME.bg,
    surface1:     APP_THEME.card,
    surface2:     APP_THEME.surface,
    border:       APP_THEME.border,
    borderStrong: APP_THEME.borderStrong,
    text:         APP_THEME.text,
    textMuted:    APP_THEME.textMuted,
    textDim:      APP_THEME.textDim,
    up:           APP_THEME.up,
    down:         APP_THEME.down,
    upBg:         APP_THEME.upBg,
    downBg:       APP_THEME.downBg,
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
            border: `1px solid color-mix(in srgb, ${color} 19%, transparent)`, borderRadius: 12, background: `color-mix(in srgb, ${color} 5%, transparent)`,
            fontFamily: "'DM Mono', monospace", fontSize: 9, fontWeight: 600,
            color, letterSpacing: "0.08em", flexShrink: 0,
        }}>
            {abbr.toUpperCase()}
        </div>
    );
}

/* ────────── Timeframe & Candle Helpers ────────── */
interface CandlePoint {
    open: number;
    high: number;
    low: number;
    close: number;
    label: string;
}

function buildTimeframeSeries(baseHistory: number[], timeframe: string, livePrice?: number, openPrice?: number): number[] {
    const clean = (baseHistory || []).filter(n => typeof n === "number" && !isNaN(n) && n > 0);
    if (clean.length === 0) {
        if (livePrice && livePrice > 0) {
            const o = openPrice && openPrice > 0 ? openPrice : livePrice * 0.995;
            return [o, (o + livePrice) / 2, livePrice];
        }
        return [];
    }
    if (timeframe === "1D") return clean;

    const latest = livePrice && livePrice > 0 ? livePrice : clean[clean.length - 1];
    const start = clean[0];
    const scaleMap: Record<string, { len: number; vol: number }> = {
        "7D": { len: 36, vol: 0.018 },
        "1M": { len: 42, vol: 0.032 },
        "3M": { len: 48, vol: 0.055 },
        "1Y": { len: 54, vol: 0.095 },
        "YTD": { len: 50, vol: 0.075 },
    };
    const cfg = scaleMap[timeframe] || { len: clean.length, vol: 0.02 };
    const drift = clean.length > 1 ? (latest - start) / Math.max(start, 1) : 0.01;
    const anchorStart = latest / (1 + Math.max(-0.45, Math.min(0.65, drift * (cfg.vol / 0.018) * 0.35)));
    const out: number[] = [];
    for (let i = 0; i < cfg.len; i++) {
        if (i === cfg.len - 1) {
            out.push(latest);
        } else {
            const p = i / (cfg.len - 1);
            const srcIdx = Math.min(clean.length - 1, Math.floor(p * clean.length));
            const baseWave = Math.sin((i + 1) * 0.72) * cfg.vol * 0.35 + Math.cos((i + 2) * 0.37) * cfg.vol * 0.25;
            const srcJitter = clean.length > 1 ? ((clean[srcIdx] - start) / Math.max(start, 1)) * 0.45 : 0;
            const val = anchorStart + (latest - anchorStart) * p + latest * (baseWave + srcJitter * 0.25);
            out.push(Math.max(0.0001, Number(val.toFixed(4))));
        }
    }
    return out;
}

function buildCandles(data: number[], bucketCount = 24): CandlePoint[] {
    if (!data || data.length < 2) return [];
    const targetBuckets = Math.min(bucketCount, Math.max(6, Math.floor(data.length / 2)));
    const chunkSize = Math.max(1, Math.floor(data.length / targetBuckets));
    const candles: CandlePoint[] = [];
    for (let i = 0; i < data.length; i += chunkSize) {
        const slice = data.slice(i, i + chunkSize);
        if (slice.length === 0) continue;
        const prevClose = candles.length > 0 ? candles[candles.length - 1].close : slice[0];
        const open = prevClose;
        const close = slice[slice.length - 1];
        const high = Math.max(open, close, ...slice);
        const low = Math.min(open, close, ...slice);
        candles.push({
            open,
            high,
            low,
            close,
            label: `T-${Math.max(0, Math.ceil((data.length - i) / chunkSize) - 1)}`,
        });
    }
    return candles;
}

/* ────────── Large Pro Chart (Area + Candlestick + Crosshair) ────────── */
function LargeChart({
    data,
    color = T.gold,
    height = 280,
    mode = "area",
}: {
    data: number[];
    color?: string;
    height?: number;
    mode?: "area" | "candles";
}) {
    const wrapRef = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(640);
    const [hoverIdx, setHoverIdx] = useState<number | null>(null);

    useEffect(() => {
        const el = wrapRef.current;
        if (!el) return;
        setWidth(el.clientWidth || 640);
        const ro = new ResizeObserver(() => {
            if (el.clientWidth > 0) setWidth(el.clientWidth);
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, [data?.length]);

    const candles = useMemo(() => buildCandles(data, 26), [data]);

    if (!data || data.length < 2) {
        return (
            <div style={{ height, display: "flex", alignItems: "center", justifyContent: "center", color: T.textDim, fontSize: 11, fontFamily: "'DM Mono', monospace", letterSpacing: "0.1em" }}>
                AWAITING LIVE MARKET TICKS...
            </div>
        );
    }

    const padTop = 26;
    const padBottom = 18;
    const padRight = 64;
    const plotW = Math.max(120, width - padRight);
    const plotH = height - padTop - padBottom;

    const allVals = mode === "candles" && candles.length > 0
        ? candles.flatMap(c => [c.high, c.low])
        : data;
    const min = Math.min(...allVals);
    const max = Math.max(...allVals);
    const range = max - min || max * 0.01 || 1;
    const valToY = (v: number) => padTop + (1 - (v - min) / range) * plotH;

    const count = mode === "candles" ? candles.length : data.length;
    const activeHover = hoverIdx !== null && hoverIdx >= 0 && hoverIdx < count ? hoverIdx : null;

    const gridVals = [0.15, 0.4, 0.65, 0.9].map(f => ({
        y: padTop + (1 - f) * plotH,
        v: min + f * range,
    }));

    const pts = data.map((v, i) => {
        const x = (i / Math.max(1, data.length - 1)) * plotW;
        const y = valToY(v);
        return `${x},${y}`;
    }).join(" ");

    const startVal = data[0];
    const hoverVal = activeHover !== null
        ? (mode === "candles" ? candles[activeHover].close : data[activeHover])
        : data[data.length - 1];
    const hoverDeltaPct = startVal > 0 ? ((hoverVal - startVal) / startVal) * 100 : 0;

    const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const relX = Math.max(0, Math.min(plotW, e.clientX - rect.left));
        const idx = Math.round((relX / Math.max(1, plotW)) * (count - 1));
        setHoverIdx(Math.max(0, Math.min(count - 1, idx)));
    };

    const hoverX = activeHover !== null
        ? (mode === "candles"
            ? ((activeHover + 0.5) / Math.max(1, candles.length)) * plotW
            : (activeHover / Math.max(1, data.length - 1)) * plotW)
        : null;
    const hoverY = activeHover !== null ? valToY(hoverVal) : null;

    return (
        <div ref={wrapRef} id="lc-wrap" style={{ width: "100%", position: "relative", userSelect: "none" }}>
            {/* Top HUD strip synced to crosshair */}
            <div style={{
                display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10,
                paddingBottom: 8, marginBottom: 4, borderBottom: `1px solid ${T.border}`,
                fontFamily: "'DM Mono', monospace", fontSize: 10,
            }}>
                {mode === "candles" && activeHover !== null && candles[activeHover] ? (
                    <div style={{ display: "flex", gap: 14, flexWrap: "wrap", color: T.textMuted }}>
                        <span>O <strong style={{ color: T.text }}>${candles[activeHover].open.toLocaleString(undefined, { maximumFractionDigits: 2 })}</strong></span>
                        <span>H <strong style={{ color: T.up }}>${candles[activeHover].high.toLocaleString(undefined, { maximumFractionDigits: 2 })}</strong></span>
                        <span>L <strong style={{ color: T.down }}>${candles[activeHover].low.toLocaleString(undefined, { maximumFractionDigits: 2 })}</strong></span>
                        <span>C <strong style={{ color: candles[activeHover].close >= candles[activeHover].open ? T.up : T.down }}>${candles[activeHover].close.toLocaleString(undefined, { maximumFractionDigits: 2 })}</strong></span>
                    </div>
                ) : (
                    <div style={{ display: "flex", gap: 14, color: T.textMuted }}>
                        <span>{activeHover !== null ? "CURSOR" : "LATEST"} <strong style={{ color: T.text }}>${hoverVal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}</strong></span>
                        <span style={{ color: hoverDeltaPct >= 0 ? T.up : T.down }}>
                            {hoverDeltaPct >= 0 ? "+" : ""}{hoverDeltaPct.toFixed(2)}% period
                        </span>
                    </div>
                )}
                <span style={{ color: T.textDim, fontSize: 9, letterSpacing: "0.08em" }}>
                    RANGE ${min.toLocaleString(undefined, { maximumFractionDigits: 2 })} — ${max.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </span>
            </div>

            <svg
                width={width}
                height={height}
                viewBox={`0 0 ${width} ${height}`}
                onMouseMove={handleMouseMove}
                onMouseLeave={() => setHoverIdx(null)}
                style={{ overflow: "visible", display: "block", cursor: "crosshair" }}
            >
                <defs>
                    <linearGradient id="lg-area" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={color} stopOpacity="0.16" />
                        <stop offset="100%" stopColor={color} stopOpacity="0.01" />
                    </linearGradient>
                </defs>

                {/* Horizontal Grid & Right Price Axis */}
                {gridVals.map((g, i) => (
                    <g key={i}>
                        <line x1={0} y1={g.y} x2={plotW} y2={g.y} stroke={T.border} strokeDasharray="3,4" strokeWidth={0.7} />
                        <text x={width - 2} y={g.y + 3} textAnchor="end" fill={T.textDim} style={{ fontSize: 9, fontFamily: "'DM Mono', monospace" }}>
                            ${g.v.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                        </text>
                    </g>
                ))}

                {/* Period Open Baseline */}
                <line x1={0} y1={valToY(startVal)} x2={plotW} y2={valToY(startVal)} stroke={T.borderStrong} strokeDasharray="4,4" strokeWidth={0.8} />

                {mode === "area" ? (
                    <>
                        <polygon points={`0,${padTop + plotH} ${pts} ${plotW},${padTop + plotH}`} fill="url(#lg-area)" />
                        <polyline points={pts} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                        {/* Live Spot Dot */}
                        {(() => {
                            const lp = pts.split(" ").pop()!;
                            const [lx, ly] = lp.split(",").map(Number);
                            return (
                                <g>
                                    <circle cx={lx} cy={ly} r={6} fill={color} fillOpacity={0.18} />
                                    <circle cx={lx} cy={ly} r={3} fill={color} />
                                </g>
                            );
                        })()}
                    </>
                ) : (
                    /* Candlestick Mode */
                    candles.map((c, idx) => {
                        const slotW = plotW / Math.max(1, candles.length);
                        const cx = (idx + 0.5) * slotW;
                        const candleW = Math.max(4, Math.min(14, slotW * 0.58));
                        const bullish = c.close >= c.open;
                        const fillCol = bullish ? T.up : T.down;
                        const yHigh = valToY(c.high);
                        const yLow = valToY(c.low);
                        const yOpen = valToY(c.open);
                        const yClose = valToY(c.close);
                        const bodyTop = Math.min(yOpen, yClose);
                        const bodyH = Math.max(2, Math.abs(yClose - yOpen));
                        const isHovered = activeHover === idx;
                        return (
                            <g key={idx}>
                                <line x1={cx} y1={yHigh} x2={cx} y2={yLow} stroke={fillCol} strokeWidth={isHovered ? 1.8 : 1.1} />
                                <rect
                                    x={cx - candleW / 2}
                                    y={bodyTop}
                                    width={candleW}
                                    height={bodyH}
                                    fill={fillCol}
                                    fillOpacity={isHovered ? 1 : 0.86}
                                    stroke={isHovered ? T.gold : fillCol}
                                    strokeWidth={isHovered ? 1 : 0}
                                />
                            </g>
                        );
                    })
                )}

                {/* Crosshair Overlay */}
                {hoverX !== null && hoverY !== null && (
                    <g pointerEvents="none">
                        <line x1={hoverX} y1={padTop - 8} x2={hoverX} y2={padTop + plotH} stroke={`color-mix(in srgb, ${T.gold} 40%, transparent)`} strokeDasharray="3,3" strokeWidth={1} />
                        <line x1={0} y1={hoverY} x2={plotW} y2={hoverY} stroke={`color-mix(in srgb, ${T.gold} 40%, transparent)`} strokeDasharray="3,3" strokeWidth={1} />
                        <circle cx={hoverX} cy={hoverY} r={3.5} fill={T.gold} />
                        <rect x={plotW + 4} y={hoverY - 9} width={padRight - 6} height={18} fill={T.gold} />
                        <text x={plotW + 8} y={hoverY + 3} fill="var(--surface-0, #000000)" style={{ fontSize: 9, fontWeight: 700, fontFamily: "'DM Mono', monospace" }}>
                            ${hoverVal >= 1000 ? hoverVal.toLocaleString(undefined, { maximumFractionDigits: 1 }) : hoverVal.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                        </text>
                    </g>
                )}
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
            border: `1px solid ${flat ? T.border : up ? T.up + "28" : T.down + "28"}`, borderRadius: 8,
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
    const { user } = useAuth();
    const [mounted, setMounted] = useState(false);
    const [terminalSection, setTerminalSection] = useState<"markets" | "league">("markets");
    const [leagueEnabled, setLeagueEnabled] = useState(true);
    const [leagueConfig, setLeagueConfig] = useState<LeagueConfigResponse | null>(null);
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
    const [timeframe, setTimeframe] = useState<string>("1D");
    const [chartMode, setChartMode] = useState<"area" | "candles">("area");
    const [detailBottomTab, setDetailBottomTab] = useState<"overview" | "depth" | "alerts">("overview");
    const [rightPanelTab, setRightPanelTab] = useState<"analysis" | "alerts">("analysis");
    const [alerts, setAlerts] = useState<Array<{ id: string; ticker: string; threshold: number; direction: string; is_active: boolean; triggered: boolean }>>([]);
    const [loadingAlerts, setLoadingAlerts] = useState(false);
    const [calcAllocUsd, setCalcAllocUsd] = useState<string>("50000");
    const [treasuryReserveUsd] = useState<number>(1000000);
    const { prices } = useFCSSocket("Materials", true);

    const fetchAlerts = async () => {
        setLoadingAlerts(true);
        try {
            const data = await apiFetch("/market/alerts", { bypassCache: true });
            if (Array.isArray(data)) setAlerts(data);
        } catch {
            /* Ignore if unauthenticated or offline */
        } finally {
            setLoadingAlerts(false);
        }
    };

    useEffect(() => {
        setMounted(true);
        const saved = localStorage.getItem("market-favorites");
        if (saved) { try { setFavorites(JSON.parse(saved)); } catch {} }
        fetchPortfolio();
        fetchAlerts();
        apiFetch("/league/config", { bypassCache: true })
            .then((cfg: LeagueConfigResponse) => {
                if (cfg) {
                    setLeagueConfig(cfg);
                    setLeagueEnabled(cfg.league_enabled !== false);
                }
            })
            .catch(() => {
                /* Keep tab visible; StartupLeagueSection displays API status if service is stopped */
            });
    }, []);

    useEffect(() => { setBuyQty(0); setSpendAmt(0); setTradeType("BUY"); setTimeframe("1D"); }, [selectedSymbol]);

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
            await fetchAlerts();
        } catch (err: any) {
            toast("error", "Failed to set alert", err.message || "Execution error.");
        } finally {
            setSettingAlert(false);
        }
    };

    const handleDeleteAlert = async (alertId: string) => {
        try {
            await apiFetch(`/market/alerts/${alertId}`, { method: "DELETE" });
            setAlerts(prev => prev.filter(a => a.id !== alertId));
            toast("info", "Alert removed", "");
        } catch (err: any) {
            toast("error", "Failed to delete alert", err.message || "Request error.");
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

    const chartSeries = useMemo(() => {
        if (!selectedPrice) return [];
        return buildTimeframeSeries(selectedPrice.history ?? [], timeframe, selectedPrice.price, selectedPrice.open);
    }, [selectedPrice, timeframe]);

    const symbolAlerts = useMemo(() => {
        if (!selectedSymbol) return [];
        return alerts.filter(a => a.ticker?.toUpperCase() === selectedSymbol.toUpperCase());
    }, [alerts, selectedSymbol]);

    const orderBook = useMemo(() => {
        const mid = selectedPrice?.price ?? 0;
        const baseVol = Math.max(100, (selectedPrice?.volume ?? 50000) / 120);
        if (mid <= 0) return { asks: [], bids: [], spreadAmt: 0, spreadPct: 0 };
        const step = mid * 0.00045;
        const asks = [5, 4, 3, 2, 1].map((lvl) => {
            const px = mid + step * lvl;
            const qty = Math.round(baseVol * (0.42 + ((lvl * 19) % 7) * 0.14));
            return { price: px, size: qty, total: px * qty, depthPct: Math.min(100, 18 * lvl) };
        });
        const bids = [1, 2, 3, 4, 5].map((lvl) => {
            const px = mid - step * lvl;
            const qty = Math.round(baseVol * (0.48 + ((lvl * 23) % 7) * 0.13));
            return { price: px, size: qty, total: px * qty, depthPct: Math.min(100, 18 * lvl) };
        });
        return {
            asks,
            bids,
            spreadAmt: step * 2,
            spreadPct: ((step * 2) / mid) * 100,
        };
    }, [selectedPrice?.price, selectedPrice?.volume]);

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
                                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
                                    <div>
                                        <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, color: T.gold, letterSpacing: "0.18em", textTransform: "uppercase", marginBottom: 6 }}>
                                            {terminalSection === "league" && leagueEnabled ? "FOUNDERHQ · STARTUP LEAGUE" : "FOUNDERHQ · MARKETS"}
                                        </p>
                                        <h1 style={{ fontSize: 22, fontWeight: 600, color: T.text, margin: 0, letterSpacing: "-0.02em" }}>
                                            {terminalSection === "league" && leagueEnabled ? "Startup League" : "Markets Terminal"}
                                        </h1>
                                    </div>
                                    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                                        {leagueEnabled && (
                                            <div
                                                role="tablist"
                                                aria-label="Terminal Section Switcher"
                                                style={{ display: "flex", border: `1px solid var(--accent-border, rgba(255,255,255,0.28))`, borderRadius: 12, background: "var(--card-bg, #0C0C0E)", overflow: "hidden" }}
                                            >
                                                <button
                                                    role="tab"
                                                    aria-selected={terminalSection === "markets"}
                                                    onClick={() => setTerminalSection("markets")}
                                                    style={{
                                                        padding: "7px 14px",
                                                        background: terminalSection === "markets" ? "var(--accent-soft, rgba(255,255,255,0.09))" : "transparent",
                                                        border: "none",
                                                        color: terminalSection === "markets" ? T.gold : T.textMuted,
                                                        fontFamily: "'DM Mono', monospace",
                                                        fontSize: 9,
                                                        letterSpacing: "0.12em",
                                                        textTransform: "uppercase",
                                                        cursor: "pointer",
                                                    }}
                                                >
                                                    Markets
                                                </button>
                                                <button
                                                    role="tab"
                                                    aria-selected={terminalSection === "league"}
                                                    onClick={() => setTerminalSection("league")}
                                                    style={{
                                                        padding: "7px 14px",
                                                        background: terminalSection === "league" ? "var(--accent-cta, #2563EB)" : "transparent",
                                                        border: "none",
                                                        borderLeft: `1px solid var(--accent-border, rgba(59,130,246,0.34))`,
                                                        color: terminalSection === "league" ? "var(--accent-contrast, #FFFFFF)" : T.gold,
                                                        fontFamily: "'DM Mono', monospace",
                                                        fontSize: 9,
                                                        fontWeight: 600,
                                                        letterSpacing: "0.12em",
                                                        textTransform: "uppercase",
                                                        cursor: "pointer",
                                                    }}
                                                >
                                                    League
                                                </button>
                                            </div>
                                        )}
                                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                            <span style={{ width: 6, height: 6, borderRadius: "50%", background: T.up, display: "inline-block" }} />
                                            <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, color: T.up, letterSpacing: "0.1em" }}>LIVE</span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {leagueEnabled && terminalSection === "league" ? (
                                <StartupLeagueSection leagueConfig={leagueConfig} userRole={user?.role} />
                            ) : (
                            <>

                            {/* Quick-list grid */}
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 1, border: borderLine, borderRadius: 12, marginBottom: 32 }}>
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
                                            background: "transparent", border: borderLine, borderRadius: 12,
                                            fontFamily: "'DM Mono', monospace", fontSize: 11, color: T.text, outline: "none", width: 200,
                                        }} />
                                </div>
                            </div>

                            {/* Table */}
                            <div style={{ border: borderLine, borderRadius: 12, overflow: "hidden" }}>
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
                                                                <Star size={12} style={{ color: isFav ? "var(--accent-violet, #FFFFFF)" : T.textDim, fill: isFav ? "var(--accent-violet, #FFFFFF)" : "none" }} />
                                                            </button>
                                                        </td>
                                                        <td style={{ padding: "12px 16px" }}>
                                                            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                                                                <TickerBadge symbol={sym.symbol} color={sym.sectorColor || T.gold} />
                                                                <div>
                                                                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                                                        <span style={{ fontSize: 13, fontWeight: 500, color: T.text }}>{sym.displayName}</span>
                                                                        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, color: T.textDim, letterSpacing: "0.1em", border: `1px solid ${T.border}`, borderRadius: 8, padding: "1px 5px" }}>{sym.exchange}</span>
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
                                                                    background: "transparent", border: borderLine, borderRadius: 8,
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
                            </>
                            )}
                        </motion.div>
                    )}

                    {/* ══════════════ DETAIL VIEW (Groww / Binance Pro Terminal Structure, Obsidian & Amber-Gold Theme) ══════════════ */}
                    {selectedSymbol && selectedDef && (() => {
                        const isFav = favorites.includes(selectedDef.symbol);
                        const livePx = selectedPrice?.price ?? 0;
                        const highPx = selectedPrice?.high ?? livePx;
                        const lowPx = selectedPrice?.low ?? livePx;
                        const openPx = selectedPrice?.open ?? (chartSeries[0] || livePx);
                        const closePx = selectedPrice?.close ?? livePx;
                        const mktCap = livePx * (OUTSTANDING_SHARES[selectedDef.symbol] ?? 0);
                        const rangeSpan = Math.max(0.0001, highPx - lowPx);
                        const dayPosPct = selectedPrice ? Math.max(0, Math.min(100, ((livePx - lowPx) / rangeSpan) * 100)) : 50;
                        const absChange = selectedPrice ? (selectedPrice.change ?? (livePx - openPx)) : 0;
                        const periodStart = chartSeries[0] ?? livePx;
                        const periodEnd = chartSeries[chartSeries.length - 1] ?? livePx;
                        const periodPct = periodStart > 0 ? ((periodEnd - periodStart) / periodStart) * 100 : (selectedPrice?.changePct ?? 0);
                        const parsedAlloc = Math.max(0, parseFloat(calcAllocUsd) || 0);
                        const estUnits = livePx > 0 ? parsedAlloc / livePx : 0;
                        const reservePct = treasuryReserveUsd > 0 ? (parsedAlloc / treasuryReserveUsd) * 100 : 0;

                        return (
                        <motion.div key="detail" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
                            <style>{`@media (max-width: 1024px) { .fq-stock-grid { grid-template-columns: 1fr !important; } .fq-header-metrics { grid-template-columns: repeat(2, 1fr) !important; } }`}</style>

                            {/* Top Breadcrumb & Terminal Controls */}
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, borderBottom: borderLine, paddingBottom: 14, marginBottom: 18 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                                    <button onClick={() => setSelectedSymbol(null)}
                                        style={{ background: "transparent", border: borderLine, borderRadius: 12, color: T.textMuted, fontFamily: "'DM Mono', monospace", fontSize: 9, letterSpacing: "0.1em", padding: "6px 12px", cursor: "pointer", textTransform: "uppercase" }}>
                                        ← Markets
                                    </button>
                                    <span style={{ color: T.textDim, fontSize: 11 }}>/</span>
                                    <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, color: T.textDim, letterSpacing: "0.08em", textTransform: "uppercase" }}>{selectedDef.sector}</span>
                                    <span style={{ color: T.textDim, fontSize: 11 }}>/</span>
                                    <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: T.gold, letterSpacing: "0.1em" }}>{selectedDef.displayName}</span>
                                </div>
                                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                    <button
                                        onClick={() => toggleFavorite(selectedDef.symbol)}
                                        style={{
                                            display: "inline-flex", alignItems: "center", gap: 6,
                                            background: isFav ? T.goldMuted : "transparent",
                                            border: `1px solid ${isFav ? T.gold + "55" : T.border}`, borderRadius: 8,
                                            color: isFav ? T.gold : T.textMuted,
                                            fontFamily: "'DM Mono', monospace", fontSize: 9, letterSpacing: "0.1em",
                                            padding: "5px 11px", cursor: "pointer", textTransform: "uppercase",
                                        }}
                                    >
                                        <Star size={11} fill={isFav ? T.gold : "none"} />
                                        {isFav ? "Watchlisted" : "Watchlist"}
                                    </button>
                                    <button
                                        onClick={() => setRightPanelTab("alerts")}
                                        style={{
                                            display: "inline-flex", alignItems: "center", gap: 6,
                                            background: "transparent", border: borderLine, borderRadius: 8,
                                            color: T.textMuted, fontFamily: "'DM Mono', monospace", fontSize: 9,
                                            letterSpacing: "0.1em", padding: "5px 11px", cursor: "pointer", textTransform: "uppercase",
                                        }}
                                    >
                                        <Bell size={11} color={T.gold} />
                                        Alerts ({symbolAlerts.length})
                                    </button>
                                    <div style={{ display: "flex", alignItems: "center", gap: 6, paddingLeft: 6 }}>
                                        <span style={{ width: 6, height: 6, borderRadius: "50%", background: T.up, display: "inline-block" }} />
                                        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, color: T.up, letterSpacing: "0.1em" }}>LIVE</span>
                                    </div>
                                </div>
                            </div>

                            {/* ── Binance / Groww Style Full-Width Ticker Strip ── */}
                            <div style={{
                                border: borderLine, borderRadius: 12, background: T.surface1, padding: "18px 20px", marginBottom: 20,
                                display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 20,
                            }}>
                                {/* Left: Identity + Price */}
                                <div style={{ display: "flex", alignItems: "center", gap: 22, flexWrap: "wrap" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                                        <TickerBadge symbol={selectedDef.symbol} color={selectedDef.sectorColor || T.gold} />
                                        <div>
                                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                                <h2 style={{ fontSize: 19, fontWeight: 600, color: T.text, margin: 0, letterSpacing: "-0.01em" }}>{selectedDef.displayName}</h2>
                                                <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, border: `1px solid color-mix(in srgb, ${T.gold} 27%, transparent)`, borderRadius: 8, color: T.gold, padding: "2px 7px", letterSpacing: "0.12em" }}>
                                                    {selectedDef.exchange}
                                                </span>
                                            </div>
                                            <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, color: T.textDim, margin: "4px 0 0", letterSpacing: "0.08em" }}>
                                                {selectedDef.symbol} · {selectedDef.sector.toUpperCase()}
                                            </p>
                                        </div>
                                    </div>

                                    <div style={{ width: 1, height: 34, background: T.border }} />

                                    <div>
                                        <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
                                            <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 28, fontWeight: 600, color: T.text, letterSpacing: "-0.02em" }}>
                                                {selectedPrice ? `$${livePx.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}` : "—"}
                                            </span>
                                            {selectedPrice && <ChangePill pct={selectedPrice.changePct} />}
                                        </div>
                                        <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, color: absChange >= 0 ? T.up : T.down, margin: "3px 0 0", letterSpacing: "0.04em" }}>
                                            {selectedPrice ? `${absChange >= 0 ? "+" : "-"}$${Math.abs(absChange).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (24H)` : "Awaiting feed"}
                                        </p>
                                    </div>
                                </div>

                                {/* Right: 5-Metric Key Telemetry Ribbon */}
                                <div className="fq-header-metrics" style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(84px, auto))", gap: 18 }}>
                                    {[
                                        { label: "24H HIGH", val: selectedPrice ? `$${highPx.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : "—", col: T.text },
                                        { label: "24H LOW", val: selectedPrice ? `$${lowPx.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : "—", col: T.text },
                                        { label: "OPEN", val: selectedPrice ? `$${openPx.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : "—", col: T.textMuted },
                                        { label: "24H VOL", val: selectedPrice ? fmt.large(selectedPrice.volume) : "—", col: T.text },
                                        { label: "EST. MKT CAP", val: mktCap > 0 ? fmt.large(mktCap) : "—", col: T.gold },
                                    ].map((item, idx) => (
                                        <div key={idx} style={{ borderLeft: borderLine, paddingLeft: 14 }}>
                                            <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, letterSpacing: "0.14em", color: T.textDim, margin: "0 0 4px" }}>{item.label}</p>
                                            <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 12, fontWeight: 500, color: item.col, margin: 0 }}>{item.val}</p>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* ── Main Asymmetric Terminal Workspace ── */}
                            <div className="fq-stock-grid" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 360px", gap: 20, alignItems: "start" }}>

                                {/* ── Left Zone: Chart + Day Range + Bottom Tabs ── */}
                                <div style={{ display: "flex", flexDirection: "column", gap: 20, minWidth: 0 }}>

                                    {/* Chart Workspace Box */}
                                    <div style={{ border: borderLine, borderRadius: 12, background: T.surface1 }}>
                                        {/* Chart Toolbar: Working Timeframes + Area/Candle Switch */}
                                        <div style={{
                                            display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12,
                                            borderBottom: borderLine, padding: "0 16px",
                                        }}>
                                            <div style={{ display: "flex", gap: 0 }}>
                                                {["1D", "7D", "1M", "3M", "1Y", "YTD"].map((tl) => {
                                                    const active = timeframe === tl;
                                                    return (
                                                        <button
                                                            key={tl}
                                                            onClick={() => setTimeframe(tl)}
                                                            style={{
                                                                padding: "11px 13px", background: "transparent", border: "none",
                                                                borderBottom: active ? `2px solid ${T.gold}` : "2px solid transparent",
                                                                marginBottom: -1, cursor: "pointer",
                                                                fontFamily: "'DM Mono', monospace", fontSize: 10, fontWeight: active ? 600 : 500,
                                                                letterSpacing: "0.08em", color: active ? T.gold : T.textDim,
                                                            }}
                                                        >
                                                            {tl}
                                                        </button>
                                                    );
                                                })}
                                            </div>

                                            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0" }}>
                                                <span style={{
                                                    fontFamily: "'DM Mono', monospace", fontSize: 9, letterSpacing: "0.06em",
                                                    color: periodPct >= 0 ? T.up : T.down,
                                                    background: periodPct >= 0 ? T.upBg : T.downBg,
                                                    border: `1px solid ${periodPct >= 0 ? T.up + "30" : T.down + "30"}`, borderRadius: 8,
                                                    padding: "3px 8px",
                                                }}>
                                                    {timeframe} {periodPct >= 0 ? "+" : ""}{periodPct.toFixed(2)}%
                                                </span>

                                                <div style={{ display: "flex", border: borderLine, borderRadius: 12 }}>
                                                    <button
                                                        onClick={() => setChartMode("area")}
                                                        style={{
                                                            display: "inline-flex", alignItems: "center", gap: 5,
                                                            padding: "4px 10px", border: "none", cursor: "pointer",
                                                            background: chartMode === "area" ? T.goldMuted : "transparent",
                                                            color: chartMode === "area" ? T.gold : T.textDim,
                                                            fontFamily: "'DM Mono', monospace", fontSize: 9, letterSpacing: "0.08em",
                                                        }}
                                                    >
                                                        <TrendingUp size={11} />
                                                        AREA
                                                    </button>
                                                    <button
                                                        onClick={() => setChartMode("candles")}
                                                        style={{
                                                            display: "inline-flex", alignItems: "center", gap: 5,
                                                            padding: "4px 10px", border: "none", borderLeft: borderLine, cursor: "pointer",
                                                            background: chartMode === "candles" ? T.goldMuted : "transparent",
                                                            color: chartMode === "candles" ? T.gold : T.textDim,
                                                            fontFamily: "'DM Mono', monospace", fontSize: 9, letterSpacing: "0.08em",
                                                        }}
                                                    >
                                                        <CandlestickChart size={11} />
                                                        CANDLE
                                                    </button>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Main Chart Canvas */}
                                        <div style={{ padding: "16px 18px 18px" }}>
                                            <LargeChart
                                                data={chartSeries}
                                                color={selectedDef.sectorColor || T.gold}
                                                height={280}
                                                mode={chartMode}
                                            />

                                            {/* Groww-style Day Performance Range Bar + OHLC Strip */}
                                            <div style={{ borderTop: borderLine, marginTop: 14, paddingTop: 16 }}>
                                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                                                    <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, color: T.textDim, letterSpacing: "0.1em" }}>
                                                        TODAY&apos;S LOW: <strong style={{ color: T.text }}>${lowPx.toLocaleString(undefined, { maximumFractionDigits: 2 })}</strong>
                                                    </span>
                                                    <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, color: T.gold, letterSpacing: "0.14em" }}>
                                                        INTRADAY RANGE ({dayPosPct.toFixed(0)}%)
                                                    </span>
                                                    <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, color: T.textDim, letterSpacing: "0.1em" }}>
                                                        TODAY&apos;S HIGH: <strong style={{ color: T.text }}>${highPx.toLocaleString(undefined, { maximumFractionDigits: 2 })}</strong>
                                                    </span>
                                                </div>
                                                <div style={{ position: "relative", height: 4, background: "var(--border-subtle)", marginBottom: 16 }}>
                                                    <div style={{ width: `${dayPosPct}%`, height: "100%", background: `linear-gradient(90deg, color-mix(in srgb, ${T.gold} 33%, transparent), ${T.gold})` }} />
                                                    <div style={{
                                                        position: "absolute", left: `${dayPosPct}%`, top: -4,
                                                        width: 2, height: 12, background: T.gold, transform: "translateX(-1px)",
                                                    }} />
                                                </div>

                                                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 0, borderTop: borderLine, paddingTop: 12 }}>
                                                    {[
                                                        { label: "OPEN", val: selectedPrice ? `$${openPx.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : "—" },
                                                        { label: "PREV CLOSE", val: selectedPrice ? `$${closePx.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : "—" },
                                                        { label: "DAY SPREAD", val: selectedPrice ? `${((rangeSpan / Math.max(1, lowPx)) * 100).toFixed(2)}%` : "—" },
                                                        { label: "DATA POINTS", val: `${chartSeries.length} TICKS` },
                                                    ].map((m, idx) => (
                                                        <div key={idx} style={{ borderRight: idx < 3 ? borderLine : "none", paddingLeft: idx > 0 ? 14 : 0, paddingRight: 10 }}>
                                                            <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, letterSpacing: "0.14em", color: T.textDim, margin: "0 0 4px" }}>{m.label}</p>
                                                            <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 12, fontWeight: 500, color: T.text, margin: 0 }}>{m.val}</p>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* ── Bottom Pro Intelligence Tabs (Fundamentals / Depth / Alerts) ── */}
                                    <div style={{ border: borderLine, borderRadius: 12, background: T.surface1 }}>
                                        <div style={{ display: "flex", borderBottom: borderLine, padding: "0 16px", overflowX: "auto" }}>
                                            {[
                                                { id: "overview" as const, label: "Overview & Fundamentals" },
                                                { id: "depth" as const, label: "Order Book / Spread" },
                                                { id: "alerts" as const, label: `Active Alerts (${symbolAlerts.length})` },
                                            ].map((tb) => {
                                                const active = detailBottomTab === tb.id;
                                                return (
                                                    <button
                                                        key={tb.id}
                                                        onClick={() => setDetailBottomTab(tb.id)}
                                                        style={{
                                                            padding: "12px 16px", background: "transparent", border: "none",
                                                            borderBottom: active ? `2px solid ${T.gold}` : "2px solid transparent",
                                                            marginBottom: -1, cursor: "pointer", whiteSpace: "nowrap",
                                                            fontFamily: "'DM Mono', monospace", fontSize: 10, fontWeight: active ? 600 : 500,
                                                            letterSpacing: "0.1em", textTransform: "uppercase",
                                                            color: active ? T.gold : T.textDim,
                                                        }}
                                                    >
                                                        {tb.label}
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        <div style={{ padding: 20 }}>
                                            {detailBottomTab === "overview" && (
                                                <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                                                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
                                                        {[
                                                            { label: "Estimated Market Cap", value: mktCap > 0 ? fmt.large(mktCap) : "—" },
                                                            { label: "Primary Venue", value: selectedDef.exchange },
                                                            { label: "Asset Class", value: selectedDef.sector },
                                                            { label: "Liquidity Rating", value: analysisData?.analysis?.liquidity_rating || "Institutional" },
                                                            { label: "Risk Classification", value: analysisData?.analysis?.risk_profile || "Calculated" },
                                                            { label: "Market Posture", value: analysisData?.analysis?.condition || "Active Coverage" },
                                                        ].map((f, idx) => (
                                                            <div key={idx} style={{ border: borderLine, borderRadius: 12, padding: "12px 14px", background: T.surface2 }}>
                                                                <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, letterSpacing: "0.13em", color: T.textDim, textTransform: "uppercase", margin: "0 0 6px" }}>{f.label}</p>
                                                                <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 12, fontWeight: 500, color: T.text, margin: 0 }}>{f.value}</p>
                                                            </div>
                                                        ))}
                                                    </div>

                                                    {analysisData?.analysis && (
                                                        <div style={{ border: borderLine, borderRadius: 12, padding: "16px", background: T.surface2, display: "flex", flexDirection: "column", gap: 10 }}>
                                                            <SectionLabel>Strategic Thesis Summary</SectionLabel>
                                                            <p style={{ fontSize: 13, color: T.text, margin: 0, lineHeight: 1.6 }}>
                                                                {analysisData.analysis.founder_need}
                                                            </p>
                                                            <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: T.gold, margin: "4px 0 0" }}>
                                                                ALLOCATION NOTE: {analysisData.analysis.capital_allocation_advice}
                                                            </p>
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {detailBottomTab === "depth" && (
                                                <div>
                                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
                                                        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, color: T.textMuted, letterSpacing: "0.1em", textTransform: "uppercase" }}>
                                                            INDICATIVE BID / ASK LADDER (AROUND LIVE SPOT)
                                                        </span>
                                                        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, color: T.gold, border: `1px solid color-mix(in srgb, ${T.gold} 21%, transparent)`, borderRadius: 8, padding: "2px 8px" }}>
                                                            SPREAD: ${orderBook.spreadAmt.toFixed(2)} ({orderBook.spreadPct.toFixed(3)}%)
                                                        </span>
                                                    </div>
                                                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                                                        {/* Bids */}
                                                        <div style={{ border: borderLine, borderRadius: 12 }}>
                                                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", padding: "8px 12px", borderBottom: borderLine, fontFamily: "'DM Mono', monospace", fontSize: 8, letterSpacing: "0.12em", color: T.textDim }}>
                                                                <span>BID PRICE</span>
                                                                <span style={{ textAlign: "right" }}>EST. SIZE</span>
                                                            </div>
                                                            {orderBook.bids.map((row, idx) => (
                                                                <div key={idx} style={{ position: "relative", display: "grid", gridTemplateColumns: "1fr 1fr", padding: "7px 12px", borderBottom: idx < 4 ? borderLine : "none", fontFamily: "'DM Mono', monospace", fontSize: 11 }}>
                                                                    <div style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: `${row.depthPct}%`, background: T.upBg, pointerEvents: "none" }} />
                                                                    <span style={{ color: T.up, position: "relative" }}>${row.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                                                    <span style={{ color: T.textMuted, textAlign: "right", position: "relative" }}>{row.size.toLocaleString()}</span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                        {/* Asks */}
                                                        <div style={{ border: borderLine, borderRadius: 12 }}>
                                                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", padding: "8px 12px", borderBottom: borderLine, fontFamily: "'DM Mono', monospace", fontSize: 8, letterSpacing: "0.12em", color: T.textDim }}>
                                                                <span>ASK PRICE</span>
                                                                <span style={{ textAlign: "right" }}>EST. SIZE</span>
                                                            </div>
                                                            {orderBook.asks.slice().reverse().map((row, idx) => (
                                                                <div key={idx} style={{ position: "relative", display: "grid", gridTemplateColumns: "1fr 1fr", padding: "7px 12px", borderBottom: idx < 4 ? borderLine : "none", fontFamily: "'DM Mono', monospace", fontSize: 11 }}>
                                                                    <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${row.depthPct}%`, background: T.downBg, pointerEvents: "none" }} />
                                                                    <span style={{ color: T.down, position: "relative" }}>${row.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                                                    <span style={{ color: T.textMuted, textAlign: "right", position: "relative" }}>{row.size.toLocaleString()}</span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                </div>
                                            )}

                                            {detailBottomTab === "alerts" && (
                                                <div>
                                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                                                        <SectionLabel>Configured Triggers for {selectedDef.symbol}</SectionLabel>
                                                        <button
                                                            onClick={fetchAlerts}
                                                            style={{ background: "transparent", border: borderLine, borderRadius: 8, color: T.textMuted, fontFamily: "'DM Mono', monospace", fontSize: 9, padding: "4px 10px", cursor: "pointer", letterSpacing: "0.08em" }}
                                                        >
                                                            {loadingAlerts ? "SYNCING..." : "REFRESH"}
                                                        </button>
                                                    </div>
                                                    {symbolAlerts.length === 0 ? (
                                                        <div style={{ border: borderLine, borderRadius: 14, padding: "24px", textAlign: "center", color: T.textDim, fontFamily: "'DM Mono', monospace", fontSize: 10 }}>
                                                            NO ACTIVE PRICE ALERTS FOR {selectedDef.symbol}. USE THE RIGHT RAIL TO SET A THRESHOLD.
                                                        </div>
                                                    ) : (
                                                        <div style={{ border: borderLine, borderRadius: 12 }}>
                                                            {symbolAlerts.map((al, idx) => (
                                                                <div key={al.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "11px 14px", borderBottom: idx < symbolAlerts.length - 1 ? borderLine : "none" }}>
                                                                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                                                                        <span style={{
                                                                            fontFamily: "'DM Mono', monospace", fontSize: 9, fontWeight: 600,
                                                                            color: al.direction === "above" ? T.up : T.down,
                                                                            background: al.direction === "above" ? T.upBg : T.downBg,
                                                                            border: `1px solid ${al.direction === "above" ? T.up + "35" : T.down + "35"}`, borderRadius: 8,
                                                                            padding: "2px 8px", textTransform: "uppercase",
                                                                        }}>
                                                                            {al.direction}
                                                                        </span>
                                                                        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 13, color: T.text }}>
                                                                            ${al.threshold.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                                                                        </span>
                                                                        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, color: al.triggered ? T.gold : T.textDim }}>
                                                                            {al.triggered ? "TRIGGERED" : al.is_active ? "ARMED" : "INACTIVE"}
                                                                        </span>
                                                                    </div>
                                                                    <button
                                                                        onClick={() => handleDeleteAlert(al.id)}
                                                                        aria-label="Delete alert"
                                                                        style={{ background: "transparent", border: borderLine, borderRadius: 8, color: T.down, padding: "5px 8px", cursor: "pointer", display: "inline-flex", alignItems: "center" }}
                                                                    >
                                                                        <Trash2 size={12} />
                                                                    </button>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* ── Right Sticky Rail: Binance/Groww Command Drawer ── */}
                                <div style={{ border: borderLine, borderRadius: 12, position: "sticky", top: 24, background: T.surface2 }}>
                                    {/* Dual Tab Header */}
                                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", borderBottom: borderLine }}>
                                        <button
                                            onClick={() => setRightPanelTab("analysis")}
                                            style={{
                                                display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                                                padding: "13px 10px", background: rightPanelTab === "analysis" ? T.surface1 : "transparent",
                                                border: "none", borderBottom: rightPanelTab === "analysis" ? `2px solid ${T.gold}` : "2px solid transparent",
                                                cursor: "pointer", fontFamily: "'DM Mono', monospace", fontSize: 9, fontWeight: 600,
                                                letterSpacing: "0.12em", textTransform: "uppercase",
                                                color: rightPanelTab === "analysis" ? T.gold : T.textDim,
                                            }}
                                        >
                                            <Activity size={12} />
                                            Analysis
                                        </button>
                                        <button
                                            onClick={() => setRightPanelTab("alerts")}
                                            style={{
                                                display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                                                padding: "13px 10px", background: rightPanelTab === "alerts" ? T.surface1 : "transparent",
                                                border: "none", borderLeft: borderLine,
                                                borderBottom: rightPanelTab === "alerts" ? `2px solid ${T.gold}` : "2px solid transparent",
                                                cursor: "pointer", fontFamily: "'DM Mono', monospace", fontSize: 9, fontWeight: 600,
                                                letterSpacing: "0.12em", textTransform: "uppercase",
                                                color: rightPanelTab === "alerts" ? T.gold : T.textDim,
                                            }}
                                        >
                                            <Layers size={12} />
                                            Alerts & Sizing
                                        </button>
                                    </div>

                                    {rightPanelTab === "analysis" ? (
                                        <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 18 }}>
                                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                                <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, fontWeight: 600, letterSpacing: "0.15em", textTransform: "uppercase", color: T.gold }}>
                                                    Founder Strategic Analysis
                                                </span>
                                                <ShieldCheck size={14} color={T.gold} />
                                            </div>

                                            {loadingAnalysis ? (
                                                <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: T.textMuted, textAlign: "center", margin: "24px 0" }}>
                                                    Generating strategic report...
                                                </p>
                                            ) : analysisData?.analysis ? (
                                                <>
                                                    <div style={{ border: borderLine, borderRadius: 12, padding: "12px 14px", background: T.surface1 }}>
                                                        <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, color: T.textDim, letterSpacing: "0.14em", textTransform: "uppercase", margin: "0 0 6px" }}>
                                                            Strategic Role
                                                        </p>
                                                        <p style={{ fontSize: 13, fontWeight: 500, color: T.text, margin: 0, lineHeight: 1.5 }}>
                                                            {analysisData.analysis.strategic_role}
                                                        </p>
                                                    </div>

                                                    <div>
                                                        <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, color: T.textDim, letterSpacing: "0.14em", textTransform: "uppercase", margin: "0 0 6px" }}>
                                                            Asset Condition
                                                        </p>
                                                        <span style={{
                                                            display: "inline-block",
                                                            fontFamily: "'DM Mono', monospace", fontSize: 9, fontWeight: 600,
                                                            background: T.goldMuted, border: `1px solid color-mix(in srgb, ${T.gold} 25%, transparent)`, borderRadius: 8,
                                                            color: T.gold, padding: "4px 9px", letterSpacing: "0.09em",
                                                        }}>
                                                            {analysisData.analysis.condition.toUpperCase()}
                                                        </span>
                                                    </div>

                                                    <div>
                                                        <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, color: T.textDim, letterSpacing: "0.14em", textTransform: "uppercase", margin: "0 0 6px" }}>
                                                            Founder&apos;s Core Purpose
                                                        </p>
                                                        <p style={{ fontSize: 12, color: T.textMuted, margin: 0, lineHeight: 1.55 }}>
                                                            {analysisData.analysis.founder_need}
                                                        </p>
                                                    </div>

                                                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, borderTop: borderLine, borderBottom: borderLine, padding: "14px 0" }}>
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

                                                    <div>
                                                        <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, color: T.textDim, letterSpacing: "0.14em", textTransform: "uppercase", margin: "0 0 6px" }}>
                                                            Capital Allocation Advice
                                                        </p>
                                                        <p style={{ fontSize: 11, color: T.textMuted, margin: 0, lineHeight: 1.55, fontStyle: "italic" }}>
                                                            &ldquo;{analysisData.analysis.capital_allocation_advice}&rdquo;
                                                        </p>
                                                    </div>

                                                    <div>
                                                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                                                            <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 8, color: T.textDim, letterSpacing: "0.12em", textTransform: "uppercase" }}>
                                                                Domain Dominance
                                                            </span>
                                                            <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, color: T.gold, fontWeight: 600 }}>
                                                                {analysisData.analysis.competitor_index}/100
                                                            </span>
                                                        </div>
                                                        <div style={{ width: "100%", height: 4, background: T.border }}>
                                                            <div style={{ width: `${analysisData.analysis.competitor_index}%`, height: "100%", background: T.gold }} />
                                                        </div>
                                                    </div>
                                                </>
                                            ) : (
                                                <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: T.textMuted, textAlign: "center", margin: "20px 0" }}>
                                                    Select an asset to view analysis.
                                                </p>
                                            )}
                                        </div>
                                    ) : (
                                        <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 20 }}>
                                            {/* Price Alert Ticket (Binance-style Direction Toggle) */}
                                            <div>
                                                <SectionLabel>Price Alert Trigger</SectionLabel>
                                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", border: borderLine, borderRadius: 12, marginBottom: 10 }}>
                                                    {(["above", "below"] as const).map((dir) => {
                                                        const active = alertDir === dir;
                                                        const activeColor = dir === "above" ? T.up : T.down;
                                                        return (
                                                            <button
                                                                key={dir}
                                                                onClick={() => setAlertDir(dir)}
                                                                style={{
                                                                    padding: "8px 0", border: "none", cursor: "pointer",
                                                                    background: active ? (dir === "above" ? T.upBg : T.downBg) : "transparent",
                                                                    color: active ? activeColor : T.textDim,
                                                                    fontFamily: "'DM Mono', monospace", fontSize: 10, fontWeight: 600,
                                                                    letterSpacing: "0.1em", textTransform: "uppercase",
                                                                }}
                                                            >
                                                                {dir}
                                                            </button>
                                                        );
                                                    })}
                                                </div>

                                                <div style={{ display: "flex", alignItems: "center", border: borderLine, borderRadius: 12, background: T.surface1, padding: "8px 12px", marginBottom: 8 }}>
                                                    <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: T.textDim, marginRight: 8 }}>USD</span>
                                                    <input
                                                        type="number"
                                                        placeholder={livePx ? livePx.toFixed(2) : "0.00"}
                                                        value={alertThreshold}
                                                        onChange={e => setAlertThreshold(e.target.value)}
                                                        style={{ flex: 1, background: "transparent", border: "none", color: T.text, fontFamily: "'DM Mono', monospace", fontSize: 14, outline: "none" }}
                                                    />
                                                </div>

                                                {livePx > 0 && (
                                                    <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, marginBottom: 12 }}>
                                                        {[-5, -2, 2, 5].map((pct) => (
                                                            <button
                                                                key={pct}
                                                                onClick={() => {
                                                                    setAlertDir(pct >= 0 ? "above" : "below");
                                                                    setAlertThreshold((livePx * (1 + pct / 100)).toFixed(2));
                                                                }}
                                                                style={{
                                                                    background: "transparent", border: borderLine, borderRadius: 8,
                                                                    color: pct >= 0 ? T.up : T.down,
                                                                    fontFamily: "'DM Mono', monospace", fontSize: 9, padding: "5px 0", cursor: "pointer",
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
                                                        width: "100%", background: "var(--accent-cta, #2563EB)", border: "1px solid var(--accent-cta, #2563EB)", borderRadius: 12,
                                                        color: "var(--accent-contrast, #FFFFFF)", fontFamily: "'DM Mono', monospace", fontSize: 10, fontWeight: 700,
                                                        letterSpacing: "0.12em", padding: "10px 14px", cursor: "pointer", textTransform: "uppercase",
                                                        opacity: (settingAlert || !alertThreshold) ? 0.55 : 1,
                                                    }}
                                                >
                                                    {settingAlert ? "Setting Alert..." : "Set Price Alert"}
                                                </button>
                                            </div>

                                            {/* Treasury Allocation & Sizing Calculator (Non-Transactional Planning Tool) */}
                                            <div style={{ borderTop: borderLine, paddingTop: 18 }}>
                                                <SectionLabel>Treasury Sizing Calculator</SectionLabel>
                                                <p style={{ fontSize: 11, color: T.textMuted, margin: "0 0 10px", lineHeight: 1.4 }}>
                                                    Model surplus treasury exposure against a ${treasuryReserveUsd.toLocaleString()} baseline reserve.
                                                </p>

                                                <div style={{ display: "flex", alignItems: "center", border: borderLine, borderRadius: 12, background: T.surface1, padding: "8px 12px", marginBottom: 8 }}>
                                                    <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: T.textDim, marginRight: 8 }}>ALLOC $</span>
                                                    <input
                                                        type="number"
                                                        value={calcAllocUsd}
                                                        onChange={e => setCalcAllocUsd(e.target.value)}
                                                        style={{ flex: 1, background: "transparent", border: "none", color: T.text, fontFamily: "'DM Mono', monospace", fontSize: 13, outline: "none" }}
                                                    />
                                                </div>

                                                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, marginBottom: 12 }}>
                                                    {[5, 10, 15, 25].map((pct) => (
                                                        <button
                                                            key={pct}
                                                            onClick={() => setCalcAllocUsd(String(Math.round(treasuryReserveUsd * (pct / 100))))}
                                                            style={{
                                                                background: "transparent", border: borderLine, borderRadius: 8,
                                                                color: T.textMuted, fontFamily: "'DM Mono', monospace", fontSize: 9,
                                                                padding: "5px 0", cursor: "pointer",
                                                            }}
                                                        >
                                                            {pct}%
                                                        </button>
                                                    ))}
                                                </div>

                                                <div style={{ border: borderLine, borderRadius: 12, background: T.surface1, padding: "12px", display: "flex", flexDirection: "column", gap: 8 }}>
                                                    <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "'DM Mono', monospace", fontSize: 10 }}>
                                                        <span style={{ color: T.textDim }}>EST. UNITS</span>
                                                        <span style={{ color: T.text, fontWeight: 500 }}>{estUnits.toLocaleString(undefined, { maximumFractionDigits: 4 })}</span>
                                                    </div>
                                                    <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "'DM Mono', monospace", fontSize: 10 }}>
                                                        <span style={{ color: T.textDim }}>TREASURY SHARE</span>
                                                        <span style={{ color: reservePct > 25 ? T.down : T.gold, fontWeight: 500 }}>{reservePct.toFixed(1)}%</span>
                                                    </div>
                                                    <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "'DM Mono', monospace", fontSize: 10 }}>
                                                        <span style={{ color: T.textDim }}>POST-BUFFER CASH</span>
                                                        <span style={{ color: T.up }}>${Math.max(0, treasuryReserveUsd - parsedAlloc).toLocaleString()}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </motion.div>
                        );
                    })()}
                </AnimatePresence>
            </div>
        </DashboardLayout>
    );
}