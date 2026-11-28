"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { ToastProvider, toast } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { uploadFundingDocumentToS3, formatINR } from "@/lib/fundingUpload";
import {
    Landmark, Search, ShieldCheck, Lock, Play, Calendar, Users,
    Coins, ArrowUpRight, Plus, UploadCloud, FileText, CheckCircle2,
    Clock, AlertTriangle, X, Building2, Layers, SlidersHorizontal,
    TrendingUp, RefreshCw, Sparkles
} from "lucide-react";

const T = {
    gold:         "#F5C563",
    goldMuted:    "#F5C56318",
    goldBorder:   "#F5C56335",
    goldDim:      "#B8892A",
    up:           "#5BAF85",
    upBg:         "rgba(91,175,133,0.08)",
    warn:         "#C4A03A",
    warnBg:       "rgba(196,160,58,0.08)",
    down:         "#F43F5E",
    downBg:       "rgba(244,63,94,0.08)",
    text:         "var(--text-primary, #F0EDE6)",
    textMuted:    "var(--text-secondary, #8A8F9E)",
    textDim:      "var(--text-tertiary, #4D5265)",
    border:       "var(--border-subtle, rgba(255,255,255,0.07))",
    borderStrong: "var(--border-default, rgba(255,255,255,0.13))",
    surface:      "var(--surface-1, #10141F)",
    card:         "var(--card-bg, #0E1219)",
    mono:         "'DM Mono', monospace",
};

interface CampaignDoc {
    name: string;
    file_url: string;
    category: string;
    locked?: boolean;
}

interface Campaign {
    id: string;
    _id?: string;
    owner_id: string;
    owner_name: string;
    company_name?: string;
    title: string;
    description: string;
    sector?: string;
    stage?: string;
    instrument_type?: string;
    cin_or_ein?: string;
    website_url?: string;
    pitch_deck_url?: string;
    kyb_verified?: boolean;
    funding_goal: number;
    min_threshold_percentage: number;
    equity_offered: number;
    safe_discount_pct?: number;
    amount_raised: number;
    escrow_balance: number;
    valuation: number;
    min_investment: number;
    max_investment: number;
    status: string;
    closing_date?: string;
    deadline?: string;
    tranches: Array<{ label: string; pct: number; status: string }>;
    documents: CampaignDoc[];
    financials?: {
        mrr?: number;
        arr?: number;
        burn_rate?: number;
        runway_months?: number;
        paying_customers?: number;
        mom_growth_pct?: number;
    };
    allocation_summary?: {
        total_reserved: number;
        settled_amount: number;
        investor_count: number;
        pending_settlements: number;
    };
}

interface PitchSession {
    id: string;
    _id?: string;
    company_name: string;
    company_description: string;
    sector: string;
    round_type: string;
    funding_goal_hard_cap: number;
    funding_goal_soft_cap: number;
    scheduled_at: string;
    status: string;
    total_pledged: number;
    investor_count: number;
    watcher_count: number;
}

