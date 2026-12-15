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
    Award,
    ShieldCheck,
    FileText,
    RefreshCw,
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
    submitted:      pill(T.amber, "rgba(251,191,36,0.08)", "rgba(251,191,36,0.25)"),
    eligible:       pill(T.emerald, "rgba(74,222,128,0.08)", "rgba(74,222,128,0.25)"),
    verified:       pill(T.emerald, "rgba(74,222,128,0.08)", "rgba(74,222,128,0.25)"),
    rejected:       pill(T.rose, "rgba(248,113,113,0.08)", "rgba(248,113,113,0.25)"),
    slot_paid:      pill(T.emerald, "rgba(74,222,128,0.08)", "rgba(74,222,128,0.25)"),
    scheduled:      pill(T.violet, "rgba(180,138,255,0.08)", "rgba(180,138,255,0.25)"),
    live:           pill(T.rose, "rgba(248,113,113,0.08)", "rgba(248,113,113,0.25)"),
    completed:      pill(T.emerald, "rgba(74,222,128,0.08)", "rgba(74,222,128,0.25)"),
    default:        pill(T.textSub, "rgba(160,155,144,0.08)", "rgba(160,155,144,0.2)"),
};

const GATE_LABELS: Record<string, string> = {
    incorporated_company: "Incorporated",
    kyb_passed: "KYB Verified",
    founder_kyc_passed: "Founder KYC",
    declarations_accepted: "Declarations",
    profile_complete: "Profile Complete",
};

