"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { ToastProvider, toast } from "@/components/ui/Toast";
import {
    Phone, Play, Pause, Trash2, Database, RefreshCw, Loader2,
    Search, Cpu, Mic, Sparkles, UserPlus, Calendar, Activity,
    Zap, ShieldCheck, Radio, Sliders, CheckCircle2, ArrowUpRight
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

// ─── Types ────────────────────────────────────────────────────────────────────
interface Lead {
    id: string;
    name: string;
    phone: string;
    company: string;
    email?: string;
    details?: string;
}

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
    interest_score?: number;
    interest_level?: string;
    sentiment_label?: string;
    sentiment_score?: number;
    duration_seconds?: number;
    bant_scores?: Record<string, { score?: number; status?: string; evidence?: string }>;
    meeting_scheduled?: boolean;
    meeting_link?: string;
    summary_bullets?: string[];
    objections?: string[];
    next_steps?: string[];
    follow_up_email?: { subject?: string; body?: string };
    recording_url?: string;
    transcript?: string;
    campaign_id?: string;
    created_at?: string;
    updated_at?: string;
}

const T = {
    gold:         "var(--accent-violet, #FFFFFF)",
    goldMuted:    "var(--accent-soft, rgba(59,130,246,0.14))",
    goldBorder:   "var(--accent-border, rgba(59,130,246,0.34))",
    up:           "#10b981",
    upBg:         "rgba(16, 185, 129, 0.08)",
    cyan:         "#06b6d4",
    cyanBg:       "rgba(6, 182, 212, 0.08)",
    warn:         "var(--text-secondary, #A1A1AA)",
    warnBg:       "rgba(196, 160, 58, 0.08)",
    danger:       "#ef4444",
    dangerBg:     "rgba(239, 68, 68, 0.08)",
    purple:       "#a855f7",
    purpleBg:     "rgba(168, 85, 247, 0.08)",
    text:         "var(--text-primary, #FFFFFF)",
    textMuted:    "var(--text-secondary, #A1A1AA)",
    textDim:      "var(--text-tertiary, #71717A)",
    border:       "var(--border-subtle, rgba(255,255,255,0.07))",
    borderStrong: "var(--border-default, rgba(255,255,255,0.14))",
    surface:      "var(--surface-1, #0C0C0E)",
    card:         "var(--card-bg, #0C0C0E)",
    mono:         "'DM Mono', monospace",
};

const PLAYBOOK_PRESETS = [
    {
        label: "B2B SaaS Discovery",
        persona: "founder_direct",
        pitch: "We help lean operations and engineering teams automate manual cross-system workflows using autonomous AI agents—cutting turnaround time by 60% in under 48 hours of onboarding.",
        objectives: "Qualify workflow pain (BANT) and book a 20-minute founder discovery walkthrough.",
    },
    {
        label: "Enterprise Design Partner",
        persona: "executive_ae",
        pitch: "We are onboarding 5 enterprise design partners for our AI compliance & revenue intelligence copilot with white-glove integration and dedicated SLA.",
        objectives: "Identify budget owner, confirm Q1/Q2 evaluation timeline, and lock a technical demo.",
    },
    {
        label: "Investor Warm Follow-Up",
        persona: "investor_relations",
        pitch: "Following up on our seed round momentum—we are seeing strong MoM net revenue retention and expanding across Indian & US mid-market logos.",
        objectives: "Gauge thesis fit and schedule a 25-minute partner briefing.",
    },
];

const AGENT_PERSONAS = [
    { id: "founder_direct", label: "Founder Direct", desc: "Peer-to-peer candid ROI pitch" },
    { id: "executive_ae", label: "Enterprise AE", desc: "Consultative BANT & outcomes" },
    { id: "technical_sdr", label: "Technical SDR", desc: "API, security & integration depth" },
    { id: "investor_relations", label: "Investor Relations", desc: "Traction & round thesis brief" },
];

const VOICE_PROFILES = [
    { id: "alloy_confident", label: "Alloy · Confident" },
    { id: "nova_warm", label: "Nova · Consultative" },
    { id: "echo_analytical", label: "Echo · Analytical" },
];

const cleanPhone = (p?: string): string => (p ? p.replace(/\D/g, "").slice(-10) : "");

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

function StatusPill({ status, stage }: { status: CallResult["call_status"]; stage?: string }) {
    const label = status === "in-progress" && stage ? stage.toUpperCase() : status.toUpperCase();
    const map: Record<string, { color: string; bg: string }> = {
        queued:        { color: T.warn,   bg: T.warnBg },
        "in-progress": { color: T.cyan,   bg: T.cyanBg },
        completed:     { color: T.up,     bg: T.upBg },
        failed:        { color: T.danger, bg: T.dangerBg },
    };
    const c = map[status] || { color: T.textDim, bg: "var(--surface-2)" };
    return (
        <span style={{
            display: "inline-flex", alignItems: "center", gap: 5,
            padding: "2px 8px", border: `1px solid color-mix(in srgb, ${c.color} 21%, transparent)`, borderRadius: 8,
            background: c.bg, color: c.color,
            fontFamily: T.mono, fontSize: 9, fontWeight: 700, letterSpacing: "0.06em",
        }}>
            {status === "in-progress" && (
                <span className="animate-pulse" style={{ width: 6, height: 6, borderRadius: "50%", background: c.color, display: "inline-block" }} />
            )}
            {label}
        </span>
    );
}

