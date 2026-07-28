"use client";
import { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { RefreshCw, AlertCircle, Clock, Globe, ImageOff, ExternalLink } from "lucide-react";
import { useTheme } from "next-themes";
import * as React from "react";
import { apiFetch } from "@/lib/api";

// ─── Design Tokens ────────────────────────────────────────────────────────────
const T = {
    gold:       "#F5C563",
    goldMuted:  "#F5C56318",
    goldBorder: "#F5C56335",
    up:         "#5BAF85",
    upBg:       "rgba(91,175,133,0.08)",
    warn:       "#C4A03A",
    warnBg:     "rgba(196,160,58,0.08)",
    neutral:    "#6B7280",
    neutralBg:  "rgba(107,114,128,0.08)",
    text:       "var(--text-primary, #F0EDE6)",
    textMuted:  "var(--text-secondary, #8A8F9E)",
    textDim:    "var(--text-tertiary, #4D5265)",
    border:     "var(--border-subtle, rgba(255,255,255,0.07))",
    borderStrong: "var(--border-default, rgba(255,255,255,0.13))",
    surface:    "var(--surface-1, #10141F)",
    card:       "var(--card-bg, #0E1219)",
    mono:       "'DM Mono', monospace",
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

const SOURCES = [
    { name: "Inc42", url: "https://inc42.com/feed/" },
    { name: "YourStory", url: "https://yourstory.com/feed" },
    { name: "TechCrunch", url: "https://techcrunch.com/category/startups/feed/" },
    { name: "CNBC", url: "https://www.cnbc.com/id/10000664/device/rss/rss.html" },
];

const SOURCE_COLORS: Record<string, string> = {
    Inc42: "#F5C563",      // Gold
    YourStory: "#5BAF85",  // Up Green
    TechCrunch: "#22D3EE",  // Cyan
    CNBC: "#F43F5E",        // Rose
};

const KEYWORDS = ["startup", "funding", "india", "acquisition", "ipo", "tech", "venture", "market", "finance", "economy", "ai", "fintech", "saas"];

const FILTERS = [
    { label: "All", keywords: [] as string[] },
    { label: "Tech", keywords: ["tech", "ai", "saas", "software", "cloud", "machine learning", "google", "meta", "apple"] },
    { label: "Funding", keywords: ["funding", "raise", "seed", "series", "venture", "investment", "investor", "valuation", "unicorn"] },
    { label: "Market", keywords: ["market", "stock", "ipo", "nifty", "sensex", "trading", "economy", "gdp", "rbi"] },
    { label: "FinTech", keywords: ["fintech", "payment", "banking", "upi", "lending", "credit", "insurance", "neobank"] },
    { label: "AI", keywords: ["ai", "artificial intelligence", "machine learning", "llm", "gpt", "deeptech", "neural"] },
];

export function NewsSection({ compact = false }: { compact?: boolean }) {
    const { resolvedTheme } = useTheme();
    const [mounted, setMounted] = React.useState(false);
    const [news, setNews] = useState<Article[]>([]);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [activeFilter, setActiveFilter] = useState("All");
    const [failedImages, setFailedImages] = useState<Set<string>>(new Set());

    React.useEffect(() => {
        setMounted(true);
    }, []);

    const fetchNews = async () => {
        setLoading(true);
        setError(false);
        try {
            const data = await apiFetch("/market/news");
            if (Array.isArray(data)) {
                const mappedNews: Article[] = data.map((item: any) => {
                    const text = `${item.title} ${item.summary ?? ""}`.toLowerCase();
                    let category = "Other";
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
            console.error(`Failed to fetch news from backend:`, e);
            setError(true);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchNews(); }, []);

    const filtered = useMemo(() => {
        if (activeFilter === "All") return news;
        return news.filter(n => {
            const text = n.title.toLowerCase();
            const filterDef = FILTERS.find(f => f.label === activeFilter);
            return filterDef?.keywords.some(k => text.includes(k));
        });
    }, [news, activeFilter]);

    const filterCounts = useMemo(() => {
        const counts: Record<string, number> = { All: news.length };
        for (const f of FILTERS.slice(1)) {
            counts[f.label] = news.filter(n => f.keywords.some(k => n.title.toLowerCase().includes(k))).length;
        }
        return counts;
    }, [news]);

    if (!mounted) return null;
    const isLight = resolvedTheme === "light";

    const timeAgo = (dateStr: string) => {
        const diff = Date.now() - new Date(dateStr).getTime();
        const mins = Math.floor(diff / 60000);
        if (mins < 60) return `${mins}m ago`;
        const hrs = Math.floor(mins / 60);
        if (hrs < 24) return `${hrs}h ago`;
        return `${Math.floor(hrs / 24)}d ago`;
    };

    /* ── Compact list view (for sidebar) ── */
    if (compact) {
        return (
            <div style={{
                display: "flex", flexDirection: "column", height: "100%",
                background: "var(--surface-1)",
                borderRadius: 20,
                border: `1px solid ${T.goldBorder}`,
                overflow: "hidden",
                boxShadow: "0 4px 20px rgba(0,0,0,0.03)",
            }}>
                {/* Header */}
                <div style={{
                    padding: "16px 20px",
                    borderBottom: `1px solid ${T.goldBorder}`,
                    display: "flex", alignItems: "center", justifyContent: "space-between",
                    background: "var(--surface-2)",
                }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <Globe size={14} style={{ color: T.textMuted }} />
                        <span style={{ fontSize: 13, fontWeight: 700, color: T.text, letterSpacing: "-0.01em" }}>Live Feed</span>
                        <span style={{
                            fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 6,
                            background: T.goldMuted, color: T.gold,
                            border: `1px solid ${T.goldBorder}`
                        }}>{filtered.length}</span>
                    </div>
                    <button
                        onClick={fetchNews}
                        disabled={loading}
                        style={{
                            background: "var(--surface-3)", border: `1px solid ${T.borderStrong}`, cursor: "pointer",
                            color: T.text, padding: 6, borderRadius: 8, transition: "all 0.2s ease",
                        }}
                    >
                        <RefreshCw size={12} className={loading ? "animate-spin" : ""} style={{ color: T.gold }} />
                    </button>
                </div>

                {/* List */}
                <div style={{ flex: 1, overflowY: "auto", padding: "4px 0" }} className="custom-scrollbar">
                    {loading && news.length === 0 ? (
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 120, color: T.textDim }}>
                            <RefreshCw className="animate-spin" size={16} style={{ color: T.gold }} />
                        </div>
                    ) : filtered.length === 0 ? (
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 120, color: T.textDim, fontSize: 12 }}>
                            No articles
                        </div>
                    ) : (
                        filtered.slice(0, 15).map((item, i) => {
                            const sourceColor = SOURCE_COLORS[item.source] || T.gold;
                            return (
                                <a
                                    key={item.id + i}
                                    href={`/news/${item.id}`}
                                    style={{
                                        display: "flex", alignItems: "flex-start", gap: 12,
                                        padding: "14px 20px",
                                        textDecoration: "none",
                                        borderBottom: `1px solid ${T.border}`,
                                        transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
                                    }}
                                    onMouseEnter={e => { (e.currentTarget as HTMLAnchorElement).style.background = "var(--surface-2)"; }}
                                    onMouseLeave={e => { (e.currentTarget as HTMLAnchorElement).style.background = "transparent"; }}
                                >
                                    <div style={{
                                        width: 8, height: 8, borderRadius: 4, flexShrink: 0, marginTop: 6,
                                        background: sourceColor,
                                        boxShadow: `0 0 8px ${sourceColor}60`,
                                    }} />
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <p style={{
                                            fontSize: 13, fontWeight: 600, lineHeight: 1.5,
                                            color: T.text,
                                            display: "-webkit-box",
                                            WebkitLineClamp: 2,
                                            WebkitBoxOrient: "vertical",
                                            overflow: "hidden",
                                            margin: 0,
                                            letterSpacing: "-0.01em",
                                        }}>
                                            {item.title}
                                        </p>
                                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
                                            <span style={{ fontSize: 10, fontWeight: 700, color: sourceColor, textTransform: "uppercase", letterSpacing: "0.05em" }}>{item.source}</span>
                                            <span style={{ fontSize: 10, color: T.textDim }}>·</span>
                                            <span style={{ fontSize: 10, color: T.textMuted, fontWeight: 500 }}>{timeAgo(item.published_at)}</span>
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

    /* ── Full card grid view ── */
    return (
        <div className="flex flex-col h-full">
            {/* Filter bar */}
            <div className="flex items-center justify-between gap-4 mb-5 flex-shrink-0 flex-wrap">
                <div className="flex items-center gap-1.5 overflow-x-auto" style={{ scrollbarWidth: "none" }}>
                    {FILTERS.map(f => {
                        const active = activeFilter === f.label;
                        const count = filterCounts[f.label] ?? 0;
                        return (
                            <button
                                key={f.label}
                                onClick={() => setActiveFilter(f.label)}
                                className="flex items-center gap-1.5 flex-shrink-0 transition-all duration-200 cursor-pointer"
                                style={{
                                    padding: "8px 16px",
                                    borderRadius: 12,
                                    fontSize: 12,
                                    fontWeight: active ? 700 : 500,
                                    background: active ? T.goldMuted : "var(--surface-1)",
                                    border: `1px solid ${active ? T.gold : T.border}`,
                                    color: active ? T.gold : T.textMuted,
                                }}
                            >
                                {f.label}
                                {count > 0 && (
                                    <span style={{
                                        fontSize: 10, fontWeight: 700,
                                        padding: "1px 6px", borderRadius: 6,
                                        background: active ? T.goldMuted : "var(--surface-2)",
                                        color: active ? T.gold : T.textMuted,
                                        border: `1px solid ${active ? T.goldBorder : T.border}`,
                                    }}>
                                        {count}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>
                <button
                    onClick={fetchNews}
                    disabled={loading}
                    className="p-2.5 rounded-xl border transition-all disabled:opacity-50 flex-shrink-0 cursor-pointer shadow-sm"
                    style={{
                        backgroundColor: "var(--surface-1)",
                        borderColor: T.borderStrong,
                        color: T.textMuted
                    }}
                >
                    <RefreshCw size={14} className={loading ? "animate-spin" : ""} style={{ color: loading ? T.gold : T.textMuted }} />
                </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto custom-scrollbar">
                <AnimatePresence mode="popLayout">
                    {loading && news.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-64 gap-4" style={{ color: T.textMuted }}>
                            <RefreshCw className="animate-spin" size={28} style={{ color: T.gold }} />
                            <p className="text-sm font-bold uppercase tracking-widest opacity-60">Syncing Intelligence Feed...</p>
                        </div>
                    ) : error ? (
                        <div className="flex flex-col items-center justify-center h-64 gap-4 text-center">
                            <AlertCircle size={32} className="text-rose-500/60" />
                            <p className="text-sm font-bold" style={{ color: T.text }}>Connection Disrupted</p>
                            <button 
                                onClick={fetchNews} 
                                className="text-xs border px-6 py-2.5 rounded-xl mt-2 cursor-pointer font-bold uppercase tracking-wider transition-colors shadow-sm"
                                style={{
                                    backgroundColor: "var(--surface-1)",
                                    borderColor: T.borderStrong,
                                    color: T.text
                                }}
                            >
                                Retry Connection
                            </button>
                        </div>
                    ) : filtered.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-64 gap-3 opacity-40" style={{ color: T.textMuted }}>
                            <Globe size={32} />
                            <p className="text-sm font-bold">No signals detected for this sector</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                            {filtered.map((item, i) => {
                                const sourceColor = SOURCE_COLORS[item.source] || T.gold;
                                const fallbackImage = 'https://images.unsplash.com/photo-1495020689067-958852a7765e?auto=format&fit=crop&q=80&w=800';
                                const imageUrl = item.image_url || fallbackImage;
                                const hasImage = imageUrl && !failedImages.has(imageUrl);
                                return (
                                    <motion.a
                                        key={item.id + i}
                                        href={`/news/${item.id}`}
                                        initial={{ opacity: 0, y: 12 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: i * 0.04, duration: 0.35 }}
                                        className="group block rounded-2xl overflow-hidden transition-all duration-300"
                                        style={{
                                            background: T.card,
                                            border: `1px solid ${T.goldBorder}`,
                                        }}
                                        onMouseEnter={e => {
                                            (e.currentTarget as HTMLAnchorElement).style.borderColor = T.gold;
                                            (e.currentTarget as HTMLAnchorElement).style.boxShadow = `0 12px 32px rgba(0,0,0,${isLight ? "0.06" : "0.4"}), 0 0 0 1px ${T.gold}`;
                                            if (isLight) (e.currentTarget as HTMLAnchorElement).style.background = `color-mix(in srgb, ${T.gold} 2%, transparent)`;
                                        }}
                                        onMouseLeave={e => {
                                            (e.currentTarget as HTMLAnchorElement).style.borderColor = T.goldBorder;
                                            (e.currentTarget as HTMLAnchorElement).style.boxShadow = "none";
                                            (e.currentTarget as HTMLAnchorElement).style.background = T.card;
                                        }}
                                    >
                                        {/* Image area */}
                                        <div style={{
                                            height: 140,
                                            background: hasImage ? "transparent" : `linear-gradient(135deg, ${T.goldMuted} 0%, rgba(12,13,20,0.9) 100%)`,
                                            position: "relative",
                                            overflow: "hidden",
                                        }}>
                                            {hasImage ? (
                                                <img
                                                    src={imageUrl}
                                                    alt=""
                                                    style={{
                                                        width: "100%", height: "100%", objectFit: "cover",
                                                        transition: "transform 0.4s ease",
                                                    }}
                                                    className="group-hover:scale-105"
                                                    onError={() => setFailedImages(prev => new Set(prev).add(imageUrl))}
                                                />
                                            ) : (
                                                <div className="flex items-center justify-center h-full">
                                                    <ImageOff size={28} style={{ color: `color-mix(in srgb, ${sourceColor} 30%, transparent)` }} />
                                                </div>
                                            )}
                                            {/* Gradient overlay */}
                                            <div style={{
                                                position: "absolute", bottom: 0, left: 0, right: 0, height: 50,
                                                background: "linear-gradient(to top, rgba(12,13,20,0.95), transparent)",
                                                pointerEvents: "none",
                                            }} />
                                            {/* Note It Badge (only visible if the news matches the user) */}
                                            {item.should_note && (
                                                <span style={{
                                                    position: "absolute", top: 10, left: 10,
                                                    padding: "4px 10px", borderRadius: 6,
                                                    fontSize: 9, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.05em",
                                                    background: T.gold,
                                                    color: "#121212",
                                                    border: `1px solid ${T.gold}`,
                                                    backdropFilter: "blur(8px)",
                                                    boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
                                                    zIndex: 10,
                                                }}>
                                                    Note It
                                                </span>
                                            )}
                                            {/* External link icon */}
                                            <div style={{
                                                position: "absolute", top: 12, right: 12,
                                                opacity: 0, transition: "all 0.25s ease",
                                            }} className="group-hover:opacity-100 group-hover:translate-x-0 translate-x-1">
                                                <div style={{
                                                    width: 30, height: 30, borderRadius: 10,
                                                    background: "rgba(0,0,0,0.4)", backdropFilter: "blur(12px)",
                                                    display: "flex", alignItems: "center", justifyContent: "center",
                                                    border: "1px solid rgba(255,255,255,0.1)",
                                                }}>
                                                    <ExternalLink size={12} color="#fff" strokeWidth={2.5} />
                                                </div>
                                            </div>
                                        </div>

                                        {/* Card body */}
                                        <div style={{ padding: "16px 18px 20px" }}>
                                            <h4 style={{
                                                fontSize: 14, fontWeight: 700, lineHeight: 1.5,
                                                color: T.text,
                                                display: "-webkit-box",
                                                WebkitLineClamp: 2,
                                                WebkitBoxOrient: "vertical",
                                                overflow: "hidden",
                                                transition: "color 0.2s",
                                                letterSpacing: "-0.01em",
                                                margin: 0,
                                            }}>
                                                {item.title}
                                            </h4>

                                            <div style={{
                                                display: "flex", alignItems: "center", justifyContent: "space-between",
                                                marginTop: 14, gap: 8,
                                            }}>
                                                <div className="flex items-center gap-1.5" style={{ color: T.textMuted }}>
                                                    <span style={{ fontSize: 9, fontWeight: 800, color: sourceColor, textTransform: "uppercase", letterSpacing: "0.05em" }}>{item.source}</span>
                                                    <span style={{ fontSize: 10, color: T.textDim }}>·</span>
                                                    <Clock size={11} strokeWidth={2.2} />
                                                    <span style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase" }}>{timeAgo(item.published_at)}</span>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    {item.similarity_score !== undefined && (
                                                        <span style={{
                                                            fontSize: 9, fontWeight: 800,
                                                            padding: "2px 8px", borderRadius: 6,
                                                            background: item.should_note ? T.goldMuted : "var(--surface-2)",
                                                            color: item.should_note ? T.gold : T.textMuted,
                                                            border: `1px solid ${item.should_note ? T.goldBorder : T.border}`,
                                                            textTransform: "uppercase",
                                                            letterSpacing: "0.05em",
                                                        }}>
                                                            {Math.max(0, Math.round(item.similarity_score * 100))}% MATCH
                                                        </span>
                                                    )}
                                                    {item.category !== "Other" && (
                                                        <span style={{
                                                            fontSize: 9, fontWeight: 800,
                                                            padding: "2px 8px", borderRadius: 6,
                                                            background: "var(--surface-2)",
                                                            color: T.textMuted,
                                                            border: `1px solid ${T.border}`,
                                                            textTransform: "uppercase",
                                                            letterSpacing: "0.05em",
                                                        }}>
                                                            {item.category}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </motion.a>
                                );
                            })}
                        </div>
                    )}
                </AnimatePresence>
            </div>
        </div>
    );
}
