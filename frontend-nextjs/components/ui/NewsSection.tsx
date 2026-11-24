"use client";

import React, { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
    RefreshCw,
    AlertCircle,
    Clock,
    Globe,
    ImageOff,
    ExternalLink,
    ArrowUpRight,
    TrendingUp,
    TrendingDown,
    Minus,
} from "lucide-react";
import { apiFetch } from "@/lib/api";

// ─── Design Tokens (matches news/[id], billing, and prospects/[id]) ──────────
const T = {
    gold:         "#F5C563",
    goldMuted:    "#F5C56318",
    goldBorder:   "#F5C56335",
    goldDim:      "#B8892A",
    up:           "#5BAF85",
    upBg:         "rgba(91,175,133,0.08)",
    upBorder:     "rgba(91,175,133,0.25)",
    down:         "#F43F5E",
    downBg:       "rgba(244,63,94,0.08)",
    downBorder:   "rgba(244,63,94,0.25)",
    neutral:      "#6B7280",
    neutralBg:    "rgba(107,114,128,0.08)",
    text:         "var(--text-primary)",
    textMuted:    "var(--text-secondary)",
    textDim:      "var(--text-tertiary)",
    border:       "var(--border-default)",
    borderStrong: "var(--border-hover)",
    surface:      "var(--surface-1)",
    card:         "var(--card-bg)",
    mono:         "'DM Mono', monospace",
};

interface Article {
    id: string;
    title: string;
    url: string;
    source: string;
    summary: string;
    sentiment_score: number;
    sentiment_label: string;
    published_at: string;
    image_url?: string;
    category: string;
    should_note?: boolean;
    similarity_score?: number;
}

const SOURCE_COLORS: Record<string, string> = {
    Inc42:      T.gold,
    INC42:      T.gold,
    YourStory:  "#5BAF85",
    YOURSTORY:  "#5BAF85",
    TechCrunch: "#22D3EE",
    TECHCRUNCH: "#22D3EE",
    CNBC:       "#F43F5E",
    Reuters:    "#FB923C",
    REUTERS:    "#FB923C",
    Bloomberg:  "#A855F7",
    BLOOMBERG:  "#A855F7",
};

const FILTERS = [
    { label: "All", keywords: [] as string[] },
    { label: "Tech", keywords: ["tech", "ai", "saas", "software", "cloud", "machine learning", "google", "meta", "apple"] },
    { label: "Funding", keywords: ["funding", "raise", "seed", "series", "venture", "investment", "investor", "valuation", "unicorn"] },
    { label: "Market", keywords: ["market", "stock", "ipo", "nifty", "sensex", "trading", "economy", "gdp", "rbi"] },
    { label: "FinTech", keywords: ["fintech", "payment", "banking", "upi", "lending", "credit", "insurance", "neobank"] },
    { label: "AI", keywords: ["ai", "artificial intelligence", "machine learning", "llm", "gpt", "deeptech", "neural"] },
];

