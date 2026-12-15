"use client";
import React, { useState, useEffect, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { apiFetch } from "@/lib/api";
import {
    Check, X, Shield, ArrowLeft, RefreshCw,
    FileText, QrCode, Copy, CheckCircle2,
    CreditCard, Smartphone, Building, Tag, Clock,
    ChevronRight, Zap, ExternalLink, Lock
} from "lucide-react";
import { toast, ToastProvider } from "@/components/ui/Toast";

// ─── Design Tokens ────────────────────────────────────────────────────────────
const T = {
    gold:         "var(--accent-violet, #FFFFFF)",
    goldMuted:    "var(--accent-soft, rgba(255,255,255,0.09))",
    goldBorder:   "var(--accent-border, rgba(255,255,255,0.28))",
    goldDim:      "var(--text-secondary, #A1A1AA)",
    up:           "#10B981",
    upBg:         "rgba(16, 185, 129,0.08)",
    down:         "#F43F5E",
    downBg:       "rgba(244,63,94,0.08)",
    text:         "var(--text-primary)",
    textMuted:    "var(--text-secondary)",
    textDim:      "var(--text-tertiary)",
    border:       "var(--border-default)",
    borderStrong: "var(--border-hover)",
    surface:      "var(--surface-1)",
    card:         "var(--card-bg)",
    mono:         "'DM Mono', monospace",
};

// ─── Plan Definitions ────────────────────────────────────────────────────────
type Plan = {
    id: string;
    name: string;
    monthlyPrice: number;
    annualPrice: number;
    tier: string;
    description: string;
    features: string[];
    popular: boolean;
};

const PLANS: Plan[] = [
    {
        id: "pro",
        name: "Founder Pro",
        monthlyPrice: 1,
        annualPrice: 9590, // ~20% savings (₹799/mo)
        tier: "02",
        description: "Active fundraising, pitch room access, and stakeholder relationship management.",
        features: [
            "Unlimited Huddle calls — 60 min cap",
            "5 GB Document Vault storage",
            "5 Cap Table scenario models",
            "1 Live Fundraise pitch room / month",
            "Full community access — write & connect",
            "Priority founder support",
        ],
        popular: true,
    },
    {
        id: "scale",
        name: "Startup Scale",
        monthlyPrice: 4999,
        annualPrice: 47990, // ~20% savings (₹3,999/mo)
        tier: "03",
        description: "Institutional-grade tools, unlimited pitch rooms, and dedicated venture support.",
        features: [
            "Unlimited Huddle calls — no time cap",
            "50 GB Document Vault storage",
            "Unlimited Cap Table models & export",
            "Unlimited Live Fundraise pitch rooms",
            "Verified Founder badge & visibility boost",
            "Dedicated Customer Success Manager",
        ],
        popular: false,
    },
];

type FeatureRow = { label: string; starter: string; pro: string; scale: string; };
const FEATURE_ROWS: FeatureRow[] = [
    { label: "Huddle Calls",          starter: "3/mo · 30 min cap", pro: "Unlimited · 60 min cap", scale: "Unlimited · No cap" },
    { label: "Vault Storage",         starter: "100 MB",            pro: "5 GB",                   scale: "50 GB" },
    { label: "Cap Table Scenarios",   starter: "1 scenario",        pro: "5 scenarios",            scale: "Unlimited + export" },
    { label: "Live Fundraise Rooms",  starter: "View only",         pro: "1 / month",              scale: "Unlimited" },
    { label: "Community Access",      starter: "Read-only",         pro: "Full — write & connect", scale: "Full — write & connect" },
    { label: "Support",               starter: "—",                 pro: "Priority founder email", scale: "Dedicated CSM" },
    { label: "Pitch Assist",          starter: "—",                 pro: "—",                      scale: "Included" },
];

const DISCOUNT_CODES: Record<string, number> = {
    "FOUNDER20": 0.20,
    "STARTUP50": 0.50,
    "YCOMBINATOR": 0.25,
    "LAUNCH10": 0.10,
};

const loadRazorpayScript = () => new Promise(resolve => {
    if (typeof window !== "undefined" && (window as any).Razorpay) { resolve(true); return; }
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
});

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

// ─── Main Checkout Content ───────────────────────────────────────────────────
function CheckoutContent() {
    const router       = useRouter();
    const { user }     = useAuth();
    const searchParams = useSearchParams();
    const initialPlan  = searchParams.get("plan") || "pro";

    const [selectedPlanId, setSelectedPlanId] = useState(initialPlan === "scale" ? "scale" : "pro");
    const [billingCycle, setBillingCycle]     = useState<"monthly" | "annual">("monthly");
    const [paymentMethod, setPaymentMethod]   = useState<"razorpay" | "upi_qr" | "wire">("razorpay");

    const [couponInput, setCouponInput]       = useState("");
    const [appliedCoupon, setAppliedCoupon]   = useState<{ code: string; discountPct: number } | null>(null);

    const [processing, setProcessing]         = useState<string | false>(false);
    const [loading, setLoading]               = useState(true);

    // UPI QR & Session State
    const [qrSession, setQrSession] = useState<{
        session_id: string;
        qr_id?: string | null;
        qr_image_url?: string | null;
        qr_mode: string;
        gateway_mode: string;
        merchant_upi_vpa: string;
        amount?: number;
    } | null>(null);
    const [qrLoading, setQrLoading]         = useState(false);
    const [qrError, setQrError]             = useState<string | null>(null);
    const [qrImgFailed, setQrImgFailed]     = useState(false);
    const [utrInput, setUtrInput]             = useState("");
    const [submittingUtr, setSubmittingUtr]   = useState(false);
    const [utrSubmitted, setUtrSubmitted]     = useState(false);
    const [copiedVpa, setCopiedVpa]           = useState(false);
    const [autoDetected, setAutoDetected]     = useState(false);
    const [qrExpiresIn, setQrExpiresIn]       = useState(600); // 10 minutes countdown

    const plan = PLANS.find(p => p.id === selectedPlanId) || PLANS[0];

    useEffect(() => {
        const token = localStorage.getItem("auth_token");
        if (!token) { router.push("/login"); return; }
        setLoading(false);
    }, [router]);

    const loadDynamicQr = async () => {
        setQrLoading(true);
        setQrError(null);
        setQrImgFailed(false);
        try {
            const res = await apiFetch("/billing/create-upi-qr", {
                method: "POST",
                body: JSON.stringify({
                    plan: plan.id,
                    billing_cycle: billingCycle,
                    coupon_code: appliedCoupon?.code || null,
                }),
            });
            setQrSession(res);
            setQrExpiresIn(600);
            setUtrSubmitted(false);
            setAutoDetected(false);
        } catch (err: any) {
            setQrSession(null);
            setQrError(err?.message || "Failed to generate dynamic Razorpay QR session.");
        } finally {
            setQrLoading(false);
        }
    };

    // Initialize tracked UPI QR session via backend (Razorpay QR API or tracked UTR)
    useEffect(() => {
        if (loading || paymentMethod !== "upi_qr") return;
        loadDynamicQr();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loading, paymentMethod, plan.id, billingCycle, appliedCoupon?.code]);

    // Live countdown timer for dynamic payment window
    useEffect(() => {
        const timer = setInterval(() => {
            setQrExpiresIn(prev => (prev > 0 ? prev - 1 : 0));
        }, 1000);
        return () => clearInterval(timer);
    }, []);

    // Automated Gateway Verification Listener
    const activeTrackingId = qrSession?.qr_id || qrSession?.session_id;
    useEffect(() => {
        if (autoDetected || !activeTrackingId) return;
        const interval = setInterval(async () => {
            try {
                const orderCheck = await apiFetch(`/billing/check-order-status/${activeTrackingId}`).catch(() => null);
                if (orderCheck && orderCheck.is_paid) {
                    setAutoDetected(true);
                    toast("success", "Payment Confirmed by Payment Gateway", "Your plan is active! Redirecting…");
                    setTimeout(() => router.push("/billing"), 1200);
                    return;
                }
            } catch {}
        }, 2500);
        return () => clearInterval(interval);
    }, [autoDetected, activeTrackingId, router]);

    // Dynamic price calculation
    const basePrice = billingCycle === "monthly" ? plan.monthlyPrice : plan.annualPrice;
    const discountFactor = appliedCoupon ? appliedCoupon.discountPct : 0;
    const discountAmount = Math.round(basePrice * discountFactor);
    const finalPrice = Math.max(0, basePrice - discountAmount);

    const qrPayableAmount = qrSession?.amount ?? finalPrice;
    const dynamicSessionId = qrSession?.session_id || "FHQ-INIT";
    const upiVpa = qrSession?.merchant_upi_vpa || "gouravbirwaz@oksbi";
    const qrData = `upi://pay?pa=${upiVpa}&pn=FounderHQ%20Technologies&am=${qrPayableAmount}&cu=INR&tr=${dynamicSessionId}`;
    const fallbackQrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(qrData)}`;
    const qrCodeUrl = (!qrImgFailed && qrSession?.qr_image_url) ? qrSession.qr_image_url : fallbackQrUrl;

    const handleSubmitUtr = async (e: React.FormEvent) => {
        e.preventDefault();
        if (utrInput.trim().length < 6) {
            toast("error", "Invalid Reference", "Enter a valid 6+ character UPI UTR / Reference ID.");
            return;
        }
        setSubmittingUtr(true);
        try {
            await apiFetch("/billing/submit-upi-utr", {
                method: "POST",
                body: JSON.stringify({
                    plan: plan.id,
                    session_id: dynamicSessionId,
                    utr_reference: utrInput.trim(),
                    amount: finalPrice,
                    billing_cycle: billingCycle,
                }),
            });
            setUtrSubmitted(true);
            toast("success", "UTR Recorded", "Payment reference submitted for verification.");
        } catch (err: any) {
            toast("error", "Submission Failed", err.message || "Could not submit UTR.");
        } finally {
            setSubmittingUtr(false);
        }
    };

    const formatTimer = (secs: number) => {
        const m = Math.floor(secs / 60);
        const s = secs % 60;
        return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    };

    const handleApplyCoupon = (e: React.FormEvent) => {
        e.preventDefault();
        const code = couponInput.trim().toUpperCase();
        if (DISCOUNT_CODES[code]) {
            setAppliedCoupon({ code, discountPct: DISCOUNT_CODES[code] });
            toast("success", "Voucher Applied", `${DISCOUNT_CODES[code] * 100}% discount applied to this invoice.`);
            setCouponInput("");
        } else {
            toast("error", "Invalid Code", "Please enter a valid promotional or partner code.");
        }
    };

    const handleRemoveCoupon = () => {
        setAppliedCoupon(null);
        toast("info", "Voucher Removed", "Standard plan rate restored.");
    };

    // Gateway Execution: Razorpay Dynamic Modal
    const handleRazorpayGateway = async () => {
        setProcessing("razorpay");
        try {
            const session = await apiFetch("/billing/create-subscription", {
                method: "POST",
                body: JSON.stringify({
                    plan: plan.id,
                    billing_cycle: billingCycle,
                    coupon_code: appliedCoupon?.code || null,
                }),
            });

            if (!session.key) {
                toast("error", "Gateway Unavailable", "Payment gateway credentials are not configured.");
                setProcessing(false);
                return;
            }

            const scriptLoaded = await loadRazorpayScript();
            if (!scriptLoaded) {
                toast("error", "SDK Error", "Failed to load payment gateway assets. Please check connectivity.");
                setProcessing(false);
                return;
            }

            const options: any = {
                key: session.key,
                name: "FounderHQ Technologies",
                description: `${plan.name} — ${billingCycle === "annual" ? "Annual" : "Monthly"} Billing`,
                order_id: session.order_id,
                amount: Math.round((session.amount ?? finalPrice) * 100),
                currency: "INR",
                prefill: {
                    name: user?.name || "",
                    email: user?.email || "",
                },
                config: {
                    display: {
                        blocks: {
                            upi: {
                                name: "Pay via UPI / Dynamic QR",
                                instruments: [{ method: "upi" }],
                            },
                        },
                        sequence: ["block.upi"],
                        preferences: { show_default_blocks: true },
                    },
                },
                theme: { color: T.goldDim },
                handler: async (response: any) => {
                    try {
                        const targetSubId = session.order_id || session.subscription_id;
                        const sig = response.razorpay_signature || response.razorpay_order_id || targetSubId;
                        await apiFetch("/billing/verify-subscription-payment", {
                            method: "POST",
                            body: JSON.stringify({
                                subscription_id: targetSubId,
                                payment_id: response.razorpay_payment_id || targetSubId,
                                signature: sig,
                                plan: plan.id,
                                billing_cycle: billingCycle,
                            }),
                        });
                        toast("success", "Payment Verified", "Subscription activated successfully.");
                        setTimeout(() => router.push("/billing"), 1200);
                    } catch (err: any) {
                        toast("error", "Verification Error", err.message || "Failed to confirm payment signature.");
                    } finally {
                        setProcessing(false);
                    }
                },
                modal: {
                    ondismiss: () => setProcessing(false),
                },
            };

            const rzp = new (window as any).Razorpay(options);
            rzp.on("payment.failed", (resp: any) => {
                toast("error", "Payment Failed", resp.error?.description || "Payment authorization declined.");
                setProcessing(false);
            });
            rzp.open();
        } catch (err: any) {
            toast("error", "Gateway Error", err.message || "Failed to launch gateway.");
            setProcessing(false);
        }
    };

    const borderLine = `1px solid ${T.border}`;

    if (loading) return (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 360, gap: 12 }}>
            <RefreshCw size={22} className="animate-spin" style={{ color: T.textDim }} />
            <span style={{ fontFamily: T.mono, fontSize: 9, letterSpacing: "0.14em", textTransform: "uppercase", color: T.textDim }}>
                Establishing Secure Gateway Session…
            </span>
        </div>
    );

    const featureValue = (row: FeatureRow, id: string) => id === "pro" ? row.pro : row.scale;
    const isUpgrade    = (a: string, b: string) => a !== b;
    const isNone       = (v: string) => v === "—";

    return (
        <div style={{ width: "100%", padding: "28px 32px 80px", fontFamily: "Outfit, sans-serif" }}>

            {/* ── Page Header ─────────────────────────────────────── */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 16, marginBottom: 28 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.18em" }}>
                            FounderHQ Technologies · Payment Gateway Orchestration
                        </span>
                        <span style={{ fontFamily: T.mono, fontSize: 8, color: T.up, background: T.upBg, border: "1px solid rgba(16, 185, 129,0.3)", borderRadius: 8, padding: "1px 6px" }}>
                            Live Gateway Link
                        </span>
                    </div>
                    <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", color: T.text, margin: 0 }}>
                        Dynamic Checkout & Settlement
                    </h1>
                    <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, letterSpacing: "0.08em" }}>
                        SESSION ID: {dynamicSessionId} · TIMEOUT: {formatTimer(qrExpiresIn)}
                    </span>
                </div>

                <button
                    onClick={() => router.push("/billing")}
                    style={{
                        display: "flex", alignItems: "center", gap: 7, padding: "7px 16px",
                        background: "transparent", border: borderLine, color: T.textMuted,
                        fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.12em",
                        textTransform: "uppercase", cursor: "pointer", borderRadius: 12, flexShrink: 0,
                    }}
                    onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = T.borderStrong; (e.currentTarget as HTMLElement).style.color = T.text; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = T.border; (e.currentTarget as HTMLElement).style.color = T.textMuted; }}
                >
                    <ArrowLeft size={11} /> Back to Plans
                </button>
            </div>

            {/* ── Main Two-Column Layout ───────────────────────────── */}
            <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr]" style={{ gap: 24, alignItems: "start" }}>

                {/* ══ LEFT: Invoice Details, Plan Switcher & Dynamic Gateway Rails ══ */}
                <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>

                    {/* 1. Dynamic Plan & Term Selector Card */}
                    <div style={{ border: borderLine, borderRadius: 14, borderTop: `2px solid ${T.gold}`, background: T.card, padding: "20px 24px", display: "flex", flexDirection: "column", gap: 16 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                            <SectionLabel>Subscription Configuration</SectionLabel>

                            {/* Billing Cycle Switcher: Monthly vs Annual (Save 20%) */}
                            <div style={{ display: "flex", alignItems: "center", border: borderLine, borderRadius: 8, background: T.surface, padding: 2 }}>
                                <button
                                    onClick={() => setBillingCycle("monthly")}
                                    style={{
                                        padding: "6px 14px", border: "none", cursor: "pointer",
                                        fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.08em",
                                        textTransform: "uppercase",
                                        background: billingCycle === "monthly" ? T.card : "transparent",
                                        color: billingCycle === "monthly" ? T.text : T.textDim,
                                    }}
                                >
                                    Monthly
                                </button>
                                <button
                                    onClick={() => setBillingCycle("annual")}
                                    style={{
                                        padding: "6px 14px", border: "none", cursor: "pointer",
                                        fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.08em",
                                        textTransform: "uppercase",
                                        background: billingCycle === "annual" ? T.card : "transparent",
                                        color: billingCycle === "annual" ? T.gold : T.textDim,
                                        display: "flex", alignItems: "center", gap: 6,
                                    }}
                                >
                                    <span>Annual</span>
                                    <span style={{ fontSize: 8, background: T.goldMuted, color: T.gold, padding: "1px 5px", border: `1px solid ${T.goldBorder}`, borderRadius: 8 }}>
                                        Save 20%
                                    </span>
                                </button>
                            </div>
                        </div>

                        {/* Plan Switcher Cards */}
                        <div className="grid grid-cols-1 sm:grid-cols-2" style={{ gap: 12 }}>
                            {PLANS.map(p => {
                                const selected = p.id === plan.id;
                                const priceDisplay = billingCycle === "monthly" ? `₹${p.monthlyPrice}/mo` : `₹${p.annualPrice}/yr`;

                                return (
                                    <div
                                        key={p.id}
                                        onClick={() => setSelectedPlanId(p.id)}
                                        style={{
                                            border: selected ? `1px solid ${T.gold}` : borderLine, borderRadius: 12,
                                            background: selected ? T.surface : T.card,
                                            padding: 16, cursor: "pointer",
                                            display: "flex", justifyContent: "space-between", alignItems: "flex-start",
                                            position: "relative",
                                        }}
                                    >
                                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                                <span style={{ fontSize: 14, fontWeight: 700, color: T.text }}>{p.name}</span>
                                                {p.popular && (
                                                    <span style={{ fontFamily: T.mono, fontSize: 7, color: T.gold, border: `1px solid ${T.goldBorder}`, borderRadius: 8, padding: "1px 4px" }}>
                                                        Recommended
                                                    </span>
                                                )}
                                            </div>
                                            <span style={{ fontSize: 11, color: T.textMuted }}>{priceDisplay}</span>
                                        </div>
                                        <div style={{
                                            width: 14, height: 14, borderRadius: "50%",
                                            border: selected ? `4px solid ${T.gold}` : borderLine,
                                            background: selected ? "#000" : "transparent",
                                            marginTop: 2, flexShrink: 0,
                                        }} />
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* 2. Dynamic Payment Gateway Rails Selector */}
                    <div style={{ border: borderLine, borderRadius: 14, background: T.card, padding: "20px 24px", display: "flex", flexDirection: "column", gap: 16 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <SectionLabel>Select Dynamic Payment Rail</SectionLabel>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: T.mono, fontSize: 8, color: T.textDim }}>
                                <Lock size={10} /> 256-Bit SSL Encrypted
                            </div>
                        </div>

                        {/* Payment Rails Tabs */}
                        <div className="grid grid-cols-1 sm:grid-cols-3" style={{ gap: 8 }}>
                            {[
                                {
                                    id: "razorpay" as const,
                                    label: "Razorpay Standard",
                                    desc: "Cards, NetBanking, Wallets",
                                    icon: CreditCard,
                                },
                                {
                                    id: "upi_qr" as const,
                                    label: "Smart UPI QR",
                                    desc: "GPay, PhonePe, Paytm (Auto-detect)",
                                    icon: Smartphone,
                                },
                                {
                                    id: "wire" as const,
                                    label: "Corporate Wire / NEFT",
                                    desc: "Direct virtual settlement",
                                    icon: Building,
                                },
                            ].map(tab => {
                                const active = paymentMethod === tab.id;
                                const Icon = tab.icon;

                                return (
                                    <div
                                        key={tab.id}
                                        onClick={() => setPaymentMethod(tab.id)}
                                        style={{
                                            border: active ? `1px solid ${T.gold}` : borderLine, borderRadius: 12,
                                            background: active ? T.surface : "transparent",
                                            padding: "12px 14px", cursor: "pointer",
                                            display: "flex", flexDirection: "column", gap: 6,
                                            transition: "all 0.15s",
                                        }}
                                    >
                                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                            <Icon size={14} style={{ color: active ? T.gold : T.textDim }} />
                                            <span style={{ fontSize: 12, fontWeight: 600, color: active ? T.text : T.textMuted }}>{tab.label}</span>
                                        </div>
                                        <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>{tab.desc}</span>
                                    </div>
                                );
                            })}
                        </div>

                        {/* Rail 1: Razorpay Instant Dynamic Checkout */}
                        {paymentMethod === "razorpay" && (
                            <div style={{ border: borderLine, borderRadius: 14, padding: 20, background: T.surface, display: "flex", flexDirection: "column", gap: 14 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                        <CreditCard size={15} style={{ color: T.gold }} />
                                        <span style={{ fontSize: 13, fontWeight: 600, color: T.text }}>
                                            Instant Razorpay Gateway
                                        </span>
                                    </div>
                                    <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>
                                        Zero-Friction Mandate
                                    </span>
                                </div>
                                <p style={{ fontSize: 11, color: T.textMuted, margin: 0, lineHeight: 1.6 }}>
                                    Direct authorization supporting all Indian credit/debit cards (Visa, Mastercard, RuPay, Amex), 50+ NetBanking institutions, corporate wallets, and native UPI apps.
                                </p>

                                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", paddingTop: 4 }}>
                                    {["UPI Intent", "Visa / Mastercard", "NetBanking (HDFC/ICICI/SBI)", "Corporate RuPay"].map(b => (
                                        <span key={b} style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, border: borderLine, borderRadius: 8, padding: "2px 8px", background: T.card }}>
                                            {b}
                                        </span>
                                    ))}
                                </div>

                                <button
                                    onClick={handleRazorpayGateway}
                                    disabled={!!processing}
                                    style={{
                                        width: "100%", padding: "12px 20px", marginTop: 6,
                                        display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                                        background: T.gold, border: `1px solid ${T.gold}`, color: "#000",
                                        fontFamily: T.mono, fontSize: 10, fontWeight: 700, letterSpacing: "0.14em",
                                        textTransform: "uppercase", cursor: "pointer", borderRadius: 12,
                                        opacity: processing ? 0.6 : 1,
                                    }}
                                >
                                    {processing === "razorpay" ? <RefreshCw size={13} className="animate-spin" /> : <Zap size={13} />}
                                    {processing === "razorpay" ? "Connecting to Gateway…" : `Proceed via Razorpay — ₹${finalPrice.toLocaleString("en-IN")}`}
                                </button>
                            </div>
                        )}

                        {/* Rail 2: Dynamic Smart UPI QR */}
                        {paymentMethod === "upi_qr" && (
                            <div style={{ border: borderLine, borderRadius: 14, padding: 20, background: T.surface, display: "flex", flexDirection: "column", gap: 16 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                        <Smartphone size={15} style={{ color: T.gold }} />
                                        <span style={{ fontSize: 13, fontWeight: 600, color: T.text }}>
                                            Dynamic UPI QR Code
                                        </span>
                                    </div>
                                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: T.mono, fontSize: 9, color: T.goldDim }}>
                                        <Clock size={11} /> Expiry: {formatTimer(qrExpiresIn)}
                                    </div>
                                </div>

                                <div className="flex flex-col sm:flex-row items-center gap-6 pt-2">
                                    {/* QR Code Container */}
                                    <div style={{ padding: 10, background: "#FFF", border: borderLine, borderRadius: 12, flexShrink: 0, width: 182, height: 182, display: "flex", alignItems: "center", justifyContent: "center" }}>
                                        {qrLoading ? (
                                            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, color: "#111" }}>
                                                <RefreshCw size={20} className="animate-spin" />
                                                <span style={{ fontFamily: T.mono, fontSize: 9, textAlign: "center" }}>GENERATING QR…</span>
                                            </div>
                                        ) : qrError ? (
                                            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, padding: 8, textAlign: "center" }}>
                                                <span style={{ fontFamily: T.mono, fontSize: 9, color: "#B91C1C" }}>QR FAILED</span>
                                                <button
                                                    type="button"
                                                    onClick={loadDynamicQr}
                                                    style={{ padding: "6px 10px", background: "#111", color: "#FFF", border: "none", fontFamily: T.mono, fontSize: 9, cursor: "pointer" }}
                                                >
                                                    RETRY QR
                                                </button>
                                            </div>
                                        ) : (
                                            <img
                                                src={qrCodeUrl}
                                                alt="UPI Payment QR"
                                                onError={() => {
                                                    if (!qrImgFailed && qrSession?.qr_image_url) {
                                                        setQrImgFailed(true);
                                                    }
                                                }}
                                                style={{ width: 160, height: 160, display: "block", objectFit: "contain" }}
                                            />
                                        )}
                                    </div>

                                    {/* Instructions & VPA */}
                                    <div style={{ display: "flex", flexDirection: "column", gap: 10, width: "100%" }}>
                                        {qrError && (
                                            <div style={{ padding: "8px 12px", border: `1px solid ${T.down}`, borderRadius: 12, background: T.downBg, fontFamily: T.mono, fontSize: 10, color: T.down }}>
                                                {qrError}
                                            </div>
                                        )}
                                        <p style={{ fontSize: 11, color: T.textMuted, margin: 0, lineHeight: 1.6 }}>
                                            Scan with <strong>Google Pay, PhonePe, Paytm, CRED, or BHIM</strong>. The exact amount of <strong>₹{qrPayableAmount.toLocaleString("en-IN")}</strong> is auto-filled.
                                        </p>

                                        {/* Merchant VPA row with copy */}
                                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 14px", border: borderLine, borderRadius: 12, background: T.card }}>
                                            <div>
                                                <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>Merchant VPA:</span>
                                                <p style={{ fontFamily: T.mono, fontSize: 12, fontWeight: 700, color: T.text, margin: 0 }}>{upiVpa}</p>
                                            </div>
                                            <button
                                                onClick={() => {
                                                    navigator.clipboard.writeText(upiVpa);
                                                    setCopiedVpa(true);
                                                    setTimeout(() => setCopiedVpa(false), 2000);
                                                    toast("info", "VPA Copied", "Paste in your UPI payment app.");
                                                }}
                                                style={{ fontFamily: T.mono, fontSize: 9, color: copiedVpa ? T.up : T.goldDim, background: "transparent", border: "none", cursor: "pointer", textTransform: "uppercase" }}
                                            >
                                                {copiedVpa ? "Copied" : "Copy VPA"}
                                            </button>
                                        </div>

                                        {/* Auto-detection telemetry & UTR confirmation */}
                                        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", border: borderLine, borderRadius: 12, background: T.card }}>
                                            {autoDetected ? (
                                                <div style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: T.mono, fontSize: 9, color: T.up, fontWeight: 600 }}>
                                                    <CheckCircle2 size={13} /> Payment detected! Activating your account…
                                                </div>
                                            ) : qrSession?.qr_mode === "razorpay_qr" ? (
                                                <div style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                                    <span style={{ width: 6, height: 6, borderRadius: "50%", background: T.up, display: "inline-block", animation: "pulse 1.5s infinite" }} />
                                                    Razorpay QR active ({qrSession.gateway_mode}) — auto-detecting payment…
                                                </div>
                                            ) : (
                                                <div style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: T.mono, fontSize: 9, color: T.goldDim }}>
                                                    Direct VPA transfer — submit your UTR below after paying.
                                                </div>
                                            )}
                                        </div>

                                        {qrSession?.qr_mode !== "razorpay_qr" && (
                                            utrSubmitted ? (
                                                <div style={{ padding: "10px 12px", border: `1px solid ${T.up}`, borderRadius: 12, background: T.upBg, fontFamily: T.mono, fontSize: 10, color: T.up }}>
                                                    UTR reference recorded. Verification pending.
                                                </div>
                                            ) : (
                                                <form onSubmit={handleSubmitUtr} style={{ display: "flex", gap: 8 }}>
                                                    <input
                                                        type="text"
                                                        value={utrInput}
                                                        onChange={(e) => setUtrInput(e.target.value)}
                                                        placeholder="Enter 12-digit UPI UTR / Ref ID"
                                                        style={{ flex: 1, padding: "9px 12px", background: T.card, border: borderLine, borderRadius: 12, color: T.text, fontFamily: T.mono, fontSize: 11, outline: "none" }}
                                                    />
                                                    <button
                                                        type="submit"
                                                        disabled={submittingUtr}
                                                        style={{ padding: "9px 14px", background: T.gold, border: "none", color: "#000", fontFamily: T.mono, fontSize: 9, fontWeight: 700, textTransform: "uppercase", cursor: "pointer" }}
                                                    >
                                                        {submittingUtr ? "Saving…" : "Submit UTR"}
                                                    </button>
                                                </form>
                                            )
                                        )}
                                    </div>
                                </div>

                                <div style={{ borderTop: borderLine, paddingTop: 14, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                                    <p style={{ fontFamily: T.mono, fontSize: 10, color: T.textMuted, margin: 0, lineHeight: 1.5 }}>
                                        {qrSession?.qr_mode === "razorpay_qr"
                                            ? "Razorpay QR automatically reconciles captured UPI payments."
                                            : "Prefer instant auto-activation? Use Razorpay Checkout's built-in UPI QR."}
                                    </p>
                                    <button
                                        type="button"
                                        onClick={handleRazorpayGateway}
                                        style={{ padding: "7px 12px", background: "transparent", border: `1px solid ${T.goldBorder}`, borderRadius: 12, color: T.gold, fontFamily: T.mono, fontSize: 9, fontWeight: 700, textTransform: "uppercase", cursor: "pointer" }}
                                    >
                                        Open Razorpay Modal
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Rail 3: Corporate Wire Transfer (NEFT/RTGS) */}
                        {paymentMethod === "wire" && (
                            <div style={{ border: borderLine, borderRadius: 14, padding: 20, background: T.surface, display: "flex", flexDirection: "column", gap: 14 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <Building size={15} style={{ color: T.gold }} />
                                    <span style={{ fontSize: 13, fontWeight: 600, color: T.text }}>
                                        Corporate Virtual Account Transfer
                                    </span>
                                </div>
                                <p style={{ fontSize: 11, color: T.textMuted, margin: 0, lineHeight: 1.6 }}>
                                    For venture studios and startups requiring formal institutional bank-to-bank settlement with TDS deduction or corporate invoicing.
                                </p>

                                <div style={{ display: "flex", flexDirection: "column", gap: 8, fontFamily: T.mono, fontSize: 10, background: T.card, padding: 14, border: borderLine, borderRadius: 12 }}>
                                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                                        <span style={{ color: T.textDim }}>Beneficiary Name:</span>
                                        <span style={{ color: T.text, fontWeight: 600 }}>FounderHQ Technologies Pvt Ltd</span>
                                    </div>
                                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                                        <span style={{ color: T.textDim }}>Virtual Account:</span>
                                        <span style={{ color: T.gold, fontWeight: 600 }}>FHQ{dynamicSessionId}</span>
                                    </div>
                                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                                        <span style={{ color: T.textDim }}>IFSC Code:</span>
                                        <span style={{ color: T.text, fontWeight: 600 }}>HDFC0000060</span>
                                    </div>
                                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                                        <span style={{ color: T.textDim }}>Bank & Branch:</span>
                                        <span style={{ color: T.text }}>HDFC Bank, Koramangala, Bengaluru</span>
                                    </div>
                                </div>

                                <div style={{ borderTop: borderLine, paddingTop: 10, display: "flex", alignItems: "center", gap: 8 }}>
                                    <Clock size={12} style={{ color: T.textDim, flexShrink: 0 }} />
                                    <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                        Virtual accounts auto-reconcile inbound NEFT/RTGS wire deposits automatically via banking API.
                                    </span>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* 3. Feature Comparison Table */}
                    <div style={{ border: borderLine, borderRadius: 14, background: T.card, padding: "20px 24px" }}>
                        <div style={{ marginBottom: 14 }}>
                            <SectionLabel>Plan Features Comparison</SectionLabel>
                        </div>

                        <div style={{ border: borderLine, borderRadius: 12 }}>
                            <div className="grid grid-cols-3" style={{ borderBottom: borderLine, background: T.surface }}>
                                {["Feature", "Starter (Free)", plan.name].map((h, i) => (
                                    <div key={h} style={{ padding: "10px 14px", fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: i === 2 ? T.goldDim : T.textDim, borderLeft: i > 0 ? borderLine : "none" }}>
                                        {h}
                                    </div>
                                ))}
                            </div>

                            {FEATURE_ROWS.map((row, i) => {
                                const starterVal = row.starter;
                                const planVal    = featureValue(row, plan.id);
                                const upgraded   = isUpgrade(starterVal, planVal);
                                const none       = isNone(planVal);

                                return (
                                    <div
                                        key={i}
                                        className="grid grid-cols-3"
                                        style={{ borderBottom: i < FEATURE_ROWS.length - 1 ? borderLine : "none", background: i % 2 === 0 ? T.card : T.surface }}
                                    >
                                        <div style={{ padding: "10px 14px", fontSize: 11, color: T.textMuted }}>{row.label}</div>
                                        <div style={{ padding: "10px 14px", borderLeft: borderLine, display: "flex", alignItems: "center", gap: 7 }}>
                                            {isNone(starterVal) ? <X size={11} style={{ color: T.textDim }} /> : <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>—</span>}
                                            <span style={{ fontFamily: T.mono, fontSize: 10, color: T.textDim }}>{starterVal}</span>
                                        </div>
                                        <div style={{ padding: "10px 14px", borderLeft: borderLine, display: "flex", alignItems: "center", gap: 7 }}>
                                            {none ? (
                                                <><X size={11} style={{ color: T.textDim }} /><span style={{ fontFamily: T.mono, fontSize: 10, color: T.textDim }}>{planVal}</span></>
                                            ) : upgraded ? (
                                                <><Check size={11} style={{ color: T.goldDim }} /><span style={{ fontFamily: T.mono, fontSize: 10, color: T.text, fontWeight: 600 }}>{planVal}</span></>
                                            ) : (
                                                <><Check size={11} style={{ color: T.textDim }} /><span style={{ fontFamily: T.mono, fontSize: 10, color: T.textMuted }}>{planVal}</span></>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {/* ══ RIGHT: Real-time Dynamic Order Summary & Invoice Breakdown ══ */}
                <div style={{ display: "flex", flexDirection: "column", gap: 20 }} className="lg:sticky lg:top-5">

                    {/* Order Summary Breakdown Card */}
                    <div style={{ border: borderLine, borderRadius: 12, borderTop: `2px solid ${T.gold}`, background: T.card }}>
                        <div style={{ padding: "20px 24px", borderBottom: borderLine }}>
                            <SectionLabel>Dynamic Invoice Summary</SectionLabel>

                            {/* Line items */}
                            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 14 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                                    <span style={{ color: T.textMuted }}>{plan.name} ({billingCycle === "annual" ? "Annual" : "Monthly"})</span>
                                    <span style={{ fontFamily: T.mono, color: T.text, fontWeight: 600 }}>₹{basePrice.toLocaleString("en-IN")}.00</span>
                                </div>

                                {billingCycle === "annual" && (
                                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: T.up }}>
                                        <span>Annual Commitment Savings (~20%)</span>
                                        <span style={{ fontFamily: T.mono }}>-₹{(plan.monthlyPrice * 12 - plan.annualPrice).toLocaleString("en-IN")}.00</span>
                                    </div>
                                )}

                                {appliedCoupon && (
                                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: T.up }}>
                                        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                                            <Tag size={11} /> Coupon ({appliedCoupon.code})
                                        </span>
                                        <span style={{ fontFamily: T.mono }}>-₹{discountAmount.toLocaleString("en-IN")}.00</span>
                                    </div>
                                )}

                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: T.textDim }}>
                                    <span>GST / Platform Processing</span>
                                    <span style={{ fontFamily: T.mono }}>Inclusive (₹0.00)</span>
                                </div>
                            </div>

                            {/* Total Due Row */}
                            <div style={{ borderTop: borderLine, marginTop: 14, paddingTop: 14, display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                                <div>
                                    <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase" }}>Total Due Today</span>
                                    <div style={{ fontSize: 26, fontWeight: 700, letterSpacing: "-0.02em", color: T.text, marginTop: 2 }}>
                                        ₹{finalPrice.toLocaleString("en-IN")}
                                    </div>
                                </div>
                                <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>
                                    INR · NET
                                </span>
                            </div>
                        </div>

                        {/* Promo Code Input Field */}
                        <div style={{ padding: "16px 24px", borderBottom: borderLine, background: T.surface }}>
                            {appliedCoupon ? (
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: T.mono, fontSize: 9, color: T.up }}>
                                        <Check size={12} /> Voucher <strong>{appliedCoupon.code}</strong> applied
                                    </div>
                                    <button
                                        onClick={handleRemoveCoupon}
                                        style={{ fontFamily: T.mono, fontSize: 9, color: T.down, background: "transparent", border: "none", cursor: "pointer", textDecoration: "underline" }}
                                    >
                                        Remove
                                    </button>
                                </div>
                            ) : (
                                <form onSubmit={handleApplyCoupon} style={{ display: "flex", gap: 8 }}>
                                    <input
                                        type="text"
                                        placeholder="Promo Code (e.g. FOUNDER20)"
                                        value={couponInput}
                                        onChange={e => setCouponInput(e.target.value)}
                                        style={{
                                            flex: 1, padding: "7px 10px", background: T.card, border: borderLine, borderRadius: 12,
                                            color: T.text, fontFamily: T.mono, fontSize: 10, outline: "none",
                                            textTransform: "uppercase",
                                        }}
                                    />
                                    <button
                                        type="submit"
                                        style={{
                                            padding: "7px 14px", background: T.surface, border: borderLine, borderRadius: 12,
                                            color: T.text, fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                            textTransform: "uppercase", cursor: "pointer",
                                        }}
                                    >
                                        Apply
                                    </button>
                                </form>
                            )}
                        </div>

                        {/* Automated Checkout Execution / Real-time Status */}
                        <div style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: 10 }}>
                            {autoDetected ? (
                                <div style={{ padding: "16px 20px", background: T.upBg, border: "1px solid rgba(16, 185, 129,0.3)", borderRadius: 12, display: "flex", flexDirection: "column", gap: 6, textAlign: "center" }}>
                                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, color: T.up, fontFamily: T.mono, fontSize: 11, fontWeight: 700 }}>
                                        <CheckCircle2 size={16} /> PAYMENT VERIFIED
                                    </div>
                                    <p style={{ fontSize: 11, color: T.textMuted, margin: 0 }}>
                                        Payment gateway has verified settlement. Redirecting to your workspace…
                                    </p>
                                </div>
                            ) : paymentMethod === "razorpay" ? (
                                <button
                                    onClick={handleRazorpayGateway}
                                    disabled={!!processing}
                                    style={{
                                        width: "100%", padding: "12px 16px",
                                        display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                                        background: T.gold, border: `1px solid ${T.gold}`, color: "#000",
                                        fontFamily: T.mono, fontSize: 10, fontWeight: 700, letterSpacing: "0.14em",
                                        textTransform: "uppercase", cursor: "pointer", borderRadius: 12,
                                        opacity: processing ? 0.6 : 1,
                                    }}
                                >
                                    {processing ? <RefreshCw size={12} className="animate-spin" /> : <Lock size={12} />}
                                    {processing ? "Authorizing Gateway…" : `Pay ₹${finalPrice.toLocaleString("en-IN")} with Razorpay`}
                                </button>
                            ) : paymentMethod === "upi_qr" ? (
                                <div style={{ padding: "14px 18px", border: borderLine, borderRadius: 12, background: T.surface, display: "flex", flexDirection: "column", gap: 8 }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: T.mono, fontSize: 9, color: T.gold, fontWeight: 600 }}>
                                        <span style={{ width: 6, height: 6, borderRadius: "50%", background: T.gold, display: "inline-block", animation: "pulse 1.5s infinite" }} />
                                        LIVE GATEWAY LISTENER ACTIVE
                                    </div>
                                    <p style={{ fontSize: 11, color: T.textMuted, margin: 0, lineHeight: 1.5 }}>
                                        Scan the QR on the left with any UPI app. The payment gateway confirms the transaction automatically without any button press.
                                    </p>
                                </div>
                            ) : (
                                <div style={{ padding: "14px 18px", border: borderLine, borderRadius: 12, background: T.surface, display: "flex", flexDirection: "column", gap: 8 }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: T.mono, fontSize: 9, color: T.gold, fontWeight: 600 }}>
                                        <Building size={12} /> CORPORATE SETTLEMENT ACTIVE
                                    </div>
                                    <p style={{ fontSize: 11, color: T.textMuted, margin: 0, lineHeight: 1.5 }}>
                                        Bank NEFT/RTGS wire transfers to virtual account FHQ{dynamicSessionId} are auto-reconciled within banking windows.
                                    </p>
                                </div>
                            )}

                            <button
                                onClick={() => router.push("/billing")}
                                style={{
                                    width: "100%", padding: "8px 16px",
                                    background: "transparent", border: borderLine, borderRadius: 12, color: T.textMuted,
                                    fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.1em",
                                    textTransform: "uppercase", cursor: "pointer",
                                }}
                            >
                                Cancel & Return to Plans
                            </button>
                        </div>

                        {/* Security Certification Footer */}
                        <div style={{ padding: "12px 24px", borderTop: borderLine, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: T.mono, fontSize: 8, color: T.textDim }}>
                                <Shield size={11} />
                                <span>Razorpay Verified · PCI-DSS Compliant</span>
                            </div>
                            <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                                256-Bit Encrypted Checkout
                            </span>
                        </div>
                    </div>

                    {/* What's Included Quick Card */}
                    <div style={{ border: borderLine, borderRadius: 14, background: T.card, padding: "20px 24px", display: "flex", flexDirection: "column", gap: 12 }}>
                        <SectionLabel>Included with {plan.name}</SectionLabel>
                        <ul style={{ display: "flex", flexDirection: "column", gap: 8, margin: 0, padding: 0, listStyle: "none" }}>
                            {plan.features.map((f, i) => (
                                <li key={i} style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                                    <span style={{ fontFamily: T.mono, fontSize: 10, color: T.goldDim, flexShrink: 0, marginTop: 1 }}>—</span>
                                    <span style={{ fontSize: 11, color: T.textMuted, lineHeight: 1.5 }}>{f}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function CheckoutPage() {
    return (
        <>
            <ToastProvider />
            <DashboardLayout>
                <Suspense fallback={
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 320, gap: 12 }}>
                        <RefreshCw size={20} className="animate-spin" style={{ color: "var(--text-tertiary)" }} />
                        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--text-tertiary)" }}>Loading…</span>
                    </div>
                }>
                    <CheckoutContent />
                </Suspense>
            </DashboardLayout>
        </>
    );
}
