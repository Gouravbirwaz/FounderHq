"use client";

import React, { useState, useEffect } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { apiFetch } from "@/lib/api";
import { toast, ToastProvider } from "@/components/ui/Toast";
import {
    TrendingUp, Flame, Calendar, DollarSign, Send, Plus,
    CheckCircle2, AlertTriangle, Eye, Users, ArrowUpRight,
    Sparkles, RefreshCw, X, Mail, FileText, ChevronRight
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

const T = {
    gold:         "var(--accent-violet, #FFFFFF)",
    goldMuted:    "var(--accent-soft, rgba(255,255,255,0.09))",
    goldBorder:   "var(--accent-border, rgba(255,255,255,0.28))",
    up:           "#10B981",
    upBg:         "rgba(16, 185, 129,0.08)",
    warn:         "var(--text-secondary, #A1A1AA)",
    warnBg:       "rgba(196,160,58,0.08)",
    danger:       "#EF4444",
    dangerBg:     "rgba(239,68,68,0.08)",
    text:         "var(--text-primary, #FFFFFF)",
    textMuted:    "var(--text-secondary, #A1A1AA)",
    textDim:      "var(--text-tertiary, #71717A)",
    border:       "var(--border-subtle, rgba(255,255,255,0.07))",
    borderStrong: "var(--border-default, rgba(255,255,255,0.13))",
    surface:      "var(--surface-1, #0C0C0E)",
    card:         "var(--card-bg, #0C0C0E)",
    mono:         "'DM Mono', monospace",
};

interface InvestorUpdateItem {
    id: string;
    company_name: string;
    month_year: string;
    mrr: number;
    cash_in_bank: number;
    net_burn_rate: number;
    runway_months: number;
    mom_growth_percent?: number;
    highlights: string[];
    lowlights: string[];
    kpis: Record<string, any>;
    asks: string[];
    status: string;
    views_count: number;
    recipients_count: number;
    created_at: string;
}

export default function InvestorUpdatesPage() {
    const [updates, setUpdates] = useState<InvestorUpdateItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [showComposer, setShowComposer] = useState(false);
    const [selectedUpdateForView, setSelectedUpdateForView] = useState<InvestorUpdateItem | null>(null);
    const [showEmailPreview, setShowEmailPreview] = useState(false);

    // Form State
    const [companyName, setCompanyName] = useState("FounderHq Labs");
    const [monthYear, setMonthYear] = useState("November 2026");
    const [cashInBank, setCashInBank] = useState(480000);
    const [netBurnRate, setNetBurnRate] = useState(32000);
    const [mrr, setMrr] = useState(18500);
    const [growthPercent, setGrowthPercent] = useState(24.5);
    const [highlightInput, setHighlightInput] = useState("");
    const [highlights, setHighlights] = useState<string[]>([
        "Closed $100k annual contract with Tier-1 logistics enterprise.",
        "Launched v2.0 self-serve developer sandbox with 40% signup conversion.",
        "Featured on Product Hunt Top #3 Product of the Day."
    ]);
    const [lowlightInput, setLowlightInput] = useState("");
    const [lowlights, setLowlights] = useState<string[]>([
        "Enterprise procurement cycle for EU client delayed closing by 3 weeks.",
        "Frontend lead engineer search still open after 4 weeks."
    ]);
    const [askInput, setAskInput] = useState("");
    const [asks, setAsks] = useState<string[]>([
        "Warm intros to VP Engineering or CTO at mid-market B2B SaaS companies.",
        "Referrals for a senior full-stack Next.js / Python engineer based in Bangalore or Remote."
    ]);
    const [publishing, setPublishing] = useState(false);

    const calculatedRunway = netBurnRate > 0 ? (cashInBank / netBurnRate).toFixed(1) : "N/A";

    const fetchUpdates = async () => {
        setLoading(true);
        try {
            const data = await apiFetch("/updates");
            if (data && data.length > 0) {
                setUpdates(data);
            } else {
                // Populate realistic default update
                setUpdates([
                    {
                        id: "sample-up-1",
                        company_name: "FounderHq Labs",
                        month_year: "October 2026",
                        mrr: 14800,
                        cash_in_bank: 512000,
                        net_burn_rate: 34000,
                        runway_months: 15.0,
                        mom_growth_percent: 21.0,
                        highlights: [
                            "Crossed $14k MRR milestone, accelerating past Q3 projection.",
                            "Completed SOC-2 Type II audit readiness with zero major non-conformities.",
                            "Onboarded 12 new paying incubator founders."
                        ],
                        lowlights: [
                            "Server hosting costs spiked 18% due to AI indexing workload (now optimized).",
                            "One pilot account churned due to internal restructuring."
                        ],
                        kpis: {
                            "Active Users": "3,420",
                            "Gross Margin": "82%",
                            "Net Revenue Retention": "114%"
                        },
                        asks: [
                            "Looking for intros to Fintech and MCA compliance experts.",
                            "Feedback on our new SAFE Note closing flow."
                        ],
                        status: "published",
                        views_count: 38,
                        recipients_count: 24,
                        created_at: new Date(Date.now() - 86400000 * 25).toISOString()
                    }
                ]);
            }
        } catch (err: any) {
            console.error("Failed to fetch updates:", err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchUpdates();
    }, []);

    const handlePublish = async (e: React.FormEvent) => {
        e.preventDefault();
        setPublishing(true);
        try {
            const payload = {
                company_name: companyName,
                month_year: monthYear,
                cash_in_bank: Number(cashInBank),
                net_burn_rate: Number(netBurnRate),
                mrr: Number(mrr),
                runway_months: Number(calculatedRunway),
                mom_growth_percent: Number(growthPercent),
                highlights,
                lowlights,
                kpis: {
                    "Runway": `${calculatedRunway} Months`,
                    "Net Burn": `$${netBurnRate.toLocaleString()}/mo`,
                    "MRR": `$${mrr.toLocaleString()}`,
                    "MoM Growth": `+${growthPercent}%`
                },
                asks
            };

            const data = await apiFetch("/updates", {
                method: "POST",
                body: JSON.stringify(payload)
            });

            toast("success", "Update Broadcasted", "Monthly investor update distributed to all backers.");
            setUpdates(prev => [data, ...prev]);
            setShowComposer(false);
            setSelectedUpdateForView(data);
        } catch (err: any) {
            toast("error", "Broadcast Failed", err.message || "Failed to publish update.");
        } finally {
            setPublishing(false);
        }
    };

    const borderLine = `1px solid ${T.border}`;

    return (
        <DashboardLayout>
            <ToastProvider />
            <div style={{ maxWidth: 1400, margin: "0 auto", padding: "28px 24px 80px", fontFamily: "Outfit, sans-serif" }}>
                
                {/* Hero Showcase Banner */}
                <div style={{
                    position: "relative",
                    borderRadius: "20px",
                    overflow: "hidden",
                    border: `1px solid ${T.borderStrong}`,
                    backgroundColor: T.card,
                    padding: "32px",
                    marginBottom: "32px"
                }}>
                    <div style={{ display: "flex", flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "24px" }}>
                        <div style={{ maxWidth: "680px" }}>
                            <div style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "6px",
                                padding: "4px 12px",
                                borderRadius: "9999px",
                                background: T.goldMuted,
                                border: `1px solid ${T.goldBorder}`,
                                fontSize: "10px",
                                fontFamily: T.mono,
                                fontWeight: 600,
                                color: T.gold,
                                textTransform: "uppercase",
                                letterSpacing: "0.1em",
                                marginBottom: "16px"
                            }}>
                                <TrendingUp size={12} /> Investor Relations & Runway Command
                            </div>
                            <h1 style={{ fontSize: "28px", fontWeight: 700, color: T.text, margin: "0 0 12px", letterSpacing: "-0.02em" }}>
                                Monthly Investor Updates & Financial Vitals
                            </h1>
                            <p style={{ fontSize: "13px", color: T.textMuted, margin: 0, lineHeight: 1.6 }}>
                                Maintain institutional investor confidence, keep syndicate angels aligned, and unlock follow-on capital. Track monthly cash runway, net burn, high/low milestones, and direct tactical asks.
                            </p>
                        </div>

                        {/* Top Financial Vitals */}
                        <div style={{ display: "flex", alignItems: "center", gap: "16px", flexWrap: "wrap" }}>
                            <div style={{
                                padding: "16px",
                                borderRadius: "12px",
                                backgroundColor: T.surface,
                                border: borderLine,
                                minWidth: "125px",
                                textAlign: "center"
                            }}>
                                <span style={{ fontSize: "9px", fontFamily: T.mono, fontWeight: 600, textTransform: "uppercase", color: T.textDim, letterSpacing: "0.1em" }}>Cash in Bank</span>
                                <span style={{ fontSize: "20px", fontFamily: T.mono, fontWeight: 700, color: T.up, marginTop: "6px", display: "block" }}>
                                    ${cashInBank.toLocaleString()}
                                </span>
                            </div>

                            <div style={{
                                padding: "16px",
                                borderRadius: "12px",
                                backgroundColor: T.surface,
                                border: borderLine,
                                minWidth: "125px",
                                textAlign: "center"
                            }}>
                                <span style={{ fontSize: "9px", fontFamily: T.mono, fontWeight: 600, textTransform: "uppercase", color: T.textDim, letterSpacing: "0.1em" }}>Monthly Burn</span>
                                <span style={{ fontSize: "20px", fontFamily: T.mono, fontWeight: 700, color: T.warn, marginTop: "6px", display: "block" }}>
                                    ${netBurnRate.toLocaleString()}
                                </span>
                            </div>

                            <div style={{
                                padding: "16px",
                                borderRadius: "12px",
                                backgroundColor: T.surface,
                                border: borderLine,
                                minWidth: "125px",
                                textAlign: "center"
                            }}>
                                <span style={{ fontSize: "9px", fontFamily: T.mono, fontWeight: 600, textTransform: "uppercase", color: T.textDim, letterSpacing: "0.1em" }}>Runway</span>
                                <span style={{ fontSize: "20px", fontFamily: T.mono, fontWeight: 700, color: Number(calculatedRunway) > 12 ? T.up : T.warn, marginTop: "6px", display: "block" }}>
                                    {calculatedRunway} Mos
                                </span>
                            </div>

                            <button
                                onClick={() => setShowComposer(true)}
                                style={{
                                    height: "54px",
                                    padding: "0 22px",
                                    backgroundColor: T.gold,
                                    color: "var(--accent-contrast, #FFFFFF)",
                                    border: "none",
                                    borderRadius: "12px",
                                    fontSize: "12px",
                                    fontFamily: T.mono,
                                    fontWeight: 700,
                                    letterSpacing: "0.05em",
                                    textTransform: "uppercase",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "8px",
                                    cursor: "pointer",
                                    boxShadow: `0 8px 24px -4px ${T.goldBorder}`
                                }}
                            >
                                <Plus size={16} strokeWidth={2.5} />
                                <span>Publish Update</span>
                            </button>
                        </div>
                    </div>
                </div>

                {/* Published Updates Timeline */}
                <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <h3 style={{ fontSize: "16px", fontWeight: 700, color: T.text, margin: 0 }}>
                            Published Updates Archive
                        </h3>
                        <span style={{ fontSize: "11px", fontFamily: T.mono, color: T.textDim }}>
                            {updates.length} Broadcasted Reports
                        </span>
                    </div>

                    {loading ? (
                        <div style={{ textAlign: "center", padding: "60px 0" }}>
                            <RefreshCw size={24} className="animate-spin" style={{ color: T.gold, margin: "0 auto 12px" }} />
                            <p style={{ fontSize: "11px", fontFamily: T.mono, color: T.textMuted }}>Loading Update History…</p>
                        </div>
                    ) : updates.map((up) => (
                        <div
                            key={up.id}
                            style={{
                                backgroundColor: T.card,
                                border: borderLine,
                                borderRadius: "16px",
                                padding: "24px",
                                display: "flex",
                                flexDirection: "column",
                                gap: "20px",
                                transition: "all 0.2s"
                            }}
                        >
                            {/* Card Top Row */}
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
                                <div>
                                    <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "4px" }}>
                                        <h2 style={{ fontSize: "18px", fontWeight: 700, color: T.text, margin: 0 }}>
                                            {up.company_name} — {up.month_year} Update
                                        </h2>
                                        <span style={{
                                            padding: "3px 8px",
                                            borderRadius: "4px",
                                            fontSize: "8px",
                                            fontFamily: T.mono,
                                            fontWeight: 700,
                                            textTransform: "uppercase",
                                            backgroundColor: T.upBg,
                                            color: T.up,
                                            border: `1px solid color-mix(in srgb, ${T.up} 25%, transparent)`
                                        }}>
                                            {up.status}
                                        </span>
                                    </div>
                                    <p style={{ fontSize: "11px", fontFamily: T.mono, color: T.textDim, margin: 0 }}>
                                        Broadcasted on {new Date(up.created_at).toLocaleDateString()} · {up.recipients_count} Investors Notified · {up.views_count} Read Receipts
                                    </p>
                                </div>

                                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                    <button
                                        onClick={() => {
                                            setSelectedUpdateForView(up);
                                            setShowEmailPreview(true);
                                        }}
                                        style={{
                                            padding: "8px 14px",
                                            borderRadius: "8px",
                                            backgroundColor: T.surface,
                                            border: borderLine,
                                            color: T.textMuted,
                                            fontSize: "11px",
                                            fontFamily: T.mono,
                                            cursor: "pointer",
                                            display: "flex",
                                            alignItems: "center",
                                            gap: "6px"
                                        }}
                                    >
                                        <Mail size={13} />
                                        <span>Email Preview</span>
                                    </button>

                                    <button
                                        onClick={() => setSelectedUpdateForView(up)}
                                        style={{
                                            padding: "8px 16px",
                                            borderRadius: "8px",
                                            backgroundColor: T.goldMuted,
                                            border: `1px solid ${T.goldBorder}`,
                                            color: T.gold,
                                            fontSize: "11px",
                                            fontFamily: T.mono,
                                            fontWeight: 700,
                                            cursor: "pointer",
                                            display: "flex",
                                            alignItems: "center",
                                            gap: "6px"
                                        }}
                                    >
                                        <span>Read Full Report</span>
                                        <ChevronRight size={13} />
                                    </button>
                                </div>
                            </div>

                            {/* Mini KPIs Row */}
                            <div style={{
                                display: "grid",
                                gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                                gap: "10px",
                                padding: "14px",
                                backgroundColor: T.surface,
                                borderRadius: "10px",
                                border: borderLine
                            }}>
                                <div>
                                    <span style={{ fontSize: "9px", fontFamily: T.mono, color: T.textDim, display: "block" }}>MRR</span>
                                    <span style={{ fontSize: "15px", fontFamily: T.mono, fontWeight: 700, color: T.up }}>
                                        ${up.mrr.toLocaleString()}
                                    </span>
                                </div>
                                <div>
                                    <span style={{ fontSize: "9px", fontFamily: T.mono, color: T.textDim, display: "block" }}>MOM GROWTH</span>
                                    <span style={{ fontSize: "15px", fontFamily: T.mono, fontWeight: 700, color: T.gold }}>
                                        +{up.mom_growth_percent || 0}%
                                    </span>
                                </div>
                                <div>
                                    <span style={{ fontSize: "9px", fontFamily: T.mono, color: T.textDim, display: "block" }}>CASH BALANCE</span>
                                    <span style={{ fontSize: "15px", fontFamily: T.mono, fontWeight: 700, color: T.text }}>
                                        ${up.cash_in_bank.toLocaleString()}
                                    </span>
                                </div>
                                <div>
                                    <span style={{ fontSize: "9px", fontFamily: T.mono, color: T.textDim, display: "block" }}>RUNWAY</span>
                                    <span style={{ fontSize: "15px", fontFamily: T.mono, fontWeight: 700, color: up.runway_months > 12 ? T.up : T.warn }}>
                                        {up.runway_months} Months
                                    </span>
                                </div>
                            </div>

                            {/* Summary Highlights */}
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px" }}>
                                <div style={{ padding: "14px", borderRadius: "10px", backgroundColor: "rgba(16, 185, 129, 0.04)", border: `1px solid color-mix(in srgb, ${T.up} 19%, transparent)` }}>
                                    <span style={{ fontSize: "10px", fontFamily: T.mono, fontWeight: 700, color: T.up, textTransform: "uppercase", display: "block", marginBottom: "8px" }}>
                                        Highlights
                                    </span>
                                    <ul style={{ margin: 0, paddingLeft: "16px", fontSize: "12px", color: T.text, lineHeight: 1.6 }}>
                                        {up.highlights.slice(0, 2).map((h, i) => <li key={i}>{h}</li>)}
                                    </ul>
                                </div>

                                <div style={{ padding: "14px", borderRadius: "10px", backgroundColor: T.goldMuted, border: `1px solid ${T.goldBorder}` }}>
                                    <span style={{ fontSize: "10px", fontFamily: T.mono, fontWeight: 700, color: T.gold, textTransform: "uppercase", display: "block", marginBottom: "8px" }}>
                                        Key Asks
                                    </span>
                                    <ul style={{ margin: 0, paddingLeft: "16px", fontSize: "12px", color: T.text, lineHeight: 1.6 }}>
                                        {up.asks.slice(0, 2).map((a, i) => <li key={i}>{a}</li>)}
                                    </ul>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>

            </div>

            {/* Composer Modal */}
            <AnimatePresence>
                {showComposer && (
                    <div style={{
                        position: "fixed",
                        inset: 0,
                        zIndex: 110,
                        backgroundColor: "rgba(0, 0, 0, 0.85)",
                        backdropFilter: "blur(6px)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: "20px"
                    }}>
                        <motion.div
                            initial={{ opacity: 0, scale: 0.96 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.96 }}
                            style={{
                                width: "100%",
                                maxWidth: "700px",
                                maxHeight: "92vh",
                                overflowY: "auto",
                                backgroundColor: T.card,
                                border: `1px solid ${T.goldBorder}`,
                                borderRadius: "20px",
                                display: "flex",
                                flexDirection: "column",
                                fontFamily: "Outfit, sans-serif"
                            }}
                            className="custom-scrollbar"
                        >
                            {/* Header */}
                            <div style={{
                                padding: "20px 24px",
                                borderBottom: borderLine,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                backgroundColor: T.surface
                            }}>
                                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                                    <TrendingUp size={16} color={T.gold} />
                                    <h3 style={{ fontSize: "16px", fontWeight: 700, color: T.text, margin: 0 }}>
                                        Compose Monthly Investor Update
                                    </h3>
                                </div>
                                <button onClick={() => setShowComposer(false)} style={{ background: "none", border: "none", color: T.textDim, cursor: "pointer" }}>
                                    <X size={18} />
                                </button>
                            </div>

                            <form onSubmit={handlePublish} style={{ padding: "24px", display: "flex", flexDirection: "column", gap: "18px" }}>
                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
                                    <div>
                                        <label style={{ fontSize: "10px", fontFamily: T.mono, color: T.textDim, display: "block", marginBottom: "4px" }}>COMPANY NAME</label>
                                        <input
                                            type="text"
                                            value={companyName}
                                            onChange={e => setCompanyName(e.target.value)}
                                            style={{ width: "100%", padding: "10px", borderRadius: "8px", backgroundColor: T.surface, border: borderLine, color: T.text, fontSize: "13px" }}
                                        />
                                    </div>
                                    <div>
                                        <label style={{ fontSize: "10px", fontFamily: T.mono, color: T.textDim, display: "block", marginBottom: "4px" }}>REPORTING MONTH / PERIOD</label>
                                        <input
                                            type="text"
                                            value={monthYear}
                                            onChange={e => setMonthYear(e.target.value)}
                                            placeholder="November 2026"
                                            style={{ width: "100%", padding: "10px", borderRadius: "8px", backgroundColor: T.surface, border: borderLine, color: T.text, fontSize: "13px" }}
                                        />
                                    </div>
                                </div>

                                {/* Financial Numbers */}
                                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "12px" }}>
                                    <div>
                                        <label style={{ fontSize: "10px", fontFamily: T.mono, color: T.textDim, display: "block", marginBottom: "4px" }}>CASH IN BANK ($)</label>
                                        <input
                                            type="number"
                                            value={cashInBank}
                                            onChange={e => setCashInBank(Number(e.target.value))}
                                            style={{ width: "100%", padding: "10px", borderRadius: "8px", backgroundColor: T.surface, border: borderLine, color: T.up, fontFamily: T.mono, fontWeight: 700 }}
                                        />
                                    </div>
                                    <div>
                                        <label style={{ fontSize: "10px", fontFamily: T.mono, color: T.textDim, display: "block", marginBottom: "4px" }}>NET MONTHLY BURN ($)</label>
                                        <input
                                            type="number"
                                            value={netBurnRate}
                                            onChange={e => setNetBurnRate(Number(e.target.value))}
                                            style={{ width: "100%", padding: "10px", borderRadius: "8px", backgroundColor: T.surface, border: borderLine, color: T.warn, fontFamily: T.mono, fontWeight: 700 }}
                                        />
                                    </div>
                                    <div>
                                        <label style={{ fontSize: "10px", fontFamily: T.mono, color: T.textDim, display: "block", marginBottom: "4px" }}>MRR ($)</label>
                                        <input
                                            type="number"
                                            value={mrr}
                                            onChange={e => setMrr(Number(e.target.value))}
                                            style={{ width: "100%", padding: "10px", borderRadius: "8px", backgroundColor: T.surface, border: borderLine, color: T.gold, fontFamily: T.mono, fontWeight: 700 }}
                                        />
                                    </div>
                                </div>

                                {/* Highlights */}
                                <div>
                                    <label style={{ fontSize: "10px", fontFamily: T.mono, color: T.up, fontWeight: 700, display: "block", marginBottom: "6px" }}>
                                        Milestones &amp; Wins
                                    </label>
                                    <div style={{ display: "flex", gap: "8px", marginBottom: "8px" }}>
                                        <input
                                            type="text"
                                            placeholder="Add milestone win..."
                                            value={highlightInput}
                                            onChange={e => setHighlightInput(e.target.value)}
                                            style={{ flex: 1, padding: "8px 12px", borderRadius: "6px", backgroundColor: T.surface, border: borderLine, color: T.text, fontSize: "12px" }}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (highlightInput.trim()) {
                                                    setHighlights([...highlights, highlightInput.trim()]);
                                                    setHighlightInput("");
                                                }
                                            }}
                                            style={{ padding: "8px 14px", borderRadius: "6px", backgroundColor: T.upBg, border: `1px solid color-mix(in srgb, ${T.up} 25%, transparent)`, color: T.up, fontSize: "11px", fontWeight: 700, cursor: "pointer" }}
                                        >
                                            + Add
                                        </button>
                                    </div>
                                    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                                        {highlights.map((h, i) => (
                                            <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 10px", borderRadius: "6px", backgroundColor: T.surface, fontSize: "11px", color: T.text }}>
                                                <span>• {h}</span>
                                                <button type="button" onClick={() => setHighlights(highlights.filter((_, idx) => idx !== i))} style={{ background: "none", border: "none", color: T.textDim, cursor: "pointer" }}>×</button>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* Lowlights */}
                                <div>
                                    <label style={{ fontSize: "10px", fontFamily: T.mono, color: T.warn, fontWeight: 700, display: "block", marginBottom: "6px" }}>
                                        Blockers &amp; Challenges
                                    </label>
                                    <div style={{ display: "flex", gap: "8px", marginBottom: "8px" }}>
                                        <input
                                            type="text"
                                            placeholder="Add blocker or challenge..."
                                            value={lowlightInput}
                                            onChange={e => setLowlightInput(e.target.value)}
                                            style={{ flex: 1, padding: "8px 12px", borderRadius: "6px", backgroundColor: T.surface, border: borderLine, color: T.text, fontSize: "12px" }}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (lowlightInput.trim()) {
                                                    setLowlights([...lowlights, lowlightInput.trim()]);
                                                    setLowlightInput("");
                                                }
                                            }}
                                            style={{ padding: "8px 14px", borderRadius: "6px", backgroundColor: T.warnBg, border: `1px solid color-mix(in srgb, ${T.warn} 25%, transparent)`, color: T.warn, fontSize: "11px", fontWeight: 700, cursor: "pointer" }}
                                        >
                                            + Add
                                        </button>
                                    </div>
                                    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                                        {lowlights.map((l, i) => (
                                            <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 10px", borderRadius: "6px", backgroundColor: T.surface, fontSize: "11px", color: T.text }}>
                                                <span>• {l}</span>
                                                <button type="button" onClick={() => setLowlights(lowlights.filter((_, idx) => idx !== i))} style={{ background: "none", border: "none", color: T.textDim, cursor: "pointer" }}>×</button>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* Asks */}
                                <div>
                                    <label style={{ fontSize: "10px", fontFamily: T.mono, color: T.gold, fontWeight: 700, display: "block", marginBottom: "6px" }}>
                                        Investor Asks
                                    </label>
                                    <div style={{ display: "flex", gap: "8px", marginBottom: "8px" }}>
                                        <input
                                            type="text"
                                            placeholder="Add specific intro or hiring ask..."
                                            value={askInput}
                                            onChange={e => setAskInput(e.target.value)}
                                            style={{ flex: 1, padding: "8px 12px", borderRadius: "6px", backgroundColor: T.surface, border: borderLine, color: T.text, fontSize: "12px" }}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (askInput.trim()) {
                                                    setAsks([...asks, askInput.trim()]);
                                                    setAskInput("");
                                                }
                                            }}
                                            style={{ padding: "8px 14px", borderRadius: "6px", backgroundColor: T.goldMuted, border: `1px solid ${T.goldBorder}`, color: T.gold, fontSize: "11px", fontWeight: 700, cursor: "pointer" }}
                                        >
                                            + Add
                                        </button>
                                    </div>
                                    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                                        {asks.map((a, i) => (
                                            <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 10px", borderRadius: "6px", backgroundColor: T.surface, fontSize: "11px", color: T.text }}>
                                                <span>• {a}</span>
                                                <button type="button" onClick={() => setAsks(asks.filter((_, idx) => idx !== i))} style={{ background: "none", border: "none", color: T.textDim, cursor: "pointer" }}>×</button>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* Actions */}
                                <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "12px" }}>
                                    <button
                                        type="button"
                                        onClick={() => setShowComposer(false)}
                                        style={{ padding: "10px 16px", borderRadius: "8px", border: borderLine, backgroundColor: "transparent", color: T.textDim, fontSize: "12px", cursor: "pointer" }}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={publishing}
                                        style={{
                                            padding: "10px 24px",
                                            borderRadius: "8px",
                                            backgroundColor: T.gold,
                                            color: "var(--accent-contrast, #FFFFFF)",
                                            border: "none",
                                            fontFamily: T.mono,
                                            fontWeight: 700,
                                            fontSize: "12px",
                                            textTransform: "uppercase",
                                            cursor: "pointer",
                                            display: "flex",
                                            alignItems: "center",
                                            gap: "8px",
                                            opacity: publishing ? 0.6 : 1
                                        }}
                                    >
                                        <Send size={14} />
                                        <span>{publishing ? "Distributing…" : "Broadcast to Backers"}</span>
                                    </button>
                                </div>
                            </form>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Email Broadcast Preview Drawer */}
            <AnimatePresence>
                {selectedUpdateForView && (
                    <div style={{
                        position: "fixed",
                        inset: 0,
                        zIndex: 120,
                        backgroundColor: "rgba(0,0,0,0.85)",
                        backdropFilter: "blur(6px)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: "20px"
                    }}>
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.95 }}
                            style={{
                                width: "100%",
                                maxWidth: "750px",
                                maxHeight: "90vh",
                                overflowY: "auto",
                                backgroundColor: "#FFFFFF",
                                color: "#111827",
                                borderRadius: "16px",
                                boxShadow: "0 25px 60px rgba(0,0,0,0.9)",
                                position: "relative",
                                padding: "40px",
                                fontFamily: "Georgia, 'Times New Roman', serif"
                            }}
                            className="custom-scrollbar"
                        >
                            <button
                                onClick={() => {
                                    setSelectedUpdateForView(null);
                                    setShowEmailPreview(false);
                                }}
                                style={{
                                    position: "absolute",
                                    top: "16px",
                                    right: "16px",
                                    background: "#F3F4F6",
                                    border: "none",
                                    borderRadius: "50%",
                                    width: "32px",
                                    height: "32px",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    cursor: "pointer",
                                    color: "#6B7280"
                                }}
                            >
                                <X size={16} />
                            </button>

                            <div style={{ borderBottom: "2px solid #E5E7EB", paddingBottom: "16px", marginBottom: "24px", fontFamily: "Outfit, sans-serif" }}>
                                <span style={{ fontSize: "11px", fontFamily: "'DM Mono', monospace", color: "#6B7280", textTransform: "uppercase" }}>
                                    CONFIDENTIAL // MONTHLY INVESTOR DISPATCH
                                </span>
                                <h1 style={{ fontSize: "24px", fontWeight: 800, margin: "4px 0", color: "#111827" }}>
                                    {selectedUpdateForView.company_name} — {selectedUpdateForView.month_year} Update
                                </h1>
                            </div>

                            {/* Financial Matrix Box */}
                            <div style={{ backgroundColor: "#F9FAFB", border: "1px solid #E5E7EB", borderRadius: "8px", padding: "16px", marginBottom: "24px", fontFamily: "Outfit, sans-serif" }}>
                                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "12px", textAlign: "center" }}>
                                    <div>
                                        <span style={{ fontSize: "10px", color: "#6B7280", textTransform: "uppercase", display: "block" }}>MRR</span>
                                        <span style={{ fontSize: "16px", fontWeight: 700, color: "#111827" }}>${selectedUpdateForView.mrr.toLocaleString()}</span>
                                    </div>
                                    <div>
                                        <span style={{ fontSize: "10px", color: "#6B7280", textTransform: "uppercase", display: "block" }}>Net Burn</span>
                                        <span style={{ fontSize: "16px", fontWeight: 700, color: "#DC2626" }}>${selectedUpdateForView.net_burn_rate.toLocaleString()}/mo</span>
                                    </div>
                                    <div>
                                        <span style={{ fontSize: "10px", color: "#6B7280", textTransform: "uppercase", display: "block" }}>Cash in Bank</span>
                                        <span style={{ fontSize: "16px", fontWeight: 700, color: "#059669" }}>${selectedUpdateForView.cash_in_bank.toLocaleString()}</span>
                                    </div>
                                    <div>
                                        <span style={{ fontSize: "10px", color: "#6B7280", textTransform: "uppercase", display: "block" }}>Runway</span>
                                        <span style={{ fontSize: "16px", fontWeight: 700, color: "#111827" }}>{selectedUpdateForView.runway_months} Mos</span>
                                    </div>
                                </div>
                            </div>

                            {/* Narrative */}
                            <h3 style={{ fontSize: "15px", fontWeight: 700, textTransform: "uppercase", margin: "24px 0 10px", color: "#111827", fontFamily: "Outfit, sans-serif" }}>
                                Highlights &amp; Milestones
                            </h3>
                            <ul style={{ lineHeight: 1.8, fontSize: "14px", margin: "0 0 20px" }}>
                                {selectedUpdateForView.highlights.map((h, i) => <li key={i}>{h}</li>)}
                            </ul>

                            <h3 style={{ fontSize: "15px", fontWeight: 700, textTransform: "uppercase", margin: "24px 0 10px", color: "#111827", fontFamily: "Outfit, sans-serif" }}>
                                Blockers &amp; Challenges
                            </h3>
                            <ul style={{ lineHeight: 1.8, fontSize: "14px", margin: "0 0 20px" }}>
                                {selectedUpdateForView.lowlights.map((l, i) => <li key={i}>{l}</li>)}
                            </ul>

                            <h3 style={{ fontSize: "15px", fontWeight: 700, textTransform: "uppercase", margin: "24px 0 10px", color: "#111827", fontFamily: "Outfit, sans-serif" }}>
                                Investor Asks
                            </h3>
                            <ul style={{ lineHeight: 1.8, fontSize: "14px", margin: "0 0 24px" }}>
                                {selectedUpdateForView.asks.map((a, i) => <li key={i}>{a}</li>)}
                            </ul>

                            <div style={{ borderTop: "1px solid #E5E7EB", paddingTop: "16px", fontSize: "12px", color: "#6B7280", fontFamily: "Outfit, sans-serif", display: "flex", justifyContent: "space-between" }}>
                                <span>Sent via FounderHq Investor Relations</span>
                                <span>Replies go directly to founder inbox</span>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </DashboardLayout>
    );
}