export function NewsSection({ compact = false }: { compact?: boolean }) {
    const [mounted, setMounted] = useState(false);
    const [news, setNews] = useState<Article[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [activeFilter, setActiveFilter] = useState("All");
    const [failedImages, setFailedImages] = useState<Set<string>>(new Set());

    useEffect(() => {
        setMounted(true);
    }, []);

    const fetchNews = async (bypassCache = false) => {
        if (news.length === 0 || bypassCache) setLoading(true);
        setError(false);
        try {
            const data = await apiFetch("/market/news", { bypassCache });
            if (Array.isArray(data)) {
                const mappedNews: Article[] = data.map((item: any) => {
                    const text = `${item.title} ${item.summary ?? ""}`.toLowerCase();
                    let category = "General";
                    for (const f of FILTERS.slice(1)) {
                        if (f.keywords.some(k => text.includes(k))) {
                            category = f.label;
                            break;
                        }
                    }
                    return {
                        ...item,
                        category,
                    };
                });
                setNews(mappedNews);
            }
        } catch (e) {
            console.error("Failed to fetch news from backend:", e);
            setError(true);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchNews();
    }, []);

    const filtered = useMemo(() => {
        if (activeFilter === "All") return news;
        return news.filter(n => {
            const text = (n.title + " " + (n.summary || "")).toLowerCase();
            const filterDef = FILTERS.find(f => f.label === activeFilter);
            return filterDef?.keywords.some(k => text.includes(k));
        });
    }, [news, activeFilter]);

    const filterCounts = useMemo(() => {
        const counts: Record<string, number> = { All: news.length };
        for (const f of FILTERS.slice(1)) {
            counts[f.label] = news.filter(n => {
                const text = (n.title + " " + (n.summary || "")).toLowerCase();
                return f.keywords.some(k => text.includes(k));
            }).length;
        }
        return counts;
    }, [news]);

    if (!mounted) return null;

    const timeAgo = (dateStr: string) => {
        try {
            const diff = Date.now() - new Date(dateStr).getTime();
            const mins = Math.floor(diff / 60000);
            if (mins < 60) return `${Math.max(1, mins)}m ago`;
            const hrs = Math.floor(mins / 60);
            if (hrs < 24) return `${hrs}h ago`;
            return `${Math.floor(hrs / 24)}d ago`;
        } catch {
            return "";
        }
    };

    const borderLine   = `1px solid ${T.border}`;
    const borderStrong = `1px solid ${T.borderStrong}`;

    /* ── Compact list view (for dashboard widget / sidebar) ── */
    if (compact) {
        return (
            <div style={{ display: "flex", flexDirection: "column", height: "100%", background: T.card, border: borderLine, borderRadius: 0 }}>
                {/* Header */}
                <div style={{ padding: "14px 18px", borderBottom: borderLine, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <Globe size={13} style={{ color: T.gold }} />
                        <span style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: T.text }}>
                            Ecosystem Feed
                        </span>
                        <span style={{ fontFamily: T.mono, fontSize: 8, padding: "1px 6px", background: T.goldMuted, color: T.gold, border: `1px solid ${T.goldBorder}` }}>
                            {filtered.length}
                        </span>
                    </div>
                    <button
                        onClick={() => fetchNews(true)}
                        disabled={loading}
                        style={{ background: "transparent", border: "none", cursor: "pointer", color: T.textMuted, padding: 4 }}
                    >
                        <RefreshCw size={12} className={loading ? "animate-spin" : ""} style={{ color: T.gold }} />
                    </button>
                </div>

                {/* List */}
                <div style={{ flex: 1, overflowY: "auto" }}>
                    {loading && news.length === 0 ? (
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 120 }}>
                            <RefreshCw className="animate-spin" size={16} style={{ color: T.gold }} />
                        </div>
                    ) : filtered.length === 0 ? (
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 120, fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase" }}>
                            No items found
                        </div>
                    ) : (
                        filtered.slice(0, 15).map((item, i) => {
                            const sourceColor = SOURCE_COLORS[item.source] || T.gold;
                            return (
                                <a
                                    key={item.id + i}
                                    href={`/news/${item.id}`}
                                    style={{
                                        display: "flex", alignItems: "flex-start", gap: 10,
                                        padding: "12px 18px", textDecoration: "none",
                                        borderBottom: borderLine, transition: "background 0.15s",
                                    }}
                                    onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = T.surface; }}
                                    onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "transparent"; }}
                                >
                                    <span style={{ width: 6, height: 6, borderRadius: "50%", background: sourceColor, marginTop: 5, flexShrink: 0 }} />
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <p style={{ fontSize: 12, fontWeight: 600, lineHeight: 1.4, color: T.text, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                            {item.title}
                                        </p>
                                        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4, fontFamily: T.mono, fontSize: 8 }}>
                                            <span style={{ color: sourceColor, fontWeight: 700, textTransform: "uppercase" }}>{item.source}</span>
                                            <span style={{ color: T.textDim }}>·</span>
                                            <span style={{ color: T.textDim }}>{timeAgo(item.published_at)}</span>
                                        </div>
                                    </div>
                                </a>
                            );
                        })
                    )}
                </div>
            </div>
        );
    }

    /* ── Full Formal Feed Grid View ── */
    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>

            {/* ── Top Filter Bar & Actions ── */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, borderBottom: borderLine, paddingBottom: 16 }}>
                
                {/* Filter Pills */}
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    {FILTERS.map(f => {
                        const active = activeFilter === f.label;
                        const count = filterCounts[f.label] ?? 0;

                        return (
                            <button
                                key={f.label}
                                onClick={() => setActiveFilter(f.label)}
                                style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 6,
                                    padding: "6px 14px",
                                    fontFamily: T.mono,
                                    fontSize: 9,
                                    fontWeight: 600,
                                    letterSpacing: "0.12em",
                                    textTransform: "uppercase",
                                    cursor: "pointer",
                                    borderRadius: 0,
                                    transition: "all 0.15s",
                                    ...(active
                                        ? {
                                            background: T.gold,
                                            border: `1px solid ${T.gold}`,
                                            color: "#000",
                                        }
                                        : {
                                            background: T.card,
                                            border: borderLine,
                                            color: T.textMuted,
                                        }),
                                }}
                                onMouseEnter={e => {
                                    if (!active) {
                                        (e.currentTarget as HTMLElement).style.borderColor = T.borderStrong;
                                        (e.currentTarget as HTMLElement).style.color = T.text;
                                    }
                                }}
                                onMouseLeave={e => {
                                    if (!active) {
                                        (e.currentTarget as HTMLElement).style.borderColor = T.border;
                                        (e.currentTarget as HTMLElement).style.color = T.textMuted;
                                    }
                                }}
                            >
                                <span>{f.label}</span>
                                <span style={{
                                    fontSize: 8,
                                    padding: "1px 5px",
                                    background: active ? "rgba(0,0,0,0.2)" : T.surface,
                                    color: active ? "#000" : T.textDim,
                                    border: active ? "none" : borderLine,
                                }}>
                                    {count}
                                </span>
                            </button>
                        );
                    })}
                </div>

                {/* Right: Refresh action button */}
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.1em" }}>
                        Showing {filtered.length} of {news.length} Signals
                    </span>

                    <button
                        onClick={() => fetchNews(true)}
                        disabled={loading}
                        style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            padding: "6px 14px",
                            background: "transparent",
                            border: borderLine,
                            color: T.textMuted,
                            fontFamily: T.mono,
                            fontSize: 9,
                            fontWeight: 600,
                            letterSpacing: "0.12em",
                            textTransform: "uppercase",
                            cursor: "pointer",
                            borderRadius: 0,
                        }}
                        onMouseEnter={e => {
                            (e.currentTarget as HTMLElement).style.borderColor = T.borderStrong;
                            (e.currentTarget as HTMLElement).style.color = T.text;
                        }}
                        onMouseLeave={e => {
                            (e.currentTarget as HTMLElement).style.borderColor = T.border;
                            (e.currentTarget as HTMLElement).style.color = T.textMuted;
                        }}
                    >
                        <RefreshCw size={11} className={loading ? "animate-spin" : ""} style={{ color: loading ? T.gold : T.textMuted }} />
                        <span>{loading ? "Scanning…" : "Sync Feeds"}</span>
                    </button>
                </div>
            </div>

            {/* ── Content Grid ── */}
            <div>
                {loading && news.length === 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 320, gap: 12 }}>
                        <RefreshCw className="animate-spin" size={22} style={{ color: T.textDim }} />
                        <span style={{ fontFamily: T.mono, fontSize: 9, letterSpacing: "0.14em", textTransform: "uppercase", color: T.textDim }}>
                            Scanning Institutional Startup Feeds…
                        </span>
                    </div>
                ) : error ? (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 320, gap: 12, textAlign: "center" }}>
                        <AlertCircle size={26} style={{ color: "#F43F5E" }} strokeWidth={1.5} />
                        <h3 style={{ fontSize: 14, fontWeight: 600, color: T.text, margin: 0 }}>Connection Disrupted</h3>
                        <p style={{ fontSize: 11, color: T.textMuted, maxWidth: 380, margin: 0 }}>
                            Could not connect to news syndicated market scanner.
                        </p>
                        <button
                            onClick={() => fetchNews(true)}
                            style={{
                                marginTop: 6,
                                padding: "7px 16px",
                                background: "transparent",
                                border: borderLine,
                                color: T.text,
                                fontFamily: T.mono,
                                fontSize: 9,
                                fontWeight: 600,
                                letterSpacing: "0.12em",
                                textTransform: "uppercase",
                                cursor: "pointer",
                                borderRadius: 0,
                            }}
                        >
                            Retry Scanner Link
                        </button>
                    </div>
                ) : filtered.length === 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 320, gap: 8, textAlign: "center" }}>
                        <Globe size={26} style={{ color: T.textDim }} />
                        <span style={{ fontFamily: T.mono, fontSize: 10, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.14em" }}>
                            No signals matched filter: {activeFilter}
                        </span>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3" style={{ gap: 24 }}>
                        {filtered.map((item, i) => {
                            const sourceColor = SOURCE_COLORS[item.source] || T.gold;
                            const imageUrl = item.image_url;
                            const hasImage = imageUrl && !failedImages.has(imageUrl);

                            const sentiment = (item.sentiment_label || "neutral").toLowerCase();
                            const isPositive = sentiment === "positive" || sentiment === "bullish";
                            const isNegative = sentiment === "negative" || sentiment === "bearish";
                            const sentimentColor = isPositive ? T.up : isNegative ? T.down : T.neutral;
                            const SentimentIcon = isPositive ? TrendingUp : isNegative ? TrendingDown : Minus;

                            return (
                                <motion.a
                                    key={item.id + i}
                                    href={`/news/${item.id}`}
                                    initial={{ opacity: 0, y: 6 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ delay: Math.min(0.2, i * 0.02), duration: 0.2 }}
                                    style={{
                                        display: "flex",
                                        flexDirection: "column",
                                        justifyContent: "space-between",
                                        border: borderLine,
                                        background: T.card,
                                        textDecoration: "none",
                                        position: "relative",
                                        overflow: "hidden",
                                        transition: "all 0.15s",
                                    }}
                                    onMouseEnter={e => {
                                        (e.currentTarget as HTMLElement).style.borderColor = T.borderStrong;
                                        (e.currentTarget as HTMLElement).style.boxShadow = `0 4px 16px rgba(0,0,0,0.1)`;
                                    }}
                                    onMouseLeave={e => {
                                        (e.currentTarget as HTMLElement).style.borderColor = T.border;
                                        (e.currentTarget as HTMLElement).style.boxShadow = "none";
                                    }}
                                >
                                    <div>
                                        {/* Image Box */}
                                        <div
                                            style={{
                                                height: 160,
                                                background: T.surface,
                                                borderBottom: borderLine,
                                                position: "relative",
                                                overflow: "hidden",
                                            }}
                                        >
                                            {hasImage ? (
                                                <img
                                                    src={imageUrl}
                                                    alt=""
                                                    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                                                    onError={() => setFailedImages(prev => new Set(prev).add(imageUrl!))}
                                                />
                                            ) : (
                                                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: T.textDim }}>
                                                    <ImageOff size={22} />
                                                </div>
                                            )}

                                            {/* Source Badge Watermark Overlay */}
                                            <div
                                                style={{
                                                    position: "absolute",
                                                    bottom: 0,
                                                    left: 0,
                                                    right: 0,
                                                    background: "linear-gradient(to top, rgba(0,0,0,0.85) 0%, transparent 100%)",
                                                    padding: "8px 12px",
                                                    display: "flex",
                                                    justifyContent: "space-between",
                                                    alignItems: "center",
                                                }}
                                            >
                                                <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 700, color: sourceColor, textTransform: "uppercase", letterSpacing: "0.1em" }}>
                                                    {item.source}
                                                </span>
                                                <span style={{ fontFamily: T.mono, fontSize: 8, color: "#fff", opacity: 0.7 }}>
                                                    {timeAgo(item.published_at)}
                                                </span>
                                            </div>

                                            {/* Note It Indicator if applicable */}
                                            {item.should_note && (
                                                <span
                                                    style={{
                                                        position: "absolute",
                                                        top: 8,
                                                        left: 8,
                                                        fontFamily: T.mono,
                                                        fontSize: 7,
                                                        fontWeight: 700,
                                                        textTransform: "uppercase",
                                                        letterSpacing: "0.1em",
                                                        background: T.gold,
                                                        color: "#000",
                                                        padding: "2px 6px",
                                                    }}
                                                >
                                                    Priority Signal
                                                </span>
                                            )}
                                        </div>

                                        {/* Card Body */}
                                        <div style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 10 }}>
                                            
                                            {/* Meta Row: Sentiment & Category */}
                                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontFamily: T.mono, fontSize: 8 }}>
                                                <span style={{ display: "flex", alignItems: "center", gap: 4, color: sentimentColor, textTransform: "uppercase", fontWeight: 600 }}>
                                                    <SentimentIcon size={11} />
                                                    {item.sentiment_label || "Neutral"}
                                                </span>

                                                {item.category && item.category !== "Other" && (
                                                    <span style={{ color: T.textDim, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                                                        {item.category}
                                                    </span>
                                                )}
                                            </div>

                                            {/* Article Title */}
                                            <h2
                                                style={{
                                                    fontSize: 14,
                                                    fontWeight: 700,
                                                    lineHeight: 1.4,
                                                    color: T.text,
                                                    margin: 0,
                                                    letterSpacing: "-0.01em",
                                                    display: "-webkit-box",
                                                    WebkitLineClamp: 2,
                                                    WebkitBoxOrient: "vertical",
                                                    overflow: "hidden",
                                                }}
                                            >
                                                {item.title}
                                            </h2>

                                            {/* Article Summary snippet */}
                                            {item.summary && (
                                                <p
                                                    style={{
                                                        fontSize: 11,
                                                        color: T.textMuted,
                                                        lineHeight: 1.6,
                                                        margin: 0,
                                                        display: "-webkit-box",
                                                        WebkitLineClamp: 2,
                                                        WebkitBoxOrient: "vertical",
                                                        overflow: "hidden",
                                                    }}
                                                >
                                                    {item.summary}
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    {/* Card Footer Bar */}
                                    <div
                                        style={{
                                            borderTop: borderLine,
                                            padding: "10px 20px",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "space-between",
                                            background: T.surface,
                                        }}
                                    >
                                        <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>
                                            Analysis Ready
                                        </span>

                                        <span
                                            style={{
                                                display: "flex",
                                                alignItems: "center",
                                                gap: 4,
                                                fontFamily: T.mono,
                                                fontSize: 8,
                                                fontWeight: 600,
                                                color: T.goldDim,
                                                textTransform: "uppercase",
                                                letterSpacing: "0.08em",
                                            }}
                                        >
                                            Read Briefing <ArrowUpRight size={10} />
                                        </span>
                                    </div>
                                </motion.a>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
