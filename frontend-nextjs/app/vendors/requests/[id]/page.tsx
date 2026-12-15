"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { toast } from "@/components/ui/Toast";
import { apiFetch, apiFetchBlob } from "@/lib/api";
import {
    AiComparisonSummary,
    QuoteRequestData,
    VT,
    VENDOR_FONT,
    VendorQuoteItem,
    inputStyle,
    monoLabelStyle,
    primaryBtnStyle,
    secondaryBtnStyle,
    serifHeadingStyle,
} from "@/components/vendors/vendorTheme";
import { ArrowLeft, Check, FileText, Lock, Mail, Phone, ShieldCheck, Sparkles, Star } from "lucide-react";

export default function CompareQuotesPage() {
    const params = useParams();
    const requestId = String(params?.id || "");
    const [reqData, setReqData] = useState<QuoteRequestData | null>(null);
    const [isPro, setIsPro] = useState(false);
    const [aiSummary, setAiSummary] = useState<AiComparisonSummary | null>(null);
    const [aiLoading, setAiLoading] = useState(false);
    const [showUpgradeCard, setShowUpgradeCard] = useState(false);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [busyQuoteId, setBusyQuoteId] = useState<string | null>(null);

    // Post-hire review state
    const [rating, setRating] = useState(5);
    const [reviewText, setReviewText] = useState("");
    const [submittingReview, setSubmittingReview] = useState(false);

    const loadComparison = async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await apiFetch(`/vendors/requests/${requestId}/compare`);
            setReqData(res?.request || null);
            setIsPro(Boolean(res?.is_pro));
            setAiSummary(res?.request?.ai_comparison_cache || null);
        } catch (err: any) {
            setError(err?.message || "Unable to load quote comparison.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (requestId) void loadComparison();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [requestId]);

    const handleShortlistQuote = async (quoteId: string) => {
        setBusyQuoteId(quoteId);
        try {
            await apiFetch(`/vendors/quotes/${quoteId}/shortlist`, { method: "POST" });
            await loadComparison();
            toast("success", "Quote Updated", "Quote shortlist status toggled.");
        } catch (err: any) {
            toast("error", "Action Failed", err?.message || "Could not update quote.");
        } finally {
            setBusyQuoteId(null);
        }
    };

    const handleAcceptQuote = async (quote: VendorQuoteItem) => {
        setBusyQuoteId(quote.id);
        try {
            await apiFetch(`/vendors/quotes/${quote.id}/accept`, { method: "POST" });
            await loadComparison();
            toast("success", "Quote Accepted", `${quote.vendor_name} selected. Competing quotes closed and contact details unlocked.`);
        } catch (err: any) {
            toast("error", "Accept Failed", err?.message || "Unable to accept quote.");
        } finally {
            setBusyQuoteId(null);
        }
    };

    const handleRunAiSummary = async () => {
        setAiLoading(true);
        setShowUpgradeCard(false);
        try {
            const res = await apiFetch(`/vendors/requests/${requestId}/ai-summary`, { method: "POST" });
            setAiSummary(res?.ai_summary || null);
            toast("success", "AI Guidance Ready", "Review missing scope, hidden cost, and payment risk flags below.");
        } catch (err: any) {
            const msg = String(err?.message || "");
            if (msg.toLowerCase().includes("pro") || msg.toLowerCase().includes("upgrade")) {
                setShowUpgradeCard(true);
            } else {
                toast("error", "AI Analysis Failed", msg || "Unable to analyze quotes.");
            }
        } finally {
            setAiLoading(false);
        }
    };

    const handleSubmitReview = async (e: React.FormEvent, quoteId: string) => {
        e.preventDefault();
        setSubmittingReview(true);
        try {
            await apiFetch(`/vendors/quotes/${quoteId}/review`, {
                method: "POST",
                body: JSON.stringify({ rating, review_text: reviewText }),
            });
            toast("success", "Review Published", "Thank you for rating this verified vendor.");
            await loadComparison();
        } catch (err: any) {
            toast("error", "Review Failed", err?.message || "Could not submit review.");
        } finally {
            setSubmittingReview(false);
        }
    };

    const openQuotePdf = async (quoteId: string) => {
        try {
            const { url } = await apiFetchBlob(`/vendors/quotes/${quoteId}/pdf`);
            window.open(url, "_blank", "noopener,noreferrer");
        } catch (err: any) {
            toast("error", "PDF Unavailable", err?.message || "Unable to open quote PDF.");
        }
    };

    const quotes = reqData?.quotes || [];
    const acceptedQuote = quotes.find((q) => q.status === "accepted");

    const stickyCell: React.CSSProperties = {
        position: "sticky",
        left: 0,
        zIndex: 2,
        background: VT.surface,
        borderRight: `1px solid ${VT.borderMid}`,
        borderBottom: `1px solid ${VT.border}`,
        padding: "12px 14px",
        minWidth: 165,
        verticalAlign: "top",
        ...monoLabelStyle,
    };

    const valueCell = (highlight: boolean = false): React.CSSProperties => ({
        background: highlight ? VT.goldMuted : VT.bg,
        borderRight: `1px solid ${VT.border}`,
        borderBottom: `1px solid ${VT.border}`,
        padding: "12px 14px",
        minWidth: 230,
        verticalAlign: "top",
        fontSize: 13,
        color: VT.text,
    });

    return (
        <DashboardLayout>
            <div style={{ background: VT.bg, minHeight: "100%", color: VT.text, padding: "28px 24px 96px" }}>
                <div style={{ maxWidth: 1240, margin: "0 auto" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, borderBottom: `1px solid ${VT.borderMid}`, paddingBottom: 16, marginBottom: 24 }}>
                        <Link href="/vendors/requests" style={{ ...secondaryBtnStyle, textDecoration: "none", padding: "7px 12px" }}>
                            <ArrowLeft size={12} /> All Requests
                        </Link>
                        {quotes.length > 0 && (
                            <button type="button" disabled={aiLoading} onClick={() => void handleRunAiSummary()} style={secondaryBtnStyle}>
                                <Sparkles size={12} color={VT.goldHi} />
                                {aiLoading ? "Analyzing Quotes..." : "AI Risk & Scope Summary"}
                                {!isPro && " · PRO"}
                            </button>
                        )}
                    </div>

                    {loading && (
                        <div style={{ background: VT.surface, border: `1px solid ${VT.border}`, borderRadius: 14, padding: 28, ...monoLabelStyle }}>
                            Loading quotes comparison...
                        </div>
                    )}

                    {!loading && error && (
                        <div style={{ background: VT.surface, border: `1px solid ${VT.goldBorder}`, borderRadius: 14, padding: 24, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span style={{ fontSize: 13, color: VT.textSec }}>{error}</span>
                            <button onClick={loadComparison} style={secondaryBtnStyle}>Retry</button>
                        </div>
                    )}

                    {!loading && !error && reqData && (
                        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
                            {/* Request Header */}
                            <div style={{ background: VT.surface, border: `1px solid ${VT.borderMid}`, borderRadius: 14, padding: 22 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
                                    <div>
                                        <div style={monoLabelStyle}>Quote Comparison · Status: {reqData.status}</div>
                                        <h1 style={{ ...serifHeadingStyle, fontSize: 28, margin: "6px 0 8px" }}>{reqData.title}</h1>
                                        <p style={{ fontSize: 13, color: VT.textSec, margin: 0, maxWidth: 780, lineHeight: 1.6 }}>
                                            {reqData.requirement_description}
                                        </p>
                                    </div>
                                    <div style={{ textAlign: "right" }}>
                                        <div style={monoLabelStyle}>Budget Range</div>
                                        <div style={{ fontFamily: VENDOR_FONT.mono, fontSize: 13, color: VT.goldHi, marginTop: 4 }}>
                                            {reqData.budget_min || reqData.budget_max
                                                ? `${reqData.currency} ${(reqData.budget_min || 0).toLocaleString("en-IN")} – ${(reqData.budget_max || 0).toLocaleString("en-IN")}`
                                                : "Open"}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Pro Upgrade Prompt when non-Pro tries AI summary */}
                            {(showUpgradeCard || (!isPro && quotes.length > 0 && !aiSummary)) && (
                                <div style={{ background: VT.surface, border: `1px solid ${showUpgradeCard ? VT.goldHi : VT.borderMid}`, borderRadius: 12, padding: 18, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                        <Lock size={14} color={VT.goldHi} />
                                        <div>
                                            <div style={{ ...monoLabelStyle, color: VT.goldHi }}>AI Quote Risk Analysis — Pro Feature</div>
                                            <div style={{ fontSize: 12, color: VT.textSec, marginTop: 2 }}>
                                                Upgrade to FounderHQ Pro to flag missing scope, hidden taxes/exclusions, and risky upfront payment terms automatically.
                                            </div>
                                        </div>
                                    </div>
                                    <Link href="/billing" style={{ ...primaryBtnStyle, textDecoration: "none", padding: "8px 14px" }}>
                                        Upgrade to Pro
                                    </Link>
                                </div>
                            )}

                            {/* AI Summary Panel */}
                            {aiSummary && (
                                <div style={{ background: VT.surface, border: `1px solid ${VT.goldHi}`, borderRadius: 14, padding: 22, display: "flex", flexDirection: "column", gap: 14 }}>
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                                        <span style={{ ...monoLabelStyle, color: VT.goldHi, display: "inline-flex", alignItems: "center", gap: 6 }}>
                                            <Sparkles size={13} /> {aiSummary.label || "AI Guidance — Advisory Only"}
                                        </span>
                                    </div>
                                    <p style={{ fontSize: 13, color: VT.text, margin: 0, lineHeight: 1.65 }}>{aiSummary.overview}</p>
                                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
                                        {[
                                            { title: "Missing Scope Flags", items: aiSummary.missing_scope_flags },
                                            { title: "Hidden / Extra Cost Flags", items: aiSummary.hidden_cost_flags },
                                            { title: "Risky Payment Terms", items: aiSummary.payment_risk_flags },
                                        ].map((blk) => (
                                            <div key={blk.title} style={{ background: VT.bg, border: `1px solid ${VT.border}`, borderRadius: 12, padding: 14 }}>
                                                <div style={{ ...monoLabelStyle, color: VT.goldHi, marginBottom: 8 }}>{blk.title}</div>
                                                {(!blk.items || blk.items.length === 0) ? (
                                                    <div style={{ fontSize: 12, color: VT.textDim }}>No major issues flagged.</div>
                                                ) : (
                                                    <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12, color: VT.textSec, lineHeight: 1.6 }}>
                                                        {blk.items.map((f, i) => (
                                                            <li key={i}><strong style={{ color: VT.text }}>{f.vendor_name}:</strong> {f.issue}</li>
                                                        ))}
                                                    </ul>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Accepted Contact & Review Section */}
                            {acceptedQuote && (
                                <div style={{ background: VT.goldMuted, border: `1px solid ${VT.goldHi}`, borderRadius: 14, padding: 22, display: "flex", flexDirection: "column", gap: 16 }}>
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                                        <div>
                                            <div style={{ ...monoLabelStyle, color: VT.goldHi }}>Accepted Vendor · Contact Revealed</div>
                                            <h2 style={{ ...serifHeadingStyle, fontSize: 22, margin: "4px 0 0" }}>{acceptedQuote.vendor_name}</h2>
                                        </div>
                                        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", fontSize: 13 }}>
                                            {acceptedQuote.contact_email && (
                                                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                                    <Mail size={13} color={VT.goldHi} /> {acceptedQuote.contact_email}
                                                </span>
                                            )}
                                            {acceptedQuote.contact_phone && (
                                                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                                    <Phone size={13} color={VT.goldHi} /> {acceptedQuote.contact_phone}
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    {acceptedQuote.vendor_id && (
                                        acceptedQuote.review ? (
                                            <div style={{ background: VT.bg, border: `1px solid ${VT.borderMid}`, borderRadius: 12, padding: 14 }}>
                                                <div style={{ ...monoLabelStyle, color: VT.goldHi }}>
                                                    Your Review · {"★".repeat(acceptedQuote.review.rating)}{"☆".repeat(5 - acceptedQuote.review.rating)} ({acceptedQuote.review.rating}/5)
                                                </div>
                                                <p style={{ fontSize: 13, color: VT.textSec, margin: "6px 0 0" }}>{acceptedQuote.review.review_text}</p>
                                            </div>
                                        ) : (
                                            <form onSubmit={(e) => void handleSubmitReview(e, acceptedQuote.id)} style={{ background: VT.bg, border: `1px solid ${VT.borderMid}`, borderRadius: 12, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
                                                <div style={monoLabelStyle}>Rate &amp; Review This Vendor (1–5)</div>
                                                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                                                    {[1, 2, 3, 4, 5].map((n) => (
                                                        <button
                                                            key={n}
                                                            type="button"
                                                            onClick={() => setRating(n)}
                                                            style={{
                                                                padding: "6px 10px",
                                                                border: `1px solid ${rating >= n ? VT.goldHi : VT.border}`, borderRadius: 12,
                                                                background: rating >= n ? VT.goldMuted : VT.surface,
                                                                color: rating >= n ? VT.goldHi : VT.textDim,
                                                                fontFamily: VENDOR_FONT.mono,
                                                                fontSize: 11,
                                                                cursor: "pointer",
                                                            }}
                                                        >
                                                            ★ {n}
                                                        </button>
                                                    ))}
                                                </div>
                                                <textarea
                                                    rows={2}
                                                    style={inputStyle}
                                                    value={reviewText}
                                                    onChange={(e) => setReviewText(e.target.value)}
                                                    placeholder="Share delivery quality, communication, and accuracy against quote..."
                                                />
                                                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                                                    <button type="submit" disabled={submittingReview} style={primaryBtnStyle}>
                                                        {submittingReview ? "Submitting..." : "Submit Review"}
                                                    </button>
                                                </div>
                                            </form>
                                        )
                                    )}
                                </div>
                            )}

                            {/* Comparison Table */}
                            {quotes.length === 0 ? (
                                <div style={{ background: VT.surface, border: `1px solid ${VT.borderMid}`, borderRadius: 14, padding: 36, textAlign: "center" }}>
                                    <div style={monoLabelStyle}>Awaiting Vendor Quotes</div>
                                    <p style={{ fontSize: 13, color: VT.textSec, margin: "8px 0 16px" }}>
                                        Invited vendors have been notified. Quotes will appear side-by-side here as soon as vendors respond.
                                    </p>
                                    <div style={{ display: "flex", justifyContent: "center", gap: 8, flexWrap: "wrap" }}>
                                        {reqData.targets.map((t) => (
                                            <span key={t.id} style={{ ...monoLabelStyle, fontSize: 10, padding: "4px 10px", border: `1px solid ${VT.border}`, borderRadius: 8 }}>
                                                {t.vendor_name}: {t.status}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            ) : (
                                <div style={{ border: `1px solid ${VT.borderMid}`, borderRadius: 12, overflowX: "auto", background: VT.bg }}>
                                    <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 680 }}>
                                        <thead>
                                            <tr>
                                                <th style={{ ...stickyCell, textAlign: "left" }}>Criteria</th>
                                                {quotes.map((q) => (
                                                    <th key={q.id} style={{ ...valueCell(q.status === "accepted"), textAlign: "left", background: VT.surface }}>
                                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 6 }}>
                                                            <span style={{ ...monoLabelStyle, fontSize: 9, color: q.status === "accepted" ? VT.goldHi : VT.textDim }}>
                                                                {q.status.toUpperCase()}
                                                            </span>
                                                            {q.verified_badge && (
                                                                <span style={{ ...monoLabelStyle, fontSize: 9, color: VT.goldHi, display: "inline-flex", alignItems: "center", gap: 4 }}>
                                                                    <ShieldCheck size={11} /> Verified
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div style={{ fontFamily: VENDOR_FONT.serif, fontSize: 18, fontWeight: 400 }}>{q.vendor_name}</div>
                                                    </th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            <tr>
                                                <td style={stickyCell}>Total Price</td>
                                                {quotes.map((q) => (
                                                    <td key={q.id} style={valueCell(Boolean(q.is_lowest_price))}>
                                                        <div style={{ fontFamily: VENDOR_FONT.mono, fontSize: 16, color: q.is_lowest_price ? VT.goldHi : VT.text }}>
                                                            {q.currency} {Number(q.total_price).toLocaleString("en-IN")}
                                                        </div>
                                                        {q.is_lowest_price && (
                                                            <span style={{ ...monoLabelStyle, fontSize: 9, color: VT.goldHi, display: "inline-block", marginTop: 4 }}>
                                                                ★ Lowest Price
                                                            </span>
                                                        )}
                                                    </td>
                                                ))}
                                            </tr>
                                            <tr>
                                                <td style={stickyCell}>Tax Included</td>
                                                {quotes.map((q) => (
                                                    <td key={q.id} style={valueCell()}>
                                                        {q.tax_included ? "Yes (Tax Included)" : "No (Taxes Extra)"}
                                                    </td>
                                                ))}
                                            </tr>
                                            <tr>
                                                <td style={stickyCell}>Delivery Time</td>
                                                {quotes.map((q) => (
                                                    <td key={q.id} style={valueCell(Boolean(q.is_fastest_delivery))}>
                                                        <div style={{ fontFamily: VENDOR_FONT.mono, fontSize: 14, color: q.is_fastest_delivery ? VT.goldHi : VT.text }}>
                                                            {q.delivery_days} days
                                                        </div>
                                                        {q.is_fastest_delivery && (
                                                            <span style={{ ...monoLabelStyle, fontSize: 9, color: VT.goldHi, display: "inline-block", marginTop: 4 }}>
                                                                ★ Fastest Delivery
                                                            </span>
                                                        )}
                                                    </td>
                                                ))}
                                            </tr>
                                            <tr>
                                                <td style={stickyCell}>Payment Terms</td>
                                                {quotes.map((q) => (
                                                    <td key={q.id} style={valueCell()}>{q.payment_terms || "Not specified"}</td>
                                                ))}
                                            </tr>
                                            <tr>
                                                <td style={stickyCell}>Inclusions</td>
                                                {quotes.map((q) => (
                                                    <td key={q.id} style={valueCell()}>
                                                        {(q.inclusions || []).length === 0 ? "—" : (
                                                            <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12, color: VT.textSec }}>
                                                                {q.inclusions.map((inc, i) => <li key={i}>{inc}</li>)}
                                                            </ul>
                                                        )}
                                                    </td>
                                                ))}
                                            </tr>
                                            <tr>
                                                <td style={stickyCell}>Exclusions</td>
                                                {quotes.map((q) => (
                                                    <td key={q.id} style={valueCell()}>
                                                        {(q.exclusions || []).length === 0 ? "None listed" : (
                                                            <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12, color: VT.textSec }}>
                                                                {q.exclusions.map((exc, i) => <li key={i}>{exc}</li>)}
                                                            </ul>
                                                        )}
                                                    </td>
                                                ))}
                                            </tr>
                                            <tr>
                                                <td style={stickyCell}>Validity Date</td>
                                                {quotes.map((q) => (
                                                    <td key={q.id} style={valueCell()}>{q.valid_until || "—"}</td>
                                                ))}
                                            </tr>
                                            <tr>
                                                <td style={stickyCell}>Vendor Rating</td>
                                                {quotes.map((q) => (
                                                    <td key={q.id} style={valueCell()}>
                                                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                                                            <Star size={12} color={VT.goldHi} />
                                                            {q.vendor_review_count > 0 ? `${q.vendor_rating.toFixed(1)} (${q.vendor_review_count})` : "No reviews yet"}
                                                        </span>
                                                    </td>
                                                ))}
                                            </tr>
                                            <tr>
                                                <td style={stickyCell}>Notes &amp; PDF</td>
                                                {quotes.map((q) => (
                                                    <td key={q.id} style={valueCell()}>
                                                        <div style={{ fontSize: 12, color: VT.textSec }}>{q.notes || "—"}</div>
                                                        {q.has_pdf && (
                                                            <button type="button" onClick={() => void openQuotePdf(q.id)} style={{ background: "none", border: "none", padding: 0, marginTop: 8, cursor: "pointer", ...monoLabelStyle, color: VT.goldHi, display: "inline-flex", alignItems: "center", gap: 4 }}>
                                                                <FileText size={11} /> {q.pdf_filename || "View Quote PDF"}
                                                            </button>
                                                        )}
                                                    </td>
                                                ))}
                                            </tr>
                                            <tr>
                                                <td style={stickyCell}>Decision</td>
                                                {quotes.map((q) => (
                                                    <td key={q.id} style={valueCell()}>
                                                        {q.status === "accepted" ? (
                                                            <span style={{ ...monoLabelStyle, color: VT.goldHi, display: "inline-flex", alignItems: "center", gap: 5 }}>
                                                                <Check size={12} /> Accepted
                                                            </span>
                                                        ) : q.status === "rejected" ? (
                                                            <span style={{ ...monoLabelStyle, color: VT.textDim }}>Rejected</span>
                                                        ) : (
                                                            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                                                <button
                                                                    type="button"
                                                                    disabled={busyQuoteId === q.id}
                                                                    onClick={() => void handleAcceptQuote(q)}
                                                                    style={{ ...primaryBtnStyle, padding: "8px 12px", fontSize: 10 }}
                                                                >
                                                                    Accept Quote
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    disabled={busyQuoteId === q.id}
                                                                    onClick={() => void handleShortlistQuote(q.id)}
                                                                    style={{ ...secondaryBtnStyle, padding: "7px 12px", fontSize: 10 }}
                                                                >
                                                                    {q.status === "shortlisted" ? "Unshortlist" : "Shortlist Quote"}
                                                                </button>
                                                            </div>
                                                        )}
                                                    </td>
                                                ))}
                                            </tr>
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </DashboardLayout>
    );
}
