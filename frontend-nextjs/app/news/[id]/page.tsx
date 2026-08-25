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
    Target,
    Lock,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { motion } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";

// ─── Design Tokens ────────────────────────────────────────────────────────────
// One accent (gold) is reserved for a single signature use — the top rule on
// the advisory panel and the active tab underline — rather than being smeared
// across every badge. Sentiment reads as a small dot + label, not a filled pill.
const ACCENT = "#F5C563";

const SENTIMENT: Record<string, { color: string; Icon: typeof TrendingUp }> = {
    up: { color: "#5BAF85", Icon: TrendingUp },
    down: { color: "#F43F5E", Icon: TrendingDown },
    flat: { color: "#8A8F9E", Icon: Minus },
};

const SOURCE_COLORS: Record<string, string> = {
    INC42: "#F5C563",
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

    // Helper to parse complex AI note strings cleanly (unchanged logic)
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

    return (
        <DashboardLayout>
            <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
                {/* Top Action Header */}
                <div className="flex items-center justify-between gap-4 mb-8">
                    <button
                        onClick={() => router.push("/news")}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                        <ArrowLeft size={14} />
                        News Feed
                    </button>

                    <div className="flex items-center gap-3">
                        <button
                            onClick={handleShare}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                        >
                            {copied ? <Check size={13} className="text-emerald-500" /> : <Share2 size={13} />}
                            {copied ? "Copied" : "Share"}
                        </button>
                        {article?.url && (
                            <a
                                href={article.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)] border-b border-[var(--border-default)] hover:border-[var(--text-primary)] pb-0.5 transition-colors cursor-pointer"
                            >
                                Read source
                                <ExternalLink size={12} />
                            </a>
                        )}
                    </div>
                </div>

                {loading ? (
                    <div className="flex flex-col items-center justify-center min-h-[320px] gap-3">
                        <RefreshCw size={20} className="animate-spin text-[var(--text-tertiary)]" />
                        <p className="text-[11px] font-mono tracking-widest text-[var(--text-tertiary)] uppercase">
                            Loading
                        </p>
                    </div>
                ) : error || !article ? (
                    <div className="flex flex-col items-center justify-center min-h-[320px] gap-3 text-center">
                        <AlertTriangle size={28} className="text-rose-500" strokeWidth={1.5} />
                        <h3 className="text-sm font-semibold text-[var(--text-primary)]">Article not found</h3>
                        <p className="text-xs text-[var(--text-secondary)] max-w-sm">{error || "The requested article could not be loaded."}</p>
                        <button
                            onClick={() => router.push("/news")}
                            className="mt-2 text-xs font-semibold text-[var(--text-primary)] border-b border-[var(--text-primary)] pb-0.5"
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
                        {/* Meta row — set in mono, like a datestamp/wire tag rather than badge soup */}
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[11px] uppercase tracking-wider text-[var(--text-tertiary)] mb-4">
                            <span className="inline-flex items-center gap-1.5" style={{ color: sourceColor }}>
                                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: sourceColor }} />
                                {article.source}
                            </span>
                            <span className="inline-flex items-center gap-1.5" style={{ color: sentimentColor }}>
                                <SentimentIcon size={12} />
                                {article.sentiment_label || "Neutral"}
                                {scorePct > 0 ? ` · ${scorePct}%` : ""}
                            </span>
                            {article.published_at && (
                                <span className="inline-flex items-center gap-1.5">
                                    <Clock size={12} />
                                    {formatDate(article.published_at)}
                                </span>
                            )}
                        </div>

                        {/* Headline — serif for editorial weight, distinct from the UI chrome */}
                        <h1
                            className="font-serif text-[1.75rem] sm:text-[2.25rem] leading-[1.15] tracking-tight text-[var(--text-primary)] mb-6"
                        >
                            {article.title}
                        </h1>

                        {/* Hero Image */}
                        {article.image_url && (
                            <div className="rounded-lg overflow-hidden border border-[var(--border-subtle)] max-h-[340px] mb-8">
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

                        {/* Summary — plain editorial text, no card chrome needed at this point */}
                        <div className="text-[15px] leading-relaxed text-[var(--text-secondary)] space-y-4 mb-10 pb-10 border-b border-[var(--border-subtle)]">
                            {article.summary ? (
                                article.summary.split("\n\n").map((para, i) => (
                                    <p key={i} className="m-0">
                                        {para}
                                    </p>
                                ))
                            ) : (
                                <p className="italic text-[var(--text-tertiary)] m-0">
                                    No description details provided by the feed source.
                                </p>
                            )}
                        </div>

                        {/* AI STRATEGIC ADVISORY — the one place the accent shows up, as a top rule */}
                        <div className="border-t-2 pt-5" style={{ borderColor: ACCENT }}>
                            <div className="flex items-start justify-between gap-4 mb-6">
                                <div className="flex items-center gap-2">
                                    <Sparkles size={15} style={{ color: ACCENT }} />
                                    <h2 className="text-[13px] font-semibold text-[var(--text-primary)] m-0">
                                        Strategic Advisory
                                    </h2>
                                </div>
                                {!isPro && (
                                    <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-tertiary)]">
                                        Pro
                                    </span>
                                )}
                            </div>

                            {!isPro ? (
                                /* Non-Pro notice — flat, no gradient, no icon bubble */
                                <div className="border border-[var(--border-subtle)] rounded-lg p-6 text-center">
                                    <Lock size={18} className="mx-auto mb-3 text-[var(--text-tertiary)]" strokeWidth={1.5} />
                                    <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-1.5">
                                        This story includes a subscriber-only briefing
                                    </h3>
                                    <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto mb-5 leading-relaxed">
                                        Strategic context, founder recommendations, and risk analysis for this
                                        story, based on your company profile.
                                    </p>
                                    <button
                                        onClick={handleSubscribe}
                                        disabled={subscribing}
                                        className="inline-flex items-center gap-2 px-5 py-2 rounded-md text-xs font-semibold text-black transition-colors cursor-pointer disabled:opacity-50"
                                        style={{ backgroundColor: ACCENT }}
                                    >
                                        {subscribing ? <RefreshCw size={13} className="animate-spin" /> : null}
                                        {subscribing ? "Subscribing…" : "Upgrade to Pro"}
                                    </button>
                                </div>
                            ) : (
                                <div>
                                    {/* Underline tabs, not filled pills */}
                                    <div className="flex items-center gap-6 border-b border-[var(--border-subtle)] mb-5">
                                        {([
                                            { key: "context", label: "Context" },
                                            { key: "recs", label: `Recommendations (${parsedAiNote.recommendations.length})` },
                                            { key: "risks", label: `Risks (${parsedAiNote.risks.length})` },
                                        ] as const).map(tab => (
                                            <button
                                                key={tab.key}
                                                onClick={() => setActiveTab(tab.key)}
                                                className="relative pb-3 text-xs font-medium transition-colors cursor-pointer"
                                                style={{
                                                    color: activeTab === tab.key ? "var(--text-primary)" : "var(--text-tertiary)",
                                                }}
                                            >
                                                {tab.label}
                                                {activeTab === tab.key && (
                                                    <span
                                                        className="absolute left-0 right-0 -bottom-px h-[2px]"
                                                        style={{ backgroundColor: ACCENT }}
                                                    />
                                                )}
                                            </button>
                                        ))}
                                    </div>

                                    {activeTab === "context" && (
                                        <motion.div
                                            key="context"
                                            initial={{ opacity: 0 }}
                                            animate={{ opacity: 1 }}
                                            transition={{ duration: 0.15 }}
                                        >
                                            <p className="text-[13.5px] leading-relaxed text-[var(--text-secondary)] m-0">
                                                {parsedAiNote.strategicContext || "No context analysis available."}
                                            </p>
                                        </motion.div>
                                    )}

                                    {activeTab === "recs" && (
                                        <motion.div
                                            key="recs"
                                            initial={{ opacity: 0 }}
                                            animate={{ opacity: 1 }}
                                            transition={{ duration: 0.15 }}
                                        >
                                            {parsedAiNote.recommendations.length > 0 ? (
                                                <ol className="divide-y divide-[var(--border-subtle)]">
                                                    {parsedAiNote.recommendations.map((rec, i) => (
                                                        <li key={i} className="py-4 first:pt-0 last:pb-0 flex gap-3">
                                                            <span className="font-mono text-[11px] text-[var(--text-tertiary)] pt-0.5 shrink-0 w-4">
                                                                {String(i + 1).padStart(2, "0")}
                                                            </span>
                                                            <div>
                                                                <h4 className="text-[13px] font-semibold text-[var(--text-primary)] m-0 mb-1">
                                                                    {rec.title}
                                                                </h4>
                                                                {rec.body && (
                                                                    <p className="text-[13px] leading-relaxed text-[var(--text-secondary)] m-0">
                                                                        {rec.body}
                                                                    </p>
                                                                )}
                                                            </div>
                                                        </li>
                                                    ))}
                                                </ol>
                                            ) : (
                                                <p className="text-xs italic text-[var(--text-tertiary)] m-0">
                                                    No specific recommendations generated for this story.
                                                </p>
                                            )}
                                        </motion.div>
                                    )}

                                    {activeTab === "risks" && (
                                        <motion.div
                                            key="risks"
                                            initial={{ opacity: 0 }}
                                            animate={{ opacity: 1 }}
                                            transition={{ duration: 0.15 }}
                                        >
                                            {parsedAiNote.risks.length > 0 ? (
                                                <ul className="divide-y divide-[var(--border-subtle)]">
                                                    {parsedAiNote.risks.map((risk, i) => (
                                                        <li key={i} className="py-4 first:pt-0 last:pb-0 flex gap-3">
                                                            <ShieldAlert size={14} className="text-rose-500 shrink-0 mt-0.5" />
                                                            <div>
                                                                <h4 className="text-[13px] font-semibold text-[var(--text-primary)] m-0 mb-1">
                                                                    {risk.title}
                                                                </h4>
                                                                {risk.body && (
                                                                    <p className="text-[13px] leading-relaxed text-[var(--text-secondary)] m-0">
                                                                        {risk.body}
                                                                    </p>
                                                                )}
                                                            </div>
                                                        </li>
                                                    ))}
                                                </ul>
                                            ) : (
                                                <p className="text-xs italic text-[var(--text-tertiary)] m-0">
                                                    No specific risk factors flagged.
                                                </p>
                                            )}
                                        </motion.div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Bottom link — quiet, no button chrome duplicating the top action */}
                        {article.url && (
                            <div className="mt-10 pt-6 border-t border-[var(--border-subtle)] flex items-center justify-between gap-4">
                                <p className="text-xs text-[var(--text-secondary)] m-0">
                                    Full story on {article.source}
                                </p>
                                <a
                                    href={article.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)] border-b border-[var(--border-default)] hover:border-[var(--text-primary)] pb-0.5 transition-colors cursor-pointer"
                                >
                                    Open {article.source}
                                    <ExternalLink size={12} />
                                </a>
                            </div>
                        )}
                    </motion.div>
                )}
            </div>
        </DashboardLayout>
    );
}