"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import {
    Search, Building, Users, Download, Filter,
    RefreshCw, AlertCircle, UserCheck, Globe, ChevronDown, X,
    Mail, Linkedin, Lock, CalendarDays
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { ToastProvider } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

// ─── Types ────────────────────────────────────────────────────────────────────
interface DecisionMaker { name: string; role: string; email: string; }
interface ProspectLead {
    id: string; name: string; entity_type: "people" | "organization";
    industry: string; location: string; size: string; funding_stage: string;
    website: string; lead_score: number; description: string;
    ai_insight: string; decision_makers: DecisionMaker[];
    is_personalized?: boolean;
    contact_email?: string;
    linkedin?: string;
}
interface QueryExtracted {
    industries: string[]; locations: string[]; sizes: string[];
    funding: string[]; needs: string[];
}

// ─── Design Tokens (matches MarketPage) ──────────────────────────────────────
const T = {
    gold:       "#F5C563",
    goldMuted:  "#F5C56318",
    goldBorder: "#F5C56335",
    up:         "#5BAF85",
    upBg:       "rgba(91,175,133,0.08)",
    warn:       "#C4A03A",
    warnBg:     "rgba(196,160,58,0.08)",
    neutral:    "#6B7280",
    neutralBg:  "rgba(107,114,128,0.08)",
    text:       "var(--text-primary)",
    textMuted:  "var(--text-secondary)",
    textDim:    "var(--text-tertiary)",
    border:     "var(--border-default)",
    borderStrong: "var(--border-hover)",
    surface:    "var(--surface-1)",
    card:       "var(--card-bg)",
    mono:       "'DM Mono', monospace",
};

const ITEMS_PER_PAGE = 10;

// ─── Score Meter ──────────────────────────────────────────────────────────────
function ScoreMeter({ score }: { score: number }) {
    const safeScore = score ?? 0;
    const color = safeScore === 0 ? T.neutral : safeScore >= 80 ? T.up : safeScore >= 65 ? T.warn : T.neutral;
    const label = safeScore === 0 ? "Pending" : safeScore >= 80 ? "Strong" : safeScore >= 65 ? "Warm" : "Cool";
    return (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, minWidth: 56 }}>
            <span style={{ fontFamily: T.mono, fontSize: 13, fontWeight: 500, color }}>{safeScore}</span>
            <div style={{ width: 48, height: 3, background: T.border, position: "relative" }}>
                <div style={{ position: "absolute", inset: 0, width: `${safeScore}%`, background: color, transition: "width 0.4s ease" }} />
            </div>
            <span style={{ fontFamily: T.mono, fontSize: 8, letterSpacing: "0.1em", color: T.textDim, textTransform: "uppercase" }}>
                {label}
            </span>
        </div>
    );
}

// ─── Entity Badge ─────────────────────────────────────────────────────────────
function EntityBadge({ type, name }: { type: "people" | "organization"; name: string }) {
    const initials = name.split(" ").slice(0, 2).map(w => w[0]).join("").toUpperCase();
    const color = type === "people" ? "#9B7FE8" : T.gold;
    return (
        <div style={{
            width: 34, height: 34, flexShrink: 0,
            display: "flex", alignItems: "center", justifyContent: "center",
            border: `1px solid ${color}30`, background: `${color}0D`,
            fontFamily: T.mono, fontSize: 10, fontWeight: 500,
            color, letterSpacing: "0.06em",
        }}>
            {initials || (type === "people" ? "–" : "○")}
        </div>
    );
}

// ─── Section Label ────────────────────────────────────────────────────────────
function SectionLabel({ children }: { children: React.ReactNode }) {
    return (
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 2, height: 10, background: T.gold, display: "inline-block", flexShrink: 0 }} />
            <span style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.14em", color: T.textMuted, textTransform: "uppercase" as const }}>
                {children}
            </span>
        </div>
    );
}

