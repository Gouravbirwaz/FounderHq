"use client";
import React, { useState, useEffect, Suspense } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { 
    ArrowLeft, MapPin, Users, Globe, Mail, Linkedin, Sparkles, 
    Building, UserCheck, RefreshCw, AlertCircle, CalendarDays, ExternalLink
} from "lucide-react";
import { ToastProvider } from "@/components/ui/Toast";

// ─── Design Tokens (matches ProspectsPage) ───────────────────────────────────
const T = {
    gold:       "var(--accent-violet, #FFFFFF)",
    goldMuted:  "var(--accent-soft, rgba(255,255,255,0.09))",
    goldBorder: "var(--accent-border, rgba(255,255,255,0.28))",
    up:         "#10B981",
    upBg:       "rgba(16, 185, 129,0.08)",
    warn:       "var(--text-secondary, #A1A1AA)",
    warnBg:     "rgba(196,160,58,0.08)",
    neutral:    "#6B7280",
    neutralBg:  "rgba(107,114,128,0.08)",
    text:       "var(--text-primary)",
    textMuted:  "var(--text-secondary)",
    textDim:    "var(--text-tertiary)",
    border:     "var(--border-default)",
    borderStrong: "var(--border-hover)",
    surface:    "var(--surface-1)",
    card:       "var(--card-bg)",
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

function ProspectDetailContent() {
    const params = useParams();
    const router = useRouter();
    const searchParams = useSearchParams();
    const userQuery = searchParams.get("q") || "";
    const { user } = useAuth();
    const isFree = !user?.is_pro;
    const prospectId = params.id as string;

    const [prospect, setProspect] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [aiInsight, setAiInsight] = useState<string>("");
    const [aiLoading, setAiLoading] = useState<boolean>(true);
    const [aiError, setAiError] = useState<string>("");
    const fetchedRef = React.useRef<string | null>(null);

    // Reset AI loading/insight states when navigating to a new prospect ID
    useEffect(() => {
        setAiInsight("");
        setAiLoading(true);
        setAiError("");
        fetchedRef.current = null;
    }, [prospectId]);

    useEffect(() => {
        const fetchDetails = async () => {
            setLoading(true);
            setError("");
            try {
                const response = await apiFetch(`/prospects/${prospectId}?q=${encodeURIComponent(userQuery)}`);
                const data = response;
                if (data) data.lead_score = data.lead_score ?? 0;
                setProspect(data);
            } catch (err: any) {
                setError(err.message || "Failed to load prospect details.");
            } finally {
                setLoading(false);
            }
        };

        if (prospectId) {
            fetchDetails();
        }
    }, [prospectId]);

    useEffect(() => {
        const fetchAiInsight = async () => {
            if (fetchedRef.current === prospectId) return;
            fetchedRef.current = prospectId;

            setAiLoading(true);
            setAiError("");
            try {
                const response = await apiFetch(`/prospects/${prospectId}/ai-insight?q=${encodeURIComponent(userQuery)}`);
                if (response && response.ai_insight) {
                    setAiInsight(response.ai_insight);
                }
            } catch (err: any) {
                // If it fails, allow retry on next render by clearing ref
                fetchedRef.current = null;
                setAiError(err.message || "Failed to load AI lead intelligence.");
            } finally {
                setAiLoading(false);
            }
        };

        if (prospectId && prospect) {
            fetchAiInsight();
        }
    }, [prospectId, prospect]);

    const borderLine = `1px solid ${T.border}`;
    const borderStrong = `1px solid ${T.borderStrong}`;

    if (loading) {
        return (
            <DashboardLayout>
                <div style={{ maxWidth: 1000, margin: "0 auto", padding: "120px 24px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14 }}>
                    <RefreshCw size={32} style={{ color: T.gold }} className="animate-spin" />
                    <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, letterSpacing: "0.12em", textTransform: "uppercase" }}>
                        Retrieving prospect records...
                    </span>
                </div>
            </DashboardLayout>
        );
    }

    if (error || !prospect) {
        return (
            <DashboardLayout>
                <ToastProvider />
                <div style={{ maxWidth: 1000, margin: "0 auto", padding: "80px 24px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16 }}>
                    <AlertCircle size={36} style={{ color: T.gold }} />
                    <h2 style={{ fontSize: 18, fontWeight: 600, color: T.text, margin: 0 }}>Record Not Found</h2>
                    <p style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase", textAlign: "center", maxWidth: 380, lineHeight: 1.5, margin: 0 }}>
                        {error || "This prospect record does not exist or has been deleted."}
                    </p>
                    <button onClick={() => router.push("/prospects")}
                        style={{
                            display: "flex", alignItems: "center", gap: 7,
                            padding: "7px 16px", background: "transparent",
                            border: borderLine, color: T.textMuted,
                            fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                            letterSpacing: "0.12em", textTransform: "uppercase",
                            cursor: "pointer", transition: "all 0.15s",
                            borderRadius: "12px"
                        }}
                        onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.borderStrong; (e.currentTarget as HTMLButtonElement).style.color = T.text; }}
                        onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.border; (e.currentTarget as HTMLButtonElement).style.color = T.textMuted; }}
                    >
                        <ArrowLeft size={11} /> Back to Discovery Desk
                    </button>
                </div>
            </DashboardLayout>
        );
    }

    const safeScore = prospect.lead_score ?? 0;
    const badgeColorRaw = safeScore === 0 ? T.neutral : safeScore >= 80 ? T.up : safeScore >= 70 ? T.warn : "#EF4444";

    return (
        <DashboardLayout>
            <ToastProvider />
            {/* DM Mono font — same as ProspectsPage */}
            <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&display=swap');`}</style>

            <div style={{ maxWidth: 1000, margin: "0 auto", padding: "28px 24px 80px" }}>
                
                {/* Back Button Header */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 16, marginBottom: 24 }}>
                    <button onClick={() => router.push("/prospects")}
                        style={{
                            display: "flex", alignItems: "center", gap: 7,
                            padding: "7px 16px", background: "transparent",
                            border: borderLine, color: T.textMuted,
                            fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                            letterSpacing: "0.12em", textTransform: "uppercase",
                            cursor: "pointer", transition: "all 0.15s",
                            borderRadius: "12px"
                        }}
                        onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.borderStrong; (e.currentTarget as HTMLButtonElement).style.color = T.text; }}
                        onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.border; (e.currentTarget as HTMLButtonElement).style.color = T.textMuted; }}
                    >
                        <ArrowLeft size={11} />
                        Back to Discovery Desk
                    </button>
                    
                    <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, letterSpacing: "0.1em", textTransform: "uppercase" }}>
                        PROSPECT ID: {prospectId}
                    </span>
                </div>

                {/* Profile Header Row */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 20, marginBottom: 24, flexWrap: "wrap", gap: 16 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                        <div style={{
                            width: 48, height: 48, display: "flex", alignItems: "center", justifyContent: "center",
                            border: `1px solid color-mix(in srgb, ${prospect.entity_type === 'people' ? '#9B7FE8' : T.gold} 19%, transparent)`,
                            background: `color-mix(in srgb, ${prospect.entity_type === 'people' ? '#9B7FE8' : T.gold} 5%, transparent)`,
                            color: prospect.entity_type === 'people' ? '#9B7FE8' : T.gold,
                            fontFamily: T.mono, fontSize: 14, fontWeight: 600,
                            borderRadius: "12px"
                        }}>
                            {prospect.name.split(" ").slice(0, 2).map((w: string) => w[0]).join("").toUpperCase()}
                        </div>
                        <div>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                <h1 style={{ fontSize: 22, fontWeight: 600, color: T.text, margin: 0, letterSpacing: "-0.02em" }}>{prospect.name}</h1>
                                <span style={{
                                    fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.08em",
                                    textTransform: "uppercase", padding: "2px 8px", border: `1px solid ${T.goldBorder}`, color: T.gold, background: T.goldMuted,
                                    borderRadius: "12px"
                                }}>{prospect.industry}</span>
                            </div>
                            <p style={{ fontFamily: T.mono, fontSize: 9, color: T.textMuted, margin: "6px 0 0", display: "flex", alignItems: "center", gap: 4 }}>
                                <MapPin size={10} style={{ color: T.gold }} />
                                {prospect.location}
                            </p>
                        </div>
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                        <a href={prospect.website} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>
                            <button style={{
                                padding: "7px 16px", background: "transparent", border: borderLine,
                                color: T.textMuted, fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                letterSpacing: "0.12em", textTransform: "uppercase", cursor: "pointer", transition: "all 0.15s",
                                borderRadius: "12px", display: "flex", alignItems: "center", gap: 6
                            }}
                                onMouseEnter={e => { e.currentTarget.style.borderColor = T.borderStrong; e.currentTarget.style.color = T.text; }}
                                onMouseLeave={e => { e.currentTarget.style.borderColor = T.border; e.currentTarget.style.color = T.textMuted; }}
                            >
                                <Globe size={11} /> Website <ExternalLink size={10} />
                            </button>
                        </a>
                        <button onClick={() => isFree ? router.push("/billing") : router.push("/huddle")}
                            style={{
                                padding: "7px 16px",
                                background: "transparent",
                                border: isFree ? `1px dashed ${T.neutral}` : `1px solid ${T.goldBorder}`,
                                color: isFree ? T.textDim : T.gold,
                                fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                letterSpacing: "0.12em", textTransform: "uppercase", cursor: "pointer", transition: "all 0.15s",
                                borderRadius: "12px", display: "flex", alignItems: "center", gap: 6,
                                opacity: isFree ? 0.7 : 1
                            }}
                            onMouseEnter={e => { if (!isFree) e.currentTarget.style.background = T.goldMuted; }}
                            onMouseLeave={e => { if (!isFree) e.currentTarget.style.background = "transparent"; }}
                            title={isFree ? "Upgrade to Pro to book Huddle Calls" : "Book Huddle Call"}
                        >
                            <CalendarDays size={11} /> {isFree ? "Huddle Locked" : "Book Huddle Call"}
                        </button>
                    </div>
                </div>

                {/* Split Layout */}
                <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 20 }}>
                    
                    {/* Left: main contents */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                        {/* Description */}
                        <div style={{ border: borderLine, borderRadius: 14, padding: 20, background: T.card, display: "flex", flexDirection: "column", gap: 12 }}>
                            <SectionLabel>About</SectionLabel>
                            <p style={{ fontSize: 12, color: T.textMuted, lineHeight: 1.6, margin: 0 }}>
                                {prospect.description}
                            </p>
                        </div>

                        {/* AI insights */}
                        <div style={{ border: borderLine, borderRadius: 14, borderLeft: `3px solid ${T.gold}`, padding: 20, background: T.goldMuted, display: "flex", flexDirection: "column", gap: 12 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <Sparkles size={13} style={{ color: T.gold }} />
                                <SectionLabel>AI Lead Intelligence</SectionLabel>
                            </div>
                            {aiLoading ? (
                                <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "4px 0" }}>
                                    <RefreshCw size={12} style={{ color: T.gold }} className="animate-spin" />
                                    <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textMuted, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                                        Analyzing prospect data and generating custom pitch angle...
                                    </span>
                                </div>
                            ) : aiError ? (
                                <p style={{ fontFamily: T.mono, fontSize: 10, color: "#EF4444", lineHeight: 1.6, margin: 0 }}>
                                    {aiError}
                                </p>
                            ) : (
                                <p style={{ fontFamily: T.mono, fontSize: 10, color: T.text, lineHeight: 1.6, margin: 0 }}>
                                    {aiInsight || "No AI insight generated."}
                                </p>
                            )}
                        </div>

                        {/* Needs */}
                        {prospect.needs && prospect.needs.length > 0 && (
                            <div style={{ border: borderLine, borderRadius: 14, padding: 20, background: T.card, display: "flex", flexDirection: "column", gap: 12 }}>
                                <SectionLabel>Active Venture Needs</SectionLabel>
                                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                    {prospect.needs.map((need: string) => (
                                        <span key={need} style={{
                                            fontFamily: T.mono, fontSize: 9, color: T.text, border: borderLine, background: "var(--surface-1)", padding: "4px 10px",
                                            borderRadius: "12px"
                                        }}>
                                            {need}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Right Column: Metadata & Decision makers */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                        
                        {/* Score Indicator */}
                        <div style={{ border: borderLine, borderRadius: 14, padding: 20, background: T.card, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", gap: 12 }}>
                            <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.08em" }}>Lead Matching Score</span>
                            <span style={{
                                fontFamily: T.mono, fontSize: 24, fontWeight: 600, color: badgeColorRaw, border: `1px solid color-mix(in srgb, ${badgeColorRaw} 16%, transparent)`, background: `color-mix(in srgb, ${badgeColorRaw} 5%, transparent)`, padding: "6px 16px",
                                borderRadius: "12px"
                            }}>
                                {safeScore}%
                            </span>
                            <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>Based on sector demands, growth, and team matching.</span>
                        </div>

                        {/* Metadata Details */}
                        <div style={{ border: borderLine, borderRadius: 14, padding: 20, background: T.card, display: "flex", flexDirection: "column", gap: 12 }}>
                            <SectionLabel>Venture Details</SectionLabel>
                            <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 11, fontFamily: T.mono }}>
                                <div style={{ display: "flex", justifyContent: "space-between", borderBottom: borderLine, paddingBottom: 6 }}>
                                    <span style={{ color: T.textDim }}>Team Size:</span>
                                    <span style={{ color: T.text, display: "flex", alignItems: "center", gap: 4 }}><Users size={11} /> {prospect.size} members</span>
                                </div>
                                <div style={{ display: "flex", justifyContent: "space-between", borderBottom: borderLine, paddingBottom: 6 }}>
                                    <span style={{ color: T.textDim }}>Funding Stage:</span>
                                    <span style={{ color: T.gold, border: `1px solid ${T.goldBorder}`, borderRadius: 8, background: T.goldMuted, padding: "2px 8px", fontSize: 9 }}>{prospect.funding_stage.toUpperCase()}</span>
                                </div>
                                <div style={{ display: "flex", flexDirection: "column", gap: 4, borderBottom: borderLine, paddingBottom: 6 }}>
                                    <span style={{ color: T.textDim }}>Funding Info:</span>
                                    <span style={{ color: T.textMuted, lineHeight: 1.4 }}>{prospect.funding_detail || "N/A"}</span>
                                </div>
                                <div style={{ display: "flex", justifyItems: "center", justifyContent: "space-between", alignItems: "center" }}>
                                    <span style={{ color: T.textDim }}>Contact:</span>
                                    {isFree ? (
                                        <span style={{ filter: "blur(4px)", userSelect: "none", pointerEvents: "none", fontFamily: T.mono, fontSize: 10 }}>hello@company.com</span>
                                    ) : (
                                        <a href={`mailto:${prospect.contact_email}`} style={{ color: T.gold, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 600 }}>
                                            <Mail size={11} /> {prospect.contact_email}
                                        </a>
                                    )}
                                </div>
                                {isFree && (
                                    <div style={{ marginTop: 8, padding: "8px 10px", border: `1px dashed ${T.goldBorder}`, borderRadius: 12, background: T.goldMuted, display: "flex", flexDirection: "column", gap: 4 }}>
                                        <span style={{ fontSize: 9, color: T.gold, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase" }}>Pro Feature</span>
                                        <span style={{ fontSize: 8, color: T.textMuted }}>Contact details are locked. <a href="/billing" style={{ color: T.gold, textDecoration: "underline" }}>Upgrade to Pro</a> to unlock.</span>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Decision Makers */}
                        {prospect.decision_makers && prospect.decision_makers.length > 0 && (
                            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                                <SectionLabel>Decision Makers</SectionLabel>
                                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                    {prospect.decision_makers.map((dm: any) => (
                                        <div key={dm.name} style={{ border: borderLine, borderRadius: 12, padding: 14, background: T.card, display: "flex", justifyItems: "center", justifyContent: "space-between", alignItems: "center" }}>
                                            <div>
                                                <p style={{ fontSize: 12, fontWeight: 600, color: T.text, margin: 0 }}>{dm.name}</p>
                                                <p style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, margin: "2px 0 0" }}>{dm.role}</p>
                                            </div>
                                            <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                                                {isFree ? (
                                                    <div style={{ display: "flex", alignItems: "center", gap: 4, opacity: 0.6 }} title="Upgrade to Pro to unlock contacts">
                                                        <span style={{ fontSize: 8, color: T.textDim, fontFamily: T.mono, textTransform: "uppercase" }}>Locked</span>
                                                    </div>
                                                ) : (
                                                    <>
                                                        <a href={`mailto:${dm.email}`}
                                                            style={{
                                                                width: 26, height: 26, display: "flex", alignItems: "center", justifyContent: "center",
                                                                border: borderLine, color: T.textDim, transition: "all 0.15s", borderRadius: "12px"
                                                            }}
                                                            title="Email"
                                                            onMouseEnter={e => { e.currentTarget.style.borderColor = T.borderStrong; e.currentTarget.style.color = T.text; }}
                                                            onMouseLeave={e => { e.currentTarget.style.borderColor = T.border; e.currentTarget.style.color = T.textDim; }}
                                                        >
                                                            <Mail size={11} />
                                                        </a>
                                                        <a href={dm.linkedin} target="_blank" rel="noopener noreferrer"
                                                            style={{
                                                                width: 26, height: 26, display: "flex", alignItems: "center", justifyContent: "center",
                                                                border: borderLine, color: T.textDim, transition: "all 0.15s", borderRadius: "12px"
                                                            }}
                                                            title="LinkedIn"
                                                            onMouseEnter={e => { e.currentTarget.style.borderColor = T.borderStrong; e.currentTarget.style.color = T.text; }}
                                                            onMouseLeave={e => { e.currentTarget.style.borderColor = T.border; e.currentTarget.style.color = T.textDim; }}
                                                        >
                                                            <Linkedin size={11} />
                                                        </a>
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                </div>

            </div>
        </DashboardLayout>
    );
}

export default function ProspectDetailPage() {
    return (
        <Suspense fallback={
            <DashboardLayout>
                <div style={{ maxWidth: 1000, margin: "0 auto", padding: "120px 24px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14 }}>
                    <RefreshCw size={32} style={{ color: T.gold }} className="animate-spin" />
                    <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, letterSpacing: "0.12em", textTransform: "uppercase" }}>Retrieving prospect records...</span>
                </div>
            </DashboardLayout>
        }>
            <ProspectDetailContent />
        </Suspense>
    );
}
