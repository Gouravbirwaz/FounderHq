"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { ToastProvider, toast } from "@/components/ui/Toast";
import {
    ArrowLeft,
    Clock,
    Sparkles,
    ExternalLink,
    RefreshCw,
    AlertTriangle,
    TrendingUp,
    TrendingDown,
    Minus,
    Share2,
    Check,
    ShieldAlert,
    Lock,
    ChevronRight,
    Zap,
    Target,
    ShieldCheck,
    ArrowUpRight,
    Globe,
    BookOpen,
    BarChart2,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";

// ─── Design Tokens (matches prospects/[id] and funding/[id]) ─────────────────
const T = {
    gold:         "var(--accent-violet, #FFFFFF)",
    goldMuted:    "var(--accent-soft, rgba(255,255,255,0.09))",
    goldBorder:   "var(--accent-border, rgba(255,255,255,0.28))",
    goldDim:      "var(--text-secondary, #A1A1AA)",
    up:           "#10B981",
    upBg:         "rgba(16, 185, 129,0.08)",
    upBorder:     "rgba(16, 185, 129,0.25)",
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

const SOURCE_COLORS: Record<string, string> = {
    CNBC:       "#F43F5E",
    TECHCRUNCH: "#22D3EE",
    YOURSTORY:  "#10B981",
    INC42:      T.gold,
    REUTERS:    "#FB923C",
    BLOOMBERG:  "#A855F7",
};

// ─── Types ───────────────────────────────────────────────────────────────────
interface ArticleDetail {
    id: string;
    title: string;
    summary: string;
    url: string;
    source: string;
    image_url: string;
    sentiment_score: number;
    sentiment_label: string;
    published_at: string;
    ai_note: string;
    signal_category?: string;
    impact_reason?: string;
    founder_takeaway?: string;
    matched_tags?: string[];
}
interface ParsedItem  { title: string; body: string; }
interface ParsedAiNote {
    strategicContext: string;
    recommendations:  ParsedItem[];
    risks:            ParsedItem[];
}

// ─── SectionLabel — exact copy from prospects/[id] ───────────────────────────
function SectionLabel({ children }: { children: React.ReactNode }) {
    return (
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 2, height: 10, background: T.gold, display: "inline-block", flexShrink: 0 }} />
            <span style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.14em", color: T.textMuted, textTransform: "uppercase" as const }}>
                {children}
            </span>
        </div>
    );
}

