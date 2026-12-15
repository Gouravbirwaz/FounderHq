"use client";

import React, { useEffect, useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { apiFetch, apiFetchBlob } from "@/lib/api";
import { toast } from "@/components/ui/Toast";
import { Check, Eye, RefreshCw, ShieldCheck, X } from "lucide-react";

const T = {
    bg: "#0B0908",
    surface: "#0E0C0A",
    gold: "#B8892A",
    goldHi: "#F5C563",
    goldMuted: "rgba(184, 137, 42, 0.10)",
    goldBorder: "rgba(184, 137, 42, 0.35)",
    text: "#F4EFE6",
    textSec: "#B5ADA0",
    textDim: "#787166",
    border: "rgba(244, 239, 230, 0.10)",
    borderMid: "rgba(244, 239, 230, 0.18)",
    serif: "Georgia, 'Times New Roman', serif",
    mono: "'DM Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
};

const KYB_SLOTS = [
    { key: "gst_certificate", label: "GST Certificate" },
    { key: "company_pan", label: "PAN Card" },
    { key: "cert_incorporation", label: "Incorporation / Practice Cert" },
    { key: "bank_proof", label: "Bank Proof" },
];

export default function AdminVendorsPage() {
    const [vendors, setVendors] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [statusFilter, setStatusFilter] = useState("under_review");
    const [selected, setSelected] = useState<any | null>(null);
    const [reasonText, setReasonText] = useState("");
    const [adminNotes, setAdminNotes] = useState("");
    const [busy, setBusy] = useState(false);

    // Document viewer state
    const [docLoading, setDocLoading] = useState(false);
    const [previewSlot, setPreviewSlot] = useState<string | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [previewMime, setPreviewMime] = useState<string>("");

    const clearPreview = () => {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
        setPreviewSlot(null);
        setPreviewMime("");
    };

    const loadQueue = async (filterVal: string = statusFilter) => {
        setLoading(true);
        setError(null);
        try {
            const res = await apiFetch(`/vendors/admin/queue?status_filter=${encodeURIComponent(filterVal)}`);
            const rows = res?.vendors || [];
            setVendors(rows);
            if (selected) {
                const updated = rows.find((r: any) => r.id === selected.id) || null;
                setSelected(updated);
            }
        } catch (err: any) {
            setError(err?.message || "Unable to load vendor verification queue.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        clearPreview();
        void loadQueue(statusFilter);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [statusFilter]);

    useEffect(() => {
        return () => {
            if (previewUrl) URL.revokeObjectURL(previewUrl);
        };
    }, [previewUrl]);

    const openDoc = async (vendorId: string, slot: string) => {
        clearPreview();
        setDocLoading(true);
        setPreviewSlot(slot);
        try {
            const { url, mimeType } = await apiFetchBlob(`/vendors/admin/${vendorId}/kyb-document/${slot}`);
            setPreviewUrl(url);
            setPreviewMime(mimeType || "");
        } catch (err: any) {
            setPreviewSlot(null);
            toast("error", "Document Load Failed", err?.message || "Could not decrypt KYB document.");
        } finally {
            setDocLoading(false);
        }
    };

    const handleReview = async (action: "approve" | "reject" | "suspend" | "reinstate") => {
        if (!selected) return;
        if (action === "reject" && !reasonText.trim()) {
            toast("error", "Reason Required", "Enter a clear rejection reason for the vendor.");
            return;
        }
        setBusy(true);
        try {
            const res = await apiFetch(`/vendors/admin/${selected.id}/review`, {
                method: "POST",
                body: JSON.stringify({
                    action,
                    reason: reasonText.trim() || undefined,
                    admin_notes: adminNotes.trim() || undefined,
                }),
            });
            toast("success", "Vendor Updated", `${selected.business_name} is now ${res.vendor.status}.`);
            setReasonText("");
            clearPreview();
            await loadQueue(statusFilter);
            setSelected(res.vendor);
        } catch (err: any) {
            toast("error", "Review Failed", err?.message || "Unable to update vendor status.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <AdminLayout>
            <div style={{ background: T.bg, color: T.text, maxWidth: 1280, margin: "0 auto", padding: 24 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 16, borderBottom: `1px solid ${T.borderMid}`, paddingBottom: 18, marginBottom: 22 }}>
                    <div>
                        <div style={{ fontFamily: T.mono, fontSize: 10, letterSpacing: "0.14em", textTransform: "uppercase", color: T.gold }}>
                            FounderHQ Governance · Vendor KYB
                        </div>
                        <h1 style={{ fontFamily: T.serif, fontSize: 28, fontWeight: 400, margin: "6px 0 4px" }}>
                            Vendors Verification Queue
                        </h1>
                        <p style={{ fontFamily: T.mono, fontSize: 11, color: T.textDim, margin: 0 }}>
                            Inspect encrypted GST / PAN / Incorporation / Bank documents · Approve Verified on FounderHQ badge · Reject or Suspend
                        </p>
                    </div>
                    <button
                        onClick={() => void loadQueue(statusFilter)}
                        style={{
                            display: "inline-flex", alignItems: "center", gap: 6,
                            background: "transparent", border: `1px solid ${T.borderMid}`,
                            color: T.text, padding: "8px 14px", cursor: "pointer",
                            fontFamily: T.mono, fontSize: 10, letterSpacing: "0.1em", textTransform: "uppercase",
                        }}
                    >
                        <RefreshCw size={12} /> Refresh
                    </button>
                </div>

                {/* Filter Tabs */}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 20 }}>
                    {[
                        { id: "under_review", label: "Under Review" },
                        { id: "pending", label: "Pending" },
                        { id: "verified", label: "Verified" },
                        { id: "rejected", label: "Rejected" },
                        { id: "suspended", label: "Suspended" },
                        { id: "all", label: "All" },
                    ].map((tab) => {
                        const active = statusFilter === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setStatusFilter(tab.id)}
                                style={{
                                    padding: "8px 14px",
                                    border: `1px solid ${active ? T.goldHi : T.borderMid}`,
                                    background: active ? T.goldMuted : T.surface,
                                    color: active ? T.goldHi : T.textSec,
                                    fontFamily: T.mono,
                                    fontSize: 10,
                                    letterSpacing: "0.12em",
                                    textTransform: "uppercase",
                                    cursor: "pointer",
                                }}
                            >
                                {tab.label}
                            </button>
                        );
                    })}
                </div>

                {loading && (
                    <div style={{ background: T.surface, border: `1px solid ${T.border}`, padding: 28, fontFamily: T.mono, fontSize: 11, color: T.textDim, textTransform: "uppercase" }}>
                        Loading vendor queue...
                    </div>
                )}

                {!loading && error && (
                    <div style={{ background: T.surface, border: `1px solid ${T.goldBorder}`, padding: 24, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontSize: 13, color: T.textSec }}>{error}</span>
                        <button onClick={() => void loadQueue(statusFilter)} style={{ background: "none", border: `1px solid ${T.borderMid}`, color: T.text, padding: "7px 14px", cursor: "pointer", fontFamily: T.mono, fontSize: 10, textTransform: "uppercase" }}>
                            Retry
                        </button>
                    </div>
                )}

                {!loading && !error && vendors.length === 0 && (
                    <div style={{ background: T.surface, border: `1px solid ${T.border}`, padding: 36, textAlign: "center" }}>
                        <div style={{ fontFamily: T.mono, fontSize: 11, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.12em" }}>
                            No vendors in &quot;{statusFilter.replace("_", " ")}&quot;
                        </div>
                    </div>
                )}

                {!loading && !error && vendors.length > 0 && (
                    <div style={{ display: "grid", gridTemplateColumns: selected ? "1fr 1.25fr" : "1fr", gap: 20, alignItems: "start" }}>
                        {/* Queue List */}
                        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                            {vendors.map((v) => {
                                const isSel = selected?.id === v.id;
                                return (
                                    <div
                                        key={v.id}
                                        onClick={() => {
                                            clearPreview();
                                            setSelected(v);
                                            setReasonText(v.rejection_reason || "");
                                            setAdminNotes(v.admin_notes || "");
                                        }}
                                        style={{
                                            background: isSel ? T.goldMuted : T.surface,
                                            border: `1px solid ${isSel ? T.goldHi : T.borderMid}`,
                                            padding: 18,
                                            cursor: "pointer",
                                        }}
                                    >
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                                            <div>
                                                <div style={{ fontFamily: T.serif, fontSize: 18, color: T.text }}>
                                                    {v.business_name || "Unnamed Vendor"}
                                                </div>
                                                <div style={{ fontFamily: T.mono, fontSize: 10, color: T.textDim, textTransform: "uppercase", marginTop: 4 }}>
                                                    {v.city || "—"}, {v.state || "—"} · {(v.services || []).length} services · {Object.keys(v.kyb_docs || {}).length}/4 KYB docs
                                                </div>
                                            </div>
                                            <span style={{
                                                fontFamily: T.mono, fontSize: 9, letterSpacing: "0.1em", textTransform: "uppercase",
                                                padding: "3px 8px", border: `1px solid ${T.goldBorder}`,
                                                color: v.status === "verified" ? T.goldHi : T.textSec,
                                            }}>
                                                {v.verified_badge ? "Verified on FounderHQ" : v.status.replace("_", " ")}
                                            </span>
                                        </div>
                                        {(v.categories || []).length > 0 && (
                                            <div style={{ marginTop: 10, fontFamily: T.mono, fontSize: 10, color: T.gold }}>
                                                {(v.categories || []).join(" · ")}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>

                        {/* Inspector + Document Viewer */}
                        {selected && (
                            <div style={{ background: T.surface, border: `1px solid ${T.borderMid}`, padding: 22, display: "flex", flexDirection: "column", gap: 18 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: `1px solid ${T.border}`, paddingBottom: 14 }}>
                                    <div>
                                        <div style={{ fontFamily: T.mono, fontSize: 10, color: T.gold, textTransform: "uppercase", letterSpacing: "0.12em" }}>
                                            Vendor Inspection
                                        </div>
                                        <h2 style={{ fontFamily: T.serif, fontSize: 22, fontWeight: 400, margin: "4px 0" }}>
                                            {selected.business_name}
                                        </h2>
                                        <div style={{ fontSize: 12, color: T.textSec }}>
                                            {selected.contact_email} · {selected.contact_phone} · {selected.website || "No website"}
                                        </div>
                                    </div>
                                    <button onClick={() => { clearPreview(); setSelected(null); }} style={{ background: "none", border: `1px solid ${T.border}`, color: T.textSec, padding: 6, cursor: "pointer" }}>
                                        <X size={14} />
                                    </button>
                                </div>

                                <p style={{ fontSize: 13, color: T.textSec, margin: 0, lineHeight: 1.6 }}>
                                    {selected.description || "No description provided."}
                                </p>

                                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, background: T.bg, border: `1px solid ${T.border}`, padding: 12 }}>
                                    <div>
                                        <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase" }}>GST</div>
                                        <div style={{ fontFamily: T.mono, fontSize: 11, marginTop: 3 }}>{selected.gst_number || "—"}</div>
                                    </div>
                                    <div>
                                        <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase" }}>PAN</div>
                                        <div style={{ fontFamily: T.mono, fontSize: 11, marginTop: 3 }}>{selected.pan_number || "—"}</div>
                                    </div>
                                    <div>
                                        <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase" }}>CIN / Reg</div>
                                        <div style={{ fontFamily: T.mono, fontSize: 11, marginTop: 3 }}>{selected.cin_number || "—"}</div>
                                    </div>
                                </div>

                                {/* KYB Documents + Viewer */}
                                <div>
                                    <div style={{ fontFamily: T.mono, fontSize: 10, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.12em", marginBottom: 8 }}>
                                        KYB Verification Documents
                                    </div>
                                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                                        {KYB_SLOTS.map((slot) => {
                                            const meta = selected.kyb_docs?.[slot.key];
                                            const viewing = previewSlot === slot.key;
                                            return (
                                                <div key={slot.key} style={{ background: T.bg, border: `1px solid ${viewing ? T.goldHi : T.border}`, padding: 10, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                                                    <div style={{ minWidth: 0 }}>
                                                        <div style={{ fontFamily: T.mono, fontSize: 10, color: T.text }}>{slot.label}</div>
                                                        <div style={{ fontSize: 11, color: T.textDim, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                                            {meta ? meta.original_filename : "Not uploaded"}
                                                        </div>
                                                    </div>
                                                    {meta && (
                                                        <button
                                                            type="button"
                                                            onClick={() => void openDoc(selected.id, slot.key)}
                                                            style={{ background: "none", border: `1px solid ${T.goldBorder}`, color: T.goldHi, padding: "4px 8px", cursor: "pointer", fontFamily: T.mono, fontSize: 9, textTransform: "uppercase", display: "inline-flex", alignItems: "center", gap: 4 }}
                                                        >
                                                            <Eye size={11} /> View
                                                        </button>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>

                                    {(docLoading || previewUrl) && (
                                        <div style={{ marginTop: 12, background: T.bg, border: `1px solid ${T.goldBorder}`, padding: 12 }}>
                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                                                <span style={{ fontFamily: T.mono, fontSize: 10, color: T.goldHi, textTransform: "uppercase" }}>
                                                    Document Viewer · {previewSlot}
                                                </span>
                                                <div style={{ display: "flex", gap: 10 }}>
                                                    {previewUrl && (
                                                        <a href={previewUrl} target="_blank" rel="noopener noreferrer" style={{ fontFamily: T.mono, fontSize: 10, color: T.goldHi, textTransform: "uppercase" }}>
                                                            Open Tab
                                                        </a>
                                                    )}
                                                    <button onClick={clearPreview} style={{ background: "none", border: "none", color: T.textSec, cursor: "pointer", fontFamily: T.mono, fontSize: 10, textTransform: "uppercase" }}>
                                                        Close
                                                    </button>
                                                </div>
                                            </div>
                                            {docLoading && (
                                                <div style={{ padding: 24, fontFamily: T.mono, fontSize: 11, color: T.textDim }}>Decrypting Vault document...</div>
                                            )}
                                            {previewUrl && previewMime.startsWith("image/") && (
                                                <img src={previewUrl} alt="KYB preview" style={{ maxWidth: "100%", maxHeight: 420, objectFit: "contain", display: "block", margin: "0 auto" }} />
                                            )}
                                            {previewUrl && previewMime === "application/pdf" && (
                                                <iframe src={previewUrl} title="KYB PDF preview" style={{ width: "100%", height: 420, border: "none", background: "#fff" }} />
                                            )}
                                        </div>
                                    )}
                                </div>

                                {/* Decision Controls */}
                                <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 16, display: "flex", flexDirection: "column", gap: 10 }}>
                                    <label style={{ fontFamily: T.mono, fontSize: 10, color: T.textDim, textTransform: "uppercase" }}>
                                        Rejection / Suspension Reason (required when rejecting)
                                    </label>
                                    <textarea
                                        rows={2}
                                        value={reasonText}
                                        onChange={(e) => setReasonText(e.target.value)}
                                        placeholder="Specify missing/invalid document or compliance reason..."
                                        style={{ width: "100%", background: T.bg, border: `1px solid ${T.borderMid}`, color: T.text, padding: 10, fontSize: 12, boxSizing: "border-box" }}
                                    />
                                    <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 4 }}>
                                        {selected.status !== "verified" && selected.status !== "suspended" && (
                                            <button
                                                type="button"
                                                disabled={busy}
                                                onClick={() => void handleReview("approve")}
                                                style={{
                                                    display: "inline-flex", alignItems: "center", gap: 6,
                                                    background: T.gold, color: "#0B0908", border: `1px solid ${T.goldHi}`,
                                                    padding: "9px 16px", cursor: "pointer",
                                                    fontFamily: T.mono, fontSize: 10, textTransform: "uppercase", letterSpacing: "0.1em",
                                                }}
                                            >
                                                <ShieldCheck size={13} /> Approve &amp; Grant Verified Badge
                                            </button>
                                        )}
                                        {selected.status !== "rejected" && selected.status !== "suspended" && (
                                            <button
                                                type="button"
                                                disabled={busy}
                                                onClick={() => void handleReview("reject")}
                                                style={{
                                                    display: "inline-flex", alignItems: "center", gap: 6,
                                                    background: "transparent", color: T.goldHi, border: `1px solid ${T.goldBorder}`,
                                                    padding: "9px 16px", cursor: "pointer",
                                                    fontFamily: T.mono, fontSize: 10, textTransform: "uppercase", letterSpacing: "0.1em",
                                                }}
                                            >
                                                <X size={13} /> Reject
                                            </button>
                                        )}
                                        {selected.status !== "suspended" ? (
                                            <button
                                                type="button"
                                                disabled={busy}
                                                onClick={() => void handleReview("suspend")}
                                                style={{
                                                    display: "inline-flex", alignItems: "center", gap: 6,
                                                    background: "transparent", color: T.textSec, border: `1px solid ${T.borderMid}`,
                                                    padding: "9px 16px", cursor: "pointer",
                                                    fontFamily: T.mono, fontSize: 10, textTransform: "uppercase", letterSpacing: "0.1em",
                                                }}
                                            >
                                                Suspend
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                disabled={busy}
                                                onClick={() => void handleReview("reinstate")}
                                                style={{
                                                    display: "inline-flex", alignItems: "center", gap: 6,
                                                    background: T.gold, color: "#0B0908", border: `1px solid ${T.goldHi}`,
                                                    padding: "9px 16px", cursor: "pointer",
                                                    fontFamily: T.mono, fontSize: 10, textTransform: "uppercase", letterSpacing: "0.1em",
                                                }}
                                            >
                                                <Check size={13} /> Reinstate Vendor
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </AdminLayout>
    );
}
