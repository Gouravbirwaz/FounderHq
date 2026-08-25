"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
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
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { motion } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";

// ─── Design Tokens ────────────────────────────────────────────────────────────
// FounderHQ system: near-black base, single amber-gold accent, zero radius,
// Georgia serif for headings, DM Mono uppercase for labels.
//
// IMPORTANT: every var() below carries an explicit fallback. Without one, an
// unresolved CSS custom property makes the whole declaration invalid — text
// and borders silently fall back to black-on-black. That was the actual bug:
// the meta row, dates, dividers, and empty-state copy weren't "unstyled",
// they were invisible.
const ACCENT = "#F5C563";
const ACCENT_DIM = "#B8892A";

const TOKENS = {
    bg: "var(--bg-primary, #0B0908)",
    bgPanel: "var(--bg-secondary, #14110D)",
    textPrimary: "var(--text-primary, #F2EEE6)",
    textSecondary: "var(--text-secondary, #B4AEA2)",
    textTertiary: "var(--text-tertiary, #726B5E)",
    borderSubtle: "var(--border-subtle, #221E18)",
    borderDefault: "var(--border-default, #35302A)",
};

const SENTIMENT: Record<string, { color: string; Icon: typeof TrendingUp }> = {
    up: { color: "#5BAF85", Icon: TrendingUp },
    down: { color: "#F43F5E", Icon: TrendingDown },
    flat: { color: "#8A8F9E", Icon: Minus },
};

const SOURCE_COLORS: Record<string, string> = {
    INC42: ACCENT,
    YOURSTORY: "#5BAF85",
    TECHCRUNCH: "#22D3EE",
    CNBC: "#F43F5E",
    REUTERS: "#FB923C",
    BLOOMBERG: "#A855F7",
};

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
}

interface ParsedItem {
    title: string;
    body: string;
}

interface ParsedAiNote {
    strategicContext: string;
    recommendations: ParsedItem[];
    risks: ParsedItem[];
}

