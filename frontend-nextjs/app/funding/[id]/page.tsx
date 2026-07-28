"use client";

import { useEffect, useState, useRef, use } from "react";
import Link from "next/link";
import { useRouter, useParams } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { NeonButton } from "@/components/ui/NeonButton";
import { useFundraiseSocket } from "@/hooks/useFundraiseSocket";
import { useAuth } from "@/hooks/useAuth";
import { apiFetch } from "@/lib/api";
import { toast, ToastProvider } from "@/components/ui/Toast";
import { motion, AnimatePresence } from "framer-motion";
import {
    ArrowLeft,
    Calendar,
    Users,
    Globe,
    FileText,
    TrendingUp,
    Shield,
    Bell,
    BellOff,
    CheckCircle2,
    Video,
    Clock,
    Linkedin,
    Coins,
    ArrowUpRight,
    AlertCircle,
    X,
    Check,
    Lock
} from "lucide-react";

// ─── Design Tokens (matches prospects/page.tsx) ──────────────────────────────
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

export default function FundingRoomPage() {
    const params = useParams();
    const router = useRouter();
    const sessionId = params.id as string;
    const { user } = useAuth();

    const [sessionDetails, setSessionDetails] = useState<any>(null);
    const [loadingDetails, setLoadingDetails] = useState(true);
    const [showPledgeModal, setShowPledgeModal] = useState(false);
    const [pledgeAmount, setPledgeAmount] = useState("");
    const [isPledging, setIsPledging] = useState(false);
    const [isWatching, setIsWatching] = useState(false);
    const [watchLoading, setWatchLoading] = useState(false);

    // Live Socket hook
    const {
        connected,
        investorCount,
        pledges,
        totalPledged,
        sessionStatus,
        triggerPledgeSim,
        setPledges,
        setTotalPledged,
        setSessionStatus
    } = useFundraiseSocket(sessionId);

    // Fetch initial details
    const fetchSession = async () => {
        setLoadingDetails(true);
        try {
            const data = await apiFetch(`/fundraise/sessions/${sessionId}`);
            setSessionDetails(data);
            setTotalPledged(data.total_pledged || 0);
            setSessionStatus(data.status);
            setIsWatching(data.is_watching || false);
            
            // Load initial pledges
            const initialPledges = await apiFetch(`/fundraise/sessions/${sessionId}/pledges`);
            setPledges(initialPledges);
        } catch (err: any) {
            toast("error", "Initialization Error", err.message);
        } finally {
            setLoadingDetails(false);
        }
    };

    useEffect(() => {
        if (sessionId) {
            fetchSession();
        }
    }, [sessionId]);

    const isOwner = sessionDetails && sessionDetails.venture_user_id === user?.user_id;

    // Handle watch toggle
    const handleWatchToggle = async () => {
        if (!sessionDetails) return;
        setWatchLoading(true);
        try {
            if (isWatching) {
                await apiFetch(`/fundraise/sessions/${sessionId}/watch`, {
                    method: "DELETE"
                });
                setIsWatching(false);
                setSessionDetails((prev: any) => ({ ...prev, watcher_count: Math.max(0, (prev.watcher_count || 0) - 1) }));
                toast("success", "Notifications Off", `You will no longer be notified when ${sessionDetails.company_name} goes live.`);
            } else {
                await apiFetch(`/fundraise/sessions/${sessionId}/watch`, {
                    method: "POST"
                });
                setIsWatching(true);
                setSessionDetails((prev: any) => ({ ...prev, watcher_count: (prev.watcher_count || 0) + 1 }));
                toast("success", "Notifications On", `We will send you an email when ${sessionDetails.company_name} goes live!`);
            }
        } catch (err: any) {
            toast("error", "Subscription Failed", err.message);
        } finally {
            setWatchLoading(false);
        }
    };

    // Handle pledge submission
    const handlePledgeSubmit = async () => {
        const amount = parseFloat(pledgeAmount);
        if (isNaN(amount) || amount <= 0) {
            toast("error", "Invalid Amount", "Please enter a valid backing amount.");
            return;
        }

        if (amount < 1000) {
            toast("error", "Below Minimum", "Minimum pledge commitment is ₹1,000.");
            return;
        }

        if (totalPledged + amount > sessionDetails.funding_goal_hard_cap) {
            toast("error", "Hard Cap Exceeded", "Your pledge would push the funding round beyond the hard cap.");
            return;
        }

        setIsPledging(true);
        try {
            const res = await apiFetch(`/fundraise/sessions/${sessionId}/pledge`, {
                method: "POST",
                body: JSON.stringify({ amount, gateway: "razorpay" })
            });

            if (res.status === "authorized") {
                toast("success", "Pledge Authorized", `Card hold authorized for ₹${amount.toLocaleString()} successfully.`);
                
                if (!connected) {
                    triggerPledgeSim({
                        id: res.pledge_id,
                        user_name: user?.name ? user.name.substring(0, 2) + "***" : "Anonymous",
                        amount,
                        created_at: new Date().toISOString()
                    });
                }

                setShowPledgeModal(false);
                setPledgeAmount("");
            } else if (res.status === "pending" && res.gateway === "razorpay") {
                const scriptLoaded = await loadRazorpayScript();
                if (!scriptLoaded) {
                    toast("error", "SDK Load Failed", "Failed to load Razorpay SDK. Please check your internet connection.");
                    setIsPledging(false);
                    return;
                }

                const options = {
                    key: res.key_id,
                    amount: amount * 100, // paise
                    currency: "INR",
                    name: "FounderHQ",
                    description: `Pledge Hold for ${res.company_name}`,
                    order_id: res.order_id,
                    handler: async function (response: any) {
                        setIsPledging(true);
                        try {
                            const verifyRes = await apiFetch(`/fundraise/sessions/${sessionId}/pledge/${res.pledge_id}/verify-razorpay`, {
                                method: "POST",
                                body: JSON.stringify({
                                    razorpay_order_id: response.razorpay_order_id,
                                    razorpay_payment_id: response.razorpay_payment_id,
                                    razorpay_signature: response.razorpay_signature
                                })
                            });
                            toast("success", "Pledge Authorized", `Card hold authorized for ₹${amount.toLocaleString()} successfully.`);
                            if (!connected) {
                                triggerPledgeSim({
                                    id: res.pledge_id,
                                    user_name: user?.name ? user.name.substring(0, 2) + "***" : "Anonymous",
                                    amount,
                                    created_at: new Date().toISOString()
                                });
                            }
                            setShowPledgeModal(false);
                            setPledgeAmount("");
                        } catch (err: any) {
                            toast("error", "Verification Failed", err.message);
                        } finally {
                            setIsPledging(false);
                        }
                    },
                    prefill: {
                        name: user?.name || "",
                        email: user?.email || "",
                    },
                    theme: {
                        color: "#C9A84C"
                    },
                    modal: {
                        ondismiss: function() {
                            setIsPledging(false);
                        }
                    }
                };
                const rzp = new (window as any).Razorpay(options);
                rzp.open();
            } else {
                toast("success", "Pledge Initiated", "Check instructions to complete payment.");
            }
        } catch (err: any) {
            toast("error", "Authorization Failed", err.message);
            setIsPledging(false);
        }
    };

    if (loadingDetails) {
        return (
            <DashboardLayout>
                <div style={{ textAlign: "center", padding: "80px 0", color: T.textDim, fontSize: "12px", fontFamily: T.mono }}>Synchronizing pitching feeds…</div>
            </DashboardLayout>
        );
    }

    if (!sessionDetails) {
        return (
            <DashboardLayout>
                <div style={{ maxWidth: "400px", margin: "80px auto", textAlign: "center", padding: "20px", border: `1px solid ${T.border}`, borderRadius: "12px", backgroundColor: T.card }}>
                    <h2 style={{ fontSize: "16px", fontWeight: 700, color: T.text, marginBottom: "16px" }}>Session not found</h2>
                    <Link href="/funding">
                        <button style={{
                            padding: "8px 16px",
                            fontSize: "11px",
                            fontWeight: 600,
                            fontFamily: T.mono,
                            textTransform: "uppercase",
                            color: T.gold,
                            background: T.goldMuted,
                            border: `1px solid ${T.goldBorder}`,
                            borderRadius: "4px",
                            cursor: "pointer"
                        }}>Return to Funding Section</button>
                    </Link>
                </div>
            </DashboardLayout>
        );
    }

    const hardCap = sessionDetails.funding_goal_hard_cap;
    const softCap = sessionDetails.funding_goal_soft_cap;
    const progressPct = Math.min(100, Math.round((totalPledged / hardCap) * 100));

    const isLive = sessionStatus === "live";
    const borderLine = `1px solid ${T.border}`;

    return (
        <DashboardLayout>
            <ToastProvider />
            <style>{`
                @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600&family=Outfit:wght@300;400;500;600;700;800;900&display=swap');
            `}</style>
            
            <div style={{ maxWidth: 1400, margin: "0 auto", padding: "28px 24px 80px", fontFamily: "Outfit, sans-serif" }}>
                
                {/* Back / Navigation Bar */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "24px" }}>
                    <Link href="/funding" style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "11px", fontWeight: 600, color: T.textDim, fontFamily: T.mono, textTransform: "uppercase", textDecoration: "none" }}>
                        <ArrowLeft size={12} /> Back to Funding listings
                    </Link>
                    
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <span style={{ width: "8px", height: "8px", borderRadius: "50%", backgroundColor: connected ? T.up : "#EF4444", display: "inline-block" }} />
                        <span style={{ fontSize: "9px", fontWeight: 700, fontFamily: T.mono, textTransform: "uppercase", color: T.textDim, letterSpacing: "0.08em" }}>
                            {connected ? "Live Node Synced" : "Reconnecting Link..."}
                        </span>
                    </div>
                </div>

                {/* Hero / Header Card (If not live) */}
                {!isLive && (
                    <div style={{
                        padding: "28px",
                        borderRadius: "20px",
                        border: `1px solid ${T.borderStrong}`,
                        backgroundColor: T.card,
                        marginBottom: "28px"
                    }}>
                        <div className="flex flex-col md:flex-row" style={{ gap: "16px", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "16px" }}>
                            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                                    <span style={{ 
                                        padding: "2px 8px", 
                                        borderRadius: "4px", 
                                        fontSize: "9px", 
                                        fontFamily: T.mono,
                                        fontWeight: 600, 
                                        textTransform: "uppercase", 
                                        backgroundColor: T.goldMuted, 
                                        color: T.gold, 
                                        border: `1px solid ${T.goldBorder}` 
                                    }}>
                                        {sessionDetails.sector}
                                    </span>
                                    <span style={{ 
                                        padding: "2px 8px", 
                                        borderRadius: "4px", 
                                        fontSize: "9px", 
                                        fontFamily: T.mono,
                                        fontWeight: 600, 
                                        textTransform: "uppercase", 
                                        backgroundColor: T.goldMuted, 
                                        color: T.gold, 
                                        border: `1px solid ${T.goldBorder}` 
                                    }}>
                                        {sessionDetails.round_type?.replace("_", " ")}
                                    </span>
                                    {sessionStatus === "scheduled" && (
                                        <span style={{ 
                                            padding: "2px 8px", 
                                            borderRadius: "4px", 
                                            fontSize: "9px", 
                                            fontFamily: T.mono,
                                            fontWeight: 600, 
                                            textTransform: "uppercase", 
                                            backgroundColor: T.warnBg, 
                                            color: T.warn, 
                                            border: `1px solid ${T.goldBorder}` 
                                        }}>
                                            Upcoming Pitch
                                        </span>
                                    )}
                                    {sessionStatus === "completed" && (
                                        <span style={{ 
                                            padding: "2px 8px", 
                                            borderRadius: "4px", 
                                            fontSize: "9px", 
                                            fontFamily: T.mono,
                                            fontWeight: 600, 
                                            textTransform: "uppercase", 
                                            backgroundColor: T.upBg, 
                                            color: T.up, 
                                            border: `1px solid ${T.goldBorder}` 
                                        }}>
                                            Funded Successful
                                        </span>
                                    )}
                                </div>
                                <h1 style={{ fontSize: "28px", fontWeight: 700, color: T.text, margin: 0, letterSpacing: "-0.02em" }}>{sessionDetails.company_name}</h1>
                                {sessionDetails.website_url && (
                                    <a href={sessionDetails.website_url} target="_blank" rel="noreferrer" style={{ fontSize: "12px", color: T.gold, fontWeight: 600, display: "flex", alignItems: "center", gap: "4px", textDecoration: "none" }}>
                                        <Globe size={13} /> {sessionDetails.website_url}
                                    </a>
                                )}
                            </div>

                            {sessionStatus === "scheduled" && (
                                <button 
                                    onClick={handleWatchToggle}
                                    style={{
                                        padding: "10px 20px",
                                        fontSize: "11px",
                                        fontFamily: T.mono,
                                        fontWeight: 700,
                                        textTransform: "uppercase",
                                        letterSpacing: "0.08em",
                                        borderRadius: "4px",
                                        backgroundColor: isWatching ? "transparent" : T.gold,
                                        color: isWatching ? T.gold : "#000",
                                        border: `1px solid ${isWatching ? T.goldBorder : T.gold}`,
                                        cursor: "pointer",
                                        display: "flex",
                                        alignItems: "center",
                                        gap: "6px"
                                    }}
                                >
                                    {isWatching ? (
                                        <>
                                            <BellOff size={12} /> Stop Notifications
                                        </>
                                    ) : (
                                        <>
                                            <Bell size={12} /> Notify Me When Live
                                        </>
                                    )}
                                </button>
                            )}
                        </div>

                        <p style={{ fontSize: "13px", color: T.textMuted, lineHeight: 1.6, margin: 0 }}>{sessionDetails.company_description}</p>
                    </div>
                )}

                {/* Main View Columns */}
                <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr]" style={{ gap: "28px" }}>
                    
                    {/* LEFT & CENTER: Stream representation or Details */}
                    <div style={{ display: "flex", flexDirection: "column", gap: "28px" }}>
                        
                        {isLive ? (
                            /* Video Player Box */
                            <div style={{ 
                                position: "relative", 
                                border: `1px solid ${T.borderStrong}`, 
                                borderRadius: "20px", 
                                overflow: "hidden", 
                                aspectRatio: "16/9", 
                                backgroundColor: "#000", 
                                display: "flex", 
                                flexDirection: "column", 
                                alignItems: "center", 
                                justifyContent: "center"
                            }}>
                                <div style={{ position: "absolute", top: "16px", left: "16px", zIndex: 10, backgroundColor: "#EF4444", color: "#FFFFFF", fontFamily: T.mono, fontWeight: 700, fontSize: "9px", letterSpacing: "0.1em", padding: "4px 10px", borderRadius: "4px", display: "flex", alignItems: "center", gap: "6px" }}>
                                    <span style={{ width: "6px", height: "6px", borderRadius: "50%", backgroundColor: "#FFFFFF", display: "inline-block" }} />
                                    Live Stream
                                </div>

                                <div style={{ display: "flex", alignItems: "center", gap: "6px", zIndex: 10, marginBottom: "16px", height: "64px" }}>
                                    {[...Array(12)].map((_, i) => (
                                        <motion.div
                                            key={i}
                                            style={{ width: "4px", backgroundColor: T.gold, borderRadius: "2px" }}
                                            animate={{ height: [12, 54, 20, 48, 12][i % 5] }}
                                            transition={{
                                                duration: 0.8 + (i % 3) * 0.1,
                                                repeat: Infinity,
                                                repeatType: "reverse",
                                                ease: "easeInOut"
                                            }}
                                        />
                                    ))}
                                </div>

                                <div style={{ textAlign: "center", zIndex: 10, padding: "0 16px" }}>
                                    <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#FFFFFF", margin: "0 0 8px" }}>{sessionDetails.company_name} Live Pitch</h2>
                                    <p style={{ fontSize: "12px", color: "rgba(255,255,255,0.7)", maxWidth: "380px", margin: "0 auto", lineHeight: 1.5 }}>
                                        Founder team is presenting their investor slide deck. Pledges made during this session are authorized in real-time.
                                    </p>
                                </div>
                            </div>
                        ) : (
                            /* Pitch Deck Viewer */
                            <div style={{
                                padding: "24px",
                                borderRadius: "20px",
                                border: `1px solid ${T.border}`,
                                backgroundColor: T.card,
                                display: "flex",
                                flexDirection: "column",
                                gap: "16px"
                            }}>
                                <h2 style={{ fontSize: "16px", fontWeight: 700, color: T.text, margin: 0, display: "flex", alignItems: "center", gap: "8px" }}>
                                    <FileText size={16} style={{ color: T.gold }} /> Pitch Deck Document
                                </h2>
                                {sessionDetails.pitch_deck_url ? (
                                    <div style={{ border: borderLine, borderRadius: "12px", overflow: "hidden", aspectRatio: "16/9", backgroundColor: T.surface, position: "relative" }}>
                                        <iframe 
                                            src={sessionDetails.pitch_deck_url} 
                                            style={{ width: "100%", height: "100%", border: "none" }}
                                            title="Pitch Deck PDF"
                                        />
                                    </div>
                                ) : (
                                    <div style={{ textAlign: "center", padding: "40px 0", backgroundColor: T.surface, border: borderLine, borderRadius: "12px", color: T.textDim, fontSize: "12px" }}>
                                        No pitch deck file attached.
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Founding Team */}
                        <div style={{
                            padding: "24px",
                            borderRadius: "20px",
                            border: `1px solid ${T.border}`,
                            backgroundColor: T.card,
                            display: "flex",
                            flexDirection: "column",
                            gap: "16px"
                        }}>
                            <h2 style={{ fontSize: "16px", fontWeight: 700, color: T.text, margin: 0, display: "flex", alignItems: "center", gap: "8px" }}>
                                <Users size={16} style={{ color: T.gold }} /> Founding team
                            </h2>
                            <div className="grid grid-cols-1 md:grid-cols-2" style={{ gap: "16px" }}>
                                {sessionDetails.founding_team && sessionDetails.founding_team.map((founder: any, idx: number) => (
                                    <div key={idx} style={{ padding: "16px", backgroundColor: T.surface, border: borderLine, borderRadius: "12px", display: "flex", flexDirection: "column", gap: "8px" }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                                            <div>
                                                <h3 style={{ fontWeight: 700, color: T.text, fontSize: "13px", margin: 0 }}>{founder.name}</h3>
                                                <p style={{ fontSize: "9px", fontFamily: T.mono, fontWeight: 600, color: T.textDim, textTransform: "uppercase", margin: "2px 0 0" }}>{founder.role}</p>
                                            </div>
                                            {founder.linkedin_url && (
                                                <a href={founder.linkedin_url} target="_blank" rel="noreferrer" style={{ color: T.textDim }}>
                                                    <Linkedin size={13} />
                                                </a>
                                            )}
                                        </div>
                                        <p style={{ fontSize: "12px", color: T.textMuted, lineHeight: 1.5, margin: 0 }}>{founder.bio || "No biography provided."}</p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* RIGHT: Real-Time Backing panel & Progress */}
                    <div style={{ display: "flex", flexDirection: "column", gap: "28px" }}>
                        
                        <div style={{
                            padding: "24px",
                            borderRadius: "20px",
                            border: `1px solid ${isLive ? T.gold : T.border}`,
                            backgroundColor: T.card,
                            display: "flex",
                            flexDirection: "column",
                            gap: "16px"
                        }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: "12px" }}>
                                <h2 style={{ fontSize: "11px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textMuted, margin: 0, letterSpacing: "0.08em" }}>Commitment round</h2>
                                <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", fontWeight: 600, color: T.textDim }}>
                                    <Users size={12} style={{ color: T.gold }} />
                                    <span>{investorCount} live</span>
                                </div>
                            </div>

                            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                                <p style={{ fontSize: "9px", fontFamily: T.mono, fontWeight: 600, textTransform: "uppercase", color: T.textDim, margin: 0, letterSpacing: "0.08em" }}>Capital Pledged</p>
                                <p style={{ fontSize: "28px", fontWeight: 700, color: T.up, fontFamily: T.mono, margin: 0 }}>₹{totalPledged.toLocaleString()}</p>
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "9px", fontFamily: T.mono, color: T.textDim, paddingTop: "4px" }}>
                                    <span>Soft Cap: ₹{softCap.toLocaleString()}</span>
                                    <span>Hard Cap: ₹{hardCap.toLocaleString()}</span>
                                </div>
                            </div>

                            {/* Progress bar */}
                            <div style={{ width: "100%", height: "8px", backgroundColor: T.surface, borderRadius: "4px", overflow: "hidden", position: "relative" }}>
                                <div 
                                    style={{ 
                                        height: "100%", 
                                        backgroundColor: T.gold,
                                        width: `${progressPct}%`,
                                        transition: "width 0.3s ease"
                                    }}
                                />
                            </div>

                            {/* CTAs */}
                            <div style={{ display: "flex", flexDirection: "column", gap: "12px", paddingTop: "8px" }}>
                                <Link href={`/funding/${sessionId}/deal-room`} style={{ textDecoration: "none" }}>
                                    <button 
                                        style={{
                                            width: "100%",
                                            padding: "10px 12px",
                                            fontSize: "11px",
                                            fontFamily: T.mono,
                                            fontWeight: 700,
                                            textTransform: "uppercase",
                                            letterSpacing: "0.08em",
                                            backgroundColor: "transparent",
                                            color: T.gold,
                                            border: `1px solid ${T.goldBorder}`,
                                            borderRadius: "4px",
                                            cursor: "pointer",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            gap: "6px"
                                        }}
                                    >
                                        <Shield size={12} style={{ color: T.gold }} /> Enter Gated Deal Room
                                    </button>
                                </Link>

                                {isLive ? (
                                    isOwner ? (
                                        <div style={{ padding: "10px", backgroundColor: T.surface, border: borderLine, borderRadius: "8px", textAlign: "center", fontSize: "11px", fontWeight: 600, color: T.textDim }}>
                                            Go to your dashboard to manage the live round.
                                        </div>
                                    ) : (
                                        <button 
                                            onClick={() => setShowPledgeModal(true)} 
                                            style={{
                                                width: "100%",
                                                padding: "10px 12px",
                                                fontSize: "11px",
                                                fontFamily: T.mono,
                                                fontWeight: 700,
                                                textTransform: "uppercase",
                                                letterSpacing: "0.08em",
                                                backgroundColor: T.gold,
                                                color: "#000000",
                                                border: "none",
                                                borderRadius: "4px",
                                                cursor: "pointer",
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "center",
                                                gap: "6px"
                                            }}
                                        >
                                            <Coins size={12} /> Back this Round
                                        </button>
                                    )
                                ) : (
                                    <div style={{ padding: "10px", backgroundColor: T.surface, border: borderLine, borderRadius: "8px", textAlign: "center", fontSize: "10px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textDim, display: "flex", justifyContent: "center", alignItems: "center", gap: "6px" }}>
                                        <Lock size={12} /> {sessionStatus === "scheduled" ? "Live stream upcoming" : `Round Closed (${sessionStatus})`}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Real-time commitments feed */}
                        <div style={{
                            flex: 1,
                            minHeight: "300px",
                            padding: "24px",
                            borderRadius: "20px",
                            border: `1px solid ${T.border}`,
                            backgroundColor: T.card,
                            display: "flex",
                            flexDirection: "column",
                            gap: "12px"
                        }}>
                            <h3 style={{ fontSize: "11px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textMuted, margin: 0, letterSpacing: "0.08em", borderBottom: borderLine, paddingBottom: "12px", display: "flex", alignItems: "center", gap: "6px" }}>
                                <TrendingUp size={12} style={{ color: T.gold }} /> Pledge Stream
                            </h3>

                            <div style={{ flex: 1, overflowY: "auto", maxHeight: "320px", display: "flex", flexDirection: "column", gap: "10px" }}>
                                {pledges.length === 0 ? (
                                    <div style={{ textAlign: "center", padding: "60px 0", color: T.textDim, fontSize: "11px", fontFamily: T.mono }}>
                                        Waiting for backing pledges…
                                    </div>
                                ) : (
                                    pledges.map((p) => (
                                        <div 
                                            key={p.id}
                                            style={{
                                                padding: "12px",
                                                backgroundColor: T.surface,
                                                border: borderLine,
                                                borderRadius: "8px",
                                                display: "flex",
                                                justifyContent: "space-between",
                                                alignItems: "center"
                                            }}
                                        >
                                            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                                                <p style={{ fontSize: "12px", fontWeight: 700, color: T.text, margin: 0 }}>{p.user_name}</p>
                                                <p style={{ fontSize: "9px", fontFamily: T.mono, color: T.textDim, margin: 0 }}>
                                                    {new Date(p.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                                                </p>
                                            </div>
                                            <span style={{ fontSize: "12px", fontFamily: T.mono, fontWeight: 700, color: T.up }}>
                                                +₹{p.amount.toLocaleString()}
                                            </span>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>

                        {/* Public compliance documents */}
                        {!isLive && (
                            <div style={{
                                padding: "24px",
                                borderRadius: "20px",
                                border: `1px solid ${T.border}`,
                                backgroundColor: T.card,
                                display: "flex",
                                flexDirection: "column",
                                gap: "16px"
                            }}>
                                <h2 style={{ fontSize: "16px", fontWeight: 700, color: T.text, margin: 0, display: "flex", alignItems: "center", gap: "8px" }}>
                                    <FileText size={16} style={{ color: T.gold }} /> Public Documents
                                </h2>
                                {sessionDetails.public_documents && sessionDetails.public_documents.length > 0 ? (
                                    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                                        {sessionDetails.public_documents.map((doc: any, idx: number) => (
                                            <a 
                                                key={idx} 
                                                href={doc.url} 
                                                target="_blank" 
                                                rel="noreferrer"
                                                style={{
                                                    padding: "12px",
                                                    backgroundColor: T.surface,
                                                    border: borderLine,
                                                    borderRadius: "8px",
                                                    display: "flex",
                                                    alignItems: "center",
                                                    gap: "10px",
                                                    fontSize: "12px",
                                                    color: T.text,
                                                    textDecoration: "none",
                                                    transition: "all 0.2s"
                                                }}
                                            >
                                                <FileText size={14} style={{ color: T.textDim }} />
                                                <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 600 }}>{doc.name}</span>
                                                <ArrowUpRight size={12} style={{ color: T.textDim }} />
                                            </a>
                                        ))}
                                    </div>
                                ) : (
                                    <div style={{ textAlign: "center", padding: "20px 0", backgroundColor: T.surface, border: borderLine, borderRadius: "8px", color: T.textDim, fontSize: "11px" }}>
                                        No public compliance files loaded.
                                    </div>
                                )}
                            </div>
                        )}

                    </div>
                </div>

                {/* Back Round Modal (Stripe manual capture authorization) */}
                <AnimatePresence>
                    {showPledgeModal && (
                        <div style={{
                            position: "fixed",
                            inset: 0,
                            zIndex: 50,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            padding: "16px",
                            backgroundColor: "rgba(0,0,0,0.75)",
                            backdropFilter: "blur(4px)"
                        }}>
                            <motion.div 
                                initial={{ opacity: 0, y: 30, scale: 0.95 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{ opacity: 0, y: 30, scale: 0.95 }}
                                style={{
                                    width: "100%",
                                    maxWidth: "440px",
                                    backgroundColor: T.card,
                                    border: `1px solid ${T.borderStrong}`,
                                    borderRadius: "20px",
                                    padding: "24px",
                                    boxShadow: "0 20px 50px rgba(0,0,0,0.3)",
                                    position: "relative",
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: "20px"
                                }}
                            >
                                <button 
                                    onClick={() => setShowPledgeModal(false)}
                                    style={{
                                        position: "absolute",
                                        top: "16px",
                                        right: "16px",
                                        background: "transparent",
                                        border: "none",
                                        color: T.textDim,
                                        cursor: "pointer"
                                    }}
                                >
                                    <X size={16} />
                                </button>

                                <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                                    <h3 style={{ fontSize: "18px", fontWeight: 700, color: T.text, margin: 0, display: "flex", alignItems: "center", gap: "8px" }}>
                                        <Coins size={16} style={{ color: T.gold }} /> Back {sessionDetails.company_name}
                                    </h3>
                                    <p style={{ fontSize: "12px", color: T.textDim, margin: 0 }}>Authorize backing pledge via secure Stripe hold.</p>
                                </div>

                                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                    <label style={{ fontSize: "10px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textMuted, letterSpacing: "0.08em" }}>Pledge Amount (₹)</label>
                                    <input 
                                        type="number" 
                                        value={pledgeAmount}
                                        onChange={(e) => setPledgeAmount(e.target.value)}
                                        placeholder="e.g. 50000" 
                                        style={{
                                            width: "100%",
                                            backgroundColor: T.surface,
                                            border: borderLine,
                                            borderRadius: "8px",
                                            height: "44px",
                                            padding: "0 16px",
                                            fontSize: "14px",
                                            fontWeight: 700,
                                            color: T.text,
                                            fontFamily: T.mono,
                                            outline: "none"
                                        }}
                                    />
                                    <span style={{ fontSize: "10px", fontFamily: T.mono, color: T.textDim }}>
                                        Min pledge: ₹1,000. Maximum allowed: ₹{(hardCap - totalPledged).toLocaleString()}
                                    </span>
                                </div>

                                <div style={{ padding: "16px", backgroundColor: T.surface, border: borderLine, borderRadius: "12px", display: "flex", gap: "10px", fontSize: "11px", color: T.textMuted, lineHeight: 1.5 }}>
                                    <AlertCircle size={14} style={{ color: T.gold, flexShrink: 0, marginTop: "2px" }} />
                                    <p style={{ margin: 0 }}>
                                        This is a commitment pledge. Your card will have a pre-authorization hold via Stripe. Funds will be captured only if this round hits the soft cap (₹{softCap.toLocaleString()}) by the end of the round.
                                    </p>
                                </div>

                                <div style={{ display: "flex", gap: "12px", justifyContent: "flex-end" }}>
                                    <button 
                                        onClick={() => setShowPledgeModal(false)}
                                        style={{
                                            padding: "8px 16px",
                                            fontSize: "11px",
                                            fontFamily: T.mono,
                                            fontWeight: 700,
                                            textTransform: "uppercase",
                                            letterSpacing: "0.08em",
                                            backgroundColor: "transparent",
                                            color: T.textMuted,
                                            border: borderLine,
                                            borderRadius: "4px",
                                            cursor: "pointer"
                                        }}
                                        disabled={isPledging}
                                    >
                                        Cancel
                                    </button>
                                    <button 
                                        onClick={handlePledgeSubmit}
                                        style={{
                                            padding: "8px 16px",
                                            fontSize: "11px",
                                            fontFamily: T.mono,
                                            fontWeight: 700,
                                            textTransform: "uppercase",
                                            letterSpacing: "0.08em",
                                            backgroundColor: T.gold,
                                            color: "#000000",
                                            border: "none",
                                            borderRadius: "4px",
                                            cursor: "pointer",
                                            display: "flex",
                                            alignItems: "center",
                                            gap: "6px"
                                        }}
                                        disabled={isPledging}
                                    >
                                        Authorize Hold <Check size={12} />
                                    </button>
                                </div>
                            </motion.div>
                        </div>
                    )}
                </AnimatePresence>

            </div>
        </DashboardLayout>
    );
}
