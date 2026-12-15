"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { toast } from "@/components/ui/Toast";
import { useAuth } from "@/hooks/useAuth";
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
import { ArrowRight, Check, ChevronLeft, ChevronRight, Plus, Search, ShieldCheck, Star, X } from "lucide-react";

export default function VendorMarketplaceSearchPage() {
    const { user } = useAuth();
    const isVendor = user?.role === "vendor";
    const [categories, setCategories] = useState<string[]>([]);
    const [vendors, setVendors] = useState<BuyerVendorProfile[]>([]);
    const [shortlist, setShortlist] = useState<BuyerVendorProfile[]>([]);

    // Search & filter state
    const [q, setQ] = useState("");
    const [category, setCategory] = useState("");
    const [city, setCity] = useState("");
    const [remoteOnly, setRemoteOnly] = useState(false);
    const [minPrice, setMinPrice] = useState("");
    const [maxPrice, setMaxPrice] = useState("");
    const [maxDeliveryDays, setMaxDeliveryDays] = useState("");
    const [minRating, setMinRating] = useState("");
    const [sort, setSort] = useState<"rating" | "price" | "delivery">("rating");
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [total, setTotal] = useState(0);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [shortlistBusyId, setShortlistBusyId] = useState<string | null>(null);

    const fetchBootstrap = async () => {
        try {
            const [catRes, slRes] = await Promise.all([
                apiFetch("/vendors/categories"),
                apiFetch("/vendors/shortlist"),
            ]);
            setCategories(catRes?.categories || []);
            setShortlist(slRes?.shortlist || []);
        } catch {
            // Non-fatal; main search handles error UI
        }
    };

    const fetchVendors = async (targetPage: number = page) => {
        setLoading(true);
        setError(null);
        try {
            const params = new URLSearchParams();
            if (q.trim()) params.set("q", q.trim());
            if (category) params.set("category", category);
            if (city.trim()) params.set("city", city.trim());
            if (remoteOnly) params.set("remote_only", "true");
            if (minPrice.trim()) params.set("min_price", minPrice.trim());
            if (maxPrice.trim()) params.set("max_price", maxPrice.trim());
            if (maxDeliveryDays.trim()) params.set("max_delivery_days", maxDeliveryDays.trim());
            if (minRating) params.set("min_rating", minRating);
            params.set("sort", sort);
            params.set("page", String(targetPage));
            params.set("page_size", "9");

            const res = await apiFetch(`/vendors?${params.toString()}`);
            setVendors(res?.vendors || []);
            setTotal(res?.total || 0);
            setPage(res?.page || targetPage);
            setTotalPages(res?.total_pages || 1);
        } catch (err: any) {
            setError(err?.message || "Unable to load verified vendors.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void fetchBootstrap();
    }, []);

    useEffect(() => {
        void fetchVendors(page);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [category, remoteOnly, sort, minRating, page]);

    const handleSearchSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (page === 1) {
            void fetchVendors(1);
        } else {
            setPage(1);
        }
    };

    const handleToggleShortlist = async (vendor: BuyerVendorProfile) => {
        const isListed = shortlist.some((s) => s.id === vendor.id);
        setShortlistBusyId(vendor.id);
        try {
            const res = await apiFetch(`/vendors/shortlist/${vendor.id}`, {
                method: isListed ? "DELETE" : "POST",
            });
            setShortlist(res?.shortlist || []);
            setVendors((prev) =>
                prev.map((v) => (v.id === vendor.id ? { ...v, shortlisted: !isListed } : v))
            );
            toast(
                "success",
                isListed ? "Removed from Shortlist" : "Added to Shortlist",
                isListed ? `${vendor.business_name} removed.` : `${vendor.business_name} added (${(res?.shortlist || []).length}/5).`
            );
        } catch (err: any) {
            toast("error", "Shortlist Limit", err?.message || "Could not update shortlist.");
        } finally {
            setShortlistBusyId(null);
        }
    };

    const resetFilters = () => {
        setQ("");
        setCategory("");
        setCity("");
        setRemoteOnly(false);
        setMinPrice("");
        setMaxPrice("");
        setMaxDeliveryDays("");
        setMinRating("");
        setSort("rating");
        setPage(1);
        setTimeout(() => void fetchVendors(1), 0);
    };

    return (
        <DashboardLayout>
            <div style={{ background: VT.bg, minHeight: "100%", color: VT.text, padding: "28px 24px 120px" }}>
                <div style={{ maxWidth: 1200, margin: "0 auto" }}>
                    {/* Top Header */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 16, borderBottom: `1px solid ${VT.borderMid}`, paddingBottom: 20, marginBottom: 24 }}>
                        <div>
                            <div style={monoLabelStyle}>FounderHQ · Verified B2B Services</div>
                            <h1 style={{ ...serifHeadingStyle, fontSize: 32, margin: "8px 0 6px" }}>
                                Vendor Marketplace
                            </h1>
                            <p style={{ fontSize: 13, color: VT.textSec, margin: 0, maxWidth: 640 }}>
                                Search KYB-verified CAs, legal counsel, engineering, design, cloud, and HR partners. Shortlist up to 5 vendors and request comparable quotes in one step.
                            </p>
                        </div>
                        {!isVendor && (
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                                <Link href="/vendors/requests" style={{ ...secondaryBtnStyle, textDecoration: "none" }}>
                                    My Quote Requests
                                </Link>
                                <Link href="/vendors/requests/new" style={{ ...primaryBtnStyle, textDecoration: "none" }}>
                                    Request Quotes <ArrowRight size={12} />
                                </Link>
                            </div>
                        )}
                    </div>

                    {/* Search & Filters Bar */}
                    <form onSubmit={handleSearchSubmit} style={{ background: VT.surface, border: `1px solid ${VT.border}`, borderRadius: 16, padding: 18, marginBottom: 24, display: "flex", flexDirection: "column", gap: 14 }}>
                        <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr auto", gap: 10 }}>
                            <div style={{ position: "relative" }}>
                                <input
                                    style={{ ...inputStyle, paddingLeft: 34 }}
                                    value={q}
                                    onChange={(e) => setQ(e.target.value)}
                                    placeholder="Search services, firms, GST filing, React MVP, payroll..."
                                />
                                <Search size={14} style={{ position: "absolute", left: 11, top: 12, color: VT.textDim }} />
                            </div>
                            <select style={inputStyle} value={category} onChange={(e) => { setPage(1); setCategory(e.target.value); }}>
                                <option value="">All Categories</option>
                                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                            </select>
                            <input
                                style={inputStyle}
                                value={city}
                                onChange={(e) => setCity(e.target.value)}
                                placeholder="City or state..."
                            />
                            <button type="submit" style={primaryBtnStyle}>Filter</button>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, alignItems: "center" }}>
                            <input
                                type="number"
                                min={0}
                                style={inputStyle}
                                value={minPrice}
                                onChange={(e) => setMinPrice(e.target.value)}
                                placeholder="Min price (INR)"
                            />
                            <input
                                type="number"
                                min={0}
                                style={inputStyle}
                                value={maxPrice}
                                onChange={(e) => setMaxPrice(e.target.value)}
                                placeholder="Max price (INR)"
                            />
                            <input
                                type="number"
                                min={1}
                                style={inputStyle}
                                value={maxDeliveryDays}
                                onChange={(e) => setMaxDeliveryDays(e.target.value)}
                                placeholder="Max delivery (days)"
                            />
                            <select style={inputStyle} value={minRating} onChange={(e) => { setPage(1); setMinRating(e.target.value); }}>
                                <option value="">Any Rating</option>
                                <option value="3">3.0+ Stars</option>
                                <option value="4">4.0+ Stars</option>
                                <option value="4.5">4.5+ Stars</option>
                            </select>
                            <select style={inputStyle} value={sort} onChange={(e) => { setPage(1); setSort(e.target.value as any); }}>
                                <option value="rating">Sort: Highest Rated</option>
                                <option value="price">Sort: Lowest Price</option>
                                <option value="delivery">Sort: Fastest Delivery</option>
                            </select>
                            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: VT.textSec, cursor: "pointer" }}>
                                <input type="checkbox" checked={remoteOnly} onChange={(e) => { setPage(1); setRemoteOnly(e.target.checked); }} />
                                Remote Only
                            </label>
                        </div>
                    </form>

                    {/* Result Summary */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                        <span style={monoLabelStyle}>{total} Verified Vendor{total === 1 ? "" : "s"}</span>
                        {(q || category || city || remoteOnly || minPrice || maxPrice || maxDeliveryDays || minRating) && (
                            <button type="button" onClick={resetFilters} style={{ background: "none", border: "none", color: VT.goldHi, cursor: "pointer", ...monoLabelStyle }}>
                                Clear Filters
                            </button>
                        )}
                    </div>

                    {/* Loading / Error / Empty / Grid */}
                    {loading && (
                        <div style={{ background: VT.surface, border: `1px solid ${VT.border}`, borderRadius: 16, padding: 36, ...monoLabelStyle }}>
                            Searching verified vendors...
                        </div>
                    )}

                    {!loading && error && (
                        <div style={{ background: VT.surface, border: `1px solid ${VT.goldBorder}`, borderRadius: 16, padding: 24, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span style={{ fontSize: 13, color: VT.textSec }}>{error}</span>
                            <button onClick={() => void fetchVendors(page)} style={secondaryBtnStyle}>Retry</button>
                        </div>
                    )}

                    {!loading && !error && vendors.length === 0 && (
                        <div style={{ background: VT.surface, border: `1px solid ${VT.border}`, borderRadius: 16, padding: 44, textAlign: "center" }}>
                            <div style={monoLabelStyle}>No Verified Vendors Match Your Filters</div>
                            <p style={{ fontSize: 13, color: VT.textSec, maxWidth: 480, margin: "10px auto 18px" }}>
                                Try broadening your filters, or send a direct quote request to any external 3rd-party vendor email right from Request Quotes.
                            </p>
                            <div style={{ display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
                                <button type="button" onClick={resetFilters} style={secondaryBtnStyle}>Reset Filters</button>
                                {!isVendor && (
                                    <Link href="/vendors/requests/new" style={{ ...primaryBtnStyle, textDecoration: "none" }}>
                                        Invite External Vendor by Email
                                    </Link>
                                )}
                            </div>
                        </div>
                    )}

                    {!loading && !error && vendors.length > 0 && (
                        <>
                            <div style={{ background: VT.surface, border: `1px solid ${VT.border}`, borderRadius: 16, overflowX: "auto" }}>
                                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 920 }}>
                                    <thead>
                                        <tr style={{ background: VT.elevated, borderBottom: `1px solid ${VT.border}` }}>
                                            <th style={{ ...monoLabelStyle, textAlign: "left", padding: "14px 16px" }}>Vendor</th>
                                            <th style={{ ...monoLabelStyle, textAlign: "left", padding: "14px 16px" }}>Categories</th>
                                            <th style={{ ...monoLabelStyle, textAlign: "left", padding: "14px 16px" }}>Location &amp; Exp.</th>
                                            <th style={{ ...monoLabelStyle, textAlign: "left", padding: "14px 16px" }}>Rating</th>
                                            <th style={{ ...monoLabelStyle, textAlign: "left", padding: "14px 16px" }}>Starting From</th>
                                            <th style={{ ...monoLabelStyle, textAlign: "left", padding: "14px 16px" }}>Delivery</th>
                                            <th style={{ ...monoLabelStyle, textAlign: "right", padding: "14px 16px" }}>Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {vendors.map((v) => {
                                            const isShortlisted = !isVendor && shortlist.some((s) => s.id === v.id);
                                            const extraCategories = Math.max(0, (v.categories || []).length - 3);
                                            return (
                                                <tr
                                                    key={v.id}
                                                    style={{
                                                        borderBottom: `1px solid ${VT.border}`,
                                                        background: isShortlisted ? VT.goldMuted : "transparent",
                                                        verticalAlign: "middle",
                                                    }}
                                                >
                                                    <td style={{ padding: "16px", maxWidth: 320 }}>
                                                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                                                            <Link href={`/vendors/${v.id}`} style={{ textDecoration: "none", color: VT.text }}>
                                                                <span style={{ ...serifHeadingStyle, fontSize: 17 }}>{v.business_name}</span>
                                                            </Link>
                                                            <span style={{ ...monoLabelStyle, fontSize: 8, padding: "2px 8px", borderRadius: 8, border: `1px solid ${VT.emeraldBorder}`, color: VT.emerald, background: VT.emeraldBg, display: "inline-flex", alignItems: "center", gap: 4 }}>
                                                                <ShieldCheck size={10} /> Verified
                                                            </span>
                                                        </div>
                                                        <p style={{ fontSize: 12, color: VT.textSec, lineHeight: 1.45, margin: 0 }}>
                                                            {(v.description || "").slice(0, 95)}{(v.description || "").length > 95 ? "..." : ""}
                                                        </p>
                                                    </td>
                                                    <td style={{ padding: "16px", maxWidth: 220 }}>
                                                        <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                                                            {(v.categories || []).slice(0, 3).map((cat) => (
                                                                <span key={cat} style={{ ...monoLabelStyle, fontSize: 9, padding: "2px 8px", borderRadius: 8, background: VT.elevated, border: `1px solid ${VT.border}`, color: VT.textSec }}>
                                                                    {cat}
                                                                </span>
                                                            ))}
                                                            {extraCategories > 0 && (
                                                                <span style={{ ...monoLabelStyle, fontSize: 9, padding: "2px 6px", color: VT.textDim }}>
                                                                    +{extraCategories}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td style={{ padding: "16px", whiteSpace: "nowrap" }}>
                                                        <div style={{ fontSize: 13, color: VT.text }}>
                                                            {v.city}, {v.state}
                                                        </div>
                                                        <div style={{ ...monoLabelStyle, fontSize: 9, marginTop: 3 }}>
                                                            {v.serves_remote ? "Remote OK" : "On-site"} · {v.years_in_business}y exp
                                                        </div>
                                                    </td>
                                                    <td style={{ padding: "16px", whiteSpace: "nowrap" }}>
                                                        <span style={{ ...monoLabelStyle, fontSize: 11, color: VT.textSec, display: "inline-flex", alignItems: "center", gap: 5 }}>
                                                            <Star size={12} color={VT.goldHi} />
                                                            {v.review_count > 0 ? `${v.avg_rating.toFixed(1)} (${v.review_count})` : "New"}
                                                        </span>
                                                    </td>
                                                    <td style={{ padding: "16px", whiteSpace: "nowrap", fontFamily: VENDOR_FONT.mono, fontSize: 12, color: VT.emerald, fontWeight: 600 }}>
                                                        {v.min_price != null ? `INR ${Number(v.min_price).toLocaleString("en-IN")}` : "Custom Quote"}
                                                    </td>
                                                    <td style={{ padding: "16px", whiteSpace: "nowrap", fontFamily: VENDOR_FONT.mono, fontSize: 12, color: VT.text }}>
                                                        {v.min_delivery_days != null ? `${v.min_delivery_days} days` : "Flexible"}
                                                    </td>
                                                    <td style={{ padding: "16px", textAlign: "right", whiteSpace: "nowrap" }}>
                                                        <div style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
                                                            <Link href={`/vendors/${v.id}`} style={{ ...secondaryBtnStyle, textDecoration: "none", padding: "7px 12px", fontSize: 10 }}>
                                                                View Profile
                                                            </Link>
                                                            {!isVendor && (
                                                                <button
                                                                    type="button"
                                                                    disabled={shortlistBusyId === v.id}
                                                                    onClick={() => void handleToggleShortlist(v)}
                                                                    style={{
                                                                        ...(isShortlisted ? primaryBtnStyle : secondaryBtnStyle),
                                                                        padding: "7px 12px",
                                                                        fontSize: 10,
                                                                    }}
                                                                >
                                                                    {isShortlisted ? <><Check size={11} /> Shortlisted</> : <><Plus size={11} /> Shortlist</>}
                                                                </button>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            {/* Pagination */}
                            {totalPages > 1 && (
                                <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 12, marginTop: 24 }}>
                                    <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} style={secondaryBtnStyle}>
                                        <ChevronLeft size={13} /> Prev
                                    </button>
                                    <span style={monoLabelStyle}>Page {page} of {totalPages}</span>
                                    <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} style={secondaryBtnStyle}>
                                        Next <ChevronRight size={13} />
                                    </button>
                                </div>
                            )}
                        </>
                    )}
                </div>

                {/* Persistent Shortlist Bar */}
                {!isVendor && shortlist.length > 0 && (
                    <div style={{
                        position: "fixed",
                        bottom: 0,
                        left: 0,
                        right: 0,
                        zIndex: 40,
                        background: VT.surface,
                        borderTop: `1px solid ${VT.goldHi}`,
                        padding: "12px 24px",
                    }}>
                        <div style={{ maxWidth: 1200, margin: "0 auto", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                                <span style={{ ...monoLabelStyle, color: VT.goldHi }}>Shortlist ({shortlist.length}/5)</span>
                                {shortlist.map((sv) => (
                                    <span key={sv.id} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: VT.elevated, border: `1px solid ${VT.border}`, borderRadius: 10, padding: "4px 10px", fontSize: 11 }}>
                                        {sv.business_name}
                                        <button type="button" onClick={() => void handleToggleShortlist(sv)} style={{ background: "none", border: "none", color: VT.textDim, cursor: "pointer", padding: 0 }}>
                                            <X size={11} />
                                        </button>
                                    </span>
                                ))}
                            </div>
                            <Link href="/vendors/requests/new" style={{ ...primaryBtnStyle, textDecoration: "none" }}>
                                Request Quotes ({shortlist.length}) <ArrowRight size={12} />
                            </Link>
                        </div>
                    </div>
                )}
            </div>
        </DashboardLayout>
    );
}
