"use client";
import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { apiFetch } from '@/lib/api';
import {
    Check, X, Shield, ArrowLeft, Loader2, FileText, QrCode, Copy, CheckCircle2, FlaskConical
} from 'lucide-react';
import { toast, ToastProvider } from '@/components/ui/Toast';

type Plan = {
    id: string;
    name: string;
    price: string;
    priceRaw: number;
    tier: string;
    description: string;
    features: string[];
    cta: string;
    popular: boolean;
};

const PLANS: Plan[] = [
    {
        id: "pro",
        name: "Founder Pro",
        price: "₹999",
        priceRaw: 999,
        tier: "02",
        description: "Active fundraising and relationship management.",
        features: [
            "Unlimited Huddle calls — 60 min cap",
            "5 GB Document Vault storage",
            "5 Cap Table scenario models",
            "1 Live Fundraise pitch room / month",
            "Full community access — write & connect",
            "Priority email support"
        ],
        cta: "Upgrade to Pro",
        popular: true
    },
    {
        id: "scale",
        name: "Startup Scale",
        price: "₹4,999",
        priceRaw: 4999,
        tier: "03",
        description: "Institutional-grade tools for established startups.",
        features: [
            "Unlimited Huddle calls — no time cap",
            "50 GB Document Vault storage",
            "Unlimited Cap Table models & export",
            "Unlimited Live Fundraise pitch rooms",
            "Verified Founder badge & visibility boost",
            "Dedicated Customer Success Manager"
        ],
        cta: "Upgrade to Scale",
        popular: false
    }
];

type FeatureRow = {
    label: string;
    starter: string;
    pro: string;
    scale: string;
};

const FEATURE_ROWS: FeatureRow[] = [
    { label: "Huddle Calls",         starter: "3/mo · 30 min cap", pro: "Unlimited · 60 min cap", scale: "Unlimited · No cap" },
    { label: "Vault Storage",        starter: "100 MB",            pro: "5 GB",                   scale: "50 GB" },
    { label: "Cap Table Scenarios",  starter: "1 scenario",        pro: "5 scenarios",            scale: "Unlimited + export" },
    { label: "Live Fundraise Rooms", starter: "View only",         pro: "1 / month",              scale: "Unlimited" },
    { label: "Community Access",     starter: "Read-only",         pro: "Full — write & connect", scale: "Full — write & connect" },
    { label: "Support",              starter: "—",                 pro: "Priority email",         scale: "Dedicated CSM" },
    { label: "Pitch Assist",         starter: "—",                 pro: "—",                      scale: "Included" },
];

const loadRazorpayScript = () => {
    return new Promise((resolve) => {
        if (typeof window !== "undefined" && (window as any).Razorpay) {
            resolve(true);
            return;
        }
        const script = document.createElement("script");
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);
        document.body.appendChild(script);
    });
};

