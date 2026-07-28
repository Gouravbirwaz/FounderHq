"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { ToastProvider } from "@/components/ui/Toast";
import { toast } from "@/components/ui/Toast";
import {
    Phone, Play, Pause, UploadCloud, Trash2, Settings, Database,
    RefreshCw, Loader2, ChevronDown, Search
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
    interest_score?: number;
    interest_level?: string;
    meeting_scheduled?: boolean;
    meeting_link?: string;
    summary_bullets?: string[];
    objections?: string[];
    next_steps?: string[];
    recording_url?: string;
    transcript?: string;
    campaign_id?: string;
    created_at?: string;
    updated_at?: string;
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

// ─── Format Details Helper ───────────────────────────────────────────────────
const formatDetails = (details?: string): string => {
    if (!details) return "—";
    if (details.trim().startsWith("{")) {
        try {
            const parsed = JSON.parse(details);
            return parsed.description || parsed.ai_insight || details;
        } catch (e) {
            return details;
        }
    }
    return details;
};

// ─── Score Meter ──────────────────────────────────────────────────────────────
function ScoreMeter({ score }: { score: number }) {
    const pct = score * 10;
    const color = score >= 7 ? T.up : score >= 4 ? T.warn : "#C46A6A";
    const bg    = score >= 7 ? T.upBg : score >= 4 ? T.warnBg : "rgba(196,106,106,0.08)";
    return (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, minWidth: 56 }}>
            <span style={{ fontFamily: T.mono, fontSize: 13, fontWeight: 500, color }}>{score}/10</span>
            <div style={{ width: 48, height: 3, background: T.border, position: "relative" }}>
                <div style={{ position: "absolute", inset: 0, width: `${pct}%`, background: color, transition: "width 0.4s ease" }} />
            </div>
            <span style={{ fontFamily: T.mono, fontSize: 8, letterSpacing: "0.1em", color: T.textDim, textTransform: "uppercase" }}>
                {score >= 7 ? "High" : score >= 4 ? "Medium" : "Low"}
            </span>
        </div>
    );
}

// ─── Interest Badge ───────────────────────────────────────────────────────────
function InterestBadge({ level }: { level?: string }) {
    const map: Record<string, { color: string; bg: string }> = {
        High:   { color: T.up, bg: T.upBg },
        Medium: { color: T.warn, bg: T.warnBg },
        Low:    { color: "#C46A6A", bg: "rgba(196,106,106,0.08)" },
        None:   { color: T.textDim, bg: T.neutralBg },
    };
    const c = map[level || "None"] ?? map.None;
    return (
        <span style={{
            display: "inline-flex", alignItems: "center", gap: 4,
            padding: "2px 8px", border: `1px solid ${c.color}28`,
            background: c.bg, color: c.color,
            fontFamily: T.mono, fontSize: 9, fontWeight: 500, letterSpacing: "0.06em",
            textTransform: "uppercase",
            borderRadius: "0px"
        }}>
            {level ?? "N/A"}
        </span>
    );
}

// ─── Status Pill ──────────────────────────────────────────────────────────────
function StatusPill({ status }: { status: CallResult["call_status"] }) {
    const map = {
        queued:      { label: "Queued",     color: T.warn, bg: T.warnBg },
        "in-progress":{ label: "Live",      color: "#5B8FE8", bg: "rgba(91,143,232,0.08)" },
        completed:   { label: "Completed",  color: T.up, bg: T.upBg },
        failed:      { label: "Failed",     color: "#C46A6A", bg: "rgba(196,106,106,0.08)" },
    };
    const c = map[status] || { label: status, color: T.textDim, bg: T.neutralBg };
    return (
        <span style={{
            display: "inline-flex", alignItems: "center",
            padding: "2px 8px", border: `1px solid ${c.color}28`,
            background: c.bg, color: c.color,
            fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.08em",
            textTransform: "uppercase",
            borderRadius: "0px"
        }}>
            {status === "in-progress" && (
                <span className="animate-pulse" style={{ display: "inline-block", width: 6, height: 6, marginRight: 6, background: c.color }} />
            )}
            {c.label}
        </span>
    );
}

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

// ─── Col Header ──────────────────────────────────────────────────────────────
function ColHeader({ children, align = "left" }: { children: React.ReactNode; align?: "left" | "right" | "center" }) {
    return (
        <th style={{
            padding: "10px 16px", textAlign: align as any,
            fontFamily: T.mono, fontSize: 8, fontWeight: 600,
            letterSpacing: "0.14em", textTransform: "uppercase",
            color: T.textDim, borderBottom: `1px solid ${T.border}`,
            whiteSpace: "nowrap",
        }}>
            {children}
        </th>
    );
}

// ─── Suffix phone normaliser ──────────────────────────────────────────────────
const cleanPhone = (p?: string): string => {
    if (!p) return "";
    return p.replace(/\D/g, "").slice(-10);
};

