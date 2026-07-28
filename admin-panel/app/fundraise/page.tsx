"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { NeonButton } from "@/components/ui/NeonButton";
import {
    CalendarDays,
    Play,
    StopCircle,
    Building2,
    Sliders,
    Check,
    X,
    Info,
} from "lucide-react";
import { toast } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

// ─── Design tokens ────────────────────────────────────────────────────────────
const T = {
    gold:        "#f5c563",
    goldDim:     "#d4a84b",
    goldFaint:   "rgba(245,197,99,0.08)",
    goldBorder:  "rgba(245,197,99,0.18)",
    base:        "#08080a",
    surface:     "#0f0f12",
    surfaceUp:   "#161619",
    border:      "rgba(255,255,255,0.07)",
    borderHard:  "rgba(255,255,255,0.12)",
    text:        "#f0ede6",
    textSub:     "#a09b90",
    textFaint:   "#58554f",
    cyan:        "#7de8e8",
    violet:      "#b48aff",
    emerald:     "#4ade80",
    rose:        "#f87171",
    amber:       "#fbbf24",
} as const;

const pill = (color: string, bg: string, border: string) => ({
    background: bg,
    color,
    border: `1px solid ${border}`,
    padding: "2px 8px",
    fontSize: 9,
    fontWeight: 900,
    letterSpacing: "0.12em",
    textTransform: "uppercase" as const,
    fontFamily: "monospace",
});

const STATUS_STYLES: Record<string, React.CSSProperties> = {
    pending_review: pill(T.amber, "rgba(251,191,36,0.08)", "rgba(251,191,36,0.25)"),
    slot_paid:      pill(T.emerald, "rgba(74,222,128,0.08)", "rgba(74,222,128,0.25)"),
    scheduled:      pill(T.violet, "rgba(180,138,255,0.08)", "rgba(180,138,255,0.25)"),
    live:           pill(T.rose, "rgba(248,113,113,0.08)", "rgba(248,113,113,0.25)"),
    completed:      pill(T.emerald, "rgba(74,222,128,0.08)", "rgba(74,222,128,0.25)"),
    default:        pill(T.textSub, "rgba(160,155,144,0.08)", "rgba(160,155,144,0.2)"),
};

const inputStyle: React.CSSProperties = {
    width: "100%",
    background: T.base,
    border: `1px solid ${T.border}`,
    borderTop: `1px solid ${T.borderHard}`,
    height: 40,
    padding: "0 14px",
    fontSize: 12,
    color: T.text,
    fontFamily: "monospace",
    outline: "none",
};

// ─── Field row in compliance detail ──────────────────────────────────────────
function DetailRow({ label, value, mono = false, link = false }: {
    label: string; value: string; mono?: boolean; link?: boolean;
}) {
    return (
        <div style={{
            display: "grid", gridTemplateColumns: "130px 1fr",
            gap: 16, padding: "10px 0",
            borderBottom: `1px solid ${T.border}`,
            alignItems: "start",
        }}>
            <span style={{ fontSize: 10, fontFamily: "monospace", color: T.textFaint, letterSpacing: "0.08em", textTransform: "uppercase", paddingTop: 1 }}>
                {label}
            </span>
            {link ? (
                <a href={value} target="_blank" rel="noreferrer"
                   style={{ fontSize: 11, color: T.cyan, fontFamily: "monospace", wordBreak: "break-all", textDecoration: "underline" }}>
                    {value}
                </a>
            ) : (
                <span style={{ fontSize: 12, color: T.text, fontFamily: mono ? "monospace" : "Georgia, serif", lineHeight: 1.5 }}>
                    {value}
                </span>
            )}
        </div>
    );
}

