"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { toast } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/api";
import {
    VT,
    VENDOR_FONT,
    VENDOR_STATUS_META,
    VendorPortfolioItem,
    VendorProfileData,
    VendorReviewItem,
    VendorServiceItem,
    inputStyle,
    monoLabelStyle,
    primaryBtnStyle,
    secondaryBtnStyle,
    serifHeadingStyle,
} from "@/components/vendors/vendorTheme";
import { AlertTriangle, ArrowLeft, Check, FileUp, Plus, Send, ShieldCheck, Star, Trash2, X } from "lucide-react";

type QuoteTab = "new" | "quoted" | "accepted" | "expired";
type DashView = "requests" | "edit" | "reviews";

export default function VendorDashboardPage() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [vendor, setVendor] = useState<VendorProfileData | null>(null);
    const [categoriesCatalog, setCategoriesCatalog] = useState<string[]>([]);
    const [view, setView] = useState<DashView>("requests");
    const [quoteTab, setQuoteTab] = useState<QuoteTab>("new");
    const [saving, setSaving] = useState(false);

    // Incoming requests & quote submission
    const [incomingRequests, setIncomingRequests] = useState<any[]>([]);
    const [reqCounts, setReqCounts] = useState<Record<QuoteTab, number>>({ new: 0, quoted: 0, accepted: 0, expired: 0 });
    const [activeRequest, setActiveRequest] = useState<any | null>(null);
    const [declineReason, setDeclineReason] = useState("");
    const [declining, setDeclining] = useState(false);

    // Quote form state
    const [lineItems, setLineItems] = useState<Array<{ title: string; amount: string }>>([{ title: "", amount: "" }]);
    const [totalPrice, setTotalPrice] = useState("");
    const [taxIncluded, setTaxIncluded] = useState(false);
    const [inclusionsText, setInclusionsText] = useState("");
    const [exclusionsText, setExclusionsText] = useState("");
    const [deliveryDays, setDeliveryDays] = useState("7");
    const [paymentTerms, setPaymentTerms] = useState("50% upfront, 50% on delivery");
    const [validUntil, setValidUntil] = useState("");
    const [quoteNotes, setQuoteNotes] = useState("");
    const [quotePdf, setQuotePdf] = useState<File | null>(null);
    const [submittingQuote, setSubmittingQuote] = useState(false);

    // Reviews
    const [reviews, setReviews] = useState<VendorReviewItem[]>([]);

    // Editable profile state
    const [businessName, setBusinessName] = useState("");
    const [description, setDescription] = useState("");
    const [city, setCity] = useState("");
    const [stateName, setStateName] = useState("");
    const [servesRemote, setServesRemote] = useState(true);
    const [website, setWebsite] = useState("");
    const [contactEmail, setContactEmail] = useState("");
    const [contactPhone, setContactPhone] = useState("");
    const [categories, setCategories] = useState<string[]>([]);
    const [services, setServices] = useState<VendorServiceItem[]>([]);
    const [portfolio, setPortfolio] = useState<VendorPortfolioItem[]>([]);

    const loadRequestsForTab = async (tabVal: QuoteTab = quoteTab) => {
        try {
            const res = await apiFetch(`/vendors/me/requests?tab=${tabVal}`);
            setIncomingRequests(res?.requests || []);
            if (res?.counts) setReqCounts(res.counts);
        } catch {
            // handled on parent load
        }
    };

    const loadDashboard = async () => {
        setLoading(true);
        setError(null);
        try {
            const [meRes, catRes, reqRes, revRes] = await Promise.all([
                apiFetch("/vendors/me"),
                apiFetch("/vendors/categories"),
                apiFetch(`/vendors/me/requests?tab=${quoteTab}`).catch(() => ({ requests: [], counts: { new: 0, quoted: 0, accepted: 0, expired: 0 } })),
                apiFetch("/vendors/me/reviews").catch(() => ({ reviews: [] })),
            ]);
            setCategoriesCatalog(catRes?.categories || []);
            setIncomingRequests(reqRes?.requests || []);
            if (reqRes?.counts) setReqCounts(reqRes.counts);
            setReviews(revRes?.reviews || []);

            const v: VendorProfileData | null = meRes?.vendor || null;
            setVendor(v);
            if (v) {
                setBusinessName(v.business_name || "");
                setDescription(v.description || "");
                setCity(v.city || "");
                setStateName(v.state || "");
                setServesRemote(Boolean(v.serves_remote));
                setWebsite(v.website || "");
                setContactEmail(v.contact_email || "");
                setContactPhone(v.contact_phone || "");
                setCategories(v.categories || []);
                setServices(v.services || []);
                setPortfolio(v.portfolio || []);
            }
        } catch (err: any) {
            setError(err?.message || "Unable to load vendor dashboard.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void loadDashboard();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (!loading && vendor) {
            void loadRequestsForTab(quoteTab);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [quoteTab]);

    const openRequestDetail = async (targetId: string) => {
        try {
            const res = await apiFetch(`/vendors/me/requests/${targetId}`);
            setActiveRequest(res?.request || null);
            setLineItems([{ title: "", amount: "" }]);
            setTotalPrice("");
            setTaxIncluded(false);
            setInclusionsText("");
            setExclusionsText("");
            setDeliveryDays("7");
            setPaymentTerms("50% upfront, 50% on delivery");
            setValidUntil("");
            setQuoteNotes("");
            setQuotePdf(null);
            setDeclineReason("");
            await loadRequestsForTab(quoteTab);
        } catch (err: any) {
            toast("error", "Load Failed", err?.message || "Could not open request.");
        }
    };

    const handleSubmitQuote = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!activeRequest) return;
        if (!totalPrice || Number(totalPrice) <= 0) {
            toast("error", "Invalid Price", "Enter a valid total quote price.");
            return;
        }
        setSubmittingQuote(true);
        try {
            const fd = new FormData();
            const itemsPayload = lineItems
                .filter((x) => x.title.trim())
                .map((x) => ({ title: x.title.trim(), amount: Number(x.amount || 0) }));
            fd.append("line_items", JSON.stringify(itemsPayload));
            fd.append("total_price", String(Number(totalPrice)));
            fd.append("currency", activeRequest.currency || "INR");
            fd.append("tax_included", String(taxIncluded));
            fd.append("inclusions", JSON.stringify(inclusionsText.split("\n").map((s) => s.trim()).filter(Boolean)));
            fd.append("exclusions", JSON.stringify(exclusionsText.split("\n").map((s) => s.trim()).filter(Boolean)));
            fd.append("delivery_days", String(Number(deliveryDays) || 7));
            fd.append("payment_terms", paymentTerms.trim());
            fd.append("valid_until", validUntil.trim());
            if (quoteNotes.trim()) fd.append("notes", quoteNotes.trim());
            if (quotePdf) fd.append("pdf_file", quotePdf);

            await apiFetch(`/vendors/me/requests/${activeRequest.target_id}/quote`, {
                method: "POST",
                body: fd,
            });
            toast("success", "Quote Submitted", "Your structured quotation has been sent to the buyer.");
            setActiveRequest(null);
            await loadRequestsForTab(quoteTab);
        } catch (err: any) {
            toast("error", "Submit Failed", err?.message || "Could not submit quote.");
        } finally {
            setSubmittingQuote(false);
        }
    };

    const handleDeclineRequest = async () => {
        if (!activeRequest) return;
        setDeclining(true);
        try {
            await apiFetch(`/vendors/me/requests/${activeRequest.target_id}/decline`, {
                method: "POST",
                body: JSON.stringify({ reason: declineReason.trim() || undefined }),
            });
            toast("info", "Request Declined", "The buyer request was declined.");
            setActiveRequest(null);
            await loadRequestsForTab(quoteTab);
        } catch (err: any) {
            toast("error", "Decline Failed", err?.message || "Could not decline request.");
        } finally {
            setDeclining(false);
        }
    };

    const handleSaveEdits = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            const res = await apiFetch("/vendors/me/draft", {
                method: "POST",
                body: JSON.stringify({
                    business_name: businessName,
                    description,
                    city,
                    state: stateName,
                    serves_remote: servesRemote,
                    website,
                    contact_email: contactEmail,
                    contact_phone: contactPhone,
                    categories,
                    services: services.filter((s) => s.title.trim()),
                    portfolio: portfolio.filter((p) => p.title.trim()),
                }),
            });
            setVendor(res.vendor);
            toast("success", "Profile Updated", "Your vendor details, services, and portfolio were saved.");
        } catch (err: any) {
            toast("error", "Update Failed", err?.message || "Could not save profile updates.");
        } finally {
            setSaving(false);
        }
    };

    const statusMeta = vendor ? (VENDOR_STATUS_META[vendor.status] || VENDOR_STATUS_META.pending) : VENDOR_STATUS_META.pending;

    return (
        <DashboardLayout>
            <div style={{ background: VT.bg, minHeight: "100%", color: VT.text, padding: "28px 24px 96px" }}>
                <div style={{ maxWidth: 1180, margin: "0 auto" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, borderBottom: `1px solid ${VT.borderMid}`, paddingBottom: 18, marginBottom: 24 }}>
                        <Link href="/vendors" style={{ ...secondaryBtnStyle, textDecoration: "none", padding: "7px 12px" }}>
                            <ArrowLeft size={12} /> Marketplace Search
                        </Link>
                        <Link href="/vendors/register" style={{ ...secondaryBtnStyle, textDecoration: "none", padding: "7px 12px" }}>
                            Onboarding &amp; KYB
                        </Link>
                    </div>

                    {loading && (
                        <div style={{ background: VT.surface, border: `1px solid ${VT.border}`, borderRadius: 14, padding: 28, ...monoLabelStyle }}>
                            Loading vendor dashboard...
                        </div>
                    )}

                    {!loading && error && (
                        <div style={{ background: VT.surface, border: `1px solid ${VT.goldBorder}`, borderRadius: 14, padding: 24, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                            <span style={{ fontSize: 13, color: VT.textSec }}>{error}</span>
                            <button onClick={loadDashboard} style={secondaryBtnStyle}>Retry</button>
                        </div>
                    )}

                    {!loading && !error && !vendor && (
                        <div style={{ background: VT.surface, border: `1px solid ${VT.borderMid}`, borderRadius: 14, padding: 36, textAlign: "center" }}>
                            <div style={monoLabelStyle}>No Vendor Profile Found</div>
                            <h1 style={{ ...serifHeadingStyle, fontSize: 26, margin: "10px 0" }}>Register Your Service Practice</h1>
                            <p style={{ fontSize: 13, color: VT.textSec, maxWidth: 520, margin: "0 auto 20px" }}>
                                Complete business details, service offerings, and KYB verification to start receiving quote requests from startups.
                            </p>
                            <Link href="/vendors/register" style={{ ...primaryBtnStyle, textDecoration: "none" }}>
                                Start Vendor Registration
                            </Link>
                        </div>
                    )}

                    {!loading && !error && vendor && (
                        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
                            {/* Verification Status Banner */}
                            <div style={{ background: statusMeta.bg, border: `1px solid ${statusMeta.border}`, borderRadius: 14, padding: 20, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 16 }}>
                                <div>
                                    <div style={{ display: "flex", alignItems: "center", gap: 8, ...monoLabelStyle, color: statusMeta.text }}>
                                        {vendor.verified_badge ? <ShieldCheck size={14} /> : <AlertTriangle size={14} />}
                                        {statusMeta.label}
                                    </div>
                                    <h1 style={{ ...serifHeadingStyle, fontSize: 26, margin: "8px 0 4px" }}>
                                        {vendor.business_name || "Untitled Vendor"}
                                    </h1>
                                    <p style={{ fontSize: 13, color: VT.textSec, margin: 0 }}>
                                        {vendor.status === "verified" && "Your profile is live and visible to buyers across FounderHQ."}
                                        {vendor.status === "under_review" && "Your KYB documents are in the FounderHQ Admin review queue."}
                                        {vendor.status === "pending" && `Draft saved at Step ${vendor.current_step} of 5. Complete KYB and submit for verification.`}
                                        {vendor.status === "rejected" && (vendor.rejection_reason || "Your submission requires edits before approval.")}
                                        {vendor.status === "suspended" && (vendor.rejection_reason || "Profile suspended by platform governance.")}
                                    </p>
                                </div>
                                {(vendor.status === "pending" || vendor.status === "rejected") && (
                                    <Link href="/vendors/register" style={{ ...primaryBtnStyle, textDecoration: "none" }}>
                                        {vendor.status === "rejected" ? "Fix & Resubmit" : "Complete Registration"}
                                    </Link>
                                )}
                            </div>

                            {/* Dashboard Section Tabs */}
                            <div style={{ display: "flex", borderBottom: `1px solid ${VT.borderMid}`, gap: 4, flexWrap: "wrap" }}>
                                {(
                                    [
                                        { id: "requests", label: `Incoming Quote Requests (${reqCounts.new})` },
                                        { id: "edit", label: "Edit Profile, Services & Portfolio" },
                                        { id: "reviews", label: `Reviews Received (${reviews.length})` },
                                    ] as const
                                ).map((tab) => {
                                    const active = view === tab.id;
                                    return (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            onClick={() => setView(tab.id)}
                                            style={{
                                                padding: "11px 18px",
                                                background: active ? VT.surface : "transparent",
                                                border: `1px solid ${active ? VT.borderMid : "transparent"}`, borderRadius: 12,
                                                borderBottom: active ? `2px solid ${VT.goldHi}` : "2px solid transparent",
                                                color: active ? VT.goldHi : VT.textSec,
                                                fontFamily: VENDOR_FONT.mono,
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

                            {view === "requests" && (
                                <div style={{ background: VT.surface, border: `1px solid ${VT.borderMid}`, borderRadius: 14, padding: 24 }}>
                                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 20 }}>
                                        {(["new", "quoted", "accepted", "expired"] as const).map((t) => {
                                            const active = quoteTab === t;
                                            return (
                                                <button
                                                    key={t}
                                                    type="button"
                                                    onClick={() => { setActiveRequest(null); setQuoteTab(t); }}
                                                    style={{
                                                        padding: "7px 14px",
                                                        border: `1px solid ${active ? VT.goldHi : VT.borderMid}`, borderRadius: 12,
                                                        background: active ? VT.goldMuted : VT.bg,
                                                        color: active ? VT.goldHi : VT.textSec,
                                                        fontFamily: VENDOR_FONT.mono,
                                                        fontSize: 10,
                                                        letterSpacing: "0.1em",
                                                        textTransform: "uppercase",
                                                        cursor: "pointer",
                                                    }}
                                                >
                                                    {t} ({reqCounts[t] ?? 0})
                                                </button>
                                            );
                                        })}
                                    </div>

                                    {incomingRequests.length === 0 ? (
                                        <div style={{ background: VT.bg, border: `1px solid ${VT.border}`, borderRadius: 14, padding: 32, textAlign: "center" }}>
                                            <div style={monoLabelStyle}>No {quoteTab} quote requests</div>
                                            <p style={{ fontSize: 13, color: VT.textSec, margin: "8px 0 0" }}>
                                                {vendor.status === "verified"
                                                    ? "When buyers send RFQs to your firm, they will appear here."
                                                    : "Complete KYB verification to receive buyer quote requests."}
                                            </p>
                                        </div>
                                    ) : (
                                        <div style={{ display: "grid", gridTemplateColumns: activeRequest ? "1fr 1.3fr" : "1fr", gap: 18, alignItems: "start" }}>
                                            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                                                {incomingRequests.map((r) => {
                                                    const isSel = activeRequest?.target_id === r.target_id;
                                                    return (
                                                        <div
                                                            key={r.target_id}
                                                            onClick={() => void openRequestDetail(r.target_id)}
                                                            style={{
                                                                background: isSel ? VT.goldMuted : VT.bg,
                                                                border: `1px solid ${isSel ? VT.goldHi : VT.borderMid}`, borderRadius: 12,
                                                                padding: 16,
                                                                cursor: "pointer",
                                                            }}
                                                        >
                                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 6 }}>
                                                                <span style={{ ...monoLabelStyle, fontSize: 9, color: VT.goldHi }}>
                                                                    {r.target_status} · From {r.buyer_name}
                                                                </span>
                                                                <span style={{ ...monoLabelStyle, fontSize: 9 }}>
                                                                    {r.budget_min || r.budget_max ? `${r.currency} ${r.budget_min || 0}–${r.budget_max || 0}` : "Open Budget"}
                                                                </span>
                                                            </div>
                                                            <div style={{ fontFamily: VENDOR_FONT.serif, fontSize: 17 }}>{r.title}</div>
                                                            <p style={{ fontSize: 12, color: VT.textSec, margin: "6px 0 0", lineHeight: 1.5 }}>
                                                                {r.requirement_description.slice(0, 120)}{r.requirement_description.length > 120 ? "..." : ""}
                                                            </p>
                                                        </div>
                                                    );
                                                })}
                                            </div>

                                            {activeRequest && (
                                                <div style={{ background: VT.bg, border: `1px solid ${VT.borderMid}`, borderRadius: 14, padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
                                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                                                        <div>
                                                            <div style={{ ...monoLabelStyle, color: VT.goldHi }}>
                                                                RFQ Detail · {activeRequest.target_status}
                                                            </div>
                                                            <h3 style={{ ...serifHeadingStyle, fontSize: 20, margin: "4px 0" }}>{activeRequest.title}</h3>
                                                        </div>
                                                        <button type="button" onClick={() => setActiveRequest(null)} style={{ background: "none", border: `1px solid ${VT.border}`, borderRadius: 8, color: VT.textSec, padding: 5, cursor: "pointer" }}>
                                                            <X size={13} />
                                                        </button>
                                                    </div>

                                                    <p style={{ fontSize: 13, color: VT.textSec, margin: 0, lineHeight: 1.6 }}>
                                                        {activeRequest.requirement_description}
                                                    </p>

                                                    {activeRequest.structured_scope && (
                                                        <div style={{ background: VT.surface, border: `1px solid ${VT.border}`, borderRadius: 12, padding: 12, fontSize: 12, color: VT.textSec }}>
                                                            <div style={{ ...monoLabelStyle, color: VT.gold, marginBottom: 6 }}>Structured Scope</div>
                                                            {(activeRequest.structured_scope.items || []).length > 0 && (
                                                                <div>Items: {(activeRequest.structured_scope.items || []).join("; ")}</div>
                                                            )}
                                                            {(activeRequest.structured_scope.deliverables || []).length > 0 && (
                                                                <div style={{ marginTop: 4 }}>Deliverables: {(activeRequest.structured_scope.deliverables || []).join("; ")}</div>
                                                            )}
                                                        </div>
                                                    )}

                                                    {activeRequest.quote ? (
                                                        <div style={{ background: VT.surface, border: `1px solid ${VT.goldBorder}`, borderRadius: 12, padding: 16 }}>
                                                            <div style={{ ...monoLabelStyle, color: VT.goldHi }}>
                                                                Submitted Quote · {activeRequest.quote.status.toUpperCase()}
                                                            </div>
                                                            <div style={{ fontFamily: VENDOR_FONT.mono, fontSize: 16, marginTop: 8 }}>
                                                                {activeRequest.quote.currency} {Number(activeRequest.quote.total_price).toLocaleString("en-IN")} · {activeRequest.quote.delivery_days} days
                                                            </div>
                                                            <div style={{ fontSize: 12, color: VT.textSec, marginTop: 6 }}>
                                                                Payment terms: {activeRequest.quote.payment_terms} · Tax included: {activeRequest.quote.tax_included ? "Yes" : "No"}
                                                            </div>
                                                        </div>
                                                    ) : activeRequest.target_status === "sent" || activeRequest.target_status === "viewed" ? (
                                                        <form onSubmit={handleSubmitQuote} style={{ display: "flex", flexDirection: "column", gap: 12, borderTop: `1px solid ${VT.border}`, paddingTop: 14 }}>
                                                            <div style={monoLabelStyle}>Submit Quote</div>

                                                            <div>
                                                                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                                                                    <span style={{ ...monoLabelStyle, fontSize: 9 }}>Line Items</span>
                                                                    <button type="button" onClick={() => setLineItems((p) => [...p, { title: "", amount: "" }])} style={{ ...secondaryBtnStyle, padding: "4px 8px", fontSize: 9 }}>
                                                                        <Plus size={10} /> Add Item
                                                                    </button>
                                                                </div>
                                                                {lineItems.map((li, idx) => (
                                                                    <div key={idx} style={{ display: "grid", gridTemplateColumns: "2fr 1fr auto", gap: 8, marginBottom: 6 }}>
                                                                        <input style={inputStyle} value={li.title} onChange={(e) => setLineItems((p) => p.map((x, i) => i === idx ? { ...x, title: e.target.value } : x))} placeholder="Item / milestone" />
                                                                        <input type="number" min={0} style={inputStyle} value={li.amount} onChange={(e) => setLineItems((p) => p.map((x, i) => i === idx ? { ...x, amount: e.target.value } : x))} placeholder="INR" />
                                                                        {lineItems.length > 1 && (
                                                                            <button type="button" onClick={() => setLineItems((p) => p.filter((_, i) => i !== idx))} style={{ background: "none", border: "none", color: VT.textDim, cursor: "pointer" }}>
                                                                                <Trash2 size={13} />
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                ))}
                                                            </div>

                                                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                                                                <div>
                                                                    <label style={{ ...monoLabelStyle, fontSize: 9, display: "block", marginBottom: 4 }}>Total Price *</label>
                                                                    <input type="number" min={1} style={inputStyle} value={totalPrice} onChange={(e) => setTotalPrice(e.target.value)} />
                                                                </div>
                                                                <div>
                                                                    <label style={{ ...monoLabelStyle, fontSize: 9, display: "block", marginBottom: 4 }}>Delivery (Days) *</label>
                                                                    <input type="number" min={1} style={inputStyle} value={deliveryDays} onChange={(e) => setDeliveryDays(e.target.value)} />
                                                                </div>
                                                                <div>
                                                                    <label style={{ ...monoLabelStyle, fontSize: 9, display: "block", marginBottom: 4 }}>Valid Until</label>
                                                                    <input type="date" style={inputStyle} value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
                                                                </div>
                                                            </div>

                                                            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                                                                <input type="checkbox" checked={taxIncluded} onChange={(e) => setTaxIncluded(e.target.checked)} />
                                                                Tax included (GST inclusive)
                                                            </label>

                                                            <div>
                                                                <label style={{ ...monoLabelStyle, fontSize: 9, display: "block", marginBottom: 4 }}>Payment Terms</label>
                                                                <input style={inputStyle} value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} />
                                                            </div>

                                                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                                                                <div>
                                                                    <label style={{ ...monoLabelStyle, fontSize: 9, display: "block", marginBottom: 4 }}>Inclusions (1/line)</label>
                                                                    <textarea rows={2} style={inputStyle} value={inclusionsText} onChange={(e) => setInclusionsText(e.target.value)} />
                                                                </div>
                                                                <div>
                                                                    <label style={{ ...monoLabelStyle, fontSize: 9, display: "block", marginBottom: 4 }}>Exclusions (1/line)</label>
                                                                    <textarea rows={2} style={inputStyle} value={exclusionsText} onChange={(e) => setExclusionsText(e.target.value)} />
                                                                </div>
                                                            </div>

                                                            <div>
                                                                <label style={{ ...monoLabelStyle, fontSize: 9, display: "block", marginBottom: 4 }}>Notes</label>
                                                                <textarea rows={2} style={inputStyle} value={quoteNotes} onChange={(e) => setQuoteNotes(e.target.value)} />
                                                            </div>

                                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                                                                <label style={{ ...secondaryBtnStyle, padding: "7px 10px", fontSize: 10 }}>
                                                                    <FileUp size={12} /> {quotePdf ? quotePdf.name : "Optional PDF"}
                                                                    <input type="file" accept="application/pdf" style={{ display: "none" }} onChange={(e) => setQuotePdf(e.target.files?.[0] || null)} />
                                                                </label>
                                                                <button type="submit" disabled={submittingQuote} style={primaryBtnStyle}>
                                                                    <Send size={12} /> {submittingQuote ? "Sending..." : "Send Quote"}
                                                                </button>
                                                            </div>

                                                            <div style={{ borderTop: `1px solid ${VT.border}`, paddingTop: 12, display: "flex", gap: 8, alignItems: "center" }}>
                                                                <input style={inputStyle} value={declineReason} onChange={(e) => setDeclineReason(e.target.value)} placeholder="Optional decline reason..." />
                                                                <button type="button" disabled={declining} onClick={() => void handleDeclineRequest()} style={{ ...secondaryBtnStyle, flexShrink: 0 }}>
                                                                    {declining ? "Declining..." : "Decline"}
                                                                </button>
                                                            </div>
                                                        </form>
                                                    ) : (
                                                        <div style={{ ...monoLabelStyle, padding: 12, border: `1px solid ${VT.border}`, borderRadius: 12 }}>
                                                            Status: {activeRequest.target_status} {activeRequest.decline_reason ? `— ${activeRequest.decline_reason}` : ""}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}

                            {view === "edit" && (
                                <form onSubmit={handleSaveEdits} style={{ background: VT.surface, border: `1px solid ${VT.borderMid}`, borderRadius: 14, padding: 24, display: "flex", flexDirection: "column", gap: 20 }}>
                                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
                                        <div>
                                            <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Business Name</label>
                                            <input style={inputStyle} value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
                                        </div>
                                        <div>
                                            <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Website</label>
                                            <input style={inputStyle} value={website} onChange={(e) => setWebsite(e.target.value)} />
                                        </div>
                                        <div>
                                            <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>City</label>
                                            <input style={inputStyle} value={city} onChange={(e) => setCity(e.target.value)} />
                                        </div>
                                        <div>
                                            <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>State</label>
                                            <input style={inputStyle} value={stateName} onChange={(e) => setStateName(e.target.value)} />
                                        </div>
                                        <div>
                                            <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Contact Email</label>
                                            <input style={inputStyle} value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
                                        </div>
                                        <div>
                                            <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Contact Phone</label>
                                            <input style={inputStyle} value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
                                        </div>
                                    </div>

                                    <div>
                                        <label style={{ ...monoLabelStyle, display: "block", marginBottom: 4 }}>Description</label>
                                        <textarea rows={3} style={inputStyle} value={description} onChange={(e) => setDescription(e.target.value)} />
                                    </div>

                                    <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: VT.text }}>
                                        <input type="checkbox" checked={servesRemote} onChange={(e) => setServesRemote(e.target.checked)} />
                                        Serves remotely
                                    </label>

                                    <div>
                                        <label style={{ ...monoLabelStyle, display: "block", marginBottom: 8 }}>Categories</label>
                                        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                                            {categoriesCatalog.map((c) => {
                                                const active = categories.includes(c);
                                                return (
                                                    <button
                                                        key={c}
                                                        type="button"
                                                        onClick={() => setCategories((prev) => active ? prev.filter((x) => x !== c) : [...prev, c])}
                                                        style={{
                                                            padding: "6px 10px",
                                                            border: `1px solid ${active ? VT.goldHi : VT.borderMid}`, borderRadius: 12,
                                                            background: active ? VT.goldMuted : VT.bg,
                                                            color: active ? VT.goldHi : VT.textSec,
                                                            fontFamily: VENDOR_FONT.mono,
                                                            fontSize: 10,
                                                            textTransform: "uppercase",
                                                            cursor: "pointer",
                                                        }}
                                                    >
                                                        {active ? "✓ " : ""}{c}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                            <span style={monoLabelStyle}>Services ({services.length})</span>
                                            <button
                                                type="button"
                                                onClick={() => setServices((p) => [...p, { id: `svc-${Date.now()}`, title: "", description: "", price_min: 10000, price_max: 25000, currency: "INR", delivery_days_min: 3, delivery_days_max: 7, unit: "project" }])}
                                                style={secondaryBtnStyle}
                                            >
                                                <Plus size={12} /> Add Service
                                            </button>
                                        </div>
                                        {services.map((svc, idx) => (
                                            <div key={svc.id} style={{ background: VT.bg, border: `1px solid ${VT.border}`, borderRadius: 12, padding: 14, display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr auto", gap: 10, alignItems: "center" }}>
                                                <input style={inputStyle} value={svc.title} onChange={(e) => setServices((p) => p.map((x, i) => i === idx ? { ...x, title: e.target.value } : x))} placeholder="Service title" />
                                                <input type="number" style={inputStyle} value={svc.price_min} onChange={(e) => setServices((p) => p.map((x, i) => i === idx ? { ...x, price_min: Number(e.target.value) } : x))} placeholder="Min INR" />
                                                <input type="number" style={inputStyle} value={svc.price_max} onChange={(e) => setServices((p) => p.map((x, i) => i === idx ? { ...x, price_max: Number(e.target.value) } : x))} placeholder="Max INR" />
                                                <input type="number" style={inputStyle} value={svc.delivery_days_min} onChange={(e) => setServices((p) => p.map((x, i) => i === idx ? { ...x, delivery_days_min: Number(e.target.value) } : x))} placeholder="Days" />
                                                <button type="button" onClick={() => setServices((p) => p.filter((_, i) => i !== idx))} style={{ background: "none", border: "none", color: VT.textDim, cursor: "pointer" }}>
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        ))}
                                    </div>

                                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                            <span style={monoLabelStyle}>Portfolio ({portfolio.length})</span>
                                            <button
                                                type="button"
                                                onClick={() => setPortfolio((p) => [...p, { id: `pf-${Date.now()}`, title: "", description: "", client_name: "", external_url: "" }])}
                                                style={secondaryBtnStyle}
                                            >
                                                <Plus size={12} /> Add Case Study
                                            </button>
                                        </div>
                                        {portfolio.map((pf, idx) => (
                                            <div key={pf.id} style={{ background: VT.bg, border: `1px solid ${VT.border}`, borderRadius: 12, padding: 14, display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: 10, alignItems: "center" }}>
                                                <input style={inputStyle} value={pf.title} onChange={(e) => setPortfolio((p) => p.map((x, i) => i === idx ? { ...x, title: e.target.value } : x))} placeholder="Project title" />
                                                <input style={inputStyle} value={pf.client_name} onChange={(e) => setPortfolio((p) => p.map((x, i) => i === idx ? { ...x, client_name: e.target.value } : x))} placeholder="Client name" />
                                                <input style={inputStyle} value={pf.external_url || ""} onChange={(e) => setPortfolio((p) => p.map((x, i) => i === idx ? { ...x, external_url: e.target.value } : x))} placeholder="https://..." />
                                                <button type="button" onClick={() => setPortfolio((p) => p.filter((_, i) => i !== idx))} style={{ background: "none", border: "none", color: VT.textDim, cursor: "pointer" }}>
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        ))}
                                    </div>

                                    <div style={{ display: "flex", justifyContent: "flex-end" }}>
                                        <button type="submit" disabled={saving || vendor.status === "suspended"} style={primaryBtnStyle}>
                                            <Check size={13} /> {saving ? "Saving..." : "Save Profile Changes"}
                                        </button>
                                    </div>
                                </form>
                            )}

                            {view === "reviews" && (
                                <div style={{ background: VT.surface, border: `1px solid ${VT.borderMid}`, borderRadius: 14, padding: 24 }}>
                                    {reviews.length === 0 ? (
                                        <div style={{ textAlign: "center", padding: 24 }}>
                                            <Star size={18} color={VT.gold} style={{ margin: "0 auto 10px" }} />
                                            <div style={monoLabelStyle}>No buyer reviews yet</div>
                                            <p style={{ fontSize: 13, color: VT.textSec, margin: "8px 0 0" }}>
                                                Reviews left by buyers on your accepted quotes will appear here.
                                            </p>
                                        </div>
                                    ) : (
                                        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                                            {reviews.map((rev) => (
                                                <div key={rev.id} style={{ background: VT.bg, border: `1px solid ${VT.border}`, borderRadius: 12, padding: 16 }}>
                                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                                                        <span style={{ fontFamily: VENDOR_FONT.serif, fontSize: 16 }}>{rev.buyer_name}</span>
                                                        <span style={{ ...monoLabelStyle, color: VT.goldHi }}>{"★".repeat(rev.rating)}{"☆".repeat(5 - rev.rating)} ({rev.rating}/5)</span>
                                                    </div>
                                                    <p style={{ fontSize: 13, color: VT.textSec, margin: 0 }}>{rev.review_text}</p>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </DashboardLayout>
    );
}