// ─── Filter Select ────────────────────────────────────────────────────────────
function FilterSelect({ label, value, onChange, options }: {
    label: string; value: string; onChange: (v: string) => void;
    options: { value: string; label: string }[];
}) {
    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" as const }}>
                {label}
            </span>
            <div style={{ position: "relative" }}>
                <select value={value} onChange={e => onChange(e.target.value)}
                    style={{
                        width: "100%", appearance: "none", WebkitAppearance: "none",
                        background: "transparent", border: `1px solid ${T.border}`,
                        color: value === "all" ? T.textDim : T.text,
                        fontFamily: T.mono, fontSize: 10, fontWeight: 500,
                        padding: "7px 28px 7px 10px", outline: "none", cursor: "pointer",
                        letterSpacing: "0.04em",
                    }}>
                    {options.map(o => <option key={o.value} value={o.value} style={{ background: "var(--card-bg)" }}>{o.label}</option>)}
                </select>
                <ChevronDown size={10} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", color: T.textDim, pointerEvents: "none" }} />
            </div>
        </div>
    );
}

// ─── Col Header ──────────────────────────────────────────────────────────────
function ColHeader({ children, align = "left" }: { children: React.ReactNode; align?: "left" | "right" | "center" }) {
    return (
        <th style={{
            padding: "10px 16px", textAlign: align as any,
            fontFamily: T.mono, fontSize: 8, fontWeight: 600,
            letterSpacing: "0.14em", textTransform: "uppercase" as const,
            color: T.textDim, borderBottom: `1px solid ${T.border}`,
            whiteSpace: "nowrap",
        }}>
            {children}
        </th>
    );
}

// ─── Filter Tag ──────────────────────────────────────────────────────────────
function FilterTag({ label, color }: { label: string; color: string }) {
    return (
        <span style={{
            display: "inline-flex", alignItems: "center", gap: 5,
            padding: "3px 10px",
            border: `1px solid ${color}28`, color,
            fontFamily: T.mono, fontSize: 9, fontWeight: 500, letterSpacing: "0.06em",
        }}>
            {label}
        </span>
    );
}

