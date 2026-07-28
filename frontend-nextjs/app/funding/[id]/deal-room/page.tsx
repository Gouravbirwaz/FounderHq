"use client";

import { useEffect, useState, use } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { NeonButton } from "@/components/ui/NeonButton";
import { ToastProvider, toast } from "@/components/ui/Toast";
import { useAuth } from "@/hooks/useAuth";
import { apiFetch } from "@/lib/api";
import { motion, AnimatePresence } from "framer-motion";
import {
    ArrowLeft,
    Shield,
    Lock,
    Unlock,
    FileText,
    Download,
    MessageSquare,
    Send,
    User,
    Clock,
    AlertTriangle,
    CheckCircle2,
    Sliders,
    Percent,
    Database,
    Sparkles,
    Briefcase,
    Activity,
    Plus,
    Check
} from "lucide-react";

// ─── Design Tokens (matches prospects/page.tsx) ──────────────────────────────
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

export default function DealRoomPage() {
    const params = useParams();
    const router = useRouter();
    const campaignId = params.id as string;
    const { user } = useAuth();

    // API state
    const [campaign, setCampaign] = useState<any>(null);
    const [dealRoom, setDealRoom] = useState<any>(null);
    const [aiReport, setAiReport] = useState<any>(null);
    const [allocations, setAllocations] = useState<any>(null);
    const [loading, setLoading] = useState(true);

    // NDA signing state
    const [ndaName, setNdaName] = useState("");
    const [ndaChecked, setNdaChecked] = useState(false);
    const [signingNda, setSigningNda] = useState(false);

    // QA Board state
    const [newQuestion, setNewQuestion] = useState("");
    const [askingQuestion, setAskingQuestion] = useState(false);
    const [replyingToQId, setReplyingToQId] = useState<string | null>(null);
    const [replyText, setReplyText] = useState("");
    const [submittingReply, setSubmittingReply] = useState(false);

    // Reservation Slider state
    const [reservationAmount, setReservationAmount] = useState<number>(0);
    const [reservingAllocation, setReservingAllocation] = useState(false);

    // Shared Doc Upload State (for Founders)
    const [showUploadForm, setShowUploadForm] = useState(false);
    const [docName, setDocName] = useState("");
    const [docUrl, setDocUrl] = useState("");
    const [docCategory, setDocCategory] = useState("diligence");
    const [uploadingDoc, setUploadingDoc] = useState(false);

    // Tab state
    const [activeTab, setActiveTab] = useState<"ai" | "docs" | "qa" | "logs">("ai");

    const fetchData = async () => {
        setLoading(true);
        try {
            // 1. Fetch main campaign metadata
            const campData = await apiFetch(`/funding/campaigns/${campaignId}`);
            setCampaign(campData);

            // 2. Fetch Deal Room (will return nda_required if not signed)
            const roomData = await apiFetch(`/funding/campaigns/${campaignId}/deal-room`);
            setDealRoom(roomData);

            // Set default slider value based on min_investment
            if (campData && campData.min_investment) {
                setReservationAmount(campData.min_investment);
            }

            // 3. If NDA signed, load gated assets
            if (roomData && roomData.has_signed_nda) {
                const [aiData, allocData] = await Promise.all([
                    apiFetch(`/funding/campaigns/${campaignId}/deal-room/ai-report`),
                    apiFetch(`/funding/campaigns/${campaignId}/allocations`)
                ]);
                setAiReport(aiData);
                setAllocations(allocData);
            }
        } catch (err: any) {
            toast("error", "Access Denied", err.message || "Failed to load Gated Deal Room.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (campaignId) {
            fetchData();
        }
    }, [campaignId]);

    const isOwner = campaign && campaign.owner_id === (user?.id || user?.user_id);
    const isAdmin = user && user.role === "admin";

    // Handle NDA Signature Submit
    const handleSignNda = async () => {
        if (!ndaChecked) {
            toast("error", "NDA Consent Required", "You must check the consent box to proceed.");
            return;
        }
        if (!ndaName.trim()) {
            toast("error", "Signature Required", "Please type your full name as an electronic signature.");
            return;
        }

        setSigningNda(true);
        try {
            await apiFetch(`/funding/campaigns/${campaignId}/deal-room/sign-nda`, {
                method: "POST",
                body: JSON.stringify({ confirm_full_name: ndaName })
            });
            toast("success", "Access Granted", "NDA signed successfully. Gated assets unlocked.");
            fetchData();
        } catch (err: any) {
            toast("error", "Signature Failed", err.message);
        } finally {
            setSigningNda(false);
        }
    };

    // Handle Allocation Reservation
    const handleReserveAllocation = async () => {
        if (reservationAmount <= 0) {
            toast("error", "Invalid Amount", "Please select a valid reservation amount.");
            return;
        }

        setReservingAllocation(true);
        try {
            await apiFetch(`/funding/campaigns/${campaignId}/allocation`, {
                method: "POST",
                body: JSON.stringify({ amount: reservationAmount })
            });
            toast("success", "Commitment Logged", "Allocation slot reserved! Locked for 7 days.");
            
            // Reload allocations ledger
            const allocData = await apiFetch(`/funding/campaigns/${campaignId}/allocations`);
            setAllocations(allocData);
        } catch (err: any) {
            toast("error", "Reservation Failed", err.message);
        } finally {
            setReservingAllocation(false);
        }
    };

    // Handle QA Submission
    const handleAskQuestion = async () => {
        if (!newQuestion.trim()) return;

        // Anti-bypass check
        const contactPattern = /[\w.-]+@[\w.-]+\.\w+|(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g;
        if (contactPattern.test(newQuestion)) {
            toast("error", "Security Guard", "Sharing phone numbers or emails is prohibited. Use this Q&A board strictly.");
            return;
        }

        setAskingQuestion(true);
        try {
            await apiFetch(`/funding/campaigns/${campaignId}/deal-room/ask`, {
                method: "POST",
                body: JSON.stringify({ question: newQuestion })
            });
            toast("success", "Question Posted", "Your question has been posted to the board.");
            setNewQuestion("");
            
            // Refresh room to load new question
            const roomData = await apiFetch(`/funding/campaigns/${campaignId}/deal-room`);
            setDealRoom(roomData);
        } catch (err: any) {
            toast("error", "Post Failed", err.message);
        } finally {
            setAskingQuestion(false);
        }
    };

    // Handle QA Answer Submission
    const handleAnswerQuestion = async (qId: string) => {
        if (!replyText.trim()) return;

        setSubmittingReply(true);
        try {
            await apiFetch(`/funding/campaigns/${campaignId}/deal-room/answer/${qId}`, {
                method: "POST",
                body: JSON.stringify({ answer: replyText })
            });
            toast("success", "Answer Submitted", "Response saved and broadcasted.");
            setReplyText("");
            setReplyingToQId(null);
            
            // Refresh room
            const roomData = await apiFetch(`/funding/campaigns/${campaignId}/deal-room`);
            setDealRoom(roomData);
        } catch (err: any) {
            toast("error", "Submit Failed", err.message);
        } finally {
            setSubmittingReply(false);
        }
    };

    // Handle dilignece document sharing (Founders only)
    const handleShareDocument = async () => {
        if (!docName.trim()) {
            toast("error", "Details Needed", "Please enter a document name.");
            return;
        }

        setUploadingDoc(true);
        try {
            await apiFetch(`/funding/campaigns/${campaignId}/deal-room/document`, {
                method: "POST",
                body: JSON.stringify({
                    name: docName,
                    file_url: docUrl || "https://mock-storage.supabase.co/diligence_added.pdf",
                    category: docCategory
                })
            });
            toast("success", "Document Shared", "Secured diligence asset listed.");
            setDocName("");
            setDocUrl("");
            setShowUploadForm(false);

            // Refresh room
            const roomData = await apiFetch(`/funding/campaigns/${campaignId}/deal-room`);
            setDealRoom(roomData);
        } catch (err: any) {
            toast("error", "Share Failed", err.message);
        } finally {
            setUploadingDoc(false);
        }
    };

    if (loading) {
        return (
            <DashboardLayout>
                <div style={{ textAlign: "center", padding: "80px 0", color: T.textDim, fontSize: "12px", fontFamily: T.mono }}>
                    Initializing Gated Deal Room...
                </div>
            </DashboardLayout>
        );
    }

    const hasSignedNda = dealRoom && dealRoom.has_signed_nda;
    const borderLine = `1px solid ${T.border}`;

    return (
        <DashboardLayout>
            <ToastProvider />
            <style>{`
                @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600&family=Outfit:wght@300;400;500;600;700;800;900&display=swap');
            `}</style>
            
            <div style={{ maxWidth: 1400, margin: "0 auto", padding: "28px 24px 80px", fontFamily: "Outfit, sans-serif" }}>
                
                {/* Back Link */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "24px" }}>
                    <Link href={`/funding/${campaignId}`} style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "11px", fontWeight: 600, color: T.textDim, fontFamily: T.mono, textTransform: "uppercase", textDecoration: "none" }}>
                        <ArrowLeft size={12} /> Back to Showcase Listing
                    </Link>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", fontWeight: 700, fontFamily: T.mono }}>
                        {hasSignedNda ? (
                            <span style={{ color: T.up, display: "flex", alignItems: "center", gap: "4px" }}>
                                <Unlock size={12} /> NDA UNLOCKED GATED ACCESS
                            </span>
                        ) : (
                            <span style={{ color: T.warn, display: "flex", alignItems: "center", gap: "4px" }}>
                                <Lock size={12} /> GATED ROOM LOCKED
                            </span>
                        )}
                    </div>
                </div>

                {/* NDA Gated overlay wall */}
                {!hasSignedNda ? (
                    <div style={{ 
                        borderRadius: "20px", 
                        border: `1px solid ${T.warn}30`, 
                        backgroundColor: T.card, 
                        padding: "40px", 
                        display: "flex",
                        flexDirection: "column",
                        gap: "28px"
                    }}>
                        <div style={{ maxWidth: "650px", margin: "0 auto", textAlign: "center" }}>
                            <div style={{ 
                                width: "48px", 
                                height: "48px", 
                                borderRadius: "50%", 
                                backgroundColor: T.warnBg, 
                                border: `1px solid ${T.warn}30`, 
                                color: T.warn, 
                                display: "flex", 
                                alignItems: "center", 
                                justifyContent: "center", 
                                margin: "0 auto 16px" 
                            }}>
                                <Lock size={20} />
                            </div>
                            <h1 style={{ fontSize: "24px", fontWeight: 700, color: T.text, margin: "0 0 12px", letterSpacing: "-0.02em" }}>Non-Disclosure Agreement Required</h1>
                            <p style={{ fontSize: "13px", color: T.textMuted, lineHeight: 1.6, margin: 0 }}>
                                You are entering the secure Deal Room for <b>{dealRoom?.company_name || "Startup Round"}</b>. To view sensitive cap tables, certified P&L ledgers, IP ownership details, and calculated AI diligence scorecards, you must electronically sign the platform NDA.
                            </p>
                        </div>

                        {/* Scrollable NDA details block */}
                        <div style={{ 
                            maxWidth: "750px", 
                            margin: "0 auto", 
                            width: "100%",
                            height: "220px", 
                            overflowY: "auto", 
                            border: borderLine, 
                            backgroundColor: T.surface, 
                            borderRadius: "12px", 
                            padding: "20px", 
                            fontSize: "12px", 
                            color: T.textMuted, 
                            lineHeight: 1.6, 
                            display: "flex",
                            flexDirection: "column",
                            gap: "12px"
                        }}>
                            <p style={{ fontWeight: 700, color: T.text, textTransform: "uppercase", margin: 0, fontSize: "11px", fontFamily: T.mono }}>FOUNDERHQ SECURITY PROTOCOL NDA & ALLOCATION RULES</p>
                            <p style={{ margin: 0 }}>
                                1. <b>Confidentiality of Diligence Materials</b>: Recipient agrees that all financial models, balance sheets, founder agreements, and metrics generated by the AI assessment engine are highly confidential. They must not be copied, shared, or published to third parties without direct written authorization.
                            </p>
                            <p style={{ margin: 0 }}>
                                2. <b>Masked Identity & Anti-Bypass Principle</b>: Investor agrees not to search for, lookup, or contact the founding team via direct telephone, email, WhatsApp, or third-party message servers outside of this Deal Room. All communication and due diligence inquiries must be processed strictly through the threaded Q&A board.
                            </p>
                            <p style={{ margin: 0 }}>
                                3. <b>Allocation Locks</b>: Any soft commitment allocation reserved through the interactive reservation slider is held in reserve for a period of exactly 7 days. If investor verification documents or transfer details are not uploaded, the slot will be released back to the general funding pool.
                            </p>
                            <p style={{ margin: 0 }}>
                                4. <b>Platform Fees</b>: Startup agrees to pay the successful platform transaction fees (ranging from 2% to 5%) upon round closing.
                            </p>
                        </div>

                        {/* Signature inputs */}
                        <div style={{ 
                            maxWidth: "400px", 
                            margin: "0 auto", 
                            width: "100%",
                            padding: "24px", 
                            backgroundColor: T.surface, 
                            border: borderLine, 
                            borderRadius: "16px", 
                            display: "flex",
                            flexDirection: "column",
                            gap: "16px"
                        }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                <input 
                                    type="checkbox" 
                                    id="nda-agree" 
                                    checked={ndaChecked}
                                    onChange={(e) => setNdaChecked(e.target.checked)}
                                    style={{ width: "14px", height: "14px", cursor: "pointer" }}
                                />
                                <label htmlFor="nda-agree" style={{ fontSize: "12px", fontWeight: 600, color: T.text, cursor: "pointer" }}>
                                    I agree to the terms of the NDA
                                </label>
                            </div>

                            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                <label style={{ fontSize: "10px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textMuted, letterSpacing: "0.08em" }}>Confirm Signature (Type Full Name)</label>
                                <input 
                                    type="text" 
                                    value={ndaName}
                                    onChange={(e) => setNdaName(e.target.value)}
                                    placeholder={user?.name || "Your legal signature"}
                                    style={{
                                        width: "100%",
                                        backgroundColor: T.card,
                                        border: borderLine,
                                        borderRadius: "8px",
                                        height: "40px",
                                        padding: "0 12px",
                                        fontSize: "12px",
                                        color: T.text,
                                        outline: "none"
                                    }}
                                />
                            </div>

                            <button 
                                onClick={handleSignNda}
                                disabled={signingNda}
                                style={{
                                    width: "100%",
                                    height: "40px",
                                    fontSize: "11px",
                                    fontFamily: T.mono,
                                    fontWeight: 700,
                                    textTransform: "uppercase",
                                    letterSpacing: "0.08em",
                                    backgroundColor: T.gold,
                                    color: "#000000",
                                    border: "none",
                                    borderRadius: "4px",
                                    cursor: "pointer",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    gap: "6px"
                                }}
                            >
                                <Lock size={12} /> Sign NDA & Enter Deal Room
                            </button>
                        </div>
                    </div>
                ) : (
                    /* Active Gated Deal Room */
                    <div className="grid grid-cols-1 lg:grid-cols-3" style={{ gap: "28px" }}>
                        
                        {/* LEFT & CENTER: Tabs and dynamic asset list (2/3 width) */}
                        <div className="lg:col-span-2" style={{ display: "flex", flexDirection: "column", gap: "28px" }}>
                            
                            {/* Header */}
                            <div style={{ 
                                padding: "24px", 
                                backgroundColor: T.card, 
                                border: borderLine, 
                                borderRadius: "20px"
                            }}>
                                <h1 style={{ fontSize: "24px", fontWeight: 700, color: T.text, margin: "0 0 4px", letterSpacing: "-0.02em" }}>{dealRoom.company_name}</h1>
                                <p style={{ fontSize: "10px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.up, margin: 0, letterSpacing: "0.08em", display: "flex", alignItems: "center", gap: "4px" }}>
                                    <Unlock size={11} /> SECURED DEAL ROOM ACTIVE
                                </p>
                            </div>

                            {/* Tab Selectors */}
                            <div style={{ display: "flex", borderBottom: borderLine, gap: "8px", overflowX: "auto" }}>
                                {[
                                    { id: "ai", label: "🤖 AI Scorecard" },
                                    { id: "docs", label: "📁 Diligence Vault" },
                                    { id: "qa", label: "💬 Gated Q&A Board" },
                                    ...(isOwner || isAdmin ? [{ id: "logs", label: "📋 Audit Logs" }] : [])
                                ].map(tab => (
                                    <button
                                        key={tab.id}
                                        onClick={() => setActiveTab(tab.id as any)}
                                        style={{
                                            padding: "10px 16px",
                                            fontSize: "11px",
                                            fontWeight: 600,
                                            fontFamily: T.mono,
                                            textTransform: "uppercase",
                                            letterSpacing: "0.05em",
                                            background: "transparent",
                                            border: "none",
                                            borderBottom: activeTab === tab.id ? `2px solid ${T.gold}` : "2px solid transparent",
                                            color: activeTab === tab.id ? T.gold : T.textDim,
                                            cursor: "pointer",
                                            transition: "all 0.2s",
                                            whiteSpace: "nowrap"
                                        }}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>

                            {/* Tab Content */}
                            <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
                                
                                {/* TAB 1: AI Scorecard */}
                                {activeTab === "ai" && aiReport && (
                                    <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
                                        
                                        {/* Overall Quality Ring and Summary */}
                                        <div 
                                            style={{ 
                                                padding: "24px", 
                                                backgroundColor: T.card, 
                                                border: borderLine, 
                                                borderRadius: "20px",
                                                gap: "24px",
                                                alignItems: "center"
                                            }}
                                            className="grid grid-cols-1 md:grid-cols-3"
                                        >
                                            <div 
                                                style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", paddingRight: "0px", padding: "16px 0", borderColor: T.border, borderStyle: "solid" }}
                                                className="md:col-span-1 border-r-0 md:border-r"
                                            >
                                                <div style={{ 
                                                    width: "88px", 
                                                    height: "88px", 
                                                    borderRadius: "50%", 
                                                    border: `3px solid ${T.goldBorder}`, 
                                                    borderTopColor: T.gold, 
                                                    display: "flex", 
                                                    flexDirection: "column", 
                                                    alignItems: "center", 
                                                    justifyContent: "center",
                                                    boxShadow: `0 0 20px ${T.gold}15`
                                                }}>
                                                    <span style={{ fontSize: "28px", fontWeight: 800, color: T.text, fontFamily: T.mono }}>{aiReport.quality_score}</span>
                                                    <span style={{ fontSize: "8px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textDim }}>Quality</span>
                                                </div>
                                                <p style={{ fontSize: "9px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.gold, margin: "12px 0 0", letterSpacing: "0.1em", display: "flex", alignItems: "center", gap: "4px" }}>
                                                    <Sparkles size={10} /> AI Evaluation
                                                </p>
                                            </div>
                                            <div className="md:col-span-2" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                                                <h3 style={{ fontSize: "11px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textMuted, margin: 0, letterSpacing: "0.08em", display: "flex", alignItems: "center", gap: "4px" }}>
                                                    <FileText size={12} /> Executive Investment Summary
                                                </h3>
                                                <p style={{ fontSize: "13px", color: T.text, lineHeight: 1.6, margin: 0, fontStyle: "italic", fontWeight: 500 }}>
                                                    "{aiReport.investment_summary}"
                                                </p>
                                            </div>
                                        </div>

                                        {/* Sub score breakdown grid */}
                                        <div className="grid grid-cols-1 md:grid-cols-2" style={{ gap: "16px" }}>
                                            {[
                                                { label: "Market Potential Score", score: aiReport.market_potential_score, color: T.gold },
                                                { label: "Financial Health Score", score: T.up, color: T.up },
                                                { label: "Founder Credibility Index", score: aiReport.founder_credibility_score, color: T.gold },
                                                { label: "Fraud Prevention Index", score: aiReport.fraud_detection_score, color: T.gold },
                                            ].map((metric, i) => (
                                                <div key={i} style={{ 
                                                    padding: "16px", 
                                                    backgroundColor: T.card, 
                                                    border: borderLine, 
                                                    borderRadius: "16px",
                                                    display: "flex",
                                                    flexDirection: "column",
                                                    gap: "10px"
                                                }}>
                                                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", fontWeight: 600, color: T.text }}>
                                                        <span>{metric.label}</span>
                                                        <span style={{ fontFamily: T.mono, fontWeight: 700 }}>{metric.score}/100</span>
                                                    </div>
                                                    <div style={{ width: "100%", height: "6px", backgroundColor: T.surface, borderRadius: "3px", overflow: "hidden" }}>
                                                        <div 
                                                            style={{ 
                                                                height: "100%", 
                                                                backgroundColor: metric.color === T.up ? T.up : T.gold,
                                                                width: `${metric.score}%` 
                                                            }}
                                                        />
                                                    </div>
                                                </div>
                                            ))}

                                            {/* Special Risk metric */}
                                            <div style={{ 
                                                gridColumn: "1 / -1",
                                                padding: "16px", 
                                                backgroundColor: T.card, 
                                                border: `1px solid ${T.warn}30`, 
                                                borderRadius: "16px",
                                                display: "flex",
                                                flexDirection: "column",
                                                gap: "10px"
                                            }}>
                                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", fontWeight: 600 }}>
                                                    <span style={{ color: T.warn, display: "flex", alignItems: "center", gap: "6px" }}>
                                                        <AlertTriangle size={12} /> Calculated Investment Risk Score
                                                    </span>
                                                    <span style={{ color: T.warn, fontFamily: T.mono, fontWeight: 700 }}>{aiReport.investment_risk_score}% Risk</span>
                                                </div>
                                                <div style={{ width: "100%", height: "6px", backgroundColor: T.surface, borderRadius: "3px", overflow: "hidden" }}>
                                                    <div 
                                                        style={{ 
                                                            height: "100%", 
                                                            backgroundColor: T.warn, 
                                                            width: `${aiReport.investment_risk_score}%` 
                                                        }}
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* TAB 2: Diligence Vault */}
                                {activeTab === "docs" && (
                                    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                            <h3 style={{ fontSize: "11px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textMuted, margin: 0, letterSpacing: "0.08em" }}>Verified Diligence Documents</h3>
                                            {isOwner && (
                                                <button 
                                                    onClick={() => setShowUploadForm(!showUploadForm)}
                                                    style={{
                                                        padding: "6px 12px",
                                                        fontSize: "10px",
                                                        fontFamily: T.mono,
                                                        fontWeight: 700,
                                                        textTransform: "uppercase",
                                                        letterSpacing: "0.05em",
                                                        backgroundColor: T.goldMuted,
                                                        color: T.gold,
                                                        border: `1px solid ${T.goldBorder}`,
                                                        borderRadius: "4px",
                                                        cursor: "pointer",
                                                        display: "flex",
                                                        alignItems: "center",
                                                        gap: "4px"
                                                    }}
                                                >
                                                    <Plus size={11} /> Share Document
                                                </button>
                                            )}
                                        </div>

                                        {/* Gated file upload helper (Founder/Owner view only) */}
                                        {isOwner && showUploadForm && (
                                            <div style={{ 
                                                padding: "20px", 
                                                backgroundColor: T.card, 
                                                border: `1px solid ${T.goldBorder}`, 
                                                borderRadius: "16px",
                                                display: "flex",
                                                flexDirection: "column",
                                                gap: "16px"
                                            }}>
                                                <h4 style={{ fontSize: "13px", fontWeight: 700, color: T.text, margin: 0 }}>Upload New Diligence Attachment</h4>
                                                <div className="grid grid-cols-1 md:grid-cols-2" style={{ gap: "16px" }}>
                                                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                                        <label style={{ fontSize: "10px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textDim }}>Document Title</label>
                                                        <input 
                                                            type="text" 
                                                            value={docName}
                                                            onChange={(e) => setDocName(e.target.value)}
                                                            placeholder="e.g. FY 2026 Audit Report"
                                                            style={{
                                                                width: "100%",
                                                                backgroundColor: T.surface,
                                                                border: borderLine,
                                                                borderRadius: "8px",
                                                                height: "36px",
                                                                padding: "0 12px",
                                                                fontSize: "12px",
                                                                color: T.text,
                                                                outline: "none"
                                                            }}
                                                        />
                                                    </div>
                                                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                                        <label style={{ fontSize: "10px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textDim }}>Document URL (Optional Mock)</label>
                                                        <input 
                                                            type="text" 
                                                            value={docUrl}
                                                            onChange={(e) => setDocUrl(e.target.value)}
                                                            placeholder="Leave empty for mock url"
                                                            style={{
                                                                width: "100%",
                                                                backgroundColor: T.surface,
                                                                border: borderLine,
                                                                borderRadius: "8px",
                                                                height: "36px",
                                                                padding: "0 12px",
                                                                fontSize: "12px",
                                                                color: T.text,
                                                                outline: "none"
                                                            }}
                                                        />
                                                    </div>
                                                </div>
                                                <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                                                    <button 
                                                        onClick={() => setShowUploadForm(false)}
                                                        style={{
                                                            padding: "6px 12px",
                                                            fontSize: "10px",
                                                            fontFamily: T.mono,
                                                            fontWeight: 700,
                                                            textTransform: "uppercase",
                                                            backgroundColor: "transparent",
                                                            color: T.textMuted,
                                                            border: borderLine,
                                                            borderRadius: "4px",
                                                            cursor: "pointer"
                                                        }}
                                                    >
                                                        Cancel
                                                    </button>
                                                    <button 
                                                        onClick={handleShareDocument} 
                                                        disabled={uploadingDoc}
                                                        style={{
                                                            padding: "6px 12px",
                                                            fontSize: "10px",
                                                            fontFamily: T.mono,
                                                            fontWeight: 700,
                                                            textTransform: "uppercase",
                                                            backgroundColor: T.gold,
                                                            color: "#000000",
                                                            border: "none",
                                                            borderRadius: "4px",
                                                            cursor: "pointer"
                                                        }}
                                                    >
                                                        Upload Document
                                                    </button>
                                                </div>
                                            </div>
                                        )}

                                        {/* Document listings table */}
                                        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                                            {dealRoom.documents && dealRoom.documents.length === 0 ? (
                                                <div style={{ textAlign: "center", padding: "40px 0", backgroundColor: T.card, border: borderLine, borderRadius: "16px", color: T.textDim, fontSize: "11px", fontFamily: T.mono }}>
                                                    No diligence documents have been uploaded yet.
                                                </div>
                                            ) : (
                                                dealRoom.documents.map((doc: any, idx: number) => (
                                                    <div 
                                                        key={idx}
                                                        style={{
                                                            padding: "16px",
                                                            backgroundColor: T.card,
                                                            border: borderLine,
                                                            borderRadius: "16px",
                                                            display: "flex",
                                                            justifyContent: "space-between",
                                                            alignItems: "center",
                                                            gap: "16px"
                                                        }}
                                                    >
                                                        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                                                            <div style={{ padding: "8px", borderRadius: "8px", backgroundColor: T.goldMuted, color: T.gold }}>
                                                                <FileText size={16} />
                                                            </div>
                                                            <div>
                                                                <p style={{ fontSize: "13px", fontWeight: 700, color: T.text, margin: 0 }}>{doc.name}</p>
                                                                <p style={{ fontSize: "9px", fontFamily: T.mono, color: T.textDim, textTransform: "uppercase", margin: "2px 0 0" }}>{doc.category || "General"} · verified</p>
                                                            </div>
                                                        </div>
                                                        {doc.url ? (
                                                            <a href={doc.url} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>
                                                                <button style={{
                                                                    padding: "6px 12px",
                                                                    fontSize: "10px",
                                                                    fontFamily: T.mono,
                                                                    fontWeight: 700,
                                                                    textTransform: "uppercase",
                                                                    backgroundColor: "transparent",
                                                                    color: T.gold,
                                                                    border: `1px solid ${T.goldBorder}`,
                                                                    borderRadius: "4px",
                                                                    cursor: "pointer",
                                                                    display: "flex",
                                                                    alignItems: "center",
                                                                    gap: "4px"
                                                                }}>
                                                                    <Download size={11} /> View File
                                                                </button>
                                                            </a>
                                                        ) : (
                                                            <span style={{ fontSize: "9px", fontFamily: T.mono, fontWeight: 700, color: "#EF4444", display: "flex", alignItems: "center", gap: "4px", backgroundColor: "rgba(239,68,68,0.05)", padding: "4px 8px", border: "1px solid rgba(239,68,68,0.1)", borderRadius: "4px" }}>
                                                                <Lock size={10} /> Locked (Accredited Only)
                                                            </span>
                                                        )}
                                                    </div>
                                                ))
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* TAB 3: Gated Q&A Board */}
                                {activeTab === "qa" && (
                                    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                                        <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                                            <h3 style={{ fontSize: "11px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textMuted, margin: 0, letterSpacing: "0.08em" }}>Secure Q&A Collaboration Board</h3>
                                            <p style={{ fontSize: "11px", color: T.textDim, margin: 0 }}>
                                                All communication must stay inside the Deal Room. Direct offline contact details (phone numbers, emails) are prohibited to ensure verified records.
                                            </p>
                                        </div>

                                        {/* QA Post Box (Investors only) */}
                                        {!isOwner && (
                                            <div style={{ 
                                                padding: "16px", 
                                                backgroundColor: T.card, 
                                                border: borderLine, 
                                                borderRadius: "16px",
                                                display: "flex",
                                                flexDirection: "column",
                                                gap: "12px"
                                            }}>
                                                <textarea 
                                                    value={newQuestion}
                                                    onChange={(e) => setNewQuestion(e.target.value)}
                                                    placeholder="Ask the founding team about financials, tech stack, roadmap, or growth metrics..."
                                                    style={{
                                                        width: "100%",
                                                        backgroundColor: T.surface,
                                                        border: borderLine,
                                                        borderRadius: "8px",
                                                        padding: "12px",
                                                        fontSize: "12px",
                                                        color: T.text,
                                                        outline: "none",
                                                        minHeight: "80px"
                                                    }}
                                                />
                                                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                                                    <button 
                                                        onClick={handleAskQuestion}
                                                        disabled={askingQuestion}
                                                        style={{
                                                            padding: "6px 12px",
                                                            fontSize: "11px",
                                                            fontFamily: T.mono,
                                                            fontWeight: 700,
                                                            textTransform: "uppercase",
                                                            backgroundColor: T.gold,
                                                            color: "#000000",
                                                            border: "none",
                                                            borderRadius: "4px",
                                                            cursor: "pointer",
                                                            display: "flex",
                                                            alignItems: "center",
                                                            gap: "4px"
                                                        }}
                                                    >
                                                        Post Question <Send size={11} />
                                                    </button>
                                                </div>
                                            </div>
                                        )}

                                        {/* Questions thread list */}
                                        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                                            {dealRoom.questions && dealRoom.questions.length === 0 ? (
                                                <div style={{ textAlign: "center", padding: "40px 0", backgroundColor: T.card, border: borderLine, borderRadius: "16px", color: T.textDim, fontSize: "11px", fontFamily: T.mono }}>
                                                    No inquiries have been posted yet.
                                                </div>
                                            ) : (
                                                dealRoom.questions.map((q: any) => (
                                                    <div 
                                                        key={q.q_id}
                                                        style={{
                                                            padding: "20px",
                                                            backgroundColor: T.card,
                                                            border: borderLine,
                                                            borderRadius: "16px",
                                                            display: "flex",
                                                            flexDirection: "column",
                                                            gap: "16px"
                                                        }}
                                                    >
                                                        {/* Question */}
                                                        <div style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
                                                            <div style={{ padding: "6px", borderRadius: "6px", backgroundColor: T.goldMuted, color: T.gold, flexShrink: 0 }}>
                                                                <MessageSquare size={14} />
                                                            </div>
                                                            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                                                                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                                                    <span style={{ fontSize: "9px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textMuted }}>Investor inquiry</span>
                                                                    <span style={{ fontSize: "8px", fontFamily: T.mono, color: T.textDim }}>{new Date(q.created_at).toLocaleDateString()}</span>
                                                                </div>
                                                                <p style={{ fontSize: "13px", fontWeight: 700, color: T.text, margin: 0 }}>{q.question}</p>
                                                            </div>
                                                        </div>

                                                        {/* Answer */}
                                                        {q.answer ? (
                                                            <div style={{ padding: "12px", backgroundColor: T.surface, border: borderLine, borderRadius: "8px", display: "flex", gap: "10px", alignItems: "flex-start", marginLeft: "28px" }}>
                                                                <div style={{ padding: "4px", borderRadius: "4px", backgroundColor: T.upBg, color: T.up, flexShrink: 0 }}>
                                                                    <Check size={12} />
                                                                </div>
                                                                <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                                                                    <p style={{ fontSize: "9px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.up, margin: 0 }}>Founder Response</p>
                                                                    <p style={{ fontSize: "12px", color: T.textMuted, lineHeight: 1.5, margin: 0 }}>{q.answer}</p>
                                                                </div>
                                                            </div>
                                                        ) : (
                                                            isOwner ? (
                                                                <div style={{ marginLeft: "28px" }}>
                                                                    {replyingToQId === q.q_id ? (
                                                                        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                                                                            <textarea
                                                                                value={replyText}
                                                                                onChange={(e) => setReplyText(e.target.value)}
                                                                                placeholder="Type your response to the investor..."
                                                                                style={{
                                                                                    width: "100%",
                                                                                    backgroundColor: T.surface,
                                                                                    border: borderLine,
                                                                                    borderRadius: "8px",
                                                                                    padding: "10px",
                                                                                    fontSize: "12px",
                                                                                    color: T.text,
                                                                                    outline: "none",
                                                                                    minHeight: "60px"
                                                                                }}
                                                                            />
                                                                            <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
                                                                                <button 
                                                                                    onClick={() => setReplyingToQId(null)}
                                                                                    style={{
                                                                                        padding: "6px 12px",
                                                                                        fontSize: "10px",
                                                                                        fontFamily: T.mono,
                                                                                        fontWeight: 700,
                                                                                        textTransform: "uppercase",
                                                                                        backgroundColor: "transparent",
                                                                                        color: T.textMuted,
                                                                                        border: borderLine,
                                                                                        borderRadius: "4px",
                                                                                        cursor: "pointer"
                                                                                    }}
                                                                                >
                                                                                    Cancel
                                                                                </button>
                                                                                <button 
                                                                                    onClick={() => handleAnswerQuestion(q.q_id)}
                                                                                    disabled={submittingReply}
                                                                                    style={{
                                                                                        padding: "6px 12px",
                                                                                        fontSize: "10px",
                                                                                        fontFamily: T.mono,
                                                                                        fontWeight: 700,
                                                                                        textTransform: "uppercase",
                                                                                        backgroundColor: T.up,
                                                                                        color: "#000000",
                                                                                        border: "none",
                                                                                        borderRadius: "4px",
                                                                                        cursor: "pointer"
                                                                                    }}
                                                                                >
                                                                                    Post Answer
                                                                                </button>
                                                                            </div>
                                                                        </div>
                                                                    ) : (
                                                                        <button 
                                                                            onClick={() => setReplyingToQId(q.q_id)}
                                                                            style={{
                                                                                padding: "6px 12px",
                                                                                fontSize: "10px",
                                                                                fontFamily: T.mono,
                                                                                fontWeight: 700,
                                                                                textTransform: "uppercase",
                                                                                letterSpacing: "0.05em",
                                                                                backgroundColor: T.upBg,
                                                                                color: T.up,
                                                                                border: `1px solid ${T.up}30`,
                                                                                borderRadius: "4px",
                                                                                cursor: "pointer"
                                                                            }}
                                                                        >
                                                                            Answer Inquiry
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            ) : (
                                                                <div style={{ marginLeft: "28px", padding: "6px 12px", backgroundColor: T.goldMuted, border: `1px solid ${T.goldBorder}`, color: T.gold, borderRadius: "8px", fontSize: "9px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                                                                    <Clock size={11} /> Response Pending
                                                                </div>
                                                            )
                                                        )}
                                                    </div>
                                                ))
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* TAB 4: Audit Logs (Founder / Admin only) */}
                                {(isOwner || isAdmin) && activeTab === "logs" && (
                                    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                                        <h3 style={{ fontSize: "11px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textMuted, margin: 0, letterSpacing: "0.08em" }}>Secure Room Audit History</h3>
                                        <div style={{ border: borderLine, borderRadius: "12px", overflow: "hidden", backgroundColor: T.card }}>
                                            <table style={{ width: "100%", textAlign: "left", fontSize: "12px", borderCollapse: "collapse" }}>
                                                <thead>
                                                    <tr style={{ backgroundColor: T.surface, borderBottom: borderLine, color: T.textDim, fontSize: "9px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase" }}>
                                                        <th style={{ padding: "12px 16px" }}>Action</th>
                                                        <th style={{ padding: "12px 16px" }}>User</th>
                                                        <th style={{ padding: "12px 16px" }}>Timestamp</th>
                                                    </tr>
                                                </thead>
                                                <tbody style={{ color: T.textMuted }}>
                                                    {dealRoom.audit_logs && dealRoom.audit_logs.map((log: any, i: number) => (
                                                        <tr key={i} style={{ borderBottom: i < dealRoom.audit_logs.length - 1 ? borderLine : "none" }}>
                                                            <td style={{ padding: "12px 16px", color: T.text, fontWeight: 700 }}>{log.action}</td>
                                                            <td style={{ padding: "12px 16px" }}>{log.user_name}</td>
                                                            <td style={{ padding: "12px 16px", fontSize: "10px", fontFamily: T.mono, color: T.textDim }}>
                                                                {new Date(log.timestamp).toLocaleString()}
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

                        {/* RIGHT COLUMN: Commitments Reservation Slider & metrics (1/3 width) */}
                        <div className="lg:col-span-1" style={{ display: "flex", flexDirection: "column", gap: "28px" }}>
                            
                            {/* Investment stats & reservation */}
                            {campaign && (
                                <div style={{
                                    padding: "24px",
                                    borderRadius: "20px",
                                    border: borderLine,
                                    backgroundColor: T.card,
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: "16px"
                                }}>
                                    <div style={{ borderBottom: borderLine, paddingBottom: "12px" }}>
                                        <h3 style={{ fontSize: "11px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textMuted, margin: 0, letterSpacing: "0.08em" }}>Round Commitment</h3>
                                    </div>

                                    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                                            <div style={{ padding: "12px", backgroundColor: T.surface, border: borderLine, borderRadius: "8px" }}>
                                                <p style={{ fontSize: "8px", fontFamily: T.mono, color: T.textDim, textTransform: "uppercase", margin: "0 0 2px" }}>Implied Valuation</p>
                                                <p style={{ fontSize: "14px", fontWeight: 700, color: T.text, margin: 0, fontFamily: T.mono }}>₹{campaign.valuation?.toLocaleString()}</p>
                                            </div>
                                            <div style={{ padding: "12px", backgroundColor: T.surface, border: borderLine, borderRadius: "8px" }}>
                                                <p style={{ fontSize: "8px", fontFamily: T.mono, color: T.textDim, textTransform: "uppercase", margin: "0 0 2px" }}>Equity Offered</p>
                                                <p style={{ fontSize: "14px", fontWeight: 700, color: T.text, margin: 0, fontFamily: T.mono }}>{campaign.equity_offered}%</p>
                                            </div>
                                        </div>

                                        {/* Progress values */}
                                        {allocations && (
                                            <div style={{ padding: "12px", backgroundColor: T.surface, border: borderLine, borderRadius: "8px", display: "flex", flexDirection: "column", gap: "6px" }}>
                                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", fontWeight: 600, color: T.textMuted }}>
                                                    <span>Reserved Allocations</span>
                                                    <span style={{ fontFamily: T.mono, color: T.text }}>₹{allocations.total_reserved?.toLocaleString()}</span>
                                                </div>
                                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "9px", fontFamily: T.mono, color: T.textDim }}>
                                                    <span>Remaining Pool</span>
                                                    <span>₹{allocations.remaining_allocation?.toLocaleString()}</span>
                                                </div>
                                                <div style={{ width: "100%", height: "6px", backgroundColor: T.card, borderRadius: "3px", overflow: "hidden", marginTop: "4px" }}>
                                                    <div 
                                                        style={{ 
                                                            height: "100%", 
                                                            backgroundColor: T.gold,
                                                            width: `${allocations.progress_percentage}%`,
                                                            transition: "width 0.3s ease"
                                                        }}
                                                    />
                                                </div>
                                            </div>
                                        )}

                                        {/* Slider controls (Only if not owner and verified) */}
                                        {!isOwner && (
                                            <div style={{ padding: "16px", border: borderLine, borderRadius: "12px", backgroundColor: T.surface, display: "flex", flexDirection: "column", gap: "12px" }}>
                                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", fontWeight: 600, color: T.textMuted }}>
                                                    <span>Your Allocation</span>
                                                    <span style={{ color: T.up, fontFamily: T.mono, fontWeight: 700 }}>₹{reservationAmount.toLocaleString()}</span>
                                                </div>

                                                <input 
                                                    type="range"
                                                    min={campaign.min_investment || 10000}
                                                    max={campaign.max_investment || 500000}
                                                    step={10000}
                                                    value={reservationAmount}
                                                    onChange={(e) => setReservationAmount(parseInt(e.target.value))}
                                                    style={{ width: "100%", cursor: "pointer", accentColor: T.gold }}
                                                />

                                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "8px", fontFamily: T.mono, color: T.textDim }}>
                                                    <span>Min: ₹{campaign.min_investment?.toLocaleString()}</span>
                                                    <span>Max: ₹{campaign.max_investment?.toLocaleString()}</span>
                                                </div>

                                                <button 
                                                    onClick={handleReserveAllocation}
                                                    disabled={reservingAllocation}
                                                    style={{
                                                        width: "100%",
                                                        padding: "10px 12px",
                                                        fontSize: "11px",
                                                        fontFamily: T.mono,
                                                        fontWeight: 700,
                                                        textTransform: "uppercase",
                                                        letterSpacing: "0.08em",
                                                        backgroundColor: T.gold,
                                                        color: "#000000",
                                                        border: "none",
                                                        borderRadius: "4px",
                                                        cursor: "pointer",
                                                        display: "flex",
                                                        alignItems: "center",
                                                        justifyContent: "center",
                                                        gap: "6px"
                                                    }}
                                                >
                                                    <Sliders size={12} /> Confirm Reservation
                                                </button>

                                                <p style={{ fontSize: "9px", color: T.textDim, textAlign: "center", lineHeight: 1.4, margin: 0 }}>
                                                    Reserved slots are locked for 7 days during due diligence. Confirming places a soft commitment on the ledger.
                                                </p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* Verification criteria card */}
                            <div style={{
                                padding: "20px",
                                borderRadius: "16px",
                                border: borderLine,
                                backgroundColor: T.card,
                                display: "flex",
                                flexDirection: "column",
                                gap: "12px"
                            }}>
                                <h4 style={{ fontSize: "10px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textMuted, margin: 0, letterSpacing: "0.08em" }}>Platform Security Verification</h4>
                                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", color: T.textMuted }}>
                                        <CheckCircle2 size={14} style={{ color: T.up, flexShrink: 0 }} />
                                        <span>Corporate MCA Registration Verified</span>
                                    </div>
                                    <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", color: T.textMuted }}>
                                        <CheckCircle2 size={14} style={{ color: T.up, flexShrink: 0 }} />
                                        <span>Biometric Face Verification Match</span>
                                    </div>
                                    <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", color: T.textMuted }}>
                                        <CheckCircle2 size={14} style={{ color: T.up, flexShrink: 0 }} />
                                        <span>Confidentiality Agreements Executed</span>
                                    </div>
                                </div>
                            </div>

                        </div>

                    </div>
                )}

            </div>
        </DashboardLayout>
    );
}
