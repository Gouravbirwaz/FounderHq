"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
    RefreshCw,
    AlertCircle,
    Globe,
    ImageOff,
    ArrowUpRight,
    TrendingUp,
    TrendingDown,
    Minus,
    MessageSquare,
    Cpu,
    Sparkles,
    Check,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { APP_THEME } from "@/lib/theme";

const T = {
    gold:         APP_THEME.accent,
    goldMuted:    APP_THEME.accentSoft,
    goldBorder:   APP_THEME.accentBorder,
    goldDim:      APP_THEME.textMuted,
    up:           APP_THEME.up,
    upBg:         APP_THEME.upBg,
    upBorder:     APP_THEME.upBorder,
    down:         APP_THEME.down,
    downBg:       APP_THEME.downBg,
    downBorder:   APP_THEME.downBorder,
    neutral:      APP_THEME.neutral,
    text:         APP_THEME.text,
    textMuted:    APP_THEME.textMuted,
    textDim:      APP_THEME.textDim,
    border:       APP_THEME.border,
    borderStrong: APP_THEME.borderStrong,
    surface:      APP_THEME.surface,
    card:         APP_THEME.card,
    mono:         APP_THEME.mono,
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
    category?: string;
    signal_category?: string;
    impact_reason?: string;
    founder_takeaway?: string;
    matched_tags?: string[];
    should_note?: boolean;
    similarity_score?: number;
}

interface DailyBriefCard {
    slot: string;
    article_id?: string | null;
    route?: string | null;
    headline: string;
    takeaway: string;
    tag: string;
}

interface DailyBrief {
    role: string;
    signals_tracked: number;
    priority_matches: number;
    active_rounds_count: number;
    cards: DailyBriefCard[];
}

const SOURCE_COLORS: Record<string, string> = {
    Inc42: T.gold,
    INC42: T.gold,
    YourStory: "#10B981",
    YOURSTORY: "#10B981",
    Entrackr: "#38BDF8",
    ENTRACKR: "#38BDF8",
    TechCrunch: "#22D3EE",
    TECHCRUNCH: "#22D3EE",
    CNBC: "#F43F5E",
    Reuters: "#FB923C",
    Bloomberg: "#A855F7",
};

const FILTERS = [
    { label: "All", key: "All" },
    { label: "Priority", key: "Priority" },
    { label: "Fundraise", key: "Fundraise" },
    { label: "Policy", key: "Policy" },
    { label: "FinTech", key: "FinTech" },
    { label: "AI & Tech", key: "AI & Tech" },
    { label: "Markets", key: "Markets" },
];

