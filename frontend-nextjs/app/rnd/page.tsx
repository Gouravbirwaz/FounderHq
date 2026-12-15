"use client";
import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { apiFetch } from "@/lib/api";
import {
    Sparkles, RefreshCw, ArrowRight, ArrowLeft,
    Zap, History, Brain, Activity, Loader2
} from "lucide-react";
import { toast, ToastProvider } from "@/components/ui/Toast";

// ─── Design Tokens ────────────────────────────────────────────────────────────
const T = {
    gold: "var(--accent-violet, #FFFFFF)",
    goldMuted: "var(--accent-soft, rgba(59,130,246,0.14))",
    goldBorder: "var(--accent-border, rgba(59,130,246,0.34))",
    up: "#10b981",
    upBg: "rgba(16, 185, 129, 0.08)",
    cyan: "#06b6d4",
    cyanBg: "rgba(6, 182, 212, 0.08)",
    danger: "#ef4444",
    dangerBg: "rgba(239, 68, 68, 0.08)",
    purple: "#a855f7",
    purpleBg: "rgba(168, 85, 247, 0.08)",
    text: "var(--text-primary, #F8FAFC)",
    textMuted: "var(--text-secondary, #94A3B8)",
    textDim: "var(--text-tertiary, #64748B)",
    border: "var(--border-subtle, rgba(255,255,255,0.07))",
    borderStrong: "var(--border-default, rgba(255,255,255,0.14))",
    card: "var(--card-bg, #0C0C0E)",
    surface: "var(--surface-1, #121622)",
    mono: "'DM Mono', monospace",
};

const RESEARCH_PROMPTS = [
    {
        label: "AI Recruitment SaaS (India SMBs)",
        prompt: "I want to launch an AI recruitment SaaS for small businesses in India. Analyze the market, identify competitors, understand pricing models, and suggest a practical market-entry strategy."
    },
    {
        label: "Cross-Border B2B FX Escrow",
        prompt: "Evaluate launching an instant multi-currency B2B escrow and FX settlement platform for Indian SaaS and manufacturing exporters. Estimate TAM/SAM/SOM, incumbent weaknesses, regulatory risks, and a 90-day GTM plan."
    },
    {
        label: "Autonomous Clinical Claims Copilot",
        prompt: "Assess a vertical AI SaaS that automates prior-authorization and claim denial appeals for mid-sized hospital networks. Cover buyer pain points, pricing benchmarks, and customer discovery interview questions."
    }
];

interface ResearchJobSummary {
    job_id: string;
    status: string;
    original_request: string;
    interpreted_intent?: string;
    selected_agents?: string[];
    overall_progress: number;
    final_report_id?: string | null;
    created_at: string;
    completed_at?: string | null;
}

