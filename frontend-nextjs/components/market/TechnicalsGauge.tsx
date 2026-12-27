"use client";

import React from "react";
import { Sparkles, CheckCircle2, AlertTriangle, Shield, Target } from "lucide-react";
import type { AIRecommendation, SignalCount } from "@/lib/marketIntel";

function ratingFromCounts(c: SignalCount): { label: string; color: string; score: number } {
    const total = Math.max(1, c.buy + c.neutral + c.sell);
    const score = (c.buy - c.sell) / total;
    if (score >= 0.42) return { label: "Strong buy", color: "#089981", score };
    if (score >= 0.14) return { label: "Buy", color: "#22C55E", score };
    if (score <= -0.42) return { label: "Strong sell", color: "#F23645", score };
    if (score <= -0.14) return { label: "Sell", color: "#F97316", score };
    return { label: "Neutral", color: "#94A3B8", score };
}

function SpeedometerGauge({
    title,
    counts,
    large = false,
}: {
    title: string;
    counts: SignalCount;
    large?: boolean;
}) {
    const { label, color, score } = ratingFromCounts(counts);
    const w = large ? 220 : 168;
    const h = large ? 132 : 104;
    const cx = w / 2;
    const cy = h - 18;
    const r = large ? 82 : 62;

    // Angle goes from -90 deg (left, Strong Sell) to +90 deg (right, Strong Buy)
    const angleDeg = score * 82;
    const angleRad = ((angleDeg - 90) * Math.PI) / 180;
    const nx = cx + Math.cos(angleRad) * (r - 12);
    const ny = cy + Math.sin(angleRad) * (r - 12);

    const segColors = ["#F23645", "#F97316", "#64748B", "#22C55E", "#089981"];
    const arcPath = (startDeg: number, endDeg: number) => {
        const sr = ((startDeg - 90) * Math.PI) / 180;
        const er = ((endDeg - 90) * Math.PI) / 180;
        const sx = cx + Math.cos(sr) * r;
        const sy = cy + Math.sin(sr) * r;
        const ex = cx + Math.cos(er) * r;
        const ey = cy + Math.sin(er) * r;
        return `M ${sx} ${sy} A ${r} ${r} 0 0 1 ${ex} ${ey}`;
    };

    return (
        <div style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            padding: large ? "14px 12px" : "12px 8px",
            borderRadius: 12,
            border: "1px solid var(--border-default)",
            background: "var(--surface-1)",
        }}>
            <span style={{
                fontSize: 11,
                fontWeight: 700,
                color: "var(--text-secondary)",
                letterSpacing: "0.04em",
                marginBottom: 4,
            }}>
                {title}
            </span>
            <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ overflow: "visible" }}>
                {segColors.map((col, idx) => {
                    const s = -90 + idx * 36 + 1.5;
                    const e = -90 + (idx + 1) * 36 - 1.5;
                    return (
                        <path
                            key={idx}
                            d={arcPath(s, e)}
                            fill="none"
                            stroke={col}
                            strokeWidth={large ? 10 : 8}
                            strokeLinecap="butt"
                            opacity={0.85}
                        />
                    );
                })}
                {/* Needle */}
                <line
                    x1={cx}
                    y1={cy}
                    x2={nx}
                    y2={ny}
                    stroke="var(--text-primary)"
                    strokeWidth={large ? 3 : 2.5}
                    strokeLinecap="round"
                />
                <circle cx={cx} cy={cy} r={large ? 6 : 4.5} fill="var(--text-primary)" />
            </svg>
            <span style={{
                fontSize: large ? 17 : 13,
                fontWeight: 800,
                color,
                marginTop: -6,
                letterSpacing: "-0.01em",
            }}>
                {label}
            </span>
            <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: 10,
                marginTop: 10,
                width: "100%",
                maxWidth: 180,
                textAlign: "center",
                fontFamily: "'JetBrains Mono', 'DM Mono', monospace",
            }}>
                <div>
                    <div style={{ fontSize: 10, color: "var(--text-tertiary)" }}>Sell</div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#F23645" }}>{counts.sell}</div>
                </div>
                <div>
                    <div style={{ fontSize: 10, color: "var(--text-tertiary)" }}>Neutral</div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)" }}>{counts.neutral}</div>
                </div>
                <div>
                    <div style={{ fontSize: 10, color: "var(--text-tertiary)" }}>Buy</div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#089981" }}>{counts.buy}</div>
                </div>
            </div>
        </div>
    );
}

