"use client";
import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import {
    Video, Mic, X, Search, Users, ChevronRight,
    Clock, RefreshCw, Calendar, ShieldCheck, Check, Ban
} from 'lucide-react';
import { toast, ToastProvider } from '@/components/ui/Toast';

// ─── Design Tokens ────────────────────────────────────────────────────────────
const T = {
    gold:         "#F5C563",
    goldMuted:    "#F5C56318",
    goldBorder:   "#F5C56335",
    up:           "#5BAF85",
    upBg:         "rgba(91,175,133,0.08)",
    warn:         "#C4A03A",
    warnBg:       "rgba(196,160,58,0.08)",
    danger:       "#C46A6A",
    dangerBg:     "rgba(196,106,106,0.08)",
    neutral:      "#6B7280",
    neutralBg:    "rgba(107,114,128,0.08)",
    text:         "var(--text-primary, #F0EDE6)",
    textMuted:    "var(--text-secondary, #8A8F9E)",
    textDim:      "var(--text-tertiary, #4D5265)",
    border:       "var(--border-subtle, rgba(255,255,255,0.07))",
    borderStrong: "var(--border-default, rgba(255,255,255,0.13))",
    surface:      "var(--surface-1, #10141F)",
    card:         "var(--card-bg, #0E1219)",
    mono:         "'DM Mono', monospace",
};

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

interface HuddleQuota {
    plan: string;
    plan_name: string;
    used_calls: number;
    monthly_limit: number | null;
    remaining_calls: number | null;
    duration_cap_minutes: number | null;
    is_unlimited: boolean;
}

