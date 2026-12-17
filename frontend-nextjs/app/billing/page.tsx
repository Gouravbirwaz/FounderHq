"use client";
import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { apiFetch } from "@/lib/api";
import { Shield, CreditCard, ArrowLeft, RefreshCw, ChevronRight } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast, ToastProvider } from "@/components/ui/Toast";

// ─── Design Tokens (matches prospects/[id] and news/[id]) ────────────────────
const T = {
    gold:         "var(--accent-violet, #FFFFFF)",
    goldMuted:    "var(--accent-soft, rgba(255,255,255,0.09))",
    goldBorder:   "var(--accent-border, rgba(255,255,255,0.28))",
    goldDim:      "var(--text-secondary, #A1A1AA)",
    up:           "#10B981",
    upBg:         "rgba(16, 185, 129,0.08)",
    down:         "#F43F5E",
    text:         "var(--text-primary)",
    textMuted:    "var(--text-secondary)",
    textDim:      "var(--text-tertiary)",
    border:       "var(--border-default)",
    borderStrong: "var(--border-hover)",
    surface:      "var(--surface-1)",
    card:         "var(--card-bg)",
    mono:         "'DM Mono', monospace",
};

// ─── Data ────────────────────────────────────────────────────────────────────
type Plan = {
    id: string; name: string; price: string; priceRaw: number;
    tier: string; description: string; features: string[]; cta: string; popular: boolean;
};

const PLANS: Plan[] = [
    {
        id: "free", name: "Starter", price: "₹0", priceRaw: 0, tier: "01",
        description: "Early validation and ecosystem discovery.",
        features: [
            "3 Huddle calls / month — 30 min cap",
            "100 MB Document Vault storage",
            "Single Cap Table scenario",
            "View live fundraise sessions",
            "Read-only community access",
        ],
        cta: "Active Plan", popular: false,
    },
    {
        id: "pro", name: "Founder Pro", price: "1", priceRaw: 1, tier: "02",
        description: "Active fundraising and relationship management.",
        features: [
            "Unlimited Huddle calls — 60 min cap",
            "5 GB Document Vault storage",
            "5 Cap Table scenario models",
            "1 Live Fundraise pitch room / month",
            "Full community access — write & connect",
            "Priority email support",
        ],
        cta: "Upgrade to Pro", popular: true,
    },
    {
        id: "scale", name: "Startup Scale", price: "₹4,999", priceRaw: 4999, tier: "03",
        description: "Institutional-grade tools for established startups.",
        features: [
            "Unlimited Huddle calls — no time cap",
            "50 GB Document Vault storage",
            "Unlimited Cap Table models & export",
            "Unlimited Live Fundraise pitch rooms",
            "Verified Founder badge & visibility boost",
            "Dedicated Customer Success Manager",
        ],
        cta: "Upgrade to Scale", popular: false,
    },
];

