"use client";

import React, { useState, useEffect, useRef, use, useCallback } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { ToastProvider } from "@/components/ui/Toast";
import { toast } from "@/components/ui/Toast";
import { 
    ArrowLeft, Activity, Pause, Play, AlertCircle, Save, Loader2, ExternalLink
} from "lucide-react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";

// ─── Types ────────────────────────────────────────────────────────────────────
interface CallResult {
    id: string;
    lead_name: string;
    lead_phone: string;
    lead_email?: string;
    lead_company?: string;
    call_status: "queued" | "in-progress" | "completed" | "failed";
    interest_score?: number;
    interest_level?: "High" | "Medium" | "Low" | "None";
    meeting_scheduled?: boolean;
    meeting_link?: string;
    summary_bullets?: string[];
    objections?: string[];
    next_steps?: string[];
    recording_url?: string;
    transcript?: string;
    campaign_id?: string;
    notes?: string;
    created_at?: string;
}

interface TranscriptMessage {
    speaker: "agent" | "prospect";
    speakerName: string;
    text: string;
    time: string;
}

// ─── Design Tokens (matches ProspectsPage) ───────────────────────────────────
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

// ─── Parse Transcript Helper ─────────────────────────────────────────────────
const parseTranscript = (text?: string): TranscriptMessage[] => {
    if (!text) return [];
    
    // If it is JSON format, try parsing it
    if (text.startsWith("[") || text.startsWith("{")) {
        try {
            return JSON.parse(text);
        } catch (e) {}
    }
    
    // Otherwise split by newlines
    const lines = text.split("\n");
    return lines.map(line => {
        const separatorIdx = line.indexOf(":");
        if (separatorIdx !== -1) {
            const speaker = line.substring(0, separatorIdx).trim();
            const content = line.substring(separatorIdx + 1).trim();
            const lowerSpeaker = speaker.toLowerCase();
            const isAgent = lowerSpeaker.includes("agent") || lowerSpeaker.includes("caller") || lowerSpeaker.includes("assistant") || lowerSpeaker.includes("ai");
            return {
                speaker: (isAgent ? "agent" : "prospect") as "agent" | "prospect",
                speakerName: speaker,
                text: content,
                time: ""
            };
        }
        return {
            speaker: "prospect" as "agent" | "prospect",
            speakerName: "Speaker",
            text: line.trim(),
            time: ""
        };
    }).filter(item => item.text.length > 0);
};

