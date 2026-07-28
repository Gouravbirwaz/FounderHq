"use client";
import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { apiFetch } from '@/lib/api';
import {
    Shield, CreditCard, ArrowLeft, Loader2, ChevronRight
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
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
        id: "free",
        name: "Starter",
        price: "₹0",
        priceRaw: 0,
        tier: "01",
        description: "Early validation and ecosystem discovery.",
        features: [
            "3 Huddle calls / month — 30 min cap",
            "100 MB Document Vault storage",
            "Single Cap Table scenario",
            "View live fundraise sessions",
            "Read-only community access"
        ],
        cta: "Current Plan",
        popular: false
    },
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

const FAQ = [
    {
        q: "Can I change plans at any time?",
        a: "Upgrades apply instantly. Downgrades and cancellations take effect at the end of the current billing period."
    },
    {
        q: "What payment methods are supported?",
        a: "Via Razorpay: UPI, net banking, all major credit/debit cards, and corporate wallets across India."
    },
    {
        q: "How does the Live Fundraise Pitch Room work?",
        a: "A scheduled websocket-driven session where notified investors can place live commitments or bids in real time."
    },
    {
        q: "Is my data secure in the Vault?",
        a: "Yes. The Vault uses secure object storage with explicit per-investor permission controls over every document."
    }
];