export function CompactGaugeCard({
    rec,
    price,
}: {
    rec: AIRecommendation;
    price: number;
}) {
    const isBuy = rec.rating.includes("BUY");
    const isSell = rec.rating.includes("SELL");
    const badgeColor = isBuy ? "#089981" : isSell ? "#F23645" : "#94A3B8";
    const span = Math.max(0.01, rec.target_high - rec.target_low);
    const curPos = Math.max(0, Math.min(100, ((price - rec.target_low) / span) * 100));
    const avgPos = Math.max(0, Math.min(100, ((rec.target_avg - rec.target_low) / span) * 100));

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, color: "var(--accent-violet)", letterSpacing: "0.06em", textTransform: "uppercase" }}>
                    <Sparkles size={13} />
                    AI Recommendation
                </span>
                <span style={{
                    fontSize: 10,
                    fontWeight: 700,
                    fontFamily: "monospace",
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: `${badgeColor}20`,
                    color: badgeColor,
                    border: `1px solid ${badgeColor}45`,
                }}>
                    {rec.confidence}% CONF
                </span>
            </div>

            <SpeedometerGauge title="Technicals Summary" counts={rec.counts.summary} large />

            <p style={{ fontSize: 12, lineHeight: 1.5, color: "var(--text-secondary)", margin: 0 }}>
                {rec.summary_text}
            </p>

            {/* Target Price Range */}
            <div style={{ padding: 12, borderRadius: 10, border: "1px solid var(--border-default)", background: "var(--surface-1)" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 10, fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase" }}>
                        <Target size={11} /> AI 12M Price Target
                    </span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: rec.upside_pct >= 0 ? "#089981" : "#F23645", fontFamily: "monospace" }}>
                        {rec.upside_pct >= 0 ? "+" : ""}{rec.upside_pct}%
                    </span>
                </div>
                <div style={{ position: "relative", height: 6, borderRadius: 999, background: "var(--border-default)", margin: "10px 0 8px" }}>
                    <div style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, borderRadius: 999, background: "linear-gradient(90deg, #F2364544, #94A3B844, #08998166)" }} />
                    <div title={`Target Avg: $${rec.target_avg}`} style={{ position: "absolute", left: `${avgPos}%`, top: -4, width: 3, height: 14, borderRadius: 2, background: "#089981", transform: "translateX(-50%)" }} />
                    <div title={`Current: $${price.toFixed(2)}`} style={{ position: "absolute", left: `${curPos}%`, top: -3, width: 12, height: 12, borderRadius: "50%", background: "var(--text-primary)", border: "2px solid var(--card-bg)", transform: "translateX(-50%)" }} />
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "monospace", fontSize: 10, color: "var(--text-secondary)" }}>
                    <span>Low ${rec.target_low.toLocaleString()}</span>
                    <strong style={{ color: "var(--text-primary)" }}>Avg ${rec.target_avg.toLocaleString()}</strong>
                    <span>High ${rec.target_high.toLocaleString()}</span>
                </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <div style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid var(--border-default)", background: "var(--surface-1)" }}>
                    <div style={{ fontSize: 9, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.08em" }}>Risk Level</div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: rec.risk_level === "High" ? "#F23645" : rec.risk_level === "Low" ? "#089981" : "#F59E0B", marginTop: 2 }}>
                        {rec.risk_level}
                    </div>
                </div>
                <div style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid var(--border-default)", background: "var(--surface-1)" }}>
                    <div style={{ fontSize: 9, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.08em" }}>Horizon</div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-primary)", marginTop: 2 }}>{rec.horizon}</div>
                </div>
            </div>

            <div style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid var(--accent-border)", background: "var(--accent-soft)", display: "flex", gap: 8, alignItems: "flex-start" }}>
                <Shield size={14} style={{ color: "var(--accent-violet)", flexShrink: 0, marginTop: 2 }} />
                <p style={{ fontSize: 11, color: "var(--text-primary)", margin: 0, lineHeight: 1.45 }}>
                    <b>Treasury Note:</b> {rec.treasury_note}
                </p>
            </div>
        </div>
    );
}

