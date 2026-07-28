"use client";
import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Flame, PhoneCall, Zap, ArrowRight, Mail } from "lucide-react";
import { motion } from "framer-motion";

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

export default function AdvancedFeaturesDashboard() {
    const router = useRouter();
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    if (!mounted) return null;

    return (
        <DashboardLayout>
            <div style={{ maxWidth: 1400, margin: "0 auto", padding: "28px 24px 80px", color: T.text }}>
                {/* Header Section */}
                <div style={{ borderBottom: `1px solid ${T.border}`, paddingBottom: 16, marginBottom: 24 }}>
                    <p style={{ fontFamily: T.mono, fontSize: 9, color: T.gold, letterSpacing: "0.18em", textTransform: "uppercase", marginBottom: 6 }}>FOUNDERHQ · ADVANCED</p>
                    <h1 style={{ fontSize: 22, fontWeight: 600, color: T.text, margin: 0, letterSpacing: "-0.02em", fontFamily: "Outfit" }}>Ecosystem Agent Command Suite</h1>
                </div>

                {/* Features Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 max-w-7xl">
                    {/* Card 1: AI Dialer */}
                    <div
                        className="p-6 flex flex-col justify-between transition-all duration-300"
                        style={{
                            background: T.card,
                            border: `1px solid ${T.goldBorder}`,
                            borderRadius: "0px"
                        }}
                    >
                        <div>
                            <div className="flex items-center justify-between mb-6">
                                <div 
                                    className="p-2.5 border"
                                    style={{
                                        background: "var(--surface-1)",
                                        borderColor: T.borderStrong,
                                        color: T.gold,
                                        borderRadius: "0px"
                                    }}
                                >
                                    <PhoneCall size={18} />
                                </div>
                                <span 
                                    className="text-[9px] uppercase tracking-widest font-black px-2 py-0.5 border"
                                    style={{
                                        background: T.upBg,
                                        borderColor: "rgba(91,175,133,0.2)",
                                        color: T.up,
                                        borderRadius: "0px"
                                    }}
                                >
                                    Active
                                </span>
                            </div>
                            <h2 className="text-sm font-black mb-2" style={{ color: T.text, fontFamily: "Outfit" }}>AI Lead Calling</h2>
                            <p className="text-xs leading-relaxed mb-6 font-semibold" style={{ color: T.textMuted }}>
                                Launch autonomous voice agents that place out-bound dials and take in-bound calls. Qualify cold leads, collect developer specifications, compile transactions telemetry, and book qualified meetings on autopilot.
                            </p>
                        </div>
                        
                        <button
                            onClick={() => router.push("/calls")}
                            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 font-black text-xs uppercase tracking-widest border transition-all cursor-pointer"
                            style={{
                                background: "var(--surface-2)",
                                borderColor: T.borderStrong,
                                color: T.text,
                                borderRadius: "0px"
                            }}
                            onMouseEnter={(e) => {
                                e.currentTarget.style.background = "var(--surface-3)";
                            }}
                            onMouseLeave={(e) => {
                                e.currentTarget.style.background = "var(--surface-2)";
                            }}
                        >
                            Launch AI Dialer
                            <ArrowRight size={12} />
                        </button>
                    </div>

                    {/* Card 2: VC Pitch Griller */}
                    <div
                        className="p-6 flex flex-col justify-between transition-all duration-300"
                        style={{
                            background: T.card,
                            border: `1px solid ${T.goldBorder}`,
                            borderRadius: "0px"
                        }}
                    >
                        <div>
                            <div className="flex items-center justify-between mb-6">
                                <div 
                                    className="p-2.5 border"
                                    style={{
                                        background: "var(--surface-1)",
                                        borderColor: T.borderStrong,
                                        color: T.gold,
                                        borderRadius: "0px"
                                    }}
                                >
                                    <Flame size={18} />
                                </div>
                                <span 
                                    className="text-[9px] uppercase tracking-widest font-black px-2 py-0.5 border"
                                    style={{
                                        background: T.goldMuted,
                                        borderColor: T.goldBorder,
                                        color: T.gold,
                                        borderRadius: "0px"
                                    }}
                                >
                                    Simulation Ready
                                </span>
                            </div>
                            <h2 className="text-sm font-black mb-2" style={{ color: T.text, fontFamily: "Outfit" }}>VC Pitch Griller</h2>
                            <p className="text-xs leading-relaxed mb-6 font-semibold" style={{ color: T.textMuted }}>
                                Pit your startup deck, elevator pitch, and business models against aggressive VC partner personas. Battle metrics-focused, growth-obsessed, or product-centric investors. Refine your answers, manage your dilution, and secure a term sheet.
                            </p>
                        </div>

                        <button
                            onClick={() => router.push("/advanced/griller")}
                            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 font-black text-xs uppercase tracking-widest transition-all cursor-pointer"
                            style={{
                                background: T.gold,
                                color: "#000000",
                                fontWeight: "900",
                                border: "none",
                                borderRadius: "0px"
                            }}
                            onMouseEnter={(e) => {
                                e.currentTarget.style.opacity = "0.9";
                            }}
                            onMouseLeave={(e) => {
                                e.currentTarget.style.opacity = "1";
                            }}
                        >
                            Enter Pitch Griller
                            <ArrowRight size={12} />
                        </button>
                    </div>

                    {/* Card 3: Cold Email Campaigns */}
                    <div
                        className="p-6 flex flex-col justify-between transition-all duration-300"
                        style={{
                            background: T.card,
                            border: `1px solid ${T.goldBorder}`,
                            borderRadius: "0px"
                        }}
                    >
                        <div>
                            <div className="flex items-center justify-between mb-6">
                                <div 
                                    className="p-2.5 border"
                                    style={{
                                        background: "var(--surface-1)",
                                        borderColor: T.borderStrong,
                                        color: T.gold,
                                        borderRadius: "0px"
                                    }}
                                >
                                    <Mail size={18} />
                                </div>
                                <span 
                                    className="text-[9px] uppercase tracking-widest font-black px-2 py-0.5 border"
                                    style={{
                                        background: T.goldMuted,
                                        borderColor: T.goldBorder,
                                        color: T.gold,
                                        borderRadius: "0px"
                                    }}
                                >
                                    PRO
                                </span>
                            </div>
                            <h2 className="text-sm font-black mb-2" style={{ color: T.text, fontFamily: "Outfit" }}>Cold Email Campaigns</h2>
                            <p className="text-xs leading-relaxed mb-6 font-semibold" style={{ color: T.textMuted }}>
                                Deploy AI-crafted outbound email campaigns that land in inboxes, not spam. Upload your company profile, select targeted leads, and let our agentic engine generate personalized, conversion-optimized emails dispatched from your own domain.
                            </p>
                        </div>

                        <button
                            onClick={() => router.push("/advanced/cold-email")}
                            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 font-black text-xs uppercase tracking-widest transition-all cursor-pointer"
                            style={{
                                background: T.gold,
                                color: "#000000",
                                fontWeight: "900",
                                border: "none",
                                borderRadius: "0px"
                            }}
                            onMouseEnter={(e) => {
                                e.currentTarget.style.opacity = "0.9";
                            }}
                            onMouseLeave={(e) => {
                                e.currentTarget.style.opacity = "1";
                            }}
                        >
                            Launch Cold Email
                            <ArrowRight size={12} />
                        </button>
                    </div>
                </div>
            </div>
        </DashboardLayout>
    );
}