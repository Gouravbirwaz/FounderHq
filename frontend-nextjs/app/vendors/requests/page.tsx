"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { toast } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/api";
import {
    QuoteRequestData,
    VT,
    VENDOR_FONT,
    monoLabelStyle,
    primaryBtnStyle,
    secondaryBtnStyle,
    serifHeadingStyle,
} from "@/components/vendors/vendorTheme";
import { ArrowLeft, ArrowRight, Copy, Plus } from "lucide-react";

export default function BuyerQuoteRequestsPage() {
    const [requests, setRequests] = useState<QuoteRequestData[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const loadRequests = async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await apiFetch("/vendors/requests");
            setRequests(res?.requests || []);
        } catch (err: any) {
            setError(err?.message || "Unable to load quote requests.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void loadRequests();
    }, []);

    const copyInviteLink = (path: string) => {
        const full = `${window.location.origin}${path}`;
        navigator.clipboard?.writeText(full);
        toast("success", "Link Copied", "External vendor 1-click quote link copied.");
    };

    return (
        <DashboardLayout>
            <div style={{ background: VT.bg, minHeight: "100%", color: VT.text, padding: "28px 24px 96px" }}>
                <div style={{ maxWidth: 1120, margin: "0 auto" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, borderBottom: `1px solid ${VT.borderMid}`, paddingBottom: 16, marginBottom: 24 }}>
                        <Link href="/vendors" style={{ ...secondaryBtnStyle, textDecoration: "none", padding: "7px 12px" }}>
                            <ArrowLeft size={12} /> Marketplace
                        </Link>
                        <Link href="/vendors/requests/new" style={{ ...primaryBtnStyle, textDecoration: "none" }}>
                            <Plus size={12} /> New Quote Request
                        </Link>
                    </div>

                    <div style={{ marginBottom: 24 }}>
                        <div style={monoLabelStyle}>Buyer Procurement Desk</div>
                        <h1 style={{ ...serifHeadingStyle, fontSize: 30, margin: "8px 0 6px" }}>My Quote Requests</h1>
                        <p style={{ fontSize: 13, color: VT.textSec, margin: 0 }}>
                            Track vendor responses, compare quotes side-by-side, and accept the winning proposal.
                        </p>
                    </div>

                    {loading && (
                        <div style={{ background: VT.surface, border: `1px solid ${VT.border}`, borderRadius: 14, padding: 28, ...monoLabelStyle }}>
                            Loading your quote requests...
                        </div>
                    )}

                    {!loading && error && (
                        <div style={{ background: VT.surface, border: `1px solid ${VT.goldBorder}`, borderRadius: 14, padding: 24, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span style={{ fontSize: 13, color: VT.textSec }}>{error}</span>
                            <button onClick={loadRequests} style={secondaryBtnStyle}>Retry</button>
                        </div>
                    )}

                    {!loading && !error && requests.length === 0 && (
                        <div style={{ background: VT.surface, border: `1px solid ${VT.borderMid}`, borderRadius: 14, padding: 40, textAlign: "center" }}>
                            <div style={monoLabelStyle}>No Quote Requests Sent Yet</div>
                            <p style={{ fontSize: 13, color: VT.textSec, margin: "8px 0 18px" }}>
                                Shortlist verified vendors or invite external agencies to compare quotes side-by-side.
                            </p>
                            <Link href="/vendors/requests/new" style={{ ...primaryBtnStyle, textDecoration: "none" }}>
                                Create First Request
                            </Link>
                        </div>
                    )}

                    {!loading && !error && requests.length > 0 && (
                        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                            {requests.map((r) => (
                                <div key={r.id} style={{ background: VT.surface, border: `1px solid ${VT.borderMid}`, borderRadius: 14, padding: 22 }}>
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 12 }}>
                                        <div>
                                            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                                                <span style={{
                                                    ...monoLabelStyle,
                                                    fontSize: 9,
                                                    padding: "2px 8px",
                                                    border: `1px solid ${r.status === "awarded" ? VT.goldHi : VT.goldBorder}`, borderRadius: 8,
                                                    color: r.status === "awarded" ? VT.goldHi : VT.textSec,
                                                    background: r.status === "awarded" ? VT.goldMuted : VT.bg,
                                                }}>
                                                    {r.status}
                                                </span>
                                                <span style={monoLabelStyle}>
                                                    {r.quotes.length} Quote{r.quotes.length === 1 ? "" : "s"} Received · {r.targets.length} Invited
                                                </span>
                                            </div>
                                            <h2 style={{ ...serifHeadingStyle, fontSize: 21, margin: 0 }}>{r.title}</h2>
                                        </div>
                                        <Link href={`/vendors/requests/${r.id}`} style={{ ...primaryBtnStyle, textDecoration: "none" }}>
                                            Compare &amp; Manage <ArrowRight size={12} />
                                        </Link>
                                    </div>

                                    <p style={{ fontSize: 13, color: VT.textSec, margin: "0 0 14px", lineHeight: 1.55 }}>
                                        {r.requirement_description.slice(0, 180)}{r.requirement_description.length > 180 ? "..." : ""}
                                    </p>

                                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, borderTop: `1px solid ${VT.border}`, paddingTop: 12 }}>
                                        {r.targets.map((t) => (
                                            <span key={t.id} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: VT.bg, border: `1px solid ${VT.border}`, borderRadius: 8, padding: "4px 10px", fontFamily: VENDOR_FONT.mono, fontSize: 10 }}>
                                                <span>{t.vendor_name}</span>
                                                <span style={{ color: t.status === "quoted" ? VT.goldHi : VT.textDim }}>· {t.status.toUpperCase()}</span>
                                                {t.external_quote_path && (
                                                    <button type="button" title="Copy 1-click quote link" onClick={() => copyInviteLink(t.external_quote_path!)} style={{ background: "none", border: "none", color: VT.goldHi, cursor: "pointer", padding: 0, display: "inline-flex" }}>
                                                        <Copy size={11} />
                                                    </button>
                                                )}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </DashboardLayout>
    );
}