function CheckoutContent() {
    const router = useRouter();
    const { user } = useAuth();
    const searchParams = useSearchParams();
    const planId = searchParams.get('plan');
    const [processing, setProcessing] = useState<string | false>(false);
    const [loading, setLoading] = useState(true);
    const [showUpiModal, setShowUpiModal] = useState(false);
    const [utrNumber, setUtrNumber] = useState("");
    const [copiedUpi, setCopiedUpi] = useState(false);
    const [isVerifyingUpi, setIsVerifyingUpi] = useState(false);
    const [autoDetected, setAutoDetected] = useState(false);

    const plan = PLANS.find(p => p.id === planId);

    useEffect(() => {
        const token = localStorage.getItem('auth_token');
        if (!token) { router.push('/login'); return; }
        setLoading(false);
    }, [router]);

    useEffect(() => {
        if (!showUpiModal) return;
        const interval = setInterval(async () => {
            try {
                const sub = await apiFetch('/billing/subscription');
                if (sub.status === 'active') {
                    setAutoDetected(true);
                    toast("success", "Payment Detected Automatically!", "Confirmation email dispatched. Redirecting...");
                    setTimeout(() => {
                        router.push('/billing');
                    }, 1500);
                }
            } catch (e) {
                // Ignore polling errors
            }
        }, 3000);
        return () => clearInterval(interval);
    }, [showUpiModal, router]);

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center py-28 gap-4">
                <Loader2 className="w-8 h-8 text-[#B8892A] animate-spin" />
                <p className="text-[#4A4540] text-[10px] uppercase tracking-[0.25em] font-mono">
                    Preparing invoice
                </p>
            </div>
        );
    }

    if (!plan) {
        return (
            <div className="text-center py-28 space-y-4">
                <p className="text-[#C97B63] text-sm font-mono">Invalid subscription plan specified.</p>
                <button
                    onClick={() => router.push('/billing')}
                    className="text-[#B8892A] underline underline-offset-4 font-mono text-[11px] uppercase tracking-[0.2em]"
                >
                    Back to Plans
                </button>
            </div>
        );
    }

    const upiVpa = "founderhq@upi";
    const qrData = `upi://pay?pa=${upiVpa}&pn=FounderHQ%20Technologies&am=${plan.priceRaw}&cu=INR`;
    const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(qrData)}`;

    const invoiceRef = `FHQ-${plan.tier}-${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}`;

    const handleCopyUpi = () => {
        navigator.clipboard.writeText(upiVpa);
        setCopiedUpi(true);
        setTimeout(() => setCopiedUpi(false), 2000);
        toast("info", "UPI ID Copied", "VPA copied to clipboard!");
    };

    const handleUpiQrConfirm = async () => {
        setIsVerifyingUpi(true);
        try {
            const refId = utrNumber.trim() || ("upi_qr_" + Date.now());
            await apiFetch('/billing/activate-upi-subscription', {
                method: 'POST',
                body: JSON.stringify({
                    plan: plan.id,
                    reference_id: refId,
                    amount: plan.priceRaw
                })
            });
            toast("success", "UPI Payment Confirmed", `${plan.name} has been activated successfully!`);
            setShowUpiModal(false);
            setTimeout(() => {
                router.push('/billing');
            }, 1200);
        } catch (err: any) {
            toast("error", "Verification Failed", err.message);
        } finally {
            setIsVerifyingUpi(false);
        }
    };

    const handleSimulatedUpiUpgrade = async () => {
        setProcessing(plan.id);
        try {
            const refId = "sim_upi_" + Date.now();
            await apiFetch('/billing/activate-upi-subscription', {
                method: 'POST',
                body: JSON.stringify({
                    plan: plan.id,
                    reference_id: refId,
                    amount: plan.priceRaw
                })
            });
            toast("success", "Demo Activation Successful", `${plan.name} has been activated for testing.`);
            setTimeout(() => {
                router.push('/billing');
            }, 1200);
        } catch (err: any) {
            toast("error", "Activation Failed", err.message);
        } finally {
            setProcessing(false);
        }
    };

    const handleUpgrade = async () => {
        setProcessing(plan.id);
        try {
            const session = await apiFetch('/billing/create-subscription', {
                method: 'POST',
                body: JSON.stringify({ plan: plan.id })
            });

            const scriptLoaded = await loadRazorpayScript();
            if (!scriptLoaded) {
                toast("error", "SDK Load Failed", "Failed to load Razorpay SDK. Please check your internet connection.");
                setProcessing(false);
                return;
            }

            const options: any = {
                key: session.key,
                name: "FounderHQ Technologies",
                description: `${plan.name} — Monthly Subscription`,
                prefill: { name: user?.name || "", email: user?.email || "" },
                theme: { color: "#B8892A" },
                handler: async function (response: any) {
                    try {
                        const targetSubId = session.order_id || session.subscription_id;
                        const sig = response.razorpay_signature || response.razorpay_order_id || targetSubId;
                        await apiFetch('/billing/verify-subscription-payment', {
                            method: 'POST',
                            body: JSON.stringify({
                                subscription_id: targetSubId,
                                payment_id: response.razorpay_payment_id || response.razorpay_order_id || targetSubId,
                                signature: sig
                            })
                        });
                        toast("success", "Activated", "Subscription confirmed successfully.");
                        setTimeout(() => {
                            router.push('/billing');
                        }, 1500);
                    } catch (err: any) {
                        toast("error", "Activation Failed", err.message);
                    } finally { setProcessing(false); }
                },
                modal: {
                    ondismiss: () => { setProcessing(false); }
                }
            };

            if (session.order_id) {
                options.order_id = session.order_id;
                options.amount = session.amount * 100;
                options.currency = "INR";
            } else {
                options.subscription_id = session.subscription_id;
            }
            const rzp = new (window as any).Razorpay(options);
            rzp.on('payment.failed', function (resp: any) {
                console.error("Razorpay Payment Failed:", resp);
                toast("error", "Razorpay Error", resp.error?.description || "Payment failed on Razorpay test gateway.");
                setProcessing(false);
            });
            rzp.open();
        } catch (err: any) {
            toast("error", "Billing Error", err.message || "Failed to initiate checkout.");
            setProcessing(false);
        }
    };

    const today = new Date().toLocaleDateString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric'
    }).toUpperCase();

    const featureValue = (row: FeatureRow, planId: string): string => {
        if (planId === "free") return row.starter;
        if (planId === "pro") return row.pro;
        return row.scale;
    };

    const isUpgrade = (starterVal: string, planVal: string) => starterVal !== planVal;
    const isNotIncluded = (val: string) => val === "—";

    return (
        <div className="max-w-4xl mx-auto px-6 py-10 space-y-8" style={{ fontFamily: "'Georgia', serif" }}>

            {/* ── Letterhead ── */}
            <div className="border-b border-[#B8892A]/30 pb-6 flex items-end justify-between">
                <div>
                    <p className="text-[10px] uppercase tracking-[0.25em] text-[#B8892A]/70 font-mono mb-2">
                        FounderHQ Technologies · Subscription Checkout
                    </p>
                    <h1 className="text-[28px] font-bold text-[#F5F0E8] leading-none tracking-tight">
                        Billing Invoice
                    </h1>
                    <p className="text-[10px] text-[#4A4540] font-mono mt-2 tracking-[0.1em]">
                        REF {invoiceRef}
                    </p>
                </div>
                <button
                    onClick={() => router.push('/billing')}
                    className="flex items-center gap-2 text-[11px] uppercase tracking-[0.15em] text-[#7A7067] hover:text-[#B8892A] transition-colors duration-200 font-mono"
                >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back to Plans
                </button>
            </div>

            {/* ── Invoice Card ── */}
            <div className="border border-[#B8892A]/25 bg-[#0E0C0A] relative overflow-hidden">
                <div className="h-[2px] bg-gradient-to-r from-[#B8892A] via-[#D4A83A] to-[#B8892A]/20" />

                {/* Header block with watermark tier numeral */}
                <div className="px-8 pt-8 pb-6 border-b border-[#1E1C18] relative">
                    <span
                        className="absolute right-6 top-2 text-[96px] font-bold leading-none select-none pointer-events-none"
                        style={{ color: 'rgba(184,137,42,0.05)', fontFamily: "'Georgia', serif" }}
                    >
                        {plan.tier}
                    </span>
                    <div className="relative flex items-start justify-between">
                        <div>
                            <div className="flex items-center gap-3 mb-3">
                                <FileText className="w-4 h-4 text-[#B8892A]" />
                                <span className="text-[10px] uppercase tracking-[0.25em] text-[#B8892A] font-mono">
                                    Tier {plan.tier} · Invoice Preview
                                </span>
                            </div>
                            <h2 className="text-2xl font-bold text-[#F5F0E8] tracking-tight">
                                {plan.name}
                            </h2>
                            <p className="text-[#7A7067] text-xs mt-1.5 font-sans max-w-sm leading-relaxed">
                                {plan.description}
                            </p>
                        </div>
                        <div className="text-right space-y-1">
                            <p className="text-[10px] uppercase tracking-[0.15em] text-[#3A3530] font-mono">
                                Issued
                            </p>
                            <p className="text-xs text-[#7A7067] font-mono">{today}</p>
                        </div>
                    </div>
                </div>

                {/* Summary strip */}
                <div className="px-8 py-5 border-b border-[#1E1C18] grid grid-cols-3 gap-6">
                    <div>
                        <p className="text-[10px] uppercase tracking-[0.15em] text-[#3A3530] font-mono mb-1">Plan</p>
                        <p className="text-sm text-[#F5F0E8] font-semibold">{plan.name}</p>
                    </div>
                    <div>
                        <p className="text-[10px] uppercase tracking-[0.15em] text-[#3A3530] font-mono mb-1">Billing Period</p>
                        <p className="text-sm text-[#F5F0E8] font-semibold">Monthly</p>
                    </div>
                    <div>
                        <p className="text-[10px] uppercase tracking-[0.15em] text-[#3A3530] font-mono mb-1">Rate</p>
                        <p className="text-sm text-[#F5F0E8] font-semibold">{plan.price}/mo</p>
                    </div>
                </div>

                {/* Feature comparison */}
                <div className="px-8 py-6">
                    <p className="text-[10px] uppercase tracking-[0.25em] text-[#B8892A]/60 font-mono mb-4">
                        Feature Comparison — Starter vs {plan.name}
                    </p>

                    <div className="border border-[#1E1C18] overflow-hidden">
                        <div className="grid grid-cols-3 bg-[#0B0908] border-b border-[#1E1C18]">
                            <div className="px-4 py-3 text-[10px] uppercase tracking-[0.15em] text-[#3A3530] font-mono">
                                Feature
                            </div>
                            <div className="px-4 py-3 text-[10px] uppercase tracking-[0.15em] text-[#3A3530] font-mono border-l border-[#1E1C18]">
                                Starter (Free)
                            </div>
                            <div className="px-4 py-3 text-[10px] uppercase tracking-[0.15em] text-[#B8892A] font-mono border-l border-[#1E1C18]">
                                {plan.name}
                            </div>
                        </div>

                        {FEATURE_ROWS.map((row, i) => {
                            const starterVal = row.starter;
                            const planVal = featureValue(row, plan.id);
                            const upgraded = isUpgrade(starterVal, planVal);
                            const planNotIncluded = isNotIncluded(planVal);

                            return (
                                <div
                                    key={i}
                                    className={`grid grid-cols-3 ${
                                        i < FEATURE_ROWS.length - 1 ? 'border-b border-[#1E1C18]' : ''
                                    } ${i % 2 === 0 ? 'bg-[#0E0C0A]' : 'bg-[#0B0908]'}`}
                                >
                                    <div className="px-4 py-3.5 text-xs text-[#C5BDB0] font-sans flex items-center">
                                        {row.label}
                                    </div>
                                    <div className="px-4 py-3.5 text-xs text-[#4A4540] font-mono border-l border-[#1E1C18] flex items-center gap-2">
                                        {isNotIncluded(starterVal) ? (
                                            <X className="w-3.5 h-3.5 text-[#3A3530] flex-shrink-0" />
                                        ) : (
                                            <span className="text-[#3A3530] flex-shrink-0">—</span>
                                        )}
                                        <span>{starterVal}</span>
                                    </div>
                                    <div className="px-4 py-3.5 text-xs font-mono border-l border-[#1E1C18] flex items-center gap-2">
                                        {planNotIncluded ? (
                                            <>
                                                <X className="w-3.5 h-3.5 text-[#3A3530] flex-shrink-0" />
                                                <span className="text-[#3A3530]">{planVal}</span>
                                            </>
                                        ) : upgraded ? (
                                            <>
                                                <Check className="w-3.5 h-3.5 text-[#B8892A] flex-shrink-0" />
                                                <span className="text-[#F5F0E8] font-semibold">{planVal}</span>
                                            </>
                                        ) : (
                                            <>
                                                <Check className="w-3.5 h-3.5 text-[#4A4540] flex-shrink-0" />
                                                <span className="text-[#7A7067]">{planVal}</span>
                                            </>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* ── Total + actions ── */}
                <div className="px-8 py-6 border-t border-[#1E1C18] bg-[#0B0908]">
                    <div className="flex items-end justify-between mb-6">
                        <div>
                            <p className="text-[10px] uppercase tracking-[0.15em] text-[#3A3530] font-mono mb-1">
                                Total Due Today
                            </p>
                            <div className="flex items-baseline gap-2">
                                <span className="text-3xl font-bold text-[#F5F0E8] tracking-tight">
                                    {plan.price}
                                </span>
                                <span className="text-[#4A4540] text-[10px] font-mono uppercase tracking-[0.1em]">/mo · billed monthly</span>
                            </div>
                        </div>
                        <div className="text-right">
                            <p className="text-[10px] uppercase tracking-[0.15em] text-[#3A3530] font-mono mb-1">
                                Amount (INR)
                            </p>
                            <p className="text-lg text-[#F5F0E8] font-bold font-mono">
                                ₹{plan.priceRaw.toLocaleString('en-IN')}.00
                            </p>
                        </div>
                    </div>

                    {/* Primary action row */}
                    <div className="flex flex-col sm:flex-row items-center gap-3">
                        <button
                            onClick={() => router.push('/billing')}
                            disabled={!!processing}
                            className="w-full sm:w-auto flex items-center justify-center gap-2 text-[11px] uppercase tracking-[0.15em] text-[#4A4540] hover:text-[#B8892A] font-mono border border-[#2A2520] hover:border-[#B8892A]/30 px-5 py-3.5 transition-all duration-200"
                        >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            Back
                        </button>

                        <button
                            onClick={() => setShowUpiModal(true)}
                            disabled={!!processing}
                            className="flex-1 w-full bg-[#B8892A] hover:bg-[#C99A35] text-[#0B0908] py-3.5 text-[11px] uppercase tracking-[0.18em] font-mono font-bold transition-all duration-200 flex items-center justify-center gap-2.5"
                        >
                            <QrCode className="w-4 h-4" />
                            Scan &amp; Pay via UPI — {plan.price}
                        </button>
                    </div>

                    <div className="flex items-center justify-between mt-4">
                        <div className="flex items-center gap-2 text-[#3A3530] text-[10px] font-mono">
                            <Shield className="w-3 h-3 flex-shrink-0" />
                            <span>Secured by UPI &amp; Razorpay · 256-bit SSL · Instant activation</span>
                        </div>

                        {/* Dev-only path, visually demoted and separated from real payment */}
                        <button
                            onClick={handleSimulatedUpiUpgrade}
                            disabled={!!processing}
                            className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.15em] font-mono text-[#4A4540] hover:text-[#B8892A] transition-colors duration-200"
                            title="Instantly activate subscription in local test mode"
                        >
                            {processing === plan.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                                <FlaskConical className="w-3 h-3" />
                            )}
                            Test-Mode Activation
                        </button>
                    </div>
                </div>
            </div>

            {/* ── UPI QR Code Payment Modal ── */}
            {showUpiModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4">
                    <div className="bg-[#0E0C0A] border border-[#B8892A]/40 max-w-md w-full p-6 relative shadow-2xl space-y-6">
                        <div className="h-[2px] absolute top-0 left-0 right-0 bg-gradient-to-r from-[#B8892A] via-[#D4A83A] to-[#B8892A]/20" />

                        <button
                            onClick={() => setShowUpiModal(false)}
                            className="absolute top-5 right-5 text-[#7A7067] hover:text-[#F5F0E8] p-1 transition-colors"
                        >
                            <X className="w-4 h-4" />
                        </button>

                        <div className="text-center space-y-1.5 border-b border-[#1E1C18] pb-5 pt-1">
                            <p className="text-[10px] uppercase tracking-[0.25em] text-[#B8892A] font-mono">
                                UPI Payment · Scan to Pay
                            </p>
                            <h3 className="text-xl font-bold text-[#F5F0E8]">
                                {plan.price} — {plan.name}
                            </h3>
                            <p className="text-[11px] text-[#7A7067] font-sans">
                                Google Pay · PhonePe · Paytm · BHIM · Any UPI App
                            </p>
                        </div>

                        {/* QR Code, framed like a seal rather than a raw <img> */}
                        <div className="flex flex-col items-center justify-center">
                            <div className="p-3 bg-[#F5F0E8] border border-[#B8892A]/30">
                                <img
                                    src={qrCodeUrl}
                                    alt="UPI Payment QR Code"
                                    className="w-48 h-48 object-contain"
                                />
                            </div>
                            <p className="text-[10px] text-[#4A4540] font-mono mt-3 tracking-[0.05em]">
                                ₹{plan.priceRaw.toLocaleString('en-IN')}.00 · REF {invoiceRef}
                            </p>
                        </div>

                        {/* Automatic detection indicator */}
                        <div className="flex items-center justify-center gap-2 py-2.5 px-3 bg-[#14120E] border border-[#2A2520]">
                            {autoDetected ? (
                                <div className="flex items-center gap-2 text-[#B8892A] font-mono text-[11px] font-semibold">
                                    <CheckCircle2 className="w-4 h-4" />
                                    <span>Payment detected. Confirmation sent. Redirecting…</span>
                                </div>
                            ) : (
                                <div className="flex items-center gap-2 text-[#7A7067] font-mono text-[10px] tracking-[0.05em]">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#B8892A] animate-pulse" />
                                    <span>Listening for payment confirmation…</span>
                                </div>
                            )}
                        </div>

                        {/* VPA row */}
                        <div className="flex items-center justify-between bg-[#14120E] border border-[#2A2520] p-3.5">
                            <div>
                                <p className="text-[9px] uppercase tracking-[0.2em] text-[#3A3530] font-mono">Merchant UPI VPA</p>
                                <p className="font-mono text-sm font-bold text-[#F5F0E8] mt-0.5">{upiVpa}</p>
                            </div>
                            <button
                                onClick={handleCopyUpi}
                                className="flex items-center gap-1.5 text-[10px] uppercase font-mono text-[#B8892A] hover:text-[#D4A83A] transition-colors"
                            >
                                {copiedUpi ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                                {copiedUpi ? "Copied" : "Copy"}
                            </button>
                        </div>

                        {/* Confirm row */}
                        <div className="flex items-center gap-3 pt-1">
                            <button
                                onClick={() => setShowUpiModal(false)}
                                className="w-1/3 border border-[#2A2520] text-[#7A7067] hover:text-[#F5F0E8] hover:border-[#B8892A]/30 py-3 text-[10px] uppercase font-mono tracking-[0.15em] transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleUpiQrConfirm}
                                disabled={isVerifyingUpi}
                                className="w-2/3 bg-[#B8892A] hover:bg-[#C99A35] text-[#0B0908] py-3 text-[11px] uppercase font-mono font-bold tracking-[0.15em] flex items-center justify-center gap-2 transition-colors"
                            >
                                {isVerifyingUpi ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        Verifying
                                    </>
                                ) : (
                                    <>
                                        <Check className="w-4 h-4" />
                                        I Have Paid — Confirm
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default function CheckoutPage() {
    return (
        <>
            <ToastProvider />
            <DashboardLayout>
                <Suspense fallback={
                    <div className="flex flex-col items-center justify-center py-28 gap-4">
                        <Loader2 className="w-8 h-8 text-[#B8892A] animate-spin" />
                        <p className="text-[#4A4540] text-[10px] uppercase tracking-[0.25em] font-mono">
                            Loading
                        </p>
                    </div>
                }>
                    <CheckoutContent />
                </Suspense>
            </DashboardLayout>
        </>
    );
}