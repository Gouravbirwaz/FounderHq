"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
    Crosshair,
    TrendingUp,
    Minus,
    Ruler,
    Trash2,
    ZoomIn,
    ZoomOut,
    RotateCcw,
    Maximize2,
    Minimize2,
    CandlestickChart,
    BarChart2,
    Activity,
    SlidersHorizontal,
} from "lucide-react";
import type { CandleBar } from "@/lib/marketIntel";

type ChartStyle = "candles" | "hollow" | "bars" | "area" | "line";
type DrawTool = "crosshair" | "trendline" | "hline" | "measure";

interface DrawnLine {
    id: string;
    type: "trendline" | "measure";
    p1: { idx: number; price: number };
    p2: { idx: number; price: number };
}

interface PivotLevels {
    r2: number;
    r1: number;
    pivot: number;
    s1: number;
    s2: number;
}

const UP_COLOR = "#089981";
const DOWN_COLOR = "#F23645";
const SMA_COLOR = "#3B82F6";
const EMA_COLOR = "#F59E0B";
const BB_COLOR = "#8B5CF6";

function computeSMA(values: number[], period: number): Array<number | null> {
    const out: Array<number | null> = [];
    for (let i = 0; i < values.length; i++) {
        if (i < period - 1) { out.push(null); continue; }
        let sum = 0;
        for (let j = i - period + 1; j <= i; j++) sum += values[j];
        out.push(sum / period);
    }
    return out;
}

function computeEMA(values: number[], period: number): Array<number | null> {
    const out: Array<number | null> = [];
    const k = 2 / (period + 1);
    let ema: number | null = null;
    for (let i = 0; i < values.length; i++) {
        if (i < period - 1) { out.push(null); continue; }
        if (ema === null) {
            let sum = 0;
            for (let j = i - period + 1; j <= i; j++) sum += values[j];
            ema = sum / period;
        } else {
            ema = values[i] * k + ema * (1 - k);
        }
        out.push(ema);
    }
    return out;
}

function computeBB(values: number[], period = 20, mult = 2) {
    const upper: Array<number | null> = [];
    const lower: Array<number | null> = [];
    for (let i = 0; i < values.length; i++) {
        if (i < period - 1) { upper.push(null); lower.push(null); continue; }
        const slice = values.slice(i - period + 1, i + 1);
        const mean = slice.reduce((a, b) => a + b, 0) / period;
        const variance = slice.reduce((a, b) => a + (b - mean) ** 2, 0) / period;
        const std = Math.sqrt(variance);
        upper.push(mean + mult * std);
        lower.push(mean - mult * std);
    }
    return { upper, lower };
}

function computeRSI(values: number[], period = 14): Array<number | null> {
    const out: Array<number | null> = Array(values.length).fill(null);
    if (values.length <= period) return out;
    let avgGain = 0;
    let avgLoss = 0;
    for (let i = 1; i <= period; i++) {
        const diff = values[i] - values[i - 1];
        if (diff >= 0) avgGain += diff; else avgLoss -= diff;
    }
    avgGain /= period;
    avgLoss /= period;
    out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    for (let i = period + 1; i < values.length; i++) {
        const diff = values[i] - values[i - 1];
        const gain = diff > 0 ? diff : 0;
        const loss = diff < 0 ? -diff : 0;
        avgGain = (avgGain * (period - 1) + gain) / period;
        avgLoss = (avgLoss * (period - 1) + loss) / period;
        out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    }
    return out;
}

function fmtPrice(v: number): string {
    if (v >= 1000) return v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (v >= 10) return v.toFixed(2);
    return v.toFixed(4);
}

function fmtVol(v: number): string {
    if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
    if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
    if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
    return `${v}`;
}