export default function NewsDetailPage() {
    const params = useParams();
    const router = useRouter();
    const id = params.id as string;
    const { user, refreshUser } = useAuth();
    const isPro = user?.is_pro === true;

    const [article, setArticle] = useState<ArticleDetail | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [copied, setCopied] = useState(false);
    const [subscribing, setSubscribing] = useState(false);
    const [activeTab, setActiveTab] = useState<"context" | "recs" | "risks">("context");

    useEffect(() => {
        if (!id) return;
        setLoading(true);
        apiFetch(`/market/news/${id}`)
            .then(data => setArticle(data))
            .catch(err => setError(err.message || "Failed to load article detail."))
            .finally(() => setLoading(false));
    }, [id]);

    const handleSubscribe = async () => {
        setSubscribing(true);
        try {
            await apiFetch("/auth/subscribe", { method: "POST" });
            await refreshUser();
        } catch (err) {
            console.error("Subscription failed:", err);
        } finally {
            setSubscribing(false);
        }
    };

    const handleShare = () => {
        if (typeof window !== "undefined") {
            navigator.clipboard.writeText(window.location.href);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        }
    };

    const formatDate = (dateStr?: string) => {
        if (!dateStr) return "";
        try {
            return new Date(dateStr).toLocaleDateString("en-US", {
                weekday: "short",
                month: "short",
                day: "numeric",
                year: "numeric",
            });
        } catch {
            return dateStr;
        }
    };

    const parsedAiNote = useMemo<ParsedAiNote>(() => {
        if (!article?.ai_note) {
            return { strategicContext: "", recommendations: [], risks: [] };
        }

        const text = article.ai_note.replace(/""/g, '"').trim();

        let strategicContext = "";
        const recommendations: ParsedItem[] = [];
        const risks: ParsedItem[] = [];

        const contextMatch = text.match(/(?:Strategic Context|STRATEGIC CONTEXT)[\s":*]*([\s\S]*?)(?=(?:Key Recommendations|KEY RECOMMENDATIONS|Risk & Market Outlook|RISK & MARKET OUTLOOK|$))/i);
        const recsMatch = text.match(/(?:Key Recommendations|KEY RECOMMENDATIONS)[\s":*]*([\s\S]*?)(?=(?:Risk & Market Outlook|RISK & MARKET OUTLOOK|$))/i);
        const risksMatch = text.match(/(?:Risk & Market Outlook|RISK & MARKET OUTLOOK)[\s":*]*([\s\S]*?)$/i);

        if (contextMatch && contextMatch[1]) {
            strategicContext = contextMatch[1].replace(/^["\s:*]+|["\s:*]+$/g, "").trim();
        }

        const parseItems = (block: string): ParsedItem[] => {
            if (!block) return [];
            const items: ParsedItem[] = [];
            const lines = block.split(/\n+/).filter(l => l.trim().length > 0);

            let curTitle = "";
            let curBody = "";

            for (const line of lines) {
                const trimmed = line.trim();
                const titleMatch = trimmed.match(/^(?:[\d•\-*]+\.?\s*)?(?:"([^"]+)"|\*\*([^*]+)\*\*|([A-Z][A-Za-z0-9\s&,–—\-]{3,50}:))(?:\s*[-–—:]\s*|\s+)?([\s\S]*)$/);

                if (titleMatch) {
                    if (curTitle) {
                        items.push({ title: curTitle, body: curBody.trim() });
                    }
                    curTitle = (titleMatch[1] || titleMatch[2] || titleMatch[3] || "").replace(/:$/, "").trim();
                    curBody = titleMatch[4] || "";
                } else {
                    if (curTitle) {
                        curBody += (curBody ? " " : "") + trimmed;
                    } else {
                        const parts = trimmed.split(/[-–—:]\s+/);
                        if (parts.length > 1) {
                            items.push({
                                title: parts[0].replace(/^[\d•\-*"\s]+|["\s]+$/g, ""),
                                body: parts.slice(1).join(" ").replace(/^["\s]+|["\s]+$/g, ""),
                            });
                        } else {
                            items.push({
                                title: "Strategic Point",
                                body: trimmed.replace(/^[\d•\-*"\s]+|["\s]+$/g, ""),
                            });
                        }
                    }
                }
            }
            if (curTitle) {
                items.push({ title: curTitle, body: curBody.trim() });
            }
            return items;
        };

        if (recsMatch && recsMatch[1]) {
            recommendations.push(...parseItems(recsMatch[1]));
        }
        if (risksMatch && risksMatch[1]) {
            risks.push(...parseItems(risksMatch[1]));
        }

        if (!strategicContext && recommendations.length === 0 && risks.length === 0) {
            strategicContext = text;
        }

        return { strategicContext, recommendations, risks };
    }, [article?.ai_note]);

    const sentiment = (article?.sentiment_label || "neutral").toLowerCase();
    const isPositive = sentiment === "positive" || sentiment === "bullish";
    const isNegative = sentiment === "negative" || sentiment === "bearish";
    const sKey = isPositive ? "up" : isNegative ? "down" : "flat";
    const SentimentIcon = SENTIMENT[sKey].Icon;
    const sentimentColor = SENTIMENT[sKey].color;

    const scoreAbs = Math.abs(article?.sentiment_score ?? 0);
    const scorePct = Math.min(100, Math.round(scoreAbs * 100));

    const sourceUpper = (article?.source || "MARKET").toUpperCase();
    const sourceColor = SOURCE_COLORS[sourceUpper] || ACCENT;

    const tabs = [
        { key: "context" as const, label: "Context" },
        { key: "recs" as const, label: `Recommendations (${parsedAiNote.recommendations.length})` },
        { key: "risks" as const, label: `Risks (${parsedAiNote.risks.length})` },
    ];

    return (
        <DashboardLayout>
            <div
                className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-10 font-sans"
                style={{ backgroundColor: TOKENS.bg, color: TOKENS.textPrimary }}
            >
                {/* Top Action Header */}
                <div
                    className="flex items-center justify-between gap-4 mb-8 pb-4"
                    style={{ borderBottom: `1px solid ${TOKENS.borderSubtle}` }}
                >
                    <button
                        onClick={() => router.push("/news")}
                        className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider transition-colors cursor-pointer"
                        style={{ color: TOKENS.textSecondary }}
                    >
                        <ArrowLeft size={13} />
                        News Feed
                    </button>

                    <div className="flex items-center gap-5">
                        <button
                            onClick={handleShare}
                            className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider transition-colors cursor-pointer"
                            style={{ color: copied ? "#5BAF85" : TOKENS.textSecondary }}
                        >
                            {copied ? <Check size={12} /> : <Share2 size={12} />}
                            {copied ? "Copied" : "Share"}
                        </button>
                        {article?.url && (
                            <a
                                href={article.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider pb-0.5 transition-colors cursor-pointer"
                                style={{ color: TOKENS.textPrimary, borderBottom: `1px solid ${TOKENS.borderDefault}` }}
                            >
                                Read Source
                                <ExternalLink size={11} />
                            </a>
                        )}
                    </div>
                </div>

                {loading ? (
                    <div className="flex flex-col items-center justify-center min-h-[320px] gap-3">
                        <RefreshCw size={20} className="animate-spin" style={{ color: TOKENS.textTertiary }} />
                        <p className="text-[11px] font-mono tracking-widest uppercase" style={{ color: TOKENS.textTertiary }}>
                            Loading
                        </p>
                    </div>
                ) : error || !article ? (
                    <div className="flex flex-col items-center justify-center min-h-[320px] gap-3 text-center">
                        <AlertTriangle size={28} className="text-rose-500" strokeWidth={1.5} />
                        <h3 className="text-sm font-semibold" style={{ color: TOKENS.textPrimary }}>Article not found</h3>
                        <p className="text-xs max-w-sm" style={{ color: TOKENS.textSecondary }}>{error || "The requested article could not be loaded."}</p>
                        <button
                            onClick={() => router.push("/news")}
                            className="mt-2 text-[11px] font-mono uppercase tracking-wider pb-0.5"
                            style={{ color: TOKENS.textPrimary, borderBottom: `1px solid ${TOKENS.textPrimary}` }}
                        >
                            Return to News Feed
                        </button>
                    </div>
                ) : (
                    <motion.div
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2 }}
                    >
                        {/* Meta row — mono wire-tag styling, on its own bordered strip so it can never disappear into the body copy */}
                        <div
                            className="flex flex-wrap items-center gap-x-5 gap-y-2 mb-5 pb-4"
                            style={{ borderBottom: `1px solid ${TOKENS.borderSubtle}` }}
                        >
                            <span
                                className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider"
                                style={{ color: sourceColor }}
                            >
                                <span className="w-1.5 h-1.5" style={{ backgroundColor: sourceColor }} />
                                {article.source}
                            </span>
                            <span
                                className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider"
                                style={{ color: sentimentColor }}
                            >
                                <SentimentIcon size={12} />
                                {article.sentiment_label || "Neutral"}
                                {scorePct > 0 ? ` · ${scorePct}%` : ""}
                            </span>
                            {article.published_at && (
                                <span
                                    className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider"
                                    style={{ color: TOKENS.textTertiary }}
                                >
                                    <Clock size={12} />
                                    {formatDate(article.published_at)}
                                </span>
                            )}
                        </div>

                        {/* Headline — Georgia serif for editorial weight */}
                        <h1
                            className="font-serif text-[1.75rem] sm:text-[2.25rem] leading-[1.15] tracking-tight mb-6"
                            style={{ color: TOKENS.textPrimary }}
                        >
                            {article.title}
                        </h1>

                        {/* Hero Image — zero radius, per system */}
                        {article.image_url && (
                            <div
                                className="overflow-hidden max-h-[340px] mb-8"
                                style={{ border: `1px solid ${TOKENS.borderSubtle}` }}
                            >
                                <img
                                    src={article.image_url}
                                    alt={article.title}
                                    className="w-full h-full object-cover max-h-[340px] block"
                                    onError={(e) => {
                                        (e.currentTarget.parentElement as HTMLElement).style.display = "none";
                                    }}
                                />
                            </div>
                        )}

                        {/* Summary */}
                        <div
                            className="text-[15px] leading-relaxed space-y-4 mb-10 pb-10"
                            style={{ color: TOKENS.textSecondary, borderBottom: `1px solid ${TOKENS.borderSubtle}` }}
                        >
                            {article.summary ? (
                                article.summary.split("\n\n").map((para, i) => (
                                    <p key={i} className="m-0">
                                        {para}
                                    </p>
                                ))
                            ) : (
                                <p className="italic m-0" style={{ color: TOKENS.textTertiary }}>
                                    No description details provided by the feed source.
                                </p>
                            )}
                        </div>

                        {/* AI STRATEGIC ADVISORY — now a real panel: bordered card with its own surface color, not floating text */}
                        <div style={{ border: `1px solid ${TOKENS.borderSubtle}`, borderTop: `2px solid ${ACCENT}` }}>
                            <div
                                className="flex items-start justify-between gap-4 px-6 py-5"
                                style={{ backgroundColor: TOKENS.bgPanel, borderBottom: `1px solid ${TOKENS.borderSubtle}` }}
                            >
                                <div className="flex items-center gap-2">
                                    <Sparkles size={15} style={{ color: ACCENT }} />
                                    <h2 className="text-[13px] font-mono uppercase tracking-wider font-semibold m-0" style={{ color: TOKENS.textPrimary }}>
                                        Strategic Advisory
                                    </h2>
                                </div>
                                {!isPro && (
                                    <span
                                        className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5"
                                        style={{ color: ACCENT_DIM, border: `1px solid ${ACCENT_DIM}` }}
                                    >
                                        Pro
                                    </span>
                                )}
                            </div>

                            {!isPro ? (
                                <div className="p-8 text-center">
                                    <Lock size={18} className="mx-auto mb-3" style={{ color: TOKENS.textTertiary }} strokeWidth={1.5} />
                                    <h3 className="text-sm font-semibold mb-1.5" style={{ color: TOKENS.textPrimary }}>
                                        This story includes a subscriber-only briefing
                                    </h3>
                                    <p className="text-xs max-w-sm mx-auto mb-5 leading-relaxed" style={{ color: TOKENS.textSecondary }}>
                                        Strategic context, founder recommendations, and risk analysis for this
                                        story, based on your company profile.
                                    </p>
                                    <button
                                        onClick={handleSubscribe}
                                        disabled={subscribing}
                                        className="inline-flex items-center gap-2 px-5 py-2 text-[11px] font-mono uppercase tracking-wider font-semibold text-black transition-opacity cursor-pointer disabled:opacity-50"
                                        style={{ backgroundColor: ACCENT }}
                                    >
                                        {subscribing ? <RefreshCw size={13} className="animate-spin" /> : null}
                                        {subscribing ? "Subscribing…" : "Upgrade to Pro"}
                                    </button>
                                </div>
                            ) : (
                                <div className="px-6 py-6">
                                    {/* Underline tabs — active tab gets a filled label + gold rule so it reads at a glance */}
                                    <div className="flex items-center gap-6 mb-6" style={{ borderBottom: `1px solid ${TOKENS.borderSubtle}` }}>
                                        {tabs.map(tab => {
                                            const active = activeTab === tab.key;
                                            return (
                                                <button
                                                    key={tab.key}
                                                    onClick={() => setActiveTab(tab.key)}
                                                    className="relative pb-3 text-[11px] font-mono uppercase tracking-wider font-semibold transition-colors cursor-pointer"
                                                    style={{ color: active ? TOKENS.textPrimary : TOKENS.textTertiary }}
                                                >
                                                    {tab.label}
                                                    {active && (
                                                        <span
                                                            className="absolute left-0 right-0 -bottom-px h-[2px]"
                                                            style={{ backgroundColor: ACCENT }}
                                                        />
                                                    )}
                                                </button>
                                            );
                                        })}
                                    </div>

                                    {activeTab === "context" && (
                                        <motion.div key="context" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
                                            <p className="text-[13.5px] leading-relaxed m-0" style={{ color: TOKENS.textSecondary }}>
                                                {parsedAiNote.strategicContext || "No context analysis available."}
                                            </p>
                                        </motion.div>
                                    )}

                                    {activeTab === "recs" && (
                                        <motion.div key="recs" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
                                            {parsedAiNote.recommendations.length > 0 ? (
                                                <ol className="space-y-4">
                                                    {parsedAiNote.recommendations.map((rec, i) => (
                                                        <li
                                                            key={i}
                                                            className="flex gap-3 pb-4"
                                                            style={{ borderBottom: i < parsedAiNote.recommendations.length - 1 ? `1px solid ${TOKENS.borderSubtle}` : "none" }}
                                                        >
                                                            <span className="font-mono text-[11px] pt-0.5 shrink-0 w-5" style={{ color: ACCENT_DIM }}>
                                                                {String(i + 1).padStart(2, "0")}
                                                            </span>
                                                            <div>
                                                                <h4 className="text-[13px] font-semibold m-0 mb-1" style={{ color: TOKENS.textPrimary }}>
                                                                    {rec.title}
                                                                </h4>
                                                                {rec.body && (
                                                                    <p className="text-[13px] leading-relaxed m-0" style={{ color: TOKENS.textSecondary }}>
                                                                        {rec.body}
                                                                    </p>
                                                                )}
                                                            </div>
                                                        </li>
                                                    ))}
                                                </ol>
                                            ) : (
                                                <p className="text-xs italic m-0" style={{ color: TOKENS.textTertiary }}>
                                                    No specific recommendations generated for this story.
                                                </p>
                                            )}
                                        </motion.div>
                                    )}

                                    {activeTab === "risks" && (
                                        <motion.div key="risks" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
                                            {parsedAiNote.risks.length > 0 ? (
                                                <ul className="space-y-4">
                                                    {parsedAiNote.risks.map((risk, i) => (
                                                        <li
                                                            key={i}
                                                            className="flex gap-3 pb-4"
                                                            style={{ borderBottom: i < parsedAiNote.risks.length - 1 ? `1px solid ${TOKENS.borderSubtle}` : "none" }}
                                                        >
                                                            <ShieldAlert size={14} className="text-rose-500 shrink-0 mt-0.5" />
                                                            <div>
                                                                <h4 className="text-[13px] font-semibold m-0 mb-1" style={{ color: TOKENS.textPrimary }}>
                                                                    {risk.title}
                                                                </h4>
                                                                {risk.body && (
                                                                    <p className="text-[13px] leading-relaxed m-0" style={{ color: TOKENS.textSecondary }}>
                                                                        {risk.body}
                                                                    </p>
                                                                )}
                                                            </div>
                                                        </li>
                                                    ))}
                                                </ul>
                                            ) : (
                                                <p className="text-xs italic m-0" style={{ color: TOKENS.textTertiary }}>
                                                    No specific risk factors flagged.
                                                </p>
                                            )}
                                        </motion.div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Bottom link */}
                        {article.url && (
                            <div className="mt-10 pt-6 flex items-center justify-between gap-4" style={{ borderTop: `1px solid ${TOKENS.borderSubtle}` }}>
                                <p className="text-xs m-0" style={{ color: TOKENS.textSecondary }}>
                                    Full story on {article.source}
                                </p>
                                <a
                                    href={article.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider pb-0.5 transition-colors cursor-pointer"
                                    style={{ color: TOKENS.textPrimary, borderBottom: `1px solid ${TOKENS.borderDefault}` }}
                                >
                                    Open {article.source}
                                    <ExternalLink size={11} />
                                </a>
                            </div>
                        )}
                    </motion.div>
                )}
            </div>
        </DashboardLayout>
    );
}