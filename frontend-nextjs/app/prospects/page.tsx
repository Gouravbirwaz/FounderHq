"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import {
    Search, Building, Users, Download, Filter,
    RefreshCw, AlertCircle, UserCheck, Globe, ChevronDown, X,
    Mail, Linkedin, Lock, CalendarDays, UploadCloud, Plus, UserPlus,
    FileText, Check, Loader2, Sparkles, Trash2, Database
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { ToastProvider, toast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { APP_THEME } from "@/lib/theme";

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

// ─── Design Tokens (Matched with founderhq_app AppTheme) ──────────────────────
const T = {
    gold:         APP_THEME.accent,
    goldMuted:    APP_THEME.accentSoft,
    goldBorder:   APP_THEME.accentBorder,
    up:           APP_THEME.up,
    upBg:         APP_THEME.upBg,
    warn:         APP_THEME.warn,
    warnBg:       APP_THEME.warnBg,
    neutral:      APP_THEME.neutral,
    neutralBg:    APP_THEME.neutralBg,
    text:         APP_THEME.text,
    textMuted:    APP_THEME.textMuted,
    textDim:      APP_THEME.textDim,
    border:       APP_THEME.border,
    borderStrong: APP_THEME.borderStrong,
    surface:      APP_THEME.surface,
    card:         APP_THEME.card,
    mono:         APP_THEME.mono,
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
            border: `1px solid color-mix(in srgb, ${color} 19%, transparent)`, borderRadius: 12, background: `color-mix(in srgb, ${color} 5%, transparent)`,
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
                        background: "transparent", border: `1px solid ${T.border}`, borderRadius: 12,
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
            border: `1px solid color-mix(in srgb, ${color} 16%, transparent)`, borderRadius: 8, color,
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

    // Lead Ingestion State (Apollo, CSV & Manual)
    const [showAddModal, setShowAddModal]       = useState(false);
    const [modalTab, setModalTab]               = useState<"apollo" | "csv" | "single">("apollo");
    const [isSubmitting, setIsSubmitting]       = useState(false);

    // Apollo DB Pull State
    const [apolloQuery, setApolloQuery]         = useState("");
    const [apolloIndustry, setApolloIndustry]   = useState("all");
    const [apolloLocation, setApolloLocation]   = useState("all");
    const [apolloStage, setApolloStage]         = useState("all");
    const [apolloResults, setApolloResults]     = useState<any[]>([]);
    const [apolloLoading, setApolloLoading]     = useState(false);
    const [apolloPulling, setApolloPulling]     = useState(false);
    const [selectedApolloIds, setSelectedApolloIds] = useState<string[]>([]);

    // Single lead manual input state
    const [singleName, setSingleName]           = useState("");
    const [singlePhone, setSinglePhone]         = useState("");
    const [singleEmail, setSingleEmail]         = useState("");
    const [singleCompany, setSingleCompany]     = useState("");
    const [singleIndustry, setSingleIndustry]   = useState("");
    const [singleLocation, setSingleLocation]   = useState("");
    const [singleStage, setSingleStage]         = useState("");
    const [singleSize, setSingleSize]           = useState("");
    const [singleWebsite, setSingleWebsite]     = useState("");
    const [singleDetails, setSingleDetails]     = useState("");

    // CSV input state
    const [csvFileName, setCsvFileName]         = useState("");
    const [csvParsedRows, setCsvParsedRows]     = useState<any[]>([]);
    const [csvError, setCsvError]               = useState<string | null>(null);
    const [isDragging, setIsDragging]           = useState(false);

    const parseCSVText = (text: string) => {
        setCsvError("");
        if (!text.trim()) {
            setCsvError("The CSV file is empty.");
            return;
        }
        const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
        if (lines.length < 2) {
            setCsvError("CSV must contain at least a header row and one data row.");
            return;
        }

        const headers = lines[0].split(",").map(h => h.trim().toLowerCase().replace(/^["']|["']$/g, ""));
        const ni = headers.findIndex(h => h === "name" || h.includes("name") || h === "lead" || h === "prospect");
        const pi = headers.findIndex(h => h === "phone" || h.includes("phone") || h === "mobile" || h === "contact");
        const ei = headers.findIndex(h => h === "email" || h.includes("email") || h === "mail");
        const ci = headers.findIndex(h => h.includes("company") || h.includes("organization") || h === "startup" || h === "firm");
        const ii = headers.findIndex(h => h.includes("industry") || h.includes("sector") || h === "category");
        const li = headers.findIndex(h => h.includes("location") || h.includes("city") || h.includes("country"));
        const si = headers.findIndex(h => h.includes("stage") || h.includes("round") || h === "funding");
        const tzi = headers.findIndex(h => h.includes("size") || h.includes("employees") || h.includes("headcount"));
        const wi = headers.findIndex(h => h.includes("website") || h.includes("site") || h === "url");
        const di = headers.findIndex(h => h.includes("detail") || h.includes("note") || h.includes("info") || h.includes("description") || h.includes("summary"));

        if (ni === -1 || pi === -1) {
            setCsvError("CSV must include 'name' and 'phone' columns (e.g. name, phone, company, email, industry, location, stage).");
            return;
        }

        const payload: any[] = [];
        for (let i = 1; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line) continue;
            const cols = line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/).map(c => c.trim().replace(/^["']|["']$/g, ""));
            if (cols[ni] && cols[pi]) {
                payload.push({
                    name: cols[ni],
                    phone: cols[pi],
                    company: ci !== -1 && cols[ci] ? cols[ci] : "Unknown Company",
                    email: ei !== -1 && cols[ei] ? cols[ei] : null,
                    industry: ii !== -1 && cols[ii] ? cols[ii] : null,
                    country: li !== -1 && cols[li] ? cols[li] : null,
                    startup_stage: si !== -1 && cols[si] ? cols[si] : null,
                    details: di !== -1 && cols[di] ? cols[di] : null,
                    website_url: wi !== -1 && cols[wi] ? cols[wi] : null,
                    team_size: tzi !== -1 && cols[tzi] ? parseInt(cols[tzi].replace(/\D/g, "")) || null : null,
                });
            }
        }

        if (payload.length === 0) {
            setCsvError("No valid rows found with both 'name' and 'phone' populated.");
            return;
        }

        setCsvParsedRows(payload);
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setCsvFileName(file.name);
        const reader = new FileReader();
        reader.onload = (evt) => {
            const text = evt.target?.result as string;
            parseCSVText(text);
        };
        reader.readAsText(file);
    };

    const handleUploadCsv = async () => {
        if (!csvParsedRows.length) return;
        setIsSubmitting(true);
        try {
            await apiFetch("/prospects/leads/bulk", {
                method: "POST",
                body: JSON.stringify({ leads: csvParsedRows })
            });
            toast("success", "Leads Imported", `${csvParsedRows.length} prospects successfully added.`);
            setShowAddModal(false);
            setCsvParsedRows([]);
            setCsvFileName("");
            setCsvError("");
            await handleSearch(false);
        } catch (err: any) {
            toast("error", "Import Failed", err.message || "Failed to import leads from CSV.");
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleAddSingleLead = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!singleName.trim() || !singlePhone.trim()) {
            toast("error", "Required Fields", "Name and Phone are required.");
            return;
        }
        setIsSubmitting(true);
        try {
            await apiFetch("/prospects/leads", {
                method: "POST",
                body: JSON.stringify({
                    name: singleName.trim(),
                    phone: singlePhone.trim(),
                    company: singleCompany.trim() || "Unknown Company",
                    email: singleEmail.trim() || null,
                    industry: singleIndustry.trim() || null,
                    country: singleLocation.trim() || null,
                    startup_stage: singleStage.trim() || null,
                    details: singleDetails.trim() || null,
                    website_url: singleWebsite.trim() || null,
                    team_size: singleSize.trim() ? parseInt(singleSize.replace(/\D/g, "")) || null : null,
                })
            });
            toast("success", "Lead Saved", `${singleName} successfully added to prospects.`);
            setShowAddModal(false);
            setSingleName("");
            setSinglePhone("");
            setSingleEmail("");
            setSingleCompany("");
            setSingleIndustry("");
            setSingleLocation("");
            setSingleStage("");
            setSingleSize("");
            setSingleWebsite("");
            setSingleDetails("");
            await handleSearch(false);
        } catch (err: any) {
            toast("error", "Save Failed", err.message || "Failed to save prospect lead.");
        } finally {
            setIsSubmitting(false);
        }
    };

    const downloadSampleCSV = () => {
        const headers = "name,phone,company,email,industry,location,stage,size,website,details\n";
        const sample1 = "Arjun Patel,+91 98765 43210,ZetaTech AI,arjun@zetatech.ai,AI & DeepTech,Bengaluru,Seed,15,https://zetatech.ai,Building Indic language LLMs\n";
        const sample2 = "Priya Rao,+91 91234 56789,Kavach Health,priya@kavach.io,HealthTech,Hyderabad,Pre-Seed,8,https://kavach.io,Digital healthcare diagnostics platform\n";
        const blob = new Blob([headers + sample1 + sample2], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "founderhq_sample_leads.csv";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    };

    // ── Apollo DB Pull Handlers ───────────────────────────────────────────────
    const handleSearchApollo = async (customQ?: string) => {
        const queryToSearch = customQ !== undefined ? customQ : apolloQuery;
        setApolloLoading(true);
        try {
            const params = new URLSearchParams();
            if (queryToSearch) params.append("q", queryToSearch);
            if (apolloIndustry !== "all") params.append("industry", apolloIndustry);
            if (apolloLocation !== "all") params.append("location", apolloLocation);
            if (apolloStage !== "all") params.append("stage", apolloStage);
            params.append("limit", "25");

            const res = await apiFetch(`/prospects/apollo/search?${params.toString()}`);
            const fetchedLeads = res.leads || [];
            setApolloResults(fetchedLeads);
            // Pre-select all leads that are not already saved
            setSelectedApolloIds(fetchedLeads.filter((l: any) => !l.already_saved).map((l: any) => l.id));
        } catch (err: any) {
            toast("error", "Apollo Search Failed", err.message || "Failed to search Apollo database.");
        } finally {
            setApolloLoading(false);
        }
    };

    const handlePullApolloLeads = async () => {
        if (!selectedApolloIds.length) {
            toast("error", "No Selection", "Please select at least one Apollo lead to pull.");
            return;
        }
        setApolloPulling(true);
        try {
            const leadsToPull = apolloResults.filter((l: any) => selectedApolloIds.includes(l.id));
            const res = await apiFetch("/prospects/apollo/pull", {
                method: "POST",
                body: JSON.stringify({
                    query: apolloQuery || query || "Apollo Search",
                    leads: leadsToPull
                })
            });
            toast("success", "Leads Pulled from Apollo", res.message || `${res.pulled_count} leads successfully saved into your prospects pool.`);
            setShowAddModal(false);
            setApolloResults([]);
            setSelectedApolloIds([]);
            await handleSearch(false);
        } catch (err: any) {
            toast("error", "Pull Failed", err.message || "Failed to pull leads from Apollo.");
        } finally {
            setApolloPulling(false);
        }
    };

    const toggleSelectApolloLead = (id: string) => {
        setSelectedApolloIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
    };

    const toggleSelectAllApollo = () => {
        const selectable = apolloResults.filter((l: any) => !l.already_saved).map((l: any) => l.id);
        const allSelected = selectable.length > 0 && selectable.every(id => selectedApolloIds.includes(id));
        if (allSelected) {
            setSelectedApolloIds([]);
        } else {
            setSelectedApolloIds(selectable);
        }
    };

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

            <div style={{ maxWidth: 1600, margin: "0 auto", padding: "28px 24px 80px", display: "flex", flexDirection: "column", gap: 20 }}>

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
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, letterSpacing: "0.1em" }}>
                            {sortedResults.length} leads found
                        </span>
                        <button onClick={exportCSV} disabled={!sortedResults.length}
                            style={{
                                display: "flex", alignItems: "center", gap: 7,
                                padding: "7px 16px", background: "transparent",
                                border: `1px solid ${T.goldBorder}`, borderRadius: 12, color: T.gold,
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
                        <button
                            onClick={() => {
                                setApolloQuery(query);
                                setShowAddModal(true);
                                setModalTab("apollo");
                                if (query) handleSearchApollo(query);
                            }}
                            style={{
                                display: "flex", alignItems: "center", gap: 7,
                                padding: "7px 16px", background: "transparent",
                                border: `1px solid ${T.goldBorder}`, borderRadius: 12, color: T.gold,
                                fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                letterSpacing: "0.12em", textTransform: "uppercase",
                                cursor: "pointer", transition: "all 0.15s",
                            }}
                            onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = T.goldMuted; }}
                            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                        >
                            <Sparkles size={11} />
                            Pull from Apollo DB
                        </button>
                        <button
                            onClick={() => {
                                setShowAddModal(true);
                                setModalTab("csv");
                                setCsvError(null);
                            }}
                            style={{
                                display: "flex", alignItems: "center", gap: 7,
                                padding: "7px 16px", background: T.gold,
                                border: `1px solid ${T.gold}`, borderRadius: 12, color: "#000",
                                fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                letterSpacing: "0.12em", textTransform: "uppercase",
                                cursor: "pointer", transition: "all 0.15s",
                            }}
                            onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.opacity = "0.9"; }}
                            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.opacity = "1"; }}
                        >
                            <Plus size={12} strokeWidth={2.5} />
                            Add Leads
                        </button>
                    </div>
                </div>

                {/* ── Top Filters Bar: Apollo.io & Custom Filters (Horizontal Above Table) ── */}
                <div style={{ border: borderLine, borderRadius: 12, background: T.card, padding: "16px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: borderLine, paddingBottom: 10 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <Filter size={14} style={{ color: T.gold }} />
                            <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 600, letterSpacing: "0.1em", color: T.text, textTransform: "uppercase" }}>Search & Segmentation Filters</span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                            {(selectedIndustry !== "all" || selectedLocation !== "all" || selectedSize !== "all" || selectedStage !== "all" || selectedEntityType !== "all") && (
                                <span style={{ fontFamily: T.mono, fontSize: 9, color: T.gold, letterSpacing: "0.08em" }}>
                                    ● Filters active
                                </span>
                            )}
                            <button onClick={() => { setSelectedIndustry("all"); setSelectedLocation("all"); setSelectedSize("all"); setSelectedStage("all"); setSelectedEntityType("all"); }}
                                style={{ background: "transparent", border: "none", fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "#EF4444", cursor: "pointer" }}>
                                Clear All
                            </button>
                        </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 16, alignItems: "flex-end" }}>
                        {/* Entity Type / Segment */}
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                Segment / Type
                            </span>
                            <div style={{ display: "flex", gap: 12, height: 32, alignItems: "center" }}>
                                {([
                                    { value: "all", label: "All" },
                                    { value: "people", label: "Individuals" },
                                    { value: "organization", label: "Companies" }
                                ] as const).map(opt => (
                                    <label key={opt.value} style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: T.mono, fontSize: 10, color: selectedEntityType === opt.value ? T.text : T.textMuted, cursor: "pointer", userSelect: "none" }}>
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

                {/* ── Main Panel: Search & Results Table ── */}
                <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 20 }}>

                    {/* Search Controllers */}
                    <div style={{ border: borderLine, borderRadius: 14, padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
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
                                        background: "transparent", border: borderLine, borderRadius: 12,
                                        fontFamily: T.mono, fontSize: 11, color: T.text,
                                        outline: "none", letterSpacing: "0.02em",
                                    }} />
                            </div>
                            <div style={{ width: 140 }}>
                                <select value={sortBy} onChange={e => setSortBy(e.target.value)}
                                    style={{
                                        width: "100%", appearance: "none", WebkitAppearance: "none",
                                        background: "transparent", border: borderLine, borderRadius: 12,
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
                                    border: `1px solid color-mix(in srgb, ${T.up} 31%, transparent)`, borderRadius: 12, color: T.up,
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
                            <button
                                type="button"
                                onClick={() => {
                                    setApolloQuery(query);
                                    setShowAddModal(true);
                                    setModalTab("apollo");
                                    if (query) handleSearchApollo(query);
                                }}
                                style={{
                                    padding: "9px 16px", background: "transparent",
                                    border: `1px solid ${T.goldBorder}`, borderRadius: 12, color: T.gold,
                                    fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                    letterSpacing: "0.12em", textTransform: "uppercase",
                                    cursor: "pointer", display: "flex", alignItems: "center", gap: 6,
                                    transition: "all 0.15s",
                                }}
                                title="Pull matching leads directly from Apollo DB based on user query"
                                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = T.goldMuted; }}
                                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                            >
                                <Sparkles size={11} />
                                Pull Apollo
                            </button>
                            <button onClick={() => handleSearch(true)} disabled={loading}
                                style={{
                                    padding: "9px 12px", background: "transparent", border: borderLine, borderRadius: 12,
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
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 16px", border: `1px solid ${T.goldBorder}`, borderRadius: 12, background: T.goldMuted }}>
                            <span style={{ fontFamily: T.mono, fontSize: 10, color: T.gold, fontWeight: 600 }}>
                                {selectedIds.length} lead{selectedIds.length > 1 ? 's' : ''} selected
                            </span>
                            <div style={{ display: "flex", gap: 8 }}>
                                <button onClick={exportSelectedCSV}
                                    style={{
                                        display: "flex", alignItems: "center", gap: 6,
                                        padding: "6px 12px", background: "transparent", border: `1px solid ${T.gold}`, borderRadius: 12,
                                        color: T.gold, fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                        letterSpacing: "0.08em", textTransform: "uppercase", cursor: "pointer"
                                    }}>
                                    <Download size={10} /> Export Selected
                                </button>
                                <button onClick={() => setSelectedIds([])}
                                    style={{
                                        padding: "6px 12px", background: "transparent", border: borderLine, borderRadius: 12,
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
                        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", border: `1px solid #C46A6A40`, borderRadius: 12, color: "#EF4444" }}>
                            <AlertCircle size={14} style={{ flexShrink: 0 }} />
                            <div>
                                <p style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 600, margin: "0 0 2px", letterSpacing: "0.06em" }}>Error</p>
                                <p style={{ fontFamily: T.mono, fontSize: 9, margin: 0, color: "#C46A6A90" }}>{error}</p>
                            </div>
                        </div>
                    )}

                    {/* Loading Desk */}
                    {loading && (
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "80px 0", border: borderLine, borderRadius: 12, gap: 14 }}>
                            <RefreshCw size={20} style={{ color: T.gold }} className="animate-spin" />
                            <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, letterSpacing: "0.12em", textTransform: "uppercase" }}>
                                Querying platform database...
                            </span>
                        </div>
                    )}

                    {/* Empty Desk */}
                    {!loading && sortedResults.length === 0 && !error && (
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "80px 0", border: borderLine, borderRadius: 12, gap: 12 }}>
                            <Building size={22} style={{ color: T.textDim }} />
                            <p style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 600, color: T.textMuted, letterSpacing: "0.1em", textTransform: "uppercase", margin: 0 }}>
                                No prospects found in local database
                            </p>
                            <p style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textAlign: "center", maxWidth: 420, lineHeight: 1.7, margin: 0 }}>
                                {query ? `No local prospects match "${query}". Pull verified B2B leads matching this query directly from the Apollo DB.` : "Modify sidebar filters or pull fresh leads matching your target criteria directly from Apollo DB."}
                            </p>
                            <div style={{ display: "flex", gap: 10, marginTop: 6, flexWrap: "wrap", justifyContent: "center" }}>
                                <button
                                    onClick={() => {
                                        setApolloQuery(query);
                                        setShowAddModal(true);
                                        setModalTab("apollo");
                                        if (query) handleSearchApollo(query);
                                    }}
                                    style={{
                                        display: "flex", alignItems: "center", gap: 7,
                                        padding: "8px 18px", background: T.gold,
                                        border: `1px solid ${T.gold}`, borderRadius: 12, color: "#000",
                                        fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                        letterSpacing: "0.12em", textTransform: "uppercase",
                                        cursor: "pointer",
                                    }}
                                >
                                    <Sparkles size={11} /> Pull from Apollo DB
                                </button>
                                <button
                                    onClick={() => {
                                        setShowAddModal(true);
                                        setModalTab("csv");
                                        setCsvError(null);
                                    }}
                                    style={{
                                        display: "flex", alignItems: "center", gap: 7,
                                        padding: "8px 18px", background: T.goldMuted,
                                        border: `1px solid ${T.goldBorder}`, borderRadius: 12, color: T.gold,
                                        fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                        letterSpacing: "0.12em", textTransform: "uppercase",
                                        cursor: "pointer",
                                    }}
                                >
                                    <Plus size={11} /> Add Manually / CSV
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Results Table (Apollo-like format) */}
                    {!loading && sortedResults.length > 0 && (
                        <div style={{ border: borderLine, borderRadius: 12, overflow: "hidden", background: T.card }}>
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
                                                                            textTransform: "uppercase", padding: "1px 5px", border: `1px solid ${T.goldBorder}`, borderRadius: 8, color: T.gold, background: T.goldMuted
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
                                                                style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 24, height: 24, border: borderLine, borderRadius: 12, color: T.textDim, transition: "all 0.15s" }}
                                                                title="Visit Website"
                                                            >
                                                                <Globe size={11} />
                                                            </a>

                                                            {/* Email */}
                                                            <button onClick={e => { e.stopPropagation(); if (isFree) { router.push("/billing"); } else { window.location.href = `mailto:${p.contact_email || 'hello@company.com'}`; } }}
                                                                style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 24, height: 24, border: isFree ? `1px dashed ${T.neutral}` : borderLine, borderRadius: 12, color: isFree ? T.textDim : T.gold, background: "transparent", cursor: "pointer", transition: "all 0.15s" }}
                                                                title={isFree ? "Email Locked (Upgrade to Pro)" : `Send email to: ${p.contact_email || 'hello@company.com'}`}
                                                            >
                                                                {isFree ? <Lock size={10} style={{ opacity: 0.5 }} /> : <Mail size={11} />}
                                                            </button>

                                                            {/* LinkedIn */}
                                                            <button onClick={e => { e.stopPropagation(); if (isFree) { router.push("/billing"); } else { window.open(p.linkedin || 'https://linkedin.com', '_blank'); } }}
                                                                style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 24, height: 24, border: isFree ? `1px dashed ${T.neutral}` : borderLine, borderRadius: 12, color: isFree ? T.textDim : T.gold, background: "transparent", cursor: "pointer", transition: "all 0.15s" }}
                                                                title={isFree ? "LinkedIn Locked (Upgrade to Pro)" : "Visit LinkedIn profile"}
                                                            >
                                                                {isFree ? <Lock size={10} style={{ opacity: 0.5 }} /> : <Linkedin size={11} />}
                                                            </button>

                                                            {/* Huddle Call */}
                                                            <button onClick={e => { e.stopPropagation(); if (isFree) { router.push("/billing"); } else { router.push("/huddle"); } }}
                                                                style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 24, height: 24, border: isFree ? `1px dashed ${T.neutral}` : borderLine, borderRadius: 12, color: isFree ? T.textDim : T.gold, background: "transparent", cursor: "pointer", transition: "all 0.15s" }}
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
                                                        <span style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 500, letterSpacing: "0.06em", color: T.gold, border: `1px solid ${T.goldBorder}`, borderRadius: 8, padding: "2px 8px" }}>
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
                                                                padding: "5px 14px", background: "transparent", border: borderLine, borderRadius: 8,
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
                                                padding: "5px 12px", background: "transparent", border: borderLine, borderRadius: 8,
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
                                                        border: active ? `1px solid ${T.goldBorder}` : borderLine, borderRadius: 12,
                                                        color: active ? T.gold : T.textDim,
                                                        fontFamily: T.mono, fontSize: 10, fontWeight: 500, cursor: "pointer",
                                                    }}>
                                                    {pg}
                                                </button>
                                            );
                                        })}
                                        <button disabled={currentPage === totalPages} onClick={() => setCurrentPage(p => Math.min(p + 1, totalPages))}
                                            style={{
                                                padding: "5px 12px", background: "transparent", border: borderLine, borderRadius: 8,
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

            {/* ── Add Leads Modal (CSV & Manual Entry) ── */}
            <AnimatePresence>
                {showAddModal && (
                    <>
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => !isSubmitting && setShowAddModal(false)}
                            style={{
                                position: "fixed", inset: 0,
                                background: "rgba(0,0,0,0.85)", backdropFilter: "blur(6px)",
                                zIndex: 100
                            }}
                        />
                        <div style={{
                            position: "fixed", inset: 0,
                            display: "flex", alignItems: "center", justifyContent: "center",
                            padding: 16, zIndex: 101, pointerEvents: "none"
                        }}>
                            <motion.div
                                initial={{ opacity: 0, scale: 0.96, y: 12 }}
                                animate={{ opacity: 1, scale: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.96, y: 12 }}
                                transition={{ duration: 0.18, ease: "easeOut" }}
                                style={{
                                    pointerEvents: "auto",
                                    width: "100%", maxWidth: 760, maxHeight: "90vh",
                                    display: "flex", flexDirection: "column",
                                    background: "var(--card-bg)",
                                    border: `1px solid ${T.goldBorder}`, borderRadius: 12,
                                    boxShadow: "0 20px 50px rgba(0,0,0,0.8)"
                                }}
                            >
                                {/* Modal Header */}
                                <div style={{
                                    padding: "18px 24px", borderBottom: borderLine,
                                    display: "flex", alignItems: "center", justifyContent: "space-between"
                                }}>
                                    <div>
                                        <p style={{ fontFamily: T.mono, fontSize: 8, color: T.gold, letterSpacing: "0.18em", textTransform: "uppercase", margin: "0 0 4px" }}>
                                            DATA INGESTION ENGINE
                                        </p>
                                        <h2 style={{ fontSize: 16, fontWeight: 600, color: T.text, margin: 0, letterSpacing: "-0.01em" }}>
                                            Add Prospect Leads
                                        </h2>
                                    </div>
                                    <button
                                        type="button"
                                        disabled={isSubmitting}
                                        onClick={() => setShowAddModal(false)}
                                        style={{
                                            background: "transparent", border: "none",
                                            color: T.textDim, cursor: "pointer", padding: 4,
                                            display: "flex", alignItems: "center", justifyContent: "center"
                                        }}
                                        onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.color = T.text; }}
                                        onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.color = T.textDim; }}
                                    >
                                        <X size={16} />
                                    </button>
                                </div>

                                {/* Tab Toggle */}
                                <div style={{
                                    display: "flex", borderBottom: borderLine,
                                    padding: "0 24px", background: "rgba(0,0,0,0.2)"
                                }}>
                                    {[
                                        { id: "apollo", label: "Pull from Apollo DB", icon: Sparkles },
                                        { id: "csv", label: "Bulk CSV Upload", icon: UploadCloud },
                                        { id: "single", label: "Single Lead Manual Entry", icon: UserPlus },
                                    ].map(tab => {
                                        const Icon = tab.icon;
                                        const active = modalTab === tab.id;
                                        return (
                                            <button
                                                key={tab.id}
                                                type="button"
                                                onClick={() => setModalTab(tab.id as any)}
                                                style={{
                                                    display: "flex", alignItems: "center", gap: 8,
                                                    padding: "12px 16px", background: "transparent", border: "none",
                                                    borderBottom: active ? `2px solid ${T.gold}` : "2px solid transparent",
                                                    marginBottom: -1, cursor: "pointer",
                                                    fontFamily: T.mono, fontSize: 10, fontWeight: active ? 600 : 500,
                                                    color: active ? T.gold : T.textDim,
                                                    transition: "all 0.15s"
                                                }}
                                            >
                                                <Icon size={13} />
                                                {tab.label}
                                            </button>
                                        );
                                    })}
                                </div>

                                {/* Scrollable Modal Content */}
                                <div style={{ padding: 24, overflowY: "auto", flex: 1 }}>
                                    {modalTab === "apollo" ? (
                                        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                                            {/* Search Bar for Apollo */}
                                            <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "14px 16px", border: borderLine, borderRadius: 12, background: "rgba(0,0,0,0.25)" }}>
                                                <div style={{ display: "flex", gap: 8 }}>
                                                    <div style={{ flex: 1, position: "relative" }}>
                                                        <Search size={13} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: T.textDim, pointerEvents: "none" }} />
                                                        <input
                                                            type="text"
                                                            value={apolloQuery}
                                                            onChange={e => setApolloQuery(e.target.value)}
                                                            onKeyDown={e => e.key === "Enter" && handleSearchApollo()}
                                                            placeholder="Search Apollo DB (e.g. Fintech founders in Bangalore, Series A SaaS, AI CTOs)..."
                                                            style={{
                                                                width: "100%", paddingLeft: 34, paddingRight: 12, paddingTop: 8, paddingBottom: 8,
                                                                background: "transparent", border: borderLine, borderRadius: 12,
                                                                fontFamily: T.mono, fontSize: 10, color: T.text, outline: "none"
                                                            }}
                                                        />
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleSearchApollo()}
                                                        disabled={apolloLoading}
                                                        style={{
                                                            padding: "8px 18px", background: T.gold, border: `1px solid ${T.gold}`, borderRadius: 12,
                                                            color: "#000", fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                                            letterSpacing: "0.1em", textTransform: "uppercase", cursor: apolloLoading ? "not-allowed" : "pointer",
                                                            display: "flex", alignItems: "center", gap: 6
                                                        }}
                                                    >
                                                        {apolloLoading ? <Loader2 size={11} className="animate-spin" /> : <Search size={11} />}
                                                        {apolloLoading ? "Searching..." : "Search Apollo"}
                                                    </button>
                                                </div>

                                                {/* Filter Row */}
                                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                                                    <div>
                                                        <select
                                                            value={apolloIndustry}
                                                            onChange={e => setApolloIndustry(e.target.value)}
                                                            style={{
                                                                width: "100%", padding: "6px 8px", background: "var(--card-bg)",
                                                                border: borderLine, borderRadius: 12, color: apolloIndustry === "all" ? T.textDim : T.text,
                                                                fontFamily: T.mono, fontSize: 9, outline: "none"
                                                            }}
                                                        >
                                                            <option value="all">All Industries</option>
                                                            <option value="AI & DeepTech">AI & DeepTech</option>
                                                            <option value="SaaS">SaaS & DevTools</option>
                                                            <option value="FinTech">FinTech</option>
                                                            <option value="HealthTech">HealthTech</option>
                                                            <option value="CyberSecurity">CyberSecurity</option>
                                                            <option value="CleanTech">CleanTech</option>
                                                            <option value="E-commerce">E-commerce</option>
                                                        </select>
                                                    </div>
                                                    <div>
                                                        <select
                                                            value={apolloLocation}
                                                            onChange={e => setApolloLocation(e.target.value)}
                                                            style={{
                                                                width: "100%", padding: "6px 8px", background: "var(--card-bg)",
                                                                border: borderLine, borderRadius: 12, color: apolloLocation === "all" ? T.textDim : T.text,
                                                                fontFamily: T.mono, fontSize: 9, outline: "none"
                                                            }}
                                                        >
                                                            <option value="all">All Locations</option>
                                                            <option value="Bengaluru, India">Bengaluru, India</option>
                                                            <option value="Mumbai, India">Mumbai, India</option>
                                                            <option value="Gurugram, India">Gurugram / Delhi, India</option>
                                                            <option value="San Francisco, USA">San Francisco, USA</option>
                                                            <option value="London, UK">London, UK</option>
                                                            <option value="New York, USA">New York, USA</option>
                                                        </select>
                                                    </div>
                                                    <div>
                                                        <select
                                                            value={apolloStage}
                                                            onChange={e => setApolloStage(e.target.value)}
                                                            style={{
                                                                width: "100%", padding: "6px 8px", background: "var(--card-bg)",
                                                                border: borderLine, borderRadius: 12, color: apolloStage === "all" ? T.textDim : T.text,
                                                                fontFamily: T.mono, fontSize: 9, outline: "none"
                                                            }}
                                                        >
                                                            <option value="all">All Stages</option>
                                                            <option value="Pre-Seed">Pre-Seed</option>
                                                            <option value="Seed">Seed</option>
                                                            <option value="Series A">Series A</option>
                                                            <option value="Series B">Series B+</option>
                                                        </select>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Results Section */}
                                            {apolloResults.length > 0 ? (
                                                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                                                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "4px 2px" }}>
                                                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                                            <span style={{ fontFamily: T.mono, fontSize: 9, color: T.gold, fontWeight: 600 }}>
                                                                {apolloResults.length} leads found in Apollo DB
                                                            </span>
                                                            <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>
                                                                ({selectedApolloIds.length} selected for pull)
                                                            </span>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={toggleSelectAllApollo}
                                                            style={{
                                                                background: "transparent", border: "none",
                                                                color: T.textDim, fontFamily: T.mono, fontSize: 8,
                                                                cursor: "pointer", textDecoration: "underline"
                                                            }}
                                                        >
                                                            Toggle Select All
                                                        </button>
                                                    </div>

                                                    {/* Scrollable list of Apollo Leads */}
                                                    <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 320, overflowY: "auto", paddingRight: 4 }}>
                                                        {apolloResults.map((lead: any) => {
                                                            const isSelected = selectedApolloIds.includes(lead.id);
                                                            const isSaved = lead.already_saved;
                                                            return (
                                                                <div
                                                                    key={lead.id}
                                                                    onClick={() => !isSaved && toggleSelectApolloLead(lead.id)}
                                                                    style={{
                                                                        padding: "10px 14px", border: borderLine, borderRadius: 12,
                                                                        background: isSaved ? "var(--surface-1)" : isSelected ? T.goldMuted : "rgba(0,0,0,0.2)",
                                                                        cursor: isSaved ? "default" : "pointer",
                                                                        display: "flex", gap: 12, alignItems: "flex-start",
                                                                        transition: "all 0.12s"
                                                                    }}
                                                                >
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={isSelected || isSaved}
                                                                        disabled={isSaved}
                                                                        onChange={() => !isSaved && toggleSelectApolloLead(lead.id)}
                                                                        style={{ accentColor: T.gold, cursor: isSaved ? "default" : "pointer", marginTop: 3 }}
                                                                    />
                                                                    <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
                                                                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                                                                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                                                                <span style={{ fontSize: 11, fontWeight: 600, color: T.text }}>
                                                                                    {lead.name}
                                                                                </span>
                                                                                <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>
                                                                                    · {lead.title}
                                                                                </span>
                                                                            </div>
                                                                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                                                                {isSaved ? (
                                                                                    <span style={{ fontFamily: T.mono, fontSize: 8, color: T.up, background: T.upBg, padding: "1px 6px", border: `1px solid color-mix(in srgb, ${T.up} 25%, transparent)`, borderRadius: 8 }}>
                                                                                        In Prospects
                                                                                    </span>
                                                                                ) : (
                                                                                    <span style={{ fontFamily: T.mono, fontSize: 8, color: T.gold, background: T.goldMuted, padding: "1px 6px", border: `1px solid ${T.goldBorder}`, borderRadius: 8 }}>
                                                                                        {lead.lead_score}% Match
                                                                                    </span>
                                                                                )}
                                                                            </div>
                                                                        </div>

                                                                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 9, fontFamily: T.mono, color: T.textMuted }}>
                                                                            <span style={{ color: T.text, fontWeight: 500 }}>{lead.company}</span>
                                                                            <span>·</span>
                                                                            <span>{lead.industry}</span>
                                                                            <span>·</span>
                                                                            <span>{lead.location}</span>
                                                                            <span>·</span>
                                                                            <span style={{ color: T.gold }}>{lead.stage}</span>
                                                                            <span>·</span>
                                                                            <span>{lead.size} emp</span>
                                                                        </div>

                                                                        <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 2, fontSize: 8, fontFamily: T.mono, color: T.textDim }}>
                                                                            <span>{lead.phone}</span>
                                                                            <span>{lead.email}</span>
                                                                        </div>

                                                                        <p style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, margin: "2px 0 0", lineHeight: 1.4 }}>
                                                                            {lead.details}
                                                                        </p>
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>

                                                    {/* Pull Action Footer */}
                                                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: borderLine, paddingTop: 12, marginTop: 4 }}>
                                                        <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                                            {selectedApolloIds.length} lead(s) queued to pull
                                                        </span>
                                                        <div style={{ display: "flex", gap: 10 }}>
                                                            <button
                                                                type="button"
                                                                onClick={() => setShowAddModal(false)}
                                                                style={{
                                                                    padding: "7px 16px", background: "transparent", border: borderLine, borderRadius: 12,
                                                                    color: T.textDim, fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                                                    letterSpacing: "0.1em", textTransform: "uppercase", cursor: "pointer"
                                                                }}
                                                            >
                                                                Cancel
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={apolloPulling || selectedApolloIds.length === 0}
                                                                onClick={handlePullApolloLeads}
                                                                style={{
                                                                    display: "flex", alignItems: "center", gap: 7,
                                                                    padding: "7px 20px", background: selectedApolloIds.length ? T.gold : "transparent",
                                                                    border: `1px solid ${selectedApolloIds.length ? T.gold : T.border}`, borderRadius: 12,
                                                                    color: selectedApolloIds.length ? "#000" : T.textDim,
                                                                    fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                                                    letterSpacing: "0.12em", textTransform: "uppercase",
                                                                    cursor: apolloPulling || selectedApolloIds.length === 0 ? "not-allowed" : "pointer"
                                                                }}
                                                            >
                                                                {apolloPulling ? <Loader2 size={11} className="animate-spin" /> : <Database size={11} />}
                                                                {apolloPulling ? "Pulling..." : `Pull ${selectedApolloIds.length || ""} Leads into Pool`}
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "36px 16px", gap: 10, textAlign: "center" }}>
                                                    <Sparkles size={24} style={{ color: T.gold }} />
                                                    <p style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 600, color: T.text, margin: 0 }}>
                                                        Pull Verified B2B Leads from Apollo DB
                                                    </p>
                                                    <p style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, maxWidth: 440, lineHeight: 1.6, margin: 0 }}>
                                                        Enter a target query, role, industry, or region above to pull high-intent decision makers, emails, and phone numbers directly into your prospects database.
                                                    </p>
                                                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "center", marginTop: 4 }}>
                                                        {[
                                                            "AI & DeepTech in Bengaluru",
                                                            "FinTech Series A in Mumbai",
                                                            "B2B SaaS in San Francisco",
                                                            "HealthTech founders",
                                                            "CleanTech startups in India"
                                                        ].map(sample => (
                                                            <button
                                                                key={sample}
                                                                type="button"
                                                                onClick={() => {
                                                                    setApolloQuery(sample);
                                                                    handleSearchApollo(sample);
                                                                }}
                                                                style={{
                                                                    padding: "4px 10px", background: "transparent",
                                                                    border: borderLine, borderRadius: 8, color: T.textMuted,
                                                                    fontFamily: T.mono, fontSize: 8, cursor: "pointer"
                                                                }}
                                                                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.gold; (e.currentTarget as HTMLButtonElement).style.color = T.gold; }}
                                                                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.border; (e.currentTarget as HTMLButtonElement).style.color = T.textMuted; }}
                                                            >
                                                                + {sample}
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    ) : modalTab === "csv" ? (
                                        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                                            {/* Top info and Template download */}
                                            <div style={{
                                                display: "flex", alignItems: "center", justifyContent: "space-between",
                                                padding: "10px 14px", border: borderLine, borderRadius: 12, background: "var(--surface-2)"
                                            }}>
                                                <div>
                                                    <p style={{ fontFamily: T.mono, fontSize: 9, color: T.textMuted, margin: 0 }}>
                                                        Upload a standard CSV of leads to batch-import into your prospects directory.
                                                    </p>
                                                    <p style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, margin: "2px 0 0" }}>
                                                        Required columns: <strong style={{ color: T.gold }}>name</strong>, <strong style={{ color: T.gold }}>phone</strong>
                                                    </p>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={downloadSampleCSV}
                                                    style={{
                                                        display: "flex", alignItems: "center", gap: 6,
                                                        padding: "5px 10px", background: "transparent",
                                                        border: `1px solid ${T.goldBorder}`, borderRadius: 8, color: T.gold,
                                                        fontFamily: T.mono, fontSize: 8, fontWeight: 600,
                                                        letterSpacing: "0.08em", textTransform: "uppercase",
                                                        cursor: "pointer", whiteSpace: "nowrap"
                                                    }}
                                                    onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = T.goldMuted; }}
                                                    onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                                                >
                                                    <Download size={10} />
                                                    Sample CSV
                                                </button>
                                            </div>

                                            {/* Dropzone */}
                                            <div
                                                onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
                                                onDragLeave={() => setIsDragging(false)}
                                                onDrop={e => {
                                                    e.preventDefault();
                                                    setIsDragging(false);
                                                    const file = e.dataTransfer.files?.[0];
                                                    if (file) {
                                                        setCsvFileName(file.name);
                                                        const reader = new FileReader();
                                                        reader.onload = evt => parseCSVText(evt.target?.result as string);
                                                        reader.readAsText(file);
                                                    }
                                                }}
                                                style={{
                                                    border: `1px dashed ${isDragging ? T.gold : csvFileName ? T.up : T.border}`, borderRadius: 14,
                                                    background: isDragging ? T.goldMuted : csvFileName ? T.upBg : "transparent",
                                                    padding: "28px 20px", textAlign: "center", cursor: "pointer",
                                                    position: "relative", transition: "all 0.15s"
                                                }}
                                            >
                                                <input
                                                    type="file"
                                                    accept=".csv"
                                                    onChange={handleFileChange}
                                                    style={{
                                                        position: "absolute", inset: 0, opacity: 0,
                                                        cursor: "pointer", width: "100%", height: "100%"
                                                    }}
                                                />
                                                <UploadCloud size={24} style={{ margin: "0 auto 8px", color: isDragging ? T.gold : csvFileName ? T.up : T.textDim }} />
                                                <p style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 600, color: csvFileName ? T.up : T.text, margin: "0 0 4px" }}>
                                                    {csvFileName ? `Selected: ${csvFileName}` : "Click or drag & drop CSV file"}
                                                </p>
                                                <p style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, margin: 0 }}>
                                                    Supported headers: name, phone, company, email, industry, location, stage, size, website, details
                                                </p>
                                            </div>

                                            {/* CSV Error */}
                                            {csvError && (
                                                <div style={{
                                                    display: "flex", alignItems: "center", gap: 8,
                                                    padding: "8px 12px", border: "1px solid #C46A6A40", borderRadius: 12,
                                                    background: "rgba(239, 68, 68,0.06)", color: "#EF4444"
                                                }}>
                                                    <AlertCircle size={12} style={{ flexShrink: 0 }} />
                                                    <span style={{ fontFamily: T.mono, fontSize: 9 }}>{csvError}</span>
                                                </div>
                                            )}

                                            {/* Parsed Rows Preview */}
                                            {csvParsedRows.length > 0 && (
                                                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                                        <span style={{ fontFamily: T.mono, fontSize: 9, color: T.up, fontWeight: 600, letterSpacing: "0.06em" }}>
                                                            ✓ {csvParsedRows.length} valid lead(s) ready to import
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setCsvParsedRows([]);
                                                                setCsvFileName("");
                                                            }}
                                                            style={{
                                                                background: "transparent", border: "none",
                                                                color: T.textDim, fontFamily: T.mono, fontSize: 8,
                                                                cursor: "pointer", textDecoration: "underline"
                                                            }}
                                                        >
                                                            Clear file
                                                        </button>
                                                    </div>
                                                    <div style={{
                                                        maxHeight: 160, overflowY: "auto",
                                                        border: borderLine, borderRadius: 12, background: "rgba(0,0,0,0.3)"
                                                    }}>
                                                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 9, fontFamily: T.mono }}>
                                                            <thead>
                                                                <tr style={{ borderBottom: borderLine, color: T.textDim }}>
                                                                    <th style={{ padding: "6px 10px", textAlign: "left" }}>Name</th>
                                                                    <th style={{ padding: "6px 10px", textAlign: "left" }}>Phone</th>
                                                                    <th style={{ padding: "6px 10px", textAlign: "left" }}>Company</th>
                                                                    <th style={{ padding: "6px 10px", textAlign: "left" }}>Email</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody>
                                                                {csvParsedRows.slice(0, 5).map((row, idx) => (
                                                                    <tr key={idx} style={{ borderBottom: "1px solid var(--border-default)" }}>
                                                                        <td style={{ padding: "6px 10px", color: T.text }}>{row.name}</td>
                                                                        <td style={{ padding: "6px 10px", color: T.textMuted }}>{row.phone}</td>
                                                                        <td style={{ padding: "6px 10px", color: T.textMuted }}>{row.company || "—"}</td>
                                                                        <td style={{ padding: "6px 10px", color: T.textDim }}>{row.email || "—"}</td>
                                                                    </tr>
                                                                ))}
                                                            </tbody>
                                                        </table>
                                                    </div>
                                                    {csvParsedRows.length > 5 && (
                                                        <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textAlign: "right" }}>
                                                            + {csvParsedRows.length - 5} more rows...
                                                        </span>
                                                    )}
                                                </div>
                                            )}

                                            {/* Action Buttons */}
                                            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 8 }}>
                                                <button
                                                    type="button"
                                                    onClick={() => setShowAddModal(false)}
                                                    disabled={isSubmitting}
                                                    style={{
                                                        padding: "7px 16px", background: "transparent",
                                                        border: borderLine, borderRadius: 12, color: T.textMuted,
                                                        fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                                        letterSpacing: "0.1em", textTransform: "uppercase",
                                                        cursor: isSubmitting ? "not-allowed" : "pointer"
                                                    }}
                                                >
                                                    Cancel
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={handleUploadCsv}
                                                    disabled={isSubmitting || csvParsedRows.length === 0}
                                                    style={{
                                                        display: "flex", alignItems: "center", gap: 7,
                                                        padding: "7px 20px", background: csvParsedRows.length ? T.gold : "transparent",
                                                        border: `1px solid ${csvParsedRows.length ? T.gold : T.border}`, borderRadius: 12,
                                                        color: csvParsedRows.length ? "#000" : T.textDim,
                                                        fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                                        letterSpacing: "0.12em", textTransform: "uppercase",
                                                        cursor: isSubmitting || csvParsedRows.length === 0 ? "not-allowed" : "pointer",
                                                        opacity: isSubmitting ? 0.6 : 1
                                                    }}
                                                >
                                                    {isSubmitting ? <Loader2 size={11} className="animate-spin" /> : <UploadCloud size={11} />}
                                                    {isSubmitting ? "Importing..." : `Import ${csvParsedRows.length || ""} Leads`}
                                                </button>
                                            </div>
                                        </div>
                                    ) : (
                                        <form onSubmit={handleAddSingleLead} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                                <div>
                                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 8, color: T.textMuted, textTransform: "uppercase", marginBottom: 4 }}>
                                                        Full Name <span style={{ color: T.gold }}>*</span>
                                                    </label>
                                                    <input
                                                        type="text"
                                                        required
                                                        placeholder="e.g. Arjun Patel"
                                                        value={singleName}
                                                        onChange={e => setSingleName(e.target.value)}
                                                        style={{
                                                            width: "100%", padding: "7px 10px",
                                                            background: "transparent", border: borderLine, borderRadius: 12,
                                                            color: T.text, fontFamily: T.mono, fontSize: 10, outline: "none"
                                                        }}
                                                    />
                                                </div>
                                                <div>
                                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 8, color: T.textMuted, textTransform: "uppercase", marginBottom: 4 }}>
                                                        Phone Number <span style={{ color: T.gold }}>*</span>
                                                    </label>
                                                    <input
                                                        type="tel"
                                                        required
                                                        placeholder="e.g. +91 98765 43210"
                                                        value={singlePhone}
                                                        onChange={e => setSinglePhone(e.target.value)}
                                                        style={{
                                                            width: "100%", padding: "7px 10px",
                                                            background: "transparent", border: borderLine, borderRadius: 12,
                                                            color: T.text, fontFamily: T.mono, fontSize: 10, outline: "none"
                                                        }}
                                                    />
                                                </div>
                                            </div>

                                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                                <div>
                                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 8, color: T.textMuted, textTransform: "uppercase", marginBottom: 4 }}>
                                                        Company Name
                                                    </label>
                                                    <input
                                                        type="text"
                                                        placeholder="e.g. ZetaTech AI"
                                                        value={singleCompany}
                                                        onChange={e => setSingleCompany(e.target.value)}
                                                        style={{
                                                            width: "100%", padding: "7px 10px",
                                                            background: "transparent", border: borderLine, borderRadius: 12,
                                                            color: T.text, fontFamily: T.mono, fontSize: 10, outline: "none"
                                                        }}
                                                    />
                                                </div>
                                                <div>
                                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 8, color: T.textMuted, textTransform: "uppercase", marginBottom: 4 }}>
                                                        Email Address
                                                    </label>
                                                    <input
                                                        type="email"
                                                        placeholder="e.g. arjun@zetatech.ai"
                                                        value={singleEmail}
                                                        onChange={e => setSingleEmail(e.target.value)}
                                                        style={{
                                                            width: "100%", padding: "7px 10px",
                                                            background: "transparent", border: borderLine, borderRadius: 12,
                                                            color: T.text, fontFamily: T.mono, fontSize: 10, outline: "none"
                                                        }}
                                                    />
                                                </div>
                                            </div>

                                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                                <div>
                                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 8, color: T.textMuted, textTransform: "uppercase", marginBottom: 4 }}>
                                                        Industry / Sector
                                                    </label>
                                                    <input
                                                        type="text"
                                                        placeholder="e.g. AI & DeepTech"
                                                        value={singleIndustry}
                                                        onChange={e => setSingleIndustry(e.target.value)}
                                                        style={{
                                                            width: "100%", padding: "7px 10px",
                                                            background: "transparent", border: borderLine, borderRadius: 12,
                                                            color: T.text, fontFamily: T.mono, fontSize: 10, outline: "none"
                                                        }}
                                                    />
                                                </div>
                                                <div>
                                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 8, color: T.textMuted, textTransform: "uppercase", marginBottom: 4 }}>
                                                        Location / Country
                                                    </label>
                                                    <input
                                                        type="text"
                                                        placeholder="e.g. Bengaluru, India"
                                                        value={singleLocation}
                                                        onChange={e => setSingleLocation(e.target.value)}
                                                        style={{
                                                            width: "100%", padding: "7px 10px",
                                                            background: "transparent", border: borderLine, borderRadius: 12,
                                                            color: T.text, fontFamily: T.mono, fontSize: 10, outline: "none"
                                                        }}
                                                    />
                                                </div>
                                            </div>

                                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
                                                <div>
                                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 8, color: T.textMuted, textTransform: "uppercase", marginBottom: 4 }}>
                                                        Stage
                                                    </label>
                                                    <select
                                                        value={singleStage}
                                                        onChange={e => setSingleStage(e.target.value)}
                                                        style={{
                                                            width: "100%", padding: "7px 10px",
                                                            background: "var(--card-bg)", border: borderLine, borderRadius: 12,
                                                            color: T.text, fontFamily: T.mono, fontSize: 10, outline: "none"
                                                        }}
                                                    >
                                                        <option value="">Select Stage...</option>
                                                        <option value="Idea">Idea</option>
                                                        <option value="Pre-Seed">Pre-Seed</option>
                                                        <option value="Seed">Seed</option>
                                                        <option value="Series A">Series A</option>
                                                        <option value="Series B+">Series B+</option>
                                                        <option value="Bootstrapped">Bootstrapped</option>
                                                    </select>
                                                </div>
                                                <div>
                                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 8, color: T.textMuted, textTransform: "uppercase", marginBottom: 4 }}>
                                                        Team Size
                                                    </label>
                                                    <input
                                                        type="text"
                                                        placeholder="e.g. 10"
                                                        value={singleSize}
                                                        onChange={e => setSingleSize(e.target.value)}
                                                        style={{
                                                            width: "100%", padding: "7px 10px",
                                                            background: "transparent", border: borderLine, borderRadius: 12,
                                                            color: T.text, fontFamily: T.mono, fontSize: 10, outline: "none"
                                                        }}
                                                    />
                                                </div>
                                                <div>
                                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 8, color: T.textMuted, textTransform: "uppercase", marginBottom: 4 }}>
                                                        Website URL
                                                    </label>
                                                    <input
                                                        type="url"
                                                        placeholder="https://..."
                                                        value={singleWebsite}
                                                        onChange={e => setSingleWebsite(e.target.value)}
                                                        style={{
                                                            width: "100%", padding: "7px 10px",
                                                            background: "transparent", border: borderLine, borderRadius: 12,
                                                            color: T.text, fontFamily: T.mono, fontSize: 10, outline: "none"
                                                        }}
                                                    />
                                                </div>
                                            </div>

                                            <div>
                                                <label style={{ display: "block", fontFamily: T.mono, fontSize: 8, color: T.textMuted, textTransform: "uppercase", marginBottom: 4 }}>
                                                    Prospect Notes / Pitch Context
                                                </label>
                                                <textarea
                                                    rows={3}
                                                    placeholder="Brief description of the lead, pain points, or outreach strategy..."
                                                    value={singleDetails}
                                                    onChange={e => setSingleDetails(e.target.value)}
                                                    style={{
                                                        width: "100%", padding: "7px 10px",
                                                        background: "transparent", border: borderLine, borderRadius: 12,
                                                        color: T.text, fontFamily: T.mono, fontSize: 10,
                                                        outline: "none", resize: "vertical"
                                                    }}
                                                />
                                            </div>

                                            {/* Form Actions */}
                                            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 6 }}>
                                                <button
                                                    type="button"
                                                    onClick={() => setShowAddModal(false)}
                                                    disabled={isSubmitting}
                                                    style={{
                                                        padding: "7px 16px", background: "transparent",
                                                        border: borderLine, borderRadius: 12, color: T.textMuted,
                                                        fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                                        letterSpacing: "0.1em", textTransform: "uppercase",
                                                        cursor: isSubmitting ? "not-allowed" : "pointer"
                                                    }}
                                                >
                                                    Cancel
                                                </button>
                                                <button
                                                    type="submit"
                                                    disabled={isSubmitting}
                                                    style={{
                                                        display: "flex", alignItems: "center", gap: 7,
                                                        padding: "7px 20px", background: T.gold,
                                                        border: `1px solid ${T.gold}`, borderRadius: 12, color: "#000",
                                                        fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                                        letterSpacing: "0.12em", textTransform: "uppercase",
                                                        cursor: isSubmitting ? "not-allowed" : "pointer",
                                                        opacity: isSubmitting ? 0.6 : 1
                                                    }}
                                                >
                                                    {isSubmitting ? <Loader2 size={11} className="animate-spin" /> : <Check size={11} />}
                                                    {isSubmitting ? "Saving..." : "Save Prospect Lead"}
                                                </button>
                                            </div>
                                        </form>
                                    )}
                                </div>
                            </motion.div>
                        </div>
                    </>
                )}
            </AnimatePresence>
        </DashboardLayout>
    );
}