export function TradingViewChart({
    ticker,
    displayName,
    exchange,
    candles,
    timeframe,
    onTimeframeChange,
    livePrice,
    pivotLevels,
    loading,
}: {
    ticker: string;
    displayName: string;
    exchange: string;
    candles: CandleBar[];
    timeframe: string;
    onTimeframeChange: (tf: string) => void;
    livePrice?: number;
    pivotLevels?: PivotLevels;
    loading?: boolean;
}) {
    const containerRef = useRef<HTMLDivElement>(null);
    const wrapRef = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(760);
    const [chartStyle, setChartStyle] = useState<ChartStyle>("candles");
    const [drawTool, setDrawTool] = useState<DrawTool>("crosshair");
    const [showVolume, setShowVolume] = useState(true);
    const [showSMA, setShowSMA] = useState(true);
    const [showEMA, setShowEMA] = useState(false);
    const [showBB, setShowBB] = useState(false);
    const [showRSI, setShowRSI] = useState(false);
    const [showLevels, setShowLevels] = useState(false);
    const [showIndicatorsMenu, setShowIndicatorsMenu] = useState(false);
    const [fullscreen, setFullscreen] = useState(false);

    // Zoom window (count of visible bars from end)
    const [visibleCount, setVisibleCount] = useState<number>(64);
    const [panOffset, setPanOffset] = useState<number>(0);

    // Hover & drawings
    const [hoverIdx, setHoverIdx] = useState<number | null>(null);
    const [hoverPrice, setHoverPrice] = useState<number | null>(null);
    const [hLines, setHLines] = useState<number[]>([]);
    const [drawnLines, setDrawnLines] = useState<DrawnLine[]>([]);
    const [pendingStart, setPendingStart] = useState<{ idx: number; price: number } | null>(null);

    // Reset zoom & drawings when ticker/timeframe changes
    useEffect(() => {
        setVisibleCount(Math.min(candles.length || 64, 72));
        setPanOffset(0);
        setPendingStart(null);
    }, [ticker, timeframe, candles.length]);

    useEffect(() => {
        setHLines([]);
        setDrawnLines([]);
    }, [ticker]);

    useEffect(() => {
        const el = wrapRef.current;
        if (!el) return;
        const measure = () => {
            if (el.clientWidth > 0) setWidth(el.clientWidth);
        };
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, [fullscreen]);

    // Merge livePrice smoothly onto the final bar
    const effectiveCandles = useMemo(() => {
        if (!candles.length) return [];
        const copy = [...candles];
        if (livePrice && livePrice > 0) {
            const last = { ...copy[copy.length - 1] };
            last.close = livePrice;
            if (livePrice > last.high) last.high = livePrice;
            if (livePrice < last.low) last.low = livePrice;
            copy[copy.length - 1] = last;
        }
        return copy;
    }, [candles, livePrice]);

    // Indicators computed across FULL history before slicing viewport
    const fullIndicators = useMemo(() => {
        const closes = effectiveCandles.map(c => c.close);
        return {
            sma20: computeSMA(closes, Math.min(20, Math.max(5, Math.floor(closes.length / 4) || 20))),
            ema50: computeEMA(closes, Math.min(50, Math.max(10, Math.floor(closes.length / 2.2) || 50))),
            bb: computeBB(closes, 20, 2),
            rsi: computeRSI(closes, 14),
        };
    }, [effectiveCandles]);

    // Visible slice
    const count = Math.max(12, Math.min(effectiveCandles.length, visibleCount));
    const maxOffset = Math.max(0, effectiveCandles.length - count);
    const clampedOffset = Math.max(0, Math.min(maxOffset, panOffset));
    const endIdx = effectiveCandles.length - clampedOffset;
    const startIdx = Math.max(0, endIdx - count);

    const viewCandles = useMemo(() => effectiveCandles.slice(startIdx, endIdx), [effectiveCandles, startIdx, endIdx]);
    const viewSMA = useMemo(() => fullIndicators.sma20.slice(startIdx, endIdx), [fullIndicators.sma20, startIdx, endIdx]);
    const viewEMA = useMemo(() => fullIndicators.ema50.slice(startIdx, endIdx), [fullIndicators.ema50, startIdx, endIdx]);
    const viewBBUpper = useMemo(() => fullIndicators.bb.upper.slice(startIdx, endIdx), [fullIndicators.bb.upper, startIdx, endIdx]);
    const viewBBLower = useMemo(() => fullIndicators.bb.lower.slice(startIdx, endIdx), [fullIndicators.bb.lower, startIdx, endIdx]);
    const viewRSI = useMemo(() => fullIndicators.rsi.slice(startIdx, endIdx), [fullIndicators.rsi, startIdx, endIdx]);

    const mainHeight = fullscreen ? 480 : 350;
    const rsiHeight = showRSI ? 96 : 0;
    const axisHeight = 24;
    const totalHeight = mainHeight + rsiHeight + axisHeight;
    const padRight = 72;
    const padTop = 18;
    const padBottom = showVolume ? 54 : 14;
    const plotW = Math.max(180, width - padRight);
    const plotH = mainHeight - padTop - padBottom;

    // Price scale bounds
    const priceBounds = useMemo(() => {
        if (!viewCandles.length) return { min: 0, max: 100 };
        let min = Infinity, max = -Infinity;
        viewCandles.forEach((c, i) => {
            if (c.low < min) min = c.low;
            if (c.high > max) max = c.high;
            if (showSMA && viewSMA[i] !== null) {
                min = Math.min(min, viewSMA[i] as number);
                max = Math.max(max, viewSMA[i] as number);
            }
            if (showEMA && viewEMA[i] !== null) {
                min = Math.min(min, viewEMA[i] as number);
                max = Math.max(max, viewEMA[i] as number);
            }
            if (showBB) {
                if (viewBBUpper[i] !== null) max = Math.max(max, viewBBUpper[i] as number);
                if (viewBBLower[i] !== null) min = Math.min(min, viewBBLower[i] as number);
            }
        });
        if (showLevels && pivotLevels) {
            max = Math.max(max, pivotLevels.r1);
            min = Math.min(min, pivotLevels.s1);
        }
        const pad = (max - min) * 0.08 || max * 0.02 || 1;
        return { min: Math.max(0, min - pad), max: max + pad };
    }, [viewCandles, showSMA, showEMA, showBB, showLevels, pivotLevels, viewSMA, viewEMA, viewBBUpper, viewBBLower]);

    const maxVol = useMemo(() => Math.max(1, ...viewCandles.map(c => c.volume)), [viewCandles]);
    const priceRange = priceBounds.max - priceBounds.min || 1;
    const valToY = (p: number) => padTop + (1 - (p - priceBounds.min) / priceRange) * plotH;
    const yToVal = (y: number) => priceBounds.max - ((y - padTop) / plotH) * priceRange;
    const idxToX = (localIdx: number) => {
        const slot = plotW / Math.max(1, viewCandles.length);
        return (localIdx + 0.5) * slot;
    };

    const activeLocalIdx = hoverIdx !== null && hoverIdx >= 0 && hoverIdx < viewCandles.length
        ? hoverIdx
        : Math.max(0, viewCandles.length - 1);
    const activeBar = viewCandles[activeLocalIdx];
    const barChange = activeBar ? activeBar.close - activeBar.open : 0;
    const barChangePct = activeBar && activeBar.open > 0 ? (barChange / activeBar.open) * 100 : 0;
    const latestBar = viewCandles[viewCandles.length - 1];
    const latestUp = latestBar ? latestBar.close >= latestBar.open : true;

    const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = Math.max(0, Math.min(plotW, e.clientX - rect.left));
        const y = Math.max(padTop, Math.min(mainHeight - 6, e.clientY - rect.top));
        const slot = plotW / Math.max(1, viewCandles.length);
        const idx = Math.max(0, Math.min(viewCandles.length - 1, Math.floor(x / slot)));
        setHoverIdx(idx);
        setHoverPrice(yToVal(y));
    };

    const handleChartClick = () => {
        if (hoverIdx === null || hoverPrice === null) return;
        const globalIdx = startIdx + hoverIdx;
        if (drawTool === "hline") {
            setHLines(prev => [...prev, Number(hoverPrice.toFixed(4))]);
        } else if (drawTool === "trendline" || drawTool === "measure") {
            if (!pendingStart) {
                setPendingStart({ idx: globalIdx, price: hoverPrice });
            } else {
                setDrawnLines(prev => [
                    ...prev,
                    {
                        id: `${Date.now()}`,
                        type: drawTool,
                        p1: pendingStart,
                        p2: { idx: globalIdx, price: hoverPrice },
                    },
                ]);
                setPendingStart(null);
            }
        }
    };

    const handleZoom = (delta: number) => {
        setVisibleCount(prev => Math.max(14, Math.min(effectiveCandles.length || 120, prev + delta)));
    };

    // Grid ticks
    const gridLevels = [0.1, 0.28, 0.46, 0.64, 0.82, 0.96].map(f => ({
        y: padTop + (1 - f) * plotH,
        price: priceBounds.min + f * priceRange,
    }));

    const timeLabels = useMemo(() => {
        if (!viewCandles.length) return [];
        const step = Math.max(1, Math.floor(viewCandles.length / 6));
        const out: Array<{ x: number; label: string }> = [];
        for (let i = 0; i < viewCandles.length; i += step) {
            const raw = viewCandles[i].date;
            const short = timeframe === "1D" ? raw.split(" ")[1] || raw : raw.slice(5);
            out.push({ x: idxToX(i), label: short });
        }
        return out;
    }, [viewCandles, timeframe, plotW]);

    // Build SVG polyline string for nullable indicator series
    const buildSeriesPath = (vals: Array<number | null>, yFn: (v: number) => number) => {
        const segs: string[] = [];
        let open = false;
        vals.forEach((v, i) => {
            if (v === null || isNaN(v)) { open = false; return; }
            const x = idxToX(i);
            const y = yFn(v);
            segs.push(`${open ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`);
            open = true;
        });
        return segs.join(" ");
    };

    const border = "1px solid var(--border-default)";
    const slotW = plotW / Math.max(1, viewCandles.length);
    const candleW = Math.max(2.5, Math.min(13, slotW * 0.66));

    return (
        <div
            ref={containerRef}
            style={{
                border,
                borderRadius: fullscreen ? 0 : 12,
                background: "var(--card-bg)",
                overflow: "hidden",
                position: fullscreen ? "fixed" : "relative",
                inset: fullscreen ? 0 : undefined,
                zIndex: fullscreen ? 80 : 1,
                display: "flex",
                flexDirection: "column",
            }}
        >
            {/* ── Top TradingView Toolbar ── */}
            <div style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 8,
                padding: "6px 12px",
                borderBottom: border,
                background: "var(--surface-1)",
                minHeight: 42,
            }}>
                {/* Timeframe pills */}
                <div style={{ display: "flex", alignItems: "center", gap: 2, flexWrap: "wrap" }}>
                    {["1D", "1W", "1M", "3M", "6M", "1Y", "ALL"].map(tf => {
                        const active = timeframe === tf;
                        return (
                            <button
                                key={tf}
                                onClick={() => onTimeframeChange(tf)}
                                style={{
                                    padding: "4px 8px",
                                    borderRadius: 6,
                                    border: "none",
                                    background: active ? "var(--accent-soft)" : "transparent",
                                    color: active ? "var(--accent-violet)" : "var(--text-secondary)",
                                    fontFamily: "'JetBrains Mono', 'DM Mono', monospace",
                                    fontSize: 11,
                                    fontWeight: active ? 700 : 500,
                                    cursor: "pointer",
                                }}
                            >
                                {tf}
                            </button>
                        );
                    })}

                    <div style={{ width: 1, height: 18, background: "var(--border-default)", margin: "0 6px" }} />

                    {/* Chart style buttons */}
                    {([
                        { id: "candles", label: "Candles", Icon: CandlestickChart },
                        { id: "hollow", label: "Hollow", Icon: CandlestickChart },
                        { id: "bars", label: "Bars", Icon: BarChart2 },
                        { id: "area", label: "Area", Icon: Activity },
                        { id: "line", label: "Line", Icon: TrendingUp },
                    ] as const).map(({ id, label, Icon }) => {
                        const active = chartStyle === id;
                        return (
                            <button
                                key={id}
                                title={label}
                                onClick={() => setChartStyle(id)}
                                style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 4,
                                    padding: "4px 8px",
                                    borderRadius: 6,
                                    border: active ? "1px solid var(--accent-border)" : "1px solid transparent",
                                    background: active ? "var(--accent-soft)" : "transparent",
                                    color: active ? "var(--accent-violet)" : "var(--text-secondary)",
                                    fontSize: 10,
                                    fontWeight: 600,
                                    cursor: "pointer",
                                }}
                            >
                                <Icon size={12} />
                                <span className="hidden sm:inline">{label}</span>
                            </button>
                        );
                    })}

                    <div style={{ width: 1, height: 18, background: "var(--border-default)", margin: "0 6px" }} />

                    {/* Indicators dropdown trigger */}
                    <div style={{ position: "relative" }}>
                        <button
                            onClick={() => setShowIndicatorsMenu(o => !o)}
                            style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 5,
                                padding: "4px 9px",
                                borderRadius: 6,
                                border: showIndicatorsMenu ? "1px solid var(--accent-border)" : "1px solid transparent",
                                background: showIndicatorsMenu ? "var(--accent-soft)" : "transparent",
                                color: showIndicatorsMenu ? "var(--accent-violet)" : "var(--text-primary)",
                                fontSize: 11,
                                fontWeight: 600,
                                cursor: "pointer",
                            }}
                        >
                            <SlidersHorizontal size={12} />
                            Indicators
                        </button>
                        {showIndicatorsMenu && (
                            <div style={{
                                position: "absolute",
                                top: "calc(100% + 6px)",
                                left: 0,
                                zIndex: 40,
                                minWidth: 196,
                                background: "var(--surface-2)",
                                border: "1px solid var(--border-hover)",
                                borderRadius: 10,
                                padding: 8,
                                boxShadow: "0 12px 32px rgba(0,0,0,0.35)",
                                display: "flex",
                                flexDirection: "column",
                                gap: 2,
                            }}>
                                {[
                                    { label: "Volume Histogram", active: showVolume, toggle: () => setShowVolume(v => !v), color: UP_COLOR },
                                    { label: "SMA (20)", active: showSMA, toggle: () => setShowSMA(v => !v), color: SMA_COLOR },
                                    { label: "EMA (50)", active: showEMA, toggle: () => setShowEMA(v => !v), color: EMA_COLOR },
                                    { label: "Bollinger Bands (20,2)", active: showBB, toggle: () => setShowBB(v => !v), color: BB_COLOR },
                                    { label: "RSI (14) Pane", active: showRSI, toggle: () => setShowRSI(v => !v), color: "#EAB308" },
                                    { label: "AI Pivot S/R Levels", active: showLevels, toggle: () => setShowLevels(v => !v), color: "var(--accent-violet)" },
                                ].map(item => (
                                    <button
                                        key={item.label}
                                        onClick={item.toggle}
                                        style={{
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "space-between",
                                            padding: "7px 9px",
                                            borderRadius: 6,
                                            border: "none",
                                            background: item.active ? "var(--surface-3)" : "transparent",
                                            color: item.active ? "var(--text-primary)" : "var(--text-secondary)",
                                            fontSize: 11,
                                            fontWeight: 500,
                                            cursor: "pointer",
                                            textAlign: "left",
                                        }}
                                    >
                                        <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                                            <span style={{ width: 8, height: 8, borderRadius: 2, background: item.color }} />
                                            {item.label}
                                        </span>
                                        <span style={{ fontSize: 9, fontWeight: 700, color: item.active ? UP_COLOR : "var(--text-tertiary)" }}>
                                            {item.active ? "ON" : "OFF"}
                                        </span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {/* Right zoom & fullscreen controls */}
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <button title="Zoom In" onClick={() => handleZoom(-14)} style={iconBtnStyle}><ZoomIn size={13} /></button>
                    <button title="Zoom Out" onClick={() => handleZoom(14)} style={iconBtnStyle}><ZoomOut size={13} /></button>
                    <button title="Reset View" onClick={() => { setVisibleCount(Math.min(effectiveCandles.length || 64, 72)); setPanOffset(0); }} style={iconBtnStyle}><RotateCcw size={13} /></button>
                    <button title={fullscreen ? "Exit Fullscreen" : "Fullscreen"} onClick={() => setFullscreen(f => !f)} style={iconBtnStyle}>
                        {fullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                    </button>
                </div>
            </div>

            {/* ── Body: Left Drawing Rail + Main Canvas ── */}
            <div style={{ display: "flex", flex: 1, minHeight: totalHeight }}>
                {/* Drawing Tool Rail */}
                <div style={{
                    width: 40,
                    borderRight: border,
                    background: "var(--surface-1)",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    padding: "8px 0",
                    gap: 6,
                    flexShrink: 0,
                }}>
                    {([
                        { id: "crosshair", title: "Crosshair", Icon: Crosshair },
                        { id: "trendline", title: "Trend Line (click 2 points)", Icon: TrendingUp },
                        { id: "hline", title: "Horizontal Ray (click price)", Icon: Minus },
                        { id: "measure", title: "Price Range Measure (click 2 points)", Icon: Ruler },
                    ] as const).map(({ id, title, Icon }) => {
                        const active = drawTool === id;
                        return (
                            <button
                                key={id}
                                title={title}
                                onClick={() => { setDrawTool(id); setPendingStart(null); }}
                                style={{
                                    width: 28,
                                    height: 28,
                                    borderRadius: 6,
                                    border: active ? "1px solid var(--accent-border)" : "1px solid transparent",
                                    background: active ? "var(--accent-soft)" : "transparent",
                                    color: active ? "var(--accent-violet)" : "var(--text-secondary)",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    cursor: "pointer",
                                }}
                            >
                                <Icon size={14} />
                            </button>
                        );
                    })}
                    {(hLines.length > 0 || drawnLines.length > 0) && (
                        <>
                            <div style={{ width: 20, height: 1, background: "var(--border-default)", margin: "4px 0" }} />
                            <button
                                title="Clear Drawings"
                                onClick={() => { setHLines([]); setDrawnLines([]); setPendingStart(null); }}
                                style={{
                                    width: 28, height: 28, borderRadius: 6, border: "1px solid transparent",
                                    background: "transparent", color: DOWN_COLOR, display: "flex",
                                    alignItems: "center", justifyContent: "center", cursor: "pointer",
                                }}
                            >
                                <Trash2 size={13} />
                            </button>
                        </>
                    )}
                </div>

                {/* Chart SVG Canvas Container */}
                <div ref={wrapRef} style={{ flex: 1, position: "relative", minWidth: 0, userSelect: "none", overflow: "hidden" }}>
                    {/* TradingView-style floating OHLCV HUD */}
                    <div style={{
                        position: "absolute",
                        top: 8,
                        left: 12,
                        right: padRight + 8,
                        zIndex: 5,
                        pointerEvents: "none",
                        display: "flex",
                        flexDirection: "column",
                        gap: 3,
                    }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 11 }}>
                            <span style={{ fontWeight: 700, color: "var(--text-primary)" }}>
                                {displayName} · {timeframe} · <span style={{ color: "var(--text-tertiary)" }}>{exchange}</span>
                            </span>
                            {activeBar && (
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontFamily: "'JetBrains Mono', 'DM Mono', monospace", fontSize: 10 }}>
                                    <span style={{ color: "var(--text-tertiary)" }}>O <b style={{ color: barChange >= 0 ? UP_COLOR : DOWN_COLOR }}>{fmtPrice(activeBar.open)}</b></span>
                                    <span style={{ color: "var(--text-tertiary)" }}>H <b style={{ color: barChange >= 0 ? UP_COLOR : DOWN_COLOR }}>{fmtPrice(activeBar.high)}</b></span>
                                    <span style={{ color: "var(--text-tertiary)" }}>L <b style={{ color: barChange >= 0 ? UP_COLOR : DOWN_COLOR }}>{fmtPrice(activeBar.low)}</b></span>
                                    <span style={{ color: "var(--text-tertiary)" }}>C <b style={{ color: barChange >= 0 ? UP_COLOR : DOWN_COLOR }}>{fmtPrice(activeBar.close)}</b></span>
                                    <span style={{ color: barChange >= 0 ? UP_COLOR : DOWN_COLOR, fontWeight: 600 }}>
                                        {barChange >= 0 ? "+" : ""}{fmtPrice(barChange)} ({barChangePct >= 0 ? "+" : ""}{barChangePct.toFixed(2)}%)
                                    </span>
                                </span>
                            )}
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontFamily: "'JetBrains Mono', 'DM Mono', monospace", fontSize: 10 }}>
                            {showVolume && activeBar && (
                                <span style={{ color: "var(--text-tertiary)" }}>Vol <b style={{ color: barChange >= 0 ? UP_COLOR : DOWN_COLOR }}>{fmtVol(activeBar.volume)}</b></span>
                            )}
                            {showSMA && viewSMA[activeLocalIdx] !== null && (
                                <span style={{ color: SMA_COLOR }}>SMA 20: <b>{fmtPrice(viewSMA[activeLocalIdx] as number)}</b></span>
                            )}
                            {showEMA && viewEMA[activeLocalIdx] !== null && (
                                <span style={{ color: EMA_COLOR }}>EMA 50: <b>{fmtPrice(viewEMA[activeLocalIdx] as number)}</b></span>
                            )}
                            {showBB && viewBBUpper[activeLocalIdx] !== null && (
                                <span style={{ color: BB_COLOR }}>BB: <b>{fmtPrice(viewBBUpper[activeLocalIdx] as number)}</b> / <b>{fmtPrice(viewBBLower[activeLocalIdx] as number)}</b></span>
                            )}
                            {drawTool !== "crosshair" && (
                                <span style={{ color: "var(--accent-violet)", fontWeight: 600 }}>
                                    {pendingStart ? "Click second point on chart…" : `Tool: ${drawTool.toUpperCase()} (click chart)`}
                                </span>
                            )}
                        </div>
                    </div>

                    {loading && viewCandles.length === 0 ? (
                        <div style={{ height: totalHeight, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-tertiary)", fontSize: 12, fontFamily: "monospace" }}>
                            LOADING MARKET SERIES…
                        </div>
                    ) : (
                        <svg
                            width={width}
                            height={totalHeight}
                            viewBox={`0 0 ${width} ${totalHeight}`}
                            onMouseMove={handleMouseMove}
                            onMouseLeave={() => { setHoverIdx(null); setHoverPrice(null); }}
                            onClick={handleChartClick}
                            style={{ display: "block", cursor: drawTool === "crosshair" ? "crosshair" : "cell" }}
                        >
                            <defs>
                                <linearGradient id="tv-area-fill" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor={latestUp ? UP_COLOR : DOWN_COLOR} stopOpacity="0.24" />
                                    <stop offset="100%" stopColor={latestUp ? UP_COLOR : DOWN_COLOR} stopOpacity="0.01" />
                                </linearGradient>
                            </defs>

                            {/* Horizontal grid & right price axis labels */}
                            {gridLevels.map((g, i) => (
                                <g key={i}>
                                    <line x1={0} y1={g.y} x2={plotW} y2={g.y} stroke="var(--border-subtle)" strokeWidth={1} strokeOpacity={0.65} />
                                    <text x={plotW + 8} y={g.y + 3.5} fill="var(--text-tertiary)" style={{ fontSize: 10, fontFamily: "'JetBrains Mono', monospace" }}>
                                        {fmtPrice(g.price)}
                                    </text>
                                </g>
                            ))}

                            {/* Right axis separator */}
                            <line x1={plotW} y1={0} x2={plotW} y2={totalHeight - axisHeight} stroke="var(--border-default)" strokeWidth={1} />
                            {/* Bottom axis separator */}
                            <line x1={0} y1={totalHeight - axisHeight} x2={width} y2={totalHeight - axisHeight} stroke="var(--border-default)" strokeWidth={1} />

                            {/* Subtle vertical grid lines */}
                            {timeLabels.map((t, i) => (
                                <g key={i}>
                                    <line x1={t.x} y1={0} x2={t.x} y2={totalHeight - axisHeight} stroke="var(--border-subtle)" strokeWidth={0.7} strokeOpacity={0.35} />
                                    <text x={t.x} y={totalHeight - 8} textAnchor="middle" fill="var(--text-tertiary)" style={{ fontSize: 10, fontFamily: "'JetBrains Mono', monospace" }}>
                                        {t.label}
                                    </text>
                                </g>
                            ))}

                            {/* AI Pivot Support/Resistance Lines */}
                            {showLevels && pivotLevels && (
                                <g>
                                    {[
                                        { label: "R1", val: pivotLevels.r1, color: DOWN_COLOR },
                                        { label: "PIVOT", val: pivotLevels.pivot, color: "#EAB308" },
                                        { label: "S1", val: pivotLevels.s1, color: UP_COLOR },
                                    ].map(lv => {
                                        const y = valToY(lv.val);
                                        if (y < padTop || y > mainHeight - 6) return null;
                                        return (
                                            <g key={lv.label}>
                                                <line x1={0} y1={y} x2={plotW} y2={y} stroke={lv.color} strokeDasharray="5,4" strokeWidth={1} strokeOpacity={0.75} />
                                                <text x={8} y={y - 4} fill={lv.color} style={{ fontSize: 9, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace" }}>
                                                    {lv.label} {fmtPrice(lv.val)}
                                                </text>
                                            </g>
                                        );
                                    })}
                                </g>
                            )}

                            {/* Bollinger Bands */}
                            {showBB && (
                                <g opacity={0.85}>
                                    <path d={buildSeriesPath(viewBBUpper, valToY)} fill="none" stroke={BB_COLOR} strokeWidth={1} strokeDasharray="3,2" />
                                    <path d={buildSeriesPath(viewBBLower, valToY)} fill="none" stroke={BB_COLOR} strokeWidth={1} strokeDasharray="3,2" />
                                </g>
                            )}

                            {/* Volume Histogram */}
                            {showVolume && viewCandles.map((c, i) => {
                                const x = idxToX(i);
                                const vh = Math.max(2, (c.volume / maxVol) * 44);
                                const bull = c.close >= c.open;
                                return (
                                    <rect
                                        key={`v-${i}`}
                                        x={x - candleW / 2}
                                        y={mainHeight - vh}
                                        width={candleW}
                                        height={vh}
                                        fill={bull ? UP_COLOR : DOWN_COLOR}
                                        fillOpacity={0.28}
                                    />
                                );
                            })}

                            {/* Main Price Series */}
                            {(chartStyle === "area" || chartStyle === "line") && viewCandles.length > 1 && (() => {
                                const linePath = viewCandles.map((c, i) => `${i === 0 ? "M" : "L"}${idxToX(i).toFixed(1)},${valToY(c.close).toFixed(1)}`).join(" ");
                                const strokeCol = latestUp ? UP_COLOR : DOWN_COLOR;
                                return (
                                    <g>
                                        {chartStyle === "area" && (
                                            <path
                                                d={`${linePath} L${idxToX(viewCandles.length - 1).toFixed(1)},${mainHeight - 6} L${idxToX(0).toFixed(1)},${mainHeight - 6} Z`}
                                                fill="url(#tv-area-fill)"
                                            />
                                        )}
                                        <path d={linePath} fill="none" stroke={strokeCol} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                                    </g>
                                );
                            })()}

                            {(chartStyle === "candles" || chartStyle === "hollow") && viewCandles.map((c, i) => {
                                const cx = idxToX(i);
                                const bull = c.close >= c.open;
                                const col = bull ? UP_COLOR : DOWN_COLOR;
                                const yH = valToY(c.high);
                                const yL = valToY(c.low);
                                const yO = valToY(c.open);
                                const yC = valToY(c.close);
                                const bodyTop = Math.min(yO, yC);
                                const bodyH = Math.max(1.5, Math.abs(yC - yO));
                                return (
                                    <g key={`c-${i}`}>
                                        <line x1={cx} y1={yH} x2={cx} y2={yL} stroke={col} strokeWidth={1.15} />
                                        <rect
                                            x={cx - candleW / 2}
                                            y={bodyTop}
                                            width={candleW}
                                            height={bodyH}
                                            fill={chartStyle === "hollow" && bull ? "var(--card-bg)" : col}
                                            stroke={col}
                                            strokeWidth={chartStyle === "hollow" && bull ? 1.2 : 0.6}
                                        />
                                    </g>
                                );
                            })}

                            {chartStyle === "bars" && viewCandles.map((c, i) => {
                                const cx = idxToX(i);
                                const col = c.close >= c.open ? UP_COLOR : DOWN_COLOR;
                                const tick = Math.max(3, candleW * 0.55);
                                return (
                                    <g key={`b-${i}`} stroke={col} strokeWidth={1.3}>
                                        <line x1={cx} y1={valToY(c.high)} x2={cx} y2={valToY(c.low)} />
                                        <line x1={cx - tick} y1={valToY(c.open)} x2={cx} y2={valToY(c.open)} />
                                        <line x1={cx} y1={valToY(c.close)} x2={cx + tick} y2={valToY(c.close)} />
                                    </g>
                                );
                            })}

                            {/* Moving Average Overlays */}
                            {showSMA && (
                                <path d={buildSeriesPath(viewSMA, valToY)} fill="none" stroke={SMA_COLOR} strokeWidth={1.5} />
                            )}
                            {showEMA && (
                                <path d={buildSeriesPath(viewEMA, valToY)} fill="none" stroke={EMA_COLOR} strokeWidth={1.5} />
                            )}

                            {/* User-drawn Horizontal Rays */}
                            {hLines.map((hp, i) => {
                                const y = valToY(hp);
                                return (
                                    <g key={`hl-${i}`}>
                                        <line x1={0} y1={y} x2={plotW} y2={y} stroke="#38BDF8" strokeWidth={1.2} strokeDasharray="4,3" />
                                        <rect x={plotW + 2} y={y - 9} width={padRight - 4} height={18} rx={3} fill="#0284C7" />
                                        <text x={plotW + 7} y={y + 3.5} fill="#FFFFFF" style={{ fontSize: 9, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace" }}>
                                            {fmtPrice(hp)}
                                        </text>
                                    </g>
                                );
                            })}

                            {/* User-drawn Trendlines & Measure Ranges */}
                            {drawnLines.map(ln => {
                                const x1 = idxToX(ln.p1.idx - startIdx);
                                const x2 = idxToX(ln.p2.idx - startIdx);
                                const y1 = valToY(ln.p1.price);
                                const y2 = valToY(ln.p2.price);
                                const pct = ln.p1.price > 0 ? ((ln.p2.price - ln.p1.price) / ln.p1.price) * 100 : 0;
                                if (ln.type === "measure") {
                                    const boxX = Math.min(x1, x2);
                                    const boxY = Math.min(y1, y2);
                                    const boxW = Math.abs(x2 - x1);
                                    const boxH = Math.abs(y2 - y1);
                                    const col = pct >= 0 ? UP_COLOR : DOWN_COLOR;
                                    return (
                                        <g key={ln.id}>
                                            <rect x={boxX} y={boxY} width={Math.max(2, boxW)} height={Math.max(2, boxH)} fill={col} fillOpacity={0.14} stroke={col} strokeWidth={1} />
                                            <rect x={boxX + boxW / 2 - 36} y={boxY - 22} width={72} height={18} rx={4} fill={col} />
                                            <text x={boxX + boxW / 2} y={boxY - 9} textAnchor="middle" fill="#FFF" style={{ fontSize: 9.5, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace" }}>
                                                {pct >= 0 ? "+" : ""}{pct.toFixed(2)}%
                                            </text>
                                        </g>
                                    );
                                }
                                return (
                                    <g key={ln.id}>
                                        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#FACC15" strokeWidth={1.8} />
                                        <circle cx={x1} cy={y1} r={3} fill="#FACC15" />
                                        <circle cx={x2} cy={y2} r={3} fill="#FACC15" />
                                    </g>
                                );
                            })}

                            {/* Live Spot Price Dashed Line + Right Pill */}
                            {latestBar && (() => {
                                const ly = valToY(latestBar.close);
                                const lCol = latestUp ? UP_COLOR : DOWN_COLOR;
                                return (
                                    <g>
                                        <line x1={0} y1={ly} x2={plotW} y2={ly} stroke={lCol} strokeDasharray="2,3" strokeWidth={1} strokeOpacity={0.7} />
                                        <rect x={plotW + 2} y={ly - 10} width={padRight - 4} height={20} rx={3} fill={lCol} />
                                        <text x={plotW + 7} y={ly + 3.5} fill="#FFFFFF" style={{ fontSize: 10, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace" }}>
                                            {fmtPrice(latestBar.close)}
                                        </text>
                                    </g>
                                );
                            })()}

                            {/* Crosshair Overlay */}
                            {hoverIdx !== null && hoverPrice !== null && viewCandles[hoverIdx] && (() => {
                                const cx = idxToX(hoverIdx);
                                const cy = valToY(hoverPrice);
                                return (
                                    <g pointerEvents="none">
                                        <line x1={cx} y1={0} x2={cx} y2={totalHeight - axisHeight} stroke="var(--text-tertiary)" strokeDasharray="3,3" strokeWidth={1} />
                                        <line x1={0} y1={cy} x2={plotW} y2={cy} stroke="var(--text-tertiary)" strokeDasharray="3,3" strokeWidth={1} />
                                        <rect x={plotW + 2} y={cy - 10} width={padRight - 4} height={20} rx={3} fill="var(--text-primary)" />
                                        <text x={plotW + 7} y={cy + 3.5} fill="var(--surface-0)" style={{ fontSize: 10, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace" }}>
                                            {fmtPrice(hoverPrice)}
                                        </text>
                                        <rect x={Math.max(0, Math.min(plotW - 92, cx - 46))} y={totalHeight - axisHeight + 2} width={92} height={19} rx={3} fill="var(--text-primary)" />
                                        <text x={Math.max(46, Math.min(plotW - 46, cx))} y={totalHeight - 8} textAnchor="middle" fill="var(--surface-0)" style={{ fontSize: 9.5, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace" }}>
                                            {timeframe === "1D" ? (viewCandles[hoverIdx].date.split(" ")[1] || viewCandles[hoverIdx].date) : viewCandles[hoverIdx].date}
                                        </text>
                                    </g>
                                );
                            })()}

                            {/* Optional RSI(14) Sub-Pane */}
                            {showRSI && (
                                <g transform={`translate(0, ${mainHeight})`}>
                                    <line x1={0} y1={0} x2={width} y2={0} stroke="var(--border-default)" strokeWidth={1} />
                                    <rect x={0} y={rsiHeight * 0.3} width={plotW} height={rsiHeight * 0.4} fill="#EAB308" fillOpacity={0.05} />
                                    <line x1={0} y1={rsiHeight * 0.3} x2={plotW} y2={rsiHeight * 0.3} stroke="var(--border-hover)" strokeDasharray="3,3" strokeWidth={0.8} />
                                    <line x1={0} y1={rsiHeight * 0.7} x2={plotW} y2={rsiHeight * 0.7} stroke="var(--border-hover)" strokeDasharray="3,3" strokeWidth={0.8} />
                                    <text x={8} y={14} fill="#EAB308" style={{ fontSize: 9.5, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace" }}>
                                        RSI (14) · {viewRSI[activeLocalIdx]?.toFixed(1) ?? "—"}
                                    </text>
                                    <text x={plotW + 8} y={rsiHeight * 0.3 + 3} fill="var(--text-tertiary)" style={{ fontSize: 9, fontFamily: "'JetBrains Mono', monospace" }}>70</text>
                                    <text x={plotW + 8} y={rsiHeight * 0.7 + 3} fill="var(--text-tertiary)" style={{ fontSize: 9, fontFamily: "'JetBrains Mono', monospace" }}>30</text>
                                    <path
                                        d={buildSeriesPath(viewRSI, v => 6 + (1 - Math.max(0, Math.min(100, v)) / 100) * (rsiHeight - 12))}
                                        fill="none"
                                        stroke="#EAB308"
                                        strokeWidth={1.5}
                                    />
                                </g>
                            )}
                        </svg>
                    )}
                </div>
            </div>
        </div>
    );
}

const iconBtnStyle: React.CSSProperties = {
    width: 28,
    height: 28,
    borderRadius: 6,
    border: "1px solid transparent",
    background: "transparent",
    color: "var(--text-secondary)",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
};
