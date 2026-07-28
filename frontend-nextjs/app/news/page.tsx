"use client";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { NewsSection } from "@/components/ui/NewsSection";
import { Radio } from "lucide-react";
import { useTheme } from "next-themes";
import * as React from "react";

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

export default function NewsPage() {
    const { resolvedTheme } = useTheme();
    const [mounted, setMounted] = React.useState(false);

    React.useEffect(() => {
        setMounted(true);
    }, []);

    if (!mounted) return null;

    return (
        <DashboardLayout>
            <div className="max-w-7xl mx-auto space-y-6 p-6" suppressHydrationWarning>
                {/* Header Section */}
                <div 
                    className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6 pb-4"
                    style={{ borderBottom: `1px solid ${T.goldBorder}` }}
                >
                    <div>
                        <h1 
                            className="text-2xl md:text-3xl font-black tracking-tight leading-none"
                            style={{ color: T.text, fontFamily: "Outfit" }}
                        >
                            Ecosystem News Feed
                        </h1>
                        <p className="text-xs font-bold mt-2" style={{ color: T.textMuted }}>
                            Real-time market signal scanning, startup funding updates, and developer trends.
                        </p>
                    </div>

                    <div className="flex flex-col items-end gap-2 text-right">
                        <div 
                            className="flex items-center gap-2.5 px-4 py-2.5 rounded-2xl transition-all shadow-sm"
                            style={{ 
                                backgroundColor: T.goldMuted, 
                                border: `1px solid ${T.goldBorder}` 
                            }}
                        >
                            <Radio size={16} className="animate-pulse" style={{ color: T.gold }} />
                            <span 
                                className="text-[10px] font-black uppercase tracking-widest"
                                style={{ color: T.gold }}
                            >
                                Scanning 50+ Sources
                            </span>
                        </div>
                        <p 
                            className="text-[9px] font-black uppercase tracking-[0.2em] opacity-60"
                            style={{ color: T.textDim }}
                        >
                            Last sync: Just now
                        </p>
                    </div>
                </div>

                {/* News Feed — card grid */}
                <NewsSection />
            </div>
        </DashboardLayout>
    );
}
