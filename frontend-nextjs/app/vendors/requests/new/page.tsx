"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { toast } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/api";
import {
    BuyerVendorProfile,
    VT,
    VENDOR_FONT,
    inputStyle,
    monoLabelStyle,
    primaryBtnStyle,
    secondaryBtnStyle,
    serifHeadingStyle,
} from "@/components/vendors/vendorTheme";
import { ArrowLeft, Lock, Plus, Send, Sparkles, X } from "lucide-react";

export default function NewQuoteRequestPage() {
    const router = useRouter();
    const [loading, setLoading] = useState(true);
    const [shortlist, setShortlist] = useState<BuyerVendorProfile[]>([]);
    const [selectedVendorIds, setSelectedVendorIds] = useState<string[]>([]);
    const [externalEmailInput, setExternalEmailInput] = useState("");
    const [externalEmails, setExternalEmails] = useState<string[]>([]);

    const [title, setTitle] = useState("");
    const [requirementDescription, setRequirementDescription] = useState("");
    const [budgetMin, setBudgetMin] = useState("");
    const [budgetMax, setBudgetMax] = useState("");
    const [deadlineDate, setDeadlineDate] = useState("");
    const [location, setLocation] = useState("");
    const [remoteOk, setRemoteOk] = useState(true);

    // Pro AI Scope Assist
    const [isPro, setIsPro] = useState<boolean>(false);
    const [showUpgradePrompt, setShowUpgradePrompt] = useState(false);
    const [aiLoading, setAiLoading] = useState(false);
    const [scopeItems, setScopeItems] = useState<string[]>([]);
    const [scopeDeliverables, setScopeDeliverables] = useState<string[]>([]);
    const [scopeConstraints, setScopeConstraints] = useState<string[]>([]);
    const [hasStructuredScope, setHasStructuredScope] = useState(false);

    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        const load = async () => {
            setLoading(true);
            try {
                const [slRes, meRes] = await Promise.all([
                    apiFetch("/vendors/shortlist"),
                    apiFetch("/auth/me").catch(() => null),
                ]);
                const sl: BuyerVendorProfile[] = slRes?.shortlist || [];
                setShortlist(sl);
                setSelectedVendorIds(sl.map((v) => v.id));
                setIsPro(Boolean(meRes?.is_pro));
            } catch {
                // ignore
            } finally {
                setLoading(false);
            }
        };
        void load();
    }, []);

    const handleAddExternalEmail = () => {
        const cleaned = externalEmailInput.trim().toLowerCase();
        if (!cleaned) return;
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleaned)) {
            toast("error", "Invalid Email", "Enter a valid vendor email address.");
            return;
        }
        if (externalEmails.includes(cleaned)) {
            setExternalEmailInput("");
            return;
        }
        if (selectedVendorIds.length + externalEmails.length >= 8) {
            toast("error", "Limit Reached", "Maximum 8 total vendors per quote request.");
            return;
        }
        setExternalEmails((p) => [...p, cleaned]);
        setExternalEmailInput("");
    };

    const handleAiAssist = async () => {
        if (!requirementDescription.trim() || requirementDescription.trim().length < 10) {
            toast("error", "Add Requirement Details", "Write a brief description (at least 10 characters) for AI Scope Assist.");
            return;
        }
        setAiLoading(true);
        setShowUpgradePrompt(false);
        try {
            const res = await apiFetch("/vendors/requests/ai-scope", {
                method: "POST",
                body: JSON.stringify({
                    title: title.trim() || undefined,
                    requirement_description: requirementDescription.trim(),
                }),
            });
            const sc = res?.scope;
            if (sc) {
                if (!title.trim() && sc.suggested_title) setTitle(sc.suggested_title);
                setScopeItems(sc.items || []);
                setScopeDeliverables(sc.deliverables || []);
                setScopeConstraints(sc.constraints || []);
                setHasStructuredScope(true);
                toast("success", "AI Scope Structured", "Review and edit the items below before sending.");
            }
        } catch (err: any) {
            const msg = String(err?.message || "");
            if (msg.toLowerCase().includes("pro") || msg.toLowerCase().includes("upgrade")) {
                setShowUpgradePrompt(true);
            } else {
                toast("error", "AI Assist Failed", msg || "Unable to structure scope.");
            }
        } finally {
            setAiLoading(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim() || requirementDescription.trim().length < 10) {
            toast("error", "Incomplete Form", "Enter a title and requirement description (min 10 chars).");
            return;
        }
        if (selectedVendorIds.length === 0 && externalEmails.length === 0) {
            toast("error", "Select Vendors", "Select at least 1 shortlisted vendor or add an external vendor email.");
            return;
        }
        setSubmitting(true);
        try {
            const structured_scope = hasStructuredScope
                ? {
                      items: scopeItems.map((s) => s.trim()).filter(Boolean),
                      deliverables: scopeDeliverables.map((s) => s.trim()).filter(Boolean),
                      constraints: scopeConstraints.map((s) => s.trim()).filter(Boolean),
                  }
                : null;
            const res = await apiFetch("/vendors/requests", {
                method: "POST",
                body: JSON.stringify({
                    title: title.trim(),
                    requirement_description: requirementDescription.trim(),
                    structured_scope,
                    budget_min: budgetMin ? Number(budgetMin) : null,
                    budget_max: budgetMax ? Number(budgetMax) : null,
                    currency: "INR",
                    deadline_date: deadlineDate.trim() || null,
                    location: location.trim() || null,
                    remote_ok: remoteOk,
                    vendor_ids: selectedVendorIds,
                    external_emails: externalEmails,
                }),
            });
            toast("success", "Quote Requests Sent", `Sent to ${selectedVendorIds.length + externalEmails.length} vendor(s).`);
            router.push(`/vendors/requests/${res.request.id}`);
        } catch (err: any) {
            toast("error", "Send Failed", err?.message || "Could not dispatch quote requests.");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <DashboardLayout>
            <div style={{ background: VT.bg, minHeight: "100%", color: VT.text, padding: "28px 24px 96px" }}>
                <div style={{ maxWidth: 960, margin: "0 auto" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: `1px solid ${VT.borderMid}`, paddingBottom: 16, marginBottom: 24 }}>
                        <Link href="/vendors" style={{ ...secondaryBtnStyle, textDecoration: "none", padding: "7px 12px" }}>
                            <ArrowLeft size={12} /> Back to Marketplace
                        </Link>
                        <Link href="/vendors/requests" style={{ ...secondaryBtnStyle, textDecoration: "none", padding: "7px 12px" }}>
                            My Requests
                        </Link>
                    </div>

                    <div style={{ marginBottom: 24 }}>
                        <div style={monoLabelStyle}>Multi-Vendor RFQ · 7-Day Quote Window</div>
                        <h1 style={{ ...serifHeadingStyle, fontSize: 30, margin: "8px 0 6px" }}>Request Quotes</h1>
                        <p style={{ fontSize: 13, color: VT.textSec, margin: 0 }}>
                            Send one structured requirement to your shortlisted verified vendors and any external 3rd-party vendor emails simultaneously.
                        </p>
                    </div>

                    {loading ? (
                        <div style={{ background: VT.surface, border: `1px solid ${VT.border}`, borderRadius: 14, padding: 28, ...monoLabelStyle }}>
                            Loading shortlist...
                        </div>
                    ) : (
                        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 22 }}>
                            {/* Recipients */}
                            <div style={{ background: VT.surface, border: `1px solid ${VT.borderMid}`, borderRadius: 14, padding: 22, display: "flex", flexDirection: "column", gap: 16 }}>
                                <div>
                                    <div style={monoLabelStyle}>1 · Recipients</div>
                                    <h2 style={{ ...serifHeadingStyle, fontSize: 19, margin: "4px 0 0" }}>
                                        Shortlisted Verified Vendors ({selectedVendorIds.length}/5)
                                    </h2>
                                </div>

                                {shortlist.length === 0 ? (
                                    <div style={{ background: VT.bg, border: `1px solid ${VT.border}`, borderRadius: 12, padding: 16, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                                        <span style={{ fontSize: 13, color: VT.textSec }}>No marketplace vendors shortlisted yet. Browse verified vendors or invite external vendors below.</span>
                                        <Link href="/vendors" style={{ ...secondaryBtnStyle, textDecoration: "none", padding: "7px 12px" }}>Browse Vendors</Link>
                                    </div>
                                ) : (
                                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                                        {shortlist.map((v) => {
                                            const active = selectedVendorIds.includes(v.id);
                                            return (
                                                <button
                                                    key={v.id}
                                                    type="button"
                                                    onClick={() =>
                                                        setSelectedVendorIds((prev) =>
                                                            active ? prev.filter((id) => id !== v.id) : [...prev, v.id]
                                                        )
                                                    }
                                                    style={{
                                                        padding: "8px 12px",
                                                        border: `1px solid ${active ? VT.goldHi : VT.borderMid}`, borderRadius: 12,
                                                        background: active ? VT.goldMuted : VT.bg,
                                                        color: active ? VT.goldHi : VT.textSec,
                                                        fontFamily: VENDOR_FONT.mono,
                                                        fontSize: 10,
                                                        cursor: "pointer",
                                                    }}
                                                >
                                                    {active ? "✓ " : ""}{v.business_name}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}

                                {/* External 3rd-party invite */}
                                <div style={{ borderTop: `1px solid ${VT.border}`, paddingTop: 14 }}>
                                    <label style={{ ...monoLabelStyle, display: "block", marginBottom: 6 }}>
                                        Invite External 3rd-Party Vendors by Email (Optional · 1-Click Quote Link)
                                    </label>
                                    <div style={{ display: "flex", gap: 8 }}>
                                        <input
                                            type="email"
                                            style={inputStyle}
                                            value={externalEmailInput}
                                            onChange={(e) => setExternalEmailInput(e.target.value)}
                                            placeholder="agency@example.com"
                                            onKeyDown={(e) => {
                                                if (e.key === "Enter") {
                                                    e.preventDefault();
                                                    handleAddExternalEmail();
                                                }
                                            }}
                                        />
                                        <button type="button" onClick={handleAddExternalEmail} style={secondaryBtnStyle}>
                                            <Plus size={12} /> Add
                                        </button>
                                    </div>
                                    {externalEmails.length > 0 && (
                                        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
                                            {externalEmails.map((em) => (
                                                <span key={em} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: VT.bg, border: `1px solid ${VT.goldBorder}`, borderRadius: 8, padding: "4px 10px", fontFamily: VENDOR_FONT.mono, fontSize: 10, color: VT.goldHi }}>
                                                    {em}
                                                    <button type="button" onClick={() => setExternalEmails((p) => p.filter((x) => x !== em))} style={{ background: "none", border: "none", color: VT.textDim, cursor: "pointer", padding: 0 }}>
                                                        <X size={11} />
                                                    </button>
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Requirement Details + AI Scope Assist */}
                            <div style={{ background: VT.surface, border: `1px solid ${VT.borderMid}`, borderRadius: 14, padding: 22, display: "flex", flexDirection: "column", gap: 16 }}>
                                <div>
                                    <div style={monoLabelStyle}>2 · Scope &amp; Budget</div>
                                    <h2 style={{ ...serifHeadingStyle, fontSize: 19, margin: "4px 0 0" }}>Requirement Brief</h2>
                                </div>

                                <div>
                                    <label style={{ ...monoLabelStyle, display: "block", marginBottom: 6 }}>Request Title *</label>
                                    <input style={inputStyle} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Annual Statutory Audit, GST & ROC Compliance FY26" />
                                </div>

                                <div>
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, flexWrap: "wrap", gap: 8 }}>
                                        <label style={monoLabelStyle}>Requirement Description *</label>
                                        <button
                                            type="button"
                                            disabled={aiLoading}
                                            onClick={() => void handleAiAssist()}
                                            style={{
                                                ...secondaryBtnStyle,
                                                padding: "5px 10px",
                                                fontSize: 10,
                                                borderColor: VT.goldBorder,
                                                color: VT.goldHi,
                                            }}
                                        >
                                            <Sparkles size={11} />
                                            {aiLoading ? "Structuring..." : "AI Scope Assist"}
                                            {!isPro && " · PRO"}
                                        </button>
                                    </div>
                                    <textarea
                                        rows={4}
                                        style={inputStyle}
                                        value={requirementDescription}
                                        onChange={(e) => setRequirementDescription(e.target.value)}
                                        placeholder="Describe what you need delivered, current stage/volume, timeline, and any technical or statutory constraints..."
                                    />
                                </div>

                                {(showUpgradePrompt || (!isPro && !hasStructuredScope)) && (
                                    <div style={{ background: VT.bg, border: `1px solid ${showUpgradePrompt ? VT.goldHi : VT.border}`, borderRadius: 12, padding: 14, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                            <Lock size={14} color={VT.goldHi} />
                                            <div>
                                                <div style={{ ...monoLabelStyle, color: VT.goldHi }}>AI Scope Assist — Pro Plan Feature</div>
                                                <div style={{ fontSize: 12, color: VT.textSec, marginTop: 2 }}>
                                                    Free accounts can search vendors and send manual quote requests. Upgrade to Pro to auto-structure deliverables and run AI risk analysis.
                                                </div>
                                            </div>
                                        </div>
                                        <Link href="/billing" style={{ ...primaryBtnStyle, textDecoration: "none", padding: "7px 12px", fontSize: 10 }}>
                                            Upgrade to Pro
                                        </Link>
                                    </div>
                                )}

                                {hasStructuredScope && (
                                    <div style={{ background: VT.bg, border: `1px solid ${VT.goldBorder}`, borderRadius: 12, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                            <span style={{ ...monoLabelStyle, color: VT.goldHi }}>AI Guidance · Editable Scope</span>
                                            <button type="button" onClick={() => setHasStructuredScope(false)} style={{ background: "none", border: "none", color: VT.textDim, cursor: "pointer", ...monoLabelStyle, fontSize: 9 }}>
                                                Remove Structured Scope
                                            </button>
                                        </div>
                                        <div>
                                            <label style={{ ...monoLabelStyle, fontSize: 9, display: "block", marginBottom: 4 }}>Scope Items (one per line)</label>
                                            <textarea rows={3} style={inputStyle} value={scopeItems.join("\n")} onChange={(e) => setScopeItems(e.target.value.split("\n"))} />
                                        </div>
                                        <div>
                                            <label style={{ ...monoLabelStyle, fontSize: 9, display: "block", marginBottom: 4 }}>Deliverables (one per line)</label>
                                            <textarea rows={3} style={inputStyle} value={scopeDeliverables.join("\n")} onChange={(e) => setScopeDeliverables(e.target.value.split("\n"))} />
                                        </div>
                                        <div>
                                            <label style={{ ...monoLabelStyle, fontSize: 9, display: "block", marginBottom: 4 }}>Constraints (one per line)</label>
                                            <textarea rows={2} style={inputStyle} value={scopeConstraints.join("\n")} onChange={(e) => setScopeConstraints(e.target.value.split("\n"))} />
                                        </div>
                                    </div>
                                )}

                                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
                                    <div>
                                        <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Min Budget (INR)</label>
                                        <input type="number" min={0} style={inputStyle} value={budgetMin} onChange={(e) => setBudgetMin(e.target.value)} placeholder="15000" />
                                    </div>
                                    <div>
                                        <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Max Budget (INR)</label>
                                        <input type="number" min={0} style={inputStyle} value={budgetMax} onChange={(e) => setBudgetMax(e.target.value)} placeholder="45000" />
                                    </div>
                                    <div>
                                        <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Target Deadline</label>
                                        <input type="date" style={inputStyle} value={deadlineDate} onChange={(e) => setDeadlineDate(e.target.value)} />
                                    </div>
                                    <div>
                                        <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Location</label>
                                        <input style={inputStyle} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Bengaluru / Remote" />
                                    </div>
                                </div>

                                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: VT.text }}>
                                    <input type="checkbox" checked={remoteOk} onChange={(e) => setRemoteOk(e.target.checked)} />
                                    Remote delivery acceptable
                                </label>
                            </div>

                            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                                <Link href="/vendors" style={{ ...secondaryBtnStyle, textDecoration: "none" }}>Cancel</Link>
                                <button type="submit" disabled={submitting} style={primaryBtnStyle}>
                                    <Send size={13} /> {submitting ? "Sending..." : "Send Quote Requests"}
                                </button>
                            </div>
                        </form>
                    )}
                </div>
            </div>
        </DashboardLayout>
    );
}