// ─── Main Page ───────────────────────────────────────────────────────────────
export default function NewsDetailPage() {
    const params  = useParams();
    const router  = useRouter();
    const id = params.id as string;
    const { user, refreshUser } = useAuth();
    const isPro = user?.is_pro === true;

    const [article,     setArticle]     = useState<ArticleDetail | null>(null);
    const [loading,     setLoading]     = useState(true);
    const [error,       setError]       = useState("");
    const [copied,      setCopied]      = useState(false);
    const [subscribing, setSubscribing] = useState(false);
    const [activeTab,   setActiveTab]   = useState<"context" | "recs" | "risks">("context");

    useEffect(() => {
        if (!id) return;
        setLoading(true);
        setError("");
        apiFetch(`/market/news/${id}`)
            .then(d  => setArticle(d))
            .catch(e => setError(e.message || "Failed to load article."))
            .finally(() => setLoading(false));
    }, [id]);

    // ── handlers ─────────────────────────────────────────────────────────────
    const handleSubscribe = () => {
        router.push("/billing");
    };

    const handleDiscuss = async () => {
        if (!article) return;
        setSubscribing(true);
        try {
            await apiFetch(`/market/news/${id}/discuss`, { method: "POST" });
            toast("success", "Posted to Community", "Shared signal to FounderHQ Community Feed.");
        } catch (e: any) {
            toast("error", "Share Failed", e.message ?? "Could not share to community.");
        } finally {
            setSubscribing(false);
        }
    };

    const handleShare = () => {
        if (typeof window === "undefined") return;
        navigator.clipboard.writeText(window.location.href);
        setCopied(true);
        toast("success", "Link Copied", "Article URL copied to clipboard.");
        setTimeout(() => setCopied(false), 2500);
    };

    // ── derived ──────────────────────────────────────────────────────────────
    const formatDate = (s?: string) => {
        if (!s) return "";
        try { return new Date(s).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }); }
        catch { return s; }
    };

    const timeAgo = (s?: string) => {
        if (!s) return "";
        try {
            const m = Math.floor((Date.now() - +new Date(s)) / 60000);
            if (m < 60)   return `${Math.max(1, m)}m ago`;
            if (m < 1440) return `${Math.floor(m / 60)}h ago`;
            return `${Math.floor(m / 1440)}d ago`;
        } catch { return ""; }
    };

    const readingTime = useMemo(() => {
        if (!article?.summary) return "1 min read";
        return `${Math.max(1, Math.ceil(article.summary.trim().split(/\s+/).length / 60))} min read`;
    }, [article?.summary]);

    const parsedAiNote = useMemo<ParsedAiNote>(() => {
        if (!article?.ai_note) return { strategicContext: "", recommendations: [], risks: [] };
        const text = article.ai_note.replace(/""/g, '"').trim();
        const contextMatch = text.match(/(?:Strategic Context|STRATEGIC CONTEXT)[\s":*]*([\s\S]*?)(?=(?:Key Recommendations|KEY RECOMMENDATIONS|Risk & Market Outlook|RISK & MARKET OUTLOOK|$))/i);
        const recsMatch    = text.match(/(?:Key Recommendations|KEY RECOMMENDATIONS)[\s":*]*([\s\S]*?)(?=(?:Risk & Market Outlook|RISK & MARKET OUTLOOK|$))/i);
        const risksMatch   = text.match(/(?:Risk & Market Outlook|RISK & MARKET OUTLOOK)[\s":*]*([\s\S]*?)$/i);
        const parseItems = (block: string): ParsedItem[] => {
            if (!block) return [];
            const items: ParsedItem[] = [];
            let curTitle = "", curBody = "";
            for (const raw of block.split(/\n+/).filter(l => l.trim())) {
                const t = raw.trim();
                const m = t.match(/^(?:[\d•\-*]+\.?\s*)?(?:"([^"]+)"|\*\*([^*]+)\*\*|([A-Z][A-Za-z0-9\s&,–—\-]{3,50}:))(?:\s*[-–—:]\s*|\s+)?([\s\S]*)$/);
                if (m) {
                    if (curTitle) items.push({ title: curTitle, body: curBody.trim() });
                    curTitle = (m[1] || m[2] || m[3] || "").replace(/:$/, "").trim();
                    curBody  = m[4] || "";
                } else if (curTitle) {
                    curBody += (curBody ? " " : "") + t;
                } else {
                    const parts = t.split(/[-–—:]\s+/);
                    items.push(parts.length > 1
                        ? { title: parts[0].replace(/^[\d•\-*"\s]+|["\s]+$/g, ""), body: parts.slice(1).join(" ").trim() }
                        : { title: "Strategic Point", body: t });
                }
            }
            if (curTitle) items.push({ title: curTitle, body: curBody.trim() });
            return items;
        };
        const strategicContext = contextMatch?.[1]?.replace(/^["\s:*]+|["\s:*]+$/g, "").trim() ?? "";
        const recommendations  = recsMatch?.[1]  ? parseItems(recsMatch[1])  : [];
        const risks            = risksMatch?.[1] ? parseItems(risksMatch[1]) : [];
        if (!strategicContext && !recommendations.length && !risks.length) return { strategicContext: text, recommendations: [], risks: [] };
        return { strategicContext, recommendations, risks };
    }, [article?.ai_note]);

    const sentiment  = (article?.sentiment_label || "neutral").toLowerCase();
    const isPositive = sentiment === "positive" || sentiment === "bullish";
    const isNegative = sentiment === "negative" || sentiment === "bearish";
    const sentimentMeta = isPositive
        ? { label: "Bullish",  color: T.up,      bg: T.upBg,      border: T.upBorder,      Icon: TrendingUp   }
        : isNegative
        ? { label: "Bearish",  color: T.down,    bg: T.downBg,    border: T.downBorder,    Icon: TrendingDown }
        : { label: "Neutral",  color: T.neutral, bg: T.neutralBg, border: "rgba(107,114,128,0.25)", Icon: Minus };

    const scorePct  = Math.min(100, Math.round(Math.abs(article?.sentiment_score ?? 0) * 100));
    const sourceKey = (article?.source || "").toUpperCase();
    const sourceColor = SOURCE_COLORS[sourceKey] ?? T.gold;

    const borderLine   = `1px solid ${T.border}`;
    const borderStrong = `1px solid ${T.borderStrong}`;

    const tabs = [
        { key: "context" as const, label: "Context",         count: null },
        { key: "recs"    as const, label: "Actions",         count: parsedAiNote.recommendations.length },
        { key: "risks"   as const, label: "Risks",           count: parsedAiNote.risks.length },
    ];

    // ── render ───────────────────────────────────────────────────────────────
    return (
        <DashboardLayout>
            <ToastProvider />
            <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600&family=Outfit:wght@400;500;600;700;800&display=swap');`}</style>

            <div style={{ width: "100%", padding: "28px 32px 80px", fontFamily: "Outfit, sans-serif" }}>

                {/* ── Top navigation bar ─────────────────────────────────── */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 16, marginBottom: 28 }}>

                    {/* Left: back + breadcrumb */}
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <button
                            onClick={() => router.push("/news")}
                            style={{ display: "flex", alignItems: "center", gap: 7, padding: "7px 16px", background: "transparent", border: borderLine, color: T.textMuted, fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", cursor: "pointer", borderRadius: 12 }}
                            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = T.borderStrong; (e.currentTarget as HTMLElement).style.color = T.text; }}
                            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = T.border; (e.currentTarget as HTMLElement).style.color = T.textMuted; }}
                        >
                            <ArrowLeft size={11} /> Back to News Feed
                        </button>

                        <div style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                            <span style={{ cursor: "pointer" }} onClick={() => router.push("/news")}>Ecosystem</span>
                            <ChevronRight size={10} style={{ opacity: 0.4 }} />
                            <span style={{ cursor: "pointer" }} onClick={() => router.push("/news")}>News</span>
                            {article?.source && (
                                <>
                                    <ChevronRight size={10} style={{ opacity: 0.4 }} />
                                    <span style={{ color: sourceColor, fontWeight: 600, textTransform: "uppercase" }}>{article.source}</span>
                                </>
                            )}
                        </div>
                    </div>

                    {/* Right: actions */}
                    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                        <button
                            onClick={handleShare}
                            style={{ display: "flex", alignItems: "center", gap: 7, background: "transparent", border: "none", color: copied ? T.up : T.textMuted, fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", cursor: "pointer" }}
                        >
                            {copied ? <Check size={11} /> : <Share2 size={11} />}
                            {copied ? "Copied" : "Share"}
                        </button>

                        {article?.url && (
                            <a
                                href={article.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: T.textMuted, textDecoration: "none", borderBottom: `1px solid ${T.border}`, paddingBottom: 1 }}
                            >
                                Original Source <ExternalLink size={10} />
                            </a>
                        )}
                    </div>
                </div>

                {/* ── Loading / Error states ──────────────────────────────── */}
                {loading ? (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 320, gap: 12 }}>
                        <RefreshCw size={20} className="animate-spin" style={{ color: T.textDim }} />
                        <span style={{ fontFamily: T.mono, fontSize: 9, letterSpacing: "0.14em", textTransform: "uppercase", color: T.textDim }}>Loading article…</span>
                    </div>
                ) : error || !article ? (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 320, gap: 12, textAlign: "center" }}>
                        <AlertTriangle size={26} style={{ color: "#F43F5E" }} strokeWidth={1.5} />
                        <h3 style={{ fontSize: 14, fontWeight: 600, color: T.text, margin: 0 }}>Article not found</h3>
                        <p style={{ fontSize: 11, color: T.textMuted, maxWidth: 380, margin: 0 }}>{error || "The requested article could not be loaded."}</p>
                        <button
                            onClick={() => router.push("/news")}
                            style={{ marginTop: 4, fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: T.text, background: "transparent", border: "none", cursor: "pointer", borderBottom: borderLine, paddingBottom: 1 }}
                        >
                            Return to News Feed
                        </button>
                    </div>
                ) : (
                    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}>

                        {/* ── Meta row ─────────────────────────────────────── */}
                        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px 24px", marginBottom: 20, paddingBottom: 16, borderBottom: borderLine }}>
                            {/* Source */}
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: T.mono, fontSize: 10, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: sourceColor }}>
                                <span style={{ width: 6, height: 6, borderRadius: "50%", background: sourceColor, display: "inline-block" }} />
                                {article.source}
                            </span>

                            {/* Sentiment */}
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: T.mono, fontSize: 10, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: sentimentMeta.color }}>
                                <sentimentMeta.Icon size={12} />
                                {sentimentMeta.label} {scorePct > 0 ? `· ${scorePct}%` : ""}
                            </span>

                            {/* Date */}
                            {article.published_at && (
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: T.mono, fontSize: 10, color: T.textDim }}>
                                    <Clock size={11} /> {formatDate(article.published_at)}
                                    {timeAgo(article.published_at) && <span style={{ opacity: 0.6 }}>({timeAgo(article.published_at)})</span>}
                                </span>
                            )}

                            {/* Reading time */}
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: T.mono, fontSize: 10, color: T.textDim }}>
                                <BookOpen size={11} /> {readingTime}
                            </span>
                        </div>

                        {/* ── Headline ─────────────────────────────────────── */}
                        <h1 style={{ fontSize: 26, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.25, color: T.text, margin: "0 0 24px 0" }}>
                            {article.title}
                        </h1>

                        {/* ── Two-column grid ──────────────────────────────── */}
                        <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr]" style={{ gap: 24, alignItems: "start" }}>

                            {/* ══ LEFT — article body ════════════════════════ */}
                            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>

                                {/* Hero image */}
                                {article.image_url && (
                                    <div style={{ border: borderLine, borderRadius: 12, overflow: "hidden" }}>
                                        <img
                                            src={article.image_url}
                                            alt={article.title}
                                            style={{ width: "100%", maxHeight: 380, objectFit: "cover", display: "block" }}
                                            onError={e => { (e.currentTarget.parentElement as HTMLElement).style.display = "none"; }}
                                        />
                                    </div>
                                )}

                                {/* Summary / briefing */}
                                <div style={{ border: borderLine, borderRadius: 14, padding: 20, background: T.card, display: "flex", flexDirection: "column", gap: 14 }}>
                                    <SectionLabel>Executive Briefing</SectionLabel>
                                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                                        {article.summary ? (
                                            article.summary.split("\n\n").map((p, i) => (
                                                <p key={i} style={{ fontSize: i === 0 ? 14 : 13, color: i === 0 ? T.text : T.textMuted, lineHeight: 1.7, margin: 0 }}>
                                                    {p}
                                                </p>
                                            ))
                                        ) : (
                                            <p style={{ fontSize: 13, color: T.textDim, lineHeight: 1.7, margin: 0, fontStyle: "italic" }}>
                                                No additional details provided by this feed source.
                                            </p>
                                        )}
                                    </div>
                                </div>

                                {/* Full story link */}
                                {article.url && (
                                    <div style={{ border: borderLine, borderRadius: 12, padding: "14px 20px", background: T.card, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
                                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                            <Globe size={13} style={{ color: T.textDim, flexShrink: 0 }} />
                                            <span style={{ fontSize: 12, color: T.textMuted }}>
                                                Full story on <strong style={{ color: sourceColor }}>{article.source}</strong>
                                            </span>
                                        </div>
                                        <a
                                            href={article.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            style={{ display: "flex", alignItems: "center", gap: 5, fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: T.textMuted, textDecoration: "none", borderBottom: borderLine, paddingBottom: 1, flexShrink: 0 }}
                                        >
                                            Read on {article.source} <ArrowUpRight size={10} />
                                        </a>
                                    </div>
                                )}
                            </div>

                            {/* ══ RIGHT — sticky advisory panel ═════════════ */}
                            <div style={{ display: "flex", flexDirection: "column", gap: 20 }} className="lg:sticky lg:top-5">

                                {/* AI Strategic Advisory card */}
                                <div style={{ border: borderLine, borderRadius: 12, borderTop: `2px solid ${T.gold}`, background: T.card }}>

                                    {/* Card header */}
                                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "14px 20px", borderBottom: borderLine }}>
                                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                            <Sparkles size={14} style={{ color: T.gold, flexShrink: 0 }} />
                                            <div>
                                                <p style={{ fontSize: 13, fontWeight: 600, color: T.text, margin: 0 }}>Strategic Advisory</p>
                                                <p style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.1em", margin: "3px 0 0" }}>AI Founder Intelligence</p>
                                            </div>
                                        </div>
                                        <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", padding: "2px 8px", border: `1px solid ${isPro ? "rgba(16, 185, 129,0.35)" : T.goldBorder}`, borderRadius: 8, color: isPro ? T.up : T.goldDim, background: isPro ? "rgba(16, 185, 129,0.08)" : T.goldMuted }}>
                                            {isPro ? "Pro" : "Pro Preview"}
                                        </span>
                                    </div>

                                    {/* ─── PAYWALL ─── */}
                                    {!isPro ? (
                                        <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
                                            {/* Lock + headline */}
                                            <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                                                <Lock size={15} style={{ color: T.textDim, flexShrink: 0, marginTop: 2 }} />
                                                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                                    <p style={{ fontSize: 13, fontWeight: 600, color: T.text, margin: 0 }}>Subscriber-only briefing</p>
                                                    <p style={{ fontSize: 11, color: T.textMuted, lineHeight: 1.6, margin: 0 }}>
                                                        Strategic context, founder recommendations, and risk analysis tailored to this story.
                                                    </p>
                                                </div>
                                            </div>

                                            {/* Benefits list */}
                                            <div style={{ border: borderLine, borderRadius: 12, padding: "12px 16px", background: T.surface, display: "flex", flexDirection: "column", gap: 10 }}>
                                                {[
                                                    { Icon: Target,      text: "Startup runway & sector multiple impact" },
                                                    { Icon: Zap,         text: "Actionable founder pivot playbooks" },
                                                    { Icon: ShieldCheck, text: "Downside risk & exposure breakdown" },
                                                ].map(({ Icon, text }) => (
                                                    <div key={text} style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                                                        <Icon size={12} style={{ color: T.gold, flexShrink: 0, marginTop: 2 }} />
                                                        <span style={{ fontSize: 11, color: T.textMuted, lineHeight: 1.5 }}>{text}</span>
                                                    </div>
                                                ))}
                                            </div>

                                            {/* CTA */}
                                            <button
                                                onClick={handleSubscribe}
                                                disabled={subscribing}
                                                style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "10px 20px", background: T.gold, border: "none", color: "#000", fontFamily: T.mono, fontSize: 9, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", cursor: "pointer", opacity: subscribing ? 0.6 : 1, borderRadius: 12 }}
                                            >
                                                {subscribing ? <RefreshCw size={12} className="animate-spin" /> : <Sparkles size={12} />}
                                                {subscribing ? "Activating…" : "Upgrade to Pro"}
                                            </button>
                                        </div>
                                    ) : (
                                        /* ─── PRO CONTENT ─── */
                                        <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
                                            {/* Underline tabs */}
                                            <div style={{ display: "flex", gap: 0, borderBottom: borderLine }}>
                                                {tabs.map(tab => {
                                                    const active = activeTab === tab.key;
                                                    return (
                                                        <button
                                                            key={tab.key}
                                                            onClick={() => setActiveTab(tab.key)}
                                                            style={{ position: "relative", paddingBottom: 10, marginRight: 20, fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: active ? T.text : T.textDim, background: "transparent", border: "none", cursor: "pointer", whiteSpace: "nowrap" }}
                                                        >
                                                            {tab.label}
                                                            {tab.count !== null && tab.count > 0 && (
                                                                <span style={{ marginLeft: 4, color: active ? T.gold : T.textDim, fontSize: 8 }}>{tab.count}</span>
                                                            )}
                                                            {active && (
                                                                <span style={{ position: "absolute", left: 0, right: 0, bottom: -1, height: 2, background: T.gold, display: "block" }} />
                                                            )}
                                                        </button>
                                                    );
                                                })}
                                            </div>

                                            {/* Tab panes */}
                                            <AnimatePresence mode="wait">
                                                {activeTab === "context" && (
                                                    <motion.div key="ctx" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.13 }}>
                                                        <p style={{ fontSize: 12, color: T.textMuted, lineHeight: 1.7, margin: 0 }}>
                                                            {parsedAiNote.strategicContext || "No strategic context available."}
                                                        </p>
                                                    </motion.div>
                                                )}
                                                {activeTab === "recs" && (
                                                    <motion.div key="recs" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.13 }} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                                                        {parsedAiNote.recommendations.length > 0 ? parsedAiNote.recommendations.map((r, i) => (
                                                            <div key={i} style={{ display: "flex", gap: 12, paddingBottom: 12, borderBottom: i < parsedAiNote.recommendations.length - 1 ? borderLine : "none" }}>
                                                                <span style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 700, color: T.goldDim, paddingTop: 2, width: 20, flexShrink: 0 }}>{String(i + 1).padStart(2, "0")}</span>
                                                                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                                                    <p style={{ fontSize: 12, fontWeight: 600, color: T.text, margin: 0 }}>{r.title}</p>
                                                                    {r.body && <p style={{ fontSize: 11, color: T.textMuted, lineHeight: 1.6, margin: 0 }}>{r.body}</p>}
                                                                </div>
                                                            </div>
                                                        )) : (
                                                            <p style={{ fontSize: 11, color: T.textDim, fontStyle: "italic", margin: 0 }}>No specific recommendations for this article.</p>
                                                        )}
                                                    </motion.div>
                                                )}
                                                {activeTab === "risks" && (
                                                    <motion.div key="risks" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.13 }} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                                                        {parsedAiNote.risks.length > 0 ? parsedAiNote.risks.map((r, i) => (
                                                            <div key={i} style={{ display: "flex", gap: 12, paddingBottom: 12, borderBottom: i < parsedAiNote.risks.length - 1 ? borderLine : "none" }}>
                                                                <ShieldAlert size={13} style={{ color: "#F43F5E", flexShrink: 0, marginTop: 2 }} />
                                                                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                                                    <p style={{ fontSize: 12, fontWeight: 600, color: T.text, margin: 0 }}>{r.title}</p>
                                                                    {r.body && <p style={{ fontSize: 11, color: T.textMuted, lineHeight: 1.6, margin: 0 }}>{r.body}</p>}
                                                                </div>
                                                            </div>
                                                        )) : (
                                                            <p style={{ fontSize: 11, color: T.textDim, fontStyle: "italic", margin: 0 }}>No critical risks flagged for this story.</p>
                                                        )}
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </div>
                                    )}
                                </div>

                                {/* Sentiment Gauge */}
                                <div style={{ border: borderLine, borderRadius: 14, padding: 20, background: T.card, display: "flex", flexDirection: "column", gap: 14 }}>
                                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                        <SectionLabel>Sentiment Gauge</SectionLabel>
                                        <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.1em" }}>NLP Score</span>
                                    </div>

                                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                            <span style={{ fontFamily: T.mono, fontSize: 10, color: T.textMuted }}>Confidence</span>
                                            <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 600, color: sentimentMeta.color }}>
                                                {scorePct}% — {sentimentMeta.label}
                                            </span>
                                        </div>
                                        <div style={{ height: 4, background: T.surface, border: borderLine, borderRadius: 12, overflow: "hidden" }}>
                                            <div style={{ height: "100%", width: `${Math.max(4, scorePct)}%`, background: sentimentMeta.color, transition: "width 0.6s ease" }} />
                                        </div>
                                    </div>

                                    <p style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, lineHeight: 1.6, margin: 0 }}>
                                        Derived from live institutional startup feed lexical analysis.
                                    </p>
                                </div>

                                {/* Instant Takeaway + Workspaces */}
                                {article.impact_reason && (
                                    <div style={{ border: `1px solid ${T.goldBorder}`, borderRadius: 12, padding: 18, background: T.goldMuted, display: "flex", flexDirection: "column", gap: 8 }}>
                                        <span style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 700, color: T.gold, letterSpacing: "0.12em", textTransform: "uppercase" }}>
                                            Why It Matters · {article.signal_category || "Intel"}
                                        </span>
                                        <p style={{ fontSize: 12, fontWeight: 600, color: T.text, margin: 0 }}>{article.impact_reason}</p>
                                        {article.founder_takeaway && (
                                            <p style={{ fontSize: 11, color: T.textMuted, margin: 0, lineHeight: 1.5 }}>{article.founder_takeaway}</p>
                                        )}
                                    </div>
                                )}

                                <div style={{ border: borderLine, borderRadius: 14, padding: 20, background: T.card, display: "flex", flexDirection: "column", gap: 12 }}>
                                    <SectionLabel>Platform Actions</SectionLabel>
                                    <button
                                        onClick={handleDiscuss}
                                        disabled={subscribing}
                                        style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "10px 16px", background: T.gold, border: "none", color: "#000", fontFamily: T.mono, fontSize: 9, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", cursor: "pointer" }}
                                    >
                                        {subscribing ? "Sharing…" : "Discuss in Community"}
                                    </button>
                                    <div style={{ display: "flex", flexDirection: "column" }}>
                                        {[
                                            { label: "Run R&D Moat Audit", href: "/advanced" },
                                            { label: "Explore Matching Prospects", href: "/prospects" },
                                            { label: "Fundraising Deal Rooms", href: "/funding" },
                                            { label: "Back to Intel Feed", href: "/news" },
                                        ].map(({ label, href }, i, arr) => (
                                            <button
                                                key={href}
                                                onClick={() => router.push(href)}
                                                style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 0", fontFamily: T.mono, fontSize: 10, color: T.textMuted, background: "transparent", border: "none", borderBottom: i < arr.length - 1 ? borderLine : "none", cursor: "pointer", textAlign: "left" }}
                                                onMouseEnter={e => { (e.currentTarget as HTMLElement).style.color = T.text; }}
                                                onMouseLeave={e => { (e.currentTarget as HTMLElement).style.color = T.textMuted; }}
                                            >
                                                {label}
                                                <ChevronRight size={12} style={{ color: T.textDim, flexShrink: 0 }} />
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </motion.div>
                )}
            </div>
        </DashboardLayout>
    );
}