// ─── Page Component ──────────────────────────────────────────────────────────
export default function CallDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const router = useRouter();
    const { id } = use(params);
    
    const [call, setCall] = useState<CallResult | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState("");
    const [notes, setNotes] = useState("");
    const [isSavingNotes, setIsSavingNotes] = useState(false);

    const [audioPlaying, setAudioPlaying] = useState(false);
    const [audioTime, setAudioTime] = useState(0);
    const [audioDuration, setAudioDuration] = useState(100);
    const audioIntervalRef = useRef<NodeJS.Timeout | null>(null);

    const fetchDetails = useCallback(async (isPoll = false) => {
        if (!isPoll) setIsLoading(true);
        try {
            const data = await apiFetch(`/prospects/leads/call-results/${id}`);
            setCall(data);
            if (!isPoll) {
                setNotes(data.notes || "");
            } else {
                setNotes(prev => prev || data.notes || "");
            }
            if (data.transcript) {
                const parsed = parseTranscript(data.transcript);
                setAudioDuration(parsed.length * 15 || 100);
            }
        } catch (err: any) {
            if (!isPoll) setErrorMsg(err.message || "Failed to load call details.");
        } finally {
            if (!isPoll) setIsLoading(false);
        }
    }, [id]);

    useEffect(() => {
        fetchDetails(false);
    }, [id, fetchDetails]);

    useEffect(() => {
        let interval: NodeJS.Timeout | null = null;
        if (call && (call.call_status === "queued" || call.call_status === "in-progress")) {
            interval = setInterval(() => {
                fetchDetails(true);
            }, 3000);
        }
        return () => {
            if (interval) clearInterval(interval);
        };
    }, [call?.call_status, fetchDetails]);

    useEffect(() => {
        return () => {
            if (audioIntervalRef.current) clearInterval(audioIntervalRef.current);
        };
    }, []);

    const playAudio = () => {
        if (!call || !call.transcript) return;
        const parsed = parseTranscript(call.transcript);
        if (parsed.length === 0) return;
        
        if (audioPlaying) {
            if (audioIntervalRef.current) clearInterval(audioIntervalRef.current);
            setAudioPlaying(false);
        } else {
            setAudioPlaying(true);
            setAudioTime(0);
            
            audioIntervalRef.current = setInterval(() => {
                setAudioTime(prev => {
                    if (prev >= audioDuration) {
                        if (audioIntervalRef.current) clearInterval(audioIntervalRef.current);
                        setAudioPlaying(false);
                        return 0;
                    }
                    return prev + 1;
                });
            }, 200);
        }
    };

    const handleSaveNotes = async () => {
        setIsSavingNotes(true);
        try {
            await apiFetch(`/prospects/leads/call-results/${id}/notes`, {
                method: "PUT",
                body: JSON.stringify({ notes })
            });
            setCall(prev => prev ? { ...prev, notes } : null);
            toast("success", "Notes Saved", "Your call annotations have been updated successfully.");
        } catch (err: any) {
            console.error("Failed to save notes:", err);
            toast("error", "Failed to Save", err.message || "Could not save call notes.");
        } finally {
            setIsSavingNotes(false);
        }
    };

    const borderLine  = `1px solid ${T.border}`;
    const borderStrong = `1px solid ${T.borderStrong}`;

    if (isLoading) {
        return (
            <DashboardLayout>
                <div style={{ maxWidth: 1000, margin: "0 auto", padding: "120px 24px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14 }}>
                    <Loader2 size={32} style={{ color: T.gold }} className="animate-spin" />
                    <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, letterSpacing: "0.12em", textTransform: "uppercase" }}>
                        Fetching call session...
                    </span>
                </div>
            </DashboardLayout>
        );
    }

    if (errorMsg || !call) {
        return (
            <DashboardLayout>
                <div style={{ maxWidth: 1000, margin: "0 auto", padding: "80px 24px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16 }}>
                    <AlertCircle size={36} style={{ color: T.gold }} />
                    <h2 style={{ fontSize: 18, fontWeight: 600, color: T.text, margin: 0 }}>Call Details Not Found</h2>
                    <p style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase", textAlign: "center", maxWidth: 380, lineHeight: 1.5, margin: 0 }}>
                        {errorMsg || "The requested call session does not exist or has been removed."}
                    </p>
                    <button onClick={() => router.push("/calls")}
                        style={{
                            display: "flex", alignItems: "center", gap: 7,
                            padding: "7px 16px", background: "transparent",
                            border: borderLine, color: T.textMuted,
                            fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                            letterSpacing: "0.12em", textTransform: "uppercase",
                            cursor: "pointer", transition: "all 0.15s",
                            borderRadius: "0px"
                        }}
                        onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.borderStrong; (e.currentTarget as HTMLButtonElement).style.color = T.text; }}
                        onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.border; (e.currentTarget as HTMLButtonElement).style.color = T.textMuted; }}
                    >
                        <ArrowLeft size={11} /> Back to Desk
                    </button>
                </div>
            </DashboardLayout>
        );
    }

    const parsedTranscript = parseTranscript(call.transcript);

    return (
        <DashboardLayout>
            <ToastProvider />
            {/* DM Mono font — same as ProspectsPage */}
            <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&display=swap');`}</style>

            <div style={{ maxWidth: 1000, margin: "0 auto", padding: "28px 24px 80px" }}>
                
                {/* Back Link Header */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 16, marginBottom: 24 }}>
                    <button onClick={() => router.push("/calls")}
                        style={{
                            display: "flex", alignItems: "center", gap: 7,
                            padding: "7px 16px", background: "transparent",
                            border: borderLine, color: T.textMuted,
                            fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                            letterSpacing: "0.12em", textTransform: "uppercase",
                            cursor: "pointer", transition: "all 0.15s",
                            borderRadius: "0px"
                        }}
                        onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.borderStrong; (e.currentTarget as HTMLButtonElement).style.color = T.text; }}
                        onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.border; (e.currentTarget as HTMLButtonElement).style.color = T.textMuted; }}
                    >
                        <ArrowLeft size={11} />
                        Back to Dialer Desk
                    </button>
                    
                    <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, letterSpacing: "0.1em", textTransform: "uppercase" }}>
                        SESSION ID: {call.id}
                    </span>
                </div>

                {(call.call_status === "queued" || call.call_status === "in-progress") && (
                    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 18px", border: `1px solid ${T.goldBorder}`, background: T.goldMuted, color: T.gold, marginBottom: 20 }}>
                        <Loader2 size={14} className="animate-spin" style={{ flexShrink: 0 }} />
                        <div>
                            <p style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 600, margin: "0 0 2px", letterSpacing: "0.06em", textTransform: "uppercase" }}>Call Analysis Pending</p>
                            <p style={{ fontFamily: T.mono, fontSize: 9, margin: 0, color: "rgba(201, 169, 110, 0.7)", lineHeight: 1.5 }}>
                                The call session is currently {call.call_status === "queued" ? "queued for dialing" : "active / in progress"}.
                                n8n will process and post back transcript, recording, interest scores, and summary details upon call termination.
                                This page will refresh automatically.
                            </p>
                        </div>
                    </div>
                )}

                {/* Main details columns */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 20 }}>
                    {/* Left details panel */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                        {/* Lead Card */}
                        <div style={{ border: borderLine, padding: 20, background: T.card }}>
                            <h2 style={{ fontSize: 18, fontWeight: 600, color: T.text, margin: "0 0 4px" }}>{call.lead_name}</h2>
                            <p style={{ fontFamily: T.mono, fontSize: 10, color: T.gold, fontWeight: 500, margin: "0 0 12px" }}>{call.lead_company || "Unknown Company"}</p>
                            <p style={{ fontFamily: T.mono, fontSize: 10, color: T.textMuted, margin: "0 0 4px" }}>{call.lead_phone}</p>
                            {call.lead_email && (
                                <p style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{call.lead_email}</p>
                            )}

                            <div style={{ borderTop: borderLine, marginTop: 16, paddingTop: 16, display: "flex", flexDirection: "column", gap: 12 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                    <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase" }}>Status</span>
                                    {call.call_status === "completed" ? (
                                        <span style={{ fontFamily: T.mono, fontSize: 9, color: T.up, background: T.upBg, border: `1px solid ${T.up}28`, padding: "2px 8px", fontWeight: 600, borderRadius: "0px" }}>COMPLETED</span>
                                    ) : call.call_status === "in-progress" ? (
                                        <span style={{ fontFamily: T.mono, fontSize: 9, color: "#5B8FE8", background: "rgba(91,143,232,0.08)", border: "1px solid rgba(91,143,232,0.15)", padding: "2px 8px", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4, borderRadius: "0px" }}>
                                            <span className="animate-pulse" style={{ display: "inline-block", width: 5, height: 5, background: "#5B8FE8" }} />
                                            LIVE
                                        </span>
                                    ) : call.call_status === "queued" ? (
                                        <span style={{ fontFamily: T.mono, fontSize: 9, color: T.warn, background: T.warnBg, border: `1px solid ${T.warn}28`, padding: "2px 8px", fontWeight: 600, borderRadius: "0px" }}>QUEUED</span>
                                    ) : (
                                        <span style={{ fontFamily: T.mono, fontSize: 9, color: "#C46A6A", background: "rgba(196,106,106,0.08)", border: "1px solid rgba(196,106,106,0.15)", padding: "2px 8px", fontWeight: 600, borderRadius: "0px" }}>{call.call_status.toUpperCase()}</span>
                                    )}
                                </div>

                                {call.interest_score !== undefined && call.interest_score !== null && (
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                        <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase" }}>AI Interest Score</span>
                                        <span style={{ fontFamily: T.mono, fontSize: 11, color: T.text, fontWeight: 600 }}>
                                            {call.interest_score}/10
                                        </span>
                                    </div>
                                )}

                                {call.interest_level && (
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                        <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase" }}>Interest Level</span>
                                        <span style={{
                                            fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                            color: call.interest_level === "High" ? T.up : call.interest_level === "Medium" ? T.warn : T.textDim,
                                            background: call.interest_level === "High" ? T.upBg : call.interest_level === "Medium" ? T.warnBg : T.neutralBg,
                                            border: `1px solid ${call.interest_level === "High" ? T.up : call.interest_level === "Medium" ? T.warn : T.textDim}28`,
                                            padding: "2px 8px",
                                            borderRadius: "0px"
                                        }}>
                                            {call.interest_level.toUpperCase()}
                                        </span>
                                    </div>
                                )}

                                {call.meeting_scheduled && (
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                        <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase" }}>Follow-up Meeting</span>
                                        <span style={{ fontFamily: T.mono, fontSize: 9, color: T.up, background: T.upBg, border: `1px solid ${T.up}28`, padding: "2px 8px", fontWeight: 600, borderRadius: "0px" }}>SCHEDULED</span>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Interactive Recording Player */}
                        {call.recording_url && (
                            <div style={{ border: borderLine, padding: 20, background: T.card }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
                                    <button onClick={playAudio}
                                        style={{
                                            width: 34, height: 34,
                                            display: "flex", alignItems: "center", justifyContent: "center",
                                            background: "transparent", border: `1px solid ${T.goldBorder}`,
                                            color: T.gold, cursor: "pointer", transition: "all 0.15s",
                                            borderRadius: "0px"
                                        }}
                                        onMouseEnter={e => { e.currentTarget.style.background = T.goldMuted; }}
                                        onMouseLeave={e => { e.currentTarget.style.background = "transparent"; }}
                                    >
                                        {audioPlaying ? <Pause size={13} /> : <Play size={13} style={{ marginLeft: 2 }} />}
                                    </button>
                                    <div>
                                        <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>Audio Playback</span>
                                        <p style={{ fontSize: 11, fontWeight: 500, color: T.text, margin: "2px 0 0" }}>{audioPlaying ? "Streaming Call..." : "Call Recording"}</p>
                                    </div>
                                </div>

                                {/* Audio Wave Graphic */}
                                <div style={{ borderTop: borderLine, paddingTop: 12, display: "flex", alignItems: "flex-end", gap: 2, height: 36, overflow: "hidden" }}>
                                    {Array.from({ length: 28 }).map((_, i) => {
                                        const isPassed = (i / 28) * audioDuration <= audioTime;
                                        const height = 12 + Math.sin(i * 0.5) * 12 + Math.cos(i * 0.9) * 6;
                                        return (
                                            <div key={i}
                                                style={{
                                                    flex: 1, height: Math.max(4, height),
                                                    background: audioPlaying && isPassed ? T.gold : "rgba(255,255,255,0.06)",
                                                    transition: "all 0.2s",
                                                }}
                                            />
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Right details, notes and transcripts panel */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                        {/* Call Notes Section */}
                        <div style={{ border: borderLine, padding: 20, background: T.card }}>
                            <div style={{ borderBottom: borderLine, paddingBottom: 10, marginBottom: 16 }}>
                                <SectionLabel>Call Notes & Annotations</SectionLabel>
                            </div>
                            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                                <textarea value={notes} onChange={(e) => setNotes(e.target.value)}
                                    placeholder="Write user notes, follow-up logs, or custom observations here..."
                                    style={{
                                        width: "100%", height: 100, padding: 12, background: "transparent", border: borderLine,
                                        fontFamily: T.mono, fontSize: 10, color: T.text, outline: "none", resize: "none", lineHeight: 1.5,
                                        borderRadius: "0px"
                                    }} />
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                    <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>{notes.length} characters</span>
                                    <button onClick={handleSaveNotes} disabled={isSavingNotes}
                                        style={{
                                            display: "flex", alignItems: "center", gap: 6,
                                            padding: "6px 14px", background: "transparent",
                                            border: `1px solid ${T.goldBorder}`, color: T.gold,
                                            fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                            letterSpacing: "0.12em", textTransform: "uppercase",
                                            cursor: isSavingNotes ? "not-allowed" : "pointer",
                                            opacity: isSavingNotes ? 0.35 : 1, transition: "all 0.15s",
                                            borderRadius: "0px"
                                        }}
                                        onMouseEnter={e => { if (!isSavingNotes) (e.currentTarget as HTMLButtonElement).style.background = T.goldMuted; }}
                                        onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                                    >
                                        {isSavingNotes ? <Loader2 size={11} className="animate-spin" /> : <Save size={11} />}
                                        Save Notes
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Summary Section */}
                        <div style={{ border: borderLine, padding: 20, background: T.card }}>
                            <div style={{ marginBottom: 12 }}>
                                <SectionLabel>AI Call Summary</SectionLabel>
                            </div>
                            {call.summary_bullets && call.summary_bullets.length > 0 ? (
                                <ul style={{ margin: 0, paddingLeft: 16, display: "flex", flexDirection: "column", gap: 6 }}>
                                    {call.summary_bullets.map((bullet, idx) => (
                                        <li key={idx} style={{ fontFamily: T.mono, fontSize: 10, color: T.textMuted, lineHeight: 1.6 }}>
                                            {bullet}
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <div style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                    {call.call_status === "queued" || call.call_status === "in-progress" ? (
                                        <>
                                            <Loader2 size={11} className="animate-spin" />
                                            <span>Waiting for n8n summary analysis...</span>
                                        </>
                                    ) : (
                                        <span>No summary bullets generated for this call.</span>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Objections & Next Steps Grid */}
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                            {/* Objections */}
                            <div style={{ border: borderLine, padding: 16, background: T.card }}>
                                <h4 style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 600, color: "#C46A6A", textTransform: "uppercase", borderBottom: `1px solid rgba(196,106,106,0.15)`, paddingBottom: 8, margin: "0 0 10px" }}>
                                    Objections Raised
                                </h4>
                                {call.objections && call.objections.length > 0 ? (
                                    <ul style={{ margin: 0, paddingLeft: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                                        {call.objections.map((obj, i) => (
                                            <li key={i} style={{ fontFamily: T.mono, fontSize: 9, color: T.textMuted }}>{obj}</li>
                                        ))}
                                    </ul>
                                ) : (
                                    <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                        {call.call_status === "queued" || call.call_status === "in-progress" ? "Awaiting objections..." : "No objections noted."}
                                    </span>
                                )}
                            </div>

                            {/* Next Steps */}
                            <div style={{ border: borderLine, padding: 16, background: T.card }}>
                                <h4 style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 600, color: T.gold, textTransform: "uppercase", borderBottom: `1px solid ${T.goldBorder}`, paddingBottom: 8, margin: "0 0 10px" }}>
                                    Next Steps
                                </h4>
                                {call.next_steps && call.next_steps.length > 0 ? (
                                    <ul style={{ margin: 0, paddingLeft: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                                        {call.next_steps.map((step, i) => (
                                            <li key={i} style={{ fontFamily: T.mono, fontSize: 9, color: T.textMuted }}>{step}</li>
                                        ))}
                                    </ul>
                                ) : (
                                    <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                        {call.call_status === "queued" || call.call_status === "in-progress" ? "Awaiting next steps..." : "No next steps defined."}
                                    </span>
                                )}
                            </div>
                        </div>

                        {/* Transcript Bubble Stream */}
                        <div style={{ border: borderLine, padding: 20, background: T.card }}>
                            <div style={{ borderBottom: borderLine, paddingBottom: 10, marginBottom: 16 }}>
                                <SectionLabel>Conversational Transcript</SectionLabel>
                            </div>

                            {parsedTranscript.length > 0 ? (
                                <div style={{ display: "flex", flexDirection: "column", gap: 14, maxHeight: 350, overflowY: "auto", paddingRight: 6 }}>
                                    {parsedTranscript.map((msg, index) => {
                                        const isAgent = msg.speaker === "agent";
                                        return (
                                            <div key={index} style={{ display: "flex", flexDirection: "column", alignItems: isAgent ? "flex-start" : "flex-end" }}>
                                                <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase", marginBottom: 3 }}>
                                                    {isAgent ? "AI Agent" : msg.speakerName || call.lead_name}
                                                </span>
                                                <div style={{
                                                    maxWidth: "85%", padding: "10px 14px", border: borderLine,
                                                    background: isAgent ? T.surface : T.goldMuted,
                                                    fontFamily: T.mono, fontSize: 10, color: T.text, lineHeight: 1.5,
                                                    borderRadius: "0px"
                                                }}>
                                                    {msg.text}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyItems: "center", justifyContent: "center", padding: "32px 0", gap: 8 }}>
                                    {call.call_status === "queued" || call.call_status === "in-progress" ? (
                                        <>
                                            <Loader2 size={16} className="animate-spin" style={{ color: T.gold }} />
                                            <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>Live connection active. Waiting for transcript data...</span>
                                        </>
                                    ) : (
                                        <>
                                            <Activity size={16} style={{ color: T.textDim }} />
                                            <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>No dialogue transcript captured for this call attempt.</span>
                                        </>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Web links row */}
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: borderLine, paddingTop: 16, marginTop: 12 }}>
                            {call.meeting_link ? (
                                <a href={call.meeting_link} target="_blank" rel="noopener noreferrer"
                                    style={{ fontFamily: T.mono, fontSize: 9, color: T.gold, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 4 }}
                                    onMouseEnter={e => { e.currentTarget.style.textDecoration = "underline"; }}
                                    onMouseLeave={e => { e.currentTarget.style.textDecoration = "none"; }}
                                >
                                    Join Scheduled Meeting <ExternalLink size={10} />
                                </a>
                            ) : (
                                <span />
                            )}
                            {call.created_at && (
                                <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                    Called on {new Date(call.created_at).toLocaleString()}
                                </span>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </DashboardLayout>
    );
}