// ─── Main Page ───────────────────────────────────────────────────────────────
export default function CallsPage() {
    const router = useRouter();
    const { user, refreshUser } = useAuth();
    const callCredits = user?.call_credits ?? 0;

    const handleTopUp = async () => {
        try {
            await apiFetch("/auth/topup", {
                method: "POST",
                body: JSON.stringify({ amount: 100 })
            });
            await refreshUser();
            toast("success", "Credits Top-Up Successful", "100 calling minutes added to your account!");
        } catch (err: any) {
            toast("error", "Top-Up Failed", err.message);
        }
    };

    const [leads, setLeads]               = useState<Lead[]>([]);
    const [webhookUrl, setWebhookUrl]     = useState("");
    const [searchQuery, setSearchQuery]   = useState("");
    const [pitch, setPitch]               = useState("");
    const [objectives, setObjectives]     = useState("");
    const [callDuration, setCallDuration] = useState(600);

    const [campaignActive, setCampaignActive]   = useState(false);
    const [showUploadModal, setShowUploadModal] = useState(false);
    const [showSettings, setShowSettings]       = useState(false);
    const [modalTab, setModalTab]               = useState<"csv" | "single">("csv");
    const [isLaunching, setIsLaunching]         = useState(false);

    const [singleName, setSingleName]       = useState("");
    const [singleEmail, setSingleEmail]     = useState("");
    const [singlePhone, setSinglePhone]     = useState("");
    const [singleCompany, setSingleCompany] = useState("");
    const [singleInfo, setSingleInfo]       = useState("");

    const [showDbModal, setShowDbModal]           = useState(false);
    const [dbLeads, setDbLeads]                   = useState<any[]>([]);
    const [selectedDbLeads, setSelectedDbLeads]   = useState<Set<string>>(new Set());
    const [isLoadingDb, setIsLoadingDb]           = useState(false);
    const [dbSearchQuery, setDbSearchQuery]       = useState("");

    const [callResults, setCallResults]         = useState<CallResult[]>([]);
    const [isLoadingResults, setIsLoadingResults] = useState(false);
    const [isClearingHistory, setIsClearingHistory] = useState(false);
    const pollRef = useRef<NodeJS.Timeout | null>(null);

    // ── Load ──────────────────────────────────────────────────────────────────
    useEffect(() => {
        if (typeof window !== "undefined") {
            setWebhookUrl(localStorage.getItem("founderhq_webhook_v3") || "");
            setPitch(localStorage.getItem("founderhq_pitch") || "");
            setObjectives(localStorage.getItem("founderhq_objectives") || "");
            const d = localStorage.getItem("founderhq_call_duration");
            if (d) setCallDuration(parseInt(d));
            const q = localStorage.getItem("founderhq_dialer_queue");
            if (q) setLeads(JSON.parse(q));
        }
        fetchDbLeads();
        fetchCallResults();
    }, []);

    const fetchDbLeads = async () => {
        setIsLoadingDb(true);
        try { setDbLeads(await apiFetch("/prospects/leads")); }
        catch (e) { console.error(e); }
        finally { setIsLoadingDb(false); }
    };

    const fetchCallResults = useCallback(async () => {
        setIsLoadingResults(true);
        try { setCallResults(await apiFetch("/prospects/leads/call-results")); }
        catch (e) { console.error(e); }
        finally { setIsLoadingResults(false); }
    }, []);

    const handleClearHistory = async () => {
        if (!confirm("Keep only the 5 most recent calls and delete the rest?")) return;
        setIsClearingHistory(true);
        try {
            const data = await apiFetch("/prospects/leads/call-results/clear-keep-top-5", { method: "DELETE" });
            toast("success", "History Cleared", `Removed ${data.deleted_count} older records.`);
            fetchCallResults();
        } catch (err: any) {
            toast("error", "Failed to Clear", err.message);
        } finally { setIsClearingHistory(false); }
    };

    useEffect(() => {
        if (campaignActive) {
            pollRef.current = setInterval(fetchCallResults, 15000);
        }
        return () => { if (pollRef.current) clearInterval(pollRef.current); };
    }, [campaignActive, fetchCallResults]);

    useEffect(() => {
        if (!campaignActive || callResults.length === 0) return;
        const phones = new Set(leads.map(l => cleanPhone(l.phone)));
        const matching = callResults.filter(r => phones.has(cleanPhone(r.lead_phone)));
        if (matching.length > 0 && matching.every(r => r.call_status === "completed" || r.call_status === "failed") && matching.length >= leads.length) {
            setCampaignActive(false);
            toast("success", "Campaign Complete", "All calls have been processed.");
        }
    }, [callResults, campaignActive, leads]);

    // ── Persist ───────────────────────────────────────────────────────────────
    const saveDialerQueue = (u: Lead[]) => {
        setLeads(u);
        localStorage.setItem("founderhq_dialer_queue", JSON.stringify(u));
    };
    const handleWebhookChange   = (v: string) => { setWebhookUrl(v);   localStorage.setItem("founderhq_webhook_v3", v); };
    const handlePitchChange     = (v: string) => { setPitch(v);        localStorage.setItem("founderhq_pitch", v); };
    const handleObjectivesChange= (v: string) => { setObjectives(v);   localStorage.setItem("founderhq_objectives", v); };
    const handleDurationChange  = (v: number) => { setCallDuration(v); localStorage.setItem("founderhq_call_duration", v.toString()); };

    // ── DB ────────────────────────────────────────────────────────────────────
    const toggleLeadSelection = (id: string) => {
        const s = new Set(selectedDbLeads);
        s.has(id) ? s.delete(id) : s.add(id);
        setSelectedDbLeads(s);
    };

    const pullSelectedLeads = () => {
        if (!selectedDbLeads.size) { toast("error", "None Selected", "Select at least one lead."); return; }
        const pulled: Lead[] = dbLeads.filter(l => selectedDbLeads.has(l.id)).map(l => ({
            id: l.id, name: l.name, phone: l.phone,
            company: l.company || "Unknown", email: l.email || undefined, details: l.details || undefined,
        }));
        const existing = new Set(leads.map(l => l.phone));
        const fresh = pulled.filter(l => !existing.has(l.phone));
        if (!fresh.length) { toast("info", "No New Leads", "All selected leads are already queued."); return; }
        saveDialerQueue([...leads, ...fresh]);
        toast("success", "Leads Added", `${fresh.length} leads moved to dialer queue.`);
        setSelectedDbLeads(new Set());
        setShowDbModal(false);
    };

    const deleteDbLead = async (id: string) => {
        if (!confirm("Permanently delete this lead?")) return;
        try {
            await apiFetch(`/prospects/leads/${id}`, { method: "DELETE" });
            toast("success", "Deleted", "Lead removed.");
            setDbLeads(p => p.filter(l => l.id !== id));
            const s = new Set(selectedDbLeads); s.delete(id); setSelectedDbLeads(s);
        } catch (err: any) { toast("error", "Delete Failed", err.message); }
    };

    const clearDbLeads = async () => {
        if (!confirm("Delete ALL leads from the database? This cannot be undone.")) return;
        try {
            await apiFetch("/prospects/leads", { method: "DELETE" });
            toast("success", "Database Cleared", "All leads removed.");
            setDbLeads([]); setSelectedDbLeads(new Set());
        } catch (err: any) { toast("error", "Clear Failed", err.message); }
    };

    // ── CSV Upload ────────────────────────────────────────────────────────────
    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async (evt) => {
            const text = evt.target?.result as string;
            if (!text) { toast("error", "Empty File", "The CSV file is empty."); return; }
            const lines = text.split(/\r?\n/);
            const headers = lines[0].split(",").map(h => h.trim().toLowerCase().replace(/^["']|["']$/g, ""));
            const ni = headers.indexOf("name"), pi = headers.indexOf("phone");
            const ei = headers.indexOf("email");
            const ci = headers.findIndex(h => h.includes("company") || h.includes("organization"));
            const ii = headers.findIndex(h => h.includes("info") || h.includes("note") || h.includes("detail"));
            if (ni === -1 || pi === -1) { toast("error", "Format Error", "CSV must include 'name' and 'phone' columns."); return; }
            const payload: any[] = [];
            for (let i = 1; i < lines.length; i++) {
                const line = lines[i].trim(); if (!line) continue;
                const cols = line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/).map(c => c.trim().replace(/^["']|["']$/g, ""));
                if (cols[ni] && cols[pi]) payload.push({ name: cols[ni], phone: cols[pi], company: ci !== -1 && cols[ci] ? cols[ci] : "Unknown", email: ei !== -1 && cols[ei] ? cols[ei] : null, details: ii !== -1 && cols[ii] ? cols[ii] : null });
            }
            if (!payload.length) { toast("error", "No Valid Rows", "No rows with name and phone found."); return; }
            try {
                await apiFetch("/prospects/leads/bulk", { method: "POST", body: JSON.stringify({ leads: payload }) });
                toast("success", "Upload Complete", `${payload.length} leads saved.`);
                setShowUploadModal(false); fetchDbLeads(); setShowDbModal(true);
            } catch (err: any) { toast("error", "Upload Failed", err.message); }
        };
        reader.readAsText(file);
    };

    // ── Single Lead ───────────────────────────────────────────────────────────
    const handleAddSingleLead = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!singleName.trim() || !singlePhone.trim()) { toast("error", "Required Fields", "Name and phone are required."); return; }
        try {
            await apiFetch("/prospects/leads", { method: "POST", body: JSON.stringify({ name: singleName.trim(), phone: singlePhone.trim(), company: singleCompany.trim() || "Unknown", email: singleEmail.trim() || null, details: singleInfo.trim() || null }) });
            toast("success", "Lead Saved", `${singleName} added to database.`);
            setSingleName(""); setSingleEmail(""); setSinglePhone(""); setSingleCompany(""); setSingleInfo("");
            setShowUploadModal(false); fetchDbLeads(); setShowDbModal(true);
        } catch (err: any) { toast("error", "Failed", err.message); }
    };

    // ── Campaign ──────────────────────────────────────────────────────────────
    const launchCampaign = async () => {
        if (!leads.length)        { toast("error", "No Leads",     "Add leads to the queue first."); return; }
        if (callCredits <= 0)     { toast("error", "Insufficient Credits", "Please buy more calling minutes to start campaigns."); return; }
        if (!webhookUrl.trim())   { toast("error", "Webhook Missing", "Set your n8n webhook URL in settings."); setShowSettings(true); return; }
        if (!pitch.trim())        { toast("error", "Pitch Missing",   "Define the agent pitch in settings."); setShowSettings(true); return; }
        if (!objectives.trim())   { toast("error", "Objectives Missing", "Set campaign objectives in settings."); setShowSettings(true); return; }
        setIsLaunching(true);
        try {
            const res = await apiFetch("/prospects/leads/call-campaign", { method: "POST", body: JSON.stringify({ pitch: pitch.trim(), objectives: objectives.trim(), callDuration, webhookUrl: webhookUrl.trim(), leadIds: leads.map(l => l.id) }) });
            if (res.status === "success") {
                setCampaignActive(true);
                toast("success", "Campaign Live", `${res.leads_queued} calls dispatched via n8n.`);
                fetchCallResults();
            } else { toast("error", "Launch Failed", "n8n returned an error."); }
        } catch (err: any) { toast("error", "Error", err.message); }
        finally { setIsLaunching(false); }
    };

    const stopCampaign = () => {
        setCampaignActive(false);
        if (pollRef.current) clearInterval(pollRef.current);
        toast("info", "Monitoring Paused", "Active calls will complete independently.");
    };

    const clearQueue = () => {
        if (confirm("Clear the entire dialer queue?")) { saveDialerQueue([]); toast("success", "Queue Cleared", ""); }
    };

    // ── Stats ─────────────────────────────────────────────────────────────────
    const completedResults = callResults.filter(r => r.call_status === "completed");
    const meetingsBooked   = callResults.filter(r => r.meeting_scheduled).length;
    const highInterest     = callResults.filter(r => r.interest_level === "High").length;
    const avgScore = completedResults.length
        ? Math.round(completedResults.reduce((s, r) => s + (r.interest_score || 0), 0) / completedResults.length * 10) / 10
        : 0;

    const filteredResults = callResults.filter(r =>
        r.lead_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (r.lead_company || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.lead_phone.includes(searchQuery)
    );

    const borderLine  = `1px solid ${T.border}`;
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
                                FOUNDERHQ · OUTREACH
                            </p>
                            <h1 style={{ fontSize: 22, fontWeight: 600, color: T.text, margin: 0, letterSpacing: "-0.02em" }}>
                                AI Dialer Command
                            </h1>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            {/* Dialer Credits indicator */}
                            <div style={{ display: "flex", alignItems: "center", gap: 10, marginRight: 12, borderRight: `1px solid ${T.border}`, paddingRight: 16 }}>
                                <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textMuted, letterSpacing: "0.08em" }}>
                                    CALL CREDITS: <strong style={{ color: callCredits > 0 ? T.gold : "#C46A6A" }}>{callCredits.toFixed(1)} MIN</strong>
                                </span>
                                <button
                                    onClick={handleTopUp}
                                    style={{
                                        background: "transparent",
                                        border: `1px solid ${T.gold}50`,
                                        color: T.gold,
                                        fontFamily: T.mono,
                                        fontSize: 8,
                                        fontWeight: 600,
                                        padding: "3px 8px",
                                        cursor: "pointer",
                                        textTransform: "uppercase",
                                        letterSpacing: "0.06em",
                                        borderRadius: "0px",
                                        transition: "all 0.15s"
                                    }}
                                    onMouseEnter={e => e.currentTarget.style.background = T.goldMuted}
                                    onMouseLeave={e => e.currentTarget.style.background = "transparent"}
                                >
                                    Top Up
                                </button>
                            </div>

                            <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, letterSpacing: "0.1em" }}>
                                {campaignActive ? "MONITORING ACTIVE" : "IDLE"}
                            </span>
                            {campaignActive ? (
                                <button onClick={stopCampaign}
                                    style={{
                                        display: "flex", alignItems: "center", gap: 7,
                                        padding: "7px 16px", background: "transparent",
                                        border: `1px solid #C46A6A50`, color: "#C46A6A",
                                        fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                        letterSpacing: "0.12em", textTransform: "uppercase",
                                        cursor: "pointer", transition: "all 0.15s",
                                        borderRadius: "0px"
                                    }}
                                    onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = "rgba(196,106,106,0.08)"; }}
                                    onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                                >
                                    <Pause size={11} />
                                    Pause Monitoring
                                </button>
                            ) : (
                                <button onClick={launchCampaign} disabled={isLaunching}
                                    style={{
                                        display: "flex", alignItems: "center", gap: 7,
                                        padding: "7px 16px", background: "transparent",
                                        border: `1px solid ${T.up}50`, color: T.up,
                                        fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                        letterSpacing: "0.12em", textTransform: "uppercase",
                                        cursor: isLaunching ? "not-allowed" : "pointer",
                                        opacity: isLaunching ? 0.35 : 1, transition: "all 0.15s",
                                        borderRadius: "0px"
                                    }}
                                    onMouseEnter={e => { if (!isLaunching) (e.currentTarget as HTMLButtonElement).style.background = T.upBg; }}
                                    onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                                >
                                    {isLaunching ? <Loader2 size={11} className="animate-spin" /> : <Play size={11} />}
                                    {isLaunching ? "Launching..." : "Launch Campaign"}
                                </button>
                            )}
                            <button onClick={() => setShowUploadModal(true)}
                                style={{
                                    display: "flex", alignItems: "center", gap: 7,
                                    padding: "7px 16px", background: "transparent",
                                    border: `1px solid ${T.borderStrong}`, color: T.textMuted,
                                    fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                    letterSpacing: "0.12em", textTransform: "uppercase",
                                    cursor: "pointer", transition: "all 0.15s",
                                    borderRadius: "0px"
                                }}
                                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = "rgba(255,255,255,0.04)"; }}
                                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                            >
                                <UploadCloud size={11} />
                                Upload CSV
                            </button>
                            <button onClick={() => { fetchDbLeads(); setShowDbModal(true); }}
                                style={{
                                    display: "flex", alignItems: "center", gap: 7,
                                    padding: "7px 16px", background: "transparent",
                                    border: `1px solid ${T.goldBorder}`, color: T.gold,
                                    fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                    letterSpacing: "0.12em", textTransform: "uppercase",
                                    cursor: "pointer", transition: "all 0.15s",
                                    borderRadius: "0px"
                                }}
                                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = T.goldMuted; }}
                                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                            >
                                <Database size={11} />
                                Pull from DB
                            </button>
                        </div>
                    </div>
                </div>

                {/* ── Mission Status Bar ── */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 1, background: T.border, border: borderLine, marginBottom: 20 }}>
                    {[
                        { label: "Queued", value: leads.length, sub: `${callResults.filter(r => r.call_status === "queued").length} pending in n8n`, color: T.gold },
                        { label: "Completed", value: completedResults.length, sub: "Across all campaigns", color: "#5B8FE8" },
                        { label: "Meetings Booked", value: meetingsBooked, sub: "Auto-scheduled via Calendar", color: T.up },
                        { label: "Avg. Interest", value: `${avgScore}/10`, sub: `${highInterest} high-intent prospects`, color: T.warn },
                    ].map((stat, i) => (
                        <div key={i} style={{ background: T.card, padding: "20px 24px", display: "flex", flexDirection: "column", gap: 6 }}>
                            <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                {stat.label}
                            </span>
                            <p style={{ fontSize: 24, fontWeight: 600, color: stat.color, margin: "4px 0 2px" }}>
                                {stat.value}
                            </p>
                            <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textMuted }}>
                                {stat.sub}
                            </span>
                        </div>
                    ))}
                </div>

                {/* ── Toolbar ── */}
                <div style={{ border: borderLine, padding: 20, marginBottom: 20 }}>
                    <div style={{ display: "flex", gap: 8 }}>
                        <div style={{ flex: 1, position: "relative" }}>
                            <Search size={13} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: T.textDim, pointerEvents: "none" }} />
                            <input type="text" value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                                placeholder="Search by name, company, or phone…"
                                style={{
                                    width: "100%", paddingLeft: 36, paddingRight: 14, paddingTop: 9, paddingBottom: 9,
                                    background: "transparent", border: borderLine,
                                    fontFamily: T.mono, fontSize: 11, color: T.text,
                                    outline: "none", letterSpacing: "0.02em",
                                    borderRadius: "0px"
                                }} />
                        </div>
                        <button onClick={() => fetchCallResults()} disabled={isLoadingResults}
                            style={{
                                padding: "9px 16px", background: "transparent", border: borderLine,
                                color: T.textMuted, fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                letterSpacing: "0.12em", textTransform: "uppercase",
                                cursor: isLoadingResults ? "not-allowed" : "pointer", opacity: isLoadingResults ? 0.5 : 1,
                                display: "flex", alignItems: "center", gap: 6, transition: "all 0.15s",
                                borderRadius: "0px"
                            }}
                            onMouseEnter={e => { if (!isLoadingResults) (e.currentTarget as HTMLButtonElement).style.borderColor = T.borderStrong; }}
                            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.border; }}
                        >
                            <RefreshCw size={11} className={isLoadingResults ? "animate-spin" : ""} />
                            Refresh
                        </button>
                        <button onClick={() => setShowSettings(!showSettings)}
                            style={{
                                padding: "9px 16px",
                                background: showSettings ? T.goldMuted : "transparent",
                                border: `1px solid ${showSettings ? T.gold : T.border}`,
                                color: showSettings ? T.gold : T.textMuted,
                                fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                letterSpacing: "0.12em", textTransform: "uppercase",
                                cursor: "pointer", transition: "all 0.15s",
                                borderRadius: "0px"
                            }}
                            onMouseEnter={e => { if (!showSettings) (e.currentTarget as HTMLButtonElement).style.borderColor = T.gold; }}
                            onMouseLeave={e => { if (!showSettings) (e.currentTarget as HTMLButtonElement).style.borderColor = T.border; }}
                        >
                            {showSettings ? "Close Settings" : "Settings"}
                        </button>
                    </div>
                </div>

                {/* ── Campaign Settings ── */}
                <AnimatePresence>
                    {showSettings && (
                        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                            <div style={{ border: borderLine, borderTop: "none", padding: 20, background: T.card, marginBottom: 20 }}>
                                <div style={{ marginBottom: 16 }}>
                                    <SectionLabel>Campaign Configuration</SectionLabel>
                                </div>
                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
                                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                        <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                            Agent Pitch Script
                                        </span>
                                        <textarea rows={5} value={pitch} onChange={e => handlePitchChange(e.target.value)}
                                            placeholder="You are Alex, an AI representative for FounderHQ..."
                                            style={{
                                                width: "100%", padding: "10px 12px", background: "transparent", border: borderLine,
                                                fontFamily: T.mono, fontSize: 10, color: T.text, outline: "none", resize: "none", lineHeight: 1.5,
                                                borderRadius: "0px"
                                            }} />
                                    </div>

                                    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                            <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                                Primary Objective
                                            </span>
                                            <input type="text" value={objectives} onChange={e => handleObjectivesChange(e.target.value)}
                                                placeholder="e.g. Schedule a discovery call with the founder"
                                                style={{
                                                    width: "100%", padding: "8px 12px", background: "transparent", border: borderLine,
                                                    fontFamily: T.mono, fontSize: 10, color: T.text, outline: "none",
                                                    borderRadius: "0px"
                                                }} />
                                        </div>

                                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                                <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                                    Max Duration
                                                </span>
                                                <div style={{ position: "relative" }}>
                                                    <select value={callDuration} onChange={e => handleDurationChange(parseInt(e.target.value))}
                                                        style={{
                                                            width: "100%", appearance: "none", WebkitAppearance: "none",
                                                            background: "transparent", border: borderLine,
                                                            color: T.text, fontFamily: T.mono, fontSize: 10, fontWeight: 500,
                                                            padding: "8px 28px 8px 10px", outline: "none", cursor: "pointer",
                                                            borderRadius: "0px"
                                                        }}>
                                                        <option value={300} style={{ background: "var(--card-bg, #0E1219)", color: "var(--text-primary)" }}>5 minutes</option>
                                                        <option value={600} style={{ background: "var(--card-bg, #0E1219)", color: "var(--text-primary)" }}>10 minutes</option>
                                                        <option value={900} style={{ background: "var(--card-bg, #0E1219)", color: "var(--text-primary)" }}>15 minutes</option>
                                                        <option value={1200} style={{ background: "var(--card-bg, #0E1219)", color: "var(--text-primary)" }}>20 minutes</option>
                                                    </select>
                                                    <ChevronDown size={10} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", color: T.textDim, pointerEvents: "none" }} />
                                                </div>
                                            </div>
                                            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                                <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                                    Webhook URL
                                                </span>
                                                <input type="url" value={webhookUrl} onChange={e => handleWebhookChange(e.target.value)}
                                                    placeholder="https://n8n.example.com/webhook/..."
                                                    style={{
                                                        width: "100%", padding: "8px 12px", background: "transparent", border: borderLine,
                                                        fontFamily: T.mono, fontSize: 10, color: T.text, outline: "none",
                                                        borderRadius: "0px"
                                                    }} />
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div style={{ display: "flex", gap: 16, marginTop: 16, paddingTop: 16, borderTop: borderLine }}>
                                    {[
                                        { label: "Webhook", ok: !!webhookUrl },
                                        { label: "Pitch",   ok: !!pitch },
                                        { label: "Objective", ok: !!objectives },
                                    ].map(({ label, ok }) => (
                                        <div key={label} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                            <span style={{ width: 6, height: 6, background: ok ? T.up : "#C46A6A" }} />
                                            <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.1em", color: T.textDim, textTransform: "uppercase" }}>
                                                {label}: {ok ? "Ready" : "Missing"}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* ── Dialer Queue ── */}
                {leads.length > 0 && (
                    <div style={{ border: borderLine, padding: 20, background: T.card, marginBottom: 20 }}>
                        <div style={{ display: "flex", justifyItems: "center", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 12, marginBottom: 16 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                <SectionLabel>Dialer Queue</SectionLabel>
                                <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, background: T.border, padding: "2px 8px" }}>
                                    {leads.length} leads
                                </span>
                                {campaignActive && (
                                    <span style={{ fontFamily: T.mono, fontSize: 8, color: T.gold, background: T.goldMuted, border: `1px solid ${T.goldBorder}`, padding: "2px 8px", display: "inline-flex", alignItems: "center", gap: 4 }}>
                                        <Loader2 size={8} className="animate-spin" /> Live via n8n
                                    </span>
                                )}
                            </div>
                            <button onClick={clearQueue} disabled={campaignActive}
                                style={{
                                    padding: "5px 12px", background: "transparent",
                                    border: `1px solid #C46A6A50`, color: "#C46A6A",
                                    fontFamily: T.mono, fontSize: 8, fontWeight: 600,
                                    letterSpacing: "0.1em", textTransform: "uppercase",
                                    cursor: campaignActive ? "not-allowed" : "pointer",
                                    opacity: campaignActive ? 0.35 : 1, transition: "all 0.15s",
                                    borderRadius: "0px"
                                }}
                                onMouseEnter={e => { if (!campaignActive) (e.currentTarget as HTMLButtonElement).style.background = "rgba(196,106,106,0.08)"; }}
                                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                            >
                                Clear Queue
                            </button>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 10, maxHeight: 200, overflowY: "auto" }}>
                            {leads.map(lead => {
                                const result = callResults.find(r => cleanPhone(r.lead_phone) === cleanPhone(lead.phone));
                                const dotColor = result?.call_status === "completed" ? T.up
                                    : result?.call_status === "in-progress" ? "#5B8FE8"
                                    : result?.call_status === "queued" ? T.warn
                                    : T.textDim;
                                return (
                                    <div key={lead.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", border: borderLine, background: "transparent" }}>
                                        <div style={{ minWidth: 0 }}>
                                            <p style={{ fontSize: 12, fontWeight: 500, color: T.text, margin: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{lead.name}</p>
                                            <p style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, margin: "2px 0 0" }}>{lead.company} · {lead.phone}</p>
                                        </div>
                                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
                                            <span style={{ width: 6, height: 6, background: dotColor }} />
                                            <button onClick={() => { saveDialerQueue(leads.filter(l => l.id !== lead.id)); }} disabled={campaignActive}
                                                style={{
                                                    width: 24, height: 24, display: "flex", alignItems: "center", justifyContent: "center",
                                                    background: "transparent", border: borderLine, color: T.textDim, cursor: campaignActive ? "not-allowed" : "pointer",
                                                    opacity: campaignActive ? 0.35 : 1, transition: "all 0.15s",
                                                    borderRadius: "0px"
                                                }}
                                                onMouseEnter={e => { if (!campaignActive) { (e.currentTarget as HTMLButtonElement).style.borderColor = "#C46A6A"; (e.currentTarget as HTMLButtonElement).style.color = "#C46A6A"; } }}
                                                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.border; (e.currentTarget as HTMLButtonElement).style.color = T.textDim; }}
                                            >
                                                <Trash2 size={10} />
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* ── Call Results ── */}
                <div style={{ border: borderLine, padding: 20, background: T.card, marginBottom: 20 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 12, marginBottom: 16 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <SectionLabel>Call Results</SectionLabel>
                            <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, background: T.border, padding: "2px 8px" }}>
                                {filteredResults.length}
                            </span>
                        </div>
                        {callResults.length > 5 && (
                            <button onClick={handleClearHistory} disabled={isClearingHistory}
                                style={{
                                    padding: "5px 12px", background: "transparent",
                                    border: `1px solid #C46A6A50`, color: "#C46A6A",
                                    fontFamily: T.mono, fontSize: 8, fontWeight: 600,
                                    letterSpacing: "0.1em", textTransform: "uppercase",
                                    cursor: isClearingHistory ? "not-allowed" : "pointer",
                                    opacity: isClearingHistory ? 0.35 : 1, transition: "all 0.15s",
                                    borderRadius: "0px"
                                }}
                                onMouseEnter={e => { if (!isClearingHistory) (e.currentTarget as HTMLButtonElement).style.background = "rgba(196,106,106,0.08)"; }}
                                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                            >
                                {isClearingHistory ? <Loader2 size={10} className="animate-spin" /> : "Keep Top 5"}
                            </button>
                        )}
                    </div>

                    {isLoadingResults && !callResults.length ? (
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "64px 0", gap: 14 }}>
                            <RefreshCw size={20} style={{ color: T.gold }} className="animate-spin" />
                            <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, letterSpacing: "0.12em", textTransform: "uppercase" }}>
                                Loading call records…
                            </span>
                        </div>
                    ) : !filteredResults.length ? (
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "64px 0", gap: 12 }}>
                            <Phone size={22} style={{ color: T.textDim }} />
                            <p style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 600, color: T.textMuted, letterSpacing: "0.1em", textTransform: "uppercase", margin: 0 }}>
                                No call results yet
                            </p>
                            <p style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textAlign: "center", maxWidth: 380, lineHeight: 1.7, margin: 0 }}>
                                Pull leads from the database, configure your campaign settings, and launch to begin.
                            </p>
                        </div>
                    ) : (
                        <div style={{ border: borderLine, overflow: "hidden" }}>
                            <div style={{ overflowX: "auto" }}>
                                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 820 }}>
                                    <thead>
                                        <tr>
                                            <ColHeader>Lead</ColHeader>
                                            <ColHeader>Status</ColHeader>
                                            <ColHeader align="center">Interest Score</ColHeader>
                                            <ColHeader>Interest Level</ColHeader>
                                            <ColHeader>Meeting</ColHeader>
                                            <ColHeader align="right">Action</ColHeader>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredResults.map(result => (
                                            <tr key={result.id} onClick={() => router.push(`/calls/${result.id}`)}
                                                style={{ borderBottom: borderLine, cursor: "pointer", transition: "background 0.12s" }}
                                                onMouseEnter={e => (e.currentTarget.style.background = T.goldMuted)}
                                                onMouseLeave={e => (e.currentTarget.style.background = "transparent")}
                                            >
                                                {/* Lead info */}
                                                <td style={{ padding: "14px 16px" }}>
                                                    <div>
                                                        <p style={{ fontSize: 12, fontWeight: 500, color: T.text, margin: "0 0 3px" }}>
                                                            {result.lead_name}
                                                        </p>
                                                        <p style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, margin: 0 }}>
                                                            {result.lead_company || "Unknown Company"} · {result.lead_phone}
                                                        </p>
                                                        {result.summary_bullets?.[0] && (
                                                            <p style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, fontStyle: "italic", marginTop: 4, maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                                                "{result.summary_bullets[0]}"
                                                            </p>
                                                        )}
                                                    </div>
                                                </td>

                                                {/* Call status */}
                                                <td style={{ padding: "14px 16px" }}>
                                                    <StatusPill status={result.call_status} />
                                                </td>

                                                {/* Interest score */}
                                                <td style={{ padding: "14px 16px", textAlign: "center" }}>
                                                    {result.interest_score != null ? (
                                                        <ScoreMeter score={result.interest_score} />
                                                    ) : (
                                                        <span style={{ fontFamily: T.mono, fontSize: 10, color: T.textDim }}>–</span>
                                                    )}
                                                </td>

                                                {/* Interest level */}
                                                <td style={{ padding: "14px 16px" }}>
                                                    <InterestBadge level={result.interest_level} />
                                                </td>

                                                {/* Meeting Booked */}
                                                <td style={{ padding: "14px 16px" }}>
                                                    {result.meeting_scheduled ? (
                                                        <span style={{
                                                            display: "inline-flex", alignItems: "center",
                                                            padding: "2px 8px", border: `1px solid ${T.up}28`,
                                                            background: T.upBg, color: T.up,
                                                            fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.06em",
                                                            textTransform: "uppercase",
                                                            borderRadius: "0px"
                                                        }}>
                                                            Booked
                                                        </span>
                                                    ) : (
                                                        <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>–</span>
                                                    )}
                                                </td>

                                                {/* Actions */}
                                                <td style={{ padding: "14px 16px", textAlign: "right" }} onClick={e => e.stopPropagation()}>
                                                    <button onClick={() => router.push(`/calls/${result.id}`)}
                                                        style={{
                                                            padding: "5px 14px", background: "transparent", border: borderLine,
                                                            color: T.textMuted, fontFamily: T.mono,
                                                            fontSize: 9, letterSpacing: "0.1em", textTransform: "uppercase",
                                                            cursor: "pointer", transition: "all 0.15s",
                                                            borderRadius: "0px"
                                                        }}
                                                        onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.gold; (e.currentTarget as HTMLButtonElement).style.color = T.gold; }}
                                                        onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.border; (e.currentTarget as HTMLButtonElement).style.color = T.textMuted; }}
                                                    >
                                                        View Detail
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* ── Upload Leads Modal ── */}
            <AnimatePresence>
                {showUploadModal && (
                    <>
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setShowUploadModal(false)}
                            style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", backdropFilter: "blur(4px)", zIndex: 100 }} />
                        <div style={{ position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", zIndex: 101, pointerEvents: "none" }}>
                            <motion.div initial={{ opacity: 0, scale: 0.97, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97, y: 12 }} transition={{ type: "spring", duration: 0.3 }}
                                style={{
                                    pointerEvents: "auto",
                                    width: "90%", maxWidth: 440, padding: 24, background: T.card, border: borderStrong,
                                    boxShadow: "0 20px 40px rgba(0,0,0,0.5)", display: "flex", flexDirection: "column", gap: 20,
                                    borderRadius: "0px"
                                }}
                            >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 12 }}>
                                <div>
                                    <SectionLabel>Lead Ingestion</SectionLabel>
                                    <h3 style={{ fontSize: 16, fontWeight: 600, color: T.text, margin: "4px 0 0" }}>
                                        Add Leads
                                    </h3>
                                </div>
                                <button type="button" onClick={() => setShowUploadModal(false)}
                                    style={{ background: "transparent", border: "none", color: T.textDim, fontFamily: T.mono, fontSize: 9, fontWeight: 600, cursor: "pointer", borderRadius: "0px" }}
                                    onMouseEnter={e => { e.currentTarget.style.color = T.text; }}
                                    onMouseLeave={e => { e.currentTarget.style.color = T.textDim; }}
                                >
                                    CLOSE
                                </button>
                            </div>

                            <div style={{ display: "flex", borderBottom: borderLine, gap: 4 }}>
                                {([
                                    { key: "csv", label: "Import CSV" },
                                    { key: "single", label: "Single Lead" }
                                ] as const).map(tab => (
                                    <button key={tab.key} type="button" onClick={() => setModalTab(tab.key)}
                                        style={{
                                            padding: "8px 16px", background: "transparent", border: "none",
                                            borderBottom: modalTab === tab.key ? `1px solid ${T.gold}` : "1px solid transparent",
                                            marginBottom: -1, cursor: "pointer",
                                            fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                            letterSpacing: "0.1em", textTransform: "uppercase",
                                            color: modalTab === tab.key ? T.gold : T.textDim,
                                            borderRadius: "0px"
                                        }}>
                                        {tab.label}
                                    </button>
                                ))}
                            </div>

                            {modalTab === "csv" ? (
                                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                                    <div style={{ padding: 12, border: `1px solid ${T.warn}30`, background: T.warnBg, color: T.warn, fontFamily: T.mono, fontSize: 9, lineHeight: 1.6 }}>
                                        <p style={{ fontWeight: 600, margin: "0 0 4px" }}>FORMAT REQUIREMENTS</p>
                                        <p style={{ margin: 0 }}>Required columns: <strong>name</strong>, <strong>phone</strong> (with country code).</p>
                                        <p style={{ margin: "2px 0 0" }}>Optional: <strong>email</strong>, <strong>company</strong>, additional details.</p>
                                    </div>
                                    <label style={{
                                        border: `2px dashed ${T.border}`, padding: "32px 16px",
                                        textAlign: "center", cursor: "pointer", display: "flex", flexDirection: "column",
                                        alignItems: "center", gap: 8, background: "rgba(255,255,255,0.01)", transition: "border-color 0.2s",
                                        borderRadius: "0px"
                                    }}
                                        onMouseEnter={e => { e.currentTarget.style.borderColor = T.gold; }}
                                        onMouseLeave={e => { e.currentTarget.style.borderColor = T.border; }}
                                    >
                                        <UploadCloud size={20} style={{ color: T.textDim }} />
                                        <span style={{ fontFamily: T.mono, fontSize: 10, color: T.textMuted }}>Drop CSV file or click to browse</span>
                                        <input type="file" accept=".csv" onChange={handleFileChange} style={{ display: "none" }} />
                                    </label>
                                </div>
                            ) : (
                                <form onSubmit={handleAddSingleLead} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                        <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, color: T.textDim, textTransform: "uppercase" }}>Full Name *</span>
                                        <input type="text" required value={singleName} onChange={e => setSingleName(e.target.value)}
                                            placeholder="Rahul Sharma"
                                            style={{
                                                width: "100%", padding: "8px 12px", background: "transparent", border: borderLine,
                                                fontFamily: T.mono, fontSize: 10, color: T.text, outline: "none",
                                                borderRadius: "0px"
                                            }} />
                                    </div>
                                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                            <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, color: T.textDim, textTransform: "uppercase" }}>Phone *</span>
                                            <input type="text" required value={singlePhone} onChange={e => setSinglePhone(e.target.value)}
                                                placeholder="+91 99999 88888"
                                                style={{
                                                    width: "100%", padding: "8px 12px", background: "transparent", border: borderLine,
                                                    fontFamily: T.mono, fontSize: 10, color: T.text, outline: "none",
                                                    borderRadius: "0px"
                                                }} />
                                        </div>
                                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                            <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, color: T.textDim, textTransform: "uppercase" }}>Email</span>
                                            <input type="email" value={singleEmail} onChange={e => setSingleEmail(e.target.value)}
                                                placeholder="email@domain.com"
                                                style={{
                                                    width: "100%", padding: "8px 12px", background: "transparent", border: borderLine,
                                                    fontFamily: T.mono, fontSize: 10, color: T.text, outline: "none",
                                                    borderRadius: "0px"
                                                }} />
                                        </div>
                                    </div>
                                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                        <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, color: T.textDim, textTransform: "uppercase" }}>Company</span>
                                        <input type="text" value={singleCompany} onChange={e => setSingleCompany(e.target.value)}
                                            placeholder="ZetaTech Laboratories"
                                            style={{
                                                width: "100%", padding: "8px 12px", background: "transparent", border: borderLine,
                                                fontFamily: T.mono, fontSize: 10, color: T.text, outline: "none",
                                                borderRadius: "0px"
                                            }} />
                                    </div>
                                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                        <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, color: T.textDim, textTransform: "uppercase" }}>Additional Notes</span>
                                        <textarea rows={2} value={singleInfo} onChange={e => setSingleInfo(e.target.value)}
                                            placeholder="Raising seed round, warm intro from..."
                                            style={{
                                                width: "100%", padding: "8px 12px", background: "transparent", border: borderLine,
                                                fontFamily: T.mono, fontSize: 10, color: T.text, outline: "none", resize: "none",
                                                borderRadius: "0px"
                                            }} />
                                    </div>
                                    <div style={{ display: "flex", gap: 10, justifyItems: "flex-end", justifyContent: "flex-end", marginTop: 12, paddingTop: 12, borderTop: borderLine }}>
                                        <button type="button" onClick={() => setShowUploadModal(false)}
                                            style={{
                                                padding: "6px 14px", background: "transparent", border: borderLine,
                                                color: T.textDim, fontFamily: T.mono, fontSize: 9, fontWeight: 600, cursor: "pointer",
                                                borderRadius: "0px"
                                            }}
                                            onMouseEnter={e => { e.currentTarget.style.color = T.text; }}
                                            onMouseLeave={e => { e.currentTarget.style.color = T.textDim; }}
                                        >
                                            Cancel
                                        </button>
                                        <button type="submit"
                                            style={{
                                                padding: "6px 14px", background: "transparent", border: `1px solid ${T.goldBorder}`,
                                                color: T.gold, fontFamily: T.mono, fontSize: 9, fontWeight: 600, cursor: "pointer",
                                                borderRadius: "0px"
                                            }}
                                            onMouseEnter={e => { e.currentTarget.style.background = T.goldMuted; }}
                                            onMouseLeave={e => { e.currentTarget.style.background = "transparent"; }}
                                        >
                                            Save Lead
                                        </button>
                                    </div>
                                </form>
                            )}
                        </motion.div>
                    </div>
                    </>
                )}
            </AnimatePresence>

            {/* ── Database Manager Modal ── */}
            <AnimatePresence>
                {showDbModal && (
                    <>
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setShowDbModal(false)}
                            style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", backdropFilter: "blur(4px)", zIndex: 100 }} />
                        <div style={{ position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", zIndex: 101, pointerEvents: "none" }}>
                            <motion.div initial={{ opacity: 0, scale: 0.97, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97, y: 12 }} transition={{ type: "spring", duration: 0.3 }}
                                style={{
                                    pointerEvents: "auto",
                                    width: "90%", maxWidth: 680, padding: 24, background: T.card, border: borderStrong,
                                    boxShadow: "0 20px 40px rgba(0,0,0,0.5)", display: "flex", flexDirection: "column", gap: 20,
                                    borderRadius: "0px"
                                }}
                            >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 12 }}>
                                <div>
                                    <SectionLabel>Database</SectionLabel>
                                    <h3 style={{ fontSize: 16, fontWeight: 600, color: T.text, margin: "4px 0 0" }}>
                                        Leads Manager
                                    </h3>
                                </div>
                                <button type="button" onClick={() => setShowDbModal(false)}
                                    style={{ background: "transparent", border: "none", color: T.textDim, fontFamily: T.mono, fontSize: 9, fontWeight: 600, cursor: "pointer", borderRadius: "0px" }}
                                    onMouseEnter={e => { e.currentTarget.style.color = T.text; }}
                                    onMouseLeave={e => { e.currentTarget.style.color = T.textDim; }}
                                >
                                    CLOSE
                                </button>
                            </div>

                            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                                <div style={{ display: "flex", gap: 12 }}>
                                    <div style={{ flex: 1, position: "relative" }}>
                                        <Search size={12} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: T.textDim, pointerEvents: "none" }} />
                                        <input type="text" placeholder="Search leads…" value={dbSearchQuery} onChange={e => setDbSearchQuery(e.target.value)}
                                            style={{
                                                width: "100%", paddingLeft: 30, paddingRight: 12, paddingTop: 8, paddingBottom: 8,
                                                background: "transparent", border: borderLine,
                                                fontFamily: T.mono, fontSize: 10, color: T.text, outline: "none",
                                                borderRadius: "0px"
                                            }} />
                                    </div>
                                    {dbLeads.length > 0 && (
                                        <button onClick={clearDbLeads}
                                            style={{
                                                padding: "8px 14px", background: "transparent", border: "1px solid #C46A6A50",
                                                color: "#C46A6A", fontFamily: T.mono, fontSize: 8, fontWeight: 600, cursor: "pointer",
                                                display: "flex", alignItems: "center", gap: 6,
                                                borderRadius: "0px"
                                            }}
                                            onMouseEnter={e => { e.currentTarget.style.background = "rgba(196,106,106,0.08)"; }}
                                            onMouseLeave={e => { e.currentTarget.style.background = "transparent"; }}
                                        >
                                            <Trash2 size={10} /> Clear All
                                        </button>
                                    )}
                                </div>

                                <div style={{ maxHeight: 300, overflowY: "auto", border: borderLine }}>
                                    {isLoadingDb ? (
                                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "32px 0", gap: 10 }}>
                                            <RefreshCw size={16} style={{ color: T.gold }} className="animate-spin" />
                                            <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>Loading database…</span>
                                        </div>
                                    ) : dbLeads.length === 0 ? (
                                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "32px 0", gap: 6 }}>
                                            <Database size={16} style={{ color: T.textDim }} />
                                            <p style={{ fontFamily: T.mono, fontSize: 9, color: T.textMuted, margin: 0 }}>Database is empty</p>
                                        </div>
                                    ) : (() => {
                                        const filtered = dbLeads.filter(l =>
                                            l.name.toLowerCase().includes(dbSearchQuery.toLowerCase()) ||
                                            (l.company && l.company.toLowerCase().includes(dbSearchQuery.toLowerCase())) ||
                                            l.phone.includes(dbSearchQuery)
                                        );
                                        if (!filtered.length) return (
                                            <div style={{ padding: 24, textAlign: "center", fontFamily: T.mono, fontSize: 9, color: T.textDim }}>No results found</div>
                                        );
                                        return (
                                            <table style={{ width: "100%", borderCollapse: "collapse" }}>
                                                <thead>
                                                    <tr style={{ background: T.card, borderBottom: borderLine }}>
                                                        <th style={{ padding: "8px 12px", width: 30, textAlign: "left" }}>
                                                            <input type="checkbox"
                                                                checked={selectedDbLeads.size === filtered.length && filtered.length > 0}
                                                                onChange={() => setSelectedDbLeads(selectedDbLeads.size === filtered.length ? new Set() : new Set(filtered.map(l => l.id)))}
                                                                style={{ cursor: "pointer", borderRadius: "0px" }} />
                                                        </th>
                                                        <ColHeader>Name & Company</ColHeader>
                                                        <ColHeader>Phone</ColHeader>
                                                        <ColHeader>Notes</ColHeader>
                                                        <th style={{ padding: "8px 12px", width: 40 }} />
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {filtered.map(l => (
                                                        <tr key={l.id} style={{ borderBottom: borderLine }}
                                                            onMouseEnter={e => { e.currentTarget.style.background = "rgba(255,255,255,0.01)"; }}
                                                            onMouseLeave={e => { e.currentTarget.style.background = "transparent"; }}
                                                        >
                                                            <td style={{ padding: "10px 12px" }}>
                                                                 <input type="checkbox" checked={selectedDbLeads.has(l.id)}
                                                                    onChange={() => toggleLeadSelection(l.id)}
                                                                    style={{ cursor: "pointer", borderRadius: "0px" }} />
                                                            </td>
                                                            <td style={{ padding: "10px 12px" }}>
                                                                <p style={{ fontSize: 11, fontWeight: 500, color: T.text, margin: 0 }}>{l.name}</p>
                                                                <p style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, margin: "2px 0 0" }}>{l.company || "—"}</p>
                                                            </td>
                                                            <td style={{ padding: "10px 12px", fontFamily: T.mono, fontSize: 9, color: T.textMuted }}>
                                                                {l.phone}
                                                            </td>
                                                            <td style={{ padding: "10px 12px" }}>
                                                                <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, maxWidth: 140, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                                                    {formatDetails(l.details)}
                                                                </div>
                                                            </td>
                                                            <td style={{ padding: "10px 12px", textAlign: "right" }} onClick={e => e.stopPropagation()}>
                                                                <button onClick={() => deleteDbLead(l.id)}
                                                                    style={{
                                                                        width: 24, height: 24, display: "flex", alignItems: "center", justifyContent: "center",
                                                                        background: "transparent", border: borderLine, color: T.textDim, cursor: "pointer", transition: "all 0.15s",
                                                                        borderRadius: "0px"
                                                                    }}
                                                                    onMouseEnter={e => { e.currentTarget.style.borderColor = "#C46A6A"; e.currentTarget.style.color = "#C46A6A"; }}
                                                                    onMouseLeave={e => { e.currentTarget.style.borderColor = T.border; e.currentTarget.style.color = T.textDim; }}
                                                                >
                                                                    <Trash2 size={10} />
                                                                </button>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        );
                                    })()}
                                </div>

                                <div style={{ display: "flex", alignItems: "center", gap: 12, borderTop: borderLine, paddingTop: 16 }}>
                                    <span style={{ flex: 1, fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>
                                        {selectedDbLeads.size > 0 ? `${selectedDbLeads.size} selected` : "Select leads to queue"}
                                    </span>
                                    <button type="button" onClick={() => setShowDbModal(false)}
                                        style={{
                                            padding: "6px 14px", background: "transparent", border: borderLine,
                                            color: T.textDim, fontFamily: T.mono, fontSize: 9, fontWeight: 600, cursor: "pointer",
                                            borderRadius: "0px"
                                        }}
                                        onMouseEnter={e => { e.currentTarget.style.color = T.text; }}
                                        onMouseLeave={e => { e.currentTarget.style.color = T.textDim; }}
                                    >
                                        Cancel
                                    </button>
                                    <button type="button" onClick={pullSelectedLeads} disabled={!selectedDbLeads.size}
                                        style={{
                                            padding: "6px 14px", background: "transparent", border: `1px solid ${T.goldBorder}`,
                                            color: T.gold, fontFamily: T.mono, fontSize: 9, fontWeight: 600, cursor: selectedDbLeads.size ? "pointer" : "not-allowed",
                                            opacity: selectedDbLeads.size ? 1 : 0.35, display: "flex", alignItems: "center", gap: 6,
                                            borderRadius: "0px"
                                        }}
                                        onMouseEnter={e => { if (selectedDbLeads.size) e.currentTarget.style.background = T.goldMuted; }}
                                        onMouseLeave={e => { e.currentTarget.style.background = "transparent"; }}
                                    >
                                        <Play size={8} /> Queue Selected
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    </div>
                    </>
                )}
            </AnimatePresence>
        </DashboardLayout>
    );
}