export function FullTechnicalsPanel({
    rec,
    price,
}: {
    rec: AIRecommendation;
    price: number;
}) {
    const actionColor = (a: string) => a === "BUY" ? "#089981" : a === "SELL" ? "#F23645" : "var(--text-tertiary)";

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {/* Iconic 3-Gauge Row */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 14 }}>
                <SpeedometerGauge title="Oscillators" counts={rec.counts.oscillators} />
                <SpeedometerGauge title="Summary (AI Consensus)" counts={rec.counts.summary} large />
                <SpeedometerGauge title="Moving Averages" counts={rec.counts.moving_averages} />
            </div>

            {/* Bull vs Bear Thesis */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14 }}>
                <div style={{ padding: 14, borderRadius: 12, border: "1px solid rgba(8,153,129,0.28)", background: "rgba(8,153,129,0.06)" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, color: "#089981", marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                        <CheckCircle2 size={14} /> AI Bull Case
                    </div>
                    <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
                        {rec.bull_case.map((b, i) => (
                            <li key={i} style={{ fontSize: 12, color: "var(--text-primary)", lineHeight: 1.45 }}>{b}</li>
                        ))}
                    </ul>
                </div>
                <div style={{ padding: 14, borderRadius: 12, border: "1px solid rgba(242,54,69,0.28)", background: "rgba(242,54,69,0.06)" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, color: "#F23645", marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                        <AlertTriangle size={14} /> Key Risks / Bear Case
                    </div>
                    <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
                        {rec.bear_case.map((b, i) => (
                            <li key={i} style={{ fontSize: 12, color: "var(--text-primary)", lineHeight: 1.45 }}>{b}</li>
                        ))}
                    </ul>
                </div>
            </div>

            {/* Key Pivot Levels Strip */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: 8 }}>
                {[
                    { label: "Support S2", val: rec.levels.s2, col: "#089981" },
                    { label: "Support S1", val: rec.levels.s1, col: "#22C55E" },
                    { label: "Pivot", val: rec.levels.pivot, col: "#EAB308" },
                    { label: "Resist R1", val: rec.levels.r1, col: "#F97316" },
                    { label: "Resist R2", val: rec.levels.r2, col: "#F23645" },
                ].map(lv => (
                    <div key={lv.label} style={{ padding: "10px 8px", borderRadius: 10, border: "1px solid var(--border-default)", background: "var(--surface-1)", textAlign: "center" }}>
                        <div style={{ fontSize: 9.5, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.06em" }}>{lv.label}</div>
                        <div style={{ fontSize: 12, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", color: lv.col, marginTop: 3 }}>
                            ${lv.val.toLocaleString()}
                        </div>
                    </div>
                ))}
            </div>

            {/* Two Tables: Oscillators & Moving Averages */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
                {[
                    { title: "Oscillators", rows: rec.oscillators },
                    { title: "Moving Averages", rows: rec.moving_averages },
                ].map(tbl => (
                    <div key={tbl.title} style={{ border: "1px solid var(--border-default)", borderRadius: 12, overflow: "hidden", background: "var(--surface-1)" }}>
                        <div style={{ padding: "10px 14px", borderBottom: "1px solid var(--border-default)", fontSize: 11, fontWeight: 700, color: "var(--text-primary)" }}>
                            {tbl.title}
                        </div>
                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}>
                            <thead>
                                <tr style={{ borderBottom: "1px solid var(--border-default)", color: "var(--text-tertiary)", fontSize: 10 }}>
                                    <th style={{ textAlign: "left", padding: "7px 14px", fontWeight: 600 }}>Name</th>
                                    <th style={{ textAlign: "right", padding: "7px 10px", fontWeight: 600 }}>Value</th>
                                    <th style={{ textAlign: "right", padding: "7px 14px", fontWeight: 600 }}>Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {tbl.rows.map(row => (
                                    <tr key={row.name} style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                                        <td style={{ padding: "8px 14px", color: "var(--text-primary)" }}>{row.name}</td>
                                        <td style={{ padding: "8px 10px", textAlign: "right", fontFamily: "monospace", color: "var(--text-secondary)" }}>{row.value}</td>
                                        <td style={{ padding: "8px 14px", textAlign: "right", fontWeight: 700, fontFamily: "monospace", color: actionColor(row.action) }}>
                                            {row.action}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ))}
            </div>
        </div>
    );
}
