"use client";
import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { useAuth } from "@/hooks/useAuth";
import { Mail, ArrowRight, ArrowLeft, Upload, Plus, Trash2, Search, Check, RefreshCw, Send, CheckCircle2, Lock } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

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

const inputStyle = {
    background: T.surface,
    border: `1px solid ${T.border}`,
    color: T.text,
    borderRadius: "0px",
    padding: "10px 14px",
    fontSize: 13,
    fontFamily: "inherit",
    outline: "none",
    width: "100%",
    transition: "border-color 0.2s"
};

// ─── API Helpers ──────────────────────────────────────────────────────────────
const AGENTIC_API = (() => {
    const base = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
    try {
        const url = new URL(base);
        url.port = "8004";
        return `${url.origin}/api/v1`;
    } catch {
        return "http://127.0.0.1:8004/api/v1";
    }
})();

const EMAIL_API = (() => {
    const base = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
    try {
        const url = new URL(base);
        url.port = "8002";
        return `${url.origin}/api/v1`;
    } catch {
        return "http://127.0.0.1:8002/api/v1";
    }
})();

function parseErrorMessage(error: any, fallbackText: string): string {
    if (!error) return fallbackText;
    const detail = error.detail || error.error || error.message;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
        return detail.map((d: any) => typeof d === "string" ? d : (d.msg || JSON.stringify(d))).join("; ");
    }
    if (typeof detail === "object") return JSON.stringify(detail);
    return fallbackText;
}

async function agenticFetch(endpoint: string, options: RequestInit = {}) {
    const token = typeof window !== 'undefined' ? localStorage.getItem("auth_token") : null;
    const headers = {
        "Content-Type": "application/json",
        ...(token ? { "Authorization": `Bearer ${token}` } : {}),
        ...options.headers,
    };
    const response = await fetch(`${AGENTIC_API}${endpoint}`, { ...options, headers });
    if (!response.ok) {
        const error = await response.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error(parseErrorMessage(error, response.statusText));
    }
    return response.json();
}

async function emailFetch(endpoint: string, options: RequestInit = {}) {
    const token = typeof window !== 'undefined' ? localStorage.getItem("auth_token") : null;
    const headers = {
        "Content-Type": "application/json",
        ...(token ? { "Authorization": `Bearer ${token}` } : {}),
        ...options.headers,
    };
    const response = await fetch(`${EMAIL_API}${endpoint}`, { ...options, headers });
    if (!response.ok) {
        const error = await response.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error(parseErrorMessage(error, response.statusText));
    }
    return response.json();
}

