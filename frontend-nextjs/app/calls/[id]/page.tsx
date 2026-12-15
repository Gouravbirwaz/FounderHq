"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { ToastProvider, toast } from "@/components/ui/Toast";
import {
    ArrowLeft, Activity, Save, Loader2, ExternalLink,
    Sparkles, Mail, CheckSquare, Copy, Wifi, WifiOff,
    ShieldCheck, MessageSquare, Cpu, AlertCircle
} from "lucide-react";
import { useRouter, useParams } from "next/navigation";
import { apiFetch, API_URL } from "@/lib/api";

interface CallResult {
    id: string;
    lead_name: string;
    lead_phone: string;
    lead_email?: string;
    lead_company?: string;
    call_status: "queued" | "in-progress" | "completed" | "failed";
    agent_stage?: string;
    execution_mode?: string;
    agent_persona?: string;
    voice_profile?: string;
    pre_call_brief?: {
        opening_hook?: string;
        value_prop?: string;
        predicted_objections?: Array<{ objection: string; rebuttal: string }>;
        qualification_questions?: string[];
        target_cta?: string;
    };
    interest_score?: number;
    interest_level?: string;
    bant_scores?: Record<string, { score?: number; status?: string; evidence?: string }>;
    sentiment_score?: number;
    sentiment_label?: string;
    duration_seconds?: number;
    meeting_scheduled?: boolean;
    meeting_link?: string;
    summary_bullets?: string[];
    objections?: string[];
    next_steps?: string[];
    follow_up_email?: { subject?: string; body?: string };
    recording_url?: string;
    transcript?: string;
    notes?: string;
    converted_task_id?: string;
    created_at?: string;
}

const T = {
    gold:         "var(--accent-violet, #FFFFFF)",
    goldMuted:    "var(--accent-soft, rgba(59,130,246,0.14))",
    goldBorder:   "var(--accent-border, rgba(59,130,246,0.34))",
    up:           "#10b981",
    upBg:         "rgba(16, 185, 129, 0.08)",
    cyan:         "#06b6d4",
    cyanBg:       "rgba(6, 182, 212, 0.08)",
    danger:       "#ef4444",
    dangerBg:     "rgba(239, 68, 68, 0.08)",
    purple:       "#a855f7",
    text:         "var(--text-primary, #FFFFFF)",
    textMuted:    "var(--text-secondary, #A1A1AA)",
    textDim:      "var(--text-tertiary, #71717A)",
    border:       "var(--border-subtle, rgba(255,255,255,0.07))",
    borderStrong: "var(--border-default, rgba(255,255,255,0.13))",
    surface:      "var(--surface-1, #0C0C0E)",
    card:         "var(--card-bg, #0C0C0E)",
    mono:         "'DM Mono', monospace",
};

const STAGES = [
    { key: "strategizing", label: "1. Pre-Call Strategist" },
    { key: "dialing", label: "2. Dialer & Voice Link" },
    { key: "conversing", label: "3. Autonomous Dialogue" },
    { key: "analyzing", label: "4. BANT & Intent Analyst" },
    { key: "completed", label: "5. Follow-Up Ready" },
];

function SectionLabel({ children }: { children: React.ReactNode }) {
    return (
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 2, height: 10, background: T.gold, display: "inline-block", flexShrink: 0 }} />
            <span style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.14em", color: T.textMuted, textTransform: "uppercase" }}>
                {children}
            </span>
        </div>
    );
}

function parseTranscript(text?: string) {
    if (!text) return [];
    return text.split("\n").map(line => {
        const idx = line.indexOf(":");
        if (idx !== -1) {
            const speaker = line.slice(0, idx).trim();
            const content = line.slice(idx + 1).trim();
            const isAgent = /agent|caller|assistant|ai/i.test(speaker);
            return { speakerName: speaker, text: content, isAgent };
        }
        return { speakerName: "Participant", text: line.trim(), isAgent: false };
    }).filter(m => m.text.length > 0);
}

