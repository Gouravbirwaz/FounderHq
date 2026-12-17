"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import {
    Flame,
    PhoneCall,
    Mail,
    ArrowLeft,
    ChevronRight,
    Shield,
    Cpu,
    Activity,
    Lock,
    ExternalLink,
    Zap,
    Brain,
    Sparkles,
} from "lucide-react";

// ─── Design Tokens (matches billing, news/[id], and prospects/[id]) ──────────
const T = {
    gold:         "var(--accent-violet, #FFFFFF)",
    goldMuted:    "var(--accent-soft, rgba(255,255,255,0.09))",
    goldBorder:   "var(--accent-border, rgba(255,255,255,0.28))",
    goldDim:      "var(--text-secondary, #A1A1AA)",
    up:           "#10B981",
    upBg:         "rgba(16, 185, 129,0.08)",
    upBorder:     "rgba(16, 185, 129,0.25)",
    warn:         "var(--text-secondary, #A1A1AA)",
    warnBg:       "rgba(196,160,58,0.08)",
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

// ─── SectionLabel ────────────────────────────────────────────────────────────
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

export default function AdvancedFeaturesDashboard() {
    const router = useRouter();
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    if (!mounted) return null;

    const borderLine   = `1px solid ${T.border}`;
    const borderStrong = `1px solid ${T.borderStrong}`;

    const agentSuites = [
        {
            id: "operator-agent",
            icon: Sparkles,
            badge: "Dynamic @Tag Agent",
            badgeStyle: { color: T.gold, background: T.goldMuted, border: `1px solid ${T.goldBorder}`, borderRadius: 12 },
            title: "FounderHQ Dynamic Operator Agent",
            tagline: "Tag @leads, @email, @vendors, @vault, @safe & @schedule to execute real workflows.",
            description: "Attach any FounderHQ capability using @tags before chatting. The agent inspects your real workspace data, runs safe tasks immediately, and prepares confirmation cards before sending external emails, RFQs, or SAFE drafts.",
            capabilities: [
                "@Tag routing across Prospects, Cold Email, Vendors, Vault, SAFE & Schedule",
                "Interactive Preview & Confirm execution cards for external actions",
                "Step-by-step proactive guidance & deep links into workspace tools",
                "Plan-aware metering (Free daily turns vs Pro multi-tag chaining)",
            ],
            route: "/agent",
            cta: "Open Operator Agent",
            primary: true,
        },
        {
            id: "voice",
            icon: PhoneCall,
            badge: "Active Engine",
            badgeStyle: { color: T.up, background: T.upBg, border: `1px solid ${T.upBorder}`, borderRadius: 12 },
            title: "AI Voice Dialer & Lead Calling",
            tagline: "Autonomous voice qualification & real-time inbound call dispatch.",
            description: "Deploy conversational voice agents capable of running outbound qualification campaigns and handling inbound queries. Features ultra-low latency response cycles, live sentiment analysis, and calendar booking.",
            capabilities: [
                "Ultra-low latency conversational voice synthesis (<400ms)",
                "Live lead qualification, telemetry collection & call recording",
                "Automated meeting scheduling directly onto founder calendar",
                "Direct CRM synchronization & transcript classification",
            ],
            route: "/calls",
            cta: "Launch Voice Command Desk",
            primary: false,
        },
        {
            id: "griller",
            icon: Flame,
            badge: "Simulation Ready",
            badgeStyle: { color: T.gold, background: T.goldMuted, border: `1px solid ${T.goldBorder}`, borderRadius: 12 },
            title: "VC Pitch Griller & Term Sheet Sim",
            tagline: "Adversarial sparring with tier-1 venture partner personas.",
            description: "Stress-test your pitch deck, elevator pitch, and financial unit economics against aggressive VC personas. Spar with metrics-focused, growth-obsessed, or product-centric partners to refine valuation defenses.",
            capabilities: [
                "Adversarial VC personas (Micro-VC, Growth Partner, Seed Angel)",
                "Live valuation, dilution & financial covenants stress-testing",
                "Multi-dimensional scoring: Market, Product, Financials, Team",
                "Full term sheet generator & weakness diagnostic report",
            ],
            route: "/advanced/griller",
            cta: "Enter Pitch Griller",
            primary: true,
        },
        {
            id: "rnd",
            icon: Brain,
            badge: "Multi-Agent Engine",
            badgeStyle: { color: T.up, background: T.upBg, border: `1px solid ${T.upBorder}`, borderRadius: 12 },
            title: "R&D Multi-Agent Research Intelligence",
            tagline: "Asynchronous supervisor-led market, competitor, financial & validation agents.",
            description: "Submit a natural-language business problem and watch specialized AI agents plan, investigate in parallel, cross-validate claims, and synthesize actionable founder reports in real time.",
            capabilities: [
                "Dynamic supervisor planning across 9 specialized research agents",
                "Real-time SSE streaming with progressive preliminary & validated findings",
                "Centralized evidence ledger, claim validation & confidence scoring",
                "One-click conversion of execution plans into workspace tasks",
            ],
            route: "/rnd",
            cta: "Launch Research Studio",
            primary: false,
        },
        {
            id: "email",
            icon: Mail,
            badge: "Pro Engine",
            badgeStyle: { color: T.goldDim, background: T.goldMuted, border: `1px solid ${T.goldBorder}`, borderRadius: 12 },
            title: "Autonomous Cold Email Campaigns",
            tagline: "Hyper-personalized outreach targeting institutional decision makers.",
            description: "Generate conversion-focused outbound email campaigns dispatched directly from your authenticated domain. Dynamically analyzes each recipient's profile to write tailored hooks that land in primary inboxes.",
            capabilities: [
                "Domain warming & automated SPF/DKIM deliverability protection",
                "Deep personalization engine analyzing prospect portfolios",
                "Automatic follow-up cadence with response sentiment triggers",
                "Detailed delivery telemetry, open analytics & reply logging",
            ],
            route: "/advanced/cold-email",
            cta: "Launch Cold Email Desk",
            primary: false,
        },
    ];

    return (
        <DashboardLayout>
            <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600&family=Outfit:wght@400;500;600;700;800&display=swap');`}</style>

            <div style={{ width: "100%", padding: "28px 32px 80px", fontFamily: "Outfit, sans-serif" }}>

                {/* ── Page Header ───────────────────────────────────────── */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 16, marginBottom: 28 }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.18em" }}>
                            FounderHQ Technologies · Agentic Services
                        </span>
                        <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", color: T.text, margin: 0 }}>
                            Ecosystem Agent Command Suite
                        </h1>
                        <p style={{ fontSize: 12, color: T.textMuted, margin: 0, lineHeight: 1.5 }}>
                            Autonomous operational agents, conversational intelligence, and outbound growth engines.
                        </p>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, border: borderLine, borderRadius: 12, padding: "6px 12px", background: T.card }}>
                            <span style={{ width: 6, height: 6, borderRadius: "50%", background: T.up, display: "inline-block" }} />
                            <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.12em" }}>
                                All Agent Nodes Active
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

                {/* ── Main Agent Suites Grid (2x2 Columns) ───────────────── */}
                <div className="grid grid-cols-1 md:grid-cols-2" style={{ gap: 24, marginBottom: 32 }}>
                    {agentSuites.map((suite) => {
                        const Icon = suite.icon;

                        return (
                            <div
                                key={suite.id}
                                style={{
                                    border: borderLine, borderRadius: 14,
                                    borderTop: suite.primary ? `2px solid ${T.gold}` : borderLine,
                                    background: T.card,
                                    display: "flex",
                                    flexDirection: "column",
                                    justifyContent: "space-between",
                                    padding: 24,
                                }}
                            >
                                <div>
                                    {/* Card Header: Icon + Status Badge */}
                                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
                                        <div
                                            style={{
                                                width: 36,
                                                height: 36,
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "center",
                                                border: borderLine, borderRadius: 12,
                                                background: T.surface,
                                                color: suite.primary ? T.gold : T.text,
                                            }}
                                        >
                                            <Icon size={16} />
                                        </div>

                                        <span
                                            style={{
                                                fontFamily: T.mono,
                                                fontSize: 8,
                                                fontWeight: 600,
                                                letterSpacing: "0.1em",
                                                textTransform: "uppercase",
                                                padding: "3px 8px",
                                                ...suite.badgeStyle,
                                            }}
                                        >
                                            {suite.badge}
                                        </span>
                                    </div>

                                    {/* Title & Tagline */}
                                    <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 12 }}>
                                        <h2 style={{ fontSize: 17, fontWeight: 700, letterSpacing: "-0.01em", color: T.text, margin: 0 }}>
                                            {suite.title}
                                        </h2>
                                        <span style={{ fontFamily: T.mono, fontSize: 9, color: T.goldDim, letterSpacing: "0.06em" }}>
                                            {suite.tagline}
                                        </span>
                                    </div>

                                    {/* Description */}
                                    <p style={{ fontSize: 11, color: T.textMuted, lineHeight: 1.6, margin: "0 0 20px" }}>
                                        {suite.description}
                                    </p>

                                    {/* Capabilities List */}
                                    <div style={{ borderTop: borderLine, paddingTop: 16, marginBottom: 24 }}>
                                        <SectionLabel>Core Capabilities</SectionLabel>
                                        <ul style={{ display: "flex", flexDirection: "column", gap: 8, margin: "12px 0 0", padding: 0, listStyle: "none" }}>
                                            {suite.capabilities.map((cap, i) => (
                                                <li key={i} style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                                                    <span style={{ fontFamily: T.mono, fontSize: 10, color: T.goldDim, flexShrink: 0, marginTop: 1 }}>—</span>
                                                    <span style={{ fontSize: 11, color: T.textMuted, lineHeight: 1.5 }}>{cap}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                </div>

                                {/* Action Button */}
                                <div style={{ borderTop: borderLine, paddingTop: 16 }}>
                                    <button
                                        onClick={() => router.push(suite.route)}
                                        style={{
                                            width: "100%",
                                            padding: "11px 16px",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            gap: 8,
                                            fontFamily: T.mono,
                                            fontSize: 9,
                                            fontWeight: 700,
                                            letterSpacing: "0.14em",
                                            textTransform: "uppercase",
                                            cursor: "pointer",
                                            transition: "all 0.15s",
                                            ...(suite.primary
                                                ? {
                                                    background: "var(--accent-cta, #D5EC5C)",
                                                    border: "1px solid var(--accent-cta, #D5EC5C)", borderRadius: 9999,
                                                    color: "var(--accent-contrast, #0C0D0E)",
                                                }
                                                : {
                                                    background: "transparent",
                                                    border: borderLine, borderRadius: 9999,
                                                    color: T.text,
                                                }),
                                        }}
                                        onMouseEnter={e => {
                                            if (suite.primary) {
                                                (e.currentTarget as HTMLElement).style.opacity = "0.9";
                                            } else {
                                                (e.currentTarget as HTMLElement).style.borderColor = T.borderStrong;
                                                (e.currentTarget as HTMLElement).style.background = T.surface;
                                            }
                                        }}
                                        onMouseLeave={e => {
                                            if (suite.primary) {
                                                (e.currentTarget as HTMLElement).style.opacity = "1";
                                            } else {
                                                (e.currentTarget as HTMLElement).style.borderColor = T.border;
                                                (e.currentTarget as HTMLElement).style.background = "transparent";
                                            }
                                        }}
                                    >
                                        <span>{suite.cta}</span>
                                        <ChevronRight size={12} />
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>

                {/* ── Architecture & Infrastructure Bar ──────────────────── */}
                <div style={{ border: borderLine, borderRadius: 14, background: T.card, padding: 24, display: "flex", flexDirection: "column", gap: 16 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <SectionLabel>Architecture & Orchestration Protocol</SectionLabel>
                        <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.1em" }}>
                            Telemetry Grade: Enterprise
                        </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3" style={{ gap: 16 }}>
                        <div style={{ border: borderLine, borderRadius: 12, padding: 14, background: T.surface, display: "flex", flexDirection: "column", gap: 6 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                <Cpu size={13} style={{ color: T.goldDim }} />
                                <span style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 600, color: T.text, textTransform: "uppercase" }}>
                                    Distributed Runtime
                                </span>
                            </div>
                            <p style={{ fontSize: 11, color: T.textMuted, margin: 0, lineHeight: 1.5 }}>
                                Python agent microservices orchestrated via asynchronous task queues with isolated tenant memory buffers.
                            </p>
                        </div>

                        <div style={{ border: borderLine, borderRadius: 12, padding: 14, background: T.surface, display: "flex", flexDirection: "column", gap: 6 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                <Lock size={13} style={{ color: T.goldDim }} />
                                <span style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 600, color: T.text, textTransform: "uppercase" }}>
                                    Zero-Knowledge Vault
                                </span>
                            </div>
                            <p style={{ fontSize: 11, color: T.textMuted, margin: 0, lineHeight: 1.5 }}>
                                Pitch materials, lead lists, and voice transcripts remain encrypted at rest with strict user-level access controls.
                            </p>
                        </div>

                        <div style={{ border: borderLine, borderRadius: 12, padding: 14, background: T.surface, display: "flex", flexDirection: "column", gap: 6 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                <Activity size={13} style={{ color: T.goldDim }} />
                                <span style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 600, color: T.text, textTransform: "uppercase" }}>
                                    Real-time Sockets
                                </span>
                            </div>
                            <p style={{ fontSize: 11, color: T.textMuted, margin: 0, lineHeight: 1.5 }}>
                                Low-latency bidirectional WebSockets feed live voice responses, investor feedback, and term sheet scoring instantly.
                            </p>
                        </div>
                    </div>
                </div>

            </div>
        </DashboardLayout>
    );
}
