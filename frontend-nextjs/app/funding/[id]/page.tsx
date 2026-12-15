"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { useFundraiseSocket } from "@/hooks/useFundraiseSocket";
import { useAuth } from "@/hooks/useAuth";
import { apiFetch } from "@/lib/api";
import { formatINR } from "@/lib/fundingUpload";
import { toast, ToastProvider } from "@/components/ui/Toast";
import {
    ArrowLeft, Users, Globe, FileText, TrendingUp, Shield, ShieldCheck,
    Bell, BellOff, Coins, ArrowUpRight, AlertCircle, X, Check, Lock, Video
} from "lucide-react";

const T = {
    gold:         "var(--accent-violet, #FFFFFF)",
    goldMuted:    "var(--accent-soft, rgba(255,255,255,0.09))",
    goldBorder:   "var(--accent-border, rgba(255,255,255,0.28))",
    up:           "#10B981",
    upBg:         "rgba(16, 185, 129,0.08)",
    warn:         "var(--text-secondary, #A1A1AA)",
    warnBg:       "rgba(196,160,58,0.08)",
    text:         "var(--text-primary, #FFFFFF)",
    textMuted:    "var(--text-secondary, #A1A1AA)",
    textDim:      "var(--text-tertiary, #71717A)",
    border:       "var(--border-subtle, rgba(255,255,255,0.07))",
    borderStrong: "var(--border-default, rgba(255,255,255,0.13))",
    surface:      "var(--surface-1, #0C0C0E)",
    card:         "var(--card-bg, #0C0C0E)",
    mono:         "'DM Mono', monospace",
};