function BantMiniStrip({ bant }: { bant?: CallResult["bant_scores"] }) {
    if (!bant) return <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>—</span>;
    const keys = ["budget", "authority", "need", "timeline"];
    return (
        <div style={{ display: "flex", gap: 4 }}>
            {keys.map(k => {
                const entry = bant[k];
                const qualified = entry?.status === "qualified" || (entry?.score ?? 0) >= 7;
                const blocked = entry?.status === "blocked";
                const color = qualified ? T.up : blocked ? T.danger : T.gold;
                return (
                    <span
                        key={k}
                        title={`${k.toUpperCase()}: ${entry?.score ?? "?"}/10 — ${entry?.evidence || entry?.status || ""}`}
                        style={{
                            width: 18, height: 18, display: "inline-flex", alignItems: "center", justifyContent: "center",
                            fontFamily: T.mono, fontSize: 8.5, fontWeight: 700,
                            border: `1px solid color-mix(in srgb, ${color} 31%, transparent)`, borderRadius: 12, color, background: `color-mix(in srgb, ${color} 8%, transparent)`,
                        }}
                    >
                        {k[0].toUpperCase()}
                    </span>
                );
            })}
        </div>
    );
}

function ScoreMeter({ score }: { score: number }) {
    const pct = score * 10;
    const color = score >= 7 ? T.up : score >= 4 ? T.warn : T.danger;
    return (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3, minWidth: 54 }}>
            <span style={{ fontFamily: T.mono, fontSize: 12.5, fontWeight: 700, color }}>{score}/10</span>
            <div style={{ width: 46, height: 3, background: T.border, position: "relative" }}>
                <div style={{ position: "absolute", inset: 0, width: `${pct}%`, background: color }} />
            </div>
        </div>
    );
}