export default function CallDetailPage() {
    const router = useRouter();
    const params = useParams<{ id: string }>();
    const id = params?.id;

    const [call, setCall] = useState<CallResult | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState("");
    const [sseConnected, setSseConnected] = useState(false);
    const [notes, setNotes] = useState("");
    const [isSavingNotes, setIsSavingNotes] = useState(false);
    const [generatingBrief, setGeneratingBrief] = useState(false);
    const [creatingTask, setCreatingTask] = useState(false);
    const esRef = useRef<EventSource | null>(null);

    const fetchDetails = useCallback(async (silent = false) => {
        if (!id) return;
        if (!silent) setIsLoading(true);
        try {
            const data = await apiFetch(`/prospects/leads/call-results/${id}`);
            setCall(data);
            if (!silent) setNotes(data.notes || "");
        } catch (err: any) {
            if (!silent) setErrorMsg(err.message || "Failed to load call session.");
        } finally {
            if (!silent) setIsLoading(false);
        }
    }, [id]);

    useEffect(() => {
        fetchDetails(false);
    }, [fetchDetails]);

    useEffect(() => {
        if (!id) return;
        const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") : null;
        const url = `${API_URL}/prospects/leads/call-results/${id}/stream${token ? `?token=${encodeURIComponent(token)}` : ""}`;
        const es = new EventSource(url);
        esRef.current = es;

        es.onopen = () => setSseConnected(true);
        es.onmessage = (evt) => {
            try {
                const data: CallResult = JSON.parse(evt.data);
                if (data.id) setCall(data);
                if (data.call_status === "completed" || data.call_status === "failed") {
                    es.close();
                    setSseConnected(false);
                }
            } catch { /* ignore */ }
        };
        es.onerror = () => {
            setSseConnected(false);
            es.close();
        };

        return () => { es.close(); };
    }, [id]);

    useEffect(() => {
        if (sseConnected || !call || (call.call_status !== "queued" && call.call_status !== "in-progress")) return;
        const iv = setInterval(() => fetchDetails(true), 2500);
        return () => clearInterval(iv);
    }, [sseConnected, call, fetchDetails]);

    const handleSaveNotes = async () => {
        if (!id) return;
        setIsSavingNotes(true);
        try {
            await apiFetch(`/prospects/leads/call-results/${id}/notes`, {
                method: "PUT",
                body: JSON.stringify({ notes }),
            });
            toast("success", "Notes Saved", "Session annotations updated.");
        } catch (err: any) {
            toast("error", "Save Failed", err.message);
        } finally {
            setIsSavingNotes(false);
        }
    };

    const handleRegenerateBrief = async () => {
        if (!id) return;
        setGeneratingBrief(true);
        try {
            const res = await apiFetch(`/prospects/leads/call-results/${id}/generate-brief`, { method: "POST" });
            setCall(prev => prev ? { ...prev, pre_call_brief: res.pre_call_brief } : prev);
            toast("success", "Pre-Call Brief Ready", "Strategist agent generated tactical playbook.");
        } catch (err: any) {
            toast("error", "Brief Failed", err.message);
        } finally {
            setGeneratingBrief(false);
        }
    };

    const handleCreateTask = async () => {
        if (!id) return;
        setCreatingTask(true);
        try {
            const res = await apiFetch(`/prospects/leads/call-results/${id}/create-followup-task`, { method: "POST" });
            setCall(prev => prev ? { ...prev, converted_task_id: res.task_id } : prev);
            toast("success", "Workspace Task Created", res.title);
        } catch (err: any) {
            toast("error", "Task Creation Failed", err.message);
        } finally {
            setCreatingTask(false);
        }
    };

    const copyFollowUp = () => {
        if (!call?.follow_up_email) return;
        const txt = `Subject: ${call.follow_up_email.subject}\n\n${call.follow_up_email.body}`;
        navigator.clipboard.writeText(txt);
        toast("success", "Copied", "Follow-up email copied to clipboard.");
    };

    const borderLine = `1px solid ${T.border}`;

    if (isLoading) {
        return (
            <DashboardLayout>
                <div style={{ padding: "120px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
                    <Loader2 size={28} className="animate-spin" style={{ color: T.cyan }} />
                    <span style={{ fontFamily: T.mono, fontSize: 10, color: T.textDim }}>LOADING VOICE SESSION TELEMETRY...</span>
                </div>
            </DashboardLayout>
        );
    }

    if (errorMsg || !call) {
        return (
            <DashboardLayout>
                <div style={{ padding: "80px 24px", textAlign: "center" }}>
                    <AlertCircle size={32} style={{ color: T.danger, margin: "0 auto 12px" }} />
                    <p style={{ fontFamily: T.mono, fontSize: 12, color: T.textMuted }}>{errorMsg || "Session not found"}</p>
                    <button onClick={() => router.push("/calls")} style={{ marginTop: 12, padding: "8px 16px", background: "transparent", border: borderLine, borderRadius: 12, color: T.text, fontFamily: T.mono, fontSize: 10, cursor: "pointer" }}>
                        ← Back to AI Calling Center
                    </button>
                </div>
            </DashboardLayout>
        );
    }

    const parsedTranscript = parseTranscript(call.transcript);
    const rawStage = call.agent_stage || call.call_status;
    const mappedStageKey =
        rawStage === "n8n_batch_running" || rawStage === "retrying"
            ? "dialing"
            : rawStage === "queued"
            ? "strategizing"
            : rawStage;
    const currentStageIdx = STAGES.findIndex(s => s.key === mappedStageKey);

    return (
        <DashboardLayout>
            <ToastProvider />
            <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600;700&display=swap');`}</style>

            <div style={{ maxWidth: 1280, margin: "0 auto", padding: "28px 24px 80px" }}>

                {/* Top Bar */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 16, marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
                    <button
                        onClick={() => router.push("/calls")}
                        style={{
                            display: "flex", alignItems: "center", gap: 7, padding: "7px 14px",
                            background: "transparent", border: borderLine, borderRadius: 12, color: T.textMuted,
                            fontFamily: T.mono, fontSize: 9.5, fontWeight: 600, textTransform: "uppercase", cursor: "pointer"
                        }}
                    >
                        <ArrowLeft size={12} /> Back to AI Calling Center
                    </button>

                    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                        {sseConnected ? (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: T.mono, fontSize: 9, color: T.up }}>
                                <Wifi size={12} /> LIVE SSE TELEMETRY
                            </span>
                        ) : (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                <WifiOff size={12} /> {call.call_status.toUpperCase()}
                            </span>
                        )}
                        <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>SESSION: {call.id.slice(0, 10)}</span>
                    </div>
                </div>

                {/* Multi-Stage Agent Pipeline Bar */}
                <div style={{ border: borderLine, borderRadius: 12, background: T.card, padding: 16, marginBottom: 20 }}>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8 }}>
                        {STAGES.map((st, idx) => {
                            const done = call.call_status === "completed" || (currentStageIdx > idx);
                            const active = call.call_status !== "completed" && currentStageIdx === idx;
                            const color = done ? T.up : active ? T.cyan : T.textDim;
                            return (
                                <div key={st.key} style={{
                                    padding: "10px 12px",
                                    background: active ? T.cyanBg : done ? T.upBg : T.surface,
                                    border: `1px solid ${active ? "rgba(6,182,212,0.4)" : done ? "rgba(16,185,129,0.25)" : T.border}`, borderRadius: 12,
                                    fontFamily: T.mono, fontSize: 9.5, fontWeight: 700, color
                                }}>
                                    {done ? "✓ " : active ? "● " : ""}{st.label}
                                </div>
                            );
                        })}
                    </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "minmax(300px, 360px) 1fr", gap: 20, alignItems: "start" }}>

                    {/* Left Column: Prospect Card, BANT Scorecard, Audio */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                        <div style={{ border: borderLine, borderRadius: 14, padding: 20, background: T.card }}>
                            <h2 style={{ fontSize: 19, fontWeight: 700, color: T.text, margin: "0 0 4px" }}>{call.lead_name}</h2>
                            <p style={{ fontFamily: T.mono, fontSize: 10.5, color: T.gold, margin: "0 0 10px" }}>{call.lead_company || "Target Account"}</p>
                            <p style={{ fontFamily: T.mono, fontSize: 10, color: T.textMuted, margin: "0 0 4px" }}>{call.lead_phone}</p>
                            {call.lead_email && <p style={{ fontFamily: T.mono, fontSize: 9.5, color: T.textDim, margin: 0 }}>{call.lead_email}</p>}

                            <div style={{ borderTop: borderLine, marginTop: 14, paddingTop: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", fontFamily: T.mono, fontSize: 10 }}>
                                    <span style={{ color: T.textDim }}>PERSONA</span>
                                    <span style={{ color: T.cyan }}>{(call.agent_persona || "founder_direct").replace(/_/g, " ").toUpperCase()}</span>
                                </div>
                                <div style={{ display: "flex", justifyContent: "space-between", fontFamily: T.mono, fontSize: 10 }}>
                                    <span style={{ color: T.textDim }}>AI INTEREST</span>
                                    <span style={{ color: T.up, fontWeight: 700 }}>{call.interest_score ?? "—"}/10 ({call.interest_level || "PENDING"})</span>
                                </div>
                                <div style={{ display: "flex", justifyContent: "space-between", fontFamily: T.mono, fontSize: 10 }}>
                                    <span style={{ color: T.textDim }}>SENTIMENT</span>
                                    <span style={{ color: T.text }}>{(call.sentiment_label || "evaluating").toUpperCase()}</span>
                                </div>
                                {call.duration_seconds && (
                                    <div style={{ display: "flex", justifyContent: "space-between", fontFamily: T.mono, fontSize: 10 }}>
                                        <span style={{ color: T.textDim }}>DURATION</span>
                                        <span style={{ color: T.text }}>{Math.floor(call.duration_seconds / 60)}m {call.duration_seconds % 60}s</span>
                                    </div>
                                )}
                                {call.meeting_scheduled && (
                                    <div style={{ display: "flex", justifyContent: "space-between", fontFamily: T.mono, fontSize: 10 }}>
                                        <span style={{ color: T.textDim }}>MEETING</span>
                                        <span style={{ color: T.up, fontWeight: 700 }}>AUTO-SCHEDULED</span>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* BANT Scorecard */}
                        <div style={{ border: borderLine, borderRadius: 12, padding: 18, background: T.card }}>
                            <div style={{ marginBottom: 12 }}>
                                <SectionLabel>BANT Qualification Matrix</SectionLabel>
                            </div>
                            {call.bant_scores ? (
                                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                                    {["budget", "authority", "need", "timeline"].map(k => {
                                        const item = call.bant_scores?.[k];
                                        const score = item?.score ?? 0;
                                        const color = score >= 7 ? T.up : score >= 4 ? T.gold : T.danger;
                                        return (
                                            <div key={k} style={{ padding: 10, background: T.surface, border: borderLine, borderRadius: 12 }}>
                                                <div style={{ display: "flex", justifyContent: "space-between", fontFamily: T.mono, fontSize: 9.5, fontWeight: 700, marginBottom: 4 }}>
                                                    <span style={{ color: T.text, textTransform: "uppercase" }}>{k}</span>
                                                    <span style={{ color }}>{score}/10 · {(item?.status || "unverified").toUpperCase()}</span>
                                                </div>
                                                <p style={{ fontSize: 11, color: T.textMuted, margin: 0 }}>{item?.evidence || "—"}</p>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <p style={{ fontFamily: T.mono, fontSize: 10, color: T.textDim, margin: 0 }}>
                                    BANT qualification scores populate automatically when dialogue completes.
                                </p>
                            )}
                        </div>

                        {/* Recording Audio (if available from telephony) */}
                        {call.recording_url && (
                            <div style={{ border: borderLine, borderRadius: 12, padding: 16, background: T.card }}>
                                <SectionLabel>Call Audio Recording</SectionLabel>
                                <audio controls src={call.recording_url} style={{ width: "100%", marginTop: 10 }} />
                            </div>
                        )}
                    </div>

                    {/* Right Column: Pre-Call Strategy, Live Transcript, Summary, Follow-Up */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

                        {/* Pre-Call Strategist Playbook */}
                        <div style={{ border: borderLine, borderRadius: 14, padding: 20, background: T.card }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 10, marginBottom: 14 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <Cpu size={13} style={{ color: T.cyan }} />
                                    <SectionLabel>Pre-Call Strategist Playbook</SectionLabel>
                                </div>
                                <button
                                    onClick={handleRegenerateBrief}
                                    disabled={generatingBrief}
                                    style={{
                                        padding: "5px 10px", background: T.cyanBg, border: "1px solid rgba(6,182,212,0.35)", borderRadius: 8,
                                        color: T.cyan, fontFamily: T.mono, fontSize: 9, fontWeight: 700, cursor: "pointer",
                                        display: "flex", alignItems: "center", gap: 5
                                    }}
                                >
                                    <Sparkles size={10} /> {generatingBrief ? "Generating..." : "Refresh Brief"}
                                </button>
                            </div>
                            {call.pre_call_brief ? (
                                <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 12 }}>
                                    <div>
                                        <span style={{ fontFamily: T.mono, fontSize: 9, color: T.gold }}>OPENING HOOK</span>
                                        <p style={{ color: T.text, margin: "3px 0 0" }}>{call.pre_call_brief.opening_hook}</p>
                                    </div>
                                    <div>
                                        <span style={{ fontFamily: T.mono, fontSize: 9, color: T.gold }}>VALUE PROPOSITION</span>
                                        <p style={{ color: T.textMuted, margin: "3px 0 0" }}>{call.pre_call_brief.value_prop}</p>
                                    </div>
                                    {call.pre_call_brief.qualification_questions && (
                                        <div>
                                            <span style={{ fontFamily: T.mono, fontSize: 9, color: T.gold }}>DISCOVERY QUESTIONS</span>
                                            <ul style={{ margin: "4px 0 0", paddingLeft: 16, color: T.textMuted }}>
                                                {call.pre_call_brief.qualification_questions.map((q, i) => <li key={i}>{q}</li>)}
                                            </ul>
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <p style={{ fontFamily: T.mono, fontSize: 10, color: T.textDim, margin: 0 }}>
                                    Pre-call brief will appear once the strategist agent initializes.
                                </p>
                            )}
                        </div>

                        {/* Live Conversational Transcript */}
                        <div style={{ border: borderLine, borderRadius: 14, padding: 20, background: T.card }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 10, marginBottom: 14 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <MessageSquare size={13} style={{ color: T.gold }} />
                                    <SectionLabel>Live Dialogue Transcript</SectionLabel>
                                </div>
                                {(call.call_status === "queued" || call.call_status === "in-progress") && (
                                    <span style={{ fontFamily: T.mono, fontSize: 9, color: T.cyan }}>STREAMING TURNS...</span>
                                )}
                            </div>
                            {parsedTranscript.length > 0 ? (
                                <div style={{ display: "flex", flexDirection: "column", gap: 12, maxHeight: 360, overflowY: "auto", paddingRight: 6 }}>
                                    {parsedTranscript.map((m, idx) => (
                                        <div key={idx} style={{ display: "flex", flexDirection: "column", alignItems: m.isAgent ? "flex-start" : "flex-end" }}>
                                            <span style={{ fontFamily: T.mono, fontSize: 8.5, color: T.textDim, textTransform: "uppercase", marginBottom: 3 }}>
                                                {m.speakerName}
                                            </span>
                                            <div style={{
                                                maxWidth: "85%", padding: "9px 13px", border: borderLine, borderRadius: 12,
                                                background: m.isAgent ? T.surface : T.goldMuted,
                                                fontSize: 12.5, color: T.text, lineHeight: 1.5
                                            }}>
                                                {m.text}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div style={{ padding: "24px 0", textAlign: "center", fontFamily: T.mono, fontSize: 10, color: T.textDim }}>
                                    Waiting for voice dialogue turns...
                                </div>
                            )}
                        </div>

                        {/* Summary, Objections & Next Steps */}
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                            <div style={{ border: borderLine, borderRadius: 12, padding: 18, background: T.card }}>
                                <SectionLabel>Key Takeaways &amp; Objections</SectionLabel>
                                {call.summary_bullets && call.summary_bullets.length > 0 ? (
                                    <ul style={{ margin: "10px 0 0", paddingLeft: 16, fontSize: 12, color: T.textMuted, lineHeight: 1.6 }}>
                                        {call.summary_bullets.map((b, i) => <li key={i}>{b}</li>)}
                                    </ul>
                                ) : (
                                    <p style={{ fontFamily: T.mono, fontSize: 10, color: T.textDim, marginTop: 10 }}>Pending post-call analysis...</p>
                                )}
                                {call.objections && call.objections.length > 0 && (
                                    <div style={{ marginTop: 12, paddingTop: 10, borderTop: borderLine }}>
                                        <span style={{ fontFamily: T.mono, fontSize: 9, color: T.danger }}>OBJECTIONS</span>
                                        <ul style={{ margin: "4px 0 0", paddingLeft: 16, fontSize: 11.5, color: T.textMuted }}>
                                            {call.objections.map((o, i) => <li key={i}>{o}</li>)}
                                        </ul>
                                    </div>
                                )}
                            </div>

                            <div style={{ border: borderLine, borderRadius: 12, padding: 18, background: T.card, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12 }}>
                                <div>
                                    <SectionLabel>Recommended Next Steps</SectionLabel>
                                    {call.next_steps && call.next_steps.length > 0 ? (
                                        <ul style={{ margin: "10px 0 0", paddingLeft: 16, fontSize: 12, color: T.textMuted, lineHeight: 1.6 }}>
                                            {call.next_steps.map((s, i) => <li key={i}>{s}</li>)}
                                        </ul>
                                    ) : (
                                        <p style={{ fontFamily: T.mono, fontSize: 10, color: T.textDim, marginTop: 10 }}>Pending next steps...</p>
                                    )}
                                </div>
                                <button
                                    onClick={handleCreateTask}
                                    disabled={creatingTask || !call.next_steps?.length}
                                    style={{
                                        padding: "8px 12px", background: T.goldMuted, border: `1px solid ${T.goldBorder}`, borderRadius: 12,
                                        color: T.gold, fontFamily: T.mono, fontSize: 9.5, fontWeight: 700, cursor: "pointer",
                                        display: "flex", alignItems: "center", justifyContent: "center", gap: 6
                                    }}
                                >
                                    <CheckSquare size={12} />
                                    {call.converted_task_id ? "✓ Task Added to Workspace" : creatingTask ? "Creating..." : "Convert Next Step to Task"}
                                </button>
                            </div>
                        </div>

                        {/* Auto-Drafted Follow-Up Email */}
                        {call.follow_up_email && (
                            <div style={{ border: borderLine, borderRadius: 14, padding: 20, background: T.card }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 10, marginBottom: 12 }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                        <Mail size={13} style={{ color: T.up }} />
                                        <SectionLabel>AI-Drafted Follow-Up Email</SectionLabel>
                                    </div>
                                    <button
                                        onClick={copyFollowUp}
                                        style={{
                                            padding: "5px 10px", background: T.upBg, border: "1px solid rgba(16,185,129,0.3)", borderRadius: 8,
                                            color: T.up, fontFamily: T.mono, fontSize: 9, fontWeight: 700, cursor: "pointer",
                                            display: "flex", alignItems: "center", gap: 5
                                        }}
                                    >
                                        <Copy size={10} /> Copy Email
                                    </button>
                                </div>
                                <div style={{ fontFamily: T.mono, fontSize: 11, color: T.gold, marginBottom: 8 }}>
                                    Subject: {call.follow_up_email.subject}
                                </div>
                                <pre style={{ fontFamily: "inherit", fontSize: 12.5, color: T.textMuted, whiteSpace: "pre-wrap", margin: 0, lineHeight: 1.55 }}>
                                    {call.follow_up_email.body}
                                </pre>
                            </div>
                        )}

                        {/* Notes */}
                        <div style={{ border: borderLine, borderRadius: 14, padding: 20, background: T.card }}>
                            <div style={{ marginBottom: 12 }}><SectionLabel>Founder Notes</SectionLabel></div>
                            <textarea
                                value={notes}
                                onChange={e => setNotes(e.target.value)}
                                rows={3}
                                placeholder="Add custom notes for this call session..."
                                style={{ width: "100%", padding: 10, background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontFamily: T.mono, fontSize: 11, outline: "none" }}
                            />
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10 }}>
                                {call.meeting_link ? (
                                    <a href={call.meeting_link} target="_blank" rel="noreferrer" style={{ fontFamily: T.mono, fontSize: 10, color: T.up, display: "inline-flex", alignItems: "center", gap: 5 }}>
                                        Open Scheduled Room <ExternalLink size={11} />
                                    </a>
                                ) : <span />}
                                <button
                                    onClick={handleSaveNotes}
                                    disabled={isSavingNotes}
                                    style={{
                                        padding: "7px 14px", background: "transparent", border: `1px solid ${T.goldBorder}`, borderRadius: 12,
                                        color: T.gold, fontFamily: T.mono, fontSize: 9.5, fontWeight: 700, cursor: "pointer",
                                        display: "flex", alignItems: "center", gap: 6
                                    }}
                                >
                                    <Save size={11} /> {isSavingNotes ? "Saving..." : "Save Notes"}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </DashboardLayout>
    );
}