const FAQ = [
    { q: "Can I change plans at any time?",          a: "Upgrades apply instantly. Downgrades and cancellations take effect at the end of the current billing period." },
    { q: "What payment methods are supported?",      a: "Via Razorpay: UPI, net banking, all major credit/debit cards, and corporate wallets across India." },
    { q: "How does the Live Fundraise Pitch Room work?", a: "A scheduled websocket-driven session where notified investors can place live commitments or bids in real time." },
    { q: "Is my data secure in the Vault?",          a: "Yes. The Vault uses secure object storage with explicit per-investor permission controls over every document." },
];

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
export default function BillingPage() {
    const router = useRouter();
    const { user } = useAuth();
    const [subStatus, setSubStatus] = useState({ plan: "free", status: "inactive", expires_at: null as string | null, subscription_id: null });
    const [loading, setLoading] = useState(true);
    const [processing, setProcessing] = useState<string | false>(false);
    const [showCancelConfirm, setShowCancelConfirm] = useState(false);

    const loadSubscriptionData = async () => {
        setLoading(true);
        try {
            const data = await apiFetch("/billing/subscription");
            setSubStatus(data);
        } catch (err: any) {
            toast("error", "Failed to Load", err.message || "Could not retrieve billing status.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        const token = localStorage.getItem("auth_token");
        if (!token) { router.push("/login"); return; }
        loadSubscriptionData();
    }, []);

    const handleSelectPlan = (planId: string) => {
        router.push(`/billing/checkout?plan=${planId}`);
    };

    const handleCancel = async () => {
        setProcessing("cancel");
        try {
            await apiFetch("/billing/cancel", { method: "POST" });
            toast("success", "Cancelled", "Subscription cancellation processed.");
            setShowCancelConfirm(false);
            loadSubscriptionData();
        } catch (err: any) {
            toast("error", "Cancellation Failed", err.message || "Failed to cancel subscription.");
        } finally { setProcessing(false); }
    };

    const activePlanMeta = PLANS.find(p => p.id === subStatus.plan) || PLANS[0];
    const borderLine = `1px solid ${T.border}`;
    const borderStrong = `1px solid ${T.borderStrong}`;

    return (
        <>
            <ToastProvider />
            <DashboardLayout>
                <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600&family=Outfit:wght@400;500;600;700;800&display=swap');`}</style>

                <div style={{ width: "100%", padding: "28px 32px 80px", fontFamily: "Outfit, sans-serif" }}>

                    {/* ── Page Header ───────────────────────────────────── */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 16, marginBottom: 28 }}>
                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                            <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.18em" }}>
                                FounderHQ Technologies · Subscription Management
                            </span>
                            <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", color: T.text, margin: 0 }}>
                                Billing & Plans
                            </h1>
                            <p style={{ fontSize: 12, color: T.textMuted, margin: 0, lineHeight: 1.5 }}>
                                Select the tier that matches your current fundraising stage.
                            </p>
                        </div>

                        <button
                            onClick={() => router.push("/dashboard")}
                            style={{ display: "flex", alignItems: "center", gap: 7, padding: "7px 16px", background: "transparent", border: borderLine, color: T.textMuted, fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", cursor: "pointer", borderRadius: 12, flexShrink: 0 }}
                            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = T.borderStrong; (e.currentTarget as HTMLElement).style.color = T.text; }}
                            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = T.border; (e.currentTarget as HTMLElement).style.color = T.textMuted; }}
                        >
                            <ArrowLeft size={11} /> Dashboard
                        </button>
                    </div>

                    {/* ── Loading ───────────────────────────────────────── */}
                    {loading ? (
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 320, gap: 12 }}>
                            <RefreshCw size={20} className="animate-spin" style={{ color: T.textDim }} />
                            <span style={{ fontFamily: T.mono, fontSize: 9, letterSpacing: "0.14em", textTransform: "uppercase", color: T.textDim }}>
                                Retrieving billing status…
                            </span>
                        </div>
                    ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>

                            {/* ── Active Plan Banner ────────────────────── */}
                            <div style={{ border: borderLine, borderRadius: 14, borderLeft: `3px solid ${T.gold}`, padding: 20, background: T.card, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 16 }}>
                                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                        <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: T.goldDim, border: `1px solid ${T.goldBorder}`, borderRadius: 8, padding: "2px 8px" }}>
                                            Active Tier
                                        </span>
                                        {subStatus.status === "active" && (
                                            <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: T.up, border: "1px solid rgba(16, 185, 129,0.3)", borderRadius: 8, background: "rgba(16, 185, 129,0.08)", padding: "2px 8px", display: "inline-flex", alignItems: "center", gap: 4 }}>
                                                <Shield size={9} /> Verified
                                            </span>
                                        )}
                                    </div>
                                    <h2 style={{ fontSize: 18, fontWeight: 700, letterSpacing: "-0.02em", color: T.text, margin: 0 }}>
                                        {subStatus.plan === "free"
                                            ? "Starter — Free Tier"
                                            : `FounderHQ ${subStatus.plan.charAt(0).toUpperCase() + subStatus.plan.slice(1)}`}
                                    </h2>
                                    {subStatus.expires_at && (
                                        <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                            Renews{" "}
                                            <span style={{ color: T.goldDim }}>
                                                {new Date(subStatus.expires_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase()}
                                            </span>
                                        </span>
                                    )}
                                </div>

                                {subStatus.plan !== "free" && subStatus.status === "active" && (
                                    <button
                                        onClick={() => setShowCancelConfirm(true)}
                                        disabled={!!processing}
                                        style={{ padding: "7px 16px", background: "transparent", border: borderLine, color: T.textDim, fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", cursor: "pointer", borderRadius: 12, opacity: processing ? 0.5 : 1 }}
                                        onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = "#F43F5E50"; (e.currentTarget as HTMLElement).style.color = T.down; }}
                                        onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = T.border; (e.currentTarget as HTMLElement).style.color = T.textDim; }}
                                    >
                                        Cancel Subscription
                                    </button>
                                )}
                            </div>

                            {/* ── Plan Cards Grid ───────────────────────── */}
                            <div className="grid grid-cols-1 md:grid-cols-3" style={{ gap: 1, background: T.border }}>
                                {PLANS.map((plan) => {
                                    const isCurrent = subStatus.plan === plan.id && (plan.id === "free" || subStatus.status === "active");

                                    return (
                                        <div
                                            key={plan.id}
                                            style={{
                                                display: "flex",
                                                flexDirection: "column",
                                                justifyContent: "space-between",
                                                padding: 24,
                                                background: T.card,
                                                borderTop: plan.popular ? `2px solid ${T.gold}` : `2px solid transparent`,
                                                position: "relative",
                                            }}
                                        >
                                            {/* Tier label + badge row */}
                                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
                                                <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, letterSpacing: "0.14em", textTransform: "uppercase" }}>
                                                    Tier {plan.tier}
                                                </span>
                                                {plan.popular && (
                                                    <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: T.goldDim, border: `1px solid ${T.goldBorder}`, borderRadius: 8, padding: "2px 8px" }}>
                                                        Recommended
                                                    </span>
                                                )}
                                            </div>

                                            {/* Plan name + description */}
                                            <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 16 }}>
                                                <h3 style={{ fontSize: 16, fontWeight: 700, letterSpacing: "-0.01em", color: T.text, margin: 0 }}>
                                                    {plan.name}
                                                </h3>
                                                <p style={{ fontSize: 11, color: T.textMuted, margin: 0, lineHeight: 1.5 }}>
                                                    {plan.description}
                                                </p>
                                            </div>

                                            {/* Price */}
                                            <div style={{ display: "flex", alignItems: "baseline", gap: 4, padding: "14px 0", borderTop: borderLine, borderBottom: borderLine, marginBottom: 16 }}>
                                                <span style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em", color: T.text }}>
                                                    {plan.price}
                                                </span>
                                                <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.1em" }}>
                                                    /mo
                                                </span>
                                            </div>

                                            {/* Features */}
                                            <ul style={{ display: "flex", flexDirection: "column", gap: 8, margin: "0 0 24px", padding: 0, listStyle: "none", flex: 1 }}>
                                                {plan.features.map((f, i) => (
                                                    <li key={i} style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                                                        <span style={{ fontFamily: T.mono, fontSize: 10, color: T.goldDim, flexShrink: 0, marginTop: 1 }}>—</span>
                                                        <span style={{ fontSize: 11, color: T.textMuted, lineHeight: 1.5 }}>{f}</span>
                                                    </li>
                                                ))}
                                            </ul>

                                            {/* CTA button */}
                                            <div style={{ borderTop: borderLine, paddingTop: 16 }}>
                                                <button
                                                    onClick={() => handleSelectPlan(plan.id)}
                                                    disabled={!!processing || isCurrent || plan.id === "free"}
                                                    style={{
                                                        width: "100%",
                                                        padding: "10px 16px",
                                                        display: "flex",
                                                        alignItems: "center",
                                                        justifyContent: "center",
                                                        gap: 6,
                                                        fontFamily: T.mono,
                                                        fontSize: 9,
                                                        fontWeight: 700,
                                                        letterSpacing: "0.14em",
                                                        textTransform: "uppercase",
                                                        cursor: isCurrent || plan.id === "free" ? "default" : "pointer",
                                                        transition: "all 0.15s",
                                                        opacity: processing ? 0.5 : 1,
                                                            ...(isCurrent
                                                            ? { background: "transparent", border: borderLine, borderRadius: 9999, color: T.textDim }
                                                            : plan.id === "free"
                                                            ? { background: "transparent", border: borderLine, borderRadius: 9999, color: T.textDim }
                                                            : plan.popular
                                                            ? { background: "var(--accent-cta, #D5EC5C)", border: "1px solid var(--accent-cta, #D5EC5C)", borderRadius: 9999, color: "var(--accent-contrast, #0C0D0E)" }
                                                            : { background: "transparent", border: `1px solid ${T.goldBorder}`, borderRadius: 9999, color: T.goldDim }),
                                                    }}
                                                    onMouseEnter={e => {
                                                        if (!isCurrent && plan.id !== "free") {
                                                            (e.currentTarget as HTMLElement).style.opacity = "0.85";
                                                        }
                                                    }}
                                                    onMouseLeave={e => {
                                                        (e.currentTarget as HTMLElement).style.opacity = processing ? "0.5" : "1";
                                                    }}
                                                >
                                                    {isCurrent ? "Active Plan" : plan.id === "free" ? "Free Tier" : (
                                                        <>{plan.cta} <ChevronRight size={12} /></>
                                                    )}
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Payment notice */}
                            <div style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                <CreditCard size={12} style={{ flexShrink: 0 }} />
                                <span>Payments processed via Razorpay — UPI, net banking, cards & corporate wallets accepted.</span>
                            </div>

                            {/* ── FAQ ──────────────────────────────────── */}
                            <div style={{ borderTop: borderLine, paddingTop: 28, display: "flex", flexDirection: "column", gap: 20 }}>
                                <SectionLabel>Common Questions</SectionLabel>

                                <div className="grid grid-cols-1 md:grid-cols-2" style={{ gap: 20 }}>
                                    {FAQ.map((item, i) => (
                                        <div key={i} style={{ border: borderLine, borderRadius: 12, borderLeft: `2px solid ${T.goldBorder}`, padding: "16px 20px", background: T.card, display: "flex", flexDirection: "column", gap: 8 }}>
                                            <h3 style={{ fontSize: 13, fontWeight: 600, color: T.text, margin: 0, lineHeight: 1.4 }}>
                                                {item.q}
                                            </h3>
                                            <p style={{ fontSize: 11, color: T.textMuted, margin: 0, lineHeight: 1.65 }}>
                                                {item.a}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* ── Cancel Confirmation Modal ─────────────────────── */}
                    <AnimatePresence>
                        {showCancelConfirm && (
                            <div style={{ position: "fixed", inset: 0, zIndex: 50, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.75)", padding: 16 }}>
                                <motion.div
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: 8 }}
                                    transition={{ duration: 0.18 }}
                                    style={{ width: "100%", maxWidth: 440, background: T.card, border: borderLine, borderRadius: 12, borderTop: "2px solid #F43F5E" }}
                                >
                                    <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16 }}>
                                        {/* Header */}
                                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                            <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", textTransform: "uppercase", color: "#F43F5E" }}>
                                                Irreversible Action
                                            </span>
                                            <h3 style={{ fontSize: 16, fontWeight: 700, color: T.text, margin: 0 }}>Cancel Subscription</h3>
                                        </div>

                                        <p style={{ fontSize: 12, color: T.textMuted, lineHeight: 1.65, margin: 0 }}>
                                            Your plan will remain active until the end of the current billing cycle, after which all Pro and Scale features will be suspended. You may resubscribe at any time.
                                        </p>

                                        {/* Actions */}
                                        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, paddingTop: 4 }}>
                                            <button
                                                onClick={() => setShowCancelConfirm(false)}
                                                disabled={!!processing}
                                                style={{ padding: "8px 18px", background: "transparent", border: borderLine, color: T.textMuted, fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", cursor: "pointer", borderRadius: 12 }}
                                                onMouseEnter={e => { (e.currentTarget as HTMLElement).style.color = T.text; (e.currentTarget as HTMLElement).style.borderColor = T.borderStrong; }}
                                                onMouseLeave={e => { (e.currentTarget as HTMLElement).style.color = T.textMuted; (e.currentTarget as HTMLElement).style.borderColor = T.border; }}
                                            >
                                                Keep Plan
                                            </button>
                                            <button
                                                onClick={handleCancel}
                                                disabled={!!processing}
                                                style={{ padding: "8px 18px", background: T.down, border: `1px solid ${T.down}`, color: "#fff", fontFamily: T.mono, fontSize: 9, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", cursor: "pointer", borderRadius: 12, display: "flex", alignItems: "center", gap: 6, opacity: processing ? 0.6 : 1 }}
                                            >
                                                {processing === "cancel" && <RefreshCw size={12} className="animate-spin" />}
                                                {processing === "cancel" ? "Processing…" : "Confirm Cancellation"}
                                            </button>
                                        </div>
                                    </div>
                                </motion.div>
                            </div>
                        )}
                    </AnimatePresence>
                </div>
            </DashboardLayout>
        </>
    );
}