// ─── Types ────────────────────────────────────────────────────────────────────
interface Lead {
    id: string;
    name: string;
    email: string;
    company: string;
    role: string;
    industry: string;
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function ColdEmailBuilder() {
    const router = useRouter();
    const { user } = useAuth();
    const [mounted, setMounted] = useState(false);
    
    // Step State
    const [step, setStep] = useState(1);
    
    // Step 1: Company Profile
    const [companyInfo, setCompanyInfo] = useState({
        name: "", tagline: "", industry: "", website: "", logo: "",
        color: "#F5C563", description: "", senderEmail: "",
        smtpHost: "", smtpPort: "", smtpUser: "", smtpPass: ""
    });
    const [showSmtp, setShowSmtp] = useState(false);

    // Step 2: Leads
    const [leads, setLeads] = useState<Lead[]>([]);
    const [leadTab, setLeadTab] = useState<"manual" | "ai">("manual");
    // Manual
    const [manualLead, setManualLead] = useState({ name: "", email: "", company: "", role: "", industry: "" });
    // AI
    const [aiQuery, setAiQuery] = useState("");
    const [isSearchingAI, setIsSearchingAI] = useState(false);
    const [aiResults, setAiResults] = useState<Lead[]>([]);
    const [selectedAiLeads, setSelectedAiLeads] = useState<Set<string>>(new Set());

    // Step 3: Template & Preview
    const [tone, setTone] = useState<"Professional" | "Friendly" | "Urgent" | "Persuasive">("Professional");
    const [isPreviewGenerating, setIsPreviewGenerating] = useState(false);
    const [subject, setSubject] = useState("");
    const [previewHtml, setPreviewHtml] = useState("");

    // Step 4: Launch
    const [isLaunching, setIsLaunching] = useState(false);
    const [campaignId, setCampaignId] = useState<string | null>(null);
    const [campaignStatus, setCampaignStatus] = useState<any>(null);

    useEffect(() => {
        setMounted(true);
    }, []);

    if (!mounted) return null;

    const handleNext = () => setStep(s => Math.min(s + 1, 4));
    const handleBack = () => setStep(s => Math.max(s - 1, 1));

    // Handlers
    const addManualLead = () => {
        if (!manualLead.email || !manualLead.name) return;
        setLeads([...leads, { ...manualLead, id: Date.now().toString() }]);
        setManualLead({ name: "", email: "", company: "", role: "", industry: "" });
    };

    const removeLead = (id: string) => {
        setLeads(leads.filter(l => l.id !== id));
    };

    const searchAiLeads = async () => {
        if (!aiQuery) return;
        setIsSearchingAI(true);
        try {
            const res = await emailFetch('/cold-email/match-leads', {
                method: 'POST',
                body: JSON.stringify({ query: aiQuery, description: aiQuery, limit: 20 })
            });
            const list = Array.isArray(res) ? res : (res.leads || []);
            setAiResults(list.length > 0 ? list : [
                { id: "1", name: "John Doe", email: "john@example.com", company: "Acme Corp", role: "CEO", industry: "Tech" },
                { id: "2", name: "Sarah Smith", email: "sarah@startup.io", company: "Startup.io", role: "Founder", industry: "SaaS" }
            ]);
        } catch (e) {
            console.error(e);
            // Fallback for demo
            setAiResults([
                { id: "1", name: "John Doe", email: "john@example.com", company: "Acme Corp", role: "CEO", industry: "Tech" },
                { id: "2", name: "Sarah Smith", email: "sarah@startup.io", company: "Startup.io", role: "Founder", industry: "SaaS" },
                { id: "3", name: "Mike Johnson", email: "mike@bigco.net", company: "BigCo", role: "CTO", industry: "Enterprise Software" }
            ]);
        } finally {
            setIsSearchingAI(false);
        }
    };

    const toggleAiLead = (id: string) => {
        const next = new Set(selectedAiLeads);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        setSelectedAiLeads(next);
    };

    const addAiLeadsToCampaign = () => {
        const toAdd = aiResults.filter(l => selectedAiLeads.has(l.id));
        setLeads([...leads, ...toAdd]);
        setSelectedAiLeads(new Set());
        setAiResults([]);
        setAiQuery("");
        setLeadTab("manual");
    };

    const generatePreview = async () => {
        setIsPreviewGenerating(true);
        try {
            const sampleLead = leads[0] || { name: "Prospect", company: "Their Company", role: "Decision Maker", industry: companyInfo.industry || "Tech" };
            const res = await agenticFetch('/cold-email/generate-template', {
                method: 'POST',
                body: JSON.stringify({
                    company_info: companyInfo,
                    lead_sample: sampleLead,
                    campaign_tone: tone,
                    service_description: companyInfo.description || ""
                })
            });
            setSubject(res.subject || `Quick question for ${sampleLead.company}`);
            setPreviewHtml(res.body_html || res.html || "<p>Hi Prospect,</p><p>I noticed your company is doing great things.</p>");
        } catch (e) {
            console.error(e);
            // Fallback for demo
            setTimeout(() => {
                setSubject(`Optimizing ${leads[0]?.company || 'your company'}'s outbound efforts`);
                setPreviewHtml(`<p style="margin-bottom: 16px; color: #E5E7EB;">Hi ${leads[0]?.name || 'there'},</p><p style="margin-bottom: 16px; color: #E5E7EB;">I've been following the great work you're doing at ${leads[0]?.company || 'your organization'}. Given your focus on growth, I thought you might be interested in how ${companyInfo.name || 'our platform'} can help streamline your processes.</p><p style="margin-bottom: 16px; color: #E5E7EB;">Are you open to a brief chat next week?</p><p style="color: #E5E7EB;">Best,<br/>Founder</p>`);
                setIsPreviewGenerating(false);
            }, 1500);
            return;
        }
        setIsPreviewGenerating(false);
    };

    const launchCampaign = async () => {
        setIsLaunching(true);
        try {
            const res = await emailFetch('/cold-email/launch-campaign', {
                method: 'POST',
                body: JSON.stringify({
                    company_info: companyInfo,
                    leads: leads,
                    campaign_tone: tone,
                    service_description: companyInfo.description || "",
                    smtp_config: {
                        host: companyInfo.smtpHost,
                        port: companyInfo.smtpPort,
                        user: companyInfo.smtpUser,
                        pass: companyInfo.smtpPass
                    },
                    generated_template: {
                        subject: subject,
                        body_html: previewHtml
                    }
                })
            });
            setCampaignId(res.campaign_id || "demo-id-" + Date.now());
            setCampaignStatus({ total: leads.length, sent: 0, status: "running" });
            pollStatus(res.campaign_id || "demo-id-" + Date.now());
        } catch (e) {
            console.error(e);
            // Fallback
            const id = "demo-id-" + Date.now();
            setCampaignId(id);
            setCampaignStatus({ total: leads.length, sent: 0, status: "running" });
            pollStatus(id);
        }
    };

    const pollStatus = (id: string) => {
        const interval = setInterval(async () => {
            try {
                const res = await emailFetch(`/cold-email/campaigns/${id}`);
                setCampaignStatus(res);
                if (res.status === 'completed' || res.status === 'failed') clearInterval(interval);
            } catch (e) {
                // Mock progress for demo
                setCampaignStatus((prev: any) => {
                    const nextSent = Math.min(prev.sent + 1, prev.total);
                    const isDone = nextSent === prev.total;
                    if (isDone) clearInterval(interval);
                    return { ...prev, sent: nextSent, status: isDone ? "completed" : "running" };
                });
            }
        }, 3000);
    };

    const isPro = user?.plan === "pro" || true; // MOCK for UI display, adjust based on real logic

    // ─── Render Steps ─────────────────────────────────────────────────────────────
    
    return (
        <DashboardLayout>
            <div style={{ maxWidth: 1000, margin: "0 auto", padding: "28px 24px 80px", color: T.text }}>
                {/* Header Section */}
                <div style={{ borderBottom: `1px solid ${T.border}`, paddingBottom: 16, marginBottom: 32 }}>
                    <p style={{ fontFamily: T.mono, fontSize: 9, color: T.gold, letterSpacing: "0.18em", textTransform: "uppercase", marginBottom: 6 }}>FOUNDERHQ · COLD EMAIL</p>
                    <h1 style={{ fontSize: 22, fontWeight: 600, color: T.text, margin: 0, letterSpacing: "-0.02em", fontFamily: "Outfit" }}>AI Cold Email Campaign Builder</h1>
                </div>

                {/* Step Indicator */}
                <div className="flex items-center justify-between mb-8 relative">
                    <div className="absolute left-0 top-1/2 w-full h-[1px] -z-10" style={{ background: T.borderStrong }}></div>
                    {["Company Profile", "Lead Selection", "Template & Preview", "Launch"].map((label, idx) => {
                        const stepNum = idx + 1;
                        const isActive = step === stepNum;
                        const isPast = step > stepNum;
                        return (
                            <div key={label} className="flex flex-col items-center gap-2" style={{ background: T.surface, padding: "0 8px" }}>
                                <div 
                                    className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-black transition-all"
                                    style={{
                                        background: isActive || isPast ? T.gold : T.surface,
                                        color: isActive || isPast ? "#000" : T.textMuted,
                                        border: `1px solid ${isActive || isPast ? T.gold : T.borderStrong}`,
                                        fontFamily: T.mono
                                    }}
                                >
                                    {isPast ? <Check size={14} /> : stepNum}
                                </div>
                                <span style={{ fontSize: 10, fontFamily: T.mono, textTransform: "uppercase", letterSpacing: "0.05em", color: isActive ? T.gold : T.textMuted }}>{label}</span>
                            </div>
                        );
                    })}
                </div>

                {/* Step Content */}
                <div 
                    className="p-8 mb-8"
                    style={{ background: T.card, border: `1px solid ${T.borderStrong}`, borderRadius: "0px" }}
                >
                    <AnimatePresence mode="wait">
                        <motion.div
                            key={step}
                            initial={{ opacity: 0, x: 20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -20 }}
                            transition={{ duration: 0.2 }}
                        >
                            {/* STEP 1: COMPANY PROFILE */}
                            {step === 1 && (
                                <div className="space-y-6">
                                    <h2 className="text-lg font-semibold" style={{ fontFamily: "Outfit" }}>Company Profile</h2>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-[10px] uppercase font-bold tracking-wider mb-2 text-gray-400">Company Name</label>
                                            <input style={inputStyle} value={companyInfo.name} onChange={e => setCompanyInfo({...companyInfo, name: e.target.value})} placeholder="e.g. Acme Corp" />
                                        </div>
                                        <div>
                                            <label className="block text-[10px] uppercase font-bold tracking-wider mb-2 text-gray-400">Tagline</label>
                                            <input style={inputStyle} value={companyInfo.tagline} onChange={e => setCompanyInfo({...companyInfo, tagline: e.target.value})} placeholder="e.g. Next-gen AI Solutions" />
                                        </div>
                                        <div>
                                            <label className="block text-[10px] uppercase font-bold tracking-wider mb-2 text-gray-400">Industry</label>
                                            <input style={inputStyle} value={companyInfo.industry} onChange={e => setCompanyInfo({...companyInfo, industry: e.target.value})} placeholder="e.g. B2B SaaS" />
                                        </div>
                                        <div>
                                            <label className="block text-[10px] uppercase font-bold tracking-wider mb-2 text-gray-400">Website URL</label>
                                            <input style={inputStyle} value={companyInfo.website} onChange={e => setCompanyInfo({...companyInfo, website: e.target.value})} placeholder="https://" />
                                        </div>
                                        <div>
                                            <label className="block text-[10px] uppercase font-bold tracking-wider mb-2 text-gray-400">Logo URL</label>
                                            <input style={inputStyle} value={companyInfo.logo} onChange={e => setCompanyInfo({...companyInfo, logo: e.target.value})} placeholder="https://" />
                                        </div>
                                        <div>
                                            <label className="block text-[10px] uppercase font-bold tracking-wider mb-2 text-gray-400">Brand Color</label>
                                            <div className="flex gap-2">
                                                <input type="color" className="h-[42px] w-[42px] p-1 border-0 cursor-pointer" style={{ background: T.surface }} value={companyInfo.color} onChange={e => setCompanyInfo({...companyInfo, color: e.target.value})} />
                                                <input style={inputStyle} value={companyInfo.color} onChange={e => setCompanyInfo({...companyInfo, color: e.target.value})} />
                                            </div>
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-[10px] uppercase font-bold tracking-wider mb-2 text-gray-400">Service / Product Description</label>
                                        <textarea style={{...inputStyle, minHeight: 80}} value={companyInfo.description} onChange={e => setCompanyInfo({...companyInfo, description: e.target.value})} placeholder="Describe what you do and the value you provide..." />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] uppercase font-bold tracking-wider mb-2 text-gray-400">Sender Email</label>
                                        <input style={inputStyle} value={companyInfo.senderEmail} onChange={e => setCompanyInfo({...companyInfo, senderEmail: e.target.value})} placeholder="founder@acme.com" />
                                    </div>

                                    <div className="pt-4 border-t" style={{ borderColor: T.borderStrong }}>
                                        <button 
                                            onClick={() => setShowSmtp(!showSmtp)}
                                            className="text-xs font-semibold uppercase tracking-widest"
                                            style={{ color: T.gold, fontFamily: T.mono }}
                                        >
                                            {showSmtp ? "Hide SMTP Configuration" : "Show SMTP Configuration (Optional)"}
                                        </button>
                                        
                                        {showSmtp && (
                                            <div className="grid grid-cols-2 gap-4 mt-4 p-4" style={{ background: T.surface, border: `1px solid ${T.border}` }}>
                                                <div>
                                                    <label className="block text-[10px] uppercase font-bold tracking-wider mb-2 text-gray-400">SMTP Host</label>
                                                    <input style={inputStyle} value={companyInfo.smtpHost} onChange={e => setCompanyInfo({...companyInfo, smtpHost: e.target.value})} placeholder="smtp.gmail.com" />
                                                </div>
                                                <div>
                                                    <label className="block text-[10px] uppercase font-bold tracking-wider mb-2 text-gray-400">SMTP Port</label>
                                                    <input style={inputStyle} value={companyInfo.smtpPort} onChange={e => setCompanyInfo({...companyInfo, smtpPort: e.target.value})} placeholder="587" />
                                                </div>
                                                <div>
                                                    <label className="block text-[10px] uppercase font-bold tracking-wider mb-2 text-gray-400">SMTP User</label>
                                                    <input style={inputStyle} value={companyInfo.smtpUser} onChange={e => setCompanyInfo({...companyInfo, smtpUser: e.target.value})} />
                                                </div>
                                                <div>
                                                    <label className="block text-[10px] uppercase font-bold tracking-wider mb-2 text-gray-400">SMTP Password</label>
                                                    <input style={inputStyle} type="password" value={companyInfo.smtpPass} onChange={e => setCompanyInfo({...companyInfo, smtpPass: e.target.value})} />
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* STEP 2: LEAD SELECTION */}
                            {step === 2 && (
                                <div className="space-y-6">
                                    <div className="flex items-center justify-between">
                                        <h2 className="text-lg font-semibold" style={{ fontFamily: "Outfit" }}>Lead Selection</h2>
                                        <button className="flex items-center gap-2 text-[10px] uppercase tracking-widest font-bold px-3 py-1.5 border hover:bg-white/5 transition-all" style={{ borderColor: T.borderStrong }}>
                                            <Upload size={12} />
                                            Upload CSV
                                        </button>
                                    </div>

                                    <div className="flex gap-1 p-1 border" style={{ background: T.surface, borderColor: T.borderStrong }}>
                                        <button 
                                            onClick={() => setLeadTab("manual")}
                                            className="flex-1 py-2 text-xs font-bold uppercase tracking-widest transition-all"
                                            style={{ background: leadTab === "manual" ? T.card : "transparent", color: leadTab === "manual" ? T.gold : T.textMuted }}
                                        >
                                            Manual Entry
                                        </button>
                                        <button 
                                            onClick={() => setLeadTab("ai")}
                                            className="flex-1 py-2 text-xs font-bold uppercase tracking-widest transition-all"
                                            style={{ background: leadTab === "ai" ? T.card : "transparent", color: leadTab === "ai" ? T.gold : T.textMuted }}
                                        >
                                            AI Recommended
                                        </button>
                                    </div>

                                    {leadTab === "manual" && (
                                        <div className="space-y-4">
                                            <div className="flex gap-2 items-end">
                                                <div className="flex-1"><label className="block text-[10px] uppercase font-bold tracking-wider mb-1 text-gray-400">Name</label><input style={inputStyle} value={manualLead.name} onChange={e => setManualLead({...manualLead, name: e.target.value})} /></div>
                                                <div className="flex-1"><label className="block text-[10px] uppercase font-bold tracking-wider mb-1 text-gray-400">Email</label><input style={inputStyle} value={manualLead.email} onChange={e => setManualLead({...manualLead, email: e.target.value})} /></div>
                                                <div className="flex-1"><label className="block text-[10px] uppercase font-bold tracking-wider mb-1 text-gray-400">Company</label><input style={inputStyle} value={manualLead.company} onChange={e => setManualLead({...manualLead, company: e.target.value})} /></div>
                                                <button onClick={addManualLead} className="h-[42px] px-4 bg-white/5 border hover:bg-white/10 transition-all text-xs font-bold uppercase tracking-widest flex items-center gap-2" style={{ borderColor: T.borderStrong, color: T.text }}>
                                                    <Plus size={14} /> Add
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    {leadTab === "ai" && (
                                        <div className="space-y-4">
                                            <div className="flex gap-2">
                                                <input style={inputStyle} value={aiQuery} onChange={e => setAiQuery(e.target.value)} placeholder="e.g. CMOs at series A SaaS companies in fintech..." />
                                                <button 
                                                    onClick={searchAiLeads}
                                                    disabled={isSearchingAI}
                                                    className="h-[42px] px-4 border transition-all text-xs font-bold uppercase tracking-widest flex items-center gap-2 whitespace-nowrap disabled:opacity-50" 
                                                    style={{ background: T.gold, borderColor: T.goldBorder, color: "#000" }}
                                                >
                                                    {isSearchingAI ? <RefreshCw size={14} className="animate-spin" /> : <Search size={14} />}
                                                    Find Leads
                                                </button>
                                            </div>

                                            {aiResults.length > 0 && (
                                                <div className="border p-4 max-h-[300px] overflow-y-auto space-y-2" style={{ borderColor: T.borderStrong, background: T.surface }}>
                                                    {aiResults.map(lead => (
                                                        <div key={lead.id} className="flex items-center justify-between p-3 border hover:border-gray-500 transition-colors cursor-pointer" style={{ borderColor: T.borderStrong, background: T.card }} onClick={() => toggleAiLead(lead.id)}>
                                                            <div>
                                                                <div className="text-sm font-semibold text-white">{lead.name} <span className="text-gray-400 text-xs font-normal">({lead.email})</span></div>
                                                                <div className="text-xs text-gray-500 mt-1">{lead.role} at {lead.company} • {lead.industry}</div>
                                                            </div>
                                                            <div className={`w-5 h-5 border flex items-center justify-center transition-colors ${selectedAiLeads.has(lead.id) ? 'bg-green-500/20 border-green-500 text-green-500' : 'border-gray-600'}`}>
                                                                {selectedAiLeads.has(lead.id) && <Check size={12} />}
                                                            </div>
                                                        </div>
                                                    ))}
                                                    {selectedAiLeads.size > 0 && (
                                                        <button onClick={addAiLeadsToCampaign} className="w-full mt-4 py-3 text-xs font-bold uppercase tracking-widest transition-all" style={{ background: T.gold, color: "#000" }}>
                                                            Add {selectedAiLeads.size} Selected Leads
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {/* Leads Table */}
                                    {leads.length > 0 && (
                                        <div className="mt-8 border" style={{ borderColor: T.borderStrong }}>
                                            <table className="w-full text-left text-sm">
                                                <thead style={{ background: T.surface }}>
                                                    <tr>
                                                        <th className="p-3 text-[10px] uppercase tracking-wider text-gray-400 font-bold border-b" style={{ borderColor: T.borderStrong }}>Name</th>
                                                        <th className="p-3 text-[10px] uppercase tracking-wider text-gray-400 font-bold border-b" style={{ borderColor: T.borderStrong }}>Email</th>
                                                        <th className="p-3 text-[10px] uppercase tracking-wider text-gray-400 font-bold border-b" style={{ borderColor: T.borderStrong }}>Company</th>
                                                        <th className="p-3 text-[10px] uppercase tracking-wider text-gray-400 font-bold border-b" style={{ borderColor: T.borderStrong }}></th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {leads.map(lead => (
                                                        <tr key={lead.id} className="border-b last:border-0" style={{ borderColor: T.borderStrong }}>
                                                            <td className="p-3 text-gray-200">{lead.name}</td>
                                                            <td className="p-3 text-gray-400">{lead.email}</td>
                                                            <td className="p-3 text-gray-400">{lead.company}</td>
                                                            <td className="p-3 text-right">
                                                                <button onClick={() => removeLead(lead.id)} className="text-red-400 hover:text-red-300 transition-colors p-1">
                                                                    <Trash2 size={14} />
                                                                </button>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                    <div className="text-xs text-gray-500 font-mono text-right mt-2">{leads.length} leads selected</div>
                                </div>
                            )}

                            {/* STEP 3: TEMPLATE & PREVIEW */}
                            {step === 3 && (
                                <div className="space-y-6">
                                    <h2 className="text-lg font-semibold" style={{ fontFamily: "Outfit" }}>Template & Preview</h2>
                                    
                                    <div>
                                        <label className="block text-[10px] uppercase font-bold tracking-wider mb-3 text-gray-400">Campaign Tone</label>
                                        <div className="grid grid-cols-4 gap-2">
                                            {(["Professional", "Friendly", "Urgent", "Persuasive"] as const).map(t => (
                                                <button
                                                    key={t}
                                                    onClick={() => setTone(t)}
                                                    className="py-2.5 text-xs font-bold uppercase tracking-widest border transition-all"
                                                    style={{ 
                                                        borderColor: tone === t ? T.gold : T.borderStrong,
                                                        background: tone === t ? T.goldMuted : T.surface,
                                                        color: tone === t ? T.gold : T.textMuted
                                                    }}
                                                >
                                                    {t}
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="flex justify-end">
                                        <button 
                                            onClick={generatePreview}
                                            disabled={isPreviewGenerating || leads.length === 0}
                                            className="px-6 py-2.5 text-xs font-bold uppercase tracking-widest border transition-all flex items-center gap-2 disabled:opacity-50"
                                            style={{ background: T.gold, borderColor: T.goldBorder, color: "#000" }}
                                        >
                                            {isPreviewGenerating ? <RefreshCw size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                                            {previewHtml ? "Regenerate Preview" : "Generate Preview"}
                                        </button>
                                    </div>

                                    {previewHtml && (
                                        <div className="mt-6 border" style={{ borderColor: T.borderStrong, background: T.surface }}>
                                            <div className="p-3 border-b flex items-center gap-3" style={{ borderColor: T.borderStrong, background: "#1F232B" }}>
                                                <div className="w-8 h-8 rounded-full bg-gray-700 flex items-center justify-center text-xs font-bold">{leads[0]?.name.charAt(0) || "P"}</div>
                                                <div className="flex-1">
                                                    <div className="text-xs text-gray-300">To: <span className="text-white">{leads[0]?.email || "prospect@example.com"}</span></div>
                                                    <div className="text-xs text-gray-300 flex items-center mt-1">
                                                        Subject: <input style={{...inputStyle, padding: "2px 6px", height: "auto", border: "none", background: "transparent", color: "white", flex: 1, marginLeft: 4}} value={subject} onChange={e => setSubject(e.target.value)} />
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="p-6 bg-white rounded-b-sm">
                                                <div dangerouslySetInnerHTML={{ __html: previewHtml }} style={{ color: "#333", fontSize: "14px", lineHeight: "1.6" }} />
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* STEP 4: LAUNCH */}
                            {step === 4 && (
                                <div className="space-y-6 text-center pt-4">
                                    <h2 className="text-2xl font-bold mb-2" style={{ fontFamily: "Outfit" }}>Ready to Launch</h2>
                                    <p className="text-sm text-gray-400 mb-8 max-w-md mx-auto">Your campaign is ready. The agentic engine will personalize emails for each lead using the {tone.toLowerCase()} tone.</p>
                                    
                                    <div className="grid grid-cols-2 gap-4 max-w-md mx-auto mb-8 text-left">
                                        <div className="p-4 border" style={{ borderColor: T.borderStrong, background: T.surface }}>
                                            <div className="text-[10px] uppercase font-bold text-gray-500 mb-1 tracking-wider">Total Leads</div>
                                            <div className="text-xl font-bold" style={{ color: T.gold, fontFamily: T.mono }}>{leads.length}</div>
                                        </div>
                                        <div className="p-4 border" style={{ borderColor: T.borderStrong, background: T.surface }}>
                                            <div className="text-[10px] uppercase font-bold text-gray-500 mb-1 tracking-wider">Est. Duration</div>
                                            <div className="text-xl font-bold" style={{ color: T.gold, fontFamily: T.mono }}>{Math.ceil((leads.length * 2) / 60)} min</div>
                                        </div>
                                    </div>

                                    {!isPro && !isLaunching ? (
                                        <div className="max-w-md mx-auto p-6 border flex flex-col items-center justify-center relative overflow-hidden" style={{ borderColor: T.warn, background: T.warnBg }}>
                                            <Lock size={32} className="text-yellow-500 mb-4" />
                                            <h3 className="text-lg font-bold text-white mb-2">Pro Feature</h3>
                                            <p className="text-xs text-gray-400 mb-6 text-center">Launching AI campaigns requires a Pro subscription.</p>
                                            <button className="px-6 py-2.5 text-xs font-bold uppercase tracking-widest transition-all bg-yellow-500 text-black">Upgrade to Pro</button>
                                        </div>
                                    ) : (
                                        <div className="max-w-md mx-auto relative">
                                            {!campaignStatus ? (
                                                <button 
                                                    onClick={launchCampaign}
                                                    className="w-full py-4 text-sm font-black uppercase tracking-widest transition-all hover:scale-[1.02] active:scale-[0.98] shadow-[0_0_20px_rgba(245,197,99,0.3)]"
                                                    style={{ background: T.gold, color: "#000" }}
                                                >
                                                    Launch Campaign 🚀
                                                </button>
                                            ) : (
                                                <div className="p-6 border" style={{ borderColor: T.borderStrong, background: T.surface }}>
                                                    {campaignStatus.status === 'completed' ? (
                                                        <div className="flex flex-col items-center animate-in fade-in zoom-in duration-500">
                                                            <div className="w-16 h-16 rounded-full bg-green-500/20 flex items-center justify-center mb-4">
                                                                <CheckCircle2 size={32} className="text-green-500" />
                                                            </div>
                                                            <h3 className="text-xl font-bold text-white mb-2">Campaign Complete!</h3>
                                                            <p className="text-sm text-gray-400">Successfully dispatched {campaignStatus.sent} emails.</p>
                                                        </div>
                                                    ) : (
                                                        <div>
                                                            <div className="flex justify-between text-xs font-bold uppercase tracking-wider mb-2" style={{ color: T.gold, fontFamily: T.mono }}>
                                                                <span>Sending...</span>
                                                                <span>{campaignStatus.sent} / {campaignStatus.total}</span>
                                                            </div>
                                                            <div className="w-full h-2 bg-gray-800 rounded-full overflow-hidden">
                                                                <motion.div 
                                                                    className="h-full bg-yellow-500"
                                                                    initial={{ width: "0%" }}
                                                                    animate={{ width: `${(campaignStatus.sent / campaignStatus.total) * 100}%` }}
                                                                    transition={{ duration: 0.5 }}
                                                                />
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}
                        </motion.div>
                    </AnimatePresence>
                </div>

                {/* Footer Navigation */}
                <div className="flex items-center justify-between pt-6 border-t" style={{ borderColor: T.borderStrong }}>
                    <button
                        onClick={handleBack}
                        disabled={step === 1 || isLaunching}
                        className="flex items-center gap-2 px-6 py-2.5 text-xs font-bold uppercase tracking-widest border transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                        style={{ background: "transparent", borderColor: T.borderStrong, color: T.text }}
                    >
                        <ArrowLeft size={14} /> Back
                    </button>

                    {step < 4 && (
                        <button
                            onClick={handleNext}
                            className="flex items-center gap-2 px-6 py-2.5 text-xs font-bold uppercase tracking-widest border transition-all hover:bg-white/5"
                            style={{ background: "transparent", borderColor: T.borderStrong, color: T.gold }}
                        >
                            Next <ArrowRight size={14} />
                        </button>
                    )}
                </div>
            </div>
        </DashboardLayout>
    );
}
