"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { ToastProvider, toast } from "@/components/ui/Toast";
import { useAuth } from "@/hooks/useAuth";
import { useDealRoomSocket } from "@/hooks/useDealRoomSocket";
import { apiFetch } from "@/lib/api";
import { uploadFundingDocumentToS3, formatINR } from "@/lib/fundingUpload";
import {
    ArrowLeft, Lock, Unlock, FileText, Download, MessageSquare, Send,
    Clock, AlertTriangle, CheckCircle2, Sliders, Sparkles, Plus, Check,
    ShieldCheck, UploadCloud, CreditCard, Building, X, Trash2, FileCheck, Radio, Bell, BellOff
} from "lucide-react";

const T = {
    gold:         "var(--accent-violet, #FFFFFF)",
    goldMuted:    "var(--accent-soft, rgba(255,255,255,0.09))",
    goldBorder:   "var(--accent-border, rgba(255,255,255,0.28))",
    up:           "#10B981",
    upBg:         "rgba(16, 185, 129,0.08)",
    warn:         "var(--text-secondary, #A1A1AA)",
    warnBg:       "rgba(196,160,58,0.08)",
    down:         "#F43F5E",
    downBg:       "rgba(244,63,94,0.08)",
    text:         "var(--text-primary, #FFFFFF)",
    textMuted:    "var(--text-secondary, #A1A1AA)",
    textDim:      "var(--text-tertiary, #71717A)",
    border:       "var(--border-subtle, rgba(255,255,255,0.07))",
    borderStrong: "var(--border-default, rgba(255,255,255,0.13))",
    surface:      "var(--surface-1, #0C0C0E)",
    card:         "var(--card-bg, #0C0C0E)",
    mono:         "'DM Mono', monospace",
};

const loadRazorpayScript = () =>
    new Promise<boolean>((resolve) => {
        if (typeof window !== "undefined" && (window as any).Razorpay) {
            resolve(true);
            return;
        }
        const script = document.createElement("script");
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);
        document.body.appendChild(script);
    });