export function NewsSection({ compact = false }: { compact?: boolean }) {
    const router = useRouter();
    const [mounted, setMounted] = useState(false);
    const [news, setNews] = useState<Article[]>([]);
    const [brief, setBrief] = useState<DailyBrief | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [activeFilter, setActiveFilter] = useState("All");
    const [failedImages, setFailedImages] = useState<Set<string>>(new Set());
    const [sharedIds, setSharedIds] = useState<Set<string>>(new Set());
    const [sharingId, setSharingId] = useState<string | null>(null);

    useEffect(() => {
        setMounted(true);
    }, []);

    const fetchNews = async (bypassCache = false) => {
        if (news.length === 0 || bypassCache) setLoading(true);
        setError(false);
        try {
            const endpoint = bypassCache ? "/market/news?refresh=true" : "/market/news";
            const [newsRes, briefRes] = await Promise.all([
                apiFetch(endpoint, { bypassCache }),
                !compact ? apiFetch("/market/daily-brief", { bypassCache }).catch(() => null) : Promise.resolve(null),
            ]);
            if (Array.isArray(newsRes)) {
                setNews(newsRes);
            }
            if (briefRes && Array.isArray(briefRes.cards)) {
                setBrief(briefRes);
            }
        } catch (e) {
            console.error("Failed to fetch news:", e);
            setError(true);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchNews();
    }, []);

    const handleDiscuss = async (e: React.MouseEvent, item: Article) => {
        e.stopPropagation();
        if (sharingId === item.id || sharedIds.has(item.id)) return;
        setSharingId(item.id);
        try {
            await apiFetch(`/market/news/${item.id}/discuss`, { method: "POST" });
            setSharedIds(prev => new Set(prev).add(item.id));
        } catch (err) {
            console.error("Share to community failed:", err);
        } finally {
            setSharingId(null);
        }
    };

    const filtered = useMemo(() => {
        if (activeFilter === "All") return news;
        if (activeFilter === "Priority") return news.filter(n => n.should_note);
        return news.filter(n => {
            const cat = (n.signal_category || n.category || "").toLowerCase();
            if (cat === activeFilter.toLowerCase()) return true;
            const text = `${n.title} ${n.summary || ""}`.toLowerCase();
            return text.includes(activeFilter.toLowerCase());
        });
    }, [news, activeFilter]);

    const filterCounts = useMemo(() => {
        const counts: Record<string, number> = {
            All: news.length,
            Priority: news.filter(n => n.should_note).length,
        };
        for (const f of FILTERS.slice(2)) {
            counts[f.label] = news.filter(n => {
                const cat = (n.signal_category || n.category || "").toLowerCase();
                if (cat === f.label.toLowerCase()) return true;
                return `${n.title} ${n.summary || ""}`.toLowerCase().includes(f.label.toLowerCase());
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

    const borderLine = `1px solid ${T.border}`;
    const borderStrong = `1px solid ${T.borderStrong}`;

    /* ── Compact dashboard sidebar mode ── */
    if (compact) {
        return (
            <div style={{ display: "flex", flexDirection: "column", height: "100%", background: T.card, border: borderLine, borderRadius: 12 }}>
                <div style={{ padding: "14px 18px", borderBottom: borderLine, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <Globe size={13} style={{ color: T.gold }} />
                        <span style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: T.text }}>
                            Intel Signals
                        </span>
                        <span style={{ fontFamily: T.mono, fontSize: 8, padding: "1px 6px", background: T.goldMuted, color: T.gold, border: `1px solid ${T.goldBorder}`, borderRadius: 8 }}>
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

                <div style={{ flex: 1, overflowY: "auto" }}>
                    {loading && news.length === 0 ? (
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 120 }}>
                            <RefreshCw className="animate-spin" size={16} style={{ color: T.gold }} />
                        </div>
                    ) : filtered.length === 0 ? (
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 120, fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase" }}>
                            No signals found
                        </div>
                    ) : (
                        filtered.slice(0, 12).map((item, i) => {
                            const sourceColor = SOURCE_COLORS[item.source] || T.gold;
                            return (
                                <a
                                    key={item.id + i}
                                    href={`/news/${item.id}`}
                                    style={{
                                        display: "flex",
                                        alignItems: "flex-start",
                                        gap: 10,
                                        padding: "12px 18px",
                                        textDecoration: "none",
                                        borderBottom: borderLine,
                                    }}
                                >
                                    <span style={{ width: 6, height: 6, borderRadius: "50%", background: sourceColor, marginTop: 5, flexShrink: 0 }} />
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <p style={{ fontSize: 12, fontWeight: 600, lineHeight: 1.4, color: T.text, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                            {item.title}
                                        </p>
                                        {item.impact_reason && (
                                            <p style={{ fontSize: 10, color: T.goldDim, margin: "3px 0 0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                                {item.impact_reason}
                                            </p>
                                        )}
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

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            {/* ── 3-Card Daily Executive Brief ── */}
            {brief && brief.cards && brief.cards.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <Sparkles size={13} style={{ color: T.gold }} />
                            <span style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: T.text }}>
                                Daily Executive Brief · {brief.role.toUpperCase()}
                            </span>
                        </div>
                        <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.1em" }}>
                            {brief.priority_matches} Matched to Your Profile · {brief.active_rounds_count} Active Rounds
                        </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3" style={{ gap: 14 }}>
                        {brief.cards.map((c, idx) => (
                            <div
                                key={idx}
                                onClick={() => {
                                    if (c.article_id) router.push(`/news/${c.article_id}`);
                                    else if (c.route) router.push(c.route);
                                }}
                                style={{
                                    border: `1px solid ${idx === 2 ? T.goldBorder : T.border}`, borderRadius: 12,
                                    background: T.card,
                                    padding: "16px 18px",
                                    cursor: "pointer",
                                    display: "flex",
                                    flexDirection: "column",
                                    justifyContent: "space-between",
                                    gap: 10,
                                }}
                            >
                                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                    <span style={{ fontFamily: T.mono, fontSize: 8, color: T.gold, fontWeight: 700, letterSpacing: "0.12em" }}>
                                        {c.slot}
                                    </span>
                                    <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, border: borderLine, borderRadius: 8, padding: "1px 6px" }}>
                                        {c.tag}
                                    </span>
                                </div>
                                <p style={{ fontSize: 13, fontWeight: 700, color: T.text, margin: 0, lineHeight: 1.4 }}>
                                    {c.headline}
                                </p>
                                <p style={{ fontSize: 11, color: T.textMuted, margin: 0, lineHeight: 1.5 }}>
                                    {c.takeaway}
                                </p>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* ── Filter Bar & Sync Button ── */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, borderBottom: borderLine, paddingBottom: 16 }}>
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
                                    ...(active
                                        ? { background: T.gold, border: `1px solid ${T.gold}`, borderRadius: 12, color: "#000" }
                                        : { background: T.card, border: borderLine, borderRadius: 12, color: T.textMuted }),
                                }}
                            >
                                <span>{f.label}</span>
                                <span
                                    style={{
                                        fontSize: 8,
                                        padding: "1px 5px",
                                        background: active ? "rgba(0,0,0,0.2)" : T.surface,
                                        color: active ? "#000" : T.textDim,
                                    }}
                                >
                                    {count}
                                </span>
                            </button>
                        );
                    })}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.1em" }}>
                        {filtered.length} of {news.length} Signals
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
                            border: borderLine, borderRadius: 12,
                            color: T.textMuted,
                            fontFamily: T.mono,
                            fontSize: 9,
                            fontWeight: 600,
                            letterSpacing: "0.12em",
                            textTransform: "uppercase",
                            cursor: "pointer",
                        }}
                    >
                        <RefreshCw size={11} className={loading ? "animate-spin" : ""} style={{ color: loading ? T.gold : T.textMuted }} />
                        <span>{loading ? "Syncing…" : "Sync Live Feeds"}</span>
                    </button>
                </div>
            </div>

            {/* ── Cards Grid ── */}
            <div>
                {loading && news.length === 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 320, gap: 12 }}>
                        <RefreshCw className="animate-spin" size={22} style={{ color: T.textDim }} />
                        <span style={{ fontFamily: T.mono, fontSize: 9, letterSpacing: "0.14em", textTransform: "uppercase", color: T.textDim }}>
                            Scanning Startup & Policy Feeds…
                        </span>
                    </div>
                ) : error ? (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 320, gap: 12, textAlign: "center" }}>
                        <AlertCircle size={26} style={{ color: "#F43F5E" }} strokeWidth={1.5} />
                        <h3 style={{ fontSize: 14, fontWeight: 600, color: T.text, margin: 0 }}>Connection Disrupted</h3>
                        <button
                            onClick={() => fetchNews(true)}
                            style={{ padding: "7px 16px", background: "transparent", border: borderLine, borderRadius: 12, color: T.text, fontFamily: T.mono, fontSize: 9, cursor: "pointer" }}
                        >
                            Retry Scanner
                        </button>
                    </div>
                ) : filtered.length === 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 280, gap: 8 }}>
                        <Globe size={26} style={{ color: T.textDim }} />
                        <span style={{ fontFamily: T.mono, fontSize: 10, color: T.textDim, textTransform: "uppercase" }}>
                            No signals matched: {activeFilter}
                        </span>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3" style={{ gap: 20 }}>
                        {filtered.map((item, i) => {
                            const sourceColor = SOURCE_COLORS[item.source] || T.gold;
                            const imageUrl = item.image_url;
                            const hasImage = imageUrl && !failedImages.has(imageUrl);
                            const sentiment = (item.sentiment_label || "neutral").toLowerCase();
                            const isPositive = sentiment === "positive" || sentiment === "bullish";
                            const isNegative = sentiment === "negative" || sentiment === "bearish";
                            const sentimentColor = isPositive ? T.up : isNegative ? T.down : T.neutral;
                            const SentimentIcon = isPositive ? TrendingUp : isNegative ? TrendingDown : Minus;
                            const isShared = sharedIds.has(item.id);
                            const isSharing = sharingId === item.id;

                            return (
                                <motion.div
                                    key={item.id + i}
                                    initial={{ opacity: 0, y: 6 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ delay: Math.min(0.2, i * 0.02), duration: 0.2 }}
                                    onClick={() => router.push(`/news/${item.id}`)}
                                    style={{
                                        display: "flex",
                                        flexDirection: "column",
                                        justifyContent: "space-between",
                                        border: item.should_note ? `1px solid ${T.goldBorder}` : borderLine, borderRadius: 12,
                                        background: T.card,
                                        cursor: "pointer",
                                        overflow: "hidden",
                                    }}
                                    onMouseEnter={e => {
                                        (e.currentTarget as HTMLElement).style.borderColor = T.borderStrong;
                                    }}
                                    onMouseLeave={e => {
                                        (e.currentTarget as HTMLElement).style.borderColor = item.should_note ? T.goldBorder : T.border;
                                    }}
                                >
                                    <div>
                                        {/* Compact Image Strip */}
                                        <div style={{ height: 132, background: T.surface, borderBottom: borderLine, position: "relative", overflow: "hidden" }}>
                                            {hasImage ? (
                                                <img
                                                    src={imageUrl}
                                                    alt=""
                                                    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                                                    onError={() => setFailedImages(prev => new Set(prev).add(imageUrl!))}
                                                />
                                            ) : (
                                                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: T.textDim }}>
                                                    <ImageOff size={20} />
                                                </div>
                                            )}
                                            <div
                                                style={{
                                                    position: "absolute",
                                                    bottom: 0,
                                                    left: 0,
                                                    right: 0,
                                                    background: "linear-gradient(to top, rgba(0,0,0,0.88) 0%, transparent 100%)",
                                                    padding: "8px 12px",
                                                    display: "flex",
                                                    justifyContent: "space-between",
                                                    alignItems: "center",
                                                }}
                                            >
                                                <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 700, color: sourceColor, textTransform: "uppercase", letterSpacing: "0.1em" }}>
                                                    {item.source}
                                                </span>
                                                <span style={{ fontFamily: T.mono, fontSize: 8, color: "#fff", opacity: 0.75 }}>
                                                    {timeAgo(item.published_at)}
                                                </span>
                                            </div>
                                            {item.should_note && (
                                                <span
                                                    style={{
                                                        position: "absolute",
                                                        top: 8,
                                                        left: 8,
                                                        fontFamily: T.mono,
                                                        fontSize: 7.5,
                                                        fontWeight: 700,
                                                        textTransform: "uppercase",
                                                        letterSpacing: "0.1em",
                                                        background: T.gold,
                                                        color: "#000",
                                                        padding: "2px 7px",
                                                    }}
                                                >
                                                    Relevant To You
                                                </span>
                                            )}
                                        </div>

                                        {/* Card Body */}
                                        <div style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 9 }}>
                                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontFamily: T.mono, fontSize: 8 }}>
                                                <span style={{ display: "flex", alignItems: "center", gap: 4, color: sentimentColor, textTransform: "uppercase", fontWeight: 600 }}>
                                                    <SentimentIcon size={11} />
                                                    {item.sentiment_label || "Neutral"}
                                                </span>
                                                <span style={{ color: T.goldDim, textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 600 }}>
                                                    {item.signal_category || item.category || "Signal"}
                                                </span>
                                            </div>

                                            <h2
                                                style={{
                                                    fontSize: 14,
                                                    fontWeight: 700,
                                                    lineHeight: 1.4,
                                                    color: T.text,
                                                    margin: 0,
                                                    display: "-webkit-box",
                                                    WebkitLineClamp: 2,
                                                    WebkitBoxOrient: "vertical",
                                                    overflow: "hidden",
                                                }}
                                            >
                                                {item.title}
                                            </h2>

                                            {/* FounderHQ Why-It-Matters Callout */}
                                            {item.impact_reason && (
                                                <div style={{ borderLeft: `2px solid ${T.gold}`, paddingLeft: 9, background: T.goldMuted, padding: "6px 10px" }}>
                                                    <div style={{ fontFamily: T.mono, fontSize: 8, color: T.gold, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                                                        {item.impact_reason}
                                                    </div>
                                                    {item.founder_takeaway && (
                                                        <p style={{ fontSize: 11, color: T.text, margin: "4px 0 0", lineHeight: 1.45 }}>
                                                            {item.founder_takeaway}
                                                        </p>
                                                    )}
                                                </div>
                                            )}

                                            {item.matched_tags && item.matched_tags.length > 0 && (
                                                <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                                                    {item.matched_tags.map(tag => (
                                                        <span
                                                            key={tag}
                                                            style={{
                                                                fontFamily: T.mono,
                                                                fontSize: 8,
                                                                padding: "2px 6px",
                                                                background: T.surface,
                                                                border: borderLine, borderRadius: 8,
                                                                color: T.textMuted,
                                                            }}
                                                        >
                                                            {tag}
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* In-Platform Action Bar */}
                                    <div
                                        style={{
                                            borderTop: borderLine,
                                            padding: "9px 14px",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "space-between",
                                            gap: 6,
                                            background: T.surface,
                                        }}
                                    >
                                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                            <button
                                                onClick={e => handleDiscuss(e, item)}
                                                disabled={isSharing || isShared}
                                                style={{
                                                    display: "flex",
                                                    alignItems: "center",
                                                    gap: 4,
                                                    padding: "4px 8px",
                                                    border: borderLine, borderRadius: 8,
                                                    background: isShared ? T.upBg : "transparent",
                                                    color: isShared ? T.up : T.textMuted,
                                                    fontFamily: T.mono,
                                                    fontSize: 8,
                                                    fontWeight: 600,
                                                    cursor: "pointer",
                                                }}
                                            >
                                                {isShared ? <Check size={10} /> : <MessageSquare size={10} />}
                                                {isShared ? "Posted" : isSharing ? "…" : "Discuss"}
                                            </button>

                                            <button
                                                onClick={e => {
                                                    e.stopPropagation();
                                                    router.push("/advanced");
                                                }}
                                                style={{
                                                    display: "flex",
                                                    alignItems: "center",
                                                    gap: 4,
                                                    padding: "4px 8px",
                                                    border: borderLine, borderRadius: 8,
                                                    background: "transparent",
                                                    color: T.textMuted,
                                                    fontFamily: T.mono,
                                                    fontSize: 8,
                                                    fontWeight: 600,
                                                    cursor: "pointer",
                                                }}
                                            >
                                                <Cpu size={10} />
                                                R&amp;D
                                            </button>
                                        </div>

                                        <span style={{ display: "flex", alignItems: "center", gap: 3, fontFamily: T.mono, fontSize: 8, fontWeight: 700, color: T.goldDim, textTransform: "uppercase" }}>
                                            Brief <ArrowUpRight size={10} />
                                        </span>
                                    </div>
                                </motion.div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