const loadRazorpayScript = () =>
    new Promise<boolean>((resolve) => {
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

export default function FundingDetailPage() {
    const params = useParams();
    const router = useRouter();
    const id = params.id as string;
    const { user } = useAuth();

    const [entityType, setEntityType] = useState<"campaign" | "session" | null>(null);
    const [campaign, setCampaign] = useState<any>(null);
    const [sessionDetails, setSessionDetails] = useState<any>(null);
    const [loading, setLoading] = useState(true);

    // Live session controls
    const [showPledgeModal, setShowPledgeModal] = useState(false);
    const [pledgeAmount, setPledgeAmount] = useState("");
    const [isPledging, setIsPledging] = useState(false);
    const [isWatching, setIsWatching] = useState(false);

    const {
        connected,
        investorCount,
        pledges,
        totalPledged,
        sessionStatus,
        setPledges,
        setTotalPledged,
        setSessionStatus,
    } = useFundraiseSocket(entityType === "session" ? id : null);

    useEffect(() => {
        if (!id) return;
        const load = async () => {
            setLoading(true);
            try {
                // 1. Try Campaign first (Verified Raise Rounds)
                const camp = await apiFetch(`/funding/campaigns/${id}`, { bypassCache: true }).catch(() => null);
                if (camp && camp.id) {
                    setCampaign(camp);
                    setEntityType("campaign");
                    setLoading(false);
                    return;
                }
                // 2. Fall back to FundraiseSession (Live Pitch Sessions)
                const sess = await apiFetch(`/fundraise/sessions/${id}`, { bypassCache: true });
                setSessionDetails(sess);
                setEntityType("session");
                setTotalPledged(sess.total_pledged || 0);
                setSessionStatus(sess.status);
                setIsWatching(sess.is_watching || false);
                const initialPledges = await apiFetch(`/fundraise/sessions/${id}/pledges`, { bypassCache: true }).catch(() => []);
                setPledges(Array.isArray(initialPledges) ? initialPledges : []);
            } catch (err: any) {
                toast("error", "Not Found", err.message || "Could not load fundraising record.");
            } finally {
                setLoading(false);
            }
        };
        load();
    }, [id]);

    const borderLine = `1px solid ${T.border}`;

    const handleWatchToggle = async () => {
        if (!sessionDetails) return;
        try {
            if (isWatching) {
                await apiFetch(`/fundraise/sessions/${id}/watch`, { method: "DELETE" });
                setIsWatching(false);
                toast("info", "Notifications Off", "Unsubscribed from session launch alerts.");
            } else {
                await apiFetch(`/fundraise/sessions/${id}/watch`, { method: "POST" });
                setIsWatching(true);
                toast("success", "Notifications On", "You will be notified when this pitch goes live.");
            }
        } catch (err: any) {
            toast("error", "Action Failed", err.message);
        }
    };

    const handlePledgeSubmit = async () => {
        const amount = parseFloat(pledgeAmount);
        if (isNaN(amount) || amount < 1000) {
            toast("error", "Invalid Amount", "Minimum pledge commitment is ₹1,000.");
            return;
        }
        if (sessionDetails && totalPledged + amount > sessionDetails.funding_goal_hard_cap) {
            toast("error", "Hard Cap Exceeded", "Amount exceeds remaining round capacity.");
            return;
        }

        setIsPledging(true);
        try {
            const res = await apiFetch(`/fundraise/sessions/${id}/pledge`, {
                method: "POST",
                body: JSON.stringify({ amount, gateway: "razorpay" }),
            });

            if (res.status === "pending" && res.gateway === "razorpay") {
                if (!res.key_id) {
                    toast("error", "Gateway Unconfigured", "Razorpay credentials are required for live pledge authorization.");
                    setIsPledging(false);
                    return;
                }
                const scriptLoaded = await loadRazorpayScript();
                if (!scriptLoaded) {
                    toast("error", "SDK Error", "Failed to load Razorpay checkout script.");
                    setIsPledging(false);
                    return;
                }

                const rzp = new (window as any).Razorpay({
                    key: res.key_id,
                    amount: Math.round(amount * 100),
                    currency: "INR",
                    name: "FounderHQ",
                    description: `Pledge Authorization for ${res.company_name}`,
                    order_id: res.order_id,
                    prefill: { name: user?.name || "", email: user?.email || "" },
                    theme: { color: "var(--text-secondary, #A1A1AA)" },
                    modal: { ondismiss: () => setIsPledging(false) },
                    handler: async (response: any) => {
                        try {
                            const verified = await apiFetch(`/fundraise/sessions/${id}/pledge/${res.pledge_id}/verify-razorpay`, {
                                method: "POST",
                                body: JSON.stringify({
                                    razorpay_order_id: response.razorpay_order_id,
                                    razorpay_payment_id: response.razorpay_payment_id,
                                    razorpay_signature: response.razorpay_signature,
                                }),
                            });
                            setTotalPledged(verified.total_pledged ?? totalPledged + amount);
                            const refreshed = await apiFetch(`/fundraise/sessions/${id}/pledges`, { bypassCache: true }).catch(() => null);
                            if (Array.isArray(refreshed)) setPledges(refreshed);
                            toast("success", "Pledge Authorized", `Razorpay hold verified for ${formatINR(amount)}.`);
                            setShowPledgeModal(false);
                            setPledgeAmount("");
                        } catch (err: any) {
                            toast("error", "Verification Failed", err.message);
                        } finally {
                            setIsPledging(false);
                        }
                    },
                });
                rzp.open();
            } else {
                toast("error", "Unsupported Response", "Unexpected gateway state returned.");
                setIsPledging(false);
            }
        } catch (err: any) {
            toast("error", "Authorization Failed", err.message);
            setIsPledging(false);
        }
    };

    if (loading) {
        return (
            <DashboardLayout>
                <div style={{ textAlign: "center", padding: "80px 0", color: T.textDim, fontSize: 12, fontFamily: T.mono }}>
                    SYNCHRONIZING FUNDRAISING RECORD...
                </div>
            </DashboardLayout>
        );
    }

    if (!campaign && !sessionDetails) {
        return (
            <DashboardLayout>
                <div style={{ maxWidth: 420, margin: "80px auto", textAlign: "center", padding: 28, border: borderLine, borderRadius: 14, background: T.card }}>
                    <h2 style={{ fontSize: 16, fontWeight: 700, color: T.text, marginBottom: 16 }}>Fundraising round not found</h2>
                    <Link href="/funding">
                        <button style={{ padding: "8px 16px", background: T.goldMuted, border: `1px solid ${T.goldBorder}`, borderRadius: 12, color: T.gold, fontFamily: T.mono, fontSize: 11, cursor: "pointer" }}>
                            Return to Funding Terminal
                        </button>
                    </Link>
                </div>
            </DashboardLayout>
        );
    }

    /* ── VIEW A: Verified Raise Round (Campaign) ───────────────────────────── */
    if (entityType === "campaign" && campaign) {
        const cid = campaign.id || campaign._id;
        const settledPct = campaign.funding_goal > 0 ? Math.min(100, Math.round((campaign.amount_raised / campaign.funding_goal) * 100)) : 0;
        const secRem = Number(campaign.seconds_remaining || 0);
        const daysLeft = Math.floor(secRem / 86400);
        const hrsLeft = Math.floor((secRem % 86400) / 3600);
        const windowLabel =
            campaign.status === "pending_approval"
                ? "Awaiting Admin Approval"
                : campaign.status === "completed"
                ? "Closed · Successful"
                : campaign.status === "rolled_back"
                ? "Closed · Unsuccessful"
                : campaign.is_expired || secRem <= 0
                ? "Window Expired"
                : `${daysLeft}d ${hrsLeft}h Left`;

        const handleToggleCampaignWatch = async () => {
            try {
                if (campaign.is_watching) {
                    const res = await apiFetch(`/funding/campaigns/${cid}/watch`, { method: "DELETE" });
                    setCampaign((prev: any) => ({ ...prev, is_watching: false, watchers_count: res.watchers_count ?? Math.max(0, (prev.watchers_count || 1) - 1) }));
                    toast("info", "Alerts Muted", "Unsubscribed from round lifecycle notifications.");
                } else {
                    const res = await apiFetch(`/funding/campaigns/${cid}/watch`, { method: "POST" });
                    setCampaign((prev: any) => ({ ...prev, is_watching: true, watchers_count: res.watchers_count ?? (prev.watchers_count || 0) + 1 }));
                    toast("success", "Watching Round", "You will receive live notifications on reservations, threshold milestones & closing.");
                }
            } catch (err: any) {
                toast("error", "Watch Failed", err?.message || "Could not update round subscription.");
            }
        };

        return (
            <DashboardLayout>
                <ToastProvider />
                <div style={{ maxWidth: 1320, margin: "0 auto", padding: "28px 24px 80px", fontFamily: "Outfit, sans-serif" }}>
                    <div style={{ marginBottom: 20 }}>
                        <Link href="/funding" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, fontFamily: T.mono, color: T.textDim, textTransform: "uppercase", textDecoration: "none" }}>
                            <ArrowLeft size={12} /> Back to Institutional Terminal
                        </Link>
                    </div>

                    {/* Header */}
                    <div style={{ padding: 28, background: T.card, border: `1px solid ${T.borderStrong}`, borderRadius: 14, marginBottom: 24 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 16 }}>
                            <div style={{ maxWidth: 720 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
                                    <span style={{ padding: "2px 8px", fontFamily: T.mono, fontSize: 9, fontWeight: 700, textTransform: "uppercase", background: T.goldMuted, border: `1px solid ${T.goldBorder}`, borderRadius: 8, color: T.gold }}>
                                        {(campaign.instrument_type || "safe").toUpperCase()}
                                    </span>
                                    <span style={{ padding: "2px 8px", fontFamily: T.mono, fontSize: 9, fontWeight: 700, textTransform: "uppercase", background: T.surface, border: borderLine, borderRadius: 8, color: T.textMuted }}>
                                        {campaign.sector || "Technology"} · {campaign.stage || "Seed"}
                                    </span>
                                    <span style={{ padding: "2px 8px", fontFamily: T.mono, fontSize: 9, fontWeight: 700, textTransform: "uppercase", background: T.surface, border: borderLine, borderRadius: 8, color: campaign.status === "completed" ? T.up : campaign.status === "rolled_back" ? "#F43F5E" : T.gold }}>
                                        {windowLabel}
                                    </span>
                                    {campaign.kyb_verified && (
                                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", fontFamily: T.mono, fontSize: 9, fontWeight: 700, background: T.upBg, color: T.up, border: "1px solid rgba(16, 185, 129,0.3)", borderRadius: 8 }}>
                                            <ShieldCheck size={10} /> KYB Verified {campaign.cin_or_ein ? `(${campaign.cin_or_ein})` : ""}
                                        </span>
                                    )}
                                </div>
                                <div style={{ fontFamily: T.mono, fontSize: 11, color: T.gold, marginBottom: 4 }}>{campaign.company_name || campaign.owner_name}</div>
                                <h1 style={{ fontSize: 28, fontWeight: 700, color: T.text, margin: "0 0 10px" }}>{campaign.title}</h1>
                                <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.65, margin: 0 }}>{campaign.description}</p>
                            </div>

                            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                                <button
                                    type="button"
                                    onClick={handleToggleCampaignWatch}
                                    style={{
                                        padding: "11px 16px",
                                        background: campaign.is_watching ? T.goldMuted : T.surface,
                                        border: `1px solid ${campaign.is_watching ? T.goldBorder : T.borderStrong}`, borderRadius: 12,
                                        color: campaign.is_watching ? T.gold : T.text,
                                        fontFamily: T.mono,
                                        fontSize: 10,
                                        fontWeight: 700,
                                        textTransform: "uppercase",
                                        cursor: "pointer",
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 6,
                                    }}
                                >
                                    {campaign.is_watching ? <BellOff size={13} /> : <Bell size={13} />}
                                    {campaign.is_watching ? `Watching (${campaign.watchers_count || 0})` : `Follow Round (${campaign.watchers_count || 0})`}
                                </button>
                                <Link href={`/funding/${cid}/deal-room`} style={{ textDecoration: "none" }}>
                                    <button style={{ padding: "12px 22px", background: T.gold, border: "none", color: "#000", fontFamily: T.mono, fontSize: 11, fontWeight: 700, textTransform: "uppercase", cursor: "pointer", display: "flex", alignItems: "center", gap: 8 }}>
                                        <Lock size={13} /> Enter Live Deal Room
                                    </button>
                                </Link>
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-3" style={{ gap: 24 }}>
                        <div className="lg:col-span-2" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                            {/* Use of Funds */}
                            <div style={{ padding: 22, background: T.card, border: borderLine, borderRadius: 14 }}>
                                <h2 style={{ fontFamily: T.mono, fontSize: 11, fontWeight: 700, color: T.gold, textTransform: "uppercase", margin: "0 0 14px" }}>
                                    Structured Use of Funds
                                </h2>
                                <div className="grid grid-cols-2 md:grid-cols-5" style={{ gap: 10 }}>
                                    {(campaign.use_of_funds || []).map((f: any, idx: number) => (
                                        <div key={idx} style={{ padding: 12, background: T.surface, border: borderLine, borderRadius: 12 }}>
                                            <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase" }}>{f.label}</div>
                                            <div style={{ fontFamily: T.mono, fontSize: 18, fontWeight: 700, color: T.text, marginTop: 4 }}>{f.pct}%</div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Escrow Tranches */}
                            <div style={{ padding: 22, background: T.card, border: borderLine, borderRadius: 14 }}>
                                <h2 style={{ fontFamily: T.mono, fontSize: 11, fontWeight: 700, color: T.gold, textTransform: "uppercase", margin: "0 0 14px" }}>
                                    Milestone Escrow Release Schedule
                                </h2>
                                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                                    {(campaign.tranches || []).map((t: any, idx: number) => (
                                        <div key={idx} style={{ padding: 14, background: T.surface, border: borderLine, borderRadius: 12, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                            <div>
                                                <div style={{ fontSize: 13, fontWeight: 600, color: T.text }}>{t.label}</div>
                                                <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase", marginTop: 2 }}>Status: {t.status}</div>
                                            </div>
                                            <span style={{ fontFamily: T.mono, fontSize: 14, fontWeight: 700, color: T.gold }}>{t.pct}%</span>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Pitch Deck if attached */}
                            {campaign.pitch_deck_url && (
                                <div style={{ padding: 22, background: T.card, border: borderLine, borderRadius: 14 }}>
                                    <h2 style={{ fontFamily: T.mono, fontSize: 11, fontWeight: 700, color: T.gold, textTransform: "uppercase", margin: "0 0 14px" }}>
                                        Investor Pitch Deck
                                    </h2>
                                    <a href={campaign.pitch_deck_url} target="_blank" rel="noreferrer" style={{ color: T.gold, fontFamily: T.mono, fontSize: 12, display: "inline-flex", alignItems: "center", gap: 6 }}>
                                        <FileText size={14} /> Open Uploaded Pitch Deck PDF <ArrowUpRight size={13} />
                                    </a>
                                </div>
                            )}
                        </div>

                        {/* Sidebar Metrics */}
                        <div className="lg:col-span-1" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                            <div style={{ padding: 22, background: T.card, border: borderLine, borderRadius: 14, display: "flex", flexDirection: "column", gap: 14 }}>
                                <div style={{ fontFamily: T.mono, fontSize: 10, color: T.textDim, textTransform: "uppercase" }}>Escrow Progress</div>
                                <div style={{ fontFamily: T.mono, fontSize: 26, fontWeight: 700, color: T.up }}>{formatINR(campaign.amount_raised)}</div>
                                <div style={{ fontFamily: T.mono, fontSize: 10, color: T.textMuted }}>
                                    of {formatINR(campaign.funding_goal)} goal ({settledPct}%)
                                </div>
                                <div style={{ width: "100%", height: 6, background: T.surface }}>
                                    <div style={{ height: "100%", width: `${settledPct}%`, background: T.up }} />
                                </div>
                                <div className="grid grid-cols-2" style={{ gap: 10, paddingTop: 6 }}>
                                    <div style={{ padding: 10, background: T.surface, border: borderLine, borderRadius: 12 }}>
                                        <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>VALUATION / CAP</div>
                                        <div style={{ fontFamily: T.mono, fontSize: 13, fontWeight: 700, color: T.text }}>{formatINR(campaign.valuation)}</div>
                                    </div>
                                    <div style={{ padding: 10, background: T.surface, border: borderLine, borderRadius: 12 }}>
                                        <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>EQUITY OFFERED</div>
                                        <div style={{ fontFamily: T.mono, fontSize: 13, fontWeight: 700, color: T.text }}>{campaign.equity_offered}%</div>
                                    </div>
                                    <div style={{ padding: 10, background: T.surface, border: borderLine, borderRadius: 12 }}>
                                        <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>MIN TICKET</div>
                                        <div style={{ fontFamily: T.mono, fontSize: 12, fontWeight: 600, color: T.text }}>{formatINR(campaign.min_investment)}</div>
                                    </div>
                                    <div style={{ padding: 10, background: T.surface, border: borderLine, borderRadius: 12 }}>
                                        <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>MAX TICKET</div>
                                        <div style={{ fontFamily: T.mono, fontSize: 12, fontWeight: 600, color: T.text }}>{formatINR(campaign.max_investment)}</div>
                                    </div>
                                </div>
                                <Link href={`/funding/${cid}/deal-room`} style={{ textDecoration: "none", marginTop: 6 }}>
                                    <button style={{ width: "100%", padding: "11px 14px", background: T.gold, border: "none", color: "#000", fontFamily: T.mono, fontSize: 10, fontWeight: 700, textTransform: "uppercase", cursor: "pointer" }}>
                                        Open Deal Room to Reserve Allocation
                                    </button>
                                </Link>
                            </div>
                        </div>
                    </div>
                </div>
            </DashboardLayout>
        );
    }

    /* ── VIEW B: Live Pitch Session (FundraiseSession) ─────────────────────── */
    const hardCap = sessionDetails.funding_goal_hard_cap;
    const softCap = sessionDetails.funding_goal_soft_cap;
    const progressPct = hardCap > 0 ? Math.min(100, Math.round((totalPledged / hardCap) * 100)) : 0;
    const isLive = sessionStatus === "live";
    const isOwner = sessionDetails.venture_user_id === (user?.id || user?.user_id);

    return (
        <DashboardLayout>
            <ToastProvider />
            <div style={{ maxWidth: 1400, margin: "0 auto", padding: "28px 24px 80px", fontFamily: "Outfit, sans-serif" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
                    <Link href="/funding" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 600, color: T.textDim, fontFamily: T.mono, textTransform: "uppercase", textDecoration: "none" }}>
                        <ArrowLeft size={12} /> Back to Funding Terminal
                    </Link>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: connected ? T.up : "#EF4444", display: "inline-block" }} />
                        <span style={{ fontSize: 9, fontWeight: 700, fontFamily: T.mono, textTransform: "uppercase", color: T.textDim }}>
                            {connected ? "WebSocket Orderbook Synced" : "WebSocket Offline"}
                        </span>
                    </div>
                </div>

                <div style={{ padding: 28, border: `1px solid ${T.borderStrong}`, borderRadius: 14, backgroundColor: T.card, marginBottom: 24 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 16 }}>
                        <div>
                            <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                                <span style={{ padding: "2px 8px", fontSize: 9, fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", background: T.goldMuted, color: T.gold, border: `1px solid ${T.goldBorder}`, borderRadius: 8 }}>
                                    {sessionDetails.sector}
                                </span>
                                <span style={{ padding: "2px 8px", fontSize: 9, fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", background: isLive ? "#EF4444" : T.surface, color: isLive ? "#FFF" : T.textMuted, border: borderLine, borderRadius: 8 }}>
                                    {sessionStatus}
                                </span>
                            </div>
                            <h1 style={{ fontSize: 28, fontWeight: 700, color: T.text, margin: "0 0 8px" }}>{sessionDetails.company_name}</h1>
                            <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>{sessionDetails.company_description}</p>
                        </div>
                        {sessionStatus === "scheduled" && (
                            <button onClick={handleWatchToggle} style={{ padding: "10px 18px", background: isWatching ? "transparent" : T.gold, color: isWatching ? T.gold : "#000", border: `1px solid ${T.goldBorder}`, borderRadius: 12, fontFamily: T.mono, fontSize: 10, fontWeight: 700, textTransform: "uppercase", cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
                                {isWatching ? <><BellOff size={12} /> Stop Alerts</> : <><Bell size={12} /> Notify Me When Live</>}
                            </button>
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr]" style={{ gap: 24 }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
                        {/* Pitch Deck / Live Huddle Stage */}
                        <div style={{ padding: 24, border: borderLine, borderRadius: 14, backgroundColor: T.card, display: "flex", flexDirection: "column", gap: 16 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <h2 style={{ fontSize: 16, fontWeight: 700, color: T.text, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
                                    <FileText size={16} style={{ color: T.gold }} /> Pitch Deck & Live Room
                                </h2>
                                {isLive && (
                                    <Link href="/huddle" style={{ textDecoration: "none" }}>
                                        <button style={{ padding: "7px 14px", background: "#EF4444", border: "none", color: "#FFF", fontFamily: T.mono, fontSize: 10, fontWeight: 700, textTransform: "uppercase", cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
                                            <Video size={12} /> Open Video Huddle
                                        </button>
                                    </Link>
                                )}
                            </div>
                            {sessionDetails.pitch_deck_url ? (
                                <div style={{ border: borderLine, borderRadius: 12, aspectRatio: "16/9", backgroundColor: T.surface }}>
                                    <iframe src={sessionDetails.pitch_deck_url} style={{ width: "100%", height: "100%", border: "none" }} title="Pitch Deck" />
                                </div>
                            ) : (
                                <div style={{ padding: 40, textAlign: "center", background: T.surface, border: borderLine, borderRadius: 14, color: T.textDim, fontSize: 12 }}>
                                    No pitch deck PDF attached.
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Right Column: Live Orderbook */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                        <div style={{ padding: 24, border: `1px solid ${isLive ? T.gold : T.border}`, borderRadius: 14, backgroundColor: T.card, display: "flex", flexDirection: "column", gap: 14 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", fontFamily: T.mono, fontSize: 10, color: T.textMuted }}>
                                <span>COMMITMENT ROUND</span>
                                <span><Users size={11} style={{ display: "inline", marginRight: 4 }} />{investorCount} live</span>
                            </div>
                            <div style={{ fontSize: 28, fontWeight: 700, color: T.up, fontFamily: T.mono }}>{formatINR(totalPledged)}</div>
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, fontFamily: T.mono, color: T.textDim }}>
                                <span>Soft Cap: {formatINR(softCap)}</span>
                                <span>Hard Cap: {formatINR(hardCap)}</span>
                            </div>
                            <div style={{ width: "100%", height: 6, background: T.surface }}>
                                <div style={{ height: "100%", width: `${progressPct}%`, background: T.gold }} />
                            </div>
                            {isLive && !isOwner ? (
                                <button onClick={() => setShowPledgeModal(true)} style={{ width: "100%", padding: "11px 14px", background: T.gold, border: "none", color: "#000", fontFamily: T.mono, fontSize: 10, fontWeight: 700, textTransform: "uppercase", cursor: "pointer" }}>
                                    Authorize Pledge Hold (Razorpay)
                                </button>
                            ) : (
                                <div style={{ padding: 10, background: T.surface, border: borderLine, borderRadius: 12, textAlign: "center", fontFamily: T.mono, fontSize: 10, color: T.textDim }}>
                                    {isOwner ? "Manage session from Pitch Desk" : `Session status: ${sessionStatus}`}
                                </div>
                            )}
                        </div>

                        <div style={{ padding: 20, border: borderLine, borderRadius: 14, backgroundColor: T.card }}>
                            <div style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", marginBottom: 12 }}>
                                <TrendingUp size={12} style={{ display: "inline", marginRight: 6, color: T.gold }} />Verified Pledge Stream
                            </div>
                            {pledges.length === 0 ? (
                                <div style={{ padding: "32px 0", textAlign: "center", fontFamily: T.mono, fontSize: 11, color: T.textDim }}>
                                    Waiting for verified pledges...
                                </div>
                            ) : (
                                <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 300, overflowY: "auto" }}>
                                    {pledges.map((p) => (
                                        <div key={p.id} style={{ padding: 10, background: T.surface, border: borderLine, borderRadius: 12, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                            <div>
                                                <div style={{ fontSize: 12, fontWeight: 700, color: T.text }}>{p.user_name}</div>
                                                <div style={{ fontSize: 9, fontFamily: T.mono, color: T.textDim }}>{new Date(p.created_at).toLocaleTimeString()}</div>
                                            </div>
                                            <span style={{ fontFamily: T.mono, fontSize: 12, fontWeight: 700, color: T.up }}>+{formatINR(p.amount)}</span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Pledge Modal */}
                {showPledgeModal && (
                    <div style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(0,0,0,0.78)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
                        <div style={{ width: "100%", maxWidth: 440, background: T.card, border: `1px solid ${T.borderStrong}`, borderRadius: 14, padding: 24, display: "flex", flexDirection: "column", gap: 16 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <h3 style={{ margin: 0, fontSize: 17, color: T.text }}>Back {sessionDetails.company_name}</h3>
                                <button onClick={() => setShowPledgeModal(false)} style={{ background: "transparent", border: "none", color: T.textDim, cursor: "pointer" }}><X size={16} /></button>
                            </div>
                            <input type="number" value={pledgeAmount} onChange={(e) => setPledgeAmount(e.target.value)} placeholder="Pledge amount in INR (min ₹1,000)" style={{ padding: 11, background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontFamily: T.mono, fontSize: 13 }} />
                            <div style={{ padding: 12, background: T.surface, border: borderLine, borderRadius: 12, fontSize: 11, color: T.textMuted, lineHeight: 1.5, display: "flex", gap: 8 }}>
                                <AlertCircle size={14} style={{ color: T.gold, flexShrink: 0 }} />
                                <span>Pledges create a manual-capture Razorpay authorization hold and are only captured if the round meets its soft cap ({formatINR(softCap)}).</span>
                            </div>
                            <button onClick={handlePledgeSubmit} disabled={isPledging} style={{ padding: "10px 16px", background: T.gold, border: "none", color: "#000", fontFamily: T.mono, fontSize: 10, fontWeight: 700, textTransform: "uppercase", cursor: "pointer" }}>
                                {isPledging ? "Authorizing..." : "Authorize Razorpay Hold"}
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </DashboardLayout>
    );
}