export default function DealRoomPage() {
    const params = useParams();
    const router = useRouter();
    const campaignId = params.id as string;
    const { user } = useAuth();

    const [campaign, setCampaign] = useState<any>(null);
    const [dealRoom, setDealRoom] = useState<any>(null);
    const [aiReport, setAiReport] = useState<any>(null);
    const [allocations, setAllocations] = useState<any>(null);
    const [loading, setLoading] = useState(true);

    // NDA
    const [ndaName, setNdaName] = useState("");
    const [ndaChecked, setNdaChecked] = useState(false);
    const [signingNda, setSigningNda] = useState(false);

    // Q&A
    const [newQuestion, setNewQuestion] = useState("");
    const [askingQuestion, setAskingQuestion] = useState(false);
    const [replyingToQId, setReplyingToQId] = useState<string | null>(null);
    const [replyText, setReplyText] = useState("");
    const [submittingReply, setSubmittingReply] = useState(false);

    // Allocation Reservation
    const [reservationAmount, setReservationAmount] = useState<number>(100000);
    const [reservingAllocation, setReservingAllocation] = useState(false);

    // S3 Doc Upload (Founder)
    const [showUploadForm, setShowUploadForm] = useState(false);
    const [docName, setDocName] = useState("");
    const [docUrl, setDocUrl] = useState("");
    const [docCategory, setDocCategory] = useState("diligence");
    const [uploadingDoc, setUploadingDoc] = useState(false);

    // Wire Settlement Modal
    const [wireTargetAlloc, setWireTargetAlloc] = useState<any>(null);
    const [utrRef, setUtrRef] = useState("");
    const [wireProofUrl, setWireProofUrl] = useState("");
    const [wireNotes, setWireNotes] = useState("");
    const [uploadingWireProof, setUploadingWireProof] = useState(false);
    const [submittingWire, setSubmittingWire] = useState(false);

    // Milestone Release Modal
    const [milestoneIdx, setMilestoneIdx] = useState<number | null>(null);
    const [milestoneProofDetails, setMilestoneProofDetails] = useState("");
    const [milestoneProofUrl, setMilestoneProofUrl] = useState("");
    const [uploadingMilestoneProof, setUploadingMilestoneProof] = useState(false);

    // Financials Update Modal (Founder)
    const [editingFinancials, setEditingFinancials] = useState(false);
    const [finMrr, setFinMrr] = useState("");
    const [finBurn, setFinBurn] = useState("");
    const [finRunway, setFinRunway] = useState("");
    const [finCustomers, setFinCustomers] = useState("");
    const [finGrowth, setFinGrowth] = useState("");

    // Term Sheet Modal
    const [showTermSheet, setShowTermSheet] = useState(false);

    // Tab
    const [activeTab, setActiveTab] = useState<"ai" | "docs" | "qa" | "ledger" | "logs">("ai");
    const [secondsLeft, setSecondsLeft] = useState<number>(0);

    const fetchData = async (silent: boolean = false) => {
        if (!silent) setLoading(true);
        try {
            const [campData, roomData] = await Promise.all([
                apiFetch(`/funding/campaigns/${campaignId}`, { bypassCache: true }),
                apiFetch(`/funding/campaigns/${campaignId}/deal-room`, { bypassCache: true }),
            ]);
            setCampaign(campData);
            setDealRoom(roomData);
            if (typeof campData?.seconds_remaining === "number") {
                setSecondsLeft(campData.seconds_remaining);
            }

            if (!silent && campData?.min_investment) {
                setReservationAmount(campData.min_investment);
            }
            if (!silent && campData?.financials) {
                setFinMrr(String(campData.financials.mrr ?? ""));
                setFinBurn(String(campData.financials.burn_rate ?? ""));
                setFinRunway(String(campData.financials.runway_months ?? ""));
                setFinCustomers(String(campData.financials.paying_customers ?? ""));
                setFinGrowth(String(campData.financials.mom_growth_pct ?? ""));
            }

            if (roomData?.has_signed_nda) {
                const [aiData, allocData] = await Promise.all([
                    apiFetch(`/funding/campaigns/${campaignId}/deal-room/ai-report`, { bypassCache: true }),
                    apiFetch(`/funding/campaigns/${campaignId}/allocations`, { bypassCache: true }),
                ]);
                setAiReport(aiData);
                setAllocations(allocData);
            }
        } catch (err: any) {
            if (!silent) toast("error", "Deal Room Error", err.message || "Could not load Deal Room.");
        } finally {
            if (!silent) setLoading(false);
        }
    };

    useEffect(() => {
        if (campaignId) fetchData(false);
    }, [campaignId]);

    useEffect(() => {
        if (!campaign || campaign.status !== "active" || secondsLeft <= 0) return;
        const timer = setInterval(() => {
            setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
        }, 1000);
        return () => clearInterval(timer);
    }, [campaign?.status, secondsLeft > 0]);

    const currentUserId = user?.id || user?.user_id;
    const isOwner = Boolean(campaign && campaign.owner_id === currentUserId);
    const isAdmin = user?.role === "admin";
    const borderLine = `1px solid ${T.border}`;

    const { wsConnected, activeViewers } = useDealRoomSocket(
        campaignId,
        Boolean(campaign),
        (evt) => {
            if (evt.event === "presence_update") return;
            if (evt.event === "allocation_reserved") {
                toast("info", "Live Pool Update", `New allocation reserved: ${formatINR(evt.payload?.amount)}.`);
            } else if (evt.event === "allocation_cancelled") {
                toast("info", "Allocation Freed", `${formatINR(evt.payload?.amount)} returned to live pool.`);
            } else if (evt.event === "allocation_settled") {
                toast("success", "Escrow Settled Live", `${formatINR(evt.payload?.amount)} cleared into escrow.`);
            } else if (evt.event === "campaign_status_changed") {
                toast("info", "Round Status Changed", `Round is now ${String(evt.payload?.status || "").replace("_", " ").toUpperCase()}.`);
            } else if (evt.event === "qa_asked") {
                toast("info", "New Diligence Question", evt.payload?.investor_name || "Investor posted a question.");
            } else if (evt.event === "qa_answered") {
                toast("success", "Founder Answered Q&A", "Diligence board updated live.");
            } else if (evt.event === "document_shared") {
                toast("info", "New Document Shared", evt.payload?.document?.name || "Data room updated.");
            } else if (evt.event === "milestone_updated") {
                toast("info", "Escrow Milestone Updated", `${evt.payload?.label || "Tranche"} -> ${evt.payload?.status}.`);
            }
            fetchData(true);
        }
    );

    const handleSignNda = async () => {
        if (!ndaChecked) {
            toast("error", "Consent Required", "Check the NDA agreement box to continue.");
            return;
        }
        if (!ndaName.trim() || ndaName.trim().length < 2) {
            toast("error", "Signature Required", "Enter your full legal name.");
            return;
        }
        setSigningNda(true);
        try {
            await apiFetch(`/funding/campaigns/${campaignId}/deal-room/sign-nda`, {
                method: "POST",
                body: JSON.stringify({ confirm_full_name: ndaName.trim() }),
            });
            toast("success", "NDA Executed", "Gated Deal Room unlocked.");
            fetchData();
        } catch (err: any) {
            toast("error", "NDA Error", err.message);
        } finally {
            setSigningNda(false);
        }
    };

    const handleReserveAllocation = async () => {
        if (reservationAmount <= 0) {
            toast("error", "Invalid Amount", "Enter a valid reservation amount.");
            return;
        }
        setReservingAllocation(true);
        try {
            await apiFetch(`/funding/campaigns/${campaignId}/allocation`, {
                method: "POST",
                body: JSON.stringify({ amount: reservationAmount }),
            });
            toast("success", "Allocation Reserved", "Slot reserved for 7 days. Complete settlement in Escrow & Ledger tab.");
            setActiveTab("ledger");
            await fetchData();
        } catch (err: any) {
            toast("error", "Reservation Failed", err.message);
        } finally {
            setReservingAllocation(false);
        }
    };

    const handleFundViaRazorpay = async (alloc: any) => {
        try {
            const order = await apiFetch(`/funding/campaigns/${campaignId}/allocation/${alloc.id}/razorpay-order`, {
                method: "POST",
            });
            const loaded = await loadRazorpayScript();
            if (!loaded) {
                toast("error", "Gateway Error", "Could not load Razorpay checkout script.");
                return;
            }
            const rzp = new (window as any).Razorpay({
                key: order.key_id,
                amount: Math.round(order.amount * 100),
                currency: "INR",
                name: "FounderHQ Escrow",
                description: `${order.company_name} — Capital Allocation`,
                order_id: order.order_id,
                prefill: { name: user?.name || "", email: user?.email || "" },
                theme: { color: "var(--text-secondary, #A1A1AA)" },
                handler: async (resp: any) => {
                    try {
                        await apiFetch(`/funding/campaigns/${campaignId}/allocation/${alloc.id}/verify-razorpay`, {
                            method: "POST",
                            body: JSON.stringify({
                                razorpay_order_id: resp.razorpay_order_id,
                                razorpay_payment_id: resp.razorpay_payment_id,
                                razorpay_signature: resp.razorpay_signature,
                            }),
                        });
                        toast("success", "Funds Settled", "Razorpay payment verified and credited to round escrow.");
                        fetchData();
                    } catch (err: any) {
                        toast("error", "Verification Failed", err.message);
                    }
                },
            });
            rzp.open();
        } catch (err: any) {
            toast("error", "Settlement Error", err.message || "Could not initiate Razorpay order.");
        }
    };

    const handleSubmitWire = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!wireTargetAlloc) return;
        if (!utrRef.trim() || !wireProofUrl) {
            toast("error", "Missing Wire Proof", "Enter UTR reference and upload your bank transfer receipt.");
            return;
        }
        setSubmittingWire(true);
        try {
            await apiFetch(`/funding/campaigns/${campaignId}/allocation/${wireTargetAlloc.id}/submit-wire`, {
                method: "POST",
                body: JSON.stringify({
                    utr_reference: utrRef.trim(),
                    transferred_amount: wireTargetAlloc.amount,
                    payment_proof_url: wireProofUrl,
                    notes: wireNotes.trim() || undefined,
                }),
            });
            toast("success", "Wire Proof Submitted", "Awaiting admin/escrow reconciliation.");
            setWireTargetAlloc(null);
            setUtrRef("");
            setWireProofUrl("");
            setWireNotes("");
            fetchData();
        } catch (err: any) {
            toast("error", "Wire Submission Failed", err.message);
        } finally {
            setSubmittingWire(false);
        }
    };

    const handleVerifySettlement = async (allocId: string) => {
        try {
            await apiFetch(`/funding/campaigns/${campaignId}/allocation/${allocId}/verify-settlement`, {
                method: "POST",
            });
            toast("success", "Settlement Verified", "Funds credited to round escrow.");
            fetchData(true);
        } catch (err: any) {
            toast("error", "Verification Failed", err.message);
        }
    };

    const handleMarkRefunded = async (allocId: string) => {
        try {
            await apiFetch(`/funding/campaigns/${campaignId}/allocation/${allocId}/mark-refunded`, {
                method: "POST",
                body: JSON.stringify({}),
            });
            toast("success", "Refund Recorded", "Investor contribution marked refunded.");
            fetchData(true);
        } catch (err: any) {
            toast("error", "Refund Failed", err.message);
        }
    };

    const handleToggleWatch = async () => {
        if (!campaign) return;
        try {
            if (campaign.is_watching) {
                const res = await apiFetch(`/funding/campaigns/${campaignId}/watch`, { method: "DELETE" });
                setCampaign((prev: any) => ({ ...prev, is_watching: false, watchers_count: res.watchers_count ?? 0 }));
                toast("info", "Alerts Muted", "Unsubscribed from round updates.");
            } else {
                const res = await apiFetch(`/funding/campaigns/${campaignId}/watch`, { method: "POST" });
                setCampaign((prev: any) => ({ ...prev, is_watching: true, watchers_count: res.watchers_count ?? 1 }));
                toast("success", "Subscribed", "You will receive live notifications on every change.");
            }
        } catch (err: any) {
            toast("error", "Watch Error", err.message);
        }
    };

    const handleCancelAllocation = async (allocId: string) => {
        try {
            await apiFetch(`/funding/campaigns/${campaignId}/allocation/${allocId}`, { method: "DELETE" });
            toast("info", "Reservation Withdrawn", "Allocation returned to round pool.");
            fetchData();
        } catch (err: any) {
            toast("error", "Cancellation Failed", err.message);
        }
    };

    const handleDocFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setUploadingDoc(true);
        try {
            const { public_url } = await uploadFundingDocumentToS3(file);
            setDocUrl(public_url);
            if (!docName.trim()) setDocName(file.name);
            toast("success", "Uploaded to S3", `${file.name} ready to publish in Deal Room.`);
        } catch (err: any) {
            toast("error", "S3 Upload Failed", err.message);
        } finally {
            setUploadingDoc(false);
        }
    };

    const handleShareDocument = async () => {
        if (!docName.trim() || !docUrl.trim()) {
            toast("error", "Document Required", "Provide a title and upload a file to S3.");
            return;
        }
        setUploadingDoc(true);
        try {
            await apiFetch(`/funding/campaigns/${campaignId}/deal-room/document`, {
                method: "POST",
                body: JSON.stringify({
                    name: docName.trim(),
                    url: docUrl.trim(),
                    category: docCategory,
                }),
            });
            toast("success", "Document Published", "Added to NDA-gated Diligence Vault.");
            setDocName("");
            setDocUrl("");
            setShowUploadForm(false);
            fetchData();
        } catch (err: any) {
            toast("error", "Share Failed", err.message);
        } finally {
            setUploadingDoc(false);
        }
    };

    const handleAskQuestion = async () => {
        if (!newQuestion.trim()) return;
        const contactPattern = /[\w.-]+@[\w.-]+\.\w+|(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g;
        if (contactPattern.test(newQuestion)) {
            toast("error", "Anti-Bypass Guard", "External emails and phone numbers are blocked in the Deal Room Q&A.");
            return;
        }
        setAskingQuestion(true);
        try {
            await apiFetch(`/funding/campaigns/${campaignId}/deal-room/ask`, {
                method: "POST",
                body: JSON.stringify({ question: newQuestion }),
            });
            toast("success", "Question Posted", "Recorded in immutable diligence Q&A.");
            setNewQuestion("");
            fetchData();
        } catch (err: any) {
            toast("error", "Post Failed", err.message);
        } finally {
            setAskingQuestion(false);
        }
    };

    const handleAnswerQuestion = async (qId: string) => {
        if (!replyText.trim()) return;
        setSubmittingReply(true);
        try {
            await apiFetch(`/funding/campaigns/${campaignId}/deal-room/answer/${qId}`, {
                method: "POST",
                body: JSON.stringify({ answer: replyText }),
            });
            toast("success", "Answer Published", "Investor inquiry answered.");
            setReplyText("");
            setReplyingToQId(null);
            fetchData();
        } catch (err: any) {
            toast("error", "Reply Failed", err.message);
        } finally {
            setSubmittingReply(false);
        }
    };

    const handleSaveFinancials = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            await apiFetch(`/funding/campaigns/${campaignId}/financials`, {
                method: "PATCH",
                body: JSON.stringify({
                    mrr: parseFloat(finMrr) || 0,
                    arr: (parseFloat(finMrr) || 0) * 12,
                    burn_rate: parseFloat(finBurn) || 0,
                    runway_months: parseFloat(finRunway) || 0,
                    paying_customers: parseInt(finCustomers, 10) || 0,
                    mom_growth_pct: parseFloat(finGrowth) || 0,
                }),
            });
            toast("success", "Financials Updated", "Underwriting scorecard recalculated.");
            setEditingFinancials(false);
            fetchData();
        } catch (err: any) {
            toast("error", "Update Failed", err.message);
        }
    };

    const handleRequestMilestoneRelease = async (e: React.FormEvent) => {
        e.preventDefault();
        if (milestoneIdx === null || !milestoneProofDetails.trim()) return;
        try {
            await apiFetch(`/funding/campaigns/${campaignId}/milestone/${milestoneIdx}/request-release`, {
                method: "POST",
                body: JSON.stringify({
                    proof_details: milestoneProofDetails.trim(),
                    proof_url: milestoneProofUrl || undefined,
                }),
            });
            toast("success", "Release Requested", "Submitted for escrow compliance review.");
            setMilestoneIdx(null);
            setMilestoneProofDetails("");
            setMilestoneProofUrl("");
            fetchData();
        } catch (err: any) {
            toast("error", "Request Failed", err.message);
        }
    };

    const handleApproveMilestone = async (idx: number) => {
        try {
            await apiFetch(`/funding/campaigns/${campaignId}/milestone/${idx}/approve`, { method: "POST" });
            toast("success", "Tranche Released", "Milestone escrow tranche disbursed.");
            fetchData();
        } catch (err: any) {
            toast("error", "Approval Failed", err.message);
        }
    };

    if (loading) {
        return (
            <DashboardLayout>
                <div style={{ textAlign: "center", padding: "80px 0", color: T.textDim, fontSize: 12, fontFamily: T.mono }}>
                    INITIALIZING INSTITUTIONAL DEAL ROOM...
                </div>
            </DashboardLayout>
        );
    }

    if (!campaign || !dealRoom) {
        return (
            <DashboardLayout>
                <div style={{ maxWidth: 460, margin: "80px auto", textAlign: "center", padding: 28, border: borderLine, borderRadius: 14, background: T.card }}>
                    <h2 style={{ fontSize: 18, fontWeight: 700, color: T.text, marginBottom: 10 }}>Deal Room Unavailable</h2>
                    <p style={{ fontSize: 12, color: T.textMuted, marginBottom: 20 }}>
                        No verified fundraising round was found for this ID.
                    </p>
                    <Link href="/funding">
                        <button style={{ padding: "10px 18px", background: T.gold, border: "none", color: "#000", fontFamily: T.mono, fontSize: 10, fontWeight: 700, textTransform: "uppercase", cursor: "pointer" }}>
                            Return to Funding Terminal
                        </button>
                    </Link>
                </div>
            </DashboardLayout>
        );
    }

    const hasSignedNda = Boolean(dealRoom.has_signed_nda);
    const indicativeEquity = campaign.valuation > 0 ? ((reservationAmount / campaign.valuation) * 100).toFixed(4) : "0.00";

    return (
        <DashboardLayout>
            <ToastProvider />
            <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600&family=Outfit:wght@300;400;500;600;700;800&display=swap');`}</style>

            <div style={{ maxWidth: 1400, margin: "0 auto", padding: "28px 24px 80px", fontFamily: "Outfit, sans-serif" }}>
                {/* Top Navigation + Live WebSocket & Time Window Status */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 22, flexWrap: "wrap", gap: 12 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                        <Link href={`/funding/${campaignId}`} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 600, color: T.textDim, fontFamily: T.mono, textTransform: "uppercase", textDecoration: "none" }}>
                            <ArrowLeft size={12} /> Round Overview
                        </Link>
                        <Link href="/funding" style={{ fontSize: 11, fontWeight: 600, color: T.textDim, fontFamily: T.mono, textTransform: "uppercase", textDecoration: "none" }}>
                            All Rounds
                        </Link>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                        {campaign && (
                            <span style={{
                                display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px",
                                background: wsConnected ? T.upBg : T.warnBg,
                                border: `1px solid ${wsConnected ? "rgba(16, 185, 129,0.35)" : "rgba(196,160,58,0.35)"}`, borderRadius: 8,
                                fontFamily: T.mono, fontSize: 10, fontWeight: 700,
                                color: wsConnected ? T.up : T.warn, textTransform: "uppercase",
                            }}>
                                <Radio size={11} />
                                {wsConnected ? `LIVE WS · ${activeViewers} ONLINE` : "WS RECONNECTING"}
                            </span>
                        )}
                        <span style={{
                            display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px",
                            background: T.card, border: borderLine, borderRadius: 8,
                            fontFamily: T.mono, fontSize: 10, fontWeight: 700,
                            color: campaign.status === "completed" ? T.up : campaign.status === "rolled_back" ? T.down : T.gold,
                            textTransform: "uppercase",
                        }}>
                            <Clock size={11} />
                            {campaign.status === "pending_approval"
                                ? "PENDING ADMIN APPROVAL"
                                : campaign.status === "completed"
                                ? "CLOSED · SUCCESSFUL"
                                : campaign.status === "rolled_back"
                                ? "CLOSED · UNSUCCESSFUL"
                                : secondsLeft <= 0
                                ? "WINDOW EXPIRED"
                                : `${Math.floor(secondsLeft / 86400)}D ${Math.floor((secondsLeft % 86400) / 3600)}H ${Math.floor((secondsLeft % 3600) / 60)}M ${secondsLeft % 60}S LEFT`}
                        </span>
                        <button
                            type="button"
                            onClick={handleToggleWatch}
                            style={{
                                display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 10px",
                                background: campaign.is_watching ? T.goldMuted : T.card,
                                border: `1px solid ${campaign.is_watching ? T.goldBorder : T.border}`, borderRadius: 8,
                                fontFamily: T.mono, fontSize: 10, fontWeight: 700,
                                color: campaign.is_watching ? T.gold : T.textMuted, cursor: "pointer", textTransform: "uppercase",
                            }}
                        >
                            {campaign.is_watching ? <BellOff size={11} /> : <Bell size={11} />}
                            {campaign.is_watching ? "Watching" : "Watch Alerts"}
                        </button>
                        <div style={{ fontSize: 11, fontWeight: 700, fontFamily: T.mono, color: hasSignedNda ? T.up : T.warn, display: "flex", alignItems: "center", gap: 6 }}>
                            {hasSignedNda ? <><Unlock size={12} /> NDA ACTIVE</> : <><Lock size={12} /> NDA REQUIRED</>}
                        </div>
                    </div>
                </div>

                {!hasSignedNda ? (
                    /* ── NDA Gated Wall ──────────────────────────────────────── */
                    <div style={{ border: `1px solid color-mix(in srgb, ${T.warn} 25%, transparent)`, borderRadius: 14, background: T.card, padding: 36, display: "flex", flexDirection: "column", gap: 24, maxWidth: 780, margin: "0 auto" }}>
                        <div style={{ textAlign: "center" }}>
                            <Lock size={26} style={{ color: T.warn, margin: "0 auto 12px" }} />
                            <h1 style={{ fontSize: 24, fontWeight: 700, color: T.text, margin: "0 0 8px" }}>
                                Mutual Non-Disclosure Agreement
                            </h1>
                            <p style={{ fontSize: 13, color: T.textMuted, margin: 0, lineHeight: 1.6 }}>
                                Execute the platform confidentiality agreement to unlock <strong>{dealRoom.company_name}</strong>&apos;s cap table, MIS financials, compliance vault, and allocation settlement.
                            </p>
                        </div>

                        <div style={{ height: 210, overflowY: "auto", border: borderLine, borderRadius: 12, background: T.surface, padding: 18, fontSize: 12, color: T.textMuted, lineHeight: 1.65 }}>
                            <p style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: T.text, marginTop: 0 }}>FOUNDERHQ MUTUAL CONFIDENTIALITY & ESCROW PROTOCOL</p>
                            <p>1. <strong>Confidentiality:</strong> All financial schedules, cap tables, statutory filings, customer cohorts, and diligence Q&A inside this Data Room are strictly confidential and may only be used for evaluating an investment in {dealRoom.company_name}.</p>
                            <p>2. <strong>Non-Circumvention:</strong> All formal diligence queries and allocation reservations must be recorded in the Deal Room audit trail.</p>
                            <p>3. <strong>Allocation Window:</strong> Reserved allocations are held for 7 calendar days pending settlement via Razorpay or verified NEFT/RTGS escrow transfer.</p>
                            <p>4. <strong>Audit Trail:</strong> Electronic signature, user ID, and timestamp are permanently logged for regulatory and founder audit visibility.</p>
                        </div>

                        <div style={{ maxWidth: 420, margin: "0 auto", width: "100%", display: "flex", flexDirection: "column", gap: 14 }}>
                            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: T.text, cursor: "pointer" }}>
                                <input type="checkbox" checked={ndaChecked} onChange={(e) => setNdaChecked(e.target.checked)} />
                                I accept the terms of this Mutual NDA
                            </label>
                            <input
                                type="text"
                                value={ndaName}
                                onChange={(e) => setNdaName(e.target.value)}
                                placeholder={user?.name || "Type your full legal name"}
                                style={{ padding: "10px 12px", background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontSize: 12 }}
                            />
                            <button
                                onClick={handleSignNda}
                                disabled={signingNda}
                                style={{ padding: "11px 16px", background: T.gold, border: "none", color: "#000", fontFamily: T.mono, fontSize: 11, fontWeight: 700, textTransform: "uppercase", cursor: "pointer" }}
                            >
                                {signingNda ? "Recording Signature..." : "Sign NDA & Enter Data Room"}
                            </button>
                        </div>
                    </div>
                ) : (
                    /* ── Unlocked Institutional Deal Room ────────────────────── */
                    <div className="grid grid-cols-1 lg:grid-cols-3" style={{ gap: 24 }}>
                        <div className="lg:col-span-2" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                            {/* Room Header */}
                            <div style={{ padding: 24, background: T.card, border: borderLine, borderRadius: 14, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 14 }}>
                                <div>
                                    <div style={{ fontFamily: T.mono, fontSize: 9, color: T.up, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 4 }}>
                                        {(campaign.instrument_type || "safe").toUpperCase()} · {campaign.stage || "Seed"} · {campaign.cin_or_ein || "KYB Verified"}
                                    </div>
                                    <h1 style={{ fontSize: 22, fontWeight: 700, color: T.text, margin: 0 }}>{dealRoom.company_name}</h1>
                                </div>
                                <button
                                    onClick={() => setShowTermSheet(true)}
                                    style={{
                                        padding: "9px 16px", background: T.gold, border: "none", color: "#000",
                                        fontFamily: T.mono, fontSize: 10, fontWeight: 700, textTransform: "uppercase", cursor: "pointer",
                                        display: "flex", alignItems: "center", gap: 6,
                                    }}
                                >
                                    <FileCheck size={13} /> Inspect {(campaign.instrument_type || "safe").toUpperCase()} Term Sheet
                                </button>
                            </div>

                            {/* Outcome / Approval Status & Procedural Guidance Banner */}
                            {(campaign.status === "pending_approval" || campaign.status === "completed" || campaign.status === "rolled_back" || campaign.status === "rejected" || campaign.status === "frozen") && (
                                <div style={{
                                    padding: 18,
                                    background: campaign.status === "completed" ? T.upBg : campaign.status === "pending_approval" ? T.warnBg : T.downBg,
                                    border: `1px solid ${campaign.status === "completed" ? "rgba(16, 185, 129,0.4)" : campaign.status === "pending_approval" ? "rgba(196,160,58,0.4)" : "rgba(244,63,94,0.4)"}`, borderRadius: 12,
                                }}>
                                    <div style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, textTransform: "uppercase", color: campaign.status === "completed" ? T.up : campaign.status === "pending_approval" ? T.warn : T.down, marginBottom: 6 }}>
                                        {campaign.status === "pending_approval" && "Pending Admin Console Approval — Countdown Starts Upon Approval"}
                                        {campaign.status === "completed" && `Successful Round Close · Settled ${formatINR(campaign.amount_raised)} (Min Threshold Met)`}
                                        {campaign.status === "rolled_back" && `Unsuccessful Close · Rolled Back & Refunds Initiated`}
                                        {campaign.status === "rejected" && `Round Rejected: ${campaign.rejection_reason || "Compliance criteria unmet"}`}
                                        {campaign.status === "frozen" && "Compliance Freeze Active — Capital Intake Temporarily Paused"}
                                    </div>
                                    {Array.isArray(campaign.settlement_summary?.next_steps) && campaign.settlement_summary.next_steps.length > 0 && (
                                        <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 12, color: T.textMuted, lineHeight: 1.6 }}>
                                            {campaign.settlement_summary.next_steps.map((step: string, i: number) => (
                                                <li key={i}>{step}</li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            )}

                            {/* Tabs */}
                            <div style={{ display: "flex", borderBottom: borderLine, gap: 4, overflowX: "auto" }}>
                                {[
                                    { id: "ai", label: "Underwriting & Financials" },
                                    { id: "docs", label: `Data Room (${dealRoom.documents?.length || 0})` },
                                    { id: "ledger", label: `Escrow & Allocations (${allocations?.allocations?.length || 0})` },
                                    { id: "qa", label: `Diligence Q&A (${dealRoom.questions?.length || 0})` },
                                    ...(isOwner || isAdmin ? [{ id: "logs", label: "Audit Trail" }] : []),
                                ].map((tab) => (
                                    <button
                                        key={tab.id}
                                        onClick={() => setActiveTab(tab.id as any)}
                                        style={{
                                            padding: "10px 16px", border: "none", cursor: "pointer", whiteSpace: "nowrap",
                                            fontFamily: T.mono, fontSize: 10, fontWeight: 700, textTransform: "uppercase",
                                            background: "transparent",
                                            borderBottom: activeTab === tab.id ? `2px solid ${T.gold}` : "2px solid transparent",
                                            color: activeTab === tab.id ? T.gold : T.textDim,
                                        }}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>

                            {/* TAB 1: Underwriting & Financials */}
                            {activeTab === "ai" && aiReport && (
                                <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                                    <div className="grid grid-cols-1 md:grid-cols-3" style={{ gap: 20, padding: 22, background: T.card, border: borderLine, borderRadius: 14, alignItems: "center" }}>
                                        <div style={{ textAlign: "center", borderRight: borderLine, paddingRight: 16 }}>
                                            <div style={{ fontFamily: T.mono, fontSize: 34, fontWeight: 800, color: T.gold }}>{aiReport.quality_score}</div>
                                            <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase" }}>
                                                Underwriting Score / 100
                                            </div>
                                            <div style={{ fontFamily: T.mono, fontSize: 8, color: T.up, marginTop: 6, textTransform: "uppercase" }}>
                                                {aiReport.analysis_source === "gemini_underwriting" ? "Gemini + Quantitative" : "Quantitative Model"}
                                            </div>
                                        </div>
                                        <div className="md:col-span-2">
                                            <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textMuted, textTransform: "uppercase", marginBottom: 6 }}>
                                                Executive Diligence Summary
                                            </div>
                                            <p style={{ fontSize: 13, color: T.text, lineHeight: 1.6, margin: 0 }}>
                                                {aiReport.investment_summary}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2" style={{ gap: 14 }}>
                                        {[
                                            { label: "Financial Health", score: aiReport.financial_health_score, color: T.up },
                                            { label: "Governance & KYB Compliance", score: aiReport.governance_score ?? aiReport.fraud_detection_score, color: T.gold },
                                            { label: "Deal Structure Discipline", score: aiReport.market_potential_score, color: T.gold },
                                            { label: "Disclosure Readiness", score: aiReport.founder_credibility_score, color: T.gold },
                                        ].map((m) => (
                                            <div key={m.label} style={{ padding: 16, background: T.card, border: borderLine, borderRadius: 12 }}>
                                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 600, color: T.text, marginBottom: 8 }}>
                                                    <span>{m.label}</span>
                                                    <span style={{ fontFamily: T.mono }}>{m.score}/100</span>
                                                </div>
                                                <div style={{ width: "100%", height: 5, background: T.surface }}>
                                                    <div style={{ height: "100%", width: `${m.score}%`, background: m.color }} />
                                                </div>
                                            </div>
                                        ))}
                                    </div>

                                    {/* Real Reported Financials */}
                                    <div style={{ padding: 20, background: T.card, border: borderLine, borderRadius: 14 }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                                            <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: T.gold, textTransform: "uppercase" }}>
                                                Reported Financial Schedule
                                            </span>
                                            {(isOwner || isAdmin) && (
                                                <button onClick={() => setEditingFinancials(!editingFinancials)} style={{ padding: "5px 10px", background: T.surface, border: borderLine, borderRadius: 8, color: T.text, fontFamily: T.mono, fontSize: 9, cursor: "pointer" }}>
                                                    {editingFinancials ? "Close" : "Update Financials"}
                                                </button>
                                            )}
                                        </div>

                                        {editingFinancials ? (
                                            <form onSubmit={handleSaveFinancials} className="grid grid-cols-2 md:grid-cols-3" style={{ gap: 10 }}>
                                                <input type="number" value={finMrr} onChange={(e) => setFinMrr(e.target.value)} placeholder="MRR (₹)" style={{ padding: 8, background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontSize: 12 }} />
                                                <input type="number" value={finBurn} onChange={(e) => setFinBurn(e.target.value)} placeholder="Burn / mo (₹)" style={{ padding: 8, background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontSize: 12 }} />
                                                <input type="number" value={finRunway} onChange={(e) => setFinRunway(e.target.value)} placeholder="Runway (mo)" style={{ padding: 8, background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontSize: 12 }} />
                                                <input type="number" value={finCustomers} onChange={(e) => setFinCustomers(e.target.value)} placeholder="Paying Customers" style={{ padding: 8, background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontSize: 12 }} />
                                                <input type="number" value={finGrowth} onChange={(e) => setFinGrowth(e.target.value)} placeholder="MoM Growth (%)" style={{ padding: 8, background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontSize: 12 }} />
                                                <button type="submit" style={{ padding: 8, background: T.gold, border: "none", color: "#000", fontFamily: T.mono, fontSize: 10, fontWeight: 700, cursor: "pointer" }}>Save Disclosures</button>
                                            </form>
                                        ) : (
                                            <div className="grid grid-cols-2 md:grid-cols-4" style={{ gap: 10 }}>
                                                {[
                                                    { k: "MRR", v: formatINR(campaign.financials?.mrr) },
                                                    { k: "ARR", v: formatINR(campaign.financials?.arr) },
                                                    { k: "Monthly Burn", v: formatINR(campaign.financials?.burn_rate) },
                                                    { k: "Runway", v: `${campaign.financials?.runway_months || 0} mo` },
                                                ].map((item) => (
                                                    <div key={item.k} style={{ padding: 12, background: T.surface, border: borderLine, borderRadius: 12 }}>
                                                        <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>{item.k}</div>
                                                        <div style={{ fontFamily: T.mono, fontSize: 14, fontWeight: 700, color: T.text, marginTop: 4 }}>{item.v}</div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    {aiReport.risk_flags?.length > 0 && (
                                        <div style={{ padding: 18, background: T.card, border: `1px solid color-mix(in srgb, ${T.warn} 25%, transparent)`, borderRadius: 12 }}>
                                            <div style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: T.warn, textTransform: "uppercase", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
                                                <AlertTriangle size={12} /> Identified Underwriting Risk Flags ({aiReport.investment_risk_score}% Risk Index)
                                            </div>
                                            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: T.textMuted, lineHeight: 1.7 }}>
                                                {aiReport.risk_flags.map((rf: string, i: number) => <li key={i}>{rf}</li>)}
                                            </ul>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* TAB 2: Diligence Vault (Real S3) */}
                            {activeTab === "docs" && (
                                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                        <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: T.textMuted, textTransform: "uppercase" }}>
                                            S3 Compliance & Diligence Documents
                                        </span>
                                        {isOwner && (
                                            <button onClick={() => setShowUploadForm(!showUploadForm)} style={{ padding: "7px 12px", background: T.goldMuted, border: `1px solid ${T.goldBorder}`, borderRadius: 12, color: T.gold, fontFamily: T.mono, fontSize: 10, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 5 }}>
                                                <Plus size={12} /> Upload S3 Document
                                            </button>
                                        )}
                                    </div>

                                    {isOwner && showUploadForm && (
                                        <div style={{ padding: 18, background: T.card, border: `1px solid ${T.goldBorder}`, borderRadius: 12, display: "flex", flexDirection: "column", gap: 12 }}>
                                            <div className="grid grid-cols-1 md:grid-cols-2" style={{ gap: 12 }}>
                                                <input value={docName} onChange={(e) => setDocName(e.target.value)} placeholder="Document Title (e.g. FY26 Audited Financials)" style={{ padding: 9, background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontSize: 12 }} />
                                                <select value={docCategory} onChange={(e) => setDocCategory(e.target.value)} style={{ padding: 9, background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontSize: 12 }}>
                                                    <option value="diligence">Due Diligence</option>
                                                    <option value="mca">MCA / Incorporation</option>
                                                    <option value="cap_table">Cap Table</option>
                                                    <option value="financials">Financial Model / MIS</option>
                                                </select>
                                            </div>
                                            <label style={{ padding: 14, background: T.surface, border: `1px dashed ${docUrl ? T.up : T.borderStrong}`, borderRadius: 12, cursor: "pointer", display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: docUrl ? T.up : T.text }}>
                                                <UploadCloud size={15} />
                                                <span>{uploadingDoc ? "Uploading to S3..." : docUrl ? "File uploaded to S3 — ready to publish" : "Select PDF / XLSX / CSV / DOCX to upload to S3"}</span>
                                                <input type="file" accept=".pdf,.xlsx,.xls,.csv,.docx" style={{ display: "none" }} onChange={handleDocFileChange} />
                                            </label>
                                            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                                                <button onClick={() => setShowUploadForm(false)} style={{ padding: "7px 14px", background: "transparent", border: borderLine, borderRadius: 12, color: T.textMuted, fontFamily: T.mono, fontSize: 10, cursor: "pointer" }}>Cancel</button>
                                                <button onClick={handleShareDocument} disabled={uploadingDoc || !docUrl} style={{ padding: "7px 14px", background: T.gold, border: "none", color: "#000", fontFamily: T.mono, fontSize: 10, fontWeight: 700, cursor: "pointer", opacity: docUrl ? 1 : 0.5 }}>
                                                    Publish to Vault
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    {(dealRoom.documents || []).map((doc: any, idx: number) => (
                                        <div key={idx} style={{ padding: 16, background: T.card, border: borderLine, borderRadius: 12, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                                            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                                                <FileText size={16} style={{ color: T.gold }} />
                                                <div>
                                                    <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>{doc.name}</div>
                                                    <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase" }}>{doc.category || "diligence"}</div>
                                                </div>
                                            </div>
                                            {doc.url ? (
                                                <a href={doc.url} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>
                                                    <button style={{ padding: "7px 12px", background: "transparent", border: `1px solid ${T.goldBorder}`, borderRadius: 12, color: T.gold, fontFamily: T.mono, fontSize: 10, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 5 }}>
                                                        <Download size={11} /> Open File
                                                    </button>
                                                </a>
                                            ) : (
                                                <span style={{ fontFamily: T.mono, fontSize: 9, color: T.down }}>Accredited Only</span>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* TAB 3: Escrow & Allocations Settlement Ledger */}
                            {activeTab === "ledger" && (
                                <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                                    <div style={{ padding: 20, background: T.card, border: borderLine, borderRadius: 14 }}>
                                        <div style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: T.gold, textTransform: "uppercase", marginBottom: 14 }}>
                                            Investor Allocations & Settlement Ledger
                                        </div>
                                        {(!allocations?.allocations || allocations.allocations.length === 0) ? (
                                            <div style={{ padding: 28, textAlign: "center", color: T.textDim, fontFamily: T.mono, fontSize: 11 }}>
                                                No allocations reserved yet. Use the right panel to reserve an allocation.
                                            </div>
                                        ) : (
                                            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                                                {allocations.allocations.map((alloc: any) => {
                                                    const isSelf = alloc.investor_id === currentUserId;
                                                    return (
                                                        <div key={alloc.id} style={{ padding: 14, background: T.surface, border: borderLine, borderRadius: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                                                                <div>
                                                                    <span style={{ fontSize: 13, fontWeight: 700, color: T.text }}>{alloc.investor_name}</span>
                                                                    <span style={{ marginLeft: 10, fontFamily: T.mono, fontSize: 10, color: T.gold }}>{formatINR(alloc.amount)}</span>
                                                                    <span style={{ marginLeft: 8, fontFamily: T.mono, fontSize: 9, color: T.textDim }}>({alloc.implied_equity_pct || 0}% indicative)</span>
                                                                </div>
                                                                <span style={{
                                                                    padding: "2px 8px", fontFamily: T.mono, fontSize: 9, fontWeight: 700, textTransform: "uppercase",
                                                                    color: alloc.status === "completed" ? T.up : alloc.status === "funds_pending" ? T.warn : T.textMuted,
                                                                    border: borderLine, borderRadius: 8,
                                                                }}>
                                                                    {alloc.status.replace("_", " ")}
                                                                </span>
                                                            </div>

                                                            {(alloc.utr_reference || alloc.razorpay_payment_id) && (
                                                                <div style={{ fontFamily: T.mono, fontSize: 10, color: T.textMuted }}>
                                                                    Ref: {alloc.razorpay_payment_id || alloc.utr_reference}
                                                                    {alloc.payment_proof_url && (
                                                                        <a href={alloc.payment_proof_url} target="_blank" rel="noreferrer" style={{ color: T.gold, marginLeft: 10 }}>
                                                                            View Receipt
                                                                        </a>
                                                                    )}
                                                                </div>
                                                            )}

                                                            {/* Investor Settlement Controls */}
                                                            {isSelf && alloc.status !== "completed" && alloc.status !== "cancelled" && (
                                                                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                                                                    <button onClick={() => handleFundViaRazorpay(alloc)} style={{ padding: "7px 12px", background: T.gold, border: "none", color: "#000", fontFamily: T.mono, fontSize: 9, fontWeight: 700, textTransform: "uppercase", cursor: "pointer", display: "flex", alignItems: "center", gap: 5 }}>
                                                                        <CreditCard size={11} /> Pay via Razorpay
                                                                    </button>
                                                                    <button onClick={() => setWireTargetAlloc(alloc)} style={{ padding: "7px 12px", background: "transparent", border: `1px solid ${T.goldBorder}`, borderRadius: 12, color: T.gold, fontFamily: T.mono, fontSize: 9, fontWeight: 700, textTransform: "uppercase", cursor: "pointer", display: "flex", alignItems: "center", gap: 5 }}>
                                                                        <Building size={11} /> Submit Bank Wire / UTR
                                                                    </button>
                                                                    {alloc.status === "soft_commitment" && (
                                                                        <button onClick={() => handleCancelAllocation(alloc.id)} style={{ padding: "7px 10px", background: "transparent", border: borderLine, borderRadius: 12, color: T.down, fontFamily: T.mono, fontSize: 9, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
                                                                            <Trash2 size={10} /> Withdraw
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            )}

                                                            {/* Admin Wire Verification & Unsuccessful Refund Controls */}
                                                            {isAdmin && alloc.status === "funds_pending" && (
                                                                <button onClick={() => handleVerifySettlement(alloc.id)} style={{ alignSelf: "flex-start", padding: "7px 12px", background: T.upBg, border: "1px solid rgba(16, 185, 129,0.4)", borderRadius: 12, color: T.up, fontFamily: T.mono, fontSize: 9, fontWeight: 700, textTransform: "uppercase", cursor: "pointer" }}>
                                                                    Confirm Escrow Receipt & Settle
                                                                </button>
                                                            )}
                                                            {isAdmin && alloc.status === "refund_pending" && (
                                                                <button onClick={() => handleMarkRefunded(alloc.id)} style={{ alignSelf: "flex-start", padding: "7px 12px", background: T.downBg, border: "1px solid rgba(244,63,94,0.4)", borderRadius: 12, color: T.down, fontFamily: T.mono, fontSize: 9, fontWeight: 700, textTransform: "uppercase", cursor: "pointer" }}>
                                                                    Complete Investor Refund Reversal
                                                                </button>
                                                            )}
                                                            {alloc.status === "refunded" && alloc.refund_reference && (
                                                                <div style={{ fontFamily: T.mono, fontSize: 10, color: T.down }}>
                                                                    Refund Completed · Ref: {alloc.refund_reference}
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>

                                    {/* Milestone Escrow Tranches */}
                                    <div style={{ padding: 20, background: T.card, border: borderLine, borderRadius: 14 }}>
                                        <div style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: T.gold, textTransform: "uppercase", marginBottom: 14 }}>
                                            Milestone-Based Escrow Release Tranches
                                        </div>
                                        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                                            {(campaign.tranches || []).map((t: any, idx: number) => (
                                                <div key={idx} style={{ padding: 14, background: T.surface, border: borderLine, borderRadius: 12, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                                                    <div>
                                                        <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>{t.label} ({t.pct}%)</div>
                                                        <div style={{ fontFamily: T.mono, fontSize: 9, color: t.status === "released" ? T.up : t.status === "pending_review" ? T.warn : T.textDim, textTransform: "uppercase", marginTop: 2 }}>
                                                            Status: {t.status}
                                                        </div>
                                                        {t.proof_details && <div style={{ fontSize: 11, color: T.textMuted, marginTop: 4 }}>{t.proof_details}</div>}
                                                    </div>
                                                    <div style={{ display: "flex", gap: 8 }}>
                                                        {isOwner && t.status === "locked" && (
                                                            <button onClick={() => setMilestoneIdx(idx)} style={{ padding: "6px 12px", background: T.goldMuted, border: `1px solid ${T.goldBorder}`, borderRadius: 12, color: T.gold, fontFamily: T.mono, fontSize: 9, fontWeight: 700, cursor: "pointer" }}>
                                                                Request Release
                                                            </button>
                                                        )}
                                                        {isAdmin && t.status === "pending_review" && (
                                                            <button onClick={() => handleApproveMilestone(idx)} style={{ padding: "6px 12px", background: T.upBg, border: "1px solid rgba(16, 185, 129,0.4)", borderRadius: 12, color: T.up, fontFamily: T.mono, fontSize: 9, fontWeight: 700, cursor: "pointer" }}>
                                                                Approve Escrow Disbursement
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* TAB 4: Gated Q&A */}
                            {activeTab === "qa" && (
                                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                                    {!isOwner && (
                                        <div style={{ padding: 16, background: T.card, border: borderLine, borderRadius: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                                            <textarea value={newQuestion} onChange={(e) => setNewQuestion(e.target.value)} placeholder="Ask the founding team about unit economics, contracts, IP, or runway..." rows={3} style={{ padding: 10, background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontSize: 12 }} />
                                            <button onClick={handleAskQuestion} disabled={askingQuestion} style={{ alignSelf: "flex-end", padding: "8px 16px", background: T.gold, border: "none", color: "#000", fontFamily: T.mono, fontSize: 10, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
                                                <Send size={11} /> Post Diligence Inquiry
                                            </button>
                                        </div>
                                    )}
                                    {(dealRoom.questions || []).map((q: any) => (
                                        <div key={q.q_id} style={{ padding: 18, background: T.card, border: borderLine, borderRadius: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                                            <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>{q.question}</div>
                                            {q.answer ? (
                                                <div style={{ padding: 12, background: T.surface, borderLeft: `2px solid ${T.up}`, fontSize: 12, color: T.textMuted }}>
                                                    <strong style={{ color: T.up, fontFamily: T.mono, fontSize: 9 }}>FOUNDER RESPONSE:</strong>
                                                    <p style={{ margin: "4px 0 0" }}>{q.answer}</p>
                                                </div>
                                            ) : isOwner ? (
                                                replyingToQId === q.q_id ? (
                                                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                                        <textarea value={replyText} onChange={(e) => setReplyText(e.target.value)} rows={2} style={{ padding: 8, background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontSize: 12 }} />
                                                        <button onClick={() => handleAnswerQuestion(q.q_id)} disabled={submittingReply} style={{ alignSelf: "flex-end", padding: "6px 12px", background: T.up, border: "none", color: "#000", fontFamily: T.mono, fontSize: 10, fontWeight: 700, cursor: "pointer" }}>
                                                            Submit Answer
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <button onClick={() => setReplyingToQId(q.q_id)} style={{ alignSelf: "flex-start", padding: "6px 12px", background: T.upBg, border: "1px solid rgba(16, 185, 129,0.3)", borderRadius: 12, color: T.up, fontFamily: T.mono, fontSize: 9, cursor: "pointer" }}>
                                                        Answer Inquiry
                                                    </button>
                                                )
                                            ) : (
                                                <span style={{ fontFamily: T.mono, fontSize: 9, color: T.gold }}>Awaiting Founder Response</span>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* TAB 5: Audit Trail */}
                            {(isOwner || isAdmin) && activeTab === "logs" && (
                                <div style={{ border: borderLine, borderRadius: 12, background: T.card }}>
                                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                                        <thead>
                                            <tr style={{ background: T.surface, borderBottom: borderLine, fontFamily: T.mono, fontSize: 9, color: T.textDim, textAlign: "left" }}>
                                                <th style={{ padding: 12 }}>ACTION</th>
                                                <th style={{ padding: 12 }}>ACTOR</th>
                                                <th style={{ padding: 12 }}>TIMESTAMP</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(dealRoom.audit_logs || []).slice().reverse().map((log: any, i: number) => (
                                                <tr key={i} style={{ borderBottom: borderLine }}>
                                                    <td style={{ padding: 12, color: T.text }}>{log.action}</td>
                                                    <td style={{ padding: 12, color: T.textMuted }}>{log.user_name}</td>
                                                    <td style={{ padding: 12, fontFamily: T.mono, fontSize: 10, color: T.textDim }}>{new Date(log.timestamp).toLocaleString()}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>

                        {/* Right Sidebar: Reservation & Cap Table Impact */}
                        <div className="lg:col-span-1" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                            <div style={{ padding: 22, background: T.card, border: borderLine, borderRadius: 14, display: "flex", flexDirection: "column", gap: 14 }}>
                                <div style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: T.gold, textTransform: "uppercase" }}>
                                    Capital Allocation Desk
                                </div>

                                <div className="grid grid-cols-2" style={{ gap: 10 }}>
                                    <div style={{ padding: 10, background: T.surface, border: borderLine, borderRadius: 12 }}>
                                        <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>VALUATION / CAP</div>
                                        <div style={{ fontFamily: T.mono, fontSize: 13, fontWeight: 700, color: T.text }}>{formatINR(campaign.valuation)}</div>
                                    </div>
                                    <div style={{ padding: 10, background: T.surface, border: borderLine, borderRadius: 12 }}>
                                        <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>SETTLED ESCROW</div>
                                        <div style={{ fontFamily: T.mono, fontSize: 13, fontWeight: 700, color: T.up }}>{formatINR(campaign.amount_raised)}</div>
                                    </div>
                                </div>

                                {allocations && (
                                    <div style={{ padding: 12, background: T.surface, border: borderLine, borderRadius: 12 }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: T.textMuted, marginBottom: 6 }}>
                                            <span>Reserved Pool</span>
                                            <span style={{ fontFamily: T.mono, color: T.text }}>{formatINR(allocations.total_reserved)} / {formatINR(allocations.total_goal)}</span>
                                        </div>
                                        <div style={{ width: "100%", height: 5, background: T.card }}>
                                            <div style={{ height: "100%", width: `${allocations.progress_percentage}%`, background: T.gold }} />
                                        </div>
                                    </div>
                                )}

                                {!isOwner && (
                                    <div style={{ padding: 14, background: T.surface, border: borderLine, borderRadius: 12, display: "flex", flexDirection: "column", gap: 12 }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11 }}>
                                            <span style={{ color: T.textMuted }}>Commitment Amount (₹)</span>
                                            <span style={{ fontFamily: T.mono, color: T.up }}>{indicativeEquity}% indicative</span>
                                        </div>
                                        <input
                                            type="number"
                                            min={campaign.min_investment}
                                            max={campaign.max_investment}
                                            value={reservationAmount}
                                            onChange={(e) => setReservationAmount(Number(e.target.value) || 0)}
                                            style={{ padding: 10, background: T.card, border: borderLine, borderRadius: 12, color: T.text, fontFamily: T.mono, fontSize: 13 }}
                                        />
                                        <input
                                            type="range"
                                            min={campaign.min_investment || 100000}
                                            max={campaign.max_investment || 1000000}
                                            step={25000}
                                            value={reservationAmount}
                                            onChange={(e) => setReservationAmount(Number(e.target.value))}
                                            style={{ width: "100%", accentColor: T.gold }}
                                        />
                                        {(() => {
                                            const needsKyc = Boolean(user && !user.kyc_verified && !isAdmin);
                                            const blocked = reservingAllocation || campaign.status !== "active" || secondsLeft <= 0 || needsKyc;
                                            return (
                                                <>
                                                    <button
                                                        onClick={handleReserveAllocation}
                                                        disabled={blocked}
                                                        style={{
                                                            padding: "10px 14px",
                                                            background: blocked && !reservingAllocation ? T.card : T.gold,
                                                            border: `1px solid ${blocked && !reservingAllocation ? T.borderStrong : T.gold}`, borderRadius: 12,
                                                            color: blocked && !reservingAllocation ? T.textDim : "#000",
                                                            fontFamily: T.mono, fontSize: 10, fontWeight: 700, textTransform: "uppercase",
                                                            cursor: blocked ? "not-allowed" : "pointer",
                                                            display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                                                        }}
                                                    >
                                                        <Sliders size={12} />{" "}
                                                        {campaign.status !== "active"
                                                            ? `Round ${String(campaign.status).replace("_", " ")}`
                                                            : secondsLeft <= 0
                                                            ? "Window Closed"
                                                            : needsKyc
                                                            ? "Investor KYC Required"
                                                            : reservingAllocation
                                                            ? "Reserving..."
                                                            : "Reserve Allocation"}
                                                    </button>
                                                    {needsKyc && (
                                                        <div style={{ fontSize: 11, color: T.warn, lineHeight: 1.5 }}>
                                                            Account ({user?.email}) has not completed Investor KYC yet.{" "}
                                                            <Link href="/investor/verify" style={{ color: T.gold, textDecoration: "underline", fontWeight: 700 }}>
                                                                Complete KYC →
                                                            </Link>
                                                        </div>
                                                    )}
                                                </>
                                            );
                                        })()}
                                        <p style={{ fontSize: 10, color: T.textDim, margin: 0, lineHeight: 1.4 }}>
                                            After reserving, fund your allocation in the <strong>Escrow & Allocations</strong> tab via Razorpay or Bank Wire (UTR).
                                        </p>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Wire Submission Modal */}
            {wireTargetAlloc && (
                <div style={{ position: "fixed", inset: 0, zIndex: 70, background: "rgba(0,0,0,0.75)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
                    <form onSubmit={handleSubmitWire} style={{ width: "100%", maxWidth: 460, background: T.card, border: `1px solid ${T.borderStrong}`, borderRadius: 14, padding: 24, display: "flex", flexDirection: "column", gap: 14 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <h3 style={{ margin: 0, fontSize: 16, color: T.text }}>Submit Bank Wire / NEFT / RTGS Proof</h3>
                            <button type="button" onClick={() => setWireTargetAlloc(null)} style={{ background: "transparent", border: "none", color: T.textDim, cursor: "pointer" }}><X size={16} /></button>
                        </div>
                        <div style={{ fontFamily: T.mono, fontSize: 11, color: T.gold }}>Amount: {formatINR(wireTargetAlloc.amount)}</div>
                        <input value={utrRef} onChange={(e) => setUtrRef(e.target.value)} required placeholder="Bank UTR / Transaction Reference ID" style={{ padding: 10, background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontSize: 12 }} />
                        <label style={{ padding: 12, background: T.surface, border: `1px dashed ${wireProofUrl ? T.up : T.borderStrong}`, borderRadius: 12, cursor: "pointer", fontSize: 12, color: wireProofUrl ? T.up : T.text }}>
                            {uploadingWireProof ? "Uploading Receipt to S3..." : wireProofUrl ? "Bank Receipt Uploaded to S3" : "Upload Bank Transfer Receipt (PDF/JPG/PNG)"}
                            <input
                                type="file"
                                accept=".pdf,.png,.jpg,.jpeg"
                                style={{ display: "none" }}
                                onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    setUploadingWireProof(true);
                                    try {
                                        const { public_url } = await uploadFundingDocumentToS3(file);
                                        setWireProofUrl(public_url);
                                    } catch (err: any) {
                                        toast("error", "Upload Failed", err.message);
                                    } finally {
                                        setUploadingWireProof(false);
                                    }
                                }}
                            />
                        </label>
                        <input value={wireNotes} onChange={(e) => setWireNotes(e.target.value)} placeholder="Remitter bank / notes (optional)" style={{ padding: 10, background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontSize: 12 }} />
                        <button type="submit" disabled={submittingWire || uploadingWireProof || !wireProofUrl} style={{ padding: "10px 16px", background: T.gold, border: "none", color: "#000", fontFamily: T.mono, fontSize: 10, fontWeight: 700, textTransform: "uppercase", cursor: "pointer" }}>
                            {submittingWire ? "Submitting..." : "Submit Wire Settlement"}
                        </button>
                    </form>
                </div>
            )}

            {/* Milestone Release Modal */}
            {milestoneIdx !== null && (
                <div style={{ position: "fixed", inset: 0, zIndex: 70, background: "rgba(0,0,0,0.75)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
                    <form onSubmit={handleRequestMilestoneRelease} style={{ width: "100%", maxWidth: 460, background: T.card, border: `1px solid ${T.borderStrong}`, borderRadius: 14, padding: 24, display: "flex", flexDirection: "column", gap: 14 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <h3 style={{ margin: 0, fontSize: 16, color: T.text }}>Request Escrow Milestone Release</h3>
                            <button type="button" onClick={() => setMilestoneIdx(null)} style={{ background: "transparent", border: "none", color: T.textDim, cursor: "pointer" }}><X size={16} /></button>
                        </div>
                        <textarea value={milestoneProofDetails} onChange={(e) => setMilestoneProofDetails(e.target.value)} required rows={3} placeholder="Describe milestone completion & deliverables..." style={{ padding: 10, background: T.surface, border: borderLine, borderRadius: 12, color: T.text, fontSize: 12 }} />
                        <label style={{ padding: 12, background: T.surface, border: `1px dashed ${milestoneProofUrl ? T.up : T.borderStrong}`, borderRadius: 12, cursor: "pointer", fontSize: 12, color: milestoneProofUrl ? T.up : T.text }}>
                            {uploadingMilestoneProof ? "Uploading Proof..." : milestoneProofUrl ? "Proof Uploaded to S3" : "Attach Supporting Evidence (Optional S3)"}
                            <input
                                type="file"
                                style={{ display: "none" }}
                                onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    setUploadingMilestoneProof(true);
                                    try {
                                        const { public_url } = await uploadFundingDocumentToS3(file);
                                        setMilestoneProofUrl(public_url);
                                    } catch (err: any) {
                                        toast("error", "Upload Failed", err.message);
                                    } finally {
                                        setUploadingMilestoneProof(false);
                                    }
                                }}
                            />
                        </label>
                        <button type="submit" style={{ padding: "10px 16px", background: T.gold, border: "none", color: "#000", fontFamily: T.mono, fontSize: 10, fontWeight: 700, textTransform: "uppercase", cursor: "pointer" }}>
                            Submit for Escrow Review
                        </button>
                    </form>
                </div>
            )}

            {/* Instrument Term Sheet Preview Modal */}
            {showTermSheet && (
                <div style={{ position: "fixed", inset: 0, zIndex: 70, background: "rgba(0,0,0,0.8)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
                    <div style={{ width: "100%", maxWidth: 640, background: T.card, border: `1px solid ${T.borderStrong}`, borderRadius: 14, padding: 28, display: "flex", flexDirection: "column", gap: 16 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 12 }}>
                            <h3 style={{ margin: 0, fontSize: 18, color: T.text }}>Term Sheet Summary — {campaign.company_name || campaign.title}</h3>
                            <button onClick={() => setShowTermSheet(false)} style={{ background: "transparent", border: "none", color: T.textDim, cursor: "pointer" }}><X size={18} /></button>
                        </div>
                        <div className="grid grid-cols-2" style={{ gap: 10, fontSize: 12 }}>
                            {[
                                ["Issuer", campaign.company_name || campaign.owner_name],
                                ["Registration (CIN/EIN)", campaign.cin_or_ein || "On File"],
                                ["Instrument", (campaign.instrument_type || "safe").toUpperCase()],
                                ["Valuation / Cap", formatINR(campaign.valuation)],
                                ["Target Raise", formatINR(campaign.funding_goal)],
                                ["Min Closing Threshold", `${campaign.min_threshold_percentage}%`],
                                ["Indicative Equity Pool", `${campaign.equity_offered}%`],
                                ["Ticket Bounds", `${formatINR(campaign.min_investment)} – ${formatINR(campaign.max_investment)}`],
                            ].map(([k, v]) => (
                                <div key={k} style={{ padding: 10, background: T.surface, border: borderLine, borderRadius: 12 }}>
                                    <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>{k}</div>
                                    <div style={{ fontWeight: 700, color: T.text, marginTop: 2 }}>{v}</div>
                                </div>
                            ))}
                        </div>
                        <button onClick={() => window.print()} style={{ alignSelf: "flex-end", padding: "9px 18px", background: T.gold, border: "none", color: "#000", fontFamily: T.mono, fontSize: 10, fontWeight: 700, textTransform: "uppercase", cursor: "pointer" }}>
                            Print / Save PDF
                        </button>
                    </div>
                </div>
            )}
        </DashboardLayout>
    );
}