const DOC_LABELS: Record<string, string> = {
    incorporation_certificate: "Incorporation Cert",
    funding_proof: "Capital Proof",
    revenue_statement: "Revenue Statement",
    traction_proof: "Traction Proof",
    signed_declaration: "Signed Declaration",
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
    const [activeSection, setActiveSection] = useState<"arena" | "pitches">("arena");
    const [applications, setApplications] = useState<any[]>([]);
    const [sessions, setSessions] = useState<any[]>([]);
    const [arenaEntries, setArenaEntries] = useState<any[]>([]);
    const [loadingApps, setLoadingApps] = useState(true);
    const [loadingSessions, setLoadingSessions] = useState(true);
    const [loadingArena, setLoadingArena] = useState(true);
    const [arenaError, setArenaError] = useState<string | null>(null);

    const [selectedApp, setSelectedApp] = useState<any>(null);
    const [selectedArenaEntry, setSelectedArenaEntry] = useState<any>(null);
    const [docRejectReasons, setDocRejectReasons] = useState<Record<string, string>>({});
    const [arenaBusy, setArenaBusy] = useState<string | null>(null);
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
        setLoadingArena(true);
        try {
            const [appsRes, sessRes, arenaRes] = await Promise.allSettled([
                apiFetch("/fundraise/admin/applications"),
                apiFetch("/fundraise/sessions/all"),
                apiFetch("/admin/league/entries"),
            ]);
            if (appsRes.status === "fulfilled") setApplications(Array.isArray(appsRes.value) ? appsRes.value : []);
            setLoadingApps(false);
            if (sessRes.status === "fulfilled") setSessions(Array.isArray(sessRes.value) ? sessRes.value : []);
            setLoadingSessions(false);
            if (arenaRes.status === "fulfilled") {
                setArenaError(null);
                const list = Array.isArray(arenaRes.value) ? arenaRes.value : [];
                setArenaEntries(list);
                if (selectedArenaEntry) {
                    const updated = list.find((item: any) => item.id === selectedArenaEntry.id);
                    if (updated) setSelectedArenaEntry(updated);
                }
            } else {
                const reasonMsg =
                    (arenaRes.reason as any)?.message ||
                    "Unable to reach Startup League service (/admin/league/entries).";
                setArenaError(reasonMsg);
                setArenaEntries([]);
                toast("error", "Arena Queue Error", reasonMsg);
            }
            setLoadingArena(false);
        } catch (err: any) {
            toast("error", "Load Error", err.message);
            setLoadingApps(false);
            setLoadingSessions(false);
            setLoadingArena(false);
        }
    };

    const handleArenaDocReview = async (docId: string, decision: "verified" | "rejected") => {
        setArenaBusy(docId);
        try {
            await apiFetch(`/admin/league/documents/${docId}/review`, {
                method: "POST",
                body: JSON.stringify({
                    status: decision,
                    rejection_reason: decision === "rejected" ? (docRejectReasons[docId] || "Verification criteria unmet") : null,
                }),
            });
            toast("success", "Document Updated", `Document marked ${decision}.`);
            await fetchData();
        } catch (err: any) {
            toast("error", "Review Error", err.message);
        } finally {
            setArenaBusy(null);
        }
    };

    const handleArenaApproveEntry = async (entry: any, verifyAllDocs: boolean) => {
        setArenaBusy(entry.id);
        try {
            if (verifyAllDocs && Array.isArray(entry.documents)) {
                for (const doc of entry.documents) {
                    if (doc.status !== "verified") {
                        await apiFetch(`/admin/league/documents/${doc.id}/review`, {
                            method: "POST",
                            body: JSON.stringify({ status: "verified" }),
                        });
                    }
                }
            }
            await apiFetch(`/admin/league/entries/${entry.id}/verify-metrics`, {
                method: "POST",
                body: JSON.stringify({
                    incorporated: Boolean((entry.incorporation_number || "").trim()) || undefined,
                    kyb_passed: true,
                    founder_kyc_passed: true,
                    pitch_verified: true,
                }),
            });
            toast("success", "Arena Verification Updated", `${entry.company_name} KYB/KYC & docs evaluated.`);
            await fetchData();
        } catch (err: any) {
            toast("error", "Approval Error", err.message);
        } finally {
            setArenaBusy(null);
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
                <div style={{ borderBottom: `1px solid ${T.border}`, paddingBottom: 20, display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 16 }}>
                    <div>
                        <div style={{ display: "flex", alignItems: "baseline", gap: 14, marginBottom: 6 }}>
                            <span style={{ fontFamily: "monospace", fontSize: 10, color: T.goldDim, letterSpacing: "0.16em", textTransform: "uppercase" }}>
                                FounderHQ · Admin
                            </span>
                            <div style={{ width: 64, height: 1, background: T.goldBorder }} />
                        </div>
                        <h1 style={{ fontFamily: "Georgia, serif", fontSize: 28, fontWeight: 700, color: T.text, letterSpacing: "-0.02em", lineHeight: 1.2, margin: 0 }}>
                            Pitch Slots &amp; Support Arena
                        </h1>
                        <p style={{ fontFamily: "monospace", fontSize: 10, color: T.textFaint, marginTop: 8, letterSpacing: "0.06em" }}>
                            Startup Arena listing approvals · Pitch compliance · Live session overrides
                        </p>
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                        <button
                            type="button"
                            onClick={() => setActiveSection("arena")}
                            style={{
                                padding: "8px 14px",
                                background: activeSection === "arena" ? T.goldFaint : T.surface,
                                border: `1px solid ${activeSection === "arena" ? T.gold : T.border}`,
                                color: activeSection === "arena" ? T.gold : T.textSub,
                                fontFamily: "monospace",
                                fontSize: 10,
                                fontWeight: 700,
                                letterSpacing: "0.08em",
                                textTransform: "uppercase",
                                cursor: "pointer",
                            }}
                        >
                            Arena Listings ({arenaEntries.length} · {arenaEntries.filter((e) => e.status !== "eligible" && e.status !== "withdrawn").length} Pending)
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveSection("pitches")}
                            style={{
                                padding: "8px 14px",
                                background: activeSection === "pitches" ? T.goldFaint : T.surface,
                                border: `1px solid ${activeSection === "pitches" ? T.gold : T.border}`,
                                color: activeSection === "pitches" ? T.gold : T.textSub,
                                fontFamily: "monospace",
                                fontSize: 10,
                                fontWeight: 700,
                                letterSpacing: "0.08em",
                                textTransform: "uppercase",
                                cursor: "pointer",
                            }}
                        >
                            Pitch Slots ({applications.length})
                        </button>
                        <NeonButton size="sm" variant="secondary" onClick={fetchData} className="text-xs">
                            <RefreshCw size={12} /> Refresh
                        </NeonButton>
                    </div>
                </div>

                {activeSection === "arena" ? (
                    <div>
                        <SectionHeader icon={<Award size={14} />} label="Startup Arena Approval Queue" accent={T.gold} />
                        {loadingArena ? (
                            <div style={{ fontFamily: "monospace", fontSize: 11, color: T.textFaint, padding: "40px 0", textAlign: "center" }}>
                                Loading Arena submissions…
                            </div>
                        ) : arenaError ? (
                            <div style={{ background: "rgba(248,113,113,0.08)", border: `1px solid rgba(248,113,113,0.35)`, padding: "24px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
                                <div>
                                    <div style={{ fontFamily: "monospace", fontSize: 11, fontWeight: 700, color: T.rose, marginBottom: 4 }}>
                                        Failed to load Startup League approval queue
                                    </div>
                                    <div style={{ fontFamily: "monospace", fontSize: 11, color: T.textSub }}>
                                        {arenaError}
                                    </div>
                                </div>
                                <NeonButton size="sm" variant="secondary" onClick={fetchData} className="text-xs">
                                    <RefreshCw size={12} /> Retry
                                </NeonButton>
                            </div>
                        ) : arenaEntries.length === 0 ? (
                            <div style={{ background: T.surface, border: `1px solid ${T.border}`, padding: "40px 0", textAlign: "center" }}>
                                <span style={{ fontFamily: "monospace", fontSize: 11, color: T.textFaint }}>
                                    No Startup Arena submissions found yet.
                                </span>
                            </div>
                        ) : (
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))", gap: 16 }}>
                                {arenaEntries.map((entry) => {
                                    const gates = entry.eligibility_gates || {};
                                    const docs = Array.isArray(entry.documents) ? entry.documents : [];
                                    const verifiedDocs = docs.filter((d: any) => d.status === "verified").length;
                                    const st = STATUS_STYLES[entry.status] || STATUS_STYLES.default;
                                    return (
                                        <div
                                            key={entry.id}
                                            style={{
                                                background: T.surface,
                                                border: `1px solid ${T.border}`,
                                                borderLeft: `3px solid ${entry.status === "eligible" ? T.emerald : T.amber}`,
                                                padding: "18px",
                                                display: "flex",
                                                flexDirection: "column",
                                                gap: 12,
                                            }}
                                        >
                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                                                <div>
                                                    <div style={{ fontFamily: "Georgia, serif", fontSize: 15, fontWeight: 700, color: T.text }}>
                                                        {entry.company_name}
                                                    </div>
                                                    <div style={{ fontFamily: "monospace", fontSize: 9, color: T.textFaint, marginTop: 4, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                                                        {entry.sector} · Founder: {entry.founder_name || "N/A"} · CIN: {entry.incorporation_number || "Missing"}
                                                    </div>
                                                </div>
                                                <span style={st}>{entry.status}</span>
                                            </div>

                                            <div style={{ fontSize: 12, color: T.textSub, lineHeight: 1.5 }}>
                                                {entry.support_seek_summary || entry.profile_summary || "No support summary provided."}
                                            </div>

                                            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                                {Object.entries(GATE_LABELS).map(([k, lbl]) => {
                                                    const ok = Boolean(gates[k]);
                                                    return (
                                                        <span
                                                            key={k}
                                                            style={{
                                                                padding: "2px 7px",
                                                                fontSize: 9,
                                                                fontFamily: "monospace",
                                                                border: `1px solid ${ok ? "rgba(74,222,128,0.3)" : T.border}`,
                                                                color: ok ? T.emerald : T.textFaint,
                                                                background: ok ? "rgba(74,222,128,0.07)" : T.base,
                                                            }}
                                                        >
                                                            {ok ? "✓" : "○"} {lbl}
                                                        </span>
                                                    );
                                                })}
                                            </div>

                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 10, borderTop: `1px solid ${T.border}` }}>
                                                <span style={{ fontFamily: "monospace", fontSize: 10, color: T.textSub }}>
                                                    {verifiedDocs}/{docs.length} docs verified · {entry.support_goal_credits || 1000} Credits goal
                                                </span>
                                                <div style={{ display: "flex", gap: 8 }}>
                                                    <NeonButton size="sm" variant="secondary" onClick={() => setSelectedArenaEntry(entry)} className="text-xs">
                                                        Review ({docs.length})
                                                    </NeonButton>
                                                    {entry.status !== "eligible" && (
                                                        <NeonButton
                                                            size="sm"
                                                            loading={arenaBusy === entry.id}
                                                            onClick={() => handleArenaApproveEntry(entry, true)}
                                                            className="text-xs"
                                                        >
                                                            <Check size={12} /> Approve
                                                        </NeonButton>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                ) : (
                /* ── Two-column grid ──────────────────────────────────────── */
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
                )}
            </div>

            {/* ── Arena Entry Review Modal ─────────────────────────────────── */}
            {selectedArenaEntry && (
                <div style={backdrop}>
                    <div style={{ ...modalShell, maxWidth: 680 }}>
                        <button
                            onClick={() => setSelectedArenaEntry(null)}
                            style={{ position: "absolute", top: 16, right: 16, background: "none", border: "none", color: T.textFaint, cursor: "pointer", padding: 4 }}
                        >
                            <X size={16} />
                        </button>
                        <div style={{ marginBottom: 18, paddingBottom: 14, borderBottom: `1px solid ${T.border}` }}>
                            <div style={{ fontFamily: "monospace", fontSize: 9, color: T.goldDim, letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: 4 }}>
                                Startup Arena Verification
                            </div>
                            <div style={{ fontFamily: "Georgia, serif", fontSize: 20, fontWeight: 700, color: T.text }}>
                                {selectedArenaEntry.company_name}
                            </div>
                        </div>

                        <div style={{ marginBottom: 18 }}>
                            <DetailRow label="Founder" value={selectedArenaEntry.founder_name || "N/A"} />
                            <DetailRow label="CIN / Reg #" value={`${selectedArenaEntry.incorporation_number || "None"} (Incorporated: ${selectedArenaEntry.incorporated ? "Yes" : "No"})`} mono />
                            <DetailRow label="Support Goal" value={`${selectedArenaEntry.support_goal_credits || 1000} Credits`} mono />
                            <DetailRow label="Support Seek" value={selectedArenaEntry.support_seek_summary || selectedArenaEntry.profile_summary || "N/A"} />
                            <DetailRow label="Surety Pledge" value={selectedArenaEntry.surety_pledge || "None"} />
                        </div>

                        <div style={{ fontFamily: "monospace", fontSize: 10, color: T.gold, textTransform: "uppercase", marginBottom: 10 }}>
                            Verification Documents ({(selectedArenaEntry.documents || []).length})
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 20 }}>
                            {(selectedArenaEntry.documents || []).length === 0 ? (
                                <div style={{ padding: 14, background: T.base, border: `1px solid ${T.border}`, fontFamily: "monospace", fontSize: 11, color: T.textFaint }}>
                                    No verification documents attached by founder yet.
                                </div>
                            ) : (
                                (selectedArenaEntry.documents || []).map((doc: any) => (
                                    <div key={doc.id} style={{ padding: 12, background: T.base, border: `1px solid ${T.border}`, display: "flex", flexDirection: "column", gap: 8 }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                                <FileText size={13} color={T.cyan} />
                                                <span style={{ fontSize: 12, fontWeight: 700, color: T.text }}>
                                                    {DOC_LABELS[doc.type] || doc.type}
                                                </span>
                                                <span style={{ fontFamily: "monospace", fontSize: 10, color: T.textFaint }}>
                                                    ({doc.original_filename})
                                                </span>
                                            </div>
                                            <span style={STATUS_STYLES[doc.status] || STATUS_STYLES.default}>{doc.status}</span>
                                        </div>
                                        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                                            <input
                                                type="text"
                                                value={docRejectReasons[doc.id] || ""}
                                                onChange={(e) => setDocRejectReasons((prev) => ({ ...prev, [doc.id]: e.target.value }))}
                                                placeholder="Rejection reason if rejecting…"
                                                style={{ ...inputStyle, height: 32, flex: 1 }}
                                            />
                                            <NeonButton
                                                size="sm"
                                                variant="danger"
                                                loading={arenaBusy === doc.id}
                                                onClick={() => handleArenaDocReview(doc.id, "rejected")}
                                                className="text-xs"
                                            >
                                                <X size={12} /> Reject
                                            </NeonButton>
                                            <NeonButton
                                                size="sm"
                                                loading={arenaBusy === doc.id}
                                                onClick={() => handleArenaDocReview(doc.id, "verified")}
                                                className="text-xs"
                                            >
                                                <Check size={12} /> Verify
                                            </NeonButton>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>

                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 14, borderTop: `1px solid ${T.border}` }}>
                            <span style={{ fontFamily: "monospace", fontSize: 10, color: T.textSub }}>
                                Passes KYB + Founder KYC + verifies all pending docs
                            </span>
                            <NeonButton
                                size="sm"
                                loading={arenaBusy === selectedArenaEntry.id}
                                onClick={() => handleArenaApproveEntry(selectedArenaEntry, true)}
                                className="text-xs"
                            >
                                <ShieldCheck size={13} /> Approve &amp; Publish to Arena
                            </NeonButton>
                        </div>
                    </div>
                </div>
            )}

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
