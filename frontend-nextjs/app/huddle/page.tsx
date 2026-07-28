"use client";
import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { 
    Video, Mic, X, Search, Users, ChevronRight,
    Clock, RefreshCw, Calendar, ShieldCheck, Wallet
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast, ToastProvider } from '@/components/ui/Toast';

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

// ─── Section Label ────────────────────────────────────────────────────────────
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

export default function HuddleLandingPage() {
    const router = useRouter();
    const { user } = useAuth();
    const isFree = !user?.is_pro;
    const [loading, setLoading] = useState(false);
    const [currentUserId, setCurrentUserId] = useState<string | null>(null);

    // Form Scheduling State
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState<any[]>([]);
    const [selectedUser, setSelectedUser] = useState<any | null>(null);
    const [proposedTime, setProposedTime] = useState('');
    const [mentors, setMentors] = useState<any[]>([]);
    const [scheduling, setScheduling] = useState(false);
    const [callType, setCallType] = useState<'voice' | 'video'>('video');

    // Bookings & Ledger State
    const [bookings, setBookings] = useState<any[]>([]);
    const [balance, setBalance] = useState<number>(0);
    const [selectedBooking, setSelectedBooking] = useState<any | null>(null);
    const [duration, setDuration] = useState<number>(30);
    const [payingHuddle, setPayingHuddle] = useState(false);
    const [refreshingBookings, setRefreshingBookings] = useState(false);

    // Safely retrieve user session details client-side
    useEffect(() => {
        if (typeof window !== 'undefined') {
            setCurrentUserId(localStorage.getItem('user_id'));
        }
    }, []);

    const loadHuddleData = async (silent = false) => {
        if (!silent) setLoading(true);
        try {
            const bookingData = await apiFetch('/huddle/bookings');
            setBookings(bookingData);
        } catch (e) {
            console.error("Failed to sync structural dashboard data", e);
        } finally {
            setLoading(false);
            setRefreshingBookings(false);
        }
    };

    const handlePayHuddle = async () => {
        if (!selectedBooking) return;
        setPayingHuddle(true);
        try {
            const res = await apiFetch(`/huddle/${selectedBooking.id}/create-checkout`, {
                method: 'POST',
                body: JSON.stringify({ duration_minutes: duration })
            });

            const scriptLoaded = await loadRazorpayScript();
            if (!scriptLoaded) {
                toast("error", "SDK Load Failed", "Failed to load Razorpay SDK. Please check your internet connection.");
                setPayingHuddle(false);
                return;
            }

            const options = {
                key: res.key_id,
                amount: res.amount,
                currency: "INR",
                name: "FounderHQ",
                description: `Huddle Call with ${selectedBooking.recipient_name}`,
                order_id: res.order_id,
                handler: async function (response: any) {
                    setPayingHuddle(true);
                    try {
                        const payRes = await apiFetch(`/huddle/${selectedBooking.id}/verify-payment`, {
                            method: 'POST',
                            body: JSON.stringify({
                                razorpay_order_id: response.razorpay_order_id,
                                razorpay_payment_id: response.razorpay_payment_id,
                                razorpay_signature: response.razorpay_signature,
                                duration_minutes: duration
                            })
                        });
                        toast("success", "Payment Successful", "Huddle paid successfully!");
                        setSelectedBooking(null);
                        router.push(`/huddle/payment-success?code=${payRes.meeting_code}&partner=${payRes.recipient_name}&duration=${payRes.duration_minutes}&cost=${payRes.cost}`);
                    } catch (err: any) {
                        toast("error", "Verification Failed", err.message);
                    } finally {
                        setPayingHuddle(false);
                    }
                },
                prefill: {
                    name: "",
                    email: "",
                },
                theme: {
                    color: "#C9A84C"
                },
                modal: {
                    ondismiss: function() {
                        setPayingHuddle(false);
                    }
                }
            };
            const rzp = new (window as any).Razorpay(options);
            rzp.open();
        } catch (err: any) {
            toast("error", "Payment Failed", err.message);
            setPayingHuddle(false);
        }
    };

    const formatDateTime = (isoStr: string) => {
        try {
            return new Date(isoStr).toLocaleString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                hour12: true
            });
        } catch (e) {
            return isoStr;
        }
    };

    // Debounced Search Engine for Verified Peers
    useEffect(() => {
        const searchPeers = async () => {
            if (searchQuery.trim().length < 2) {
                setSearchResults([]);
                return;
            }
            try {
                const data = await apiFetch(`/auth/search?q=${encodeURIComponent(searchQuery)}`);
                setSearchResults(data);
            } catch (e) {
                console.error(e);
            }
        };
        const delayDebounce = setTimeout(searchPeers, 300);
        return () => clearTimeout(delayDebounce);
    }, [searchQuery]);

    // Initial Core Structural Load
    useEffect(() => {
        const initializeWorkspace = async () => {
            try {
                const mentorData = await apiFetch('/auth/mentors');
                setMentors(mentorData);
            } catch (e) {
                console.error("Failed to load ecosystem mentors", e);
            }
        };
        initializeWorkspace();
        loadHuddleData();
    }, []);

    const handleScheduleProposal = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedUser || !proposedTime) {
            toast("error", "Incomplete Form Parameters", "Please confirm partner routing and date structures.");
            return;
        }

        setScheduling(true);
        try {
            await apiFetch('/huddle/request', {
                method: 'POST',
                body: JSON.stringify({
                    recipient_id: selectedUser.id,
                    proposed_time: new Date(proposedTime).toISOString(),
                    type: callType
                })
            });
            toast("success", "Briefing Requested", `Consultation proposal dispatched to ${selectedUser.name}.`);
            setSelectedUser(null);
            setProposedTime('');
            setSearchQuery('');
            setCallType('video');
            loadHuddleData(true);
        } catch (err: any) {
            toast("error", "Request Blocked", err.message || "Failed to finalize consultation schedule.");
        } finally {
            setScheduling(false);
        }
    };

    const borderLine = `1px solid ${T.border}`;
    const borderStrong = `1px solid ${T.borderStrong}`;

    return (
        <DashboardLayout>
            <ToastProvider />
            {/* DM Mono font — same as ProspectsPage */}
            <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&display=swap');`}</style>
            
            <div style={{ maxWidth: 1400, margin: "0 auto", padding: "28px 24px 80px" }}>
                
                {/* ── Page Header ── */}
                <div style={{ borderBottom: borderLine, paddingBottom: 20, marginBottom: 32 }}>
                    <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                        <div>
                            <p style={{ fontFamily: T.mono, fontSize: 9, color: T.gold, letterSpacing: "0.18em", textTransform: "uppercase", marginBottom: 6 }}>
                                FOUNDERHQ · HUDDLE
                            </p>
                            <h1 style={{ fontSize: 22, fontWeight: 600, color: T.text, margin: 0, letterSpacing: "-0.02em" }}>
                                Executive Consultation Workspace
                            </h1>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 12 }} />
                    </div>
                </div>

                {isFree ? (
                    <div style={{
                        border: borderLine,
                        padding: "80px 24px",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        textAlign: "center",
                        gap: 20,
                        background: T.card,
                        margin: "0 auto",
                        maxWidth: 720
                    }}>
                        <div style={{
                            width: 64, height: 64, display: "flex", alignItems: "center", justifyContent: "center",
                            border: `1px solid ${T.goldBorder}`, background: T.goldMuted, fontSize: 24,
                            borderRadius: "50%"
                        }}>
                            🔒
                        </div>
                        <h2 style={{ fontSize: 18, fontWeight: 600, color: T.text, margin: 0, letterSpacing: "-0.01em" }}>
                            Unlock Huddle Video & Voice Pipeline
                        </h2>
                        <p style={{ fontFamily: T.mono, fontSize: 10, color: T.textMuted, maxWidth: 480, lineHeight: 1.6, margin: 0 }}>
                            Huddle is an exclusive premium feature for Pro and Scale subscribers. Establish direct, real-time secure audio/video consulting pipelines with accredited ecosystem mentors, investors, and startup partners.
                        </p>
                        <button onClick={() => router.push("/billing")}
                            style={{
                                padding: "10px 24px", background: "transparent", border: `1px solid ${T.gold}`,
                                color: T.gold, fontFamily: T.mono, fontSize: 10, fontWeight: 600,
                                letterSpacing: "0.12em", textTransform: "uppercase", cursor: "pointer", transition: "all 0.15s"
                            }}
                            onMouseEnter={e => e.currentTarget.style.background = T.goldMuted}
                            onMouseLeave={e => e.currentTarget.style.background = "transparent"}
                        >
                            Upgrade to Pro Tier
                        </button>
                    </div>
                ) : (
                    <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: 24, alignItems: "start" }}>
                    
                    {/* Left Column: Briefing Planner Form */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                        <form onSubmit={handleScheduleProposal} 
                            style={{ 
                                border: borderLine, padding: 20, backgroundColor: T.card, 
                                display: "flex", flexDirection: "column", gap: 20, borderRadius: "0px"
                            }}
                        >
                            <div>
                                <SectionLabel>Target Recipient Routing</SectionLabel>
                                <div style={{ position: "relative", marginTop: 10 }}>
                                    <Search size={13} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: T.textDim, pointerEvents: "none" }} />
                                    <input 
                                        type="text"
                                        placeholder="Search network registry by verified name..."
                                        value={searchQuery}
                                        onChange={e => {
                                            setSearchQuery(e.target.value);
                                            if (selectedUser) setSelectedUser(null);
                                        }}
                                        style={{
                                            width: "100%", paddingLeft: 36, paddingRight: 14, paddingTop: 9, paddingBottom: 9,
                                            background: "transparent", border: borderStrong,
                                            fontFamily: T.mono, fontSize: 11, color: T.text,
                                            outline: "none", letterSpacing: "0.02em",
                                            borderRadius: "0px"
                                        }}
                                        onFocus={e => e.target.style.borderColor = T.gold}
                                        onBlur={e => e.target.style.borderColor = "var(--border-default)"}
                                    />
                                </div>
                                
                                {/* Selected Peer Context Component */}
                                {selectedUser && (
                                    <div style={{ 
                                        marginTop: 12, padding: "10px 14px", display: "flex", alignItems: "center", justifyItems: "center", justifyContent: "space-between", 
                                        border: `1px solid ${T.goldBorder}`, backgroundColor: T.goldMuted, borderRadius: "0px" 
                                    }}>
                                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                            <Users size={12} style={{ color: T.gold }} />
                                            <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 600, color: T.text }}>
                                                {selectedUser.name} <span style={{ fontSize: 8, color: T.textMuted, marginLeft: 4 }}>({selectedUser.role.toUpperCase()})</span>
                                            </span>
                                        </div>
                                        <button type="button" onClick={() => setSelectedUser(null)} style={{ border: "none", background: "transparent", color: T.textMuted, cursor: "pointer" }}>
                                            <X size={12} />
                                        </button>
                                    </div>
                                )}

                                {/* Search Dropdown Result Matrix */}
                                {!selectedUser && searchResults.length > 0 && (
                                    <div style={{ 
                                        marginTop: 8, border: borderStrong, maxHeight: 160, overflowY: "auto", 
                                        backgroundColor: "var(--surface-1)", borderRadius: "0px" 
                                    }}>
                                        {searchResults.map(user => (
                                            <div 
                                                key={user.id}
                                                onClick={() => {
                                                    setSelectedUser(user);
                                                    setSearchResults([]);
                                                    setSearchQuery(user.name);
                                                }}
                                                style={{ 
                                                    padding: "10px 14px", cursor: "pointer", display: "flex", justifyItems: "center", justifyContent: "space-between", alignItems: "center",
                                                    borderBottom: borderLine, color: T.textMuted, transition: "all 0.12s" 
                                                }}
                                                onMouseEnter={e => {
                                                    e.currentTarget.style.backgroundColor = T.goldMuted;
                                                    e.currentTarget.style.color = T.text;
                                                }}
                                                onMouseLeave={e => {
                                                    e.currentTarget.style.backgroundColor = "transparent";
                                                    e.currentTarget.style.color = T.textMuted;
                                                }}
                                            >
                                                <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 500 }}>{user.name}</span>
                                                <span style={{ 
                                                    fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", 
                                                    padding: "2px 6px", border: `1px solid ${T.goldBorder}`, color: T.gold, backgroundColor: T.goldMuted, borderRadius: "0px" 
                                                }}>{user.role}</span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Stream Engine Strategy Selector */}
                            <div>
                                <SectionLabel>Communication Pipeline Strategy</SectionLabel>
                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, padding: 4, border: borderStrong, marginTop: 10, backgroundColor: "var(--surface-1)", borderRadius: "0px" }}>
                                    <button
                                        type="button"
                                        onClick={() => setCallType('video')}
                                        style={{
                                            padding: "8px 12px", background: callType === 'video' ? T.goldMuted : 'transparent',
                                            color: callType === 'video' ? T.gold : T.textMuted,
                                            border: callType === 'video' ? `1px solid ${T.goldBorder}` : '1px solid transparent',
                                            fontFamily: T.mono, fontSize: 9, fontWeight: 600, textTransform: "uppercase",
                                            letterSpacing: "0.12em", cursor: "pointer", display: "flex", alignItems: "center", justifyItems: "center", justifyContent: "center", gap: 6,
                                            borderRadius: "0px"
                                        }}
                                    >
                                        <Video size={11} />
                                        Video Interface <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}> (₹100/m)</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setCallType('voice')}
                                        style={{
                                            padding: "8px 12px", background: callType === 'voice' ? T.goldMuted : 'transparent',
                                            color: callType === 'voice' ? T.gold : T.textMuted,
                                            border: callType === 'voice' ? `1px solid ${T.goldBorder}` : '1px solid transparent',
                                            fontFamily: T.mono, fontSize: 9, fontWeight: 600, textTransform: "uppercase",
                                            letterSpacing: "0.12em", cursor: "pointer", display: "flex", alignItems: "center", justifyItems: "center", justifyContent: "center", gap: 6,
                                            borderRadius: "0px"
                                        }}
                                    >
                                        <Mic size={11} />
                                        Telemetry Voice <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}> (₹100/m)</span>
                                    </button>
                                </div>
                            </div>

                            {/* Temporal Targets */}
                            <div>
                                <SectionLabel>Target Synchronous Timeline</SectionLabel>
                                <div style={{ marginTop: 10 }}>
                                    <input 
                                        type="datetime-local"
                                        value={proposedTime}
                                        onChange={e => setProposedTime(e.target.value)}
                                        style={{
                                            width: "100%", padding: "9px 12px", background: "transparent", border: borderStrong,
                                            fontFamily: T.mono, fontSize: 11, color: T.text, outline: "none",
                                            borderRadius: "0px"
                                        }}
                                        onFocus={e => e.target.style.borderColor = T.gold}
                                        onBlur={e => e.target.style.borderColor = "var(--border-default)"}
                                    />
                                </div>
                            </div>

                            <button 
                                type="submit"
                                disabled={scheduling || !selectedUser || !proposedTime}
                                style={{
                                    width: "100%", padding: "10px 22px", background: "transparent",
                                    border: `1px solid ${T.goldBorder}`, color: T.gold,
                                    fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                    letterSpacing: "0.12em", textTransform: "uppercase",
                                    cursor: (scheduling || !selectedUser || !proposedTime) ? "not-allowed" : "pointer",
                                    opacity: (scheduling || !selectedUser || !proposedTime) ? 0.35 : 1, transition: "all 0.15s",
                                    borderRadius: "0px", display: "flex", alignItems: "center", justifyItems: "center", justifyContent: "center", gap: 8
                                }}
                                onMouseEnter={e => { if (!scheduling && selectedUser && proposedTime) (e.currentTarget as HTMLButtonElement).style.background = T.goldMuted; }}
                                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                            >
                                {scheduling ? (
                                    <>
                                        <RefreshCw size={11} className="animate-spin" />
                                        Broadcasting Protocol Invite...
                                    </>
                                ) : (
                                    "Initialize Consultation Request"
                                )}
                            </button>

                            {/* Institutional Recommendations Matrix */}
                            {mentors.length > 0 && (
                                <div style={{ paddingTop: 16, borderTop: borderLine, display: "flex", flexDirection: "column", gap: 12 }}>
                                    <SectionLabel>Accredited Advisory Matrix</SectionLabel>
                                    <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 8 }}>
                                        {mentors.slice(0, 2).map(m => (
                                            <div 
                                                key={m.id} 
                                                onClick={() => {
                                                    setSelectedUser(m);
                                                    setSearchQuery(m.name);
                                                }}
                                                style={{ 
                                                    padding: 12, border: borderStrong, display: "flex", alignItems: "center", justifyContent: "space-between", 
                                                    cursor: "pointer", transition: "all 0.15s", borderRadius: "0px"
                                                }}
                                                onMouseEnter={e => e.currentTarget.style.borderColor = T.gold}
                                                onMouseLeave={e => e.currentTarget.style.borderColor = "var(--border-default)"}
                                            >
                                                <div style={{ minWidth: 0 }}>
                                                    <span style={{ fontSize: 11, fontWeight: 600, color: T.text, display: "block" }}>{m.name}</span>
                                                    <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textMuted, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.bio}</span>
                                                </div>
                                                <ChevronRight size={12} style={{ color: T.textDim }} />
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </form>

                        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 8px" }}>
                            <ShieldCheck size={13} style={{ color: T.up }} />
                            <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textMuted }}>
                                Transactional execution settled securely via standard Razorpay Web Checkout.
                            </span>
                        </div>
                    </div>

                    {/* Right Column: Active Schedules Ledger Desk */}
                    <div>
                        <div style={{ border: borderLine, padding: 20, backgroundColor: T.card, borderRadius: "0px", display: "flex", flexDirection: "column", gap: 20 }}>
                            <div style={{ display: "flex", alignItems: "center", justifyItems: "center", justifyContent: "space-between", borderBottom: borderLine, paddingBottom: 14 }}>
                                <SectionLabel>Upcoming Scheduled Sessions</SectionLabel>
                                <button 
                                    onClick={() => {
                                        setRefreshingBookings(true);
                                        loadHuddleData(true);
                                    }}
                                    style={{ 
                                        padding: 6, display: "flex", alignItems: "center", justifyItems: "center", justifyContent: "center",
                                        background: "transparent", border: borderStrong, cursor: "pointer", transition: "all 0.15s", borderRadius: "0px" 
                                    }}
                                    title="Sync Database"
                                    disabled={refreshingBookings}
                                >
                                    <RefreshCw size={11} className={refreshingBookings ? "animate-spin" : ""} style={{ color: refreshingBookings ? T.gold : T.textDim }} />
                                </button>
                            </div>

                            <div style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: 460, overflowY: "auto", paddingRight: 4 }}>
                                {bookings.length === 0 ? (
                                    <div style={{ textAlign: "center", padding: "64px 0", color: T.textDim }}>
                                        <Calendar size={20} style={{ margin: "0 auto 12px", opacity: 0.25 }} />
                                        <p style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 600, textTransform: "uppercase" }}>No operational briefings cataloged.</p>
                                        <p style={{ fontFamily: T.mono, fontSize: 9, marginTop: 4 }}>Initialize targets using the controller panel.</p>
                                    </div>
                                ) : (
                                    bookings.map(bk => {
                                        const isOutgoing = bk.requester_id === currentUserId;
                                        const displayPartner = isOutgoing ? bk.recipient_name : bk.requester_name;
                                        const roleLabel = isOutgoing ? "Outgoing Routing" : "Incoming Source";
                                        
                                        return (
                                            <div key={bk.id} style={{ display: "flex", flexDirection: "column", gap: 12, padding: 14, border: borderStrong, background: "transparent", borderRadius: "0px" }}>
                                                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                                    <div style={{ display: "flex", justifyItems: "center", justifyContent: "space-between", alignItems: "center" }}>
                                                        <span style={{ fontSize: 12, fontWeight: 600, color: T.text }}>{displayPartner}</span>
                                                        <span style={{ 
                                                            fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", 
                                                            padding: "2px 6px", border: isOutgoing ? `1px solid ${T.goldBorder}` : borderStrong, 
                                                            color: isOutgoing ? T.gold : T.textMuted, backgroundColor: isOutgoing ? T.goldMuted : "transparent",
                                                            borderRadius: "0px"
                                                        }}>
                                                            {roleLabel}
                                                        </span>
                                                    </div>
                                                    
                                                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 12px", fontFamily: T.mono, fontSize: 9, color: T.textMuted }}>
                                                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                                                            <Clock size={10} style={{ color: T.textDim }} />
                                                            {formatDateTime(bk.proposed_time)}
                                                        </span>
                                                        {bk.duration_minutes > 0 && (
                                                            <span>
                                                                Horizon: <strong style={{ color: T.text }}>{bk.duration_minutes}m</strong>
                                                            </span>
                                                        )}
                                                        <span>
                                                            {bk.type === 'voice' ? (
                                                                <span style={{ fontSize: 8, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: T.gold }}>Voice Pipe</span>
                                                            ) : (
                                                                <span style={{ fontSize: 8, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: T.gold }}>Video Link</span>
                                                            )}
                                                        </span>
                                                    </div>
                                                </div>

                                                <div style={{ display: "flex", justifyItems: "center", justifyContent: "flex-end", borderTop: borderLine, paddingTop: 10 }}>
                                                    {bk.status === "proposed" && (
                                                        <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", padding: "2px 8px", border: `1px solid ${T.warn}40`, backgroundColor: T.warnBg, color: T.warn, borderRadius: "0px" }}>
                                                            Pending Strategy Sync
                                                        </span>
                                                    )}
                                                    {bk.status === "rejected" && (
                                                        <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", padding: "2px 8px", border: "1px solid rgba(196,106,106,0.3)", backgroundColor: "rgba(196,106,106,0.06)", color: "#C46A6A", borderRadius: "0px" }}>
                                                            Declined by Receiver
                                                        </span>
                                                    )}
                                                    {bk.status === "accepted" && (
                                                        <>
                                                            {isOutgoing ? (
                                                                <button 
                                                                    onClick={() => setSelectedBooking(bk)}
                                                                    style={{ 
                                                                        padding: "5px 12px", background: "transparent", border: `1px solid ${T.up}50`, color: T.up, 
                                                                        fontFamily: T.mono, fontSize: 9, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em",
                                                                        cursor: "pointer", transition: "all 0.15s", borderRadius: "0px" 
                                                                    }}
                                                                    onMouseEnter={e => e.currentTarget.style.backgroundColor = T.upBg}
                                                                    onMouseLeave={e => e.currentTarget.style.backgroundColor = "transparent"}
                                                                >
                                                                    Settle Ledger & Lock Room
                                                                </button>
                                                            ) : (
                                                                <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", padding: "2px 8px", border: `1px solid ${T.warn}40`, backgroundColor: T.warnBg, color: T.warn, borderRadius: "0px" }}>
                                                                    Awaiting Outbound Settlement
                                                                </span>
                                                            )}
                                                        </>
                                                    )}
                                                    {bk.status === "paid" && bk.meeting_link && (
                                                        <button 
                                                            onClick={() => router.push(bk.meeting_link!)}
                                                            style={{ 
                                                                width: "100%", padding: "7px 14px", background: "transparent", border: `1px solid ${T.goldBorder}`, color: T.gold, 
                                                                fontFamily: T.mono, fontSize: 9, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em",
                                                                display: "flex", alignItems: "center", justifyItems: "center", justifyContent: "center", gap: 6, cursor: "pointer", transition: "all 0.15s", borderRadius: "0px" 
                                                            }}
                                                            onMouseEnter={e => e.currentTarget.style.backgroundColor = T.goldMuted}
                                                            onMouseLeave={e => e.currentTarget.style.backgroundColor = "transparent"}
                                                        >
                                                            {bk.type === 'voice' ? <Mic size={10} /> : <Video size={10} />}
                                                            Establish Active Pipeline Room
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </div>
                    </div>
                    </div>
                )}
            </div>

            {/* TRANSACTION CONFIGURATION & ESCROW DEBIT MODAL */}
            <AnimatePresence>
                {selectedBooking && (
                    <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.8)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: 16 }}>
                        <motion.div 
                            initial={{ opacity: 0, scale: 0.97 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.97 }}
                            transition={{ duration: 0.15 }}
                            style={{ 
                                width: "90%", maxWidth: 440, padding: 24, backgroundColor: T.card, border: borderStrong, 
                                display: "flex", flexDirection: "column", gap: 20, borderRadius: "0px", boxShadow: "0 20px 40px rgba(0,0,0,0.5)"
                            }}
                        >
                            <div style={{ display: "flex", justifyItems: "center", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 12 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                    <Wallet size={12} style={{ color: T.gold }} />
                                    <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 600, letterSpacing: "0.08em", color: T.text, textTransform: "uppercase" }}>
                                        Authorize Transaction Ledger
                                    </span>
                                </div>
                                <button onClick={() => setSelectedBooking(null)} style={{ border: "none", background: "transparent", color: T.textMuted, cursor: "pointer" }}>
                                    <X size={14} />
                                </button>
                            </div>

                            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                                <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12, border: borderStrong, background: "var(--surface-1)", borderRadius: "0px", fontFamily: T.mono, fontSize: 10 }}>
                                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                                        <span style={{ color: T.textDim }}>Destination:</span>
                                        <span style={{ color: T.text, fontWeight: 600 }}>{selectedBooking.recipient_name}</span>
                                    </div>
                                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                                        <span style={{ color: T.textDim }}>Target Timeline:</span>
                                        <span style={{ color: T.text, fontWeight: 600 }}>{formatDateTime(selectedBooking.proposed_time)}</span>
                                    </div>
                                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                                        <span style={{ color: T.textDim }}>Standard Tariff:</span>
                                        <span style={{ color: T.gold, fontWeight: 600 }}>₹100.00 / min</span>
                                    </div>
                                </div>

                                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                    <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, color: T.textDim, textTransform: "uppercase" }}>Temporal Duration Strategy</span>
                                    <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
                                        {[15, 30, 45, 60].map(mins => (
                                            <button 
                                                key={mins}
                                                onClick={() => setDuration(mins)}
                                                style={{
                                                    padding: "8px 0", border: duration === mins ? `1px solid ${T.gold}` : borderStrong,
                                                    backgroundColor: duration === mins ? T.goldMuted : 'transparent',
                                                    color: duration === mins ? T.gold : T.textMuted,
                                                    fontFamily: T.mono, fontSize: 10, fontWeight: 600, cursor: "pointer", transition: "all 0.15s", borderRadius: "0px"
                                                }}
                                            >
                                                {mins}m
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div style={{ padding: "12px 0", borderTop: borderLine, borderBottom: borderLine, display: "flex", justifyItems: "center", justifyContent: "space-between", alignItems: "center" }}>
                                    <div>
                                        <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase", display: "block" }}>Gross Settlement Value</span>
                                        <span style={{ fontFamily: T.mono, fontSize: 18, fontWeight: 600, color: T.gold }}>₹{(duration * 100).toLocaleString()}</span>
                                    </div>
                                </div>

                                <button 
                                    onClick={handlePayHuddle}
                                    disabled={payingHuddle}
                                    style={{
                                        width: "100%", padding: "10px 22px", background: "transparent",
                                        border: `1px solid ${T.goldBorder}`, color: T.gold,
                                        fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                        letterSpacing: "0.12em", textTransform: "uppercase",
                                        cursor: payingHuddle ? "not-allowed" : "pointer",
                                        opacity: payingHuddle ? 0.35 : 1, transition: "all 0.15s",
                                        borderRadius: "0px"
                                    }}
                                    onMouseEnter={e => { if (!payingHuddle) (e.currentTarget as HTMLButtonElement).style.background = T.goldMuted; }}
                                    onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                                >
                                    {payingHuddle ? (
                                        <>
                                            <RefreshCw size={11} className="animate-spin" />
                                            Authorizing Checkout Hold...
                                        </>
                                    ) : (
                                        `Pay ₹${duration * 100} with Card / UPI`
                                    )}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </DashboardLayout>
    );
}