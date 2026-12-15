"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { toast } from "@/components/ui/Toast";
import { useAuth } from "@/hooks/useAuth";
import { apiFetch, apiFetchBlob } from "@/lib/api";
import {
    BuyerVendorProfile,
    VT,
    VENDOR_FONT,
    monoLabelStyle,
    primaryBtnStyle,
    secondaryBtnStyle,
    serifHeadingStyle,
} from "@/components/vendors/vendorTheme";
import { ArrowLeft, Check, ExternalLink, FileText, Lock, Mail, Phone, Plus, ShieldCheck, Star } from "lucide-react";

export default function VendorPublicProfilePage() {
    const params = useParams();
    const { user } = useAuth();
    const isVendor = user?.role === "vendor";
    const vendorId = String(params?.id || "");
    const [vendor, setVendor] = useState<BuyerVendorProfile | null>(null);
    const [logoUrl, setLogoUrl] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [busyShortlist, setBusyShortlist] = useState(false);

    const loadProfile = async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await apiFetch(`/vendors/${vendorId}`);
            const v: BuyerVendorProfile = res?.vendor;
            setVendor(v);
            if (v?.logo_vault_doc_id) {
                apiFetchBlob(`/vendors/${v.id}/logo`).then((b) => setLogoUrl(b.url)).catch(() => {});
            }
        } catch (err: any) {
            setError(err?.message || "Unable to load vendor profile.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (vendorId) void loadProfile();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [vendorId]);

    const toggleShortlist = async () => {
        if (!vendor) return;
        setBusyShortlist(true);
        const isListed = Boolean(vendor.shortlisted);
        try {
            const res = await apiFetch(`/vendors/shortlist/${vendor.id}`, {
                method: isListed ? "DELETE" : "POST",
            });
            setVendor({ ...vendor, shortlisted: !isListed });
            toast(
                "success",
                isListed ? "Removed from Shortlist" : "Added to Shortlist",
                `${vendor.business_name} (${(res?.shortlist || []).length}/5 shortlisted).`
            );
        } catch (err: any) {
            toast("error", "Shortlist Update Failed", err?.message || "Could not update shortlist.");
        } finally {
            setBusyShortlist(false);
        }
    };

    const openPortfolioAttachment = async (docId: string) => {
        if (!vendor) return;
        try {
            const { url } = await apiFetchBlob(`/vendors/${vendor.id}/portfolio-file/${docId}`);
            window.open(url, "_blank", "noopener,noreferrer");
        } catch (err: any) {
            toast("error", "Attachment Unavailable", err?.message || "Could not open file.");
        }
    };

    return (
        <DashboardLayout>
            <div style={{ background: VT.bg, minHeight: "100%", color: VT.text, padding: "28px 24px 96px" }}>
                <div style={{ maxWidth: 1080, margin: "0 auto" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: `1px solid ${VT.borderMid}`, paddingBottom: 16, marginBottom: 24 }}>
                        <Link href="/vendors" style={{ ...secondaryBtnStyle, textDecoration: "none", padding: "7px 12px" }}>
                            <ArrowLeft size={12} /> Back to Search
                        </Link>
                        {!isVendor ? (
                            <Link href="/vendors/requests/new" style={{ ...secondaryBtnStyle, textDecoration: "none", padding: "7px 12px" }}>
                                Go to Quote Request
                            </Link>
                        ) : (
                            <Link href="/vendors/dashboard" style={{ ...secondaryBtnStyle, textDecoration: "none", padding: "7px 12px" }}>
                                Vendor Dashboard
                            </Link>
                        )}
                    </div>

                    {loading && (
                        <div style={{ background: VT.surface, border: `1px solid ${VT.border}`, borderRadius: 14, padding: 32, ...monoLabelStyle }}>
                            Loading vendor profile...
                        </div>
                    )}

                    {!loading && error && (
                        <div style={{ background: VT.surface, border: `1px solid ${VT.goldBorder}`, borderRadius: 14, padding: 24, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span style={{ fontSize: 13, color: VT.textSec }}>{error}</span>
                            <button onClick={loadProfile} style={secondaryBtnStyle}>Retry</button>
                        </div>
                    )}

                    {!loading && !error && vendor && (
                        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
                            {/* Hero Card */}
                            <div style={{ background: VT.surface, border: `1px solid ${VT.borderMid}`, borderRadius: 14, padding: 28, display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 20 }}>
                                <div style={{ display: "flex", gap: 18, alignItems: "flex-start", flex: 1, minWidth: 280 }}>
                                    {logoUrl && (
                                        <img src={logoUrl} alt={vendor.business_name} style={{ width: 64, height: 64, objectFit: "cover", border: `1px solid ${VT.borderMid}`, borderRadius: 12 }} />
                                    )}
                                    <div>
                                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
                                            {vendor.verified_badge && (
                                                <span style={{ ...monoLabelStyle, fontSize: 9, padding: "3px 8px", border: `1px solid ${VT.goldHi}`, borderRadius: 8, color: VT.goldHi, background: VT.goldMuted, display: "inline-flex", alignItems: "center", gap: 5 }}>
                                                    <ShieldCheck size={11} /> Verified on FounderHQ
                                                </span>
                                            )}
                                            <span style={{ ...monoLabelStyle, fontSize: 10, color: VT.textSec, display: "inline-flex", alignItems: "center", gap: 4 }}>
                                                <Star size={11} color={VT.goldHi} />
                                                {vendor.review_count > 0 ? `${vendor.avg_rating.toFixed(1)} (${vendor.review_count} reviews)` : "No reviews yet"}
                                            </span>
                                        </div>
                                        <h1 style={{ ...serifHeadingStyle, fontSize: 30, margin: "0 0 8px" }}>{vendor.business_name}</h1>
                                        <div style={{ ...monoLabelStyle, fontSize: 10, marginBottom: 12 }}>
                                            {vendor.city}, {vendor.state} {vendor.serves_remote ? "· Remote Worldwide" : "· Local On-site"} · Team {vendor.team_size} · {vendor.years_in_business} Years
                                        </div>
                                        <p style={{ fontSize: 14, color: VT.textSec, lineHeight: 1.65, margin: 0, maxWidth: 660 }}>
                                            {vendor.description}
                                        </p>
                                    </div>
                                </div>

                                <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 210 }}>
                                    {!isVendor && (
                                        <button
                                            type="button"
                                            disabled={busyShortlist}
                                            onClick={() => void toggleShortlist()}
                                            style={vendor.shortlisted ? secondaryBtnStyle : primaryBtnStyle}
                                        >
                                            {vendor.shortlisted ? <><Check size={13} /> Shortlisted (Remove)</> : <><Plus size={13} /> Add to Shortlist</>}
                                        </button>
                                    )}
                                    {vendor.website && (
                                        <a href={vendor.website} target="_blank" rel="noopener noreferrer" style={{ ...secondaryBtnStyle, textDecoration: "none" }}>
                                            <ExternalLink size={12} /> Website
                                        </a>
                                    )}
                                </div>
                            </div>

                            {/* Contact Privacy Guard */}
                            <div style={{ background: VT.surface, border: `1px solid ${vendor.contact_revealed ? VT.goldHi : VT.border}`, borderRadius: 12, padding: 18 }}>
                                {vendor.contact_revealed ? (
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 16 }}>
                                        <div style={{ ...monoLabelStyle, color: VT.goldHi }}>Direct Contact Unlocked (Quote Accepted)</div>
                                        <div style={{ display: "flex", gap: 20, flexWrap: "wrap", fontSize: 13 }}>
                                            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Mail size={13} color={VT.goldHi} /> {vendor.contact_email}</span>
                                            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Phone size={13} color={VT.goldHi} /> {vendor.contact_phone}</span>
                                        </div>
                                    </div>
                                ) : (
                                    <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, color: VT.textSec }}>
                                        <Lock size={14} color={VT.gold} />
                                        Vendor phone and email stay hidden until you accept one of their quotes.
                                    </div>
                                )}
                            </div>

                            {/* Services & Pricing */}
                            <div style={{ background: VT.surface, border: `1px solid ${VT.borderMid}`, borderRadius: 14, padding: 24 }}>
                                <div style={{ borderBottom: `1px solid ${VT.border}`, paddingBottom: 10, marginBottom: 16 }}>
                                    <div style={monoLabelStyle}>Offerings</div>
                                    <h2 style={{ ...serifHeadingStyle, fontSize: 22, margin: "4px 0 0" }}>Services &amp; Indicative Pricing</h2>
                                </div>
                                {(vendor.services || []).length === 0 ? (
                                    <div style={{ ...monoLabelStyle, padding: 16 }}>No services listed.</div>
                                ) : (
                                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 14 }}>
                                        {vendor.services.map((s) => (
                                            <div key={s.id} style={{ background: VT.bg, border: `1px solid ${VT.border}`, borderRadius: 12, padding: 16 }}>
                                                <div style={{ fontFamily: VENDOR_FONT.serif, fontSize: 16, marginBottom: 6 }}>{s.title}</div>
                                                <p style={{ fontSize: 12, color: VT.textSec, lineHeight: 1.55, margin: "0 0 12px" }}>{s.description || "Custom scope deliverable."}</p>
                                                <div style={{ display: "flex", justifyContent: "space-between", borderTop: `1px solid ${VT.border}`, paddingTop: 10 }}>
                                                    <span style={{ fontFamily: VENDOR_FONT.mono, fontSize: 12, color: VT.goldHi }}>
                                                        {s.currency} {Number(s.price_min).toLocaleString("en-IN")} – {Number(s.price_max).toLocaleString("en-IN")} / {s.unit}
                                                    </span>
                                                    <span style={{ ...monoLabelStyle, fontSize: 10 }}>
                                                        {s.delivery_days_min}–{s.delivery_days_max}d
                                                    </span>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Portfolio */}
                            <div style={{ background: VT.surface, border: `1px solid ${VT.borderMid}`, borderRadius: 14, padding: 24 }}>
                                <div style={{ borderBottom: `1px solid ${VT.border}`, paddingBottom: 10, marginBottom: 16 }}>
                                    <div style={monoLabelStyle}>Track Record</div>
                                    <h2 style={{ ...serifHeadingStyle, fontSize: 22, margin: "4px 0 0" }}>Portfolio</h2>
                                </div>
                                {(vendor.portfolio || []).length === 0 ? (
                                    <div style={{ ...monoLabelStyle, padding: 12 }}>No portfolio case studies published yet.</div>
                                ) : (
                                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 14 }}>
                                        {vendor.portfolio.map((pf) => (
                                            <div key={pf.id} style={{ background: VT.bg, border: `1px solid ${VT.border}`, borderRadius: 12, padding: 16 }}>
                                                <div style={{ fontFamily: VENDOR_FONT.serif, fontSize: 16 }}>{pf.title}</div>
                                                {pf.client_name && (
                                                    <div style={{ ...monoLabelStyle, fontSize: 9, color: VT.gold, marginTop: 4 }}>Client: {pf.client_name}</div>
                                                )}
                                                <p style={{ fontSize: 12, color: VT.textSec, lineHeight: 1.55, margin: "8px 0 12px" }}>{pf.description}</p>
                                                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                                                    {pf.external_url && (
                                                        <a href={pf.external_url} target="_blank" rel="noopener noreferrer" style={{ ...monoLabelStyle, color: VT.goldHi, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 4 }}>
                                                            <ExternalLink size={11} /> Case Link
                                                        </a>
                                                    )}
                                                    {pf.attachment_vault_doc_id && (
                                                        <button type="button" onClick={() => void openPortfolioAttachment(pf.attachment_vault_doc_id!)} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", ...monoLabelStyle, color: VT.goldHi, display: "inline-flex", alignItems: "center", gap: 4 }}>
                                                            <FileText size={11} /> {pf.attachment_filename || "View Attachment"}
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Reviews */}
                            <div style={{ background: VT.surface, border: `1px solid ${VT.borderMid}`, borderRadius: 14, padding: 24 }}>
                                <div style={{ borderBottom: `1px solid ${VT.border}`, paddingBottom: 10, marginBottom: 16 }}>
                                    <div style={monoLabelStyle}>Verified Buyer Feedback</div>
                                    <h2 style={{ ...serifHeadingStyle, fontSize: 22, margin: "4px 0 0" }}>
                                        Reviews ({vendor.review_count || 0})
                                    </h2>
                                </div>
                                {(vendor.reviews || []).length === 0 ? (
                                    <div style={{ ...monoLabelStyle, padding: 12 }}>No buyer reviews yet.</div>
                                ) : (
                                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                                        {(vendor.reviews || []).map((rev) => (
                                            <div key={rev.id} style={{ background: VT.bg, border: `1px solid ${VT.border}`, borderRadius: 12, padding: 16 }}>
                                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                                                    <span style={{ fontFamily: VENDOR_FONT.serif, fontSize: 15 }}>{rev.buyer_name}</span>
                                                    <span style={{ ...monoLabelStyle, color: VT.goldHi }}>{"★".repeat(rev.rating)}{"☆".repeat(5 - rev.rating)} ({rev.rating}/5)</span>
                                                </div>
                                                <p style={{ fontSize: 13, color: VT.textSec, margin: 0, lineHeight: 1.6 }}>{rev.review_text || "Rated verified delivery."}</p>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </DashboardLayout>
    );
}