export default function BillingPage() {
    const router = useRouter();
    const { user } = useAuth();
    const [subStatus, setSubStatus] = useState({ plan: 'free', status: 'inactive', expires_at: null, subscription_id: null });
    const [loading, setLoading] = useState(true);
    const [processing, setProcessing] = useState<string | false>(false);
    const [showCancelConfirm, setShowCancelConfirm] = useState(false);

    const loadSubscriptionData = async () => {
        setLoading(true);
        try {
            const data = await apiFetch('/billing/subscription');
            setSubStatus(data);
        } catch (err: any) {
            toast("error", "Failed to Load", err.message || "Could not retrieve billing status.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        const token = localStorage.getItem('auth_token');
        if (!token) { router.push('/login'); return; }
        loadSubscriptionData();
    }, []);

    const handleSelectPlan = (planId: string) => {
        router.push(`/billing/checkout?plan=${planId}`);
    };

    const handleCancel = async () => {
        setProcessing("cancel");
        try {
            await apiFetch('/billing/cancel', { method: 'POST' });
            toast("success", "Cancelled", "Subscription cancellation processed.");
            setShowCancelConfirm(false);
            loadSubscriptionData();
        } catch (err: any) {
            toast("error", "Cancellation Failed", err.message || "Failed to cancel subscription.");
        } finally { setProcessing(false); }
    };

    const activePlanMeta = PLANS.find(p => p.id === subStatus.plan) || PLANS[0];

    return (
        <>
            <ToastProvider />
            <DashboardLayout>
                <div className="max-w-6xl mx-auto px-6 py-10 space-y-10"
                    style={{ fontFamily: "'Georgia', serif" }}>

                    {/* ── PAGE HEADER ── */}
                    <div className="border-b border-[#B8892A]/30 pb-6 flex items-end justify-between">
                        <div>
                            <p className="text-[10px] uppercase tracking-[0.25em] text-[#B8892A]/70 font-mono mb-2">
                                FounderHQ Technologies · Subscription Management
                            </p>
                            <h1 className="text-[28px] font-bold text-[#F5F0E8] leading-none tracking-tight">
                                Billing &amp; Plans
                            </h1>
                            <p className="text-[#7A7067] text-sm mt-2.5 font-sans tracking-wide max-w-md leading-relaxed">
                                Select the tier that matches your current fundraising stage.
                            </p>
                        </div>
                        <button
                            onClick={() => router.push('/dashboard')}
                            className="flex items-center gap-2 text-[11px] uppercase tracking-[0.15em] text-[#7A7067] hover:text-[#B8892A] transition-colors duration-200 font-mono"
                        >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            Dashboard
                        </button>
                    </div>

                    {loading ? (
                        <div className="flex flex-col items-center justify-center py-28 gap-4">
                            <Loader2 className="w-8 h-8 text-[#B8892A] animate-spin" />
                            <p className="text-[#4A4540] text-[10px] uppercase tracking-[0.25em] font-mono">
                                Retrieving billing status
                            </p>
                        </div>
                    ) : (
                        <>
                            {/* ── ACTIVE PLAN BANNER ── */}
                            <div className="border border-[#B8892A]/25 bg-[#0E0C0A] p-7 relative overflow-hidden">
                                <span
                                    className="absolute right-6 top-2 text-[80px] font-bold leading-none select-none pointer-events-none"
                                    style={{ color: 'rgba(184,137,42,0.05)', fontFamily: "'Georgia', serif" }}
                                >
                                    {activePlanMeta.tier}
                                </span>
                                <div className="absolute top-0 left-0 w-16 h-px bg-gradient-to-r from-[#B8892A] to-transparent" />
                                <div className="absolute top-0 left-0 w-px h-16 bg-gradient-to-b from-[#B8892A] to-transparent" />

                                <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-5">
                                    <div className="space-y-3">
                                        <div className="flex items-center gap-2.5">
                                            <span className="text-[10px] uppercase tracking-[0.2em] text-[#B8892A] font-mono border border-[#B8892A]/30 px-2.5 py-1">
                                                Active Tier
                                            </span>
                                            {subStatus.status === 'active' && (
                                                <span className="text-[10px] uppercase tracking-[0.15em] text-[#B8892A] font-mono border border-[#B8892A]/25 bg-[#B8892A]/5 px-2.5 py-1 flex items-center gap-1.5">
                                                    <Shield className="w-3 h-3" />
                                                    Verified
                                                </span>
                                            )}
                                        </div>
                                        <h2 className="text-xl font-bold text-[#F5F0E8] tracking-tight">
                                            {subStatus.plan === 'free'
                                                ? 'Starter — Free Tier'
                                                : `FounderHQ ${subStatus.plan.charAt(0).toUpperCase() + subStatus.plan.slice(1)}`}
                                        </h2>
                                        {subStatus.expires_at && (
                                            <p className="text-[#4A4540] text-[11px] font-mono tracking-[0.05em]">
                                                RENEWS{' '}
                                                <span className="text-[#B8892A]">
                                                    {new Date(subStatus.expires_at).toLocaleDateString('en-IN', {
                                                        day: '2-digit', month: 'short', year: 'numeric'
                                                     }).toUpperCase()}
                                                </span>
                                            </p>
                                        )}
                                    </div>

                                    {subStatus.plan !== 'free' && subStatus.status === 'active' && (
                                        <button
                                            onClick={() => setShowCancelConfirm(true)}
                                            disabled={!!processing}
                                            className="text-[11px] uppercase tracking-[0.15em] text-[#4A4540] hover:text-red-400 font-mono border border-[#2A2520] hover:border-red-900/40 px-4 py-2.5 transition-all duration-200 self-start md:self-center"
                                        >
                                            Cancel Subscription
                                        </button>
                                    )}
                                </div>
                            </div>

                            {/* ── PLAN GRID ── */}
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-px bg-[#B8892A]/10">
                                {PLANS.map((plan) => {
                                    const isCurrent = subStatus.plan === plan.id && (plan.id === 'free' || subStatus.status === 'active');
                                    return (
                                        <div
                                            key={plan.id}
                                            className={`flex flex-col justify-between p-8 relative transition-colors duration-300 ${
                                                plan.popular
                                                    ? 'bg-[#110F0C] border-t-2 border-t-[#B8892A]'
                                                    : 'bg-[#0B0908] border-t-2 border-t-transparent'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between mb-5">
                                                <p className="text-[10px] font-mono text-[#3A3530] tracking-[0.2em]">
                                                    TIER {plan.tier}
                                                </p>
                                                {plan.popular && (
                                                    <span className="text-[9px] font-mono uppercase tracking-[0.15em] text-[#B8892A] border border-[#B8892A]/35 px-2 py-0.5">
                                                        Recommended
                                                    </span>
                                                )}
                                            </div>

                                            <div className="space-y-5">
                                                <div>
                                                    <h3 className="text-lg font-bold text-[#F5F0E8] tracking-tight">
                                                        {plan.name}
                                                    </h3>
                                                    <p className="text-[#7A7067] text-xs mt-1.5 leading-relaxed font-sans">
                                                        {plan.description}
                                                    </p>
                                                </div>

                                                <div className="py-4 border-y border-[#1E1C18]">
                                                    <div className="flex items-baseline gap-1 font-sans">
                                                        <span className="text-3xl font-bold text-[#F5F0E8] tracking-tight">
                                                            {plan.price}
                                                        </span>
                                                        <span className="text-[#3A3530] text-[10px] font-mono uppercase tracking-[0.1em]">/mo</span>
                                                    </div>
                                                </div>

                                                <ul className="space-y-3">
                                                    {plan.features.map((feature, i) => (
                                                        <li key={i} className="flex items-start gap-3 text-xs text-[#7A7067] font-sans leading-relaxed">
                                                            <span className="text-[#B8892A] mt-0.5 flex-shrink-0 font-mono">—</span>
                                                            <span>{feature}</span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>

                                            <div className="mt-8 pt-5 border-t border-[#1E1C18]">
                                                <button
                                                    onClick={() => handleSelectPlan(plan.id)}
                                                    disabled={!!processing || isCurrent || plan.id === 'free'}
                                                    className={`w-full py-3 text-[11px] uppercase tracking-[0.18em] font-mono font-bold transition-all duration-200 flex items-center justify-center gap-2 ${
                                                        isCurrent
                                                            ? 'text-[#3A3530] border border-[#1E1C18] cursor-default'
                                                            : plan.id === 'free'
                                                                ? 'text-[#2A2520] border border-[#1A1815] cursor-default'
                                                                : plan.popular
                                                                    ? 'bg-[#B8892A] hover:bg-[#C99A35] text-[#0B0908]'
                                                                    : 'border border-[#B8892A]/40 text-[#B8892A] hover:bg-[#B8892A]/10'
                                                    }`}
                                                >
                                                    {isCurrent ? (
                                                        'Active Plan'
                                                    ) : plan.id === 'free' ? (
                                                        'Free Tier'
                                                    ) : (
                                                        <>
                                                            {plan.cta}
                                                            <ChevronRight className="w-3.5 h-3.5" />
                                                        </>
                                                    )}
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Payment notice */}
                            <div className="flex items-center gap-2.5 text-[#3A3530] text-[10px] font-mono tracking-[0.03em] mt-6">
                                <CreditCard className="w-3.5 h-3.5 flex-shrink-0" />
                                <span>Payments processed via Razorpay — UPI, net banking, cards &amp; corporate wallets accepted.</span>
                            </div>
                        </>
                    )}

                    {/* ── FAQ ── */}
                    <div className="pt-8 border-t border-[#1E1C18]">
                        <p className="text-[10px] uppercase tracking-[0.25em] text-[#B8892A]/60 font-mono mb-6">
                            Common Questions
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-8">
                            {FAQ.map((item, i) => (
                                <div key={i} className="space-y-2 border-l border-[#1E1C18] pl-4">
                                    <h3 className="text-[13px] font-bold text-[#C5BDB0] tracking-tight">
                                        {item.q}
                                    </h3>
                                    <p className="text-[#7A7067] text-xs leading-relaxed font-sans">
                                        {item.a}
                                    </p>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* ── CANCEL MODAL ── */}
                    <AnimatePresence>
                        {showCancelConfirm && (
                            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
                                <motion.div
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: 8 }}
                                    transition={{ duration: 0.18 }}
                                    className="w-full max-w-md bg-[#0E0C0A] border border-[#2A2520] shadow-2xl relative"
                                    style={{ fontFamily: "'Georgia', serif" }}
                                >
                                    <div className="h-px bg-gradient-to-r from-red-800/60 via-red-700/40 to-transparent" />

                                    <div className="p-7 space-y-5">
                                        <div>
                                            <p className="text-[10px] uppercase tracking-[0.2em] text-red-500/70 font-mono mb-2">
                                                Irreversible Action
                                            </p>
                                            <h3 className="text-lg font-bold text-[#F5F0E8] tracking-tight">
                                                Cancel Subscription
                                            </h3>
                                        </div>

                                        <p className="text-[#7A7067] text-sm leading-relaxed font-sans">
                                            Your plan will remain active until the end of the current billing cycle, after which all Pro and Scale features will be suspended. You may resubscribe at any time before the cycle ends.
                                        </p>

                                        <div className="flex items-center justify-end gap-3 pt-2">
                                            <button
                                                onClick={() => setShowCancelConfirm(false)}
                                                disabled={!!processing}
                                                className="text-[11px] uppercase tracking-[0.15em] font-mono text-[#4A4540] hover:text-[#B8892A] border border-[#2A2520] hover:border-[#B8892A]/30 px-4 py-2.5 transition-all duration-200"
                                            >
                                                Keep Plan
                                            </button>
                                            <button
                                                onClick={handleCancel}
                                                disabled={!!processing}
                                                className="text-[11px] uppercase tracking-[0.15em] font-mono text-[#F5F0E8] bg-red-700 hover:bg-red-600 px-4 py-2.5 transition-all duration-200 font-bold flex items-center gap-2"
                                            >
                                                {processing === 'cancel' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                                {processing === 'cancel' ? 'Processing' : 'Confirm Cancellation'}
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