"use client";

import React, { useState, useEffect } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { NewsSection } from "@/components/ui/NewsSection";
import { Radio, RefreshCw, ArrowLeft, Globe } from "lucide-react";
import { useRouter } from "next/navigation";

// ─── Design Tokens (matches news/[id], billing, and prospects/[id]) ──────────
const T = {
    gold:         "var(--accent-violet, #FFFFFF)",
    goldMuted:    "var(--accent-soft, rgba(255,255,255,0.09))",
    goldBorder:   "var(--accent-border, rgba(255,255,255,0.28))",
    goldDim:      "var(--text-secondary, #A1A1AA)",
    up:           "#10B981",
    upBg:         "rgba(16, 185, 129,0.08)",
    upBorder:     "rgba(16, 185, 129,0.25)",
    text:         "var(--text-primary)",
    textMuted:    "var(--text-secondary)",
    textDim:      "var(--text-tertiary)",
    border:       "var(--border-default)",
    borderStrong: "var(--border-hover)",
    surface:      "var(--surface-1)",
    card:         "var(--card-bg)",
    mono:         "'DM Mono', monospace",
};

export default function NewsPage() {
    const router = useRouter();
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    if (!mounted) return null;

    const borderLine = `1px solid ${T.border}`;

    return (
        <DashboardLayout>
            <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600&family=Outfit:wght@400;500;600;700;800&display=swap');`}</style>

            <div style={{ width: "100%", padding: "28px 32px 80px", fontFamily: "Outfit, sans-serif" }}>

                {/* ── Page Header ───────────────────────────────────────── */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 16, marginBottom: 28, flexWrap: "wrap", gap: 16 }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.18em" }}>
                            FounderHQ Technologies · Ecosystem Intelligence
                        </span>
                        <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", color: T.text, margin: 0 }}>
                            Ecosystem News & Market Signals
                        </h1>
                        <p style={{ fontSize: 12, color: T.textMuted, margin: 0, lineHeight: 1.5 }}>
                            Real-time syndicated market signals, startup funding rounds, venture trends, and regulatory updates.
                        </p>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, border: borderLine, borderRadius: 12, padding: "6px 14px", background: T.card }}>
                            <span style={{ width: 6, height: 6, borderRadius: "50%", background: T.up, display: "inline-block" }} />
                            <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.12em" }}>
                                50+ Live Feed Sources Monitored
                            </span>
                        </div>

                        <button
                            onClick={() => router.push("/dashboard")}
                            style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 7,
                                padding: "7px 16px",
                                background: "transparent",
                                border: borderLine,
                                color: T.textMuted,
                                fontFamily: T.mono,
                                fontSize: 9,
                                fontWeight: 600,
                                letterSpacing: "0.12em",
                                textTransform: "uppercase",
                                cursor: "pointer",
                                borderRadius: 12,
                                flexShrink: 0,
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
                            <ArrowLeft size={11} /> Dashboard
                        </button>
                    </div>
                </div>

                {/* ── Main News Feed Grid & Section ─────────────────────── */}
                <NewsSection />
            </div>
        </DashboardLayout>
    );
}
