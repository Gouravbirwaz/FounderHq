"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { API_URL } from "@/lib/api";
import { toast, ToastProvider } from "@/components/ui/Toast";
import {
    VT,
    VENDOR_FONT,
    inputStyle,
    monoLabelStyle,
    primaryBtnStyle,
    secondaryBtnStyle,
    serifHeadingStyle,
} from "@/components/vendors/vendorTheme";
import { Check, FileUp, Plus, Send, ShieldCheck, Trash2 } from "lucide-react";

interface LineItem {
    title: string;
    amount: string;
}

export default function ExternalVendorQuotePage() {
    const params = useParams();
    const token = String(params?.token || "");

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [invitation, setInvitation] = useState<any>(null);
    const [submitted, setSubmitted] = useState(false);

    // Quote form
    const [vendorName, setVendorName] = useState("");
    const [phone, setPhone] = useState("");
    const [lineItems, setLineItems] = useState<LineItem[]>([{ title: "", amount: "" }]);
    const [totalPrice, setTotalPrice] = useState("");
    const [taxIncluded, setTaxIncluded] = useState(false);
    const [inclusionsText, setInclusionsText] = useState("");
    const [exclusionsText, setExclusionsText] = useState("");
    const [deliveryDays, setDeliveryDays] = useState("7");
    const [paymentTerms, setPaymentTerms] = useState("50% on kickoff, 50% on delivery");
    const [validUntil, setValidUntil] = useState("");
    const [notes, setNotes] = useState("");
    const [pdfFile, setPdfFile] = useState<File | null>(null);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        const load = async () => {
            setLoading(true);
            setError(null);
            try {
                const resp = await fetch(`${API_URL}/vendors/external-quote/${encodeURIComponent(token)}`);
                if (!resp.ok) {
                    const err = await resp.json().catch(() => ({ detail: "Invalid invitation link." }));
                    throw new Error(err.detail || "Unable to load invitation.");
                }
                const data = await resp.json();
                setInvitation(data?.invitation);
                if (data?.invitation?.already_quoted) {
                    setSubmitted(true);
                }
            } catch (err: any) {
                setError(err?.message || "Invalid or expired quote link.");
            } finally {
                setLoading(false);
            }
        };
        if (token) void load();
    }, [token]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!vendorName.trim() || !totalPrice || Number(totalPrice) <= 0) {
            toast("error", "Incomplete Quote", "Provide your business name and a valid total price.");
            return;
        }
        setSubmitting(true);
        try {
            const fd = new FormData();
            fd.append("vendor_name", vendorName.trim());
            if (phone.trim()) fd.append("external_phone", phone.trim());
            const itemsPayload = lineItems
                .filter((x) => x.title.trim())
                .map((x) => ({ title: x.title.trim(), amount: Number(x.amount || 0) }));
            fd.append("line_items", JSON.stringify(itemsPayload));
            fd.append("total_price", String(Number(totalPrice)));
            fd.append("currency", invitation?.currency || "INR");
            fd.append("tax_included", String(taxIncluded));
            fd.append("inclusions", JSON.stringify(inclusionsText.split("\n").map((s) => s.trim()).filter(Boolean)));
            fd.append("exclusions", JSON.stringify(exclusionsText.split("\n").map((s) => s.trim()).filter(Boolean)));
            fd.append("delivery_days", String(Number(deliveryDays) || 7));
            fd.append("payment_terms", paymentTerms.trim());
            fd.append("valid_until", validUntil.trim());
            if (notes.trim()) fd.append("notes", notes.trim());
            if (pdfFile) fd.append("pdf_file", pdfFile);

            const resp = await fetch(`${API_URL}/vendors/external-quote/${encodeURIComponent(token)}`, {
                method: "POST",
                body: fd,
            });
            if (!resp.ok) {
                const err = await resp.json().catch(() => ({ detail: "Submission failed" }));
                throw new Error(err.detail || "Unable to submit quote.");
            }
            setSubmitted(true);
            toast("success", "Quote Submitted", "Your quotation has been delivered to the buyer.");
        } catch (err: any) {
            toast("error", "Submit Failed", err?.message || "Could not submit quote.");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div style={{ background: VT.bg, minHeight: "100vh", color: VT.text, padding: "36px 24px 96px", fontFamily: VENDOR_FONT.sans }}>
            <ToastProvider />
            <div style={{ maxWidth: 820, margin: "0 auto" }}>
                <div style={{ borderBottom: `1px solid ${VT.borderMid}`, paddingBottom: 18, marginBottom: 24 }}>
                    <div style={{ ...monoLabelStyle, color: VT.goldHi }}>FounderHQ · Direct Vendor Quote Portal</div>
                    <h1 style={{ ...serifHeadingStyle, fontSize: 30, margin: "8px 0 4px" }}>
                        Submit Quotation
                    </h1>
                    <p style={{ fontSize: 13, color: VT.textSec, margin: 0 }}>
                        No account signup required. Your quote goes straight into the buyer&apos;s side-by-side comparison table.
                    </p>
                </div>

                {loading && (
                    <div style={{ background: VT.surface, border: `1px solid ${VT.border}`, borderRadius: 14, padding: 28, ...monoLabelStyle }}>
                        Loading quote invitation...
                    </div>
                )}

                {!loading && error && (
                    <div style={{ background: VT.surface, border: `1px solid ${VT.goldBorder}`, borderRadius: 14, padding: 24 }}>
                        <div style={{ ...monoLabelStyle, color: VT.goldHi }}>Invitation Unavailable</div>
                        <p style={{ fontSize: 13, color: VT.textSec, margin: "8px 0 0" }}>{error}</p>
                    </div>
                )}

                {!loading && !error && invitation && submitted && (
                    <div style={{ background: VT.surface, border: `1px solid ${VT.goldHi}`, borderRadius: 14, padding: 32 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, ...monoLabelStyle, color: VT.goldHi }}>
                            <Check size={14} /> Quote Delivered to {invitation.buyer_name}
                        </div>
                        <h2 style={{ ...serifHeadingStyle, fontSize: 24, margin: "10px 0 8px" }}>
                            Thank you for quoting on &quot;{invitation.request_title}&quot;
                        </h2>
                        <p style={{ fontSize: 13, color: VT.textSec, lineHeight: 1.65, margin: "0 0 20px" }}>
                            You will be notified by email if the buyer accepts your quote. Want to receive ongoing startup RFQs and earn the Verified on FounderHQ badge?
                        </p>
                        <Link href="/vendors/register" style={{ ...primaryBtnStyle, textDecoration: "none" }}>
                            <ShieldCheck size={13} /> Claim &amp; Verify Your Vendor Profile
                        </Link>
                    </div>
                )}

                {!loading && !error && invitation && !submitted && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
                        {/* Buyer Requirement Summary */}
                        <div style={{ background: VT.surface, border: `1px solid ${VT.borderMid}`, borderRadius: 14, padding: 20 }}>
                            <div style={monoLabelStyle}>Request From {invitation.buyer_name} · Status: {invitation.status}</div>
                            <h2 style={{ ...serifHeadingStyle, fontSize: 22, margin: "6px 0 8px" }}>{invitation.request_title}</h2>
                            <p style={{ fontSize: 13, color: VT.textSec, lineHeight: 1.6, margin: "0 0 12px" }}>
                                {invitation.requirement_description}
                            </p>
                            <div style={{ display: "flex", gap: 18, flexWrap: "wrap", ...monoLabelStyle, fontSize: 10 }}>
                                <span>Budget: {invitation.budget_min || invitation.budget_max ? `${invitation.currency} ${invitation.budget_min || 0} – ${invitation.budget_max || 0}` : "Open"}</span>
                                <span>Deadline: {invitation.deadline_date || "Flexible"}</span>
                                <span>Location: {invitation.location || (invitation.remote_ok ? "Remote OK" : "Unspecified")}</span>
                            </div>
                        </div>

                        {/* Quote Form */}
                        <form onSubmit={handleSubmit} style={{ background: VT.surface, border: `1px solid ${VT.borderMid}`, borderRadius: 14, padding: 24, display: "flex", flexDirection: "column", gap: 16 }}>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                                <div>
                                    <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Your Firm / Business Name *</label>
                                    <input style={inputStyle} value={vendorName} onChange={(e) => setVendorName(e.target.value)} placeholder="e.g. Apex Advisory LLP" />
                                </div>
                                <div>
                                    <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Phone (Revealed only if accepted)</label>
                                    <input style={inputStyle} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98..." />
                                </div>
                            </div>

                            <div>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                                    <span style={monoLabelStyle}>Line Items</span>
                                    <button type="button" onClick={() => setLineItems((p) => [...p, { title: "", amount: "" }])} style={{ ...secondaryBtnStyle, padding: "5px 10px", fontSize: 10 }}>
                                        <Plus size={11} /> Add Line
                                    </button>
                                </div>
                                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                    {lineItems.map((li, idx) => (
                                        <div key={idx} style={{ display: "grid", gridTemplateColumns: "2fr 1fr auto", gap: 8 }}>
                                            <input style={inputStyle} value={li.title} onChange={(e) => setLineItems((p) => p.map((x, i) => i === idx ? { ...x, title: e.target.value } : x))} placeholder="Deliverable / phase" />
                                            <input type="number" min={0} style={inputStyle} value={li.amount} onChange={(e) => setLineItems((p) => p.map((x, i) => i === idx ? { ...x, amount: e.target.value } : x))} placeholder="Amount" />
                                            {lineItems.length > 1 && (
                                                <button type="button" onClick={() => setLineItems((p) => p.filter((_, i) => i !== idx))} style={{ background: "none", border: "none", color: VT.textDim, cursor: "pointer" }}>
                                                    <Trash2 size={14} />
                                                </button>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
                                <div>
                                    <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Total Price ({invitation.currency}) *</label>
                                    <input type="number" min={1} style={inputStyle} value={totalPrice} onChange={(e) => setTotalPrice(e.target.value)} />
                                </div>
                                <div>
                                    <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Delivery Time (Days) *</label>
                                    <input type="number" min={1} style={inputStyle} value={deliveryDays} onChange={(e) => setDeliveryDays(e.target.value)} />
                                </div>
                                <div>
                                    <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Valid Until</label>
                                    <input type="date" style={inputStyle} value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
                                </div>
                            </div>

                            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                                <input type="checkbox" checked={taxIncluded} onChange={(e) => setTaxIncluded(e.target.checked)} />
                                Total price is inclusive of GST / applicable taxes
                            </label>

                            <div>
                                <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Payment Terms *</label>
                                <input style={inputStyle} value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} placeholder="e.g. 50% advance, 50% on delivery" />
                            </div>

                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                <div>
                                    <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Inclusions (one per line)</label>
                                    <textarea rows={3} style={inputStyle} value={inclusionsText} onChange={(e) => setInclusionsText(e.target.value)} placeholder="All MCA filings..." />
                                </div>
                                <div>
                                    <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Exclusions (one per line)</label>
                                    <textarea rows={3} style={inputStyle} value={exclusionsText} onChange={(e) => setExclusionsText(e.target.value)} placeholder="Govt stamp duty..." />
                                </div>
                            </div>

                            <div>
                                <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Notes</label>
                                <textarea rows={2} style={inputStyle} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Any clarifications or assumptions..." />
                            </div>

                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, borderTop: `1px solid ${VT.border}`, paddingTop: 14 }}>
                                <label style={{ ...secondaryBtnStyle, padding: "8px 12px" }}>
                                    <FileUp size={12} /> {pdfFile ? pdfFile.name : "Attach Optional Proposal PDF"}
                                    <input type="file" accept="application/pdf" style={{ display: "none" }} onChange={(e) => setPdfFile(e.target.files?.[0] || null)} />
                                </label>
                                <button type="submit" disabled={submitting} style={primaryBtnStyle}>
                                    <Send size={13} /> {submitting ? "Submitting..." : "Submit Quote"}
                                </button>
                            </div>
                        </form>
                    </div>
                )}
            </div>
        </div>
    );
}
