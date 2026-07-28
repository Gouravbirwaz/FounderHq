"use client";

import React, { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { ArrowLeft, Clock, Shield, Sparkles, ExternalLink, RefreshCw, AlertTriangle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { motion } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";

const T = {
    // Vintage Newspaper Palette
    paper:          "#FAF7F0", // Warm newsprint cream
    ink:            "#121212", // Deep charcoal print ink
    inkMuted:       "#444444", // Editorial body text
    inkDim:         "#666666", // Bylines and dates
    gold:           "#B08A2E", // Vintage brass accent for highlight blocks
    goldBg:         "#FAF1D9", // Warm amber tint
    border:         "#222222", // Strong print separator
    borderLight:    "rgba(0, 0, 0, 0.12)", // Column rules
    up:             "#2E7D32", // Traditional dark green for positive indicators
    down:           "#C62828", // Traditional dark red for negative indicators
    mono:           "'DM Mono', monospace",
    serif:          "Georgia, 'Times New Roman', serif",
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

export default function NewsDetailPage() {
    const params = useParams();
    const router = useRouter();
    const id = params.id as string;
    const { user, refreshUser } = useAuth();
    const isPro = user?.is_pro === true;

    const handleSubscribe = async () => {
        try {
            await apiFetch("/auth/subscribe", { method: "POST" });
            await refreshUser();
        } catch (err) {
            console.error("Subscription failed:", err);
        }
    };

    const [article, setArticle] = useState<ArticleDetail | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!id) return;
        setLoading(true);
        apiFetch(`/market/news/${id}`)
            .then(data => setArticle(data))
            .catch(err => setError(err.message || "Failed to load article detail."))
            .finally(() => setLoading(false));
    }, [id]);

    const formatDate = (dateStr?: string) => {
        if (!dateStr) return "";
        return new Date(dateStr).toLocaleDateString("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
            year: "numeric",
        }).toUpperCase();
    };

    // Helper to format drop cap
    const renderDropCapText = (text: string) => {
        if (!text) return null;
        const firstLetter = text.charAt(0);
        const restOfText = text.slice(1);
        return (
            <span>
                <span style={{
                    float: "left",
                    fontSize: "3.8em",
                    lineHeight: "0.85em",
                    fontWeight: 900,
                    paddingRight: "8px",
                    marginTop: "2px",
                    fontFamily: T.serif,
                    color: T.ink,
                }}>
                    {firstLetter}
                </span>
                {restOfText}
            </span>
        );
    };

    const scoreAbs = Math.abs(article?.sentiment_score ?? 0);
    const scorePct = Math.min(100, Math.round(scoreAbs * 100));

    return (
        <DashboardLayout>
            <div style={{ maxWidth: 940, margin: "0 auto", padding: "24px 16px 64px" }}>
                
                {/* Back Link */}
                <button
                    onClick={() => router.push("/news")}
                    style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        background: "none",
                        border: "none",
                        cursor: "pointer",
                        color: "var(--text-secondary, #8A8F9E)",
                        fontFamily: T.mono,
                        fontSize: 10,
                        fontWeight: 700,
                        letterSpacing: "0.1em",
                        textTransform: "uppercase",
                        padding: 0,
                        marginBottom: 24,
                        transition: "color 0.15s",
                    }}
                    onMouseEnter={e => (e.currentTarget.style.color = "#F5C563")}
                    onMouseLeave={e => (e.currentTarget.style.color = "var(--text-secondary, #8A8F9E)")}
                >
                    <ArrowLeft size={12} />
                    Back to Feed
                </button>

                {loading ? (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: 400, gap: 16 }}>
                        <RefreshCw size={28} className="animate-spin" style={{ color: "#F5C563" }} />
                        <span style={{ fontFamily: T.mono, fontSize: 10, color: "var(--text-secondary, #8A8F9E)", letterSpacing: "0.12em", textTransform: "uppercase" }}>
                            Typesetting Press Edition...
                        </span>
                    </div>
                ) : error || !article ? (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: 400, gap: 12 }}>
                        <AlertTriangle size={32} style={{ color: "#C4675A" }} />
                        <p style={{ fontFamily: T.mono, fontSize: 12, color: "var(--text-primary, #F0EDE6)", margin: 0 }}>TYPESETTING ERROR</p>
                        <p style={{ fontFamily: T.mono, fontSize: 10, color: "var(--text-secondary, #8A8F9E)", margin: 0 }}>{error || "Press release not found."}</p>
                    </div>
                ) : (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.98 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.4 }}
                        style={{
                            background: T.paper,
                            color: T.ink,
                            padding: "40px 48px",
                            border: `3px double ${T.border}`,
                            boxShadow: "0 24px 64px rgba(0,0,0,0.4)",
                            fontFamily: T.serif,
                            position: "relative",
                        }}
                    >
                        {/* Newspaper Banner Masthead */}
                        <div style={{ textAlign: "center", borderBottom: `4px double ${T.border}`, paddingBottom: 12, marginBottom: 20 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", fontFamily: T.mono, fontSize: 9, fontWeight: 700, letterSpacing: "0.15em", color: T.inkDim, textTransform: "uppercase", paddingBottom: 8 }}>
                                <span>VOL. IX · NO. 182</span>
                                <span>FOUNDERHQ DAILY PRESS</span>
                                <span>EST. 2026</span>
                            </div>
                            
                            <h1 style={{
                                fontFamily: T.serif,
                                fontSize: "clamp(32px, 5.5vw, 56px)",
                                fontWeight: 900,
                                textTransform: "uppercase",
                                letterSpacing: "-0.02em",
                                color: T.ink,
                                margin: "12px 0 8px",
                                lineHeight: 0.9,
                                borderTop: `1px solid ${T.border}`,
                                borderBottom: `1px solid ${T.border}`,
                                padding: "16px 0",
                            }}>
                                The Founder Chronicle
                            </h1>

                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontFamily: T.mono, fontSize: 9, fontWeight: 700, color: T.inkDim, paddingTop: 8 }}>
                                <span>{formatDate(article.published_at)}</span>
                                <span style={{ letterSpacing: "0.05em" }}>SPECIAL INTEL EDITION</span>
                                <span>PRICE: 0.00 BTC</span>
                            </div>
                        </div>

                        {/* Front Page Headline */}
                        <h2 style={{
                            fontFamily: T.serif,
                            fontSize: "clamp(24px, 3.5vw, 36px)",
                            fontWeight: 800,
                            lineHeight: 1.15,
                            letterSpacing: "-0.01em",
                            color: T.ink,
                            margin: "0 0 16px",
                            textAlign: "left",
                        }}>
                            {article.title}
                        </h2>

                        {/* Sub-headline/Deck */}
                        <p style={{
                            fontFamily: T.serif,
                            fontSize: 16,
                            fontStyle: "italic",
                            color: T.inkMuted,
                            margin: "0 0 24px",
                            lineHeight: 1.4,
                            borderBottom: `1px solid ${T.borderLight}`,
                            paddingBottom: 16,
                        }}>
                            Ecosystem intelligence reports verify new structural shifts at {article.source}. Analysts project immediate operations impact for all stakeholders.
                        </p>

                        {/* Bylines and Meta */}
                        <div style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            borderBottom: `2px solid ${T.border}`,
                            paddingBottom: 10,
                            marginBottom: 24,
                            fontFamily: T.mono,
                            fontSize: 9,
                            fontWeight: 700,
                            letterSpacing: "0.1em",
                            color: T.inkDim,
                        }}>
                            <span>BY FOUNDERHQ EDITORIAL BOARD</span>
                            <span>SOURCE: {article.source.toUpperCase()}</span>
                        </div>

                        {/* Main Body (Split into Columns) */}
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 300px", gap: 32, alignItems: "start" }}>
                            
                            {/* Column 1: News Text */}
                            <div>
                                {article.image_url && (
                                    <div style={{
                                        marginBottom: 20,
                                        border: `1px solid ${T.border}`,
                                        padding: 4,
                                        background: T.paper,
                                    }}>
                                        <img
                                            src={article.image_url}
                                            alt=""
                                            style={{ width: "100%", height: 240, objectFit: "cover", display: "block", filter: "grayscale(100%) contrast(110%)" }}
                                        />
                                        <div style={{
                                            fontFamily: T.serif,
                                            fontSize: 10,
                                            fontStyle: "italic",
                                            color: T.inkDim,
                                            marginTop: 6,
                                            textAlign: "left",
                                            lineHeight: 1.3,
                                        }}>
                                            Fig 1.1: Visual record associated with {article.source} press announcement. Captured via scanner feeds.
                                        </div>
                                    </div>
                                )}

                                <div style={{
                                    columnCount: 2,
                                    columnGap: 24,
                                    columnRule: `1px solid ${T.borderLight}`,
                                    textAlign: "justify",
                                    fontSize: 13.5,
                                    lineHeight: 1.7,
                                    color: T.inkMuted,
                                }}>
                                    {renderDropCapText(article.summary || "No description details provided by the feed source.")}
                                    
                                    <div style={{ display: "inline-block", width: "100%", marginTop: 16 }}>
                                        <a
                                            href={article.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            style={{
                                                display: "inline-flex",
                                                alignItems: "center",
                                                gap: 4,
                                                color: T.gold,
                                                fontFamily: T.mono,
                                                fontSize: 10,
                                                fontWeight: 700,
                                                textDecoration: "none",
                                                borderBottom: `1px solid ${T.gold}`,
                                            }}
                                        >
                                            CONTINUED ON PAGE {article.source.toUpperCase()}
                                            <ExternalLink size={10} />
                                        </a>
                                    </div>
                                </div>
                            </div>

                            {/* Column 2: Editorial Opinion & AI Advisory (Traditional Columnist Style Box) */}
                            <div style={{
                                borderLeft: `2px solid ${T.border}`,
                                paddingLeft: 24,
                                display: "flex",
                                flexDirection: "column",
                                gap: 20,
                            }}>
                                
                                {/* ADVISORY COLUMNIST HEADER */}
                                <div style={{ borderBottom: `1px solid ${T.border}`, paddingBottom: 6 }}>
                                    <h3 style={{
                                        fontFamily: T.serif,
                                        fontSize: 15,
                                        fontWeight: 900,
                                        textTransform: "uppercase",
                                        letterSpacing: "0.02em",
                                        color: T.ink,
                                        margin: 0,
                                    }}>
                                        AI advisory
                                    </h3>
                                    <span style={{ fontFamily: T.mono, fontSize: 8, color: T.inkDim, letterSpacing: "0.1em", textTransform: "uppercase" }}>
                                        Strategic Impact Report
                                    </span>
                                </div>

                                <div style={{
                                    background: T.goldBg,
                                    border: `1px solid ${T.border}`,
                                    padding: 20,
                                    position: "relative",
                                }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
                                        <Sparkles size={14} style={{ color: T.gold }} />
                                        <span style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 900, letterSpacing: "0.12em", color: T.gold, textTransform: "uppercase" }}>
                                            INTELLIGENCE CORNER
                                        </span>
                                    </div>
                                    {!isPro ? (
                                        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                                            <p style={{
                                                fontFamily: T.serif,
                                                fontSize: 13,
                                                lineHeight: 1.5,
                                                color: T.inkMuted,
                                                margin: 0,
                                            }}>
                                                Get customized strategic guidance and risk warnings tailored to your profile.
                                            </p>
                                            <button
                                                onClick={handleSubscribe}
                                                style={{
                                                    background: T.ink,
                                                    color: T.paper,
                                                    border: "none",
                                                    fontFamily: T.mono,
                                                    fontSize: 9,
                                                    fontWeight: 900,
                                                    padding: "10px 14px",
                                                    cursor: "pointer",
                                                    textTransform: "uppercase",
                                                    letterSpacing: "0.08em",
                                                    transition: "opacity 0.2s",
                                                    width: "100%",
                                                    textAlign: "center",
                                                }}
                                                onMouseEnter={e => e.currentTarget.style.opacity = "0.85"}
                                                onMouseLeave={e => e.currentTarget.style.opacity = "1"}
                                            >
                                                Subscribe to Pro
                                            </button>
                                        </div>
                                    ) : (
                                        <p style={{
                                            fontFamily: T.serif,
                                            fontSize: 13,
                                            lineHeight: 1.65,
                                            color: T.ink,
                                            margin: 0,
                                            fontStyle: "italic",
                                        }}>
                                            "{article.ai_note}"
                                        </p>
                                    )}
                                </div>

                                {/* Sentiment assessment block */}
                                <div style={{ border: `1px dashed ${T.border}`, padding: 16 }}>
                                    <span style={{ display: "block", fontFamily: T.mono, fontSize: 8, fontWeight: 700, letterSpacing: "0.1em", color: T.inkDim, textTransform: "uppercase", marginBottom: 6 }}>
                                        SENTIMENT SCAN
                                    </span>
                                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                                        <span style={{
                                            fontFamily: T.mono,
                                            fontSize: 11,
                                            fontWeight: 900,
                                            color: article.sentiment_label === "positive" ? T.up : article.sentiment_label === "negative" ? T.down : T.inkMuted,
                                            textTransform: "uppercase",
                                        }}>
                                            {article.sentiment_label || "NEUTRAL"}
                                        </span>
                                        <span style={{ fontSize: 10, color: T.inkDim }}>({scorePct}%)</span>
                                    </div>
                                    <div style={{ height: 2, background: "rgba(0,0,0,0.1)", width: "100%" }}>
                                        <div style={{ height: "100%", width: `${scorePct}%`, background: T.ink }} />
                                    </div>
                                </div>

                            </div>
                        </div>

                        {/* Footer Rules */}
                        <div style={{
                            borderTop: `1px solid ${T.border}`,
                            marginTop: 32,
                            paddingTop: 16,
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            fontFamily: T.mono,
                            fontSize: 8,
                            color: T.inkDim,
                            letterSpacing: "0.05em",
                        }}>
                            <span>CLASSIFIED NEWS SCAN · ALL SIGNALS VERIFIED</span>
                            <span>PAGE 1 OF 1</span>
                        </div>

                    </motion.div>
                )}
            </div>
        </DashboardLayout>
    );
}