export default function CallsPage() {
    const router = useRouter();
    const { user } = useAuth();

    // Queue & Leads
    const [leads, setLeads] = useState<Lead[]>([]);
    const [dbLeads, setDbLeads] = useState<any[]>([]);
    const [selectedDbLeads, setSelectedDbLeads] = useState<Set<string>>(new Set());
    const [showDbModal, setShowDbModal] = useState(false);
    const [showQuickAdd, setShowQuickAdd] = useState(false);
    const [isLoadingDb, setIsLoadingDb] = useState(false);
    const [dbSearchQuery, setDbSearchQuery] = useState("");

    // Inline Quick Add Lead
    const [newName, setNewName] = useState("");
    const [newCompany, setNewCompany] = useState("");
    const [newPhone, setNewPhone] = useState("");
    const [newEmail, setNewEmail] = useState("");
    const [newDetails, setNewDetails] = useState("");
    const [addingLead, setAddingLead] = useState(false);

    // Agentic Mission Config (n8n Batch Engine primary + optional dry-run simulation)
    const [executionMode, setExecutionMode] = useState<"n8n_batch" | "autonomous_ai">("n8n_batch");
    const [agentPersona, setAgentPersona] = useState("founder_direct");
    const [voiceProfile, setVoiceProfile] = useState("alloy_confident");
    const [autoSchedule, setAutoSchedule] = useState(true);
    const [maxRetries, setMaxRetries] = useState(2);
    const [enableVoicemail, setEnableVoicemail] = useState(true);
    const [enableFollowUpEmail, setEnableFollowUpEmail] = useState(true);
    const [pitch, setPitch] = useState("");
    const [objectives, setObjectives] = useState("");
    const [callDuration, setCallDuration] = useState(600);
    const [webhookUrl, setWebhookUrl] = useState("http://localhost:5678/webhook/cold-call-leads");
    const [showConfig, setShowConfig] = useState(true);

    // Operations & Results
    const [callResults, setCallResults] = useState<CallResult[]>([]);
    const [isLoadingResults, setIsLoadingResults] = useState(false);
    const [campaignActive, setCampaignActive] = useState(false);
    const [isLaunching, setIsLaunching] = useState(false);
    const [isClearingHistory, setIsClearingHistory] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [filterTab, setFilterTab] = useState<"all" | "active" | "high" | "booked">("all");
    const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

    const fetchDbLeads = async () => {
        setIsLoadingDb(true);
        try { setDbLeads(await apiFetch("/prospects/leads")); }
        catch (e) { console.error(e); }
        finally { setIsLoadingDb(false); }
    };

    const fetchCallResults = useCallback(async () => {
        setIsLoadingResults(true);
        try {
            const data = await apiFetch("/prospects/leads/call-results");
            if (Array.isArray(data)) {
                setCallResults(data);
                const hasRunning = data.some(r => r.call_status === "queued" || r.call_status === "in-progress");
                setCampaignActive(hasRunning);
            }
        } catch (e) {
            console.error(e);
        } finally {
            setIsLoadingResults(false);
        }
    }, []);

    useEffect(() => {
        if (typeof window !== "undefined") {
            setWebhookUrl(localStorage.getItem("founderhq_webhook_v3") || "http://localhost:5678/webhook/cold-call-leads");
            setPitch(localStorage.getItem("founderhq_pitch") || PLAYBOOK_PRESETS[0].pitch);
            setObjectives(localStorage.getItem("founderhq_objectives") || PLAYBOOK_PRESETS[0].objectives);
            const d = localStorage.getItem("founderhq_call_duration");
            if (d) setCallDuration(parseInt(d));
            const q = localStorage.getItem("founderhq_dialer_queue");
            if (q) setLeads(JSON.parse(q));
        }
        fetchDbLeads();
        fetchCallResults();
    }, [fetchCallResults]);

    useEffect(() => {
        if (campaignActive) {
            pollRef.current = setInterval(fetchCallResults, 2500);
        }
        return () => { if (pollRef.current) clearInterval(pollRef.current); };
    }, [campaignActive, fetchCallResults]);

    const saveDialerQueue = (u: Lead[]) => {
        setLeads(u);
        localStorage.setItem("founderhq_dialer_queue", JSON.stringify(u));
    };

    const handleQuickAddLead = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newName.trim() || !newPhone.trim()) {
            toast("error", "Missing Fields", "Name and phone number are required.");
            return;
        }
        setAddingLead(true);
        try {
            const created = await apiFetch("/prospects/leads", {
                method: "POST",
                body: JSON.stringify({
                    name: newName.trim(),
                    phone: newPhone.trim(),
                    email: newEmail.trim() || undefined,
                    company: newCompany.trim() || "Target Account",
                    details: newDetails.trim() || undefined,
                }),
            });
            const newLead: Lead = {
                id: created.id,
                name: newName.trim(),
                phone: newPhone.trim(),
                email: newEmail.trim() || undefined,
                company: newCompany.trim() || "Target Account",
                details: newDetails.trim() || undefined,
            };
            saveDialerQueue([...leads, newLead]);
            setNewName(""); setNewCompany(""); setNewPhone(""); setNewEmail(""); setNewDetails("");
            setShowQuickAdd(false);
            toast("success", "Prospect Queued", `${newLead.name} saved and added to AI calling queue.`);
            fetchDbLeads();
        } catch (err: any) {
            toast("error", "Add Lead Failed", err.message);
        } finally {
            setAddingLead(false);
        }
    };

    const pullSelectedLeads = () => {
        if (!selectedDbLeads.size) { toast("error", "None Selected", "Select at least one lead."); return; }
        const pulled: Lead[] = dbLeads.filter(l => selectedDbLeads.has(l.id)).map(l => ({
            id: l.id, name: l.name, phone: l.phone,
            company: l.company || "Unknown", email: l.email || undefined, details: l.details || undefined,
        }));
        const existing = new Set(leads.map(l => l.phone));
        const fresh = pulled.filter(l => !existing.has(l.phone));
        if (!fresh.length) { toast("info", "Already Queued", "All selected leads are already in queue."); return; }
        saveDialerQueue([...leads, ...fresh]);
        toast("success", "Leads Queued", `${fresh.length} targets added to AI voice queue.`);
        setSelectedDbLeads(new Set());
        setShowDbModal(false);
    };

    const launchCampaign = async () => {
        if (!leads.length) { toast("error", "Queue Empty", "Add or pull target leads into the calling queue first."); return; }
        if (!pitch.trim() || !objectives.trim()) {
            toast("error", "Playbook Incomplete", "Define your agent pitch and primary qualification objective.");
            setShowConfig(true);
            return;
        }
        if (executionMode === "n8n_batch" && !webhookUrl.trim()) {
            toast("error", "n8n Webhook Required", "Provide your n8n cold-call-leads webhook URL (e.g. http://localhost:5678/webhook/cold-call-leads).");
            return;
        }

        setIsLaunching(true);
        try {
            const res = await apiFetch("/prospects/leads/call-campaign", {
                method: "POST",
                body: JSON.stringify({
                    pitch: pitch.trim(),
                    objectives: objectives.trim(),
                    callDuration,
                    webhookUrl: executionMode === "n8n_batch" ? webhookUrl.trim() : null,
                    leadIds: leads.map(l => l.id),
                    execution_mode: executionMode,
                    agent_persona: agentPersona,
                    voice_profile: voiceProfile,
                    auto_schedule_meetings: autoSchedule,
                    maxRetries,
                    enableVoicemail,
                    enableFollowUpEmail,
                }),
            });
            setCampaignActive(true);
            toast(
                "success",
                res.execution_mode === "autonomous_ai" ? "Sandbox AI Dry-Run Dispatched" : "n8n Batch Campaign Dispatched",
                res.execution_mode === "autonomous_ai"
                    ? `${res.leads_queued} simulated call session(s) running.`
                    : `${res.leads_queued} lead(s) enriched & queued in n8n batch pipeline.`
            );
            await fetchCallResults();
        } catch (err: any) {
            toast("error", "Launch Failed", err.message);
        } finally {
            setIsLaunching(false);
        }
    };

    const handleClearHistory = async () => {
        if (!confirm("Keep only the 5 most recent call sessions?")) return;
        setIsClearingHistory(true);
        try {
            const data = await apiFetch("/prospects/leads/call-results/clear-keep-top-5", { method: "DELETE" });
            toast("success", "History Trimmed", `Removed ${data.deleted_count} older sessions.`);
            fetchCallResults();
        } catch (err: any) {
            toast("error", "Clear Failed", err.message);
        } finally {
            setIsClearingHistory(false);
        }
    };

    const activeCalls = callResults.filter(r => r.call_status === "queued" || r.call_status === "in-progress");
    const completedResults = callResults.filter(r => r.call_status === "completed");
    const meetingsBooked = callResults.filter(r => r.meeting_scheduled).length;
    const highInterest = callResults.filter(r => r.interest_level === "High").length;
    const avgScore = completedResults.length
        ? Math.round(completedResults.reduce((s, r) => s + (r.interest_score || 0), 0) / completedResults.length * 10) / 10
        : 0;

    const filteredResults = callResults.filter(r => {
        const matchesSearch =
            r.lead_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (r.lead_company || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
            r.lead_phone.includes(searchQuery);
        if (!matchesSearch) return false;
        if (filterTab === "active") return r.call_status === "queued" || r.call_status === "in-progress";
        if (filterTab === "high") return r.interest_level === "High" || (r.interest_score ?? 0) >= 7;
        if (filterTab === "booked") return Boolean(r.meeting_scheduled);
        return true;
    });

    const borderLine = `1px solid ${T.border}`;
    const borderStrong = `1px solid ${T.borderStrong}`;

    return (
        <DashboardLayout>
            <ToastProvider />
            <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600;700&display=swap');`}</style>

            <div style={{ maxWidth: 1440, margin: "0 auto", padding: "28px 24px 80px" }}>

                {/* ── Header ── */}
                <div style={{ borderBottom: borderLine, paddingBottom: 20, marginBottom: 24 }}>
                    <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 14 }}>
                        <div>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                                <span style={{ width: 3, height: 12, background: T.cyan, display: "inline-block" }} />
                                <p style={{ fontFamily: T.mono, fontSize: 10, color: T.cyan, letterSpacing: "0.14em", textTransform: "uppercase", margin: 0, fontWeight: 700 }}>
                                    FOUNDERHQ // AUTONOMOUS VOICE AGENTIC SUITE
                                </p>
                            </div>
                            <h1 style={{ fontSize: 24, fontWeight: 700, color: T.text, margin: 0, letterSpacing: "-0.02em" }}>
                                AI Calling &amp; Qualification Command Center
                            </h1>
                            <p style={{ fontFamily: T.mono, fontSize: 11, color: T.textMuted, margin: "6px 0 0" }}>
                                Pre-Call Strategist → n8n Batch Workflow (VAPI Dialer + Retries + Voicemail) → Gemini BANT Analysis &amp; Auto-Follow-Up
                            </p>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                            <div style={{
                                padding: "6px 12px",
                                background: campaignActive ? T.cyanBg : T.upBg,
                                border: `1px solid ${campaignActive ? "rgba(6,182,212,0.35)" : "rgba(16,185,129,0.28)"}`, borderRadius: 12,
                                display: "flex", alignItems: "center", gap: 6
                            }}>
                                <Radio size={12} className={campaignActive ? "animate-pulse" : ""} style={{ color: campaignActive ? T.cyan : T.up }} />
                                <span style={{ fontFamily: T.mono, fontSize: 9.5, fontWeight: 700, color: campaignActive ? T.cyan : T.up }}>
                                    {campaignActive ? `${activeCalls.length} AGENT(S) LIVE` : "VOICE AGENTS STANDBY"}
                                </span>
                            </div>

                            <button
                                onClick={() => setShowQuickAdd(true)}
                                style={{
                                    padding: "7px 14px", background: "transparent", border: borderStrong, borderRadius: 12,
                                    color: T.text, fontFamily: T.mono, fontSize: 9.5, fontWeight: 600,
                                    cursor: "pointer", display: "flex", alignItems: "center", gap: 6, textTransform: "uppercase"
                                }}
                            >
                                <UserPlus size={12} style={{ color: T.cyan }} /> Quick Add Lead
                            </button>

                            <button
                                onClick={() => { fetchDbLeads(); setShowDbModal(true); }}
                                style={{
                                    padding: "7px 14px", background: T.goldMuted, border: `1px solid ${T.goldBorder}`, borderRadius: 12,
                                    color: T.gold, fontFamily: T.mono, fontSize: 9.5, fontWeight: 600,
                                    cursor: "pointer", display: "flex", alignItems: "center", gap: 6, textTransform: "uppercase"
                                }}
                            >
                                <Database size={12} /> Pull from CRM ({dbLeads.length})
                            </button>

                            <button
                                onClick={launchCampaign}
                                disabled={isLaunching}
                                style={{
                                    padding: "8px 18px", background: T.upBg, border: "1px solid rgba(16,185,129,0.45)", borderRadius: 12,
                                    color: T.up, fontFamily: T.mono, fontSize: 10, fontWeight: 700,
                                    cursor: isLaunching ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: 7,
                                    textTransform: "uppercase", letterSpacing: "0.08em"
                                }}
                            >
                                {isLaunching ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
                                {isLaunching ? "Dispatching..." : `Launch AI Agents (${leads.length})`}
                            </button>
                        </div>
                    </div>
                </div>

                {/* ── KPI Command Strip ── */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 1, background: T.border, border: borderLine, borderRadius: 12, marginBottom: 24 }}>
                    {[
                        { label: "Target Queue", value: leads.length, sub: `${activeCalls.length} active right now`, color: T.gold },
                        { label: "Sessions Analyzed", value: completedResults.length, sub: "Full transcript + BANT scored", color: T.cyan },
                        { label: "Meetings Booked", value: meetingsBooked, sub: "Qualified & auto-provisioned", color: T.up },
                        { label: "Avg BANT / Intent", value: `${avgScore}/10`, sub: `${highInterest} high-conviction leads`, color: T.purple },
                    ].map((stat, idx) => (
                        <div key={idx} style={{ background: T.card, padding: "18px 22px", display: "flex", flexDirection: "column", gap: 4 }}>
                            <span style={{ fontFamily: T.mono, fontSize: 8.5, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                {stat.label}
                            </span>
                            <p style={{ fontSize: 24, fontWeight: 700, color: stat.color, margin: "4px 0 2px", fontFamily: T.mono }}>
                                {stat.value}
                            </p>
                            <span style={{ fontFamily: T.mono, fontSize: 9.5, color: T.textMuted }}>{stat.sub}</span>
                        </div>
                    ))}
                </div>

                {/* ── Split Command Console: Agent Config + Queue ── */}
                <div style={{ display: "grid", gridTemplateColumns: "minmax(340px, 1.15fr) minmax(320px, 0.85fr)", gap: 20, marginBottom: 24, alignItems: "start" }}>

                    {/* Left: Multi-Agent Voice Mission Configurator */}
                    <div style={{ border: borderLine, borderRadius: 14, background: T.card, padding: 20 }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: borderLine, paddingBottom: 12, marginBottom: 16 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <Cpu size={14} style={{ color: T.cyan }} />
                                <SectionLabel>Autonomous Agent Mission Configurator</SectionLabel>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowConfig(c => !c)}
                                style={{ background: "transparent", border: borderLine, borderRadius: 8, color: T.textMuted, fontFamily: T.mono, fontSize: 9, padding: "3px 8px", cursor: "pointer" }}
                            >
                                {showConfig ? "Collapse" : "Expand"}
                            </button>
                        </div>

                        {showConfig && (
                            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                                {/* Execution Mode */}
                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                                    <button
                                        type="button"
                                        onClick={() => setExecutionMode("n8n_batch")}
                                        style={{
                                            padding: "10px 12px", textAlign: "left",
                                            background: executionMode === "n8n_batch" ? T.cyanBg : T.surface,
                                            border: executionMode === "n8n_batch" ? "1px solid rgba(6,182,212,0.45)" : borderLine, borderRadius: 12,
                                            cursor: "pointer"
                                        }}
                                    >
                                        <div style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: executionMode === "n8n_batch" ? T.cyan : T.text }}>
                                            ● n8n + VAPI Batch Engine (Live)
                                        </div>
                                        <div style={{ fontFamily: T.mono, fontSize: 8.5, color: T.textDim, marginTop: 2 }}>
                                            Pre-Call Agent Brief → n8n Batch Split &amp; Real Calls
                                        </div>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setExecutionMode("autonomous_ai")}
                                        style={{
                                            padding: "10px 12px", textAlign: "left",
                                            background: executionMode === "autonomous_ai" ? T.goldMuted : T.surface,
                                            border: executionMode === "autonomous_ai" ? `1px solid ${T.goldBorder}` : borderLine, borderRadius: 12,
                                            cursor: "pointer"
                                        }}
                                    >
                                        <div style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: executionMode === "autonomous_ai" ? T.gold : T.text }}>
                                            ● Dry-Run AI Simulator (Sandbox)
                                        </div>
                                        <div style={{ fontFamily: T.mono, fontSize: 8.5, color: T.textDim, marginTop: 2 }}>
                                            Simulate call turns locally without placing PSTN calls
                                        </div>
                                    </button>
                                </div>

                                {/* Playbook Presets */}
                                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                    <span style={{ fontFamily: T.mono, fontSize: 8.5, color: T.textDim, textTransform: "uppercase" }}>Playbooks:</span>
                                    {PLAYBOOK_PRESETS.map((p, i) => (
                                        <button
                                            key={i}
                                            type="button"
                                            onClick={() => {
                                                setAgentPersona(p.persona);
                                                setPitch(p.pitch);
                                                setObjectives(p.objectives);
                                                localStorage.setItem("founderhq_pitch", p.pitch);
                                                localStorage.setItem("founderhq_objectives", p.objectives);
                                            }}
                                            style={{
                                                padding: "4px 9px", background: T.surface, border: borderLine, borderRadius: 8,
                                                color: T.textMuted, fontFamily: T.mono, fontSize: 9, cursor: "pointer",
                                                display: "flex", alignItems: "center", gap: 4
                                            }}
                                        >
                                            <Zap size={9} style={{ color: T.gold }} /> {p.label}
                                        </button>
                                    ))}
                                </div>

                                {/* Persona & Voice */}
                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                                        <span style={{ fontFamily: T.mono, fontSize: 8.5, color: T.textDim, textTransform: "uppercase" }}>Agent Persona</span>
                                        <select
                                            value={agentPersona}
                                            onChange={e => setAgentPersona(e.target.value)}
                                            style={{
                                                padding: "8px 10px", background: T.surface, border: borderLine, borderRadius: 12,
                                                color: T.text, fontFamily: T.mono, fontSize: 10.5, outline: "none"
                                            }}
                                        >
                                            {AGENT_PERSONAS.map(p => (
                                                <option key={p.id} value={p.id}>{p.label} — {p.desc}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                                        <span style={{ fontFamily: T.mono, fontSize: 8.5, color: T.textDim, textTransform: "uppercase" }}>Voice Profile</span>
                                        <select
                                            value={voiceProfile}
                                            onChange={e => setVoiceProfile(e.target.value)}
                                            style={{
                                                padding: "8px 10px", background: T.surface, border: borderLine, borderRadius: 12,
                                                color: T.text, fontFamily: T.mono, fontSize: 10.5, outline: "none"
                                            }}
                                        >
                                            {VOICE_PROFILES.map(v => (
                                                <option key={v.id} value={v.id}>{v.label}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                {/* Pitch & Objective */}
                                <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                                    <span style={{ fontFamily: T.mono, fontSize: 8.5, color: T.textDim, textTransform: "uppercase" }}>Core Agent Pitch</span>
                                    <textarea
                                        rows={3}
                                        value={pitch}
                                        onChange={e => { setPitch(e.target.value); localStorage.setItem("founderhq_pitch", e.target.value); }}
                                        style={{
                                            width: "100%", padding: "9px 12px", background: T.surface, border: borderLine, borderRadius: 12,
                                            color: T.text, fontFamily: T.mono, fontSize: 10.5, outline: "none", resize: "vertical"
                                        }}
                                    />
                                </div>

                                <div style={{ display: "grid", gridTemplateColumns: "1.4fr 0.6fr", gap: 12 }}>
                                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                                        <span style={{ fontFamily: T.mono, fontSize: 8.5, color: T.textDim, textTransform: "uppercase" }}>Qualification Objective</span>
                                        <input
                                            type="text"
                                            value={objectives}
                                            onChange={e => { setObjectives(e.target.value); localStorage.setItem("founderhq_objectives", e.target.value); }}
                                            style={{
                                                padding: "8px 10px", background: T.surface, border: borderLine, borderRadius: 12,
                                                color: T.text, fontFamily: T.mono, fontSize: 10.5, outline: "none"
                                            }}
                                        />
                                    </div>
                                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                                        <span style={{ fontFamily: T.mono, fontSize: 8.5, color: T.textDim, textTransform: "uppercase" }}>Auto-Book Meeting</span>
                                        <button
                                            type="button"
                                            onClick={() => setAutoSchedule(a => !a)}
                                            style={{
                                                padding: "8px 10px",
                                                background: autoSchedule ? T.upBg : T.surface,
                                                border: `1px solid ${autoSchedule ? "rgba(16,185,129,0.35)" : T.border}`, borderRadius: 12,
                                                color: autoSchedule ? T.up : T.textMuted,
                                                fontFamily: T.mono, fontSize: 10, fontWeight: 700, cursor: "pointer"
                                            }}
                                        >
                                            {autoSchedule ? "✓ ENABLED" : "DISABLED"}
                                        </button>
                                    </div>
                                </div>

                                {executionMode === "n8n_batch" && (
                                    <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 12, background: T.surface, border: borderLine, borderRadius: 12 }}>
                                        <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                                            <span style={{ fontFamily: T.mono, fontSize: 8.5, color: T.cyan, textTransform: "uppercase" }}>n8n Batch Webhook Endpoint (/webhook/cold-call-leads)</span>
                                            <input
                                                type="url"
                                                value={webhookUrl}
                                                onChange={e => { setWebhookUrl(e.target.value); localStorage.setItem("founderhq_webhook_v3", e.target.value); }}
                                                placeholder="http://localhost:5678/webhook/cold-call-leads"
                                                style={{
                                                    padding: "8px 10px", background: T.card, border: `1px solid rgba(6,182,212,0.35)`, borderRadius: 12,
                                                    color: T.text, fontFamily: T.mono, fontSize: 10.5, outline: "none"
                                                }}
                                            />
                                        </div>
                                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                                            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                                <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>Max Retries</span>
                                                <select
                                                    value={maxRetries}
                                                    onChange={e => setMaxRetries(Number(e.target.value))}
                                                    style={{ padding: "6px 8px", background: T.card, border: borderLine, borderRadius: 12, color: T.text, fontFamily: T.mono, fontSize: 10 }}
                                                >
                                                    <option value={0}>0 Retries</option>
                                                    <option value={1}>1 Retry</option>
                                                    <option value={2}>2 Retries (30m)</option>
                                                    <option value={3}>3 Retries</option>
                                                </select>
                                            </div>
                                            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                                <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>Voicemail Drop</span>
                                                <button
                                                    type="button"
                                                    onClick={() => setEnableVoicemail(v => !v)}
                                                    style={{
                                                        padding: "6px 8px",
                                                        background: enableVoicemail ? T.upBg : T.card,
                                                        border: `1px solid ${enableVoicemail ? "rgba(16,185,129,0.35)" : T.border}`, borderRadius: 12,
                                                        color: enableVoicemail ? T.up : T.textMuted,
                                                        fontFamily: T.mono, fontSize: 9.5, fontWeight: 700, cursor: "pointer"
                                                    }}
                                                >
                                                    {enableVoicemail ? "✓ ON" : "OFF"}
                                                </button>
                                            </div>
                                            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                                <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>Auto Follow-Up</span>
                                                <button
                                                    type="button"
                                                    onClick={() => setEnableFollowUpEmail(v => !v)}
                                                    style={{
                                                        padding: "6px 8px",
                                                        background: enableFollowUpEmail ? T.upBg : T.card,
                                                        border: `1px solid ${enableFollowUpEmail ? "rgba(16,185,129,0.35)" : T.border}`, borderRadius: 12,
                                                        color: enableFollowUpEmail ? T.up : T.textMuted,
                                                        fontFamily: T.mono, fontSize: 9.5, fontWeight: 700, cursor: "pointer"
                                                    }}
                                                >
                                                    {enableFollowUpEmail ? "✓ GMAIL" : "OFF"}
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Right: Target Dialer Queue + Live Active Agent Stream */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                        {/* Queue Card */}
                        <div style={{ border: borderLine, borderRadius: 14, background: T.card, padding: 20 }}>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: borderLine, paddingBottom: 10, marginBottom: 12 }}>
                                <SectionLabel>Target Dialer Queue ({leads.length})</SectionLabel>
                                {leads.length > 0 && (
                                    <button
                                        onClick={() => saveDialerQueue([])}
                                        style={{ background: "transparent", border: "none", color: T.danger, fontFamily: T.mono, fontSize: 9, cursor: "pointer" }}
                                    >
                                        Clear Queue
                                    </button>
                                )}
                            </div>

                            {leads.length === 0 ? (
                                <div style={{ padding: "24px 12px", textAlign: "center" }}>
                                    <p style={{ fontFamily: T.mono, fontSize: 10.5, color: T.textMuted, margin: "0 0 10px" }}>
                                        Queue is empty. Add a prospect or pull from your CRM pool.
                                    </p>
                                    <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
                                        <button
                                            onClick={() => setShowQuickAdd(true)}
                                            style={{
                                                padding: "6px 12px", background: T.cyanBg, border: "1px solid rgba(6,182,212,0.35)", borderRadius: 12,
                                                color: T.cyan, fontFamily: T.mono, fontSize: 9.5, fontWeight: 700, cursor: "pointer"
                                            }}
                                        >
                                            + Add Target
                                        </button>
                                        <button
                                            onClick={() => { fetchDbLeads(); setShowDbModal(true); }}
                                            style={{
                                                padding: "6px 12px", background: T.goldMuted, border: `1px solid ${T.goldBorder}`, borderRadius: 12,
                                                color: T.gold, fontFamily: T.mono, fontSize: 9.5, fontWeight: 700, cursor: "pointer"
                                            }}
                                        >
                                            Pull from CRM
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 220, overflowY: "auto" }}>
                                    {leads.map(lead => {
                                        const latest = callResults.find(r => cleanPhone(r.lead_phone) === cleanPhone(lead.phone));
                                        return (
                                            <div key={lead.id} style={{
                                                display: "flex", justifyContent: "space-between", alignItems: "center",
                                                padding: "9px 12px", background: T.surface, border: borderLine, borderRadius: 12
                                            }}>
                                                <div style={{ minWidth: 0 }}>
                                                    <div style={{ fontSize: 12, fontWeight: 600, color: T.text }}>{lead.name}</div>
                                                    <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                                        {lead.company} · {lead.phone}
                                                    </div>
                                                </div>
                                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                                    {latest && <StatusPill status={latest.call_status} stage={latest.agent_stage} />}
                                                    <button
                                                        onClick={() => saveDialerQueue(leads.filter(l => l.id !== lead.id))}
                                                        style={{ background: "transparent", border: "none", color: T.textDim, cursor: "pointer" }}
                                                    >
                                                        <Trash2 size={12} />
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {/* Live Active Operations Monitor */}
                        {activeCalls.length > 0 && (
                            <div style={{ border: "1px solid rgba(6,182,212,0.35)", borderRadius: 12, background: "rgba(6,182,212,0.04)", padding: 16 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                                    <Activity size={13} className="animate-pulse" style={{ color: T.cyan }} />
                                    <span style={{ fontFamily: T.mono, fontSize: 9.5, fontWeight: 700, color: T.cyan, textTransform: "uppercase" }}>
                                        Live Agent Execution Stream ({activeCalls.length})
                                    </span>
                                </div>
                                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                    {activeCalls.slice(0, 4).map(ac => (
                                        <div
                                            key={ac.id}
                                            onClick={() => router.push(`/calls/${ac.id}`)}
                                            style={{
                                                padding: "10px 12px", background: T.card, border: borderLine, borderRadius: 12,
                                                cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center"
                                            }}
                                        >
                                            <div style={{ minWidth: 0 }}>
                                                <div style={{ fontSize: 12, fontWeight: 600, color: T.text }}>{ac.lead_name} · {ac.lead_company || "Target"}</div>
                                                <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textMuted, marginTop: 2 }}>
                                                    Stage: {(ac.agent_stage || ac.call_status).toUpperCase()} · Click to inspect live dialogue
                                                </div>
                                            </div>
                                            <ArrowUpRight size={14} style={{ color: T.cyan }} />
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* ── Call Intelligence Ledger ── */}
                <div style={{ border: borderLine, borderRadius: 14, padding: 20, background: T.card }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, borderBottom: borderLine, paddingBottom: 14, marginBottom: 16 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <SectionLabel>Call Intelligence &amp; BANT Ledger ({filteredResults.length})</SectionLabel>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            {(["all", "active", "high", "booked"] as const).map(tab => (
                                <button
                                    key={tab}
                                    onClick={() => setFilterTab(tab)}
                                    style={{
                                        padding: "5px 10px",
                                        background: filterTab === tab ? T.goldMuted : "transparent",
                                        border: filterTab === tab ? `1px solid ${T.goldBorder}` : borderLine, borderRadius: 8,
                                        color: filterTab === tab ? T.gold : T.textMuted,
                                        fontFamily: T.mono, fontSize: 9, fontWeight: 700, textTransform: "uppercase", cursor: "pointer"
                                    }}
                                >
                                    {tab === "all" ? "All" : tab === "active" ? "Live" : tab === "high" ? "High Intent" : "Booked"}
                                </button>
                            ))}

                            <div style={{ position: "relative" }}>
                                <Search size={12} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: T.textDim }} />
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={e => setSearchQuery(e.target.value)}
                                    placeholder="Filter leads..."
                                    style={{
                                        padding: "5px 10px 5px 28px", background: T.surface, border: borderLine, borderRadius: 8,
                                        color: T.text, fontFamily: T.mono, fontSize: 10, outline: "none", width: 170
                                    }}
                                />
                            </div>

                            <button
                                onClick={fetchCallResults}
                                disabled={isLoadingResults}
                                style={{
                                    padding: "5px 10px", background: "transparent", border: borderLine, borderRadius: 8,
                                    color: T.textMuted, fontFamily: T.mono, fontSize: 9, cursor: "pointer",
                                    display: "flex", alignItems: "center", gap: 5
                                }}
                            >
                                <RefreshCw size={11} className={isLoadingResults ? "animate-spin" : ""} /> Refresh
                            </button>

                            {callResults.length > 5 && (
                                <button
                                    onClick={handleClearHistory}
                                    disabled={isClearingHistory}
                                    style={{
                                        padding: "5px 10px", background: "transparent", border: `1px solid rgba(239,68,68,0.35)`, borderRadius: 8,
                                        color: T.danger, fontFamily: T.mono, fontSize: 9, cursor: "pointer"
                                    }}
                                >
                                    Keep Top 5
                                </button>
                            )}
                        </div>
                    </div>

                    {!filteredResults.length ? (
                        <div style={{ padding: "56px 0", textAlign: "center", color: T.textDim }}>
                            <Phone size={24} style={{ margin: "0 auto 10px", opacity: 0.4 }} />
                            <p style={{ fontFamily: T.mono, fontSize: 11, margin: 0 }}>
                                No call sessions match this filter. Queue a prospect and click Launch AI Agents to start.
                            </p>
                        </div>
                    ) : (
                        <div style={{ overflowX: "auto", border: borderLine, borderRadius: 12 }}>
                            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
                                <thead>
                                    <tr style={{ borderBottom: borderLine }}>
                                        {["Prospect", "Agent Stage", "Interest", "BANT Matrix", "Sentiment", "Meeting", "Inspect"].map((h, i) => (
                                            <th key={i} style={{
                                                padding: "10px 14px", textAlign: i === 6 ? "right" : "left",
                                                fontFamily: T.mono, fontSize: 8.5, fontWeight: 600,
                                                letterSpacing: "0.12em", textTransform: "uppercase", color: T.textDim
                                            }}>{h}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredResults.map(r => (
                                        <tr
                                            key={r.id}
                                            onClick={() => router.push(`/calls/${r.id}`)}
                                            style={{ borderBottom: borderLine, cursor: "pointer" }}
                                        >
                                            <td style={{ padding: "13px 14px" }}>
                                                <div style={{ fontSize: 12.5, fontWeight: 600, color: T.text }}>{r.lead_name}</div>
                                                <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                                    {r.lead_company || "Unknown"} · {r.lead_phone}
                                                </div>
                                                {r.summary_bullets?.[0] && (
                                                    <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textMuted, maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 3 }}>
                                                        {r.summary_bullets[0]}
                                                    </div>
                                                )}
                                            </td>
                                            <td style={{ padding: "13px 14px" }}>
                                                <StatusPill status={r.call_status} stage={r.agent_stage} />
                                            </td>
                                            <td style={{ padding: "13px 14px" }}>
                                                {r.interest_score != null ? <ScoreMeter score={r.interest_score} /> : <span style={{ color: T.textDim, fontFamily: T.mono, fontSize: 10 }}>—</span>}
                                            </td>
                                            <td style={{ padding: "13px 14px" }}>
                                                <BantMiniStrip bant={r.bant_scores} />
                                            </td>
                                            <td style={{ padding: "13px 14px" }}>
                                                <span style={{ fontFamily: T.mono, fontSize: 9.5, color: T.textMuted, textTransform: "uppercase" }}>
                                                    {r.sentiment_label || "—"}
                                                </span>
                                            </td>
                                            <td style={{ padding: "13px 14px" }}>
                                                {r.meeting_scheduled ? (
                                                    <span style={{
                                                        fontFamily: T.mono, fontSize: 9, fontWeight: 700, padding: "2px 7px",
                                                        background: T.upBg, border: "1px solid rgba(16,185,129,0.3)", borderRadius: 8, color: T.up
                                                    }}>BOOKED</span>
                                                ) : (
                                                    <span style={{ fontFamily: T.mono, fontSize: 9.5, color: T.textDim }}>—</span>
                                                )}
                                            </td>
                                            <td style={{ padding: "13px 14px", textAlign: "right" }}>
                                                <span style={{
                                                    padding: "5px 12px", border: borderLine, borderRadius: 8, fontFamily: T.mono, fontSize: 9,
                                                    color: T.gold, textTransform: "uppercase"
                                                }}>
                                                    Inspect →
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>

            {/* ── Quick Add Lead Modal ── */}
            <AnimatePresence>
                {showQuickAdd && (
                    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
                        <motion.form
                            initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }}
                            onSubmit={handleQuickAddLead}
                            style={{ width: "100%", maxWidth: 460, background: T.card, border: borderStrong, borderRadius: 14, padding: 24, display: "flex", flexDirection: "column", gap: 14 }}
                        >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 10 }}>
                                <SectionLabel>Add Target Prospect to AI Queue</SectionLabel>
                                <button type="button" onClick={() => setShowQuickAdd(false)} style={{ background: "transparent", border: "none", color: T.textDim, cursor: "pointer", fontFamily: T.mono, fontSize: 10 }}>CLOSE</button>
                            </div>
                            <input required value={newName} onChange={e => setNewName(e.target.value)} placeholder="Prospect Full Name *" style={{ padding: "9px 12px", background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontSize: 12 }} />
                            <input required value={newPhone} onChange={e => setNewPhone(e.target.value)} placeholder="Phone (+91 9876543210) *" style={{ padding: "9px 12px", background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontSize: 12 }} />
                            <input value={newCompany} onChange={e => setNewCompany(e.target.value)} placeholder="Company Name" style={{ padding: "9px 12px", background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontSize: 12 }} />
                            <input value={newEmail} onChange={e => setNewEmail(e.target.value)} placeholder="Email Address" style={{ padding: "9px 12px", background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontSize: 12 }} />
                            <textarea rows={2} value={newDetails} onChange={e => setNewDetails(e.target.value)} placeholder="Context / Pain points for Pre-Call Strategist..." style={{ padding: "9px 12px", background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontSize: 12 }} />
                            <button type="submit" disabled={addingLead} style={{
                                padding: "10px 16px", background: T.cyanBg, border: "1px solid rgba(6,182,212,0.4)", borderRadius: 12,
                                color: T.cyan, fontFamily: T.mono, fontSize: 10, fontWeight: 700, textTransform: "uppercase", cursor: "pointer"
                            }}>
                                {addingLead ? "Saving..." : "Save & Queue Prospect"}
                            </button>
                        </motion.form>
                    </div>
                )}
            </AnimatePresence>

            {/* ── Pull CRM Leads Modal ── */}
            <AnimatePresence>
                {showDbModal && (
                    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
                        <motion.div
                            initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }}
                            style={{ width: "100%", maxWidth: 680, background: T.card, border: borderStrong, borderRadius: 14, padding: 24, display: "flex", flexDirection: "column", gap: 16 }}
                        >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 10 }}>
                                <SectionLabel>Select CRM Prospects for AI Calling</SectionLabel>
                                <button onClick={() => setShowDbModal(false)} style={{ background: "transparent", border: "none", color: T.textDim, cursor: "pointer", fontFamily: T.mono, fontSize: 10 }}>CLOSE</button>
                            </div>
                            <input value={dbSearchQuery} onChange={e => setDbSearchQuery(e.target.value)} placeholder="Search CRM leads..." style={{ padding: "8px 12px", background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontFamily: T.mono, fontSize: 10.5 }} />
                            <div style={{ maxHeight: 300, overflowY: "auto", border: borderLine, borderRadius: 12 }}>
                                {isLoadingDb ? (
                                    <div style={{ padding: 32, textAlign: "center", fontFamily: T.mono, fontSize: 10, color: T.textDim }}>Loading CRM leads...</div>
                                ) : dbLeads.filter(l =>
                                    l.name.toLowerCase().includes(dbSearchQuery.toLowerCase()) ||
                                    (l.company || "").toLowerCase().includes(dbSearchQuery.toLowerCase())
                                ).map(l => (
                                    <div
                                        key={l.id}
                                        onClick={() => {
                                            const s = new Set(selectedDbLeads);
                                            s.has(l.id) ? s.delete(l.id) : s.add(l.id);
                                            setSelectedDbLeads(s);
                                        }}
                                        style={{
                                            padding: "10px 14px", borderBottom: borderLine, cursor: "pointer",
                                            display: "flex", justifyContent: "space-between", alignItems: "center",
                                            background: selectedDbLeads.has(l.id) ? T.goldMuted : "transparent"
                                        }}
                                    >
                                        <div>
                                            <div style={{ fontSize: 12, fontWeight: 600, color: T.text }}>{l.name}</div>
                                            <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>{l.company || "—"} · {l.phone}</div>
                                        </div>
                                        <input type="checkbox" readOnly checked={selectedDbLeads.has(l.id)} />
                                    </div>
                                ))}
                            </div>
                            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                                <button onClick={() => setShowDbModal(false)} style={{ padding: "7px 14px", background: "transparent", border: borderLine, borderRadius: 12, color: T.textMuted, fontFamily: T.mono, fontSize: 9.5, cursor: "pointer" }}>Cancel</button>
                                <button onClick={pullSelectedLeads} style={{ padding: "7px 14px", background: T.goldMuted, border: `1px solid ${T.goldBorder}`, borderRadius: 12, color: T.gold, fontFamily: T.mono, fontSize: 9.5, fontWeight: 700, cursor: "pointer" }}>
                                    Queue Selected ({selectedDbLeads.size})
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </DashboardLayout>
    );
}