export default function FundingPage() {
    const router = useRouter();
    const { user } = useAuth();
    const [mounted, setMounted] = useState(false);

    // Core Data
    const [stats, setStats] = useState<any>(null);
    const [campaigns, setCampaigns] = useState<Campaign[]>([]);
    const [sessions, setSessions] = useState<PitchSession[]>([]);
    const [loading, setLoading] = useState(true);

    // View & Filters
    const [viewMode, setViewMode] = useState<"rounds" | "pitches">("rounds");
    const [searchQuery, setSearchQuery] = useState("");
    const [selectedSector, setSelectedSector] = useState("All");
    const [selectedInstrument, setSelectedInstrument] = useState("All");
    const [statusTab, setStatusTab] = useState<"all" | "active" | "pending_approval" | "completed">("all");

    // Launch Round Modal State
    const [showLaunchModal, setShowLaunchModal] = useState(false);
    const [submittingRound, setSubmittingRound] = useState(false);

    // Form fields
    const [companyName, setCompanyName] = useState("");
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [sector, setSector] = useState("FinTech");
    const [stage, setStage] = useState("Seed");
    const [instrumentType, setInstrumentType] = useState("safe");
    const [cinOrEin, setCinOrEin] = useState("");
    const [websiteUrl, setWebsiteUrl] = useState("");
    const [valuation, setValuation] = useState("50000000");
    const [fundingGoal, setFundingGoal] = useState("5000000");
    const [equityOffered, setEquityOffered] = useState("10");
    const [safeDiscount, setSafeDiscount] = useState("20");
    const [minThreshold, setMinThreshold] = useState("70");
    const [minTicket, setMinTicket] = useState("100000");
    const [maxTicket, setMaxTicket] = useState("1500000");
    const [deadlineDays, setDeadlineDays] = useState("45");

    // Real Financials
    const [mrr, setMrr] = useState("");
    const [burnRate, setBurnRate] = useState("");
    const [runwayMonths, setRunwayMonths] = useState("");
    const [payingCustomers, setPayingCustomers] = useState("");

    // Use of Funds (must sum to 100)
    const [uofProduct, setUofProduct] = useState(40);
    const [uofGtm, setUofGtm] = useState(25);
    const [uofHiring, setUofHiring] = useState(20);
    const [uofOperations, setUofOperations] = useState(10);
    const [uofReserve, setUofReserve] = useState(5);

    // Escrow Tranches (must sum to 100)
    const [tranches, setTranches] = useState([
        { label: "Initial Close & Statutory Filings", pct: 40 },
        { label: "Product / Commercialization Milestone", pct: 35 },
        { label: "Revenue / Scale Target Verification", pct: 25 },
    ]);

    // Real S3 Documents
    const [mcaDocUrl, setMcaDocUrl] = useState("");
    const [capTableDocUrl, setCapTableDocUrl] = useState("");
    const [financialDocUrl, setFinancialDocUrl] = useState("");
    const [pitchDeckUrl, setPitchDeckUrl] = useState("");
    const [uploadingKey, setUploadingKey] = useState<string | null>(null);

    const loadAllData = async () => {
        setLoading(true);
        try {
            const [statsRes, campsRes, sessRes] = await Promise.all([
                apiFetch("/funding/stats", { bypassCache: true }).catch(() => null),
                apiFetch("/funding/campaigns", { bypassCache: true }).catch(() => []),
                apiFetch("/fundraise/sessions/all", { bypassCache: true }).catch(() => []),
            ]);
            setStats(statsRes);
            setCampaigns(Array.isArray(campsRes) ? campsRes : []);
            setSessions(Array.isArray(sessRes) ? sessRes : []);
        } catch (err: any) {
            toast("error", "Sync Error", err.message || "Failed to load capital markets feed.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        setMounted(true);
        const token = localStorage.getItem("auth_token");
        if (!token) {
            router.push("/login");
            return;
        }
        loadAllData();
    }, []);

    useEffect(() => {
        if (user) {
            const u = user as any;
            if (!companyName && u.company) setCompanyName(u.company);
            if (!cinOrEin && u.reg_number) setCinOrEin(u.reg_number);
        }
    }, [user]);

    const handleS3Upload = async (
        e: React.ChangeEvent<HTMLInputElement>,
        slot: "mca" | "cap_table" | "financials" | "pitch_deck",
        setter: (url: string) => void
    ) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setUploadingKey(slot);
        try {
            const { public_url } = await uploadFundingDocumentToS3(file);
            setter(public_url);
            toast("success", "Document Uploaded", `${file.name} securely stored in S3.`);
        } catch (err: any) {
            toast("error", "Upload Failed", err.message || "Could not upload document to S3.");
        } finally {
            setUploadingKey(null);
        }
    };

    const uofSum = uofProduct + uofGtm + uofHiring + uofOperations + uofReserve;
    const trancheSum = tranches.reduce((acc, t) => acc + (Number(t.pct) || 0), 0);

    const handleLaunchRound = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!companyName.trim() || !title.trim() || !description.trim()) {
            toast("error", "Missing Details", "Company name, round title, and thesis description are required.");
            return;
        }
        if (uofSum !== 100) {
            toast("error", "Use of Funds Invalid", `Use of Funds must total 100% (currently ${uofSum}%).`);
            return;
        }
        if (trancheSum !== 100) {
            toast("error", "Escrow Tranches Invalid", `Milestone tranches must total 100% (currently ${trancheSum}%).`);
            return;
        }
        if (!mcaDocUrl || !capTableDocUrl || !financialDocUrl) {
            toast("error", "Compliance Vault Incomplete", "Upload all 3 mandatory compliance documents (MCA/Incorporation, Cap Table, Financial Model) to S3.");
            return;
        }

        setSubmittingRound(true);
        try {
            const created = await apiFetch("/funding/campaigns", {
                method: "POST",
                body: JSON.stringify({
                    company_name: companyName.trim(),
                    title: title.trim(),
                    description: description.trim(),
                    sector,
                    stage,
                    instrument_type: instrumentType,
                    cin_or_ein: cinOrEin.trim() || undefined,
                    website_url: websiteUrl.trim() || undefined,
                    pitch_deck_url: pitchDeckUrl || undefined,
                    valuation: parseFloat(valuation),
                    funding_goal: parseFloat(fundingGoal),
                    equity_offered: parseFloat(equityOffered),
                    safe_discount_pct: parseFloat(safeDiscount) || 20,
                    min_threshold_percentage: parseFloat(minThreshold) || 70,
                    min_investment: parseFloat(minTicket),
                    max_investment: parseFloat(maxTicket),
                    deadline_days: parseInt(deadlineDays, 10) || 45,
                    financials: {
                        mrr: parseFloat(mrr) || 0,
                        arr: (parseFloat(mrr) || 0) * 12,
                        burn_rate: parseFloat(burnRate) || 0,
                        runway_months: parseFloat(runwayMonths) || 0,
                        paying_customers: parseInt(payingCustomers, 10) || 0,
                    },
                    use_of_funds: [
                        { label: "product", pct: uofProduct },
                        { label: "gtm", pct: uofGtm },
                        { label: "hiring", pct: uofHiring },
                        { label: "operations", pct: uofOperations },
                        { label: "reserve", pct: uofReserve },
                    ],
                    tranches,
                    documents: [
                        { name: "Certificate of Incorporation / MCA Filing", file_url: mcaDocUrl, category: "mca" },
                        { name: "Certified Cap Table", file_url: capTableDocUrl, category: "cap_table" },
                        { name: "Financial Model & MIS", file_url: financialDocUrl, category: "financials" },
                    ],
                }),
            });
            toast(
                "success",
                created.status === "active" ? "Round Live" : "Submitted for Compliance Review",
                created.status === "active"
                    ? "Your institutional fundraising round is now active."
                    : "Your round & compliance vault have been submitted for admin approval."
            );
            setShowLaunchModal(false);
            loadAllData();
        } catch (err: any) {
            toast("error", "Launch Failed", err.message || "Failed to create fundraising round.");
        } finally {
            setSubmittingRound(false);
        }
    };

    const handleApproveCampaign = async (e: React.MouseEvent, campaignId: string) => {
        e.stopPropagation();
        try {
            await apiFetch(`/funding/campaigns/${campaignId}/approve`, { method: "POST" });
            toast("success", "Round Approved", "Campaign is now active for investor commitments.");
            loadAllData();
        } catch (err: any) {
            toast("error", "Approval Failed", err.message);
        }
    };

    const sectors = useMemo(
        () => ["All", ...Array.from(new Set(campaigns.map((c) => c.sector).filter(Boolean) as string[]))],
        [campaigns]
    );

    const filteredCampaigns = useMemo(() => {
        return campaigns.filter((c) => {
            const q = searchQuery.toLowerCase();
            const matchesSearch =
                !q ||
                (c.company_name || "").toLowerCase().includes(q) ||
                c.title.toLowerCase().includes(q) ||
                c.description.toLowerCase().includes(q) ||
                (c.sector || "").toLowerCase().includes(q);
            const matchesSector = selectedSector === "All" || c.sector === selectedSector;
            const matchesInstrument =
                selectedInstrument === "All" || (c.instrument_type || "safe").toLowerCase() === selectedInstrument;
            const matchesStatus = statusTab === "all" || c.status === statusTab;
            return matchesSearch && matchesSector && matchesInstrument && matchesStatus;
        });
    }, [campaigns, searchQuery, selectedSector, selectedInstrument, statusTab]);

    const filteredSessions = useMemo(() => {
        return sessions.filter((s) => {
            const q = searchQuery.toLowerCase();
            return (
                !q ||
                s.company_name.toLowerCase().includes(q) ||
                s.company_description.toLowerCase().includes(q) ||
                s.sector.toLowerCase().includes(q)
            );
        });
    }, [sessions, searchQuery]);

    if (!mounted) return null;

    const borderLine = `1px solid ${T.border}`;
    const isAdmin = user?.role === "admin";
    const canLaunchRound = user?.role === "founder" || isAdmin;
    const isKybVerified = Boolean((user as any)?.kyb_verified || user?.vetting_badge || isAdmin);
    const isInvestorVerified = Boolean((user as any)?.kyc_verified || user?.vetting_badge || user?.is_accredited_investor);

    return (
        <DashboardLayout>
            <ToastProvider />
            <style>{`
                @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600&family=Outfit:wght@300;400;500;600;700;800&display=swap');
            `}</style>

            <div style={{ maxWidth: 1400, margin: "0 auto", padding: "28px 24px 80px", fontFamily: "Outfit, sans-serif" }}>
                {/* ── Header Banner ─────────────────────────────────────────── */}
                <div style={{
                    border: `1px solid ${T.borderStrong}`,
                    backgroundColor: T.card,
                    padding: "28px 32px",
                    marginBottom: 24,
                    display: "flex",
                    flexDirection: "column",
                    gap: 24,
                }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 20 }}>
                        <div style={{ maxWidth: 680 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                                <span style={{
                                    display: "inline-flex", alignItems: "center", gap: 6,
                                    padding: "3px 10px", background: T.goldMuted, border: `1px solid ${T.goldBorder}`,
                                    fontFamily: T.mono, fontSize: 9, fontWeight: 700, color: T.gold,
                                    textTransform: "uppercase", letterSpacing: "0.12em",
                                }}>
                                    <Landmark size={11} /> Primary Capital Markets · Escrow & Deal Rooms
                                </span>
                                {user?.is_accredited_investor && (
                                    <span style={{
                                        padding: "3px 10px", background: T.upBg, border: "1px solid rgba(91,175,133,0.3)",
                                        fontFamily: T.mono, fontSize: 9, fontWeight: 700, color: T.up,
                                        textTransform: "uppercase", letterSpacing: "0.1em",
                                    }}>
                                        Accredited Investor
                                    </span>
                                )}
                            </div>
                            <h1 style={{ fontSize: 28, fontWeight: 700, color: T.text, margin: "0 0 8px", letterSpacing: "-0.02em" }}>
                                Institutional Fundraising Terminal
                            </h1>
                            <p style={{ fontSize: 13, color: T.textMuted, margin: 0, lineHeight: 1.6 }}>
                                Verified equity, SAFE, and milestone-escrow capital raises. Sign mutual NDAs to inspect audited data rooms, reserve allocations, and settle commitments via Razorpay or verified bank wire.
                            </p>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                            {!isInvestorVerified && (
                                <Link href="/investor/verify" style={{ textDecoration: "none" }}>
                                    <button style={{
                                        padding: "10px 18px", background: "transparent", border: `1px solid ${T.goldBorder}`,
                                        color: T.gold, fontFamily: T.mono, fontSize: 10, fontWeight: 700,
                                        textTransform: "uppercase", letterSpacing: "0.1em", cursor: "pointer",
                                        display: "flex", alignItems: "center", gap: 6,
                                    }}>
                                        <ShieldCheck size={13} /> Complete Investor KYC
                                    </button>
                                </Link>
                            )}
                            {canLaunchRound && (
                                <button
                                    onClick={() => {
                                        if (!isKybVerified) {
                                            toast("info", "KYB Required", "Complete Corporate KYB verification in /fundraise before launching a round.");
                                            router.push("/fundraise");
                                            return;
                                        }
                                        setShowLaunchModal(true);
                                    }}
                                    style={{
                                        padding: "10px 20px", background: T.gold, border: `1px solid ${T.gold}`,
                                        color: "#000", fontFamily: T.mono, fontSize: 10, fontWeight: 700,
                                        textTransform: "uppercase", letterSpacing: "0.1em", cursor: "pointer",
                                        display: "flex", alignItems: "center", gap: 6,
                                    }}
                                >
                                    <Plus size={13} /> Launch Raise Round
                                </button>
                            )}
                            <Link href="/fundraise" style={{ textDecoration: "none" }}>
                                <button style={{
                                    padding: "10px 16px", background: T.surface, border: borderLine,
                                    color: T.textMuted, fontFamily: T.mono, fontSize: 10, fontWeight: 600,
                                    textTransform: "uppercase", letterSpacing: "0.08em", cursor: "pointer",
                                }}>
                                    Pitch Desk & KYB
                                </button>
                            </Link>
                        </div>
                    </div>

                    {/* Real KPI Strip */}
                    <div className="grid grid-cols-2 md:grid-cols-5" style={{ gap: 12 }}>
                        {[
                            { label: "Settled Capital", value: formatINR(stats?.capital_raised), color: T.up },
                            { label: "Held in Escrow", value: formatINR(stats?.escrow_balance), color: T.gold },
                            { label: "Soft Commitments", value: formatINR(stats?.total_reserved), color: T.text },
                            { label: "Active Rounds", value: String(stats?.active_rounds_count ?? campaigns.filter(c => c.status === "active").length), color: T.text },
                            { label: "Committed Investors", value: String(stats?.unique_investors ?? 0), color: T.text },
                        ].map((kpi) => (
                            <div key={kpi.label} style={{ padding: "14px 16px", background: T.surface, border: borderLine }}>
                                <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.1em" }}>
                                    {kpi.label}
                                </div>
                                <div style={{ fontFamily: T.mono, fontSize: 20, fontWeight: 700, color: kpi.color, marginTop: 6 }}>
                                    {kpi.value}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* ── Mode Switcher & Filters ───────────────────────────────── */}
                <div style={{ display: "flex", flexDirection: "column", gap: 16, marginBottom: 24 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                        <div style={{ display: "flex", border: borderLine, background: T.card }}>
                            <button
                                onClick={() => setViewMode("rounds")}
                                style={{
                                    padding: "10px 20px", border: "none", cursor: "pointer",
                                    fontFamily: T.mono, fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em",
                                    background: viewMode === "rounds" ? T.gold : "transparent",
                                    color: viewMode === "rounds" ? "#000" : T.textMuted,
                                }}
                            >
                                Verified Raise Rounds ({campaigns.length})
                            </button>
                            <button
                                onClick={() => setViewMode("pitches")}
                                style={{
                                    padding: "10px 20px", border: "none", cursor: "pointer",
                                    fontFamily: T.mono, fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em",
                                    background: viewMode === "pitches" ? T.gold : "transparent",
                                    color: viewMode === "pitches" ? "#000" : T.textMuted,
                                }}
                            >
                                Live Pitch Sessions ({sessions.length})
                            </button>
                        </div>

                        <button
                            onClick={loadAllData}
                            style={{
                                padding: "8px 14px", background: "transparent", border: borderLine,
                                color: T.textMuted, fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                textTransform: "uppercase", letterSpacing: "0.1em", cursor: "pointer",
                                display: "flex", alignItems: "center", gap: 6,
                            }}
                        >
                            <RefreshCw size={11} /> Refresh Feed
                        </button>
                    </div>

                    <div style={{
                        display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "space-between", alignItems: "center",
                        background: T.card, border: borderLine, padding: 14,
                    }}>
                        <div style={{ position: "relative", flex: "1 1 280px", maxWidth: 420 }}>
                            <Search size={14} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: T.textDim }} />
                            <input
                                type="text"
                                placeholder="Search startups, instruments, sectors..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                style={{
                                    width: "100%", padding: "9px 12px 9px 36px", background: T.surface,
                                    border: borderLine, color: T.text, fontFamily: T.mono, fontSize: 12, outline: "none",
                                }}
                            />
                        </div>

                        {viewMode === "rounds" && (
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
                                <SlidersHorizontal size={13} style={{ color: T.textDim }} />
                                <select
                                    value={selectedSector}
                                    onChange={(e) => setSelectedSector(e.target.value)}
                                    style={{
                                        padding: "9px 12px", background: T.surface, border: borderLine,
                                        color: T.text, fontFamily: T.mono, fontSize: 11, outline: "none",
                                    }}
                                >
                                    {sectors.map((s) => (
                                        <option key={s} value={s}>{s === "All" ? "All Sectors" : s}</option>
                                    ))}
                                </select>
                                <select
                                    value={selectedInstrument}
                                    onChange={(e) => setSelectedInstrument(e.target.value)}
                                    style={{
                                        padding: "9px 12px", background: T.surface, border: borderLine,
                                        color: T.text, fontFamily: T.mono, fontSize: 11, outline: "none",
                                    }}
                                >
                                    <option value="All">All Instruments</option>
                                    <option value="safe">Post-Money SAFE</option>
                                    <option value="equity">Priced Equity</option>
                                    <option value="ccd">Compulsory Convertible Debenture (CCD)</option>
                                    <option value="revenue_share">Revenue Share</option>
                                </select>
                                <div style={{ display: "flex", border: borderLine }}>
                                    {(["all", "active", "pending_approval", "completed"] as const).map((tab) => (
                                        <button
                                            key={tab}
                                            onClick={() => setStatusTab(tab)}
                                            style={{
                                                padding: "8px 12px", border: "none", cursor: "pointer",
                                                fontFamily: T.mono, fontSize: 9, fontWeight: 700, textTransform: "uppercase",
                                                background: statusTab === tab ? T.goldMuted : "transparent",
                                                color: statusTab === tab ? T.gold : T.textDim,
                                            }}
                                        >
                                            {tab === "pending_approval" ? "Pending Review" : tab}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* ── Content Area ──────────────────────────────────────────── */}
                {loading ? (
                    <div style={{ textAlign: "center", padding: "80px 0", color: T.textDim, fontFamily: T.mono, fontSize: 11 }}>
                        <RefreshCw size={22} className="animate-spin" style={{ margin: "0 auto 12px", color: T.gold }} />
                        SYNCHRONIZING CAPITAL MARKETS LEDGER...
                    </div>
                ) : viewMode === "rounds" ? (
                    filteredCampaigns.length === 0 ? (
                        <div style={{ textAlign: "center", padding: "72px 24px", border: `1px dashed ${T.borderStrong}`, background: T.card }}>
                            <Building2 size={28} style={{ color: T.textDim, margin: "0 auto 12px" }} />
                            <h3 style={{ fontSize: 16, fontWeight: 700, color: T.text, margin: "0 0 6px" }}>No matching raise rounds</h3>
                            <p style={{ fontSize: 12, color: T.textMuted, margin: "0 0 18px" }}>
                                Adjust your filters or launch a verified fundraising round to open an institutional deal room.
                            </p>
                            {canLaunchRound && (
                                <button
                                    onClick={() => setShowLaunchModal(true)}
                                    style={{
                                        padding: "10px 20px", background: T.gold, border: "none", color: "#000",
                                        fontFamily: T.mono, fontSize: 10, fontWeight: 700, textTransform: "uppercase", cursor: "pointer",
                                    }}
                                >
                                    Launch First Raise Round
                                </button>
                            )}
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3" style={{ gap: 20 }}>
                            {filteredCampaigns.map((c) => {
                                const cid = c.id || c._id || "";
                                const settledPct = c.funding_goal > 0 ? Math.min(100, Math.round((c.amount_raised / c.funding_goal) * 100)) : 0;
                                const reservedTotal = c.allocation_summary?.total_reserved ?? c.amount_raised;
                                const reservedPct = c.funding_goal > 0 ? Math.min(100, Math.round((reservedTotal / c.funding_goal) * 100)) : 0;
                                const statusColor =
                                    c.status === "active" ? T.up :
                                    c.status === "pending_approval" ? T.warn :
                                    c.status === "frozen" || c.status === "rejected" ? T.down : T.gold;

                                return (
                                    <div
                                        key={cid}
                                        onClick={() => router.push(`/funding/${cid}`)}
                                        style={{
                                            background: T.card, border: borderLine, borderTop: `2px solid ${statusColor}`,
                                            padding: 22, display: "flex", flexDirection: "column", justifyContent: "space-between",
                                            gap: 18, cursor: "pointer", transition: "border-color 0.2s",
                                        }}
                                        onMouseEnter={(e) => (e.currentTarget.style.borderColor = T.goldBorder)}
                                        onMouseLeave={(e) => (e.currentTarget.style.borderColor = T.border)}
                                    >
                                        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                                            {/* Badges Row */}
                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                                    <span style={{
                                                        padding: "2px 8px", fontFamily: T.mono, fontSize: 8, fontWeight: 700,
                                                        textTransform: "uppercase", letterSpacing: "0.08em",
                                                        background: T.surface, border: `1px solid ${statusColor}40`, color: statusColor,
                                                    }}>
                                                        {c.status.replace("_", " ")}
                                                    </span>
                                                    <span style={{
                                                        padding: "2px 8px", fontFamily: T.mono, fontSize: 8, fontWeight: 700,
                                                        textTransform: "uppercase", background: T.goldMuted, border: `1px solid ${T.goldBorder}`, color: T.gold,
                                                    }}>
                                                        {(c.instrument_type || "safe").toUpperCase()}
                                                    </span>
                                                    {c.kyb_verified && (
                                                        <span style={{
                                                            display: "inline-flex", alignItems: "center", gap: 3,
                                                            padding: "2px 6px", fontFamily: T.mono, fontSize: 8, fontWeight: 700,
                                                            background: T.upBg, color: T.up, border: "1px solid rgba(91,175,133,0.3)",
                                                        }}>
                                                            <ShieldCheck size={9} /> KYB
                                                        </span>
                                                    )}
                                                </div>
                                                <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase" }}>
                                                    {c.sector || "Tech"} · {c.stage || "Seed"}
                                                </span>
                                            </div>

                                            {/* Title & Description */}
                                            <div>
                                                <div style={{ fontFamily: T.mono, fontSize: 10, color: T.goldDim, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 2 }}>
                                                    {c.company_name || c.owner_name}
                                                </div>
                                                <h3 style={{ fontSize: 17, fontWeight: 700, color: T.text, margin: "0 0 6px" }}>{c.title}</h3>
                                                <p style={{
                                                    fontSize: 12, color: T.textMuted, lineHeight: 1.5, margin: 0,
                                                    display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
                                                }}>
                                                    {c.description}
                                                </p>
                                            </div>

                                            {/* Institutional Terms Grid */}
                                            <div className="grid grid-cols-2" style={{ gap: 8 }}>
                                                <div style={{ padding: "10px 12px", background: T.surface, border: borderLine }}>
                                                    <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>Valuation / Cap</div>
                                                    <div style={{ fontFamily: T.mono, fontSize: 13, fontWeight: 700, color: T.text, marginTop: 2 }}>{formatINR(c.valuation)}</div>
                                                </div>
                                                <div style={{ padding: "10px 12px", background: T.surface, border: borderLine }}>
                                                    <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>Target Raise</div>
                                                    <div style={{ fontFamily: T.mono, fontSize: 13, fontWeight: 700, color: T.gold, marginTop: 2 }}>{formatINR(c.funding_goal)}</div>
                                                </div>
                                                <div style={{ padding: "10px 12px", background: T.surface, border: borderLine }}>
                                                    <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>Min Ticket</div>
                                                    <div style={{ fontFamily: T.mono, fontSize: 12, fontWeight: 600, color: T.text, marginTop: 2 }}>{formatINR(c.min_investment)}</div>
                                                </div>
                                                <div style={{ padding: "10px 12px", background: T.surface, border: borderLine }}>
                                                    <div style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>Indicative Equity</div>
                                                    <div style={{ fontFamily: T.mono, fontSize: 12, fontWeight: 600, color: T.text, marginTop: 2 }}>{c.equity_offered}%</div>
                                                </div>
                                            </div>

                                            {/* Escrow Progress */}
                                            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                                <div style={{ display: "flex", justifyContent: "space-between", fontFamily: T.mono, fontSize: 9, color: T.textMuted }}>
                                                    <span>ESCROW: <strong style={{ color: T.up }}>{formatINR(c.amount_raised)}</strong> ({settledPct}%)</span>
                                                    <span>RESERVED: {reservedPct}%</span>
                                                </div>
                                                <div style={{ width: "100%", height: 5, background: T.surface, position: "relative", overflow: "hidden" }}>
                                                    <div style={{ position: "absolute", inset: 0, width: `${reservedPct}%`, background: T.goldBorder }} />
                                                    <div style={{ position: "absolute", inset: 0, width: `${settledPct}%`, background: T.up }} />
                                                </div>
                                                <div style={{ display: "flex", justifyContent: "space-between", fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                                    <span>{c.allocation_summary?.investor_count || 0} Investors</span>
                                                    <span>{c.tranches?.length || 0} Escrow Tranches · {c.documents?.length || 0} Docs</span>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Actions */}
                                        <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 12, borderTop: borderLine }}>
                                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        router.push(`/funding/${cid}`);
                                                    }}
                                                    style={{
                                                        padding: "9px 10px", background: T.surface, border: borderLine,
                                                        color: T.text, fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                                        textTransform: "uppercase", cursor: "pointer",
                                                    }}
                                                >
                                                    Round Terms
                                                </button>
                                                <Link
                                                    href={`/funding/${cid}/deal-room`}
                                                    onClick={(e) => e.stopPropagation()}
                                                    style={{ textDecoration: "none" }}
                                                >
                                                    <button style={{
                                                        width: "100%", padding: "9px 10px", background: T.gold, border: `1px solid ${T.gold}`,
                                                        color: "#000", fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                                        textTransform: "uppercase", cursor: "pointer",
                                                        display: "flex", alignItems: "center", justifyContent: "center", gap: 5,
                                                    }}>
                                                        <Lock size={10} /> Deal Room
                                                    </button>
                                                </Link>
                                            </div>

                                            {isAdmin && c.status === "pending_approval" && (
                                                <button
                                                    onClick={(e) => handleApproveCampaign(e, cid)}
                                                    style={{
                                                        width: "100%", padding: "8px 10px", background: T.upBg,
                                                        border: "1px solid rgba(91,175,133,0.4)", color: T.up,
                                                        fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                                        textTransform: "uppercase", cursor: "pointer",
                                                    }}
                                                >
                                                    Approve Round for Live Capital Intake
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )
                ) : (
                    /* ── Live Pitch Sessions View ──────────────────────────── */
                    filteredSessions.length === 0 ? (
                        <div style={{ textAlign: "center", padding: "72px 24px", border: `1px dashed ${T.borderStrong}`, background: T.card }}>
                            <Play size={28} style={{ color: T.textDim, margin: "0 auto 12px" }} />
                            <h3 style={{ fontSize: 16, fontWeight: 700, color: T.text, margin: "0 0 6px" }}>No scheduled pitch sessions</h3>
                            <p style={{ fontSize: 12, color: T.textMuted, margin: 0 }}>
                                Apply for a live scheduled pitch slot via the Pitch Desk.
                            </p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3" style={{ gap: 20 }}>
                            {filteredSessions.map((s) => {
                                const sid = s.id || s._id || "";
                                const pct = s.funding_goal_hard_cap > 0
                                    ? Math.min(100, Math.round(((s.total_pledged || 0) / s.funding_goal_hard_cap) * 100))
                                    : 0;
                                return (
                                    <div
                                        key={sid}
                                        onClick={() => router.push(`/funding/${sid}`)}
                                        style={{
                                            background: T.card, border: borderLine, padding: 22,
                                            display: "flex", flexDirection: "column", justifyContent: "space-between",
                                            gap: 16, cursor: "pointer",
                                        }}
                                    >
                                        <div>
                                            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
                                                <span style={{
                                                    padding: "2px 8px", fontFamily: T.mono, fontSize: 8, fontWeight: 700, textTransform: "uppercase",
                                                    background: s.status === "live" ? "#EF4444" : T.goldMuted,
                                                    color: s.status === "live" ? "#FFF" : T.gold,
                                                    border: s.status === "live" ? "none" : `1px solid ${T.goldBorder}`,
                                                }}>
                                                    {s.status}
                                                </span>
                                                <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase" }}>
                                                    {s.sector} · {s.round_type}
                                                </span>
                                            </div>
                                            <h3 style={{ fontSize: 17, fontWeight: 700, color: T.text, margin: "0 0 6px" }}>{s.company_name}</h3>
                                            <p style={{ fontSize: 12, color: T.textMuted, lineHeight: 1.5, margin: "0 0 12px" }}>
                                                {s.company_description}
                                            </p>
                                            <div style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: T.mono, fontSize: 10, color: T.textDim }}>
                                                <Calendar size={11} style={{ color: T.gold }} />
                                                {new Date(s.scheduled_at).toLocaleString()}
                                            </div>
                                        </div>

                                        <div>
                                            <div style={{ display: "flex", justifyContent: "space-between", fontFamily: T.mono, fontSize: 9, color: T.textMuted, marginBottom: 6 }}>
                                                <span>PLEDGED: {formatINR(s.total_pledged)}</span>
                                                <span>CAP: {formatINR(s.funding_goal_hard_cap)} ({pct}%)</span>
                                            </div>
                                            <div style={{ width: "100%", height: 4, background: T.surface }}>
                                                <div style={{ height: "100%", width: `${pct}%`, background: T.gold }} />
                                            </div>
                                            <button style={{
                                                width: "100%", marginTop: 14, padding: "9px 12px",
                                                background: s.status === "live" ? "#EF4444" : "transparent",
                                                border: s.status === "live" ? "none" : `1px solid ${T.goldBorder}`,
                                                color: s.status === "live" ? "#FFF" : T.gold,
                                                fontFamily: T.mono, fontSize: 10, fontWeight: 700, textTransform: "uppercase", cursor: "pointer",
                                            }}>
                                                {s.status === "live" ? "Enter Live Pitch Room" : "View Pitch Briefing"}
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )
                )}
            </div>

            {/* ── Launch Raise Round Modal ──────────────────────────────────── */}
            {showLaunchModal && (
                <div style={{
                    position: "fixed", inset: 0, zIndex: 60, background: "rgba(0,0,0,0.78)",
                    backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
                }}>
                    <div style={{
                        width: "100%", maxWidth: 820, maxHeight: "90vh", overflowY: "auto",
                        background: T.card, border: `1px solid ${T.borderStrong}`, padding: 28,
                    }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: borderLine, paddingBottom: 14, marginBottom: 20 }}>
                            <div>
                                <div style={{ fontFamily: T.mono, fontSize: 9, color: T.gold, textTransform: "uppercase", letterSpacing: "0.12em" }}>
                                    Institutional Capital Raising
                                </div>
                                <h2 style={{ fontSize: 20, fontWeight: 700, color: T.text, margin: "4px 0 0" }}>
                                    Configure & Launch Fundraising Round
                                </h2>
                            </div>
                            <button onClick={() => setShowLaunchModal(false)} style={{ background: "transparent", border: "none", color: T.textDim, cursor: "pointer" }}>
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleLaunchRound} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                            {/* Section 1: Core Round Terms */}
                            <div className="grid grid-cols-1 md:grid-cols-2" style={{ gap: 14 }}>
                                <div>
                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 9, color: T.textMuted, textTransform: "uppercase", marginBottom: 6 }}>Legal Entity Name *</label>
                                    <input value={companyName} onChange={(e) => setCompanyName(e.target.value)} required placeholder="Acme Robotics Pvt Ltd" style={{ width: "100%", padding: 10, background: T.surface, border: borderLine, color: T.text, fontSize: 12 }} />
                                </div>
                                <div>
                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 9, color: T.textMuted, textTransform: "uppercase", marginBottom: 6 }}>Round Title *</label>
                                    <input value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="Seed Round — Post-Money SAFE" style={{ width: "100%", padding: 10, background: T.surface, border: borderLine, color: T.text, fontSize: 12 }} />
                                </div>
                                <div>
                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 9, color: T.textMuted, textTransform: "uppercase", marginBottom: 6 }}>Sector</label>
                                    <select value={sector} onChange={(e) => setSector(e.target.value)} style={{ width: "100%", padding: 10, background: T.surface, border: borderLine, color: T.text, fontSize: 12 }}>
                                        {["FinTech", "DeepTech / AI", "SaaS", "ClimateTech", "HealthTech", "Enterprise Infra", "Consumer"].map((s) => <option key={s}>{s}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 9, color: T.textMuted, textTransform: "uppercase", marginBottom: 6 }}>Instrument & Stage</label>
                                    <div className="grid grid-cols-2" style={{ gap: 8 }}>
                                        <select value={instrumentType} onChange={(e) => setInstrumentType(e.target.value)} style={{ width: "100%", padding: 10, background: T.surface, border: borderLine, color: T.text, fontSize: 12 }}>
                                            <option value="safe">Post-Money SAFE</option>
                                            <option value="equity">Priced Equity</option>
                                            <option value="ccd">CCD</option>
                                            <option value="revenue_share">Revenue Share</option>
                                        </select>
                                        <select value={stage} onChange={(e) => setStage(e.target.value)} style={{ width: "100%", padding: 10, background: T.surface, border: borderLine, color: T.text, fontSize: 12 }}>
                                            {["Pre-Seed", "Seed", "Series A", "Bridge"].map((st) => <option key={st}>{st}</option>)}
                                        </select>
                                    </div>
                                </div>
                                <div>
                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 9, color: T.textMuted, textTransform: "uppercase", marginBottom: 6 }}>CIN / EIN</label>
                                    <input value={cinOrEin} onChange={(e) => setCinOrEin(e.target.value)} placeholder="U72200DL2026PTC123456" style={{ width: "100%", padding: 10, background: T.surface, border: borderLine, color: T.text, fontSize: 12 }} />
                                </div>
                                <div>
                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 9, color: T.textMuted, textTransform: "uppercase", marginBottom: 6 }}>Company Website</label>
                                    <input value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} placeholder="https://company.com" style={{ width: "100%", padding: 10, background: T.surface, border: borderLine, color: T.text, fontSize: 12 }} />
                                </div>
                            </div>

                            <div>
                                <label style={{ display: "block", fontFamily: T.mono, fontSize: 9, color: T.textMuted, textTransform: "uppercase", marginBottom: 6 }}>Investment Thesis & Business Overview *</label>
                                <textarea value={description} onChange={(e) => setDescription(e.target.value)} required rows={3} placeholder="Explain unit economics, traction, moat, and capital deployment..." style={{ width: "100%", padding: 10, background: T.surface, border: borderLine, color: T.text, fontSize: 12 }} />
                            </div>

                            {/* Capital Terms */}
                            <div className="grid grid-cols-2 md:grid-cols-4" style={{ gap: 12 }}>
                                <div>
                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 9, color: T.textMuted, textTransform: "uppercase", marginBottom: 6 }}>Valuation / Cap (₹)</label>
                                    <input type="number" value={valuation} onChange={(e) => setValuation(e.target.value)} required style={{ width: "100%", padding: 10, background: T.surface, border: borderLine, color: T.text, fontSize: 12 }} />
                                </div>
                                <div>
                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 9, color: T.textMuted, textTransform: "uppercase", marginBottom: 6 }}>Target Goal (₹)</label>
                                    <input type="number" value={fundingGoal} onChange={(e) => setFundingGoal(e.target.value)} required style={{ width: "100%", padding: 10, background: T.surface, border: borderLine, color: T.text, fontSize: 12 }} />
                                </div>
                                <div>
                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 9, color: T.textMuted, textTransform: "uppercase", marginBottom: 6 }}>Equity Offered (%)</label>
                                    <input type="number" step="0.1" value={equityOffered} onChange={(e) => setEquityOffered(e.target.value)} required style={{ width: "100%", padding: 10, background: T.surface, border: borderLine, color: T.text, fontSize: 12 }} />
                                </div>
                                <div>
                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 9, color: T.textMuted, textTransform: "uppercase", marginBottom: 6 }}>Min Close (%)</label>
                                    <input type="number" value={minThreshold} onChange={(e) => setMinThreshold(e.target.value)} required style={{ width: "100%", padding: 10, background: T.surface, border: borderLine, color: T.text, fontSize: 12 }} />
                                </div>
                                <div>
                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 9, color: T.textMuted, textTransform: "uppercase", marginBottom: 6 }}>Min Ticket (₹)</label>
                                    <input type="number" value={minTicket} onChange={(e) => setMinTicket(e.target.value)} required style={{ width: "100%", padding: 10, background: T.surface, border: borderLine, color: T.text, fontSize: 12 }} />
                                </div>
                                <div>
                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 9, color: T.textMuted, textTransform: "uppercase", marginBottom: 6 }}>Max Ticket (₹)</label>
                                    <input type="number" value={maxTicket} onChange={(e) => setMaxTicket(e.target.value)} required style={{ width: "100%", padding: 10, background: T.surface, border: borderLine, color: T.text, fontSize: 12 }} />
                                </div>
                                <div>
                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 9, color: T.textMuted, textTransform: "uppercase", marginBottom: 6 }}>SAFE Discount (%)</label>
                                    <input type="number" value={safeDiscount} onChange={(e) => setSafeDiscount(e.target.value)} style={{ width: "100%", padding: 10, background: T.surface, border: borderLine, color: T.text, fontSize: 12 }} />
                                </div>
                                <div>
                                    <label style={{ display: "block", fontFamily: T.mono, fontSize: 9, color: T.textMuted, textTransform: "uppercase", marginBottom: 6 }}>Close Window (Days)</label>
                                    <input type="number" value={deadlineDays} onChange={(e) => setDeadlineDays(e.target.value)} style={{ width: "100%", padding: 10, background: T.surface, border: borderLine, color: T.text, fontSize: 12 }} />
                                </div>
                            </div>

                            {/* Real Financial Disclosures */}
                            <div style={{ padding: 16, background: T.surface, border: borderLine }}>
                                <div style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: T.gold, textTransform: "uppercase", marginBottom: 10 }}>
                                    Reported Financial Telemetry (Audited in Data Room)
                                </div>
                                <div className="grid grid-cols-2 md:grid-cols-4" style={{ gap: 10 }}>
                                    <input type="number" value={mrr} onChange={(e) => setMrr(e.target.value)} placeholder="MRR (₹)" style={{ padding: 9, background: T.card, border: borderLine, color: T.text, fontSize: 12 }} />
                                    <input type="number" value={burnRate} onChange={(e) => setBurnRate(e.target.value)} placeholder="Monthly Burn (₹)" style={{ padding: 9, background: T.card, border: borderLine, color: T.text, fontSize: 12 }} />
                                    <input type="number" value={runwayMonths} onChange={(e) => setRunwayMonths(e.target.value)} placeholder="Runway (Months)" style={{ padding: 9, background: T.card, border: borderLine, color: T.text, fontSize: 12 }} />
                                    <input type="number" value={payingCustomers} onChange={(e) => setPayingCustomers(e.target.value)} placeholder="Paying Customers" style={{ padding: 9, background: T.card, border: borderLine, color: T.text, fontSize: 12 }} />
                                </div>
                            </div>

                            {/* Structured Use of Funds */}
                            <div style={{ padding: 16, background: T.surface, border: borderLine }}>
                                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
                                    <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: T.gold, textTransform: "uppercase" }}>
                                        Use of Funds Allocation (Must = 100%)
                                    </span>
                                    <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: uofSum === 100 ? T.up : T.down }}>
                                        Total: {uofSum}%
                                    </span>
                                </div>
                                <div className="grid grid-cols-2 md:grid-cols-5" style={{ gap: 10 }}>
                                    {[
                                        { label: "Product (<=60%)", val: uofProduct, set: setUofProduct },
                                        { label: "GTM (<=50%)", val: uofGtm, set: setUofGtm },
                                        { label: "Hiring (<=50%)", val: uofHiring, set: setUofHiring },
                                        { label: "Ops (<=40%)", val: uofOperations, set: setUofOperations },
                                        { label: "Reserve (<=20%)", val: uofReserve, set: setUofReserve },
                                    ].map((item) => (
                                        <div key={item.label}>
                                            <label style={{ display: "block", fontFamily: T.mono, fontSize: 8, color: T.textDim, marginBottom: 4 }}>{item.label}</label>
                                            <input type="number" min={0} max={60} value={item.val} onChange={(e) => item.set(Number(e.target.value) || 0)} style={{ width: "100%", padding: 8, background: T.card, border: borderLine, color: T.text, fontSize: 12 }} />
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Milestone Escrow Tranches */}
                            <div style={{ padding: 16, background: T.surface, border: borderLine }}>
                                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
                                    <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: T.gold, textTransform: "uppercase" }}>
                                        Escrow Release Tranches (Must = 100%)
                                    </span>
                                    <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: trancheSum === 100 ? T.up : T.down }}>
                                        Total: {trancheSum}%
                                    </span>
                                </div>
                                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                    {tranches.map((t, idx) => (
                                        <div key={idx} style={{ display: "grid", gridTemplateColumns: "3fr 1fr", gap: 10 }}>
                                            <input
                                                value={t.label}
                                                onChange={(e) => setTranches((prev) => prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))}
                                                style={{ padding: 8, background: T.card, border: borderLine, color: T.text, fontSize: 12 }}
                                            />
                                            <input
                                                type="number"
                                                value={t.pct}
                                                onChange={(e) => setTranches((prev) => prev.map((x, i) => (i === idx ? { ...x, pct: Number(e.target.value) || 0 } : x)))}
                                                style={{ padding: 8, background: T.card, border: borderLine, color: T.text, fontSize: 12 }}
                                            />
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Real S3 Compliance Uploads */}
                            <div style={{ padding: 16, background: T.surface, border: borderLine }}>
                                <div style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 700, color: T.gold, textTransform: "uppercase", marginBottom: 12 }}>
                                    Mandatory S3 Compliance Vault (PDF / XLSX / CSV)
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2" style={{ gap: 12 }}>
                                    {[
                                        { key: "mca" as const, label: "Certificate of Incorporation / MCA *", url: mcaDocUrl, set: setMcaDocUrl },
                                        { key: "cap_table" as const, label: "Certified Cap Table *", url: capTableDocUrl, set: setCapTableDocUrl },
                                        { key: "financials" as const, label: "Financial Model / P&L MIS *", url: financialDocUrl, set: setFinancialDocUrl },
                                        { key: "pitch_deck" as const, label: "Investor Pitch Deck (Optional)", url: pitchDeckUrl, set: setPitchDeckUrl },
                                    ].map((doc) => (
                                        <label key={doc.key} style={{
                                            padding: 12, background: T.card, border: `1px dashed ${doc.url ? T.up : T.borderStrong}`,
                                            cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10,
                                        }}>
                                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                                {doc.url ? <CheckCircle2 size={14} style={{ color: T.up }} /> : <UploadCloud size={14} style={{ color: T.gold }} />}
                                                <span style={{ fontSize: 12, color: doc.url ? T.up : T.text }}>
                                                    {uploadingKey === doc.key ? "Uploading to S3..." : doc.url ? `${doc.label} (Uploaded)` : doc.label}
                                                </span>
                                            </div>
                                            <input type="file" accept=".pdf,.xlsx,.xls,.csv,.docx" style={{ display: "none" }} onChange={(e) => handleS3Upload(e, doc.key, doc.set)} />
                                        </label>
                                    ))}
                                </div>
                            </div>

                            <div style={{ display: "flex", justifyContent: "flex-end", gap: 12 }}>
                                <button type="button" onClick={() => setShowLaunchModal(false)} style={{ padding: "10px 18px", background: "transparent", border: borderLine, color: T.textMuted, fontFamily: T.mono, fontSize: 10, textTransform: "uppercase", cursor: "pointer" }}>
                                    Cancel
                                </button>
                                <button type="submit" disabled={submittingRound || !!uploadingKey} style={{ padding: "10px 24px", background: T.gold, border: "none", color: "#000", fontFamily: T.mono, fontSize: 10, fontWeight: 700, textTransform: "uppercase", cursor: "pointer", opacity: submittingRound ? 0.6 : 1 }}>
                                    {submittingRound ? "Submitting Round..." : "Submit Raise Round"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </DashboardLayout>
    );
}