// ─── Section header ───────────────────────────────────────────────────────────
function SectionHeader({ icon, label, accent }: { icon: React.ReactNode; label: string; accent: string }) {
    return (
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
            <div style={{ color: accent }}>{icon}</div>
            <span style={{ fontSize: 10, fontFamily: "monospace", fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: T.textSub }}>
                {label}
            </span>
            <div style={{ flex: 1, height: 1, background: T.border, marginLeft: 8 }} />
        </div>
    );
}

// ─── Application card ─────────────────────────────────────────────────────────
function AppCard({ app, onReview, onSchedule }: { app: any; onReview: () => void; onSchedule: () => void }) {
    const statusStyle = STATUS_STYLES[app.status] || STATUS_STYLES.default;
    return (
        <div style={{
            background: T.surface,
            border: `1px solid ${T.border}`,
            borderLeft: `3px solid ${T.goldDim}`,
            padding: "16px 18px",
            display: "flex", flexDirection: "column", gap: 12,
        }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                    <div style={{ fontFamily: "Georgia, serif", fontSize: 14, fontWeight: 700, color: T.text, letterSpacing: "0.01em" }}>
                        {app.company_name}
                    </div>
                    <div style={{ fontFamily: "monospace", fontSize: 9, color: T.textFaint, marginTop: 4, letterSpacing: "0.1em", textTransform: "uppercase" }}>
                        {app.sector} · {app.round_type?.replace(/_/g, " ")} Round
                    </div>
                </div>
                <span style={statusStyle}>{app.status.replace(/_/g, " ")}</span>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ display: "flex", gap: 20 }}>
                    <div>
                        <div style={{ fontSize: 9, fontFamily: "monospace", color: T.textFaint, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 2 }}>
                            Hard Cap
                        </div>
                        <div style={{ fontSize: 13, fontFamily: "monospace", color: T.gold, fontWeight: 700 }}>
                            ₹{app.funding_goal_hard_cap.toLocaleString()}
                        </div>
                    </div>
                    <div>
                        <div style={{ fontSize: 9, fontFamily: "monospace", color: T.textFaint, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 2 }}>
                            KYB Status
                        </div>
                        <div style={{ fontSize: 13, fontFamily: "monospace", color: T.emerald, fontWeight: 700 }}>
                            {app.kyb_status || "Pending"}
                        </div>
                    </div>
                </div>

                <div style={{ display: "flex", gap: 8 }}>
                    {app.status === "slot_paid" ? (
                        <NeonButton size="sm" onClick={onSchedule} className="flex items-center gap-1 text-xs">
                            <CalendarDays size={13} /> Schedule Slot
                        </NeonButton>
                    ) : (
                        <NeonButton size="sm" variant="secondary" onClick={onReview} className="text-xs">
                            Review
                        </NeonButton>
                    )}
                </div>
            </div>
        </div>
    );
}

