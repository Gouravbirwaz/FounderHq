"use client";
import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { ToastProvider, toast } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/api";
import {
    Send, ChevronRight, Trophy, RefreshCw, Ban,
    ArrowLeft, CheckCircle2, XCircle, Users, Info, Mic, MicOff,
    TrendingUp, Briefcase, Target, AlertTriangle
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

// ─── Design Tokens — Investment Terminal ───────────────────────────────────
const T = {
    // Base
    bg:           "#07090f",
    surface:      "#0c1018",
    card:         "#111620",
    cardHover:    "#141b27",
    elevated:     "#1a2235",

    // Gold accent — editorial authority
    gold:         "#c9a84c",
    goldMuted:    "rgba(201,168,76,0.08)",
    goldBorder:   "rgba(201,168,76,0.2)",
    goldGlow:     "rgba(201,168,76,0.06)",

    // Status
    green:        "#34d399",
    greenMuted:   "rgba(52,211,153,0.06)",
    greenBorder:  "rgba(52,211,153,0.18)",
    red:          "#f87171",
    redMuted:     "rgba(248,113,113,0.06)",
    redBorder:    "rgba(248,113,113,0.18)",
    amber:        "#fbbf24",
    amberMuted:   "rgba(251,191,36,0.06)",
    amberBorder:  "rgba(251,191,36,0.18)",

    // Typography
    text:         "#eaecf0",
    textSecond:   "#8b95a8",
    textDim:      "#4f5a6e",
    textGhost:    "#2d3547",

    // Borders
    border:       "rgba(255,255,255,0.05)",
    borderMid:    "rgba(255,255,255,0.09)",
    borderStrong: "rgba(255,255,255,0.13)",
};

// Judge color identities — each maps to a distinct investment archetype
const JUDGE_COLORS: Record<string, { accent: string; muted: string; border: string; label: string }> = {
    vikram: { accent: "#60a5fa", muted: "rgba(96,165,250,0.06)", border: "rgba(96,165,250,0.18)", label: "METRICS" },
    garry:  { accent: "#34d399", muted: "rgba(52,211,153,0.06)", border: "rgba(52,211,153,0.18)", label: "PRODUCT" },
    aarav:  { accent: "#fb923c", muted: "rgba(251,146,60,0.06)",  border: "rgba(251,146,60,0.18)",  label: "VISION" },
};

interface TermSheet {
    amount: number;
    post_money_val: number;
    equity_dilution: number;
    instrument: string;
    conditions: string;
}

interface JudgeMeta {
    id: string;
    name: string;
    title: string;
    firm: string;
    specialty: string;
    focus: string[];
    avatar: string;
    shortDesc: string;
    initials: string;
}

const JUDGES: Record<string, JudgeMeta> = {
    vikram: {
        id: "vikram",
        name: "Vikram Malhotra",
        title: "Managing Director",
        firm: "Apex Ventures",
        specialty: "Business Metrics",
        focus: ["Unit Economics", "CAC / LTV", "Retention", "Payback Period"],
        avatar: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=200",
        shortDesc: "Scrutinises margins, cohort data, and capital efficiency above all else.",
        initials: "VM",
    },
    garry: {
        id: "garry",
        name: "Garry Tan",
        title: "President & Partner",
        firm: "Initiative Capital",
        specialty: "Product & PMF",
        focus: ["Shipping Velocity", "Organic Growth", "Technical Moat", "NPS"],
        avatar: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&q=80&w=200",
        shortDesc: "Obsessed with product depth, viral loops, and builder momentum.",
        initials: "GT",
    },
    aarav: {
        id: "aarav",
        name: "Aarav Sharma",
        title: "Syndicate Lead",
        firm: "Ganga Angels",
        specialty: "Vision & TAM",
        focus: ["Founder Story", "Market Size", "Long-term Vision", "Why Now"],
        avatar: "https://images.unsplash.com/photo-1542909168-82c3e7fdca5c?auto=format&fit=crop&q=80&w=200",
        shortDesc: "Searches for extraordinary conviction, massive addressable scale, and grit.",
        initials: "AS",
    }
};

interface DialogEntry {
    speaker: "judge" | "founder";
    text: string;
}

export default function VCPitchGriller() {
    const router = useRouter();
    const [mounted, setMounted] = useState(false);
    const [stage, setStage] = useState<"setup" | "grilling" | "verdict">("setup");

    // Setup
    const [startupName, setStartupName] = useState("");
    const [industry, setIndustry] = useState("");
    const [elevatorPitch, setElevatorPitch] = useState("");

    // Session
    const [sessionId, setSessionId] = useState("");
    const [isTyping, setIsTyping] = useState(false);
    const [userResponse, setUserResponse] = useState("");
    const [roundNumber, setRoundNumber] = useState(1);

    // Judge state
    const [judgeScores, setJudgeScores] = useState<Record<string, number>>({ vikram: 50, garry: 50, aarav: 50 });
    const [judgeStatus, setJudgeStatus] = useState<Record<string, string>>({ vikram: "active", garry: "active", aarav: "active" });
    const [activeSpeaker, setActiveSpeaker] = useState<string>("vikram");
    const [judgeDialogs, setJudgeDialogs] = useState<Record<string, DialogEntry[]>>({
        vikram: [], garry: [], aarav: []
    });

    // Verdict
    const [verdict, setVerdict] = useState<"ACCEPTED" | "REJECTED" | "">("");
    const [judgesVerdictData, setJudgesVerdictData] = useState<any[]>([]);
    const [combinedTermSheet, setCombinedTermSheet] = useState<TermSheet | null>(null);
    const [evaluations, setEvaluations] = useState<any[]>([]);
    const [report, setReport] = useState<any>(null);
    const [reportTab, setReportTab] = useState<string>("timeline");

    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => { setMounted(true); }, []);

    useEffect(() => {
        if (stage === "grilling" && inputRef.current) inputRef.current.focus();
    }, [activeSpeaker, stage]);

    if (!mounted) return null;

    const handlePrefillDemo = () => {
        setStartupName("EcoScale AI");
        setIndustry("CleanTech SaaS");
        setElevatorPitch("Automated carbon footprint analysis and compliance auditing platform for mid-sized supply chain corporations using live telemetry integrations.");
        toast("success", "Demo Loaded", "Startup case details prefilled.");
    };

    const handleStartGrilling = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!startupName.trim() || !industry.trim() || !elevatorPitch.trim()) {
            toast("error", "Incomplete Submission", "All fields are required to proceed.");
            return;
        }
        setIsTyping(true);
        try {
            const res = await apiFetch("/griller/start", {
                method: "POST",
                body: JSON.stringify({
                    startup_name: startupName.trim(),
                    industry: industry.trim(),
                    elevator_pitch: elevatorPitch.trim()
                })
            });
            setSessionId(res.session_id);
            const speaker = res.active_speaker;
            setActiveSpeaker(speaker);
            setRoundNumber(1);
            const scores: Record<string, number> = {};
            const statuses: Record<string, string> = {};
            res.judges.forEach((j: any) => { scores[j.id] = j.score; statuses[j.id] = j.status; });
            setJudgeScores(scores);
            setJudgeStatus(statuses);
            setJudgeDialogs({
                vikram: speaker === "vikram" ? [{ speaker: "judge", text: res.first_question }] : [],
                garry:  speaker === "garry"  ? [{ speaker: "judge", text: res.first_question }] : [],
                aarav:  speaker === "aarav"  ? [{ speaker: "judge", text: res.first_question }] : [],
            });
            setStage("grilling");
            toast("success", "Session Commenced", `${JUDGES[speaker].name} opens proceedings.`);
        } catch (err: any) {
            toast("error", "Session Failed", err.message || "Unable to initialise the panel session.");
        } finally {
            setIsTyping(false);
        }
    };

    const handleSendAnswer = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!userResponse.trim() || isTyping) return;
        const answer = userResponse.trim();
        setUserResponse("");
        setJudgeDialogs(prev => ({
            ...prev,
            [activeSpeaker]: [...prev[activeSpeaker], { speaker: "founder", text: answer }]
        }));
        setIsTyping(true);
        try {
            const res = await apiFetch(`/griller/${sessionId}/respond`, {
                method: "POST",
                body: JSON.stringify({ message: answer })
            });
            const updatedScores: Record<string, number> = {};
            const updatedStatus: Record<string, string> = {};
            res.judges.forEach((j: any) => { updatedScores[j.id] = j.score; updatedStatus[j.id] = j.status; });
            setJudgeScores(updatedScores);
            setJudgeStatus(updatedStatus);
            if (res.is_completed) {
                setVerdict(res.verdict);
                setJudgesVerdictData(res.judges);
                setCombinedTermSheet(res.combined_term_sheet);
                setEvaluations(res.evaluations || []);
                setReport(res.report || null);
                setStage("verdict");
                toast("info", "Panel Adjourned", "The committee has reached a decision.");
            } else {
                const prevSpeaker = res.previous_speaker;
                const nextSpeaker = res.active_speaker;
                setJudgeDialogs(prev => ({
                    ...prev,
                    [prevSpeaker]: [...prev[prevSpeaker], { speaker: "judge", text: res.previous_feedback }]
                }));
                setTimeout(() => {
                    setJudgeDialogs(prev => ({
                        ...prev,
                        [nextSpeaker]: [...prev[nextSpeaker], { speaker: "judge", text: res.next_question }]
                    }));
                    setActiveSpeaker(nextSpeaker);
                    setRoundNumber(res.current_question_index + 1);
                }, 600);
            }
        } catch (err: any) {
            toast("error", "Transmission Failed", err.message || "Unable to send response.");
        } finally {
            setIsTyping(false);
        }
    };

    const handleRestart = () => {
        setStage("setup");
        setSessionId("");
        setJudgeScores({ vikram: 50, garry: 50, aarav: 50 });
        setJudgeStatus({ vikram: "active", garry: "active", aarav: "active" });
        setJudgeDialogs({ vikram: [], garry: [], aarav: [] });
        setActiveSpeaker("vikram");
        setVerdict("");
        setJudgesVerdictData([]);
        setCombinedTermSheet(null);
        setEvaluations([]);
        setReport(null);
        setRoundNumber(1);
        setUserResponse("");
    };

    const scoreColor = (s: number, st: string) =>
        st === "dropped_out" ? T.red : s >= 70 ? T.green : s >= 40 ? T.amber : T.red;

    function isSpeakingAny(): boolean {
        return judgeStatus[activeSpeaker] === "active";
    }

    const activeJudge = JUDGES[activeSpeaker];
    const activeColors = JUDGE_COLORS[activeSpeaker];

    // ══════════════════════════════════════════════════════════════════════════
    return (
        <DashboardLayout>
            <ToastProvider />
            <div style={{ maxWidth: 1200, margin: "0 auto", padding: "32px 24px 100px", color: T.text }}>

                {/* ── Page Header ── */}
                <div style={{
                    display: "flex", justifyContent: "space-between", alignItems: "center",
                    paddingBottom: 24, marginBottom: 32,
                    borderBottom: `1px solid ${T.borderMid}`
                }}>
                    <button
                        onClick={() => router.push("/advanced")}
                        style={{
                            display: "flex", alignItems: "center", gap: 8,
                            background: "none", border: `1px solid ${T.borderStrong}`,
                            color: T.textSecond, padding: "8px 14px", cursor: "pointer",
                            fontSize: 11, letterSpacing: "0.08em", fontWeight: 600,
                            transition: "color 0.15s, border-color 0.15s",
                        }}
                        onMouseEnter={e => {
                            (e.currentTarget as HTMLButtonElement).style.color = T.text;
                            (e.currentTarget as HTMLButtonElement).style.borderColor = T.gold;
                        }}
                        onMouseLeave={e => {
                            (e.currentTarget as HTMLButtonElement).style.color = T.textSecond;
                            (e.currentTarget as HTMLButtonElement).style.borderColor = T.borderStrong;
                        }}
                    >
                        <ArrowLeft size={12} /> ADVANCED
                    </button>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <div style={{ width: 6, height: 6, background: T.gold, borderRadius: "50%" }} />
                        <span style={{ fontSize: 10, letterSpacing: "0.22em", fontWeight: 700, color: T.textDim, textTransform: "uppercase" }}>
                            Investment Panel Simulator
                        </span>
                    </div>
                </div>

                {/* ═══════════════════════════════════════════════════════════
                    STAGE 1 — SETUP
                ════════════════════════════════════════════════════════════ */}
                {stage === "setup" && (
                    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>

                        {/* Hero */}
                        <div style={{
                            background: T.card,
                            border: `1px solid ${T.borderMid}`,
                            borderTop: `3px solid ${T.gold}`,
                            padding: "48px 40px",
                            textAlign: "center",
                            marginBottom: 32,
                        }}>
                            <div style={{
                                display: "inline-flex", alignItems: "center", gap: 8,
                                background: T.goldMuted, border: `1px solid ${T.goldBorder}`,
                                padding: "5px 14px", marginBottom: 20,
                            }}>
                                <Briefcase size={10} style={{ color: T.gold }} />
                                <span style={{ fontSize: 9, letterSpacing: "0.2em", fontWeight: 700, color: T.gold, textTransform: "uppercase" }}>
                                    Multi-Agent Due Diligence
                                </span>
                            </div>
                            <h1 style={{
                                fontSize: 34, fontWeight: 800, letterSpacing: "-0.02em",
                                color: T.text, margin: "0 0 12px", lineHeight: 1.1,
                                fontFamily: "Outfit, sans-serif",
                            }}>
                                The Investment Panel
                            </h1>
                            <p style={{
                                fontSize: 13, color: T.textSecond, maxWidth: 520, margin: "0 auto",
                                lineHeight: 1.7, fontWeight: 400,
                            }}>
                                Three independent investors. Five rounds of scrutiny. Each panelist interrogates your venture from their domain — metrics, product, and vision. Secure commitment from at least two to close the round.
                            </p>

                            {/* Rule strip */}
                            <div style={{
                                display: "grid", gridTemplateColumns: "repeat(3, 1fr)",
                                gap: 0, marginTop: 36, borderTop: `1px solid ${T.border}`,
                                paddingTop: 24,
                            }}>
                                {[
                                    { icon: <Users size={14} />, label: "3 Panelists", sub: "Independent perspectives" },
                                    { icon: <Target size={14} />, label: "5 Rounds", sub: "Sequential questioning" },
                                    { icon: <TrendingUp size={14} />, label: "2/3 Majority", sub: "Required to close" },
                                ].map((item, i) => (
                                    <div key={i} style={{
                                        padding: "0 24px",
                                        borderRight: i < 2 ? `1px solid ${T.border}` : "none",
                                        display: "flex", flexDirection: "column", alignItems: "center", gap: 6,
                                    }}>
                                        <span style={{ color: T.gold }}>{item.icon}</span>
                                        <span style={{ fontSize: 12, fontWeight: 700, color: T.text }}>{item.label}</span>
                                        <span style={{ fontSize: 10, color: T.textDim, letterSpacing: "0.05em" }}>{item.sub}</span>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Panel Bios */}
                        <div style={{ marginBottom: 32 }}>
                            <div style={{
                                display: "flex", alignItems: "center", justifyContent: "space-between",
                                marginBottom: 16, paddingBottom: 12, borderBottom: `1px solid ${T.border}`
                            }}>
                                <span style={{ fontSize: 10, letterSpacing: "0.18em", fontWeight: 700, color: T.textDim, textTransform: "uppercase" }}>
                                    Panel Composition
                                </span>
                            </div>
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16 }}>
                                {Object.values(JUDGES).map(j => {
                                    const c = JUDGE_COLORS[j.id];
                                    return (
                                        <div key={j.id} style={{
                                            background: T.card, border: `1px solid ${T.borderMid}`,
                                            borderLeft: `3px solid ${c.accent}`,
                                            padding: "20px 20px 20px 18px",
                                        }}>
                                            <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
                                                <div style={{
                                                    width: 44, height: 44, overflow: "hidden",
                                                    border: `1px solid ${c.border}`, flexShrink: 0,
                                                }}>
                                                    <img src={j.avatar} alt={j.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                                                </div>
                                                <div>
                                                    <div style={{ fontSize: 13, fontWeight: 700, color: T.text, marginBottom: 1, fontFamily: "Outfit, sans-serif" }}>
                                                        {j.name}
                                                    </div>
                                                    <div style={{ fontSize: 9, letterSpacing: "0.12em", fontWeight: 700, color: c.accent, textTransform: "uppercase" }}>
                                                        {j.title}
                                                    </div>
                                                    <div style={{ fontSize: 9, color: T.textDim, marginTop: 1 }}>{j.firm}</div>
                                                </div>
                                            </div>

                                            <div style={{
                                                display: "inline-flex", alignItems: "center", gap: 5,
                                                background: c.muted, border: `1px solid ${c.border}`,
                                                padding: "3px 9px", marginBottom: 10,
                                            }}>
                                                <span style={{ fontSize: 8, letterSpacing: "0.14em", fontWeight: 700, color: c.accent, textTransform: "uppercase" }}>
                                                    {j.specialty}
                                                </span>
                                            </div>

                                            <p style={{ fontSize: 11, color: T.textSecond, lineHeight: 1.6, margin: "0 0 12px" }}>
                                                {j.shortDesc}
                                            </p>

                                            <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                                                {j.focus.map(f => (
                                                    <span key={f} style={{
                                                        fontSize: 8, padding: "3px 7px",
                                                        border: `1px solid ${T.border}`,
                                                        color: T.textDim, letterSpacing: "0.06em", fontWeight: 600,
                                                    }}>{f}</span>
                                                ))}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Submission Form */}
                        <form onSubmit={handleStartGrilling}>
                            <div style={{
                                background: T.card, border: `1px solid ${T.borderMid}`,
                                padding: "28px 28px 24px", marginBottom: 20,
                            }}>
                                <div style={{
                                    display: "flex", alignItems: "center", justifyContent: "space-between",
                                    marginBottom: 20, paddingBottom: 14, borderBottom: `1px solid ${T.border}`
                                }}>
                                    <span style={{ fontSize: 10, letterSpacing: "0.16em", fontWeight: 700, color: T.text, textTransform: "uppercase" }}>
                                        Venture Submission
                                    </span>
                                    <button
                                        type="button"
                                        onClick={handlePrefillDemo}
                                        style={{
                                            background: T.goldMuted, border: `1px solid ${T.goldBorder}`,
                                            color: T.gold, padding: "5px 12px", cursor: "pointer",
                                            fontSize: 9, letterSpacing: "0.12em", fontWeight: 700, textTransform: "uppercase",
                                        }}
                                    >
                                        Load Example
                                    </button>
                                </div>

                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
                                    <div>
                                        <label style={{
                                            display: "block", fontSize: 9, letterSpacing: "0.14em",
                                            fontWeight: 700, color: T.textDim, textTransform: "uppercase",
                                            marginBottom: 8
                                        }}>Company Name</label>
                                        <input
                                            type="text"
                                            value={startupName}
                                            onChange={e => setStartupName(e.target.value)}
                                            placeholder="e.g. EcoScale AI"
                                            style={{
                                                width: "100%", background: T.surface,
                                                border: `1px solid ${T.borderMid}`, color: T.text,
                                                padding: "10px 14px", fontSize: 12, fontWeight: 500,
                                                outline: "none", boxSizing: "border-box",
                                            }}
                                        />
                                    </div>
                                    <div>
                                        <label style={{
                                            display: "block", fontSize: 9, letterSpacing: "0.14em",
                                            fontWeight: 700, color: T.textDim, textTransform: "uppercase",
                                            marginBottom: 8
                                        }}>Sector</label>
                                        <input
                                            type="text"
                                            value={industry}
                                            onChange={e => setIndustry(e.target.value)}
                                            placeholder="e.g. CleanTech SaaS"
                                            style={{
                                                width: "100%", background: T.surface,
                                                border: `1px solid ${T.borderMid}`, color: T.text,
                                                padding: "10px 14px", fontSize: 12, fontWeight: 500,
                                                outline: "none", boxSizing: "border-box",
                                            }}
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label style={{
                                        display: "block", fontSize: 9, letterSpacing: "0.14em",
                                        fontWeight: 700, color: T.textDim, textTransform: "uppercase",
                                        marginBottom: 8
                                    }}>Executive Summary</label>
                                    <textarea
                                        value={elevatorPitch}
                                        onChange={e => setElevatorPitch(e.target.value)}
                                        placeholder="Describe your venture in one or two concise sentences..."
                                        rows={3}
                                        style={{
                                            width: "100%", background: T.surface,
                                            border: `1px solid ${T.borderMid}`, color: T.text,
                                            padding: "10px 14px", fontSize: 12, fontWeight: 500,
                                            outline: "none", resize: "none", boxSizing: "border-box",
                                            lineHeight: 1.6,
                                        }}
                                    />
                                </div>
                            </div>

                            <div style={{ display: "flex", justifyContent: "flex-end" }}>
                                <button
                                    type="submit"
                                    disabled={isTyping}
                                    style={{
                                        display: "flex", alignItems: "center", gap: 10,
                                        background: T.gold, color: "#07090f",
                                        padding: "13px 28px", border: "none", cursor: "pointer",
                                        fontSize: 11, letterSpacing: "0.14em", fontWeight: 800,
                                        textTransform: "uppercase", opacity: isTyping ? 0.5 : 1,
                                        transition: "opacity 0.15s",
                                    }}
                                >
                                    {isTyping
                                        ? <><RefreshCw size={13} style={{ animation: "spin 1s linear infinite" }} /> Initialising Session</>
                                        : <><Briefcase size={13} /> Enter the Boardroom <ChevronRight size={13} /></>
                                    }
                                </button>
                            </div>
                        </form>
                    </motion.div>
                )}

                {/* ═══════════════════════════════════════════════════════════
                    STAGE 2 — GRILLING
                ════════════════════════════════════════════════════════════ */}
                {stage === "grilling" && (
                    <div>
                        {/* Session status bar */}
                        <div style={{
                            display: "flex", alignItems: "center", justifyContent: "space-between",
                            background: T.card, border: `1px solid ${T.borderMid}`,
                            padding: "14px 20px", marginBottom: 20,
                        }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
                                <div>
                                    <span style={{ fontSize: 9, color: T.textDim, letterSpacing: "0.14em", textTransform: "uppercase", fontWeight: 600 }}>
                                        Question
                                    </span>
                                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                                        {[1,2,3,4,5].map(r => (
                                            <div key={r} style={{
                                                width: 28, height: 3,
                                                background: r <= roundNumber ? T.gold : T.textGhost,
                                                transition: "background 0.3s",
                                            }} />
                                        ))}
                                        <span style={{ fontSize: 10, color: T.textSecond, fontWeight: 700, marginLeft: 2, fontFamily: "monospace" }}>
                                            {roundNumber} / 5
                                        </span>
                                    </div>
                                </div>
                                <div style={{ width: 1, height: 32, background: T.border }} />
                                <div>
                                    <span style={{ fontSize: 9, color: T.textDim, letterSpacing: "0.14em", textTransform: "uppercase", fontWeight: 600 }}>
                                        Active Panelists
                                    </span>
                                    <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                                        {(["vikram", "garry", "aarav"] as const).map(jId => {
                                            const isOut = judgeStatus[jId] === "dropped_out";
                                            const c = JUDGE_COLORS[jId];
                                            return (
                                                <div key={jId} style={{
                                                    width: 7, height: 7, borderRadius: "50%",
                                                    background: isOut ? T.textGhost : c.accent,
                                                    transition: "background 0.4s",
                                                }} />
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                            <button
                                onClick={handleRestart}
                                style={{
                                    display: "flex", alignItems: "center", gap: 6,
                                    background: "none", border: `1px solid ${T.redBorder}`,
                                    color: T.red, padding: "6px 12px", cursor: "pointer",
                                    fontSize: 9, letterSpacing: "0.12em", fontWeight: 700, textTransform: "uppercase",
                                }}
                            >
                                <Ban size={10} /> Withdraw
                            </button>
                        </div>

                        {/* ── Three Judge Panels ── */}
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 14, marginBottom: 16 }}>
                            {(["vikram", "garry", "aarav"] as const).map(jId => {
                                const j = JUDGES[jId];
                                const c = JUDGE_COLORS[jId];
                                const score = judgeScores[jId];
                                const status = judgeStatus[jId];
                                const isOut = status === "dropped_out";
                                const isSpeaking = activeSpeaker === jId && !isOut;
                                const dialog = judgeDialogs[jId] || [];
                                // Only show the most recent judge question and founder reply
                                // so the panel never grows beyond its fixed height
                                const lastJudgeEntry = [...dialog].reverse().find(d => d.speaker === "judge");
                                const lastFounderEntry = [...dialog].reverse().find(d => d.speaker === "founder");
                                const currentExchange = [
                                    lastJudgeEntry ? { ...lastJudgeEntry, key: "judge" } : null,
                                    lastFounderEntry ? { ...lastFounderEntry, key: "founder" } : null,
                                ].filter(Boolean) as (DialogEntry & { key: string })[];

                                return (
                                    <motion.div
                                        key={jId}
                                        layout
                                        style={{
                                            background: T.card,
                                            border: `1px solid ${isSpeaking ? c.accent : isOut ? T.red : T.borderMid}`,
                                            borderTop: `3px solid ${isSpeaking ? c.accent : isOut ? T.red : T.borderMid}`,
                                            opacity: isOut ? 0.45 : 1,
                                            display: "flex", flexDirection: "column",
                                            transition: "border-color 0.3s, opacity 0.4s",
                                        }}
                                    >
                                        {/* Judge header */}
                                        <div style={{
                                            padding: "14px 16px 12px",
                                            borderBottom: `1px solid ${T.border}`,
                                            background: isSpeaking ? c.muted : "transparent",
                                        }}>
                                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                                    <div style={{
                                                        width: 36, height: 36, overflow: "hidden",
                                                        border: `1px solid ${c.border}`, flexShrink: 0,
                                                    }}>
                                                        <img src={j.avatar} alt={j.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                                                    </div>
                                                    <div>
                                                        <div style={{ fontSize: 12, fontWeight: 700, color: T.text, fontFamily: "Outfit, sans-serif" }}>
                                                            {j.name}
                                                        </div>
                                                        <div style={{ fontSize: 8, color: c.accent, letterSpacing: "0.12em", fontWeight: 700, textTransform: "uppercase", marginTop: 1 }}>
                                                            {j.specialty}
                                                        </div>
                                                    </div>
                                                </div>
                                                <div>
                                                    {isSpeaking && (
                                                        <span style={{
                                                            display: "flex", alignItems: "center", gap: 4,
                                                            background: c.muted, border: `1px solid ${c.border}`,
                                                            color: c.accent, padding: "3px 8px",
                                                            fontSize: 8, letterSpacing: "0.14em", fontWeight: 700, textTransform: "uppercase",
                                                        }}>
                                                            <Mic size={8} /> Live
                                                        </span>
                                                    )}
                                                    {isOut && (
                                                        <span style={{
                                                            display: "flex", alignItems: "center", gap: 4,
                                                            background: T.redMuted, border: `1px solid ${T.redBorder}`,
                                                            color: T.red, padding: "3px 8px",
                                                            fontSize: 8, letterSpacing: "0.14em", fontWeight: 700, textTransform: "uppercase",
                                                        }}>
                                                            <MicOff size={8} /> Passed
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Interest meter */}
                                        <div style={{ padding: "10px 16px 8px" }}>
                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
                                                <span style={{ fontSize: 8, color: T.textDim, letterSpacing: "0.12em", fontWeight: 600, textTransform: "uppercase" }}>
                                                    Conviction
                                                </span>
                                                <span style={{
                                                    fontSize: 10, fontFamily: "monospace", fontWeight: 700,
                                                    color: scoreColor(score, status)
                                                }}>
                                                    {score}%
                                                </span>
                                            </div>
                                            <div style={{ height: 3, background: T.textGhost, overflow: "hidden" }}>
                                                <div style={{
                                                    height: "100%", width: `${score}%`,
                                                    background: scoreColor(score, status),
                                                    transition: "width 0.7s ease, background 0.4s",
                                                }} />
                                            </div>
                                        </div>

                                        {/* Current exchange — fixed height, shows only active Q&A */}
                                        <div style={{
                                            height: 220,
                                            padding: "10px 14px 12px",
                                            display: "flex", flexDirection: "column", justifyContent: "flex-end",
                                            gap: 8,
                                        }}>
                                            {currentExchange.length === 0 ? (
                                                <div style={{
                                                    display: "flex", alignItems: "center", justifyContent: "center",
                                                    flexDirection: "column", gap: 8, height: "100%",
                                                }}>
                                                    <div style={{
                                                        width: 28, height: 28, border: `1px solid ${T.border}`,
                                                        display: "flex", alignItems: "center", justifyContent: "center",
                                                    }}>
                                                        <Users size={12} style={{ color: T.textDim }} />
                                                    </div>
                                                    <span style={{ fontSize: 10, color: T.textDim, fontStyle: "italic" }}>
                                                        Awaiting turn
                                                    </span>
                                                </div>
                                            ) : (
                                                <AnimatePresence mode="popLayout">
                                                    {currentExchange.map(d => (
                                                        <motion.div
                                                            key={`${jId}-${d.key}-${roundNumber}`}
                                                            initial={{ opacity: 0, y: 6 }}
                                                            animate={{ opacity: 1, y: 0 }}
                                                            exit={{ opacity: 0, y: -4 }}
                                                            transition={{ duration: 0.22 }}
                                                            style={{ display: "flex", justifyContent: d.speaker === "founder" ? "flex-end" : "flex-start" }}
                                                        >
                                                            <div style={{
                                                                maxWidth: "91%",
                                                                background: d.speaker === "judge" ? c.muted : T.goldMuted,
                                                                border: `1px solid ${d.speaker === "judge" ? c.border : T.goldBorder}`,
                                                                padding: "8px 11px",
                                                            }}>
                                                                <span style={{
                                                                    display: "block", fontSize: 7, fontWeight: 700,
                                                                    letterSpacing: "0.14em", textTransform: "uppercase",
                                                                    color: d.speaker === "judge" ? c.accent : T.gold,
                                                                    marginBottom: 4,
                                                                }}>
                                                                    {d.speaker === "judge" ? j.name : "Founder"}
                                                                </span>
                                                                <p style={{
                                                                    margin: 0, fontSize: 11, color: T.text,
                                                                    lineHeight: 1.55, fontWeight: 400,
                                                                    whiteSpace: "pre-wrap",
                                                                    wordBreak: "break-word",
                                                                    display: "-webkit-box",
                                                                    WebkitLineClamp: 6,
                                                                    WebkitBoxOrient: "vertical",
                                                                    overflow: "hidden",
                                                                }}>
                                                                    {d.text}
                                                                </p>
                                                            </div>
                                                        </motion.div>
                                                    ))}
                                                </AnimatePresence>
                                            )}
                                        </div>
                                    </motion.div>
                                );
                            })}
                        </div>

                        {/* ── Response Panel ── */}
                        <div style={{
                            background: T.card,
                            border: `1px solid ${isSpeakingAny() ? activeColors?.border : T.borderMid}`,
                            borderLeft: `3px solid ${isSpeakingAny() ? activeColors?.accent : T.borderMid}`,
                            padding: "18px 20px",
                            marginBottom: 14,
                            transition: "border-color 0.3s",
                        }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
                                <div style={{
                                    width: 32, height: 32, overflow: "hidden",
                                    border: `1px solid ${activeColors?.border}`, flexShrink: 0,
                                }}>
                                    <img src={activeJudge?.avatar} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                                </div>
                                <div>
                                    <div style={{ fontSize: 9, color: activeColors?.accent, letterSpacing: "0.14em", fontWeight: 700, textTransform: "uppercase" }}>
                                        Responding to {activeJudge?.name}
                                    </div>
                                    <div style={{ fontSize: 9, color: T.textDim, marginTop: 1 }}>
                                        {activeJudge?.specialty} · {activeJudge?.firm}
                                    </div>
                                </div>
                            </div>
                            <form onSubmit={handleSendAnswer} style={{ display: "flex", gap: 10 }}>
                                <input
                                    ref={inputRef}
                                    type="text"
                                    required
                                    disabled={isTyping}
                                    value={userResponse}
                                    onChange={e => setUserResponse(e.target.value)}
                                    placeholder={`Address ${activeJudge?.name}'s question...`}
                                    style={{
                                        flex: 1, background: T.surface,
                                        border: `1px solid ${T.borderStrong}`, color: T.text,
                                        padding: "11px 16px", fontSize: 12, fontWeight: 500,
                                        outline: "none",
                                    }}
                                />
                                <button
                                    type="submit"
                                    disabled={isTyping || !userResponse.trim()}
                                    style={{
                                        display: "flex", alignItems: "center", gap: 8,
                                        background: T.gold, color: "#07090f", border: "none",
                                        padding: "11px 20px", cursor: "pointer",
                                        fontSize: 10, letterSpacing: "0.12em", fontWeight: 800,
                                        textTransform: "uppercase", flexShrink: 0,
                                        opacity: isTyping || !userResponse.trim() ? 0.35 : 1,
                                        transition: "opacity 0.15s",
                                    }}
                                >
                                    {isTyping
                                        ? <RefreshCw size={12} style={{ animation: "spin 1s linear infinite" }} />
                                        : <><Send size={12} /> Submit</>
                                    }
                                </button>
                            </form>
                        </div>

                        {/* Guidance note */}
                        <div style={{
                            display: "flex", alignItems: "flex-start", gap: 10,
                            background: T.goldMuted, border: `1px solid ${T.goldBorder}`,
                            padding: "10px 14px",
                        }}>
                            <Info size={12} style={{ color: T.gold, marginTop: 1, flexShrink: 0 }} />
                            <p style={{ margin: 0, fontSize: 10, color: T.textSecond, lineHeight: 1.6 }}>
                                One panelist questions at a time, selected sequentially. Tailor your response to the active investor's domain —
                                the remaining panelists are observing and updating their assessments in real time.
                            </p>
                        </div>
                    </div>
                )}

                {/* ═══════════════════════════════════════════════════════════
                    STAGE 3 — VERDICT
                ════════════════════════════════════════════════════════════ */}
                {stage === "verdict" && (
                    <motion.div
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.35 }}
                    >
                        {/* Decision banner */}
                        <div style={{
                            background: T.card,
                            border: `1px solid ${verdict === "ACCEPTED" ? T.greenBorder : T.redBorder}`,
                            borderTop: `3px solid ${verdict === "ACCEPTED" ? T.green : T.red}`,
                            padding: "44px 40px",
                            textAlign: "center",
                            marginBottom: 28,
                        }}>
                            <div style={{ marginBottom: 16 }}>
                                {verdict === "ACCEPTED"
                                    ? <Trophy size={40} style={{ color: T.green, margin: "0 auto" }} />
                                    : <XCircle size={40} style={{ color: T.red, margin: "0 auto" }} />
                                }
                            </div>
                            <div style={{
                                fontSize: 9, letterSpacing: "0.22em", fontWeight: 700,
                                color: verdict === "ACCEPTED" ? T.green : T.red,
                                textTransform: "uppercase", marginBottom: 12,
                            }}>
                                Panel Decision
                            </div>
                            <h2 style={{
                                fontSize: 32, fontWeight: 800, letterSpacing: "-0.02em",
                                color: T.text, margin: "0 0 10px", fontFamily: "Outfit, sans-serif",
                            }}>
                                {verdict === "ACCEPTED" ? "Investment Confirmed" : "No Investment"}
                            </h2>
                            <p style={{ fontSize: 12, color: T.textSecond, maxWidth: 480, margin: "0 auto", lineHeight: 1.7 }}>
                                {verdict === "ACCEPTED"
                                    ? "A majority of the panel has committed capital. Term sheets are being prepared for review."
                                    : "The panel did not reach the required majority. Review the individual assessments below and refine your position."}
                            </p>
                        </div>

                        {/* Individual verdicts */}
                        <div style={{ marginBottom: 20 }}>
                            <div style={{
                                fontSize: 9, letterSpacing: "0.16em", fontWeight: 700, color: T.textDim,
                                textTransform: "uppercase", marginBottom: 14, paddingBottom: 10,
                                borderBottom: `1px solid ${T.border}`
                            }}>
                                Individual Assessments
                            </div>
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 14 }}>
                                {judgesVerdictData.map((v: any) => {
                                    const j = JUDGES[v.id];
                                    const c = JUDGE_COLORS[v.id];
                                    const accepted = v.verdict === "ACCEPTED";
                                    return (
                                        <div key={v.id} style={{
                                            background: T.card,
                                            border: `1px solid ${accepted ? T.greenBorder : T.borderMid}`,
                                            borderTop: `3px solid ${accepted ? T.green : T.borderMid}`,
                                            padding: "18px 18px 16px",
                                        }}>
                                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, paddingBottom: 10, borderBottom: `1px solid ${T.border}` }}>
                                                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                                    <div style={{ width: 36, height: 36, overflow: "hidden", border: `1px solid ${c.border}` }}>
                                                        <img src={j?.avatar} alt={v.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                                                    </div>
                                                    <div>
                                                        <div style={{ fontSize: 12, fontWeight: 700, color: T.text, fontFamily: "Outfit, sans-serif" }}>{v.name}</div>
                                                        <div style={{ fontSize: 8, color: c.accent, letterSpacing: "0.1em", fontWeight: 700, textTransform: "uppercase", marginTop: 1 }}>{j?.firm}</div>
                                                    </div>
                                                </div>
                                                <span style={{
                                                    display: "flex", alignItems: "center", gap: 4,
                                                    background: accepted ? T.greenMuted : T.redMuted,
                                                    border: `1px solid ${accepted ? T.greenBorder : T.redBorder}`,
                                                    color: accepted ? T.green : T.red,
                                                    padding: "4px 9px", fontSize: 8,
                                                    letterSpacing: "0.12em", fontWeight: 700, textTransform: "uppercase",
                                                }}>
                                                    {accepted ? <CheckCircle2 size={9} /> : <XCircle size={9} />}
                                                    {accepted ? "Invest" : "Pass"}
                                                </span>
                                            </div>

                                            <p style={{ fontSize: 11, color: T.textSecond, lineHeight: 1.6, fontStyle: "italic", margin: "0 0 12px", paddingBottom: 12, borderBottom: `1px solid ${T.border}` }}>
                                                "{v.verdict_reason}"
                                            </p>

                                            {/* Grade grid */}
                                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: accepted && v.term_sheet ? 14 : 0 }}>
                                                {Object.entries(v.grades || {}).map(([key, grade]) => (
                                                    <div key={key} style={{
                                                        background: T.surface, border: `1px solid ${T.border}`,
                                                        padding: "6px 8px", display: "flex", justifyContent: "space-between", alignItems: "center",
                                                    }}>
                                                        <span style={{ fontSize: 8, color: T.textDim, letterSpacing: "0.08em", textTransform: "uppercase", fontWeight: 600 }}>{key}</span>
                                                        <span style={{ fontSize: 11, fontFamily: "monospace", fontWeight: 700, color: c.accent }}>{grade as string}</span>
                                                    </div>
                                                ))}
                                            </div>

                                            {accepted && v.term_sheet && (
                                                <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 12, display: "flex", flexDirection: "column", gap: 5 }}>
                                                    <span style={{ fontSize: 8, color: T.textDim, letterSpacing: "0.14em", fontWeight: 700, textTransform: "uppercase", marginBottom: 2 }}>
                                                        Proposed Terms
                                                    </span>
                                                    {[
                                                        { label: "Capital", value: `₹${(v.term_sheet.amount / 10000000).toFixed(2)} Cr` },
                                                        { label: "Valuation", value: `₹${(v.term_sheet.post_money_val / 10000000).toFixed(2)} Cr` },
                                                        { label: "Dilution", value: `${v.term_sheet.equity_dilution}%` },
                                                    ].map(row => (
                                                        <div key={row.label} style={{ display: "flex", justifyContent: "space-between" }}>
                                                            <span style={{ fontSize: 10, color: T.textDim }}>{row.label}</span>
                                                            <span style={{ fontSize: 10, fontFamily: "monospace", fontWeight: 700, color: T.green }}>{row.value}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Syndicate term sheet */}
                        {verdict === "ACCEPTED" && combinedTermSheet && (
                            <div style={{
                                background: T.card,
                                border: `1px solid ${T.greenBorder}`,
                                borderTop: `3px solid ${T.green}`,
                                padding: "22px 24px",
                                marginBottom: 24,
                            }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 18, paddingBottom: 14, borderBottom: `1px solid ${T.border}` }}>
                                    <CheckCircle2 size={14} style={{ color: T.green }} />
                                    <span style={{ fontSize: 10, letterSpacing: "0.16em", fontWeight: 700, color: T.text, textTransform: "uppercase" }}>
                                        Syndicate Term Sheet
                                    </span>
                                </div>
                                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
                                    {[
                                        { label: "Total Investment", value: `₹${(combinedTermSheet.amount / 10000000).toFixed(2)} Cr`, color: T.green },
                                        { label: "Post-Money Valuation", value: `₹${(combinedTermSheet.post_money_val / 10000000).toFixed(2)} Cr`, color: T.text },
                                        { label: "Equity Dilution", value: `${combinedTermSheet.equity_dilution}%`, color: T.text },
                                        { label: "Instrument", value: combinedTermSheet.instrument, color: T.text },
                                    ].map(item => (
                                        <div key={item.label} style={{
                                            background: T.surface, border: `1px solid ${T.border}`,
                                            padding: "14px 16px",
                                        }}>
                                            <div style={{ fontSize: 8, color: T.textDim, letterSpacing: "0.14em", fontWeight: 700, textTransform: "uppercase", marginBottom: 6 }}>
                                                {item.label}
                                            </div>
                                            <div style={{ fontSize: 16, fontFamily: "monospace", fontWeight: 700, color: item.color }}>
                                                {item.value}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* ── Syndicate Investment Report ── */}
                        {report && (
                            <div style={{ marginTop: 32, marginBottom: 32 }}>
                                <div style={{
                                    fontSize: 10, letterSpacing: "0.18em", fontWeight: 700, color: T.textDim,
                                    textTransform: "uppercase", marginBottom: 14, paddingBottom: 10,
                                    borderBottom: `1px solid ${T.border}`
                                }}>
                                    Committee Syndicate Report
                                </div>
                                
                                {/* Executive Summary */}
                                <div style={{
                                    background: T.card,
                                    border: `1px solid ${report.passed ? T.greenBorder : T.redBorder}`,
                                    borderLeft: `4px solid ${report.passed ? T.green : T.red}`,
                                    padding: "24px",
                                    marginBottom: 20,
                                    borderRadius: "0px",
                                }}>
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                                        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: T.text, fontFamily: "Outfit, sans-serif", letterSpacing: "-0.01em" }}>
                                            {report.verdict_title}
                                        </h3>
                                        <span style={{
                                            fontSize: 9, letterSpacing: "0.14em", fontWeight: 800,
                                            color: report.passed ? T.green : T.red,
                                            background: report.passed ? T.greenMuted : T.redMuted,
                                            border: `1px solid ${report.passed ? T.greenBorder : T.redBorder}`,
                                            padding: "3px 10px", textTransform: "uppercase"
                                        }}>
                                            {report.passed ? "APPROVED" : "REJECTED"}
                                        </span>
                                    </div>
                                    <p style={{ margin: 0, fontSize: 12, color: T.textSecond, lineHeight: 1.7 }}>
                                        {report.executive_summary}
                                    </p>
                                </div>

                                {/* Report Tab Headers */}
                                <div style={{
                                    display: "flex", gap: 1, background: T.border,
                                    marginBottom: 16, borderBottom: `1px solid ${T.borderMid}`
                                }}>
                                    {[
                                        { id: "timeline", label: "Timeline Scorecard" },
                                        { id: "evidence", label: "Evidence & Citations" },
                                        { id: "strengths", label: "Strengths & Gaps" },
                                        { id: "recommendations", label: "Recommendations" }
                                    ].map(tab => {
                                        const active = reportTab === tab.id;
                                        return (
                                            <button
                                                key={tab.id}
                                                type="button"
                                                onClick={() => setReportTab(tab.id)}
                                                style={{
                                                    flex: 1, padding: "12px 16px", background: active ? T.surface : "none",
                                                    border: "none", borderBottom: active ? `2px solid ${T.gold}` : "none",
                                                    color: active ? T.text : T.textSecond, fontSize: 10,
                                                    letterSpacing: "0.08em", fontWeight: 700, textTransform: "uppercase",
                                                    cursor: "pointer", transition: "all 0.15s", borderRadius: "0px"
                                                }}
                                            >
                                                {tab.label}
                                            </button>
                                        );
                                    })}
                                </div>

                                {/* Tab Contents */}
                                <div style={{ minHeight: 200 }}>
                                    {/* Timeline Scorecard */}
                                    {reportTab === "timeline" && evaluations && evaluations.length > 0 && (
                                        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                                            {evaluations.map((ev, index) => {
                                                const j = JUDGES[ev.judge_id];
                                                const c = JUDGE_COLORS[ev.judge_id];
                                                return (
                                                    <div key={index} style={{
                                                        background: T.card, border: `1px solid ${T.borderMid}`,
                                                        padding: "18px 20px", borderRadius: "0px"
                                                    }}>
                                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, paddingBottom: 8, borderBottom: `1px solid ${T.border}` }}>
                                                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                                                <div style={{ width: 28, height: 28, overflow: "hidden", border: `1px solid ${c.border}` }}>
                                                                    <img src={j?.avatar} alt={j?.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                                                                </div>
                                                                <div>
                                                                    <span style={{ fontSize: 11, fontWeight: 700, color: T.text }}>{j?.name}</span>
                                                                    <span style={{ fontSize: 9, color: T.textDim, marginLeft: 8 }}>{j?.specialty}</span>
                                                                </div>
                                                            </div>
                                                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                                                <span style={{ fontSize: 9, color: T.textDim }}>Round {ev.round} Score:</span>
                                                                <span style={{
                                                                    fontSize: 12, fontFamily: "monospace", fontWeight: 700,
                                                                    color: ev.score >= 70 ? T.green : ev.score >= 40 ? T.amber : T.red
                                                                }}>{ev.score}/100</span>
                                                            </div>
                                                        </div>
                                                        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                                                            <div>
                                                                <span style={{ display: "block", fontSize: 8, color: T.textDim, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 4 }}>Question</span>
                                                                <p style={{ margin: 0, fontSize: 11, color: T.textSecond, fontStyle: "italic", lineHeight: 1.55 }}>"{ev.question}"</p>
                                                            </div>
                                                            <div>
                                                                <span style={{ display: "block", fontSize: 8, color: T.textDim, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 4 }}>Founder Answer</span>
                                                                <p style={{ margin: 0, fontSize: 11, color: T.text, lineHeight: 1.55 }}>{ev.answer}</p>
                                                            </div>
                                                            <div style={{ background: T.surface, border: `1px solid ${T.border}`, padding: "8px 12px", marginTop: 4, borderRadius: "0px" }}>
                                                                <span style={{ display: "block", fontSize: 8, color: c.accent, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 2 }}>Judge Critique (Evidence)</span>
                                                                <p style={{ margin: 0, fontSize: 11, color: T.textSecond, lineHeight: 1.55 }}>{ev.evaluation}</p>
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}

                                    {/* Evidence & Citations */}
                                    {reportTab === "evidence" && report.evidence_points && (
                                        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                                            {report.evidence_points.map((pt: any, index: number) => {
                                                const jId = Object.keys(JUDGES).find(k => JUDGES[k].name === pt.judge) || "vikram";
                                                const c = JUDGE_COLORS[jId];
                                                return (
                                                    <div key={index} style={{
                                                        background: T.card, border: `1px solid ${T.borderMid}`,
                                                        borderLeft: `3px solid ${c.accent}`,
                                                        padding: "16px 20px", borderRadius: "0px"
                                                    }}>
                                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                                                            <span style={{ fontSize: 9, letterSpacing: "0.1em", fontWeight: 700, color: c.accent, textTransform: "uppercase" }}>
                                                                {pt.judge} · Round {pt.round} Evidence
                                                            </span>
                                                        </div>
                                                        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                                            <div style={{ fontSize: 12, fontWeight: 600, color: T.text }}>
                                                                {pt.statement}
                                                            </div>
                                                            <p style={{ margin: 0, fontSize: 11, color: T.textSecond, lineHeight: 1.6 }}>
                                                                {pt.explanation}
                                                            </p>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}

                                    {/* Strengths & Gaps */}
                                    {reportTab === "strengths" && (
                                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                                            <div style={{
                                                background: T.card, border: `1px solid ${T.greenBorder}`,
                                                borderTop: `3px solid ${T.green}`, padding: "20px", borderRadius: "0px"
                                            }}>
                                                <h4 style={{ margin: "0 0 14px", fontSize: 12, fontWeight: 800, color: T.green, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                                                    Key Strengths
                                                </h4>
                                                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: T.textSecond, display: "flex", flexDirection: "column", gap: 10, lineHeight: 1.6 }}>
                                                    {report.strengths && report.strengths.map((str: string, index: number) => (
                                                        <li key={index}>{str}</li>
                                                    ))}
                                                </ul>
                                            </div>
                                            <div style={{
                                                background: T.card, border: `1px solid ${T.redBorder}`,
                                                borderTop: `3px solid ${T.red}`, padding: "20px", borderRadius: "0px"
                                            }}>
                                                <h4 style={{ margin: "0 0 14px", fontSize: 12, fontWeight: 800, color: T.red, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                                                    Critical Gaps
                                                </h4>
                                                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: T.textSecond, display: "flex", flexDirection: "column", gap: 10, lineHeight: 1.6 }}>
                                                    {report.weaknesses && report.weaknesses.map((weak: string, index: number) => (
                                                        <li key={index}>{weak}</li>
                                                    ))}
                                                </ul>
                                            </div>
                                        </div>
                                    )}

                                    {/* Recommendations */}
                                    {reportTab === "recommendations" && report.recommendations && (
                                        <div style={{
                                            background: T.card, border: `1px solid ${T.borderMid}`,
                                            padding: "24px 28px", borderRadius: "0px"
                                        }}>
                                            <h4 style={{ margin: "0 0 18px", fontSize: 12, fontWeight: 800, color: T.gold, letterSpacing: "0.1em", textTransform: "uppercase" }}>
                                                Syndicate Next Steps
                                            </h4>
                                            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                                                {report.recommendations.map((rec: string, index: number) => (
                                                    <div key={index} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                                                        <div style={{
                                                            width: 20, height: 20, background: T.goldMuted, border: `1px solid ${T.goldBorder}`,
                                                            display: "flex", alignItems: "center", justifyContent: "center",
                                                            fontSize: 10, fontFamily: "monospace", fontWeight: 700, color: T.gold, flexShrink: 0
                                                        }}>
                                                            {index + 1}
                                                        </div>
                                                        <p style={{ margin: 0, fontSize: 12, color: T.text, lineHeight: 1.6 }}>
                                                            {rec}
                                                        </p>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        <div style={{ display: "flex", justifyContent: "center", paddingTop: 8 }}>
                            <button
                                onClick={handleRestart}
                                style={{
                                    background: "none", border: `1px solid ${T.borderStrong}`,
                                    color: T.textSecond, padding: "11px 24px", cursor: "pointer",
                                    fontSize: 10, letterSpacing: "0.14em", fontWeight: 700, textTransform: "uppercase",
                                }}
                            >
                                New Submission
                            </button>
                        </div>
                    </motion.div>
                )}

                {/* spin keyframe */}
                <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
            </div>
        </DashboardLayout>
    );
}