"use client";

import React, { useMemo, useState } from "react";
import { ExternalLink, Newspaper, TrendingUp, TrendingDown, Minus } from "lucide-react";
import type { StockNewsItem } from "@/lib/marketIntel";

function timeAgo(iso: string): string {
    const ms = Date.now() - new Date(iso).getTime();
    if (isNaN(ms) || ms < 60_000) return "Just now";
    const mins = Math.floor(ms / 60_000);
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
}

export function CompanyNewsPanel({
    news,
    companyName,
    compact = false,
}: {
    news: StockNewsItem[];
    companyName: string;
    compact?: boolean;
}) {
    const [filter, setFilter] = useState<"all" | "bullish" | "neutral" | "bearish">("all");

    const filtered = useMemo(() => {
        if (filter === "all") return news;
        return news.filter(n => n.sentiment === filter);
    }, [news, filter]);

    const sentimentBadge = (sent: StockNewsItem["sentiment"]) => {
        const cfg = sent === "bullish"
            ? { label: "Bullish", color: "#089981", Icon: TrendingUp }
            : sent === "bearish"
            ? { label: "Bearish", color: "#F23645", Icon: TrendingDown }
            : { label: "Neutral", color: "#94A3B8", Icon: Minus };
        const Icon = cfg.Icon;
        return (
            <span style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                fontSize: 9.5,
                fontWeight: 700,
                padding: "2px 7px",
                borderRadius: 999,
                background: `${cfg.color}1C`,
                color: cfg.color,
                border: `1px solid ${cfg.color}40`,
                textTransform: "uppercase",
                letterSpacing: "0.04em",
            }}>
                <Icon size={10} />
                {cfg.label}
            </span>
        );
    };

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {!compact && (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <Newspaper size={14} style={{ color: "var(--accent-violet)" }} />
                        <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-primary)" }}>
                            Latest News & Catalysts · {companyName}
                        </span>
                    </div>
                    <div style={{ display: "flex", gap: 4 }}>
                        {(["all", "bullish", "neutral", "bearish"] as const).map(f => {
                            const active = filter === f;
                            return (
                                <button
                                    key={f}
                                    onClick={() => setFilter(f)}
                                    style={{
                                        padding: "4px 10px",
                                        borderRadius: 999,
                                        border: active ? "1px solid var(--accent-border)" : "1px solid var(--border-default)",
                                        background: active ? "var(--accent-soft)" : "transparent",
                                        color: active ? "var(--accent-violet)" : "var(--text-secondary)",
                                        fontSize: 10,
                                        fontWeight: 600,
                                        textTransform: "capitalize",
                                        cursor: "pointer",
                                    }}
                                >
                                    {f}
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {filtered.length === 0 ? (
                <div style={{ padding: 20, textAlign: "center", fontSize: 12, color: "var(--text-tertiary)", border: "1px solid var(--border-default)", borderRadius: 10 }}>
                    No {filter} headlines found for {companyName}.
                </div>
            ) : (
                <div style={{
                    display: "grid",
                    gridTemplateColumns: compact ? "1fr" : "repeat(auto-fill, minmax(300px, 1fr))",
                    gap: 10,
                }}>
                    {filtered.slice(0, compact ? 5 : 10).map(item => (
                        <a
                            key={item.id}
                            href={item.url && item.url !== "#" ? item.url : undefined}
                            target={item.url && item.url !== "#" ? "_blank" : undefined}
                            rel="noreferrer"
                            style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 7,
                                padding: compact ? "10px 12px" : "13px 15px",
                                borderRadius: 10,
                                border: "1px solid var(--border-default)",
                                background: "var(--surface-1)",
                                textDecoration: "none",
                                transition: "border-color 0.15s ease",
                            }}
                        >
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10, color: "var(--text-tertiary)" }}>
                                    <span style={{ fontWeight: 700, color: "var(--text-secondary)" }}>{item.source}</span>
                                    <span>·</span>
                                    <span>{timeAgo(item.published_at)}</span>
                                    {item.tag && (
                                        <>
                                            <span>·</span>
                                            <span style={{ color: "var(--accent-violet)", fontWeight: 600 }}>{item.tag}</span>
                                        </>
                                    )}
                                </div>
                                {sentimentBadge(item.sentiment)}
                            </div>

                            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                                <p style={{
                                    margin: 0,
                                    fontSize: compact ? 12 : 13,
                                    fontWeight: 600,
                                    lineHeight: 1.4,
                                    color: "var(--text-primary)",
                                }}>
                                    {item.title}
                                </p>
                                {item.url && item.url !== "#" && (
                                    <ExternalLink size={12} style={{ color: "var(--text-tertiary)", flexShrink: 0, marginTop: 3 }} />
                                )}
                            </div>

                            {!compact && item.summary && (
                                <p style={{ margin: 0, fontSize: 11.5, color: "var(--text-secondary)", lineHeight: 1.45 }}>
                                    {item.summary}
                                </p>
                            )}
                        </a>
                    ))}
                </div>
            )}
        </div>
    );
}