export default function HuddleLandingPage() {
    const router = useRouter();
    const { user } = useAuth();
    const [loading, setLoading] = useState(false);
    const [currentUserId, setCurrentUserId] = useState<string | null>(null);

    const [quota, setQuota] = useState<HuddleQuota | null>(null);

    // Invitation Form State
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState<any[]>([]);
    const [selectedUser, setSelectedUser] = useState<any | null>(null);
    const [proposedTime, setProposedTime] = useState('');
    const [duration, setDuration] = useState<number>(30);
    const [mentors, setMentors] = useState<any[]>([]);
    const [scheduling, setScheduling] = useState(false);
    const [callType, setCallType] = useState<'voice' | 'video'>('video');

    // Bookings & Action State
    const [bookings, setBookings] = useState<any[]>([]);
    const [respondingId, setRespondingId] = useState<string | null>(null);
    const [refreshingBookings, setRefreshingBookings] = useState(false);

    useEffect(() => {
        if (typeof window !== 'undefined') {
            setCurrentUserId(localStorage.getItem('user_id') || user?.user_id || user?.id || null);
        }
    }, [user]);

    const loadHuddleData = async (silent = false) => {
        if (!silent) setLoading(true);
        try {
            const bookingData = await apiFetch('/huddle/bookings');
            setBookings(Array.isArray(bookingData) ? bookingData : []);
            try {
                const q = await apiFetch('/huddle/quota');
                if (q) setQuota(q);
            } catch (quotaErr) {
                console.warn("Huddle quota fetch error:", quotaErr);
            }
        } catch (e) {
            console.error("Failed to sync huddle data", e);
        } finally {
            setLoading(false);
            setRefreshingBookings(false);
        }
    };

    const allowedDurations = (() => {
        if (!quota || quota.plan === 'free') return [15, 30];
        if (quota.plan === 'pro') return [15, 30, 45, 60];
        return [15, 30, 60, 120];
    })();

    const isQuotaExhausted = Boolean(
        quota && !quota.is_unlimited && quota.monthly_limit !== null && quota.used_calls >= quota.monthly_limit
    );

    const handleRespondInvitation = async (bookingId: string, status: 'accepted' | 'rejected') => {
        setRespondingId(bookingId);
        try {
            const res = await apiFetch(`/huddle/${bookingId}/respond`, {
                method: 'POST',
                body: JSON.stringify({ status }),
            });
            if (status === 'accepted') {
                toast("success", "Invitation Accepted", `Huddle room ${res.meeting_code} is ready to join!`);
            } else {
                toast("info", "Invitation Declined", "The huddle invitation has been declined.");
            }
            loadHuddleData(true);
        } catch (err: any) {
            toast("error", "Action Failed", err.message || "Could not process invitation response.");
        } finally {
            setRespondingId(null);
        }
    };

    const handleConfirmLegacyBooking = async (bookingId: string, mins: number) => {
        setRespondingId(bookingId);
        try {
            const res = await apiFetch(`/huddle/${bookingId}/confirm`, {
                method: 'POST',
                body: JSON.stringify({ duration_minutes: mins || 30 }),
            });
            toast("success", "Room Ready", `Huddle room ${res.meeting_code} provisioned under your plan.`);
            loadHuddleData(true);
        } catch (err: any) {
            toast("error", "Could Not Open Room", err.message);
        } finally {
            setRespondingId(null);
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
        } catch {
            return isoStr;
        }
    };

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

    const handleSendInvitation = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedUser || !proposedTime) {
            toast("error", "Incomplete Invitation", "Select a peer and a proposed date/time.");
            return;
        }
        if (isQuotaExhausted) {
            toast("error", "Monthly Plan Limit Reached", "Upgrade your plan in Billing to send more Huddle invitations.");
            return;
        }

        setScheduling(true);
        try {
            await apiFetch('/huddle/request', {
                method: 'POST',
                body: JSON.stringify({
                    recipient_id: selectedUser.id,
                    proposed_time: new Date(proposedTime).toISOString(),
                    type: callType,
                    duration_minutes: duration,
                })
            });
            toast("success", "Invitation Sent", `Huddle invitation sent to ${selectedUser.name}. Once accepted, you can both join immediately.`);
            setSelectedUser(null);
            setProposedTime('');
            setSearchQuery('');
            setCallType('video');
            loadHuddleData(true);
        } catch (err: any) {
            toast("error", "Invitation Blocked", err.message || "Failed to send huddle invitation.");
        } finally {
            setScheduling(false);
        }
    };

    const borderLine = `1px solid ${T.border}`;
    const borderStrong = `1px solid ${T.borderStrong}`;

    return (
        <DashboardLayout>
            <ToastProvider />
            <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600;700&display=swap');`}</style>

            <div style={{ maxWidth: 1400, margin: "0 auto", padding: "28px 24px 80px" }}>

                {/* ── Page Header ── */}
                <div style={{ borderBottom: borderLine, paddingBottom: 20, marginBottom: 28 }}>
                    <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                        <div>
                            <p style={{ fontFamily: T.mono, fontSize: 9, color: T.gold, letterSpacing: "0.18em", textTransform: "uppercase", marginBottom: 6 }}>
                                FOUNDERHQ · HUDDLE
                            </p>
                            <h1 style={{ fontSize: 22, fontWeight: 600, color: T.text, margin: 0, letterSpacing: "-0.02em" }}>
                                Peer &amp; Mentor Huddle Calls
                            </h1>
                            <p style={{ fontFamily: T.mono, fontSize: 10.5, color: T.textMuted, margin: "6px 0 0" }}>
                                Send an invitation → Recipient accepts → Room opens automatically under your active FounderHQ plan.
                            </p>
                        </div>
                    </div>
                </div>

                {/* ── Plan & Monthly Allowance Status Banner ── */}
                <div style={{
                    marginBottom: 28,
                    padding: "16px 20px",
                    background: quota?.is_unlimited ? "rgba(16, 185, 129, 0.05)" : "rgba(245, 197, 99, 0.05)",
                    border: quota?.is_unlimited ? "1px solid rgba(16, 185, 129, 0.2)" : "1px solid rgba(245, 197, 99, 0.2)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 16
                }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                        <div style={{
                            width: 36, height: 36, borderRadius: "50%",
                            background: quota?.is_unlimited ? "rgba(16, 185, 129, 0.12)" : "rgba(245, 197, 99, 0.12)",
                            border: quota?.is_unlimited ? "1px solid rgba(16, 185, 129, 0.3)" : "1px solid rgba(245, 197, 99, 0.3)",
                            display: "flex", alignItems: "center", justifyContent: "center",
                            color: quota?.is_unlimited ? "#10b981" : "#f5c563"
                        }}>
                            <ShieldCheck size={18} />
                        </div>
                        <div>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                                <span style={{ fontFamily: T.mono, fontSize: 11, fontWeight: 700, color: quota?.is_unlimited ? "#10b981" : "#f5c563", textTransform: "uppercase" }}>
                                    {quota?.plan_name || 'Starter'} Plan Active
                                </span>
                                <span style={{
                                    fontFamily: T.mono, fontSize: 9, padding: "1px 6px", borderRadius: 3,
                                    background: quota?.is_unlimited ? "rgba(16, 185, 129, 0.2)" : "rgba(245, 197, 99, 0.2)",
                                    color: quota?.is_unlimited ? "#10b981" : "#f5c563", fontWeight: 700
                                }}>
                                    {quota?.is_unlimited ? "UNLIMITED HUDDLES" : `${quota?.remaining_calls ?? 3} OF ${quota?.monthly_limit ?? 3} CALLS REMAINING`}
                                </span>
                            </div>
                            <p style={{ fontFamily: T.mono, fontSize: 10, color: T.textMuted, margin: 0 }}>
                                {quota?.plan === 'scale'
                                    ? "Included in Startup Scale: Unlimited audio & video Huddles with no duration cap."
                                    : quota?.plan === 'pro'
                                    ? "Included in Founder Pro: Unlimited Huddle calls up to 60 minutes per session."
                                    : `Included in Starter: 3 monthly Huddle calls (up to 30m each). Used this month: ${quota?.used_calls ?? 0}/3.`}
                            </p>
                        </div>
                    </div>

                    {(!quota || quota.plan !== 'scale') && (
                        <button
                            onClick={() => router.push("/billing")}
                            style={{
                                padding: "7px 16px",
                                background: "rgba(245, 197, 99, 0.12)",
                                border: `1px solid ${T.gold}`,
                                color: T.gold,
                                fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                letterSpacing: "0.08em", textTransform: "uppercase",
                                cursor: "pointer", display: "flex", alignItems: "center", gap: 6
                            }}
                        >
                            {quota?.plan === 'pro' ? "Upgrade to Scale (No Cap)" : "Upgrade Plan (Unlimited)"}
                            <ChevronRight size={12} />
                        </button>
                    )}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "minmax(340px, 1.1fr) 1fr", gap: 24, alignItems: "start" }}>

                    {/* Left Column: Send Huddle Invitation */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                        <form
                            onSubmit={handleSendInvitation}
                            style={{
                                border: borderLine, padding: 20, backgroundColor: T.card,
                                display: "flex", flexDirection: "column", gap: 18
                            }}
                        >
                            <div>
                                <SectionLabel>1. Select Peer or Mentor</SectionLabel>
                                <div style={{ position: "relative", marginTop: 10 }}>
                                    <Search size={13} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: T.textDim, pointerEvents: "none" }} />
                                    <input
                                        type="text"
                                        placeholder="Search verified founders, investors, or mentors..."
                                        value={searchQuery}
                                        onChange={e => {
                                            setSearchQuery(e.target.value);
                                            if (selectedUser) setSelectedUser(null);
                                        }}
                                        style={{
                                            width: "100%", paddingLeft: 36, paddingRight: 14, paddingTop: 9, paddingBottom: 9,
                                            background: "transparent", border: borderStrong,
                                            fontFamily: T.mono, fontSize: 11, color: T.text, outline: "none"
                                        }}
                                    />
                                </div>

                                {selectedUser && (
                                    <div style={{
                                        marginTop: 10, padding: "10px 14px", display: "flex", alignItems: "center", justifyContent: "space-between",
                                        border: `1px solid ${T.goldBorder}`, backgroundColor: T.goldMuted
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

                                {!selectedUser && searchResults.length > 0 && (
                                    <div style={{ marginTop: 8, border: borderStrong, maxHeight: 160, overflowY: "auto", backgroundColor: "var(--surface-1)" }}>
                                        {searchResults.map(u => (
                                            <div
                                                key={u.id}
                                                onClick={() => {
                                                    setSelectedUser(u);
                                                    setSearchResults([]);
                                                    setSearchQuery(u.name);
                                                }}
                                                style={{
                                                    padding: "10px 14px", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center",
                                                    borderBottom: borderLine, color: T.textMuted
                                                }}
                                            >
                                                <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 500 }}>{u.name}</span>
                                                <span style={{
                                                    fontFamily: T.mono, fontSize: 8, fontWeight: 600, textTransform: "uppercase",
                                                    padding: "2px 6px", border: `1px solid ${T.goldBorder}`, color: T.gold, backgroundColor: T.goldMuted
                                                }}>{u.role}</span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Call Type */}
                            <div>
                                <SectionLabel>2. Call Mode (Included in Plan)</SectionLabel>
                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, padding: 4, border: borderStrong, marginTop: 10, backgroundColor: "var(--surface-1)" }}>
                                    <button
                                        type="button"
                                        onClick={() => setCallType('video')}
                                        style={{
                                            padding: "8px 12px", background: callType === 'video' ? T.goldMuted : 'transparent',
                                            color: callType === 'video' ? T.gold : T.textMuted,
                                            border: callType === 'video' ? `1px solid ${T.goldBorder}` : '1px solid transparent',
                                            fontFamily: T.mono, fontSize: 9.5, fontWeight: 600, textTransform: "uppercase",
                                            letterSpacing: "0.1em", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6
                                        }}
                                    >
                                        <Video size={12} /> Video Huddle
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setCallType('voice')}
                                        style={{
                                            padding: "8px 12px", background: callType === 'voice' ? T.goldMuted : 'transparent',
                                            color: callType === 'voice' ? T.gold : T.textMuted,
                                            border: callType === 'voice' ? `1px solid ${T.goldBorder}` : '1px solid transparent',
                                            fontFamily: T.mono, fontSize: 9.5, fontWeight: 600, textTransform: "uppercase",
                                            letterSpacing: "0.1em", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6
                                        }}
                                    >
                                        <Mic size={12} /> Voice Call
                                    </button>
                                </div>
                            </div>

                            {/* Duration based on Plan */}
                            <div>
                                <SectionLabel>3. Session Duration (Plan Cap)</SectionLabel>
                                <div style={{ display: "grid", gridTemplateColumns: `repeat(${allowedDurations.length}, 1fr)`, gap: 8, marginTop: 10 }}>
                                    {allowedDurations.map(mins => (
                                        <button
                                            key={mins}
                                            type="button"
                                            onClick={() => setDuration(mins)}
                                            style={{
                                                padding: "8px 0",
                                                border: duration === mins ? `1px solid ${T.gold}` : borderStrong,
                                                backgroundColor: duration === mins ? T.goldMuted : 'transparent',
                                                color: duration === mins ? T.gold : T.textMuted,
                                                fontFamily: T.mono, fontSize: 10, fontWeight: 600, cursor: "pointer"
                                            }}
                                        >
                                            {mins} min
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Proposed Date & Time */}
                            <div>
                                <SectionLabel>4. Proposed Date &amp; Time</SectionLabel>
                                <div style={{ marginTop: 10 }}>
                                    <input
                                        type="datetime-local"
                                        value={proposedTime}
                                        onChange={e => setProposedTime(e.target.value)}
                                        style={{
                                            width: "100%", padding: "9px 12px", background: "transparent", border: borderStrong,
                                            fontFamily: T.mono, fontSize: 11, color: T.text, outline: "none"
                                        }}
                                    />
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={scheduling || !selectedUser || !proposedTime || isQuotaExhausted}
                                style={{
                                    width: "100%", padding: "11px 22px", background: T.goldMuted,
                                    border: `1px solid ${T.goldBorder}`, color: T.gold,
                                    fontFamily: T.mono, fontSize: 10, fontWeight: 700,
                                    letterSpacing: "0.1em", textTransform: "uppercase",
                                    cursor: (scheduling || !selectedUser || !proposedTime || isQuotaExhausted) ? "not-allowed" : "pointer",
                                    opacity: (scheduling || !selectedUser || !proposedTime || isQuotaExhausted) ? 0.45 : 1,
                                    display: "flex", alignItems: "center", justifyContent: "center", gap: 8
                                }}
                            >
                                {scheduling ? (
                                    <>
                                        <RefreshCw size={12} className="animate-spin" />
                                        Sending Huddle Invitation...
                                    </>
                                ) : isQuotaExhausted ? (
                                    "Monthly Limit Reached — Upgrade Plan"
                                ) : (
                                    "Send Huddle Invitation"
                                )}
                            </button>

                            {mentors.length > 0 && (
                                <div style={{ paddingTop: 16, borderTop: borderLine, display: "flex", flexDirection: "column", gap: 10 }}>
                                    <SectionLabel>Suggested Ecosystem Mentors</SectionLabel>
                                    {mentors.slice(0, 2).map(m => (
                                        <div
                                            key={m.id}
                                            onClick={() => {
                                                setSelectedUser(m);
                                                setSearchQuery(m.name);
                                            }}
                                            style={{
                                                padding: 12, border: borderStrong, display: "flex", alignItems: "center", justifyContent: "space-between",
                                                cursor: "pointer"
                                            }}
                                        >
                                            <div style={{ minWidth: 0 }}>
                                                <span style={{ fontSize: 11.5, fontWeight: 600, color: T.text, display: "block" }}>{m.name}</span>
                                                <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textMuted, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.bio}</span>
                                            </div>
                                            <ChevronRight size={12} style={{ color: T.textDim }} />
                                        </div>
                                    ))}
                                </div>
                            )}
                        </form>
                    </div>

                    {/* Right Column: Invitations & Confirmed Calls */}
                    <div>
                        <div style={{ border: borderLine, padding: 20, backgroundColor: T.card, display: "flex", flexDirection: "column", gap: 18 }}>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: borderLine, paddingBottom: 14 }}>
                                <SectionLabel>Invitations &amp; Active Calls ({bookings.length})</SectionLabel>
                                <button
                                    onClick={() => {
                                        setRefreshingBookings(true);
                                        loadHuddleData(true);
                                    }}
                                    style={{
                                        padding: 6, display: "flex", alignItems: "center", justifyContent: "center",
                                        background: "transparent", border: borderStrong, cursor: "pointer"
                                    }}
                                    title="Refresh"
                                    disabled={refreshingBookings}
                                >
                                    <RefreshCw size={11} className={refreshingBookings ? "animate-spin" : ""} style={{ color: refreshingBookings ? T.gold : T.textDim }} />
                                </button>
                            </div>

                            <div style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: 540, overflowY: "auto", paddingRight: 4 }}>
                                {loading && bookings.length === 0 ? (
                                    <div style={{ textAlign: "center", padding: "48px 0", color: T.textDim, fontFamily: T.mono, fontSize: 10 }}>
                                        Loading Huddles...
                                    </div>
                                ) : bookings.length === 0 ? (
                                    <div style={{ textAlign: "center", padding: "64px 0", color: T.textDim }}>
                                        <Calendar size={20} style={{ margin: "0 auto 12px", opacity: 0.25 }} />
                                        <p style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 600, textTransform: "uppercase" }}>No Huddle invitations yet.</p>
                                        <p style={{ fontFamily: T.mono, fontSize: 9, marginTop: 4 }}>Send an invitation on the left to start a call.</p>
                                    </div>
                                ) : (
                                    bookings.map(bk => {
                                        const isOutgoing = bk.requester_id === currentUserId;
                                        const displayPartner = isOutgoing ? bk.recipient_name : bk.requester_name;
                                        const roleLabel = isOutgoing ? "Sent Invitation" : "Received Invitation";
                                        const isReady = (bk.status === "confirmed" || bk.status === "paid") && bk.meeting_link;

                                        return (
                                            <div key={bk.id} style={{ display: "flex", flexDirection: "column", gap: 12, padding: 14, border: borderStrong, background: "transparent" }}>
                                                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                                        <span style={{ fontSize: 12.5, fontWeight: 600, color: T.text }}>{displayPartner}</span>
                                                        <span style={{
                                                            fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase",
                                                            padding: "2px 6px",
                                                            border: isOutgoing ? `1px solid ${T.goldBorder}` : `1px solid rgba(16,185,129,0.3)`,
                                                            color: isOutgoing ? T.gold : T.up,
                                                            backgroundColor: isOutgoing ? T.goldMuted : T.upBg
                                                        }}>
                                                            {roleLabel}
                                                        </span>
                                                    </div>

                                                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 12px", fontFamily: T.mono, fontSize: 9.5, color: T.textMuted }}>
                                                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                                                            <Clock size={10} style={{ color: T.textDim }} />
                                                            {formatDateTime(bk.proposed_time)}
                                                        </span>
                                                        {bk.duration_minutes > 0 && (
                                                            <span>Duration: <strong style={{ color: T.text }}>{bk.duration_minutes}m</strong></span>
                                                        )}
                                                        <span style={{ color: T.gold, textTransform: "uppercase", fontSize: 8.5, fontWeight: 600 }}>
                                                            {bk.type === 'voice' ? 'Voice Call' : 'Video Call'}
                                                        </span>
                                                    </div>
                                                </div>

                                                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, borderTop: borderLine, paddingTop: 10 }}>
                                                    {bk.status === "proposed" && !isOutgoing && (
                                                        <>
                                                            <button
                                                                onClick={() => handleRespondInvitation(bk.id, 'rejected')}
                                                                disabled={respondingId === bk.id}
                                                                style={{
                                                                    padding: "6px 12px", background: T.dangerBg, border: `1px solid rgba(196,106,106,0.4)`, color: T.danger,
                                                                    fontFamily: T.mono, fontSize: 9, fontWeight: 700, textTransform: "uppercase",
                                                                    cursor: respondingId === bk.id ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: 5
                                                                }}
                                                            >
                                                                <Ban size={11} /> Decline
                                                            </button>
                                                            <button
                                                                onClick={() => handleRespondInvitation(bk.id, 'accepted')}
                                                                disabled={respondingId === bk.id}
                                                                style={{
                                                                    padding: "6px 14px", background: T.upBg, border: `1px solid rgba(91,175,133,0.45)`, color: T.up,
                                                                    fontFamily: T.mono, fontSize: 9, fontWeight: 700, textTransform: "uppercase",
                                                                    cursor: respondingId === bk.id ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: 5
                                                                }}
                                                            >
                                                                <Check size={11} /> {respondingId === bk.id ? "Opening Room..." : "Accept & Ready Call"}
                                                            </button>
                                                        </>
                                                    )}

                                                    {bk.status === "proposed" && isOutgoing && (
                                                        <span style={{
                                                            fontFamily: T.mono, fontSize: 8.5, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase",
                                                            padding: "3px 8px", border: `1px solid ${T.warn}40`, backgroundColor: T.warnBg, color: T.warn
                                                        }}>
                                                            Invitation Sent · Awaiting Acceptance
                                                        </span>
                                                    )}

                                                    {bk.status === "accepted" && (
                                                        <button
                                                            onClick={() => handleConfirmLegacyBooking(bk.id, bk.duration_minutes || 30)}
                                                            disabled={respondingId === bk.id}
                                                            style={{
                                                                width: "100%", padding: "7px 14px", background: T.upBg, border: `1px solid rgba(91,175,133,0.4)`, color: T.up,
                                                                fontFamily: T.mono, fontSize: 9, fontWeight: 700, textTransform: "uppercase", cursor: "pointer"
                                                            }}
                                                        >
                                                            {respondingId === bk.id ? "Provisioning..." : "Open Huddle Room Under Plan"}
                                                        </button>
                                                    )}

                                                    {isReady && (
                                                        <button
                                                            onClick={() => router.push(bk.meeting_link!)}
                                                            style={{
                                                                width: "100%", padding: "8px 14px", background: T.goldMuted, border: `1px solid ${T.goldBorder}`, color: T.gold,
                                                                fontFamily: T.mono, fontSize: 9.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em",
                                                                display: "flex", alignItems: "center", justifyContent: "center", gap: 6, cursor: "pointer"
                                                            }}
                                                        >
                                                            {bk.type === 'voice' ? <Mic size={12} /> : <Video size={12} />}
                                                            Join Huddle Call ({bk.meeting_code})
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
            </div>
        </DashboardLayout>
    );
}