// ─── Session card ─────────────────────────────────────────────────────────────
function SessionCard({ sess, onGoLive, onClose }: { sess: any; onGoLive: () => void; onClose: () => void }) {
    const statusStyle = STATUS_STYLES[sess.status] || STATUS_STYLES.default;
    const pledged = sess.total_pledged || 0;
    const cap = sess.funding_goal_hard_cap || 1;
    const pct = Math.min(100, Math.round((pledged / cap) * 100));
    const isLive = sess.status === "live";

    return (
        <div style={{
            background: T.surface,
            border: `1px solid ${isLive ? "rgba(248,113,113,0.3)" : T.border}`,
            borderLeft: `3px solid ${isLive ? T.rose : T.textFaint}`,
            padding: "16px 18px",
            display: "flex", flexDirection: "column", gap: 12,
        }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                    <div style={{ fontFamily: "Georgia, serif", fontSize: 14, fontWeight: 700, color: T.text }}>
                        {sess.company_name}
                    </div>
                    <div style={{ fontFamily: "monospace", fontSize: 9, color: T.textFaint, marginTop: 4, letterSpacing: "0.1em", textTransform: "uppercase" }}>
                        {new Date(sess.scheduled_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                        {" · "}{new Date(sess.scheduled_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })} UTC
                    </div>
                </div>
                <span style={statusStyle}>{sess.status}</span>
            </div>

            {/* Funding progress bar */}
            <div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                    <span style={{ fontSize: 9, fontFamily: "monospace", color: T.textFaint, textTransform: "uppercase", letterSpacing: "0.08em" }}>Pledged</span>
                    <span style={{ fontSize: 9, fontFamily: "monospace", color: T.textFaint }}>
                        ₹{pledged.toLocaleString()} / ₹{cap.toLocaleString()} ({pct}%)
                    </span>
                </div>
                <div style={{ height: 3, background: T.border, width: "100%" }}>
                    <div style={{ height: 3, width: `${pct}%`, background: isLive ? T.rose : T.goldDim, transition: "width 0.4s" }} />
                </div>
            </div>

            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                {sess.status === "scheduled" && (
                    <NeonButton size="sm" onClick={onGoLive} className="flex items-center gap-1 text-xs">
                        <Play size={12} /> Go Live
                    </NeonButton>
                )}
                {sess.status === "live" && (
                    <NeonButton size="sm" variant="danger" onClick={onClose} className="flex items-center gap-1 text-xs">
                        <StopCircle size={12} /> End Session
                    </NeonButton>
                )}
                <a href={`/funding/${sess.id || sess._id}`} target="_blank" rel="noreferrer">
                    <NeonButton size="sm" variant="secondary" className="text-xs">Live Room →</NeonButton>
                </a>
            </div>
        </div>
    );
}

export default function FundraiseAdminPage() {
    const { user } = useAuth();
    const [applications, setApplications] = useState<any[]>([]);
    const [sessions, setSessions] = useState<any[]>([]);
    const [loadingApps, setLoadingApps] = useState(true);
    const [loadingSessions, setLoadingSessions] = useState(true);

    const [selectedApp, setSelectedApp] = useState<any>(null);
    const [note, setNote] = useState("");
    const [rejectionReason, setRejectionReason] = useState("");
    const [infoRequestMessage, setInfoRequestMessage] = useState("");
    const [actionLoading, setActionLoading] = useState(false);

    const [showScheduleModal, setShowScheduleModal] = useState<any>(null);
    const [scheduledDate, setScheduledDate] = useState("");
    const [scheduledTime, setScheduledTime] = useState("");
    const [customDuration, setCustomDuration] = useState("");

    const fetchData = async () => {
        setLoadingApps(true);
        setLoadingSessions(true);
        try {
            const apps = await apiFetch("/fundraise/admin/applications");
            setApplications(apps);
            setLoadingApps(false);
            const sess = await apiFetch("/fundraise/sessions/all");
            setSessions(sess);
            setLoadingSessions(false);
        } catch (err: any) {
            toast("error", "Load Error", err.message);
        }
    };

    useEffect(() => {
        if (user && user.role === "admin") fetchData();
    }, [user]);

    const handleReviewAction = async (appId: string, action: "approve" | "reject" | "request_info") => {
        setActionLoading(true);
        try {
            const body: any = { action, note };
            if (action === "reject") body.rejection_reason = rejectionReason;
            if (action === "request_info") body.info_request_message = infoRequestMessage;
            await apiFetch(`/fundraise/admin/applications/${appId}/review`, {
                method: "POST", body: JSON.stringify(body),
            });
            toast("success", "Review Saved", `Application ${action.replace("_", " ")}`);
            setSelectedApp(null);
            setNote(""); setRejectionReason(""); setInfoRequestMessage("");
            fetchData();
        } catch (err: any) {
            toast("error", "Action Failed", err.message);
        } finally {
            setActionLoading(false);
        }
    };

    const handleScheduleSubmit = async () => {
        if (!scheduledDate || !scheduledTime) {
            toast("error", "Missing Fields", "Date and time are required.");
            return;
        }
        const scheduledAt = new Date(`${scheduledDate}T${scheduledTime}:00Z`).toISOString();
        setActionLoading(true);
        try {
            const body: any = { scheduled_at: scheduledAt };
            if (customDuration) body.duration_minutes = parseInt(customDuration);
            await apiFetch(`/fundraise/admin/applications/${showScheduleModal.id || showScheduleModal._id}/schedule`, {
                method: "POST", body: JSON.stringify(body),
            });
            toast("success", "Session Scheduled", "Pitch slot confirmed.");
            setShowScheduleModal(null);
            setScheduledDate(""); setScheduledTime(""); setCustomDuration("");
            fetchData();
        } catch (err: any) {
            toast("error", "Scheduling Failed", err.message);
        } finally {
            setActionLoading(false);
        }
    };

    const handleGoLive = async (sessionId: string) => {
        try {
            await apiFetch(`/fundraise/sessions/${sessionId}/go-live`, { method: "POST" });
            toast("success", "Session Live", "Status pushed to LIVE.");
            fetchData();
        } catch (err: any) {
            toast("error", "Go Live Failed", err.message);
        }
    };

    const handleCloseSession = async (sessionId: string) => {
        try {
            await apiFetch(`/fundraise/sessions/${sessionId}/close`, { method: "POST" });
            toast("success", "Session Closed", "Round completed and pledges processed.");
            fetchData();
        } catch (err: any) {
            toast("error", "Close Failed", err.message);
        }
    };

    // ── Overlay backdrop
    const backdrop: React.CSSProperties = {
        position: "fixed", inset: 0, zIndex: 50,
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: 24,
        background: "rgba(0,0,0,0.82)",
        backdropFilter: "blur(6px)",
    };

    const modalShell: React.CSSProperties = {
        background: T.surface,
        border: `1px solid ${T.borderHard}`,
        borderTop: `2px solid ${T.goldDim}`,
        padding: "32px 28px",
        position: "relative",
        width: "100%",
        maxHeight: "90vh",
        overflowY: "auto",
    };

    const fieldLabel: React.CSSProperties = {
        display: "block", fontSize: 9,
        fontFamily: "monospace",
        color: T.textFaint, letterSpacing: "0.1em",
        textTransform: "uppercase", marginBottom: 6,
    };

    return (
        <AdminLayout>
            <div style={{ maxWidth: 1200, margin: "0 auto", display: "flex", flexDirection: "column", gap: 36 }}>

                {/* ── Page Header ─────────────────────────────────────────── */}
                <div style={{ borderBottom: `1px solid ${T.border}`, paddingBottom: 20 }}>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 14, marginBottom: 6 }}>
                        <span style={{ fontFamily: "monospace", fontSize: 10, color: T.goldDim, letterSpacing: "0.16em", textTransform: "uppercase" }}>
                            FounderHQ · Admin
                        </span>
                        <div style={{ flex: 1, height: 1, background: T.goldBorder }} />
                    </div>
                    <h1 style={{ fontFamily: "Georgia, serif", fontSize: 28, fontWeight: 700, color: T.text, letterSpacing: "-0.02em", lineHeight: 1.2, margin: 0 }}>
                        Control Centre
                    </h1>
                    <p style={{ fontFamily: "monospace", fontSize: 10, color: T.textFaint, marginTop: 8, letterSpacing: "0.06em" }}>
                        Compliance review · Session scheduling · Live overrides
                    </p>
                </div>

                {/* ── Two-column grid ──────────────────────────────────────── */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 32 }}>

                    {/* Left: Applications */}
                    <div>
                        <SectionHeader icon={<Building2 size={14} />} label="Applications Queue" accent={T.violet} />

                        {loadingApps ? (
                            <div style={{ fontFamily: "monospace", fontSize: 11, color: T.textFaint, padding: "40px 0", textAlign: "center", letterSpacing: "0.06em" }}>
                                Fetching applications…
                            </div>
                        ) : applications.length === 0 ? (
                            <div style={{ background: T.surface, border: `1px solid ${T.border}`, padding: "32px 0", textAlign: "center" }}>
                                <span style={{ fontFamily: "monospace", fontSize: 11, color: T.textFaint }}>
                                    Queue is empty.
                                </span>
                            </div>
                        ) : (
                            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                {applications.map((app) => (
                                    <AppCard
                                        key={app.id || app._id}
                                        app={app}
                                        onReview={() => setSelectedApp(app)}
                                        onSchedule={() => setShowScheduleModal(app)}
                                    />
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Right: Sessions */}
                    <div>
                        <SectionHeader icon={<Sliders size={14} />} label="Session Controls" accent={T.cyan} />

                        {loadingSessions ? (
                            <div style={{ fontFamily: "monospace", fontSize: 11, color: T.textFaint, padding: "40px 0", textAlign: "center", letterSpacing: "0.06em" }}>
                                Fetching sessions…
                            </div>
                        ) : sessions.length === 0 ? (
                            <div style={{ background: T.surface, border: `1px solid ${T.border}`, padding: "32px 0", textAlign: "center" }}>
                                <span style={{ fontFamily: "monospace", fontSize: 11, color: T.textFaint }}>
                                    No sessions on record.
                                </span>
                            </div>
                        ) : (
                            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                {sessions.map((sess) => (
                                    <SessionCard
                                        key={sess.id || sess._id}
                                        sess={sess}
                                        onGoLive={() => handleGoLive(sess.id || sess._id)}
                                        onClose={() => handleCloseSession(sess.id || sess._id)}
                                    />
                                ))}
                            </div>
                        )}
                    </div>

                </div>
            </div>

            {/* ── Compliance Review Modal ─────────────────────────────────── */}
            {selectedApp && (
                <div style={backdrop}>
                    <div style={{ ...modalShell, maxWidth: 640 }}>
                        <button
                            onClick={() => setSelectedApp(null)}
                            style={{ position: "absolute", top: 16, right: 16, background: "none", border: "none", color: T.textFaint, cursor: "pointer", padding: 4 }}
                        >
                            <X size={16} />
                        </button>

                        {/* Modal header */}
                        <div style={{ marginBottom: 24, paddingBottom: 16, borderBottom: `1px solid ${T.border}` }}>
                            <div style={{ fontFamily: "monospace", fontSize: 9, color: T.goldDim, letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: 6 }}>
                                Compliance Review
                            </div>
                            <div style={{ fontFamily: "Georgia, serif", fontSize: 18, fontWeight: 700, color: T.text }}>
                                {selectedApp.company_name}
                            </div>
                        </div>

                        {/* Application details */}
                        <div style={{ marginBottom: 24 }}>
                            <DetailRow label="Description" value={selectedApp.company_description} />
                            <DetailRow label="Soft Cap" value={`₹${selectedApp.funding_goal_soft_cap?.toLocaleString()}`} mono />
                            <DetailRow label="Hard Cap" value={`₹${selectedApp.funding_goal_hard_cap?.toLocaleString()}`} mono />
                            <DetailRow label="Round Type" value={selectedApp.round_type?.replace(/_/g, " ")} />
                            <DetailRow label="Pitch Deck" value={selectedApp.pitch_deck_url} link />
                        </div>

                        {/* Inputs */}
                        <div style={{ display: "flex", flexDirection: "column", gap: 16, marginBottom: 24 }}>
                            <div>
                                <label style={fieldLabel}>Decision Note (internal)</label>
                                <input
                                    type="text" value={note}
                                    onChange={(e) => setNote(e.target.value)}
                                    placeholder="Internal reviewer note…"
                                    style={inputStyle}
                                />
                            </div>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                                <div>
                                    <label style={fieldLabel}>Rejection Reason</label>
                                    <input
                                        type="text" value={rejectionReason}
                                        onChange={(e) => setRejectionReason(e.target.value)}
                                        placeholder="Sent to founder…"
                                        style={inputStyle}
                                    />
                                </div>
                                <div>
                                    <label style={fieldLabel}>Info Request Message</label>
                                    <input
                                        type="text" value={infoRequestMessage}
                                        onChange={(e) => setInfoRequestMessage(e.target.value)}
                                        placeholder="Sent to founder…"
                                        style={inputStyle}
                                    />
                                </div>
                            </div>
                        </div>

                        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", paddingTop: 16, borderTop: `1px solid ${T.border}` }}>
                            <NeonButton size="sm" variant="danger" loading={actionLoading}
                                onClick={() => handleReviewAction(selectedApp.id || selectedApp._id, "reject")}
                                className="text-xs">
                                <X size={13} /> Reject
                            </NeonButton>
                            <NeonButton size="sm" variant="secondary" loading={actionLoading}
                                onClick={() => handleReviewAction(selectedApp.id || selectedApp._id, "request_info")}
                                className="text-xs">
                                <Info size={13} /> Request Info
                            </NeonButton>
                            <NeonButton size="sm" loading={actionLoading}
                                onClick={() => handleReviewAction(selectedApp.id || selectedApp._id, "approve")}
                                className="text-xs">
                                <Check size={13} /> Approve
                            </NeonButton>
                        </div>
                    </div>
                </div>
            )}

            {/* ── Schedule Modal ──────────────────────────────────────────── */}
            {showScheduleModal && (
                <div style={backdrop}>
                    <div style={{ ...modalShell, maxWidth: 440 }}>
                        <button
                            onClick={() => setShowScheduleModal(null)}
                            style={{ position: "absolute", top: 16, right: 16, background: "none", border: "none", color: T.textFaint, cursor: "pointer", padding: 4 }}
                        >
                            <X size={16} />
                        </button>

                        <div style={{ marginBottom: 24, paddingBottom: 16, borderBottom: `1px solid ${T.border}` }}>
                            <div style={{ fontFamily: "monospace", fontSize: 9, color: T.goldDim, letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: 6 }}>
                                Scheduling
                            </div>
                            <div style={{ fontFamily: "Georgia, serif", fontSize: 18, fontWeight: 700, color: T.text }}>
                                {showScheduleModal.company_name}
                            </div>
                        </div>

                        <div style={{ display: "flex", flexDirection: "column", gap: 16, marginBottom: 28 }}>
                            <div>
                                <label style={fieldLabel}>Date</label>
                                <input type="date" value={scheduledDate}
                                    onChange={(e) => setScheduledDate(e.target.value)}
                                    style={inputStyle} />
                            </div>
                            <div>
                                <label style={fieldLabel}>Time (UTC)</label>
                                <input type="time" value={scheduledTime}
                                    onChange={(e) => setScheduledTime(e.target.value)}
                                    style={inputStyle} />
                            </div>
                            <div>
                                <label style={fieldLabel}>Duration Override (minutes)</label>
                                <input type="number" value={customDuration}
                                    onChange={(e) => setCustomDuration(e.target.value)}
                                    placeholder={`Default: ${showScheduleModal.requested_duration_minutes} min`}
                                    style={inputStyle} />
                            </div>
                        </div>

                        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", paddingTop: 16, borderTop: `1px solid ${T.border}` }}>
                            <NeonButton variant="secondary" onClick={() => setShowScheduleModal(null)}
                                disabled={actionLoading} className="text-xs">
                                Cancel
                            </NeonButton>
                            <NeonButton loading={actionLoading} onClick={handleScheduleSubmit} className="text-xs">
                                Confirm Schedule
                            </NeonButton>
                        </div>
                    </div>
                </div>
            )}

        </AdminLayout>
    );
}
