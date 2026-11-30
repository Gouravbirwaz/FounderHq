"use client";

import { useEffect, useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { NeonButton } from "@/components/ui/NeonButton";
import { apiFetch } from "@/lib/api";
import { toast } from "@/components/ui/Toast";
import { useAuth } from "@/hooks/useAuth";
import {
    Building2,
    Check,
    Clock,
    Landmark,
    RefreshCw,
    ShieldCheck,
    X,
} from "lucide-react";

const T = {
    gold: "#f5c563",
    goldDim: "#d4a84b",
    goldFaint: "rgba(245,197,99,0.08)",
    goldBorder: "rgba(245,197,99,0.25)",
    base: "#08080a",
    surface: "#0f0f12",
    surfaceUp: "#161619",
    border: "rgba(255,255,255,0.07)",
    borderHard: "rgba(255,255,255,0.12)",
    text: "#f0ede6",
    textSub: "#a09b90",
    textFaint: "#6e6a62",
    emerald: "#4ade80",
    rose: "#f87171",
    amber: "#fbbf24",
};

function StatusBadge({ status }: { status: string }) {
    const s = (status || "").toLowerCase();
    const color =
        s === "active" || s === "verified" || s === "completed"
            ? T.emerald
            : s === "pending_approval" || s === "pending" || s === "funds_pending"
            ? T.amber
            : s === "rejected" || s === "rolled_back" || s === "refund_pending"
            ? T.rose
            : T.textSub;
    return (
        <span
            style={{
                padding: "3px 9px",
                fontFamily: "monospace",
                fontSize: 9,
                fontWeight: 800,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color,
                border: `1px solid ${color}40`,
                background: `${color}12`,
            }}
        >
            {status.replace(/_/g, " ")}
        </span>
    );
}

export default function AdminFundingGovernancePage() {
    const { user } = useAuth();
    const [tab, setTab] = useState<"rounds" | "companies">("rounds");
    const [campaigns, setCampaigns] = useState<any[]>([]);
    const [companies, setCompanies] = useState<any[]>([]);
    const [statusFilter, setStatusFilter] = useState<string>("all");
    const [loading, setLoading] = useState(true);

    // Selected Campaign Escrow & Settlement Drawer
    const [selectedCampaign, setSelectedCampaign] = useState<any>(null);
    const [campaignAllocs, setCampaignAllocs] = useState<any[]>([]);
    const [approveDays, setApproveDays] = useState<Record<string, string>>({});
    const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
    const [companyNotes, setCompanyNotes] = useState<Record<string, string>>({});
    const [busyId, setBusyId] = useState<string | null>(null);

    const loadAll = async () => {
        setLoading(true);
        try {
            const [camps, cos] = await Promise.all([
                apiFetch("/funding/campaigns").catch(() => []),
                apiFetch("/companies/admin/list").catch(() => []),
            ]);
            setCampaigns(Array.isArray(camps) ? camps : []);
            setCompanies(Array.isArray(cos) ? cos : []);
        } catch (err: any) {
            toast("error", "Sync Failed", err?.message || "Could not load governance data.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (user && user.role === "admin") {
            loadAll();
        }
    }, [user]);

    const openCampaignInspect = async (camp: any) => {
        setSelectedCampaign(camp);
        try {
            const res = await apiFetch(`/funding/campaigns/${camp.id || camp._id}/allocations`);
            setCampaignAllocs(Array.isArray(res?.allocations) ? res.allocations : []);
        } catch {
            setCampaignAllocs([]);
        }
    };

    const handleApproveRound = async (camp: any) => {
        const cid = camp.id || camp._id;
        const customDays = parseInt(approveDays[cid] || "", 10);
        setBusyId(cid);
        try {
            await apiFetch(`/funding/campaigns/${cid}/approve`, {
                method: "POST",
                body: JSON.stringify(customDays > 0 ? { deadline_days: customDays } : {}),
            });
            toast("success", "Round Approved & Live", `${camp.company_name || camp.title} countdown started.`);
            await loadAll();
        } catch (err: any) {
            toast("error", "Approve Failed", err?.message || "Unable to approve round.");
        } finally {
            setBusyId(null);
        }
    };

    const handleRejectRound = async (camp: any) => {
        const cid = camp.id || camp._id;
        const reason = (rejectReasons[cid] || "").trim() || "Compliance or statutory readiness unmet.";
        setBusyId(cid);
        try {
            await apiFetch(`/funding/campaigns/${cid}/reject`, {
                method: "POST",
                body: JSON.stringify({ reason }),
            });
            toast("info", "Round Rejected", `${camp.company_name || camp.title} declined.`);
            await loadAll();
        } catch (err: any) {
            toast("error", "Reject Failed", err?.message || "Unable to reject round.");
        } finally {
            setBusyId(null);
        }
    };

    const handleFinalizeRound = async (camp: any) => {
        const cid = camp.id || camp._id;
        setBusyId(cid);
        try {
            const res = await apiFetch(`/funding/campaigns/${cid}/finalize`, { method: "POST" });
            toast("success", "Round Finalized", `Outcome: ${String(res.outcome || res.status).toUpperCase()}`);
            await loadAll();
            if (selectedCampaign && (selectedCampaign.id || selectedCampaign._id) === cid) {
                setSelectedCampaign(null);
            }
        } catch (err: any) {
            toast("error", "Finalize Failed", err?.message || "Could not finalize round.");
        } finally {
            setBusyId(null);
        }
    };

    const handleVerifyWire = async (cid: string, allocId: string) => {
        setBusyId(allocId);
        try {
            await apiFetch(`/funding/campaigns/${cid}/allocation/${allocId}/verify-settlement`, { method: "POST" });
            toast("success", "Escrow Settled", "Wire transfer reconciled into round escrow.");
            if (selectedCampaign) await openCampaignInspect(selectedCampaign);
            await loadAll();
        } catch (err: any) {
            toast("error", "Verification Failed", err?.message || "Could not verify wire.");
        } finally {
            setBusyId(null);
        }
    };

    const handleCompleteRefund = async (cid: string, allocId: string) => {
        setBusyId(allocId);
        try {
            await apiFetch(`/funding/campaigns/${cid}/allocation/${allocId}/mark-refunded`, {
                method: "POST",
                body: JSON.stringify({}),
            });
            toast("success", "Refund Recorded", "Investor contribution marked refunded.");
            if (selectedCampaign) await openCampaignInspect(selectedCampaign);
            await loadAll();
        } catch (err: any) {
            toast("error", "Refund Failed", err?.message || "Could not complete refund.");
        } finally {
            setBusyId(null);
        }
    };

    const handleApproveTranche = async (cid: string, idx: number) => {
        setBusyId(`${cid}-${idx}`);
        try {
            await apiFetch(`/funding/campaigns/${cid}/milestone/${idx}/approve`, { method: "POST" });
            toast("success", "Escrow Disbursed", "Milestone tranche approved & released.");
            await loadAll();
            setSelectedCampaign(null);
        } catch (err: any) {
            toast("error", "Release Failed", err?.message || "Could not approve tranche.");
        } finally {
            setBusyId(null);
        }
    };

    const handleReviewCompany = async (coId: string, decision: "verified" | "rejected") => {
        setBusyId(coId);
        try {
            await apiFetch(`/companies/admin/${coId}/review`, {
                method: "POST",
                body: JSON.stringify({
                    kyb_status: decision,
                    kyc_status: decision,
                    verification_notes: companyNotes[coId] || (decision === "verified" ? "Verified by Admin Console." : "Verification requirements unmet."),
                }),
            });
            toast("success", "Company Reviewed", `Company marked ${decision}.`);
            await loadAll();
        } catch (err: any) {
            toast("error", "Review Failed", err?.message || "Could not submit review.");
        } finally {
            setBusyId(null);
        }
    };

    const visibleCampaigns = campaigns.filter((c) => statusFilter === "all" || c.status === statusFilter);
    const pendingRoundsCount = campaigns.filter((c) => c.status === "pending_approval").length;
    const pendingKybCount = companies.filter((c) => c.kyb_status !== "verified").length;

    return (
        <AdminLayout>
            <div style={{ maxWidth: 1260, margin: "0 auto", display: "flex", flexDirection: "column", gap: 28 }}>
                {/* Header */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 16, borderBottom: `1px solid ${T.border}`, paddingBottom: 18 }}>
                    <div>
                        <div style={{ fontFamily: "monospace", fontSize: 10, color: T.goldDim, letterSpacing: "0.14em", textTransform: "uppercase" }}>
                            FounderHQ · Institutional Governance
                        </div>
                        <h1 style={{ fontFamily: "Outfit, sans-serif", fontSize: 28, fontWeight: 800, color: T.text, margin: "4px 0 4px" }}>
                            Capital Rounds, Escrow &amp; Company KYB
                        </h1>
                        <p style={{ fontFamily: "monospace", fontSize: 11, color: T.textFaint, margin: 0 }}>
                            Approve time-boxed fundraising windows · Reconcile bank wires · Disburse milestones · Execute unsuccessful refunds
                        </p>
                    </div>
                    <NeonButton size="sm" variant="secondary" onClick={loadAll}>
                        <RefreshCw size={12} /> Refresh Queue
                    </NeonButton>
                </div>

                {/* Mode Tabs */}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                        type="button"
                        onClick={() => setTab("rounds")}
                        style={{
                            padding: "10px 18px",
                            background: tab === "rounds" ? T.goldFaint : T.surface,
                            border: `1px solid ${tab === "rounds" ? T.gold : T.border}`,
                            color: tab === "rounds" ? T.gold : T.textSub,
                            fontFamily: "monospace",
                            fontSize: 10,
                            fontWeight: 800,
                            textTransform: "uppercase",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 8,
                        }}
                    >
                        <Landmark size={13} />
                        Capital Raise Rounds ({campaigns.length}) · Pending ({pendingRoundsCount})
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab("companies")}
                        style={{
                            padding: "10px 18px",
                            background: tab === "companies" ? T.goldFaint : T.surface,
                            border: `1px solid ${tab === "companies" ? T.gold : T.border}`,
                            color: tab === "companies" ? T.gold : T.textSub,
                            fontFamily: "monospace",
                            fontSize: 10,
                            fontWeight: 800,
                            textTransform: "uppercase",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 8,
                        }}
                    >
                        <Building2 size={13} />
                        Company KYB &amp; Signatories ({companies.length}) · Review Needed ({pendingKybCount})
                    </button>
                </div>

                {loading ? (
                    <div style={{ padding: 60, textAlign: "center", fontFamily: "monospace", fontSize: 12, color: T.textFaint }}>
                        Loading governance ledger...
                    </div>
                ) : tab === "rounds" ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                        {/* Status Filter Pills */}
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            {["all", "pending_approval", "active", "completed", "rolled_back", "frozen", "rejected"].map((st) => (
                                <button
                                    key={st}
                                    type="button"
                                    onClick={() => setStatusFilter(st)}
                                    style={{
                                        padding: "6px 12px",
                                        background: statusFilter === st ? T.goldFaint : T.surface,
                                        border: `1px solid ${statusFilter === st ? T.goldBorder : T.border}`,
                                        color: statusFilter === st ? T.gold : T.textFaint,
                                        fontFamily: "monospace",
                                        fontSize: 9,
                                        fontWeight: 700,
                                        textTransform: "uppercase",
                                        cursor: "pointer",
                                    }}
                                >
                                    {st.replace(/_/g, " ")}
                                </button>
                            ))}
                        </div>

                        {visibleCampaigns.length === 0 ? (
                            <div style={{ padding: 48, textAlign: "center", border: `1px solid ${T.border}`, background: T.surface, fontFamily: "monospace", fontSize: 11, color: T.textFaint }}>
                                No capital rounds match this filter.
                            </div>
                        ) : (
                            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                                {visibleCampaigns.map((camp) => {
                                    const cid = camp.id || camp._id;
                                    const minClose = camp.min_close_amount ?? Math.round((camp.funding_goal || 0) * ((camp.min_threshold_percentage || 70) / 100));
                                    return (
                                        <div key={cid} style={{ background: T.surface, border: `1px solid ${T.borderHard}`, padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
                                                <div>
                                                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
                                                        <StatusBadge status={camp.status} />
                                                        <span style={{ fontFamily: "monospace", fontSize: 9, color: T.gold }}>
                                                            {(camp.instrument_type || "safe").toUpperCase()} · {camp.sector} · {camp.stage}
                                                        </span>
                                                        {camp.outcome && <StatusBadge status={camp.outcome} />}
                                                    </div>
                                                    <div style={{ fontSize: 17, fontWeight: 700, color: T.text }}>
                                                        {camp.company_name || camp.owner_name} — {camp.title}
                                                    </div>
                                                    <div style={{ fontFamily: "monospace", fontSize: 10, color: T.textFaint, marginTop: 4 }}>
                                                        CIN: {camp.cin_or_ein || "N/A"} · Window: {camp.duration_days || 30}d · Goal ₹{Number(camp.funding_goal || 0).toLocaleString("en-IN")} · Min Close ({camp.min_threshold_percentage || 70}%): ₹{Number(minClose).toLocaleString("en-IN")}
                                                    </div>
                                                </div>

                                                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                                                    <NeonButton size="sm" variant="secondary" onClick={() => openCampaignInspect(camp)} className="text-xs">
                                                        Inspect Escrow & Wires
                                                    </NeonButton>
                                                    {(camp.status === "active" || camp.status === "frozen") && (
                                                        <NeonButton size="sm" variant="secondary" loading={busyId === cid} onClick={() => handleFinalizeRound(camp)} className="text-xs">
                                                            <Clock size={12} /> Finalize & Settle Outcome
                                                        </NeonButton>
                                                    )}
                                                </div>
                                            </div>

                                            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
                                                <div style={{ padding: 10, background: T.base, border: `1px solid ${T.border}` }}>
                                                    <div style={{ fontFamily: "monospace", fontSize: 8, color: T.textFaint }}>SETTLED ESCROW</div>
                                                    <div style={{ fontFamily: "monospace", fontSize: 13, fontWeight: 700, color: T.emerald }}>
                                                        ₹{Number(camp.amount_raised || 0).toLocaleString("en-IN")}
                                                    </div>
                                                </div>
                                                <div style={{ padding: 10, background: T.base, border: `1px solid ${T.border}` }}>
                                                    <div style={{ fontFamily: "monospace", fontSize: 8, color: T.textFaint }}>SOFT + RESERVED</div>
                                                    <div style={{ fontFamily: "monospace", fontSize: 13, fontWeight: 700, color: T.gold }}>
                                                        ₹{Number(camp.allocation_summary?.total_reserved || camp.amount_raised || 0).toLocaleString("en-IN")}
                                                    </div>
                                                </div>
                                                <div style={{ padding: 10, background: T.base, border: `1px solid ${T.border}` }}>
                                                    <div style={{ fontFamily: "monospace", fontSize: 8, color: T.textFaint }}>PENDING WIRES</div>
                                                    <div style={{ fontFamily: "monospace", fontSize: 13, fontWeight: 700, color: T.amber }}>
                                                        {camp.allocation_summary?.pending_settlements ?? 0}
                                                    </div>
                                                </div>
                                                <div style={{ padding: 10, background: T.base, border: `1px solid ${T.border}` }}>
                                                    <div style={{ fontFamily: "monospace", fontSize: 8, color: T.textFaint }}>CLOSING DATE</div>
                                                    <div style={{ fontFamily: "monospace", fontSize: 11, fontWeight: 600, color: T.text }}>
                                                        {camp.closing_date ? new Date(camp.closing_date).toLocaleDateString() : "Starts on Approval"}
                                                    </div>
                                                </div>
                                            </div>

                                            {camp.status === "pending_approval" && (
                                                <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", paddingTop: 10, borderTop: `1px solid ${T.border}` }}>
                                                    <input
                                                        type="number"
                                                        min={1}
                                                        max={90}
                                                        value={approveDays[cid] || ""}
                                                        onChange={(e) => setApproveDays((prev) => ({ ...prev, [cid]: e.target.value }))}
                                                        placeholder={`Days (default ${camp.duration_days || 30})`}
                                                        style={{ width: 170, background: T.base, border: `1px solid ${T.borderHard}`, padding: "7px 10px", fontFamily: "monospace", fontSize: 11, color: T.text }}
                                                    />
                                                    <NeonButton size="sm" loading={busyId === cid} onClick={() => handleApproveRound(camp)} className="text-xs">
                                                        <Check size={12} /> Approve & Start Clock
                                                    </NeonButton>
                                                    <input
                                                        type="text"
                                                        value={rejectReasons[cid] || ""}
                                                        onChange={(e) => setRejectReasons((prev) => ({ ...prev, [cid]: e.target.value }))}
                                                        placeholder="Rejection reason if declining..."
                                                        style={{ flex: "1 1 220px", background: T.base, border: `1px solid ${T.borderHard}`, padding: "7px 10px", fontFamily: "monospace", fontSize: 11, color: T.text }}
                                                    />
                                                    <NeonButton size="sm" variant="danger" loading={busyId === cid} onClick={() => handleRejectRound(camp)} className="text-xs">
                                                        <X size={12} /> Reject
                                                    </NeonButton>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                ) : (
                    /* Company KYB & Signatory Review */
                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                        {companies.length === 0 ? (
                            <div style={{ padding: 48, textAlign: "center", border: `1px solid ${T.border}`, background: T.surface, fontFamily: "monospace", fontSize: 11, color: T.textFaint }}>
                                No registered companies found yet.
                            </div>
                        ) : (
                            companies.map((co) => (
                                <div key={co.id} style={{ background: T.surface, border: `1px solid ${T.borderHard}`, padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
                                        <div>
                                            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
                                                <StatusBadge status={`KYB: ${co.kyb_status}`} />
                                                <StatusBadge status={`KYC: ${co.kyc_status}`} />
                                                <span style={{ fontFamily: "monospace", fontSize: 10, color: T.gold }}>{co.entity_type} · {co.sector}</span>
                                            </div>
                                            <div style={{ fontSize: 16, fontWeight: 700, color: T.text }}>
                                                {co.company_name} ({co.legal_entity_name})
                                            </div>
                                            <div style={{ fontFamily: "monospace", fontSize: 10, color: T.textFaint, marginTop: 4 }}>
                                                CIN/EIN: {co.cin_or_ein} · Signatory: {co.primary_contact_name} ({co.primary_contact_email}) · Linked Docs: {Object.keys(co.compliance_docs || {}).length}
                                            </div>
                                        </div>
                                    </div>

                                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", paddingTop: 10, borderTop: `1px solid ${T.border}` }}>
                                        <input
                                            type="text"
                                            value={companyNotes[co.id] || ""}
                                            onChange={(e) => setCompanyNotes((prev) => ({ ...prev, [co.id]: e.target.value }))}
                                            placeholder="Verification notes (visible to founder)..."
                                            style={{ flex: "1 1 260px", background: T.base, border: `1px solid ${T.borderHard}`, padding: "7px 10px", fontFamily: "monospace", fontSize: 11, color: T.text }}
                                        />
                                        <NeonButton size="sm" loading={busyId === co.id} onClick={() => handleReviewCompany(co.id, "verified")} className="text-xs">
                                            <ShieldCheck size={12} /> Verify KYB + KYC
                                        </NeonButton>
                                        <NeonButton size="sm" variant="danger" loading={busyId === co.id} onClick={() => handleReviewCompany(co.id, "rejected")} className="text-xs">
                                            <X size={12} /> Reject
                                        </NeonButton>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                )}
            </div>

            {/* ── Inspect Escrow, Bank Wires, Tranches & Refunds Modal ──────── */}
            {selectedCampaign && (
                <div style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(0,0,0,0.82)", backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
                    <div style={{ width: "100%", maxWidth: 820, maxHeight: "90vh", overflowY: "auto", background: T.surface, border: `1px solid ${T.goldBorder}`, padding: 28, display: "flex", flexDirection: "column", gap: 20 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: `1px solid ${T.border}`, paddingBottom: 14 }}>
                            <div>
                                <div style={{ fontFamily: "monospace", fontSize: 9, color: T.gold, textTransform: "uppercase" }}>
                                    Escrow & Allocation Reconciliation
                                </div>
                                <h2 style={{ fontSize: 19, fontWeight: 700, color: T.text, margin: "4px 0 0" }}>
                                    {selectedCampaign.company_name} — {selectedCampaign.title}
                                </h2>
                            </div>
                            <button type="button" onClick={() => setSelectedCampaign(null)} style={{ background: "none", border: "none", color: T.textFaint, cursor: "pointer" }}>
                                <X size={18} />
                            </button>
                        </div>

                        <div>
                            <div style={{ fontFamily: "monospace", fontSize: 10, fontWeight: 700, color: T.gold, textTransform: "uppercase", marginBottom: 10 }}>
                                Investor Allocations ({campaignAllocs.length})
                            </div>
                            {campaignAllocs.length === 0 ? (
                                <div style={{ padding: 20, background: T.base, border: `1px solid ${T.border}`, fontFamily: "monospace", fontSize: 11, color: T.textFaint }}>
                                    No allocations recorded yet.
                                </div>
                            ) : (
                                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                    {campaignAllocs.map((a) => {
                                        const cid = selectedCampaign.id || selectedCampaign._id;
                                        return (
                                            <div key={a.id} style={{ padding: 12, background: T.base, border: `1px solid ${T.border}`, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                                                <div>
                                                    <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>
                                                        {a.investor_name} · ₹{Number(a.amount || 0).toLocaleString("en-IN")}
                                                    </div>
                                                    <div style={{ fontFamily: "monospace", fontSize: 10, color: T.textFaint }}>
                                                        Method: {a.payment_method || "soft"} · Ref: {a.utr_reference || a.razorpay_payment_id || a.refund_reference || "Pending"}
                                                    </div>
                                                </div>
                                                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                                                    <StatusBadge status={a.status} />
                                                    {a.status === "funds_pending" && (
                                                        <NeonButton size="sm" loading={busyId === a.id} onClick={() => handleVerifyWire(cid, a.id)} className="text-xs">
                                                            Verify Wire & Settle
                                                        </NeonButton>
                                                    )}
                                                    {a.status === "refund_pending" && (
                                                        <NeonButton size="sm" variant="danger" loading={busyId === a.id} onClick={() => handleCompleteRefund(cid, a.id)} className="text-xs">
                                                            Mark Refunded
                                                        </NeonButton>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        <div>
                            <div style={{ fontFamily: "monospace", fontSize: 10, fontWeight: 700, color: T.gold, textTransform: "uppercase", marginBottom: 10 }}>
                                Milestone Escrow Release Tranches
                            </div>
                            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                {(selectedCampaign.tranches || []).map((t: any, idx: number) => {
                                    const cid = selectedCampaign.id || selectedCampaign._id;
                                    return (
                                        <div key={idx} style={{ padding: 12, background: T.base, border: `1px solid ${T.border}`, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                                            <div>
                                                <div style={{ fontSize: 13, fontWeight: 600, color: T.text }}>{t.label} ({t.pct}%)</div>
                                                {t.proof_details && <div style={{ fontSize: 11, color: T.textFaint, marginTop: 2 }}>{t.proof_details}</div>}
                                            </div>
                                            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                                                <StatusBadge status={t.status} />
                                                {t.status === "pending_review" && selectedCampaign.status !== "rolled_back" && (
                                                    <NeonButton size="sm" loading={busyId === `${cid}-${idx}`} onClick={() => handleApproveTranche(cid, idx)} className="text-xs">
                                                        Disburse Tranche
                                                    </NeonButton>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </AdminLayout>
    );
}