export default function RndLabPage() {
    const router = useRouter();

    const [nlRequest, setNlRequest] = useState("");
    const [submittingJob, setSubmittingJob] = useState(false);
    const [recentJobs, setRecentJobs] = useState<ResearchJobSummary[]>([]);
    const [loadingJobs, setLoadingJobs] = useState(true);
    const [founderContext, setFounderContext] = useState<any>(null);
    const [ctxIndustry, setCtxIndustry] = useState("");
    const [ctxStage, setCtxStage] = useState("");
    const [ctxGeography, setCtxGeography] = useState("India");
    const [lastSubmittedJobId, setLastSubmittedJobId] = useState<string | null>(null);

    useEffect(() => {
        loadResearchHistory();
        loadFounderContext();
    }, []);

    const loadResearchHistory = async () => {
        setLoadingJobs(true);
        try {
            const data = await apiFetch("/rnd/research/history", { bypassCache: true });
            if (Array.isArray(data)) setRecentJobs(data);
        } catch (e) {
            console.warn("Failed to load research history:", e);
        } finally {
            setLoadingJobs(false);
        }
    };

    const loadFounderContext = async () => {
        try {
            const ctx = await apiFetch("/rnd/research/context");
            if (ctx) {
                setFounderContext(ctx);
                if (ctx.startup_profile?.industry) setCtxIndustry(ctx.startup_profile.industry);
                if (ctx.startup_profile?.country) setCtxGeography(ctx.startup_profile.country);
            }
        } catch {
            // optional when unauthenticated or unavailable
        }
    };

    const handleLaunchResearch = async (e: React.FormEvent) => {
        e.preventDefault();
        if (nlRequest.trim().length < 5) {
            toast("error", "Request Too Short", "Describe your business problem or research objective.");
            return;
        }
        setSubmittingJob(true);
        try {
            const res = await apiFetch("/rnd/research/jobs", {
                method: "POST",
                body: JSON.stringify({
                    request: nlRequest.trim(),
                    startup_context: {
                        industry: ctxIndustry || undefined,
                        stage: ctxStage || undefined,
                        target_geography: ctxGeography || undefined,
                    },
                }),
            });
            setLastSubmittedJobId(res.job_id);
            toast("success", "Research Job Queued", `Job ${res.job_id.slice(0, 8)} started. Opening live multi-agent workspace...`);
            router.push(`/rnd/${res.job_id}`);
        } catch (err: any) {
            toast("error", "Submission Failed", err.message || "Could not create research job.");
        } finally {
            setSubmittingJob(false);
        }
    };

    const borderLine = `1px solid ${T.border}`;

    return (
        <DashboardLayout>
            <ToastProvider />
            <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600;700&display=swap');`}</style>

            <div style={{ maxWidth: 1440, margin: "0 auto", padding: "28px 24px 80px" }}>

                {/* ── Page Header ── */}
                <div style={{ borderBottom: borderLine, paddingBottom: 22, marginBottom: 28 }}>
                    <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 14 }}>
                        <div>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                                <span style={{ width: 3, height: 12, background: T.gold, display: "inline-block" }} />
                                <p style={{ fontFamily: T.mono, fontSize: 10, color: T.gold, letterSpacing: "0.14em", textTransform: "uppercase", margin: 0, fontWeight: 700 }}>
                                    FOUNDERHQ // VENTURE R&amp;D LAB · AUTONOMOUS RESEARCH INTELLIGENCE
                                </p>
                            </div>
                            <h1 style={{ fontSize: 24, fontWeight: 700, color: T.text, margin: 0, letterSpacing: "-0.02em" }}>
                                Multi-Agent Market Intelligence Studio
                            </h1>
                            <p style={{ fontFamily: T.mono, fontSize: 11, color: T.textMuted, margin: "6px 0 0", maxWidth: 680 }}>
                                Submit a business problem or research objective. Specialized agents plan, investigate, validate evidence, and deliver progressive intelligence in real time.
                            </p>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                            <button
                                onClick={() => router.push("/advanced")}
                                style={{
                                    padding: "6px 12px",
                                    background: "var(--surface-2)",
                                    border: borderLine, borderRadius: 12,
                                    color: T.textMuted,
                                    fontFamily: T.mono,
                                    fontSize: 10,
                                    fontWeight: 600,
                                    cursor: "pointer",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 6
                                }}
                            >
                                <ArrowLeft size={12} />
                                <span>Advanced Features</span>
                            </button>
                            <button
                                onClick={() => router.push("/rnd/history")}
                                style={{
                                    padding: "6px 12px",
                                    background: "var(--surface-2)",
                                    border: borderLine, borderRadius: 12,
                                    color: T.textMuted,
                                    fontFamily: T.mono,
                                    fontSize: 10,
                                    fontWeight: 600,
                                    cursor: "pointer",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 6
                                }}
                            >
                                <History size={12} style={{ color: T.cyan }} />
                                <span>Research History ({recentJobs.length})</span>
                            </button>
                            <div style={{
                                padding: "6px 12px",
                                background: "rgba(16, 185, 129, 0.08)",
                                border: "1px solid rgba(16, 185, 129, 0.25)", borderRadius: 12,
                                display: "flex",
                                alignItems: "center",
                                gap: 6
                            }}>
                                <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#10b981", boxShadow: "0 0 8px #10b981" }} />
                                <span style={{ fontFamily: T.mono, fontSize: 10, color: "#10b981", fontWeight: 700, letterSpacing: "0.06em" }}>
                                    MULTI-AGENT ENGINE ONLINE
                                </span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* ── Main Autonomous Research Console ── */}
                <div style={{ display: "grid", gridTemplateColumns: "minmax(340px, 1.15fr) minmax(320px, 0.85fr)", gap: 24, alignItems: "start" }}>

                    {/* Left: Natural-Language Research Launcher */}
                    <form
                        onSubmit={handleLaunchResearch}
                        style={{
                            background: T.card,
                            border: borderLine, borderRadius: 14,
                            padding: 24,
                            display: "flex",
                            flexDirection: "column",
                            gap: 16
                        }}
                    >
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: borderLine, paddingBottom: 12 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <Brain size={15} style={{ color: T.cyan }} />
                                <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.text, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                                    Asynchronous Research Brief
                                </span>
                            </div>
                            <span style={{ fontFamily: T.mono, fontSize: 9, color: T.cyan }}>
                                SUPERVISOR + 9 SPECIALIZED AGENTS
                            </span>
                        </div>

                        {/* Sample Prompt Chips */}
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase", fontWeight: 700 }}>
                                Sample Founder Briefs:
                            </span>
                            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                                {RESEARCH_PROMPTS.map((item, idx) => (
                                    <button
                                        key={idx}
                                        type="button"
                                        onClick={() => setNlRequest(item.prompt)}
                                        style={{
                                            padding: "4px 10px",
                                            background: T.surface,
                                            border: borderLine, borderRadius: 8,
                                            color: T.textMuted,
                                            fontFamily: T.mono,
                                            fontSize: 9.5,
                                            cursor: "pointer",
                                            display: "flex",
                                            alignItems: "center",
                                            gap: 5
                                        }}
                                    >
                                        <Zap size={10} style={{ color: T.gold }} />
                                        {item.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Natural Language Prompt */}
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            <label style={{ fontFamily: T.mono, fontSize: 9.5, color: T.textDim, textTransform: "uppercase", fontWeight: 600 }}>
                                Describe Your Business Problem or Research Objective
                            </label>
                            <textarea
                                value={nlRequest}
                                onChange={e => setNlRequest(e.target.value)}
                                rows={6}
                                required
                                placeholder="e.g. I want to launch an AI recruitment SaaS for small businesses in India. Analyze the market, identify competitors, understand pricing models, and suggest a practical market-entry strategy."
                                style={{
                                    padding: "12px 14px",
                                    background: T.surface,
                                    border: borderLine, borderRadius: 12,
                                    color: T.text,
                                    fontFamily: "inherit",
                                    fontSize: 13,
                                    lineHeight: 1.55,
                                    outline: "none",
                                    resize: "vertical"
                                }}
                            />
                        </div>

                        {/* Startup Context Overrides */}
                        <div style={{ background: T.surface, border: borderLine, borderRadius: 12, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                <span style={{ fontFamily: T.mono, fontSize: 9.5, color: T.gold, fontWeight: 700, textTransform: "uppercase" }}>
                                    Startup Context (Auto-Enriched from FounderHQ)
                                </span>
                                {founderContext?.startup_profile?.company_name && (
                                    <span style={{ fontFamily: T.mono, fontSize: 9, color: T.up }}>
                                        Linked: {founderContext.startup_profile.company_name}
                                    </span>
                                )}
                            </div>
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
                                <input
                                    value={ctxIndustry}
                                    onChange={e => setCtxIndustry(e.target.value)}
                                    placeholder="Industry (e.g. HR Tech)"
                                    style={{
                                        padding: "7px 10px", background: T.card, border: borderLine, borderRadius: 12,
                                        color: T.text, fontSize: 11.5, outline: "none"
                                    }}
                                />
                                <input
                                    value={ctxStage}
                                    onChange={e => setCtxStage(e.target.value)}
                                    placeholder="Stage (e.g. Pre-Seed)"
                                    style={{
                                        padding: "7px 10px", background: T.card, border: borderLine, borderRadius: 12,
                                        color: T.text, fontSize: 11.5, outline: "none"
                                    }}
                                />
                                <input
                                    value={ctxGeography}
                                    onChange={e => setCtxGeography(e.target.value)}
                                    placeholder="Target Geography"
                                    style={{
                                        padding: "7px 10px", background: T.card, border: borderLine, borderRadius: 12,
                                        color: T.text, fontSize: 11.5, outline: "none"
                                    }}
                                />
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={submittingJob}
                            style={{
                                padding: "13px 18px",
                                background: T.cyanBg,
                                border: "1px solid rgba(6,182,212,0.5)", borderRadius: 12,
                                color: T.cyan,
                                fontFamily: T.mono,
                                fontSize: 11,
                                fontWeight: 700,
                                letterSpacing: "0.08em",
                                textTransform: "uppercase",
                                cursor: submittingJob ? "not-allowed" : "pointer",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: 8
                            }}
                        >
                            {submittingJob ? (
                                <>
                                    <Loader2 size={14} className="animate-spin" />
                                    <span>Dispatching Research Job...</span>
                                </>
                            ) : (
                                <>
                                    <Sparkles size={14} />
                                    <span>Launch Autonomous Multi-Agent Research</span>
                                    <ArrowRight size={14} />
                                </>
                            )}
                        </button>

                        {lastSubmittedJobId && (
                            <div style={{
                                padding: "10px 12px", background: T.upBg,
                                border: "1px solid rgba(16,185,129,0.3)", borderRadius: 12,
                                display: "flex", alignItems: "center", justifyContent: "space-between"
                            }}>
                                <span style={{ fontFamily: T.mono, fontSize: 10, color: T.up }}>
                                    Job {lastSubmittedJobId.slice(0, 8)} queued!
                                </span>
                                <button
                                    type="button"
                                    onClick={() => router.push(`/rnd/${lastSubmittedJobId}`)}
                                    style={{
                                        background: "transparent", border: "none", color: T.up,
                                        fontFamily: T.mono, fontSize: 10, fontWeight: 700, cursor: "pointer",
                                        textDecoration: "underline"
                                    }}
                                >
                                    Open Workspace →
                                </button>
                            </div>
                        )}
                    </form>

                    {/* Right: Active & Recent Async Research Jobs */}
                    <div style={{ background: T.card, border: borderLine, borderRadius: 14, padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: borderLine, paddingBottom: 10 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                                <Activity size={14} style={{ color: T.gold }} />
                                <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.text, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em" }}>
                                    Live &amp; Recent Research Jobs
                                </span>
                            </div>
                            <button
                                type="button"
                                onClick={loadResearchHistory}
                                style={{
                                    background: "transparent", border: borderLine, borderRadius: 8, padding: "4px 8px",
                                    color: T.textMuted, fontFamily: T.mono, fontSize: 9, cursor: "pointer",
                                    display: "flex", alignItems: "center", gap: 4
                                }}
                            >
                                <RefreshCw size={10} /> Refresh
                            </button>
                        </div>

                        {loadingJobs ? (
                            <div style={{ padding: "32px 0", textAlign: "center", fontFamily: T.mono, fontSize: 11, color: T.textDim }}>
                                Loading research jobs...
                            </div>
                        ) : recentJobs.length === 0 ? (
                            <div style={{ padding: "36px 16px", textAlign: "center" }}>
                                <Brain size={28} style={{ color: T.cyan, opacity: 0.45, margin: "0 auto 10px" }} />
                                <p style={{ fontFamily: T.mono, fontSize: 11, color: T.textMuted, margin: 0 }}>
                                    No async research jobs yet. Submit a natural-language objective on the left to watch agents plan, research, and validate in real time.
                                </p>
                            </div>
                        ) : (
                            <div style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: 460, overflowY: "auto" }}>
                                {recentJobs.slice(0, 10).map(job => {
                                    const isDone = job.status === "completed";
                                    const isFailed = job.status === "failed";
                                    const color = isDone ? T.up : isFailed ? T.danger : T.cyan;
                                    return (
                                        <div
                                            key={job.job_id}
                                            onClick={() => router.push(`/rnd/${job.job_id}`)}
                                            style={{
                                                padding: "12px 14px",
                                                background: T.surface,
                                                border: borderLine, borderRadius: 12,
                                                cursor: "pointer",
                                                display: "flex",
                                                flexDirection: "column",
                                                gap: 6
                                            }}
                                        >
                                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                                                <span style={{
                                                    fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                                    color, textTransform: "uppercase"
                                                }}>
                                                    ● {job.status} ({job.overall_progress}%)
                                                </span>
                                                <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                                    {new Date(job.created_at).toLocaleDateString()}
                                                </span>
                                            </div>
                                            <div style={{
                                                fontSize: 12.5, fontWeight: 600, color: T.text,
                                                whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis"
                                            }}>
                                                {job.interpreted_intent || job.original_request}
                                            </div>
                                            <div style={{ height: 3, background: "var(--border-subtle)", borderRadius: 2, overflow: "hidden" }}>
                                                <div style={{ width: `${job.overall_progress}%`, height: "100%", background: color }} />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        <button
                            type="button"
                            onClick={() => router.push("/rnd/history")}
                            style={{
                                padding: "8px 12px", background: "transparent", border: borderLine, borderRadius: 12,
                                color: T.textMuted, fontFamily: T.mono, fontSize: 10, cursor: "pointer",
                                display: "flex", alignItems: "center", justifyContent: "center", gap: 6
                            }}
                        >
                            <span>View Full Research History</span>
                            <ArrowRight size={12} />
                        </button>
                    </div>
                </div>
            </div>
        </DashboardLayout>
    );
}
