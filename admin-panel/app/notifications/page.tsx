"use client";
import React, { useEffect, useMemo, useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { NeonButton } from "@/components/ui/NeonButton";
import { apiFetch } from "@/lib/api";
import { toast } from "@/components/ui/Toast";
import { useAuth } from "@/hooks/useAuth";
import { Mail, RefreshCw, Send, Smartphone, Zap, CheckCircle2 } from "lucide-react";

const T = {
    gold: "#f5c563",
    goldDim: "#d4a84b",
    goldFaint: "rgba(245,197,99,0.08)",
    goldBorder: "rgba(245,197,99,0.28)",
    base: "#08080a",
    surface: "#0f0f12",
    border: "rgba(255,255,255,0.07)",
    text: "#f0ede6",
    textSub: "#a09b90",
    textFaint: "#6e6a62",
    emerald: "#4ade80",
    cyan: "#7de8e8",
    rose: "#f87171",
    amber: "#fbbf24",
};

type TargetMode = "specific_users" | "segment" | "event_campaign" | "event_fundraise_session" | "event_league_entry";

const EVENT_PRESETS = [
    {
        label: "Round Approved · Live",
        event_type: "funding_round",
        title: "Capital Round Now Open for Allocations",
        message: "The fundraising deal room has passed admin review and is now live. Sign the NDA to inspect financials and reserve your allocation window.",
        link: "/funding",
    },
    {
        label: "24h Closing Reminder",
        event_type: "funding_round",
        title: "Final Hours Before Round Window Closes",
        message: "This capital raise closes shortly. Finalize wire proofs or settle pending soft reservations before the deal timer expires.",
        link: "/funding",
    },
    {
        label: "Live Pitch Starting",
        event_type: "fundraise_session",
        title: "Founder Pitch Session Going Live",
        message: "A scheduled Venture Live Pitch is starting now. Join the broadcast room to evaluate terms and pledge commitments.",
        link: "/funding",
    },
    {
        label: "Support Arena Open",
        event_type: "startup_arena",
        title: "Verified Startup Listed in Support Arena",
        message: "A newly KYB-verified startup is now live in the Startup Support Arena. Inspect surety deliverables and allocate Support Credits.",
        link: "/market",
    },
    {
        label: "KYB / KYC Action Needed",
        event_type: "kyb_compliance",
        title: "Statutory Verification Review Update",
        message: "Please inspect your My Company statutory Vault documents or Investor KYC status to keep your account eligible.",
        link: "/company",
    },
];

export default function AdminNotificationsPage() {
    const { user } = useAuth();
    const [targets, setTargets] = useState<{
        users: any[];
        campaigns: any[];
        pitch_sessions: any[];
        league_entries: any[];
        firebase_ready: boolean;
    }>({ users: [], campaigns: [], pitch_sessions: [], league_entries: [], firebase_ready: false });
    const [history, setHistory] = useState<any[]>([]);
    const [workerStats, setWorkerStats] = useState<{ queued: number; delivered: number; failed: number }>({
        queued: 0,
        delivered: 0,
        failed: 0,
    });
    const [loading, setLoading] = useState(true);
    const [dispatching, setDispatching] = useState(false);

    // Form State
    const [targetMode, setTargetMode] = useState<TargetMode>("segment");
    const [segment, setSegment] = useState("all");
    const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
    const [userSearch, setUserSearch] = useState("");
    const [eventRefId, setEventRefId] = useState("");
    const [eventType, setEventType] = useState("funding_round");
    const [useFcm, setUseFcm] = useState(true);
    const [useEmail, setUseEmail] = useState(true);
    const [title, setTitle] = useState("");
    const [message, setMessage] = useState("");
    const [link, setLink] = useState("/funding");
    const [lastReceipt, setLastReceipt] = useState<any>(null);

    const loadAll = async () => {
        setLoading(true);
        try {
            const [tRes, hRes] = await Promise.all([
                apiFetch("/admin/notifications/targets"),
                apiFetch("/admin/notifications/history"),
            ]);
            if (tRes) setTargets(tRes);
            if (hRes) {
                setHistory(Array.isArray(hRes.history) ? hRes.history : []);
                if (hRes.worker_delivery_stats) setWorkerStats(hRes.worker_delivery_stats);
            }
        } catch (err: any) {
            toast("error", "Sync Failed", err.message || "Could not load notification targets.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (user && user.role === "admin") loadAll();
    }, [user]);

    const filteredUsers = useMemo(() => {
        const q = userSearch.trim().toLowerCase();
        if (!q) return targets.users;
        return targets.users.filter(
            (u) =>
                (u.name || "").toLowerCase().includes(q) ||
                (u.email || "").toLowerCase().includes(q) ||
                (u.company || "").toLowerCase().includes(q)
        );
    }, [targets.users, userSearch]);

    const segmentPreviewUsers = useMemo(() => {
        if (targetMode === "specific_users") {
            return targets.users.filter((u) => selectedUserIds.includes(u.id));
        }
        if (targetMode !== "segment") return [];
        return targets.users.filter((u) => {
            if (segment === "all") return true;
            if (segment === "founders") return u.role === "founder";
            if (segment === "investors") return u.role === "investor";
            if (segment === "kyc_verified") return u.kyc_verified;
            if (segment === "pro_subscribers") return u.is_pro;
            return false;
        });
    }, [targetMode, segment, selectedUserIds, targets.users]);

    const fcmReadyInScope = segmentPreviewUsers.filter((u) => u.has_fcm_token).length;

    const toggleUser = (id: string) => {
        setSelectedUserIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    };

    const handleDispatch = async (e: React.FormEvent) => {
        e.preventDefault();
        const channels: ("fcm" | "email")[] = [];
        if (useFcm) channels.push("fcm");
        if (useEmail) channels.push("email");

        if (channels.length === 0) {
            toast("error", "Select Channel", "Choose at least one channel (FCM Push or Email).");
            return;
        }
        if (!title.trim() || !message.trim()) {
            toast("error", "Missing Content", "Notification title and message body are required.");
            return;
        }
        if (targetMode === "specific_users" && selectedUserIds.length === 0) {
            toast("error", "No Recipients", "Select at least one user.");
            return;
        }
        if (targetMode.startsWith("event_") && !eventRefId) {
            toast("error", "Select Event", "Choose the target event record for fan-out.");
            return;
        }

        setDispatching(true);
        try {
            const res = await apiFetch("/admin/notifications/dispatch", {
                method: "POST",
                body: JSON.stringify({
                    title: title.trim(),
                    message: message.trim(),
                    event_type: eventType,
                    target_mode: targetMode,
                    user_ids: targetMode === "specific_users" ? selectedUserIds : [],
                    segment: targetMode === "segment" ? segment : null,
                    event_ref_id: targetMode.startsWith("event_") ? eventRefId : null,
                    channels,
                    link: link.trim() || null,
                }),
            });
            setLastReceipt(res);
            toast(
                "success",
                "Batch Dispatched",
                `Sent to ${res.audience_count} users (FCM: ${res.fcm_sent}, Email queued: ${res.email_queued}, SMTP fallback: ${res.email_smtp_fallback}).`
            );
            await loadAll();
        } catch (err: any) {
            toast("error", "Dispatch Failed", err.message || "Could not dispatch notifications.");
        } finally {
            setDispatching(false);
        }
    };

    const activeEventList =
        targetMode === "event_campaign"
            ? targets.campaigns
            : targetMode === "event_fundraise_session"
            ? targets.pitch_sessions
            : targetMode === "event_league_entry"
            ? targets.league_entries
            : [];

    const inputStyle: React.CSSProperties = {
        width: "100%",
        background: T.base,
        border: `1px solid ${T.border}`,
        padding: "10px 12px",
        fontSize: 12,
        color: T.text,
        outline: "none",
    };

    return (
        <AdminLayout>
            <div style={{ maxWidth: 1200, margin: "0 auto", display: "flex", flexDirection: "column", gap: 28 }}>

                {/* Page Header */}
                <div style={{ borderBottom: `1px solid ${T.border}`, paddingBottom: 20, display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 14 }}>
                    <div>
                        <div style={{ fontFamily: "monospace", fontSize: 10, color: T.goldDim, letterSpacing: "0.14em", textTransform: "uppercase", marginBottom: 6 }}>
                            FounderHQ · Notification Orchestrator
                        </div>
                        <h1 style={{ fontFamily: "Georgia, serif", fontSize: 28, fontWeight: 700, color: T.text, margin: 0 }}>
                            Broadcasts &amp; Event Fan-Out
                        </h1>
                        <p style={{ fontFamily: "monospace", fontSize: 10, color: T.textSub, marginTop: 8, letterSpacing: "0.06em" }}>
                            Targeted or batch fan-out over Firebase FCM Push &amp; RabbitMQ notification-service Email
                        </p>
                    </div>
                    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                        <span style={{ fontFamily: "monospace", fontSize: 10, padding: "5px 10px", background: T.surface, border: `1px solid ${T.border}`, color: targets.firebase_ready ? T.emerald : T.amber }}>
                            FCM: {targets.firebase_ready ? "READY" : "KEY MISSING"}
                        </span>
                        <span style={{ fontFamily: "monospace", fontSize: 10, padding: "5px 10px", background: T.surface, border: `1px solid ${T.border}`, color: T.cyan }}>
                            Worker Logs · Delivered {workerStats.delivered} · Queued {workerStats.queued} · Failed {workerStats.failed}
                        </span>
                        <NeonButton size="sm" variant="secondary" onClick={loadAll} className="text-xs">
                            <RefreshCw size={12} /> Sync
                        </NeonButton>
                    </div>
                </div>

                {/* Composer + Event Preset & Preview */}
                <form onSubmit={handleDispatch} style={{ display: "grid", gridTemplateColumns: "1.45fr 1fr", gap: 24 }}>
                    <GlassCard glow="none" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: `1px solid ${T.border}`, paddingBottom: 10 }}>
                            <span style={{ fontFamily: "monospace", fontSize: 11, fontWeight: 700, color: T.gold, textTransform: "uppercase", letterSpacing: "0.1em" }}>
                                § Compose Event Dispatch
                            </span>
                            <span style={{ fontFamily: "monospace", fontSize: 10, color: T.textSub }}>
                                Batch Fan-Out Enabled
                            </span>
                        </div>

                        {/* Presets */}
                        <div>
                            <div style={{ fontFamily: "monospace", fontSize: 9, color: T.textFaint, textTransform: "uppercase", marginBottom: 8 }}>
                                Quick Event Templates
                            </div>
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                {EVENT_PRESETS.map((p) => (
                                    <button
                                        key={p.label}
                                        type="button"
                                        onClick={() => {
                                            setEventType(p.event_type);
                                            setTitle(p.title);
                                            setMessage(p.message);
                                            setLink(p.link);
                                        }}
                                        style={{
                                            padding: "5px 10px",
                                            fontFamily: "monospace",
                                            fontSize: 10,
                                            background: T.goldFaint,
                                            border: `1px solid ${T.goldBorder}`,
                                            color: T.gold,
                                            cursor: "pointer",
                                        }}
                                    >
                                        <Zap size={10} style={{ display: "inline", marginRight: 4 }} />
                                        {p.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Event Type & Target Link */}
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                            <div>
                                <label style={{ display: "block", fontFamily: "monospace", fontSize: 9, color: T.textFaint, textTransform: "uppercase", marginBottom: 6 }}>
                                    Event Category
                                </label>
                                <select value={eventType} onChange={(e) => setEventType(e.target.value)} style={{ ...inputStyle, fontFamily: "monospace" }}>
                                    <option value="funding_round">Capital Round Event</option>
                                    <option value="fundraise_session">Live Pitch Session</option>
                                    <option value="startup_arena">Startup Support Arena</option>
                                    <option value="kyb_compliance">KYB / KYC Compliance</option>
                                    <option value="huddle">Huddle Consultation</option>
                                    <option value="system_announcement">Platform Announcement</option>
                                    <option value="general">General Notice</option>
                                </select>
                            </div>
                            <div>
                                <label style={{ display: "block", fontFamily: "monospace", fontSize: 9, color: T.textFaint, textTransform: "uppercase", marginBottom: 6 }}>
                                    Deep Link Path
                                </label>
                                <input
                                    value={link}
                                    onChange={(e) => setLink(e.target.value)}
                                    placeholder="/funding or /market"
                                    style={{ ...inputStyle, fontFamily: "monospace" }}
                                />
                            </div>
                        </div>

                        {/* Title & Message */}
                        <div>
                            <label style={{ display: "block", fontFamily: "monospace", fontSize: 9, color: T.textFaint, textTransform: "uppercase", marginBottom: 6 }}>
                                Notification / Email Subject
                            </label>
                            <input
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="e.g. Series Seed Round Approved & Live for Reservations"
                                style={inputStyle}
                            />
                        </div>

                        <div>
                            <label style={{ display: "block", fontFamily: "monospace", fontSize: 9, color: T.textFaint, textTransform: "uppercase", marginBottom: 6 }}>
                                Message Body
                            </label>
                            <textarea
                                rows={4}
                                value={message}
                                onChange={(e) => setMessage(e.target.value)}
                                placeholder="Write concise operational details, deadlines, or action instructions…"
                                style={{ ...inputStyle, resize: "vertical", lineHeight: 1.5 }}
                            />
                        </div>

                        {/* Delivery Channels */}
                        <div>
                            <div style={{ fontFamily: "monospace", fontSize: 9, color: T.textFaint, textTransform: "uppercase", marginBottom: 8 }}>
                                Delivery Channels (Admin Choice)
                            </div>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                                <label style={{
                                    padding: "12px", background: useFcm ? "rgba(74,222,128,0.08)" : T.base,
                                    border: `1px solid ${useFcm ? "rgba(74,222,128,0.35)" : T.border}`,
                                    display: "flex", alignItems: "center", gap: 10, cursor: "pointer",
                                }}>
                                    <input type="checkbox" checked={useFcm} onChange={(e) => setUseFcm(e.target.checked)} style={{ accentColor: T.emerald }} />
                                    <div>
                                        <div style={{ fontSize: 12, fontWeight: 700, color: T.text, display: "flex", alignItems: "center", gap: 5 }}>
                                            <Smartphone size={13} color={T.emerald} /> FCM Push + In-App
                                        </div>
                                        <div style={{ fontSize: 10, fontFamily: "monospace", color: T.textFaint }}>Mobile push bar + inbox</div>
                                    </div>
                                </label>

                                <label style={{
                                    padding: "12px", background: useEmail ? "rgba(125,232,232,0.08)" : T.base,
                                    border: `1px solid ${useEmail ? "rgba(125,232,232,0.35)" : T.border}`,
                                    display: "flex", alignItems: "center", gap: 10, cursor: "pointer",
                                }}>
                                    <input type="checkbox" checked={useEmail} onChange={(e) => setUseEmail(e.target.checked)} style={{ accentColor: T.cyan }} />
                                    <div>
                                        <div style={{ fontSize: 12, fontWeight: 700, color: T.text, display: "flex", alignItems: "center", gap: 5 }}>
                                            <Mail size={13} color={T.cyan} /> Email Fan-Out
                                        </div>
                                        <div style={{ fontSize: 10, fontFamily: "monospace", color: T.textFaint }}>RabbitMQ notification-service</div>
                                    </div>
                                </label>
                            </div>
                        </div>

                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 8, borderTop: `1px solid ${T.border}` }}>
                            <span style={{ fontFamily: "monospace", fontSize: 10, color: T.textSub }}>
                                {targetMode.startsWith("event_")
                                    ? "Resolves all linked founders, watchers, NDA signers & backers automatically"
                                    : `${segmentPreviewUsers.length} recipients (${fcmReadyInScope} FCM tokens registered)`}
                            </span>
                            <NeonButton type="submit" loading={dispatching} className="text-xs">
                                <Send size={13} /> {dispatching ? "Dispatching Batch..." : "Send Notification Batch"}
                            </NeonButton>
                        </div>
                    </GlassCard>

                    {/* Right Column: Target Selector */}
                    <GlassCard glow="none" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                        <div style={{ fontFamily: "monospace", fontSize: 11, fontWeight: 700, color: T.gold, textTransform: "uppercase", letterSpacing: "0.1em", borderBottom: `1px solid ${T.border}`, paddingBottom: 10 }}>
                            § Audience &amp; Fan-Out Scope
                        </div>

                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {[
                                { mode: "segment" as TargetMode, label: "Role / Plan Segment Fan-Out" },
                                { mode: "specific_users" as TargetMode, label: "Specific User(s)" },
                                { mode: "event_campaign" as TargetMode, label: "Capital Round Stakeholders" },
                                { mode: "event_fundraise_session" as TargetMode, label: "Live Pitch Watchers & Investors" },
                                { mode: "event_league_entry" as TargetMode, label: "Startup Arena Entry & Backers" },
                            ].map((opt) => (
                                <button
                                    key={opt.mode}
                                    type="button"
                                    onClick={() => {
                                        setTargetMode(opt.mode);
                                        setEventRefId("");
                                    }}
                                    style={{
                                        textAlign: "left",
                                        padding: "9px 12px",
                                        fontFamily: "monospace",
                                        fontSize: 11,
                                        cursor: "pointer",
                                        background: targetMode === opt.mode ? T.goldFaint : T.base,
                                        border: `1px solid ${targetMode === opt.mode ? T.gold : T.border}`,
                                        color: targetMode === opt.mode ? T.gold : T.textSub,
                                        fontWeight: targetMode === opt.mode ? 700 : 400,
                                    }}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>

                        {targetMode === "segment" && (
                            <div>
                                <label style={{ display: "block", fontFamily: "monospace", fontSize: 9, color: T.textFaint, textTransform: "uppercase", marginBottom: 6 }}>
                                    Choose Audience Segment
                                </label>
                                <select value={segment} onChange={(e) => setSegment(e.target.value)} style={{ ...inputStyle, fontFamily: "monospace" }}>
                                    <option value="all">All Registered Users ({targets.users.length})</option>
                                    <option value="founders">Founders Only</option>
                                    <option value="investors">Investors Only</option>
                                    <option value="kyc_verified">KYC-Verified Accounts</option>
                                    <option value="pro_subscribers">Pro &amp; Scale Subscribers</option>
                                </select>
                            </div>
                        )}

                        {targetMode.startsWith("event_") && (
                            <div>
                                <label style={{ display: "block", fontFamily: "monospace", fontSize: 9, color: T.textFaint, textTransform: "uppercase", marginBottom: 6 }}>
                                    Select Target Event
                                </label>
                                <select value={eventRefId} onChange={(e) => setEventRefId(e.target.value)} style={{ ...inputStyle, fontFamily: "monospace" }}>
                                    <option value="">— Choose Event Record —</option>
                                    {activeEventList.map((ev: any) => (
                                        <option key={ev.id} value={ev.id}>
                                            {ev.label}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}

                        {targetMode === "specific_users" && (
                            <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
                                <input
                                    value={userSearch}
                                    onChange={(e) => setUserSearch(e.target.value)}
                                    placeholder="Filter users by name or email…"
                                    style={inputStyle}
                                />
                                <div style={{ maxHeight: 240, overflowY: "auto", border: `1px solid ${T.border}`, background: T.base }}>
                                    {filteredUsers.map((u) => {
                                        const checked = selectedUserIds.includes(u.id);
                                        return (
                                            <label
                                                key={u.id}
                                                style={{
                                                    display: "flex",
                                                    justifyContent: "space-between",
                                                    alignItems: "center",
                                                    padding: "8px 10px",
                                                    borderBottom: `1px solid ${T.border}`,
                                                    cursor: "pointer",
                                                    background: checked ? T.goldFaint : "transparent",
                                                }}
                                            >
                                                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                                                    <input type="checkbox" checked={checked} onChange={() => toggleUser(u.id)} style={{ accentColor: T.gold }} />
                                                    <div style={{ minWidth: 0 }}>
                                                        <div style={{ fontSize: 12, color: T.text, fontWeight: 600 }}>{u.name}</div>
                                                        <div style={{ fontSize: 10, fontFamily: "monospace", color: T.textFaint }}>{u.email} · {u.role}</div>
                                                    </div>
                                                </div>
                                                {u.has_fcm_token && (
                                                    <span style={{ fontSize: 8, fontFamily: "monospace", color: T.emerald, border: "1px solid rgba(74,222,128,0.3)", padding: "1px 5px" }}>
                                                        FCM
                                                    </span>
                                                )}
                                            </label>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {lastReceipt && (
                            <div style={{ padding: 12, background: "rgba(74,222,128,0.08)", border: "1px solid rgba(74,222,128,0.3)" }}>
                                <div style={{ fontFamily: "monospace", fontSize: 10, fontWeight: 700, color: T.emerald, display: "flex", alignItems: "center", gap: 6 }}>
                                    <CheckCircle2 size={12} /> LAST BATCH DISPATCHED
                                </div>
                                <div style={{ fontFamily: "monospace", fontSize: 10, color: T.text, marginTop: 6 }}>
                                    Audience: {lastReceipt.audience_count} · FCM sent: {lastReceipt.fcm_sent} · No FCM token: {lastReceipt.fcm_no_token}
                                </div>
                                <div style={{ fontFamily: "monospace", fontSize: 10, color: T.cyan, marginTop: 2 }}>
                                    RabbitMQ Queued: {lastReceipt.email_queued} · SMTP Fallback: {lastReceipt.email_smtp_fallback} · Failed: {lastReceipt.failed_count}
                                </div>
                            </div>
                        )}
                    </GlassCard>
                </form>

                {/* Batch Dispatch Audit Ledger */}
                <div>
                    <h2 style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: T.textSub, marginBottom: 14, fontFamily: "monospace" }}>
                        Batch Notification Dispatch Ledger ({history.length})
                    </h2>
                    <GlassCard style={{ padding: 0 }}>
                        <div style={{ overflowX: "auto" }}>
                            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
                                <thead>
                                    <tr style={{ borderBottom: `1px solid ${T.border}`, background: "rgba(255,255,255,0.01)" }}>
                                        <th style={{ padding: "13px 16px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase" }}>Time</th>
                                        <th style={{ padding: "13px 16px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase" }}>Event &amp; Title</th>
                                        <th style={{ padding: "13px 16px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase" }}>Audience</th>
                                        <th style={{ padding: "13px 16px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase" }}>Channels</th>
                                        <th style={{ padding: "13px 16px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase" }}>FCM / Email Stats</th>
                                        <th style={{ padding: "13px 16px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase" }}>Operator</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {loading ? (
                                        <tr>
                                            <td colSpan={6} style={{ padding: 30, textAlign: "center", fontFamily: "monospace", fontSize: 11, color: T.textFaint }}>
                                                Loading broadcast ledger…
                                            </td>
                                        </tr>
                                    ) : history.length === 0 ? (
                                        <tr>
                                            <td colSpan={6} style={{ padding: 30, textAlign: "center", fontFamily: "monospace", fontSize: 11, color: T.textFaint }}>
                                                No batch dispatches sent yet.
                                            </td>
                                        </tr>
                                    ) : (
                                        history.map((h) => (
                                            <tr key={h.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                                                <td style={{ padding: "12px 16px", fontFamily: "monospace", fontSize: 10, color: T.textSub, whiteSpace: "nowrap" }}>
                                                    {new Date(h.created_at).toLocaleString("en-IN")}
                                                </td>
                                                <td style={{ padding: "12px 16px" }}>
                                                    <div style={{ fontSize: 12, fontWeight: 700, color: T.text }}>{h.title}</div>
                                                    <div style={{ fontFamily: "monospace", fontSize: 9, color: T.goldDim, textTransform: "uppercase" }}>{h.event_type}</div>
                                                </td>
                                                <td style={{ padding: "12px 16px", fontFamily: "monospace", fontSize: 11, color: T.text }}>
                                                    {h.target_label} ({h.audience_count})
                                                </td>
                                                <td style={{ padding: "12px 16px", fontFamily: "monospace", fontSize: 10, color: T.cyan }}>
                                                    {(h.channels || []).join(" + ").toUpperCase()}
                                                </td>
                                                <td style={{ padding: "12px 16px", fontFamily: "monospace", fontSize: 10, color: T.emerald }}>
                                                    FCM {h.fcm_sent}/{h.audience_count} · Email {h.email_queued + h.email_smtp_fallback}
                                                </td>
                                                <td style={{ padding: "12px 16px", fontSize: 11, color: T.textSub }}>
                                                    {h.dispatched_by_name}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </GlassCard>
                </div>

            </div>
        </AdminLayout>
    );
}