// ═══════════════════════════════ MAIN PAGE ════════════════════════════════════
export default function ProspectsPage() {
    const router = useRouter();
    const { user } = useAuth();
    const isFree = !user?.is_pro;
    const [query, setQuery] = useState("");
    const [searchMode, setSearchMode] = useState<"nlp" | "name">("nlp");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [results, setResults] = useState<ProspectLead[]>([]);
    const [extracted, setExtracted] = useState<QueryExtracted>({ industries: [], locations: [], sizes: [], funding: [], needs: [] });
    const [selectedEntityType, setSelectedEntityType] = useState("all");
    const [selectedIndustry, setSelectedIndustry] = useState("all");
    const [selectedLocation, setSelectedLocation] = useState("all");
    const [selectedSize, setSelectedSize] = useState("all");
    const [selectedStage, setSelectedStage] = useState("all");
    const [sortBy, setSortBy] = useState("score_desc");
    const [currentPage, setCurrentPage] = useState(1);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);

    const toggleSelect = (id: string) => {
        setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
    };

    const toggleSelectAll = (pageLeads: ProspectLead[]) => {
        const pageIds = pageLeads.map(p => p.id);
        const allSelected = pageIds.every(id => selectedIds.includes(id));
        if (allSelected) {
            setSelectedIds(prev => prev.filter(id => !pageIds.includes(id)));
        } else {
            setSelectedIds(prev => Array.from(new Set([...prev, ...pageIds])));
        }
    };

    const exportSelectedCSV = () => {
        if (!selectedIds.length) return;
        const selectedLeads = sortedResults.filter(p => selectedIds.includes(p.id));
        const headers = ["Name", "Type", "Industry", "Location", "Size", "Funding", "Website", "Score", "AI Insight"];
        const rows = selectedLeads.map(p => [
            p.name, p.entity_type === "people" ? "Individual" : "Company",
            p.industry, p.location, p.size, p.funding_stage, p.website, `${p.lead_score}%`,
            p.ai_insight.replace(/"/g, '""')
        ]);
        const csv = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map(r => r.map(v => `"${v}"`).join(","))].join("\n");
        const a = document.createElement("a");
        a.href = encodeURI(csv);
        a.download = `selected_prospects_${new Date().toISOString().split("T")[0]}.csv`;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
    };

    useEffect(() => { handleSearch(true, "all"); }, []);
    useEffect(() => { setCurrentPage(1); }, [query, searchMode, selectedEntityType, selectedIndustry, selectedLocation, selectedSize, selectedStage, sortBy]);

    const handleSearch = async (initial = false, entityType = selectedEntityType) => {
        setLoading(true); setError("");
        try {
            const modeParam = initial ? "nlp" : searchMode;
            const r = await apiFetch(`/prospects/discover?q=${encodeURIComponent(initial ? "" : query)}&entity_type=${entityType}&search_mode=${modeParam}`);
            const results = (r.results || []).map((p: ProspectLead) => ({ ...p, lead_score: p.lead_score ?? 0 }));
            setResults(results);
            setExtracted(r.query_extracted || { industries: [], locations: [], sizes: [], funding: [], needs: [] });
        } catch (e: any) { setError(e.message || "Unable to load prospects."); }
        finally { setLoading(false); }
    };

    const handleSearchModeChange = (mode: "nlp" | "name") => {
        setSearchMode(mode); setLoading(true); setError("");
        apiFetch(`/prospects/discover?q=${encodeURIComponent(query)}&entity_type=${selectedEntityType}&search_mode=${mode}`)
            .then(r => { const results = (r.results || []).map((p: ProspectLead) => ({ ...p, lead_score: p.lead_score ?? 0 })); setResults(results); setExtracted(r.query_extracted || { industries: [], locations: [], sizes: [], funding: [], needs: [] }); })
            .catch(e => setError(e.message || "Unable to load prospects."))
            .finally(() => setLoading(false));
    };

    const handleEntityTypeChange = (type: string) => { setSelectedEntityType(type); handleSearch(false, type); };

    const filteredResults = results.filter(p => {
        if (selectedEntityType !== "all" && p.entity_type !== selectedEntityType) return false;
        if (selectedIndustry !== "all" && p.industry !== selectedIndustry) return false;
        if (selectedLocation !== "all" && !p.location.toLowerCase().includes(selectedLocation.toLowerCase())) return false;
        if (selectedSize !== "all" && p.size !== selectedSize) return false;
        if (selectedStage !== "all" && p.funding_stage.toLowerCase() !== selectedStage.toLowerCase()) return false;
        return true;
    });

    const sortedResults = [...filteredResults].sort((a, b) => {
        if (sortBy === "score_desc") return b.lead_score - a.lead_score;
        if (sortBy === "size_desc") return (parseInt(b.size.split("-")[1] || b.size.replace("+", "")) || 0) - (parseInt(a.size.split("-")[1] || a.size.replace("+", "")) || 0);
        if (sortBy === "size_asc") return (parseInt(a.size.split("-")[0]) || 0) - (parseInt(b.size.split("-")[0]) || 0);
        return 0;
    });

    const totalPages = Math.max(1, Math.ceil(sortedResults.length / ITEMS_PER_PAGE));
    const paginatedResults = sortedResults.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

    const uniqueIndustries = Array.from(new Set(results.map(p => p.industry))).sort();
    const uniqueLocations  = Array.from(new Set(results.map(p => p.location.split(",")[0].trim()))).sort();
    const uniqueSizes      = Array.from(new Set(results.map(p => p.size))).sort();
    const uniqueStages     = Array.from(new Set(results.map(p => p.funding_stage))).sort();

    const hasActiveFilters = extracted.industries.length > 0 || extracted.locations.length > 0 || extracted.sizes.length > 0 || extracted.funding.length > 0;

    const exportCSV = () => {
        if (!sortedResults.length) return;
        const headers = ["Name", "Type", "Industry", "Location", "Size", "Funding", "Website", "Score", "AI Insight", "Decision Makers"];
        const rows = sortedResults.map(p => [
            p.name, p.entity_type === "people" ? "Individual" : "Company",
            p.industry, p.location, p.size, p.funding_stage, p.website, `${p.lead_score}%`,
            p.ai_insight.replace(/"/g, '""'),
            p.decision_makers.map(dm => `${dm.name} (${dm.role} - ${dm.email})`).join(" | ")
        ]);
        const csv = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map(r => r.map(v => `"${v}"`).join(","))].join("\n");
        const a = document.createElement("a");
        a.href = encodeURI(csv);
        a.download = `prospects_${new Date().toISOString().split("T")[0]}.csv`;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
    };

    // ── Shared styles ──
    const borderLine  = `1px solid ${T.border}`;
    const borderStrong = `1px solid ${T.borderStrong}`;

    return (
        <DashboardLayout>
            <ToastProvider />
            {/* DM Mono font — same as MarketPage */}
            <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&display=swap');`}</style>

            <div style={{ maxWidth: 1600, margin: "0 auto", padding: "28px 24px 80px", display: "flex", gap: 24 }}>

                {/* ── Left Sidebar: Apollo.io Filters ── */}
                <div style={{ width: 280, flexShrink: 0, borderRight: borderLine, paddingRight: 24, display: "flex", flexDirection: "column", gap: 24 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: borderLine, paddingBottom: 14 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <Filter size={14} style={{ color: T.gold }} />
                            <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 600, letterSpacing: "0.1em", color: T.text, textTransform: "uppercase" }}>Search Filters</span>
                        </div>
                        <button onClick={() => { setSelectedIndustry("all"); setSelectedLocation("all"); setSelectedSize("all"); setSelectedStage("all"); setSelectedEntityType("all"); }}
                            style={{ background: "transparent", border: "none", fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "#C46A6A", cursor: "pointer" }}>
                            Clear
                        </button>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                        {/* Entity Type / Segment */}
                        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                            <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                Segment / Type
                            </span>
                            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                {([
                                    { value: "all", label: "All Prospects" },
                                    { value: "people", label: "Individuals" },
                                    { value: "organization", label: "Companies" }
                                ] as const).map(opt => (
                                    <label key={opt.value} style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: T.mono, fontSize: 10, color: selectedEntityType === opt.value ? T.text : T.textMuted, cursor: "pointer", userSelect: "none" }}>
                                        <input type="radio" name="entity_type" checked={selectedEntityType === opt.value} onChange={() => handleEntityTypeChange(opt.value)} style={{ accentColor: T.gold }} />
                                        {opt.label}
                                    </label>
                                ))}
                            </div>
                        </div>

                        {/* Industry */}
                        <FilterSelect label="Industry" value={selectedIndustry} onChange={setSelectedIndustry}
                            options={[{ value: "all", label: "All Industries" }, ...uniqueIndustries.map(v => ({ value: v, label: v }))]} />

                        {/* Location */}
                        <FilterSelect label="Location" value={selectedLocation} onChange={setSelectedLocation}
                            options={[{ value: "all", label: "All Locations" }, ...uniqueLocations.map(v => ({ value: v, label: v }))]} />

                        {/* Company Size */}
                        <FilterSelect label="Company Size" value={selectedSize} onChange={setSelectedSize}
                            options={[{ value: "all", label: "All Sizes" }, ...uniqueSizes.map(v => ({ value: v, label: `${v} employees` }))]} />

                        {/* Funding Stage */}
                        <FilterSelect label="Funding Stage" value={selectedStage} onChange={setSelectedStage}
                            options={[{ value: "all", label: "All Stages" }, ...uniqueStages.map(v => ({ value: v, label: v }))]} />
                    </div>
                </div>

                {/* ── Right Panel: Search & Results Table ── */}
                <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 20 }}>

                    {/* Page Title & Statistics */}
                    <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 12, borderBottom: borderLine, paddingBottom: 16 }}>
                        <div>
                            <p style={{ fontFamily: T.mono, fontSize: 9, color: T.gold, letterSpacing: "0.18em", textTransform: "uppercase", marginBottom: 6 }}>
                                FOUNDERHQ · PROSPECTS
                            </p>
                            <h1 style={{ fontSize: 22, fontWeight: 600, color: T.text, margin: 0, letterSpacing: "-0.02em" }}>
                                Lead Search Engine
                            </h1>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, letterSpacing: "0.1em" }}>
                                {sortedResults.length} leads found
                            </span>
                            <button onClick={exportCSV} disabled={!sortedResults.length}
                                style={{
                                    display: "flex", alignItems: "center", gap: 7,
                                    padding: "7px 16px", background: "transparent",
                                    border: `1px solid ${T.goldBorder}`, color: T.gold,
                                    fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                    letterSpacing: "0.12em", textTransform: "uppercase",
                                    cursor: sortedResults.length ? "pointer" : "not-allowed",
                                    opacity: sortedResults.length ? 1 : 0.35, transition: "all 0.15s",
                                }}
                                onMouseEnter={e => { if (sortedResults.length) (e.currentTarget as HTMLButtonElement).style.background = T.goldMuted; }}
                                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                            >
                                <Download size={11} />
                                Export CSV
                            </button>
                        </div>
                    </div>

                    {/* Search Controllers */}
                    <div style={{ border: borderLine, padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
                        {/* Mode toggle */}
                        <div style={{ display: "flex", gap: 0, borderBottom: borderLine }}>
                            {([
                                { key: "nlp",  label: "AI Intent Search" },
                                { key: "name", label: "Direct Name Search" },
                            ] as const).map(({ key, label }) => (
                                <button key={key} type="button" onClick={() => handleSearchModeChange(key)}
                                    style={{
                                        padding: "8px 18px", background: "transparent", border: "none",
                                        borderBottom: searchMode === key ? `1px solid ${T.gold}` : "1px solid transparent",
                                        marginBottom: -1, cursor: "pointer",
                                        fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                        letterSpacing: "0.12em", textTransform: "uppercase",
                                        color: searchMode === key ? T.gold : T.textDim,
                                    }}>
                                    {label}
                                </button>
                            ))}
                        </div>

                        {/* Search Input Row */}
                        <div style={{ display: "flex", gap: 8 }}>
                            <div style={{ flex: 1, position: "relative" }}>
                                <Search size={13} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: T.textDim, pointerEvents: "none" }} />
                                <input type="text" value={query} onChange={e => setQuery(e.target.value)}
                                    onKeyDown={e => e.key === "Enter" && handleSearch()}
                                    placeholder={searchMode === "nlp" ? "e.g. SaaS companies in California with Series A funding…" : "Search by company or person name…"}
                                    style={{
                                        width: "100%", paddingLeft: 36, paddingRight: 14, paddingTop: 9, paddingBottom: 9,
                                        background: "transparent", border: borderLine,
                                        fontFamily: T.mono, fontSize: 11, color: T.text,
                                        outline: "none", letterSpacing: "0.02em",
                                    }} />
                            </div>
                            <div style={{ width: 140 }}>
                                <select value={sortBy} onChange={e => setSortBy(e.target.value)}
                                    style={{
                                        width: "100%", appearance: "none", WebkitAppearance: "none",
                                        background: "transparent", border: borderLine,
                                        color: T.text, fontFamily: T.mono, fontSize: 10,
                                        padding: "9px 28px 9px 10px", outline: "none", cursor: "pointer",
                                    }}>
                                    <option value="score_desc" style={{ background: "var(--card-bg)" }}>Score ↓</option>
                                    <option value="size_desc" style={{ background: "var(--card-bg)" }}>Size ↓</option>
                                    <option value="size_asc" style={{ background: "var(--card-bg)" }}>Size ↑</option>
                                </select>
                            </div>
                            <button onClick={() => handleSearch()} disabled={loading}
                                style={{
                                    padding: "9px 22px", background: "transparent",
                                    border: `1px solid ${T.up}50`, color: T.up,
                                    fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                    letterSpacing: "0.12em", textTransform: "uppercase",
                                    cursor: loading ? "not-allowed" : "pointer", opacity: loading ? 0.5 : 1,
                                    transition: "all 0.15s",
                                }}
                                onMouseEnter={e => { if (!loading) (e.currentTarget as HTMLButtonElement).style.background = T.upBg; }}
                                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                            >
                                Search
                            </button>
                            <button onClick={() => handleSearch(true)} disabled={loading}
                                style={{
                                    padding: "9px 12px", background: "transparent", border: borderLine,
                                    color: T.textDim, cursor: loading ? "not-allowed" : "pointer",
                                    display: "flex", alignItems: "center", transition: "all 0.15s",
                                }}
                                title="Reset Search"
                                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.borderStrong; (e.currentTarget as HTMLButtonElement).style.color = T.text; }}
                                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.border; (e.currentTarget as HTMLButtonElement).style.color = T.textDim; }}
                            >
                                <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
                            </button>
                        </div>

                        {/* Active NLP Extracted Filter Tags */}
                        {hasActiveFilters && (
                            <div style={{ paddingTop: 12, borderTop: borderLine }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                    <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, letterSpacing: "0.12em", textTransform: "uppercase" }}>Filters:</span>
                                    {extracted.industries.map(v => <FilterTag key={v} label={v} color="#5B8FE8" />)}
                                    {extracted.locations.map(v  => <FilterTag key={v} label={v} color="#9B7FE8" />)}
                                    {extracted.sizes.map(v     => <FilterTag key={v} label={v} color={T.gold} />)}
                                    {extracted.funding.map(v   => <FilterTag key={v} label={v} color={T.up} />)}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Bulk Selection Actions Bar */}
                    {selectedIds.length > 0 && (
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 16px", border: `1px solid ${T.goldBorder}`, background: T.goldMuted }}>
                            <span style={{ fontFamily: T.mono, fontSize: 10, color: T.gold, fontWeight: 600 }}>
                                {selectedIds.length} lead{selectedIds.length > 1 ? 's' : ''} selected
                            </span>
                            <div style={{ display: "flex", gap: 8 }}>
                                <button onClick={exportSelectedCSV}
                                    style={{
                                        display: "flex", alignItems: "center", gap: 6,
                                        padding: "6px 12px", background: "transparent", border: `1px solid ${T.gold}`,
                                        color: T.gold, fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                        letterSpacing: "0.08em", textTransform: "uppercase", cursor: "pointer"
                                    }}>
                                    <Download size={10} /> Export Selected
                                </button>
                                <button onClick={() => setSelectedIds([])}
                                    style={{
                                        padding: "6px 12px", background: "transparent", border: borderLine,
                                        color: T.textDim, fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                        letterSpacing: "0.08em", textTransform: "uppercase", cursor: "pointer"
                                    }}>
                                    Clear Selection
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Error Alerts */}
                    {error && (
                        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", border: `1px solid #C46A6A40`, color: "#C46A6A" }}>
                            <AlertCircle size={14} style={{ flexShrink: 0 }} />
                            <div>
                                <p style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 600, margin: "0 0 2px", letterSpacing: "0.06em" }}>Error</p>
                                <p style={{ fontFamily: T.mono, fontSize: 9, margin: 0, color: "#C46A6A90" }}>{error}</p>
                            </div>
                        </div>
                    )}

                    {/* Loading Desk */}
                    {loading && (
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "80px 0", border: borderLine, gap: 14 }}>
                            <RefreshCw size={20} style={{ color: T.gold }} className="animate-spin" />
                            <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, letterSpacing: "0.12em", textTransform: "uppercase" }}>
                                Querying platform database...
                            </span>
                        </div>
                    )}

                    {/* Empty Desk */}
                    {!loading && sortedResults.length === 0 && !error && (
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "80px 0", border: borderLine, gap: 12 }}>
                            <Building size={22} style={{ color: T.textDim }} />
                            <p style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 600, color: T.textMuted, letterSpacing: "0.1em", textTransform: "uppercase", margin: 0 }}>
                                No prospects found
                            </p>
                            <p style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textAlign: "center", maxWidth: 380, lineHeight: 1.7, margin: 0 }}>
                                Modify sidebar filters or enter a natural language search query to locate active prospects.
                            </p>
                        </div>
                    )}

                    {/* Results Table (Apollo-like format) */}
                    {!loading && sortedResults.length > 0 && (
                        <div style={{ border: borderLine, overflow: "hidden", background: T.card }}>
                            <div style={{ overflowX: "auto" }}>
                                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 920 }}>
                                    <thead>
                                        <tr>
                                            <th style={{ padding: "10px 16px", borderBottom: `1px solid ${T.border}`, width: 34, textAlign: "center" }}>
                                                <input type="checkbox"
                                                    checked={paginatedResults.length > 0 && paginatedResults.every(p => selectedIds.includes(p.id))}
                                                    onChange={() => toggleSelectAll(paginatedResults)}
                                                    style={{ accentColor: T.gold, cursor: "pointer" }} />
                                            </th>
                                            <ColHeader>Prospect / Lead</ColHeader>
                                            <ColHeader>Contacts</ColHeader>
                                            <ColHeader>Industry</ColHeader>
                                            <ColHeader>Location</ColHeader>
                                            <ColHeader>Employees</ColHeader>
                                            <ColHeader>Stage</ColHeader>
                                            <ColHeader align="center">Match %</ColHeader>
                                            <ColHeader align="right">Actions</ColHeader>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {paginatedResults.map((p) => {
                                            const isSelected = selectedIds.includes(p.id);
                                            return (
                                                <tr key={p.id}
                                                    style={{ borderBottom: borderLine, background: isSelected ? T.goldMuted : "transparent", transition: "background 0.12s" }}
                                                    onMouseEnter={e => { if (!isSelected) e.currentTarget.style.background = "var(--surface-1)"; }}
                                                    onMouseLeave={e => { if (!isSelected) e.currentTarget.style.background = "transparent"; }}
                                                >
                                                    {/* Checkbox Select */}
                                                    <td style={{ padding: "14px 16px", textAlign: "center" }}>
                                                        <input type="checkbox"
                                                            checked={isSelected}
                                                            onChange={() => toggleSelect(p.id)}
                                                            style={{ accentColor: T.gold, cursor: "pointer" }} />
                                                    </td>

                                                    {/* Name, Type & Recommended badge */}
                                                    <td style={{ padding: "14px 16px" }} onClick={() => router.push(`/prospects/${p.id}?q=${encodeURIComponent(query)}`)}>
                                                        <div style={{ display: "flex", alignItems: "center", gap: 12, cursor: "pointer" }}>
                                                            <EntityBadge type={p.entity_type} name={p.name} />
                                                            <div style={{ minWidth: 0 }}>
                                                                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 3 }}>
                                                                    <span style={{ fontSize: 12, fontWeight: 600, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 160 }}>
                                                                        {p.name}
                                                                    </span>
                                                                    {p.is_personalized && (
                                                                        <span style={{
                                                                            fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.06em",
                                                                            textTransform: "uppercase", padding: "1px 5px", border: `1px solid ${T.goldBorder}`, color: T.gold, background: T.goldMuted
                                                                        }}>
                                                                            Recommended
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <p style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, margin: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 200 }}>
                                                                    {p.description}
                                                                </p>
                                                            </div>
                                                        </div>
                                                    </td>

                                                    {/* Contact Actions (Direct in table) */}
                                                    <td style={{ padding: "14px 16px" }}>
                                                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                                            {/* Website */}
                                                            <a href={p.website} target="_blank" rel="noopener noreferrer"
                                                                style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 24, height: 24, border: borderLine, color: T.textDim, transition: "all 0.15s" }}
                                                                title="Visit Website"
                                                            >
                                                                <Globe size={11} />
                                                            </a>

                                                            {/* Email */}
                                                            <button onClick={e => { e.stopPropagation(); if (isFree) { router.push("/billing"); } else { window.location.href = `mailto:${p.contact_email || 'hello@company.com'}`; } }}
                                                                style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 24, height: 24, border: isFree ? `1px dashed ${T.neutral}` : borderLine, color: isFree ? T.textDim : T.gold, background: "transparent", cursor: "pointer", transition: "all 0.15s" }}
                                                                title={isFree ? "Email Locked (Upgrade to Pro)" : `Send email to: ${p.contact_email || 'hello@company.com'}`}
                                                            >
                                                                {isFree ? <Lock size={10} style={{ opacity: 0.5 }} /> : <Mail size={11} />}
                                                            </button>

                                                            {/* LinkedIn */}
                                                            <button onClick={e => { e.stopPropagation(); if (isFree) { router.push("/billing"); } else { window.open(p.linkedin || 'https://linkedin.com', '_blank'); } }}
                                                                style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 24, height: 24, border: isFree ? `1px dashed ${T.neutral}` : borderLine, color: isFree ? T.textDim : T.gold, background: "transparent", cursor: "pointer", transition: "all 0.15s" }}
                                                                title={isFree ? "LinkedIn Locked (Upgrade to Pro)" : "Visit LinkedIn profile"}
                                                            >
                                                                {isFree ? <Lock size={10} style={{ opacity: 0.5 }} /> : <Linkedin size={11} />}
                                                            </button>

                                                            {/* Huddle Call */}
                                                            <button onClick={e => { e.stopPropagation(); if (isFree) { router.push("/billing"); } else { router.push("/huddle"); } }}
                                                                style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 24, height: 24, border: isFree ? `1px dashed ${T.neutral}` : borderLine, color: isFree ? T.textDim : T.gold, background: "transparent", cursor: "pointer", transition: "all 0.15s" }}
                                                                title={isFree ? "Huddle Pipeline Locked (Upgrade to Pro)" : "Initiate Consultation"}
                                                            >
                                                                {isFree ? <Lock size={10} style={{ opacity: 0.5 }} /> : <CalendarDays size={11} />}
                                                            </button>
                                                        </div>
                                                    </td>

                                                    {/* Industry */}
                                                    <td style={{ padding: "14px 16px" }}>
                                                        <span style={{ fontFamily: T.mono, fontSize: 10, color: T.textMuted }}>{p.industry}</span>
                                                    </td>

                                                    {/* Location */}
                                                    <td style={{ padding: "14px 16px" }}>
                                                        <span style={{ fontFamily: T.mono, fontSize: 10, color: T.textMuted }}>{p.location}</span>
                                                    </td>

                                                    {/* Company Size */}
                                                    <td style={{ padding: "14px 16px" }}>
                                                        <span style={{ fontFamily: T.mono, fontSize: 10, color: T.textMuted }}>{p.size}</span>
                                                    </td>

                                                    {/* Funding Stage */}
                                                    <td style={{ padding: "14px 16px" }}>
                                                        <span style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 500, letterSpacing: "0.06em", color: T.gold, border: `1px solid ${T.goldBorder}`, padding: "2px 8px" }}>
                                                            {p.funding_stage}
                                                        </span>
                                                    </td>

                                                    {/* Score */}
                                                    <td style={{ padding: "14px 16px", textAlign: "center" }}>
                                                        <ScoreMeter score={p.lead_score} />
                                                    </td>

                                                    {/* View button */}
                                                    <td style={{ padding: "14px 16px", textAlign: "right" }}>
                                                        <button onClick={() => router.push(`/prospects/${p.id}?q=${encodeURIComponent(query)}`)}
                                                            style={{
                                                                padding: "5px 14px", background: "transparent", border: borderLine,
                                                                color: T.textMuted, fontFamily: T.mono,
                                                                fontSize: 9, letterSpacing: "0.1em", textTransform: "uppercase",
                                                                cursor: "pointer", transition: "all 0.15s",
                                                            }}
                                                            onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.gold; (e.currentTarget as HTMLButtonElement).style.color = T.gold; }}
                                                            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.border; (e.currentTarget as HTMLButtonElement).style.color = T.textMuted; }}
                                                        >
                                                            View
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            {/* Pagination */}
                            {totalPages > 1 && (
                                <div style={{ borderTop: borderLine, padding: "14px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                                    <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, letterSpacing: "0.06em" }}>
                                        {(currentPage - 1) * ITEMS_PER_PAGE + 1}–{Math.min(currentPage * ITEMS_PER_PAGE, sortedResults.length)} of {sortedResults.length} prospects
                                    </span>
                                    <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                                        <button disabled={currentPage === 1} onClick={() => setCurrentPage(p => Math.max(p - 1, 1))}
                                            style={{
                                                padding: "5px 12px", background: "transparent", border: borderLine,
                                                color: T.textDim, fontFamily: T.mono, fontSize: 9, letterSpacing: "0.1em",
                                                textTransform: "uppercase", cursor: currentPage === 1 ? "not-allowed" : "pointer",
                                                opacity: currentPage === 1 ? 0.3 : 1,
                                            }}>
                                            ← Prev
                                        </button>
                                        {Array.from({ length: Math.min(totalPages, 5) }).map((_, idx) => {
                                            let pg = idx + 1;
                                            if (totalPages > 5 && currentPage > 3) pg = currentPage - 2 + idx;
                                            if (pg > totalPages) return null;
                                            const active = pg === currentPage;
                                            return (
                                                <button key={pg} onClick={() => setCurrentPage(pg)}
                                                    style={{
                                                        width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center",
                                                        background: active ? T.goldMuted : "transparent",
                                                        border: active ? `1px solid ${T.goldBorder}` : borderLine,
                                                        color: active ? T.gold : T.textDim,
                                                        fontFamily: T.mono, fontSize: 10, fontWeight: 500, cursor: "pointer",
                                                    }}>
                                                    {pg}
                                                </button>
                                            );
                                        })}
                                        <button disabled={currentPage === totalPages} onClick={() => setCurrentPage(p => Math.min(p + 1, totalPages))}
                                            style={{
                                                padding: "5px 12px", background: "transparent", border: borderLine,
                                                color: T.textDim, fontFamily: T.mono, fontSize: 9, letterSpacing: "0.1em",
                                                textTransform: "uppercase", cursor: currentPage === totalPages ? "not-allowed" : "pointer",
                                                opacity: currentPage === totalPages ? 0.3 : 1,
                                            }}>
                                            Next →
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </DashboardLayout>
    );
}