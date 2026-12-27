"use client";

import React, { useMemo, useState } from "react";
import { Globe, Building2, Users, Calendar, Download, ArrowUpDown } from "lucide-react";
import { formatCompact, type CandleBar, type HistoryStats, type StockInfoData } from "@/lib/marketIntel";

export function StockInfoPanel({
    name,
    ticker,
    exchange,
    price,
    info,
}: {
    name: string;
    ticker: string;
    exchange: string;
    price: number;
    info: StockInfoData;
}) {
    const range52 = Math.max(0.0001, info.high_52w - info.low_52w);
    const pos52 = Math.max(0, Math.min(100, ((price - info.low_52w) / range52) * 100));

    const metricCards = [
        { label: "Market Cap", value: formatCompact(info.market_cap) },
        { label: "P/E Ratio (TTM)", value: info.pe_ratio !== null ? info.pe_ratio.toFixed(2) : "—" },
        { label: "Forward P/E", value: info.forward_pe !== null ? info.forward_pe.toFixed(2) : "—" },
        { label: "EPS (TTM)", value: info.eps !== null ? `$${info.eps.toFixed(2)}` : "—" },
        { label: "Revenue (TTM)", value: formatCompact(info.revenue) },
        { label: "Net Income", value: formatCompact(info.net_income) },
        { label: "Profit Margin", value: info.profit_margin !== null ? `${info.profit_margin.toFixed(1)}%` : "—" },
        { label: "ROE", value: info.roe !== null ? `${info.roe.toFixed(1)}%` : "—" },
        { label: "Debt / Equity", value: info.debt_to_equity !== null ? info.debt_to_equity.toFixed(2) : "—" },
        { label: "Dividend Yield", value: info.dividend_yield !== null && info.dividend_yield > 0 ? `${info.dividend_yield.toFixed(2)}%` : "0.00%" },
        { label: "Beta (5Y)", value: info.beta !== null ? info.beta.toFixed(2) : "—" },
        { label: "Avg Volume", value: formatCompact(info.avg_volume, "") },
    ];

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {/* Company About Card */}
            <div style={{ padding: 16, borderRadius: 12, border: "1px solid var(--border-default)", background: "var(--surface-1)", display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                    <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "var(--text-primary)" }}>{name}</h3>
                            <span style={{ fontSize: 10, fontFamily: "monospace", padding: "2px 7px", borderRadius: 6, border: "1px solid var(--border-default)", color: "var(--text-secondary)" }}>
                                {exchange} : {ticker}
                            </span>
                        </div>
                        <p style={{ margin: "4px 0 0", fontSize: 11, color: "var(--accent-violet)", fontWeight: 600 }}>
                            {info.sector} · {info.industry}
                        </p>
                    </div>
                    {info.website && (
                        <a
                            href={info.website}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                                display: "inline-flex", alignItems: "center", gap: 5,
                                fontSize: 11, fontWeight: 600, color: "var(--text-primary)",
                                padding: "5px 10px", borderRadius: 8,
                                border: "1px solid var(--border-default)", textDecoration: "none",
                            }}
                        >
                            <Globe size={12} /> Website
                        </a>
                    )}
                </div>

                <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.55, color: "var(--text-secondary)" }}>
                    {info.description}
                </p>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 16, fontSize: 11, color: "var(--text-secondary)", paddingTop: 6, borderTop: "1px solid var(--border-subtle)" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><Building2 size={12} /> HQ: <b style={{ color: "var(--text-primary)" }}>{info.hq}</b></span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><Users size={12} /> Employees: <b style={{ color: "var(--text-primary)" }}>{info.employees}</b></span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><Calendar size={12} /> Founded: <b style={{ color: "var(--text-primary)" }}>{info.founded}</b></span>
                    <span>CEO: <b style={{ color: "var(--text-primary)" }}>{info.ceo}</b></span>
                </div>
            </div>

            {/* 52-Week Range Slider */}
            <div style={{ padding: 14, borderRadius: 12, border: "1px solid var(--border-default)", background: "var(--surface-1)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, fontFamily: "monospace", color: "var(--text-secondary)", marginBottom: 8 }}>
                    <span>52W LOW <b style={{ color: "var(--text-primary)" }}>${info.low_52w.toLocaleString()}</b></span>
                    <span style={{ color: "var(--accent-violet)", fontWeight: 700 }}>52-WEEK RANGE ({pos52.toFixed(0)}%)</span>
                    <span>52W HIGH <b style={{ color: "var(--text-primary)" }}>${info.high_52w.toLocaleString()}</b></span>
                </div>
                <div style={{ position: "relative", height: 6, borderRadius: 999, background: "var(--border-default)" }}>
                    <div style={{ width: `${pos52}%`, height: "100%", borderRadius: 999, background: "linear-gradient(90deg, #F23645, #EAB308, #089981)" }} />
                    <div style={{ position: "absolute", left: `${pos52}%`, top: -4, width: 3, height: 14, borderRadius: 2, background: "var(--text-primary)", transform: "translateX(-50%)" }} />
                </div>
            </div>

            {/* Multi-Period Performance Row */}
            <div>
                <div style={{ fontSize: 10, fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>
                    Historical Performance
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(84px, 1fr))", gap: 8 }}>
                    {["1D", "1W", "1M", "3M", "6M", "1Y"].map(k => {
                        const v = info.performance?.[k] ?? 0;
                        const up = v >= 0;
                        return (
                            <div key={k} style={{
                                padding: "10px 8px",
                                borderRadius: 10,
                                border: `1px solid ${up ? "rgba(8,153,129,0.28)" : "rgba(242,54,69,0.28)"}`,
                                background: up ? "rgba(8,153,129,0.08)" : "rgba(242,54,69,0.08)",
                                textAlign: "center",
                            }}>
                                <div style={{ fontSize: 10, color: "var(--text-tertiary)", fontWeight: 600 }}>{k}</div>
                                <div style={{ fontSize: 12.5, fontWeight: 700, fontFamily: "monospace", color: up ? "#089981" : "#F23645", marginTop: 3 }}>
                                    {up ? "+" : ""}{v.toFixed(2)}%
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Key Valuation & Financial Grid */}
            <div>
                <div style={{ fontSize: 10, fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>
                    Key Fundamentals & Valuation
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(145px, 1fr))", gap: 10 }}>
                    {metricCards.map(m => (
                        <div key={m.label} style={{ padding: "11px 13px", borderRadius: 10, border: "1px solid var(--border-default)", background: "var(--surface-1)" }}>
                            <div style={{ fontSize: 10, color: "var(--text-tertiary)", marginBottom: 4 }}>{m.label}</div>
                            <div style={{ fontSize: 14, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", color: "var(--text-primary)" }}>
                                {m.value}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}

export function HistoricalDataPanel({
    ticker,
    timeframe,
    candles,
    stats,
}: {
    ticker: string;
    timeframe: string;
    candles: CandleBar[];
    stats: HistoryStats;
}) {
    const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
    const [dateQuery, setDateQuery] = useState("");

    const rows = useMemo(() => {
        const enriched = candles.map((c, i) => {
            const prev = i > 0 ? candles[i - 1].close : c.open;
            const chg = prev > 0 ? ((c.close - prev) / prev) * 100 : 0;
            return { ...c, changePct: chg };
        });
        const filtered = dateQuery.trim()
            ? enriched.filter(r => r.date.toLowerCase().includes(dateQuery.trim().toLowerCase()))
            : enriched;
        return sortDir === "desc" ? [...filtered].reverse() : filtered;
    }, [candles, sortDir, dateQuery]);

    const exportCSV = () => {
        const header = "Date,Open,High,Low,Close,Change%,Volume\n";
        const body = rows.map(r => `${r.date},${r.open},${r.high},${r.low},${r.close},${r.changePct.toFixed(2)},${r.volume}`).join("\n");
        const blob = new Blob([header + body], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${ticker.replace(":", "_")}_${timeframe}_history.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {/* Period Summary Cards */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 8 }}>
                {[
                    { label: `${timeframe} Return`, val: `${stats.period_return_pct >= 0 ? "+" : ""}${stats.period_return_pct}%`, col: stats.period_return_pct >= 0 ? "#089981" : "#F23645" },
                    { label: `${timeframe} High`, val: `$${stats.period_high?.toLocaleString() ?? "—"}`, col: "var(--text-primary)" },
                    { label: `${timeframe} Low`, val: `$${stats.period_low?.toLocaleString() ?? "—"}`, col: "var(--text-primary)" },
                    { label: "Volatility", val: `${stats.volatility_pct ?? 0}%`, col: "#F59E0B" },
                    { label: "Best Bar", val: `+${stats.best_bar_pct ?? 0}%`, col: "#089981" },
                    { label: "Worst Bar", val: `${stats.worst_bar_pct ?? 0}%`, col: "#F23645" },
                ].map(s => (
                    <div key={s.label} style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid var(--border-default)", background: "var(--surface-1)" }}>
                        <div style={{ fontSize: 9.5, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.06em" }}>{s.label}</div>
                        <div style={{ fontSize: 13.5, fontWeight: 700, fontFamily: "monospace", color: s.col, marginTop: 3 }}>{s.val}</div>
                    </div>
                ))}
            </div>

            {/* Filter + Export Bar */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                <input
                    type="text"
                    placeholder="Filter date (e.g. 2026-12)…"
                    value={dateQuery}
                    onChange={e => setDateQuery(e.target.value)}
                    style={{
                        padding: "6px 12px",
                        borderRadius: 8,
                        border: "1px solid var(--border-default)",
                        background: "var(--surface-1)",
                        color: "var(--text-primary)",
                        fontSize: 11.5,
                        fontFamily: "monospace",
                        outline: "none",
                        width: 220,
                    }}
                />
                <div style={{ display: "flex", gap: 8 }}>
                    <button
                        onClick={() => setSortDir(d => d === "desc" ? "asc" : "desc")}
                        style={{
                            display: "inline-flex", alignItems: "center", gap: 5,
                            padding: "6px 11px", borderRadius: 8,
                            border: "1px solid var(--border-default)", background: "var(--surface-1)",
                            color: "var(--text-secondary)", fontSize: 11, fontWeight: 600, cursor: "pointer",
                        }}
                    >
                        <ArrowUpDown size={12} /> {sortDir === "desc" ? "Newest First" : "Oldest First"}
                    </button>
                    <button
                        onClick={exportCSV}
                        style={{
                            display: "inline-flex", alignItems: "center", gap: 5,
                            padding: "6px 11px", borderRadius: 8,
                            border: "1px solid var(--accent-border)", background: "var(--accent-soft)",
                            color: "var(--accent-violet)", fontSize: 11, fontWeight: 700, cursor: "pointer",
                        }}
                    >
                        <Download size={12} /> Export CSV
                    </button>
                </div>
            </div>

            {/* OHLCV Historical Table */}
            <div style={{ border: "1px solid var(--border-default)", borderRadius: 12, overflow: "hidden", maxHeight: 380, overflowY: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5, fontFamily: "'JetBrains Mono', 'DM Mono', monospace" }}>
                    <thead style={{ position: "sticky", top: 0, background: "var(--surface-2)", zIndex: 2 }}>
                        <tr style={{ borderBottom: "1px solid var(--border-default)", color: "var(--text-tertiary)", fontSize: 10 }}>
                            <th style={{ textAlign: "left", padding: "9px 14px", fontWeight: 700 }}>DATE / TIME</th>
                            <th style={{ textAlign: "right", padding: "9px 10px", fontWeight: 700 }}>OPEN</th>
                            <th style={{ textAlign: "right", padding: "9px 10px", fontWeight: 700 }}>HIGH</th>
                            <th style={{ textAlign: "right", padding: "9px 10px", fontWeight: 700 }}>LOW</th>
                            <th style={{ textAlign: "right", padding: "9px 10px", fontWeight: 700 }}>CLOSE</th>
                            <th style={{ textAlign: "right", padding: "9px 10px", fontWeight: 700 }}>CHANGE</th>
                            <th style={{ textAlign: "right", padding: "9px 14px", fontWeight: 700 }}>VOLUME</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.slice(0, 120).map((r, idx) => {
                            const up = r.changePct >= 0;
                            return (
                                <tr key={`${r.date}-${idx}`} style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                                    <td style={{ padding: "8px 14px", color: "var(--text-primary)" }}>{r.date}</td>
                                    <td style={{ padding: "8px 10px", textAlign: "right", color: "var(--text-secondary)" }}>${r.open.toLocaleString()}</td>
                                    <td style={{ padding: "8px 10px", textAlign: "right", color: "#089981" }}>${r.high.toLocaleString()}</td>
                                    <td style={{ padding: "8px 10px", textAlign: "right", color: "#F23645" }}>${r.low.toLocaleString()}</td>
                                    <td style={{ padding: "8px 10px", textAlign: "right", fontWeight: 700, color: "var(--text-primary)" }}>${r.close.toLocaleString()}</td>
                                    <td style={{ padding: "8px 10px", textAlign: "right", fontWeight: 700, color: up ? "#089981" : "#F23645" }}>
                                        {up ? "+" : ""}{r.changePct.toFixed(2)}%
                                    </td>
                                    <td style={{ padding: "8px 14px", textAlign: "right", color: "var(--text-secondary)" }}>
                                        {formatCompact(r.volume, "")}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
