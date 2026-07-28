"use client";

import { useState, useEffect } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { NeonButton } from "@/components/ui/NeonButton";
import { GlassCard } from "@/components/ui/GlassCard";
import { motion, AnimatePresence } from "framer-motion";
import { 
    Lightbulb, Rocket, Search, Calendar, Users, TrendingUp, 
    Coins, Clock, SlidersHorizontal, Sparkles, ArrowUpRight, 
    Play, ShieldCheck, Heart, Award, Globe, Lock, ShieldAlert
} from "lucide-react";
import { ToastProvider, toast } from "@/components/ui/Toast";
import { useTheme } from "next-themes";
import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

// ─── Design Tokens (matches prospects/page.tsx) ──────────────────────────────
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
    text:       "var(--text-primary, #F0EDE6)",
    textMuted:  "var(--text-secondary, #8A8F9E)",
    textDim:    "var(--text-tertiary, #4D5265)",
    border:     "var(--border-subtle, rgba(255,255,255,0.07))",
    borderStrong: "var(--border-default, rgba(255,255,255,0.13))",
    surface:    "var(--surface-1, #10141F)",
    card:       "var(--card-bg, #0E1219)",
    mono:       "'DM Mono', monospace",
};

interface FoundingMember {
    name: string;
    role: string;
    bio?: string;
    linkedin_url?: string;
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
    scheduled_end_at: string;
    status: string;
    total_pledged: number;
    investor_count: number;
    watcher_count: number;
    website_url?: string;
    founding_team?: FoundingMember[];
}

export default function FundingPage() {
    const router = useRouter();
    const { resolvedTheme } = useTheme();
    const { user } = useAuth();
    const [mounted, setMounted] = useState(false);
    const [sessions, setSessions] = useState<PitchSession[]>([]);
    const [loading, setLoading] = useState(true);

    // Campaigns state
    const [campaigns, setCampaigns] = useState<any[]>([]);
    const [campaignsLoading, setCampaignsLoading] = useState(false);
    const [campaignsError, setCampaignsError] = useState<string | null>(null);
    const [viewMode, setViewMode] = useState<"rounds" | "huddles">("rounds");

    // Advanced search and filter states
    const [searchQuery, setSearchQuery] = useState("");
    const [selectedSector, setSelectedSector] = useState("All");
    const [selectedRound, setSelectedRound] = useState("All");
    const [activeTab, setActiveTab] = useState<"all" | "live" | "upcoming" | "past">("all");

    const fetchData = async () => {
        setLoading(true);
        try {
            // Attempt to load all sessions (including past ones) for a richer directory
            let data: PitchSession[] = [];
            try {
                data = await apiFetch("/fundraise/sessions/all");
            } catch (err) {
                // Fallback to active sessions if unauthorized or endpoint doesn't support list_all
                data = await apiFetch("/fundraise/sessions");
            }
            setSessions(data || []);
        } catch (err: any) {
            console.error("Failed to fetch pitching sessions:", err);
            toast("error", "Sync Error", "Could not load the pitching showcase catalog.");
        } finally {
            setLoading(false);
        }
    };

    const fetchCampaigns = async () => {
        setCampaignsLoading(true);
        setCampaignsError(null);
        try {
            const data = await apiFetch("/funding/campaigns");
            setCampaigns(data || []);
        } catch (err: any) {
            console.error("Failed to fetch campaigns:", err);
            if (err.status === 403 || err.message?.includes("Vetting") || err.message?.includes("forbidden")) {
                setCampaignsError("MCA Vetting & accredited Investor Verification is required to unlock verified startup raise rounds.");
            } else {
                setCampaignsError(err.message || "Failed to sync verified raise rounds.");
            }
        } finally {
            setCampaignsLoading(false);
        }
    };

    useEffect(() => {
        setMounted(true);
        fetchData();
    }, []);

    useEffect(() => {
        if (mounted && user) {
            fetchCampaigns();
        }
    }, [user, mounted]);

    if (!mounted) return null;

    // Helper: Generate a unique, beautiful gradient for the event card header based on venture name
    const getProceduralGradient = (name: string) => {
        let hash = 0;
        for (let i = 0; i < name.length; i++) {
            hash = name.charCodeAt(i) + ((hash << 5) - hash);
        }
        const colorPairs = [
            ["#6366f1", "#a855f7"], // Indigo -> Purple
            ["#0ea5e9", "#10b981"], // Sky -> Emerald
            ["#f59e0b", "#ef4444"], // Amber -> Red
            ["#ec4899", "#8b5cf6"], // Pink -> Violet
            ["#10b981", "#06b6d4"], // Emerald -> Cyan
            ["#14b8a6", "#6366f1"], // Teal -> Indigo
            ["#3b82f6", "#ec4899"], // Blue -> Pink
            ["#f43f5e", "#f59e0b"], // Rose -> Amber
        ];
        const index = Math.abs(hash) % colorPairs.length;
        const colors = colorPairs[index];
        return `linear-gradient(135deg, ${colors[0]} 0%, ${colors[1]} 100%)`;
    };

    const formatSessionTime = (dateStr: string) => {
        const d = new Date(dateStr);
        return d.toLocaleString("en-US", {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
            hour12: true
        });
    };

    // Calculate dynamically for filters
    const sectors = ["All", ...Array.from(new Set(sessions.map(s => s.sector).filter(Boolean)))];
    const roundTypes = ["All", ...Array.from(new Set(sessions.map(s => s.round_type).filter(Boolean)))];

    // Filter sessions based on selection tabs and search inputs
    const filteredSessions = sessions.filter(s => {
        const matchesSearch = 
            s.company_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            s.company_description.toLowerCase().includes(searchQuery.toLowerCase()) ||
            s.sector.toLowerCase().includes(searchQuery.toLowerCase());

        const matchesSector = selectedSector === "All" || s.sector === selectedSector;
        const matchesRound = selectedRound === "All" || s.round_type === selectedRound;

        const isLive = s.status === "live";
        const isUpcoming = s.status === "scheduled";
        const isPast = ["completed", "failed", "cancelled"].includes(s.status);

        let matchesTab = true;
        if (activeTab === "live") matchesTab = isLive;
        else if (activeTab === "upcoming") matchesTab = isUpcoming;
        else if (activeTab === "past") matchesTab = isPast;

        return matchesSearch && matchesSector && matchesRound && matchesTab;
    });

    // Overview Stats
    const liveCount = sessions.filter(s => s.status === "live").length;
    const upcomingCount = sessions.filter(s => s.status === "scheduled").length;
    const totalPledgesValue = sessions.reduce((sum, s) => sum + (s.total_pledged || 0), 0);

    const borderLine = `1px solid ${T.border}`;

    return (
        <DashboardLayout>
            <ToastProvider />
            <style>{`
                @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600&family=Outfit:wght@300;400;500;600;700;800;900&display=swap');
                .funding-select-dropdown {
                    appearance: none;
                    background-image: url("data:image/svg+xml;charset=UTF-8,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23F5C563' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3e%3cpolyline points='6 9 12 15 18 9'%3e%3c/polyline%3e%3c/svg%3e");
                    background-repeat: no-repeat;
                    background-position: right 12px center;
                    background-size: 12px;
                }
                .hero-flex-container {
                    display: flex;
                    flex-direction: column;
                    gap: 24px;
                    justify-content: space-between;
                }
                @media (min-width: 768px) {
                    .hero-flex-container {
                        flex-direction: row;
                    }
                }
            `}</style>

            <div style={{ maxWidth: 1400, margin: "0 auto", padding: "28px 24px 80px", fontFamily: "Outfit, sans-serif" }}>
                
                {/* Hero Showcase Banner */}
                <div style={{ 
                    position: "relative",
                    borderRadius: "20px",
                    overflow: "hidden",
                    border: `1px solid ${T.borderStrong}`,
                    backgroundColor: T.card,
                    padding: "32px",
                    marginBottom: "32px"
                }}>
                    <div className="hero-flex-container">
                        <div style={{ maxWidth: "680px" }}>
                            <div style={{ 
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "6px",
                                padding: "4px 12px",
                                borderRadius: "9999px",
                                background: T.goldMuted,
                                border: `1px solid ${T.goldBorder}`,
                                fontSize: "10px",
                                fontFamily: T.mono,
                                fontWeight: 600,
                                color: T.gold,
                                textTransform: "uppercase",
                                letterSpacing: "0.1em",
                                marginBottom: "16px"
                            }}>
                                <Sparkles size={11} /> Vetted Pitch Showcase
                            </div>
                            <h1 style={{ fontSize: "28px", fontWeight: 700, color: T.text, margin: "0 0 12px", letterSpacing: "-0.02em" }}>
                                Ecosystem Pitch Showcase
                            </h1>
                            <p style={{ fontSize: "13px", color: T.textMuted, margin: 0, lineHeight: 1.6 }}>
                                Discover early-stage startups hosting live backing sessions. Join interactive video huddles, review company credentials, and commit milestone-based backing options directly.
                            </p>
                        </div>

                        {/* Top-Level Quick Statistics */}
                        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "16px" }}>
                            <div style={{ 
                                padding: "16px",
                                borderRadius: "12px",
                                backgroundColor: T.surface,
                                border: borderLine,
                                minWidth: "130px",
                                textAlign: "center"
                            }}>
                                <span style={{ fontSize: "9px", fontFamily: T.mono, fontWeight: 600, textTransform: "uppercase", color: T.textDim, letterSpacing: "0.1em" }}>Live Now</span>
                                <span style={{ fontSize: "22px", fontFamily: T.mono, fontWeight: 700, color: "#EF4444", marginTop: "6px", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}>
                                    <span style={{ width: "8px", height: "8px", borderRadius: "50%", backgroundColor: "#EF4444", display: "inline-block" }} />
                                    {liveCount}
                                </span>
                            </div>
                            <div style={{ 
                                padding: "16px",
                                borderRadius: "12px",
                                backgroundColor: T.surface,
                                border: borderLine,
                                minWidth: "130px",
                                textAlign: "center"
                            }}>
                                <span style={{ fontSize: "9px", fontFamily: T.mono, fontWeight: 600, textTransform: "uppercase", color: T.textDim, letterSpacing: "0.1em" }}>Scheduled</span>
                                <span style={{ fontSize: "22px", fontFamily: T.mono, fontWeight: 700, color: T.text, marginTop: "6px", display: "block" }}>
                                    {upcomingCount}
                                </span>
                            </div>
                            <div style={{ 
                                padding: "16px",
                                borderRadius: "12px",
                                backgroundColor: T.surface,
                                border: borderLine,
                                minWidth: "160px",
                                textAlign: "center"
                            }}>
                                <span style={{ fontSize: "9px", fontFamily: T.mono, fontWeight: 600, textTransform: "uppercase", color: T.textDim, letterSpacing: "0.1em" }}>Total Raised</span>
                                <span style={{ fontSize: "22px", fontFamily: T.mono, fontWeight: 700, color: T.up, marginTop: "6px", display: "block" }}>
                                    ₹{totalPledgesValue.toLocaleString()}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Filter and Search Controls Toolbar */}
                <div style={{ display: "flex", flexDirection: "column", gap: "16px", marginBottom: "28px" }}>
                    <div style={{ 
                        display: "flex",
                        flexDirection: "row",
                        flexWrap: "wrap",
                        gap: "16px",
                        justifyContent: "space-between",
                        alignItems: "center",
                        backgroundColor: T.card,
                        border: borderLine,
                        borderRadius: "16px",
                        padding: "16px"
                    }}>
                        <div style={{ position: "relative", width: "100%", maxWidth: "400px" }}>
                            <Search size={14} style={{ position: "absolute", left: "14px", top: "50%", transform: "translateY(-50%)", color: T.textDim }} />
                            <input 
                                type="text" 
                                placeholder="Search ventures, sectors, categories..." 
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                style={{
                                    width: "100%",
                                    padding: "10px 14px 10px 38px",
                                    fontSize: "12px",
                                    fontWeight: 500,
                                    borderRadius: "8px",
                                    backgroundColor: T.surface,
                                    border: borderLine,
                                    color: T.text,
                                    outline: "none",
                                    fontFamily: T.mono
                                }}
                            />
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: "12px", width: "100%", maxWidth: "450px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "6px", whiteSpace: "nowrap" }}>
                                <SlidersHorizontal size={12} style={{ color: T.textDim }} />
                                <span style={{ fontSize: "11px", fontWeight: 600, color: T.textMuted, fontFamily: T.mono }}>FILTERS:</span>
                            </div>
                            
                            {/* Sector Select */}
                            <select
                                value={selectedSector}
                                onChange={(e) => setSelectedSector(e.target.value)}
                                className="funding-select-dropdown"
                                style={{
                                    flex: 1,
                                    fontSize: "11px",
                                    fontWeight: 500,
                                    padding: "9px 28px 9px 12px",
                                    borderRadius: "8px",
                                    backgroundColor: T.surface,
                                    border: borderLine,
                                    color: T.text,
                                    outline: "none",
                                    fontFamily: T.mono,
                                    cursor: "pointer"
                                }}
                            >
                                <option value="All">All Sectors</option>
                                {sectors.filter(s => s !== "All").map(sec => (
                                    <option key={sec} value={sec}>{sec}</option>
                                ))}
                            </select>

                            {/* Round Type Select */}
                            <select
                                value={selectedRound}
                                onChange={(e) => setSelectedRound(e.target.value)}
                                className="funding-select-dropdown"
                                style={{
                                    flex: 1,
                                    fontSize: "11px",
                                    fontWeight: 500,
                                    padding: "9px 28px 9px 12px",
                                    borderRadius: "8px",
                                    backgroundColor: T.surface,
                                    border: borderLine,
                                    color: T.text,
                                    outline: "none",
                                    fontFamily: T.mono,
                                    cursor: "pointer"
                                }}
                            >
                                <option value="All">All Rounds</option>
                                {roundTypes.filter(r => r !== "All").map(round => (
                                    <option key={round} value={round}>{round.replace("_", " ").toUpperCase()}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    {/* Status Tabs Navigation */}
                    <div style={{ display: "flex", borderBottom: borderLine, overflowX: "auto" }}>
                        {[
                            { id: "all", label: "All Pitches", count: sessions.length },
                            { id: "live", label: "🔴 Live Now", count: liveCount },
                            { id: "upcoming", label: "📅 Upcoming", count: upcomingCount },
                            { id: "past", label: "✅ Past Pitches", count: sessions.filter(s => ["completed", "failed", "cancelled"].includes(s.status)).length }
                        ].map((tab) => (
                            <button
                                key={tab.id}
                                onClick={() => setActiveTab(tab.id as any)}
                                style={{
                                    padding: "12px 24px",
                                    fontSize: "11px",
                                    fontWeight: 600,
                                    fontFamily: T.mono,
                                    letterSpacing: "0.08em",
                                    textTransform: "uppercase",
                                    background: "transparent",
                                    border: "none",
                                    borderBottom: activeTab === tab.id ? `2px solid ${T.gold}` : "2px solid transparent",
                                    color: activeTab === tab.id ? T.gold : T.textDim,
                                    cursor: "pointer",
                                    transition: "all 0.2s",
                                    whiteSpace: "nowrap"
                                }}
                            >
                                {tab.label}
                                <span style={{
                                    marginLeft: "8px",
                                    padding: "2px 6px",
                                    fontSize: "9px",
                                    fontWeight: 700,
                                    borderRadius: "4px",
                                    backgroundColor: T.surface,
                                    border: borderLine,
                                    color: T.textMuted
                                }}>
                                    {tab.count}
                                </span>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Showcases Cards Listings */}
                {loading ? (
                    <div style={{ textAlign: "center", padding: "80px 0" }}>
                        <div style={{
                            width: "32px",
                            height: "32px",
                            border: `3px solid ${T.goldBorder}`,
                            borderTopColor: T.gold,
                            borderRadius: "50%",
                            margin: "0 auto 16px",
                            animation: "spin 1s linear infinite"
                        }} />
                        <p style={{ fontSize: "11px", color: T.textDim, fontFamily: T.mono, textTransform: "uppercase", letterSpacing: "0.1em" }}>Synchronizing showcase sessions...</p>
                        <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
                    </div>
                ) : filteredSessions.length === 0 ? (
                    <div style={{
                        textAlign: "center",
                        padding: "80px 32px",
                        border: `1px dashed ${T.borderStrong}`,
                        borderRadius: "20px",
                        backgroundColor: T.card,
                    }}>
                        <div style={{
                            width: "48px",
                            height: "48px",
                            borderRadius: "50%",
                            backgroundColor: T.surface,
                            border: borderLine,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            margin: "0 auto 16px",
                            color: T.textDim
                        }}>
                            <Lightbulb size={20} />
                        </div>
                        <h3 style={{ fontSize: "15px", fontWeight: 600, color: T.text, margin: "0 0 6px" }}>No sessions found</h3>
                        <p style={{ fontSize: "12px", color: T.textDim, margin: "0 0 20px" }}>Try modifying your search queries or filter attributes.</p>
                        <button 
                            onClick={() => {
                                setSearchQuery("");
                                setSelectedSector("All");
                                setSelectedRound("All");
                                setActiveTab("all");
                            }}
                            style={{
                                padding: "8px 16px",
                                fontSize: "10px",
                                fontFamily: T.mono,
                                fontWeight: 600,
                                textTransform: "uppercase",
                                letterSpacing: "0.08em",
                                color: T.gold,
                                background: T.goldMuted,
                                border: `1px solid ${T.goldBorder}`,
                                cursor: "pointer",
                                borderRadius: "4px"
                            }}
                        >
                            Reset Showcase Filters
                        </button>
                    </div>
                ) : (
                    <div style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
                        gap: "24px"
                    }}>
                        {filteredSessions.map((s, idx) => {
                            const isLive = s.status === "live";
                            const isUpcoming = s.status === "scheduled";
                            const isPast = ["completed", "failed", "cancelled"].includes(s.status);
                            
                            const hardCap = s.funding_goal_hard_cap || 1;
                            const totalPledging = s.total_pledged || 0;
                            const progressPct = Math.min(100, Math.round((totalPledging / hardCap) * 100));

                            // Initials for virtual logo
                            const companyInitials = s.company_name.split(" ").map(w => w[0]).join("").substring(0, 2).toUpperCase();

                            return (
                                <div
                                    key={s.id || s._id}
                                    onClick={() => router.push(`/funding/${s.id || s._id}`)}
                                    style={{
                                        display: "flex",
                                        flexDirection: "column",
                                        justifyContent: "space-between",
                                        backgroundColor: T.card,
                                        border: borderLine,
                                        borderRadius: "20px",
                                        overflow: "hidden",
                                        cursor: "pointer",
                                        transition: "all 0.25s"
                                    }}
                                    onMouseEnter={e => {
                                        e.currentTarget.style.borderColor = T.goldBorder;
                                        e.currentTarget.style.boxShadow = `0 12px 40px rgba(201, 169, 110, 0.04)`;
                                    }}
                                    onMouseLeave={e => {
                                        e.currentTarget.style.borderColor = T.border;
                                        e.currentTarget.style.boxShadow = "none";
                                    }}
                                >
                                    
                                    {/* Card Banner with dynamic procedural colors */}
                                    <div 
                                        style={{ 
                                            height: "110px", 
                                            width: "100%", 
                                            position: "relative", 
                                            padding: "16px", 
                                            display: "flex", 
                                            alignItems: "flex-start", 
                                            justifyContent: "space-between",
                                            background: getProceduralGradient(s.company_name)
                                        }}
                                    >
                                        <div style={{ position: "absolute", inset: 0, backgroundColor: "rgba(0,0,0,0.15)" }} />
                                        
                                        {/* Status Badge */}
                                        <div style={{ zIndex: 10 }}>
                                            {isLive ? (
                                                <span style={{ 
                                                    padding: "4px 8px", 
                                                    borderRadius: "4px", 
                                                    fontSize: "8px", 
                                                    fontFamily: T.mono,
                                                    fontWeight: 700, 
                                                    letterSpacing: "0.1em", 
                                                    textTransform: "uppercase", 
                                                    backgroundColor: "#EF4444", 
                                                    color: "#FFFFFF",
                                                    border: "1px solid rgba(255,255,255,0.2)",
                                                    display: "flex",
                                                    alignItems: "center",
                                                    gap: "4px"
                                                }}>
                                                    <span style={{ width: "6px", height: "6px", borderRadius: "50%", backgroundColor: "#FFFFFF", display: "inline-block" }} />
                                                    LIVE
                                                </span>
                                            ) : isUpcoming ? (
                                                <span style={{ 
                                                    padding: "4px 8px", 
                                                    borderRadius: "4px", 
                                                    fontSize: "8px", 
                                                    fontFamily: T.mono,
                                                    fontWeight: 700, 
                                                    letterSpacing: "0.1em", 
                                                    textTransform: "uppercase", 
                                                    backgroundColor: "rgba(0,0,0,0.6)", 
                                                    color: T.gold,
                                                    border: `1px solid ${T.goldBorder}`,
                                                    display: "flex",
                                                    alignItems: "center",
                                                    gap: "4px"
                                                }}>
                                                    <Clock size={8} /> UPCOMING
                                                </span>
                                            ) : (
                                                <span style={{ 
                                                    padding: "4px 8px", 
                                                    borderRadius: "4px", 
                                                    fontSize: "8px", 
                                                    fontFamily: T.mono,
                                                    fontWeight: 700, 
                                                    letterSpacing: "0.1em", 
                                                    textTransform: "uppercase", 
                                                    backgroundColor: "rgba(0,0,0,0.6)", 
                                                    color: T.up,
                                                    border: `1px solid ${T.border}`,
                                                    display: "flex",
                                                    alignItems: "center",
                                                    gap: "4px"
                                                }}>
                                                    <Award size={8} /> COMPLETED
                                                </span>
                                            )}
                                        </div>

                                        {/* Round Type Label */}
                                        <span style={{ 
                                            zIndex: 10, 
                                            padding: "2px 6px", 
                                            borderRadius: "2px", 
                                            fontSize: "8px", 
                                            fontFamily: T.mono,
                                            fontWeight: 700, 
                                            letterSpacing: "0.05em", 
                                            textTransform: "uppercase", 
                                            backgroundColor: "rgba(255,255,255,0.25)", 
                                            color: "#FFFFFF"
                                        }}>
                                            {s.round_type.replace("_", " ")}
                                        </span>
                                    </div>

                                    {/* Card Content */}
                                    <div style={{ padding: "20px", display: "flex", flexDirection: "column", gap: "16px", position: "relative" }}>
                                        
                                        {/* Venture virtual avatar (overlaps card banner) */}
                                        <div style={{ 
                                            width: "44px", 
                                            height: "44px", 
                                            borderRadius: "10px", 
                                            backgroundColor: T.surface, 
                                            border: `1px solid ${T.borderStrong}`, 
                                            display: "flex", 
                                            alignItems: "center", 
                                            justifyContent: "center", 
                                            fontWeight: 800, 
                                            fontSize: "13px", 
                                            color: T.gold, 
                                            marginTop: "-42px", 
                                            position: "relative", 
                                            zIndex: 10,
                                            boxShadow: "0 4px 10px rgba(0,0,0,0.15)"
                                        }}>
                                            {companyInitials}
                                        </div>

                                        <div>
                                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "4px" }}>
                                                <h3 style={{
                                                    fontWeight: 700,
                                                    fontSize: "15px",
                                                    color: T.text,
                                                    margin: 0,
                                                    whiteSpace: "nowrap",
                                                    overflow: "hidden",
                                                    textOverflow: "ellipsis"
                                                }}>
                                                    {s.company_name}
                                                </h3>
                                                <span style={{ 
                                                    padding: "2px 6px", 
                                                    borderRadius: "4px", 
                                                    fontSize: "8px", 
                                                    fontFamily: T.mono,
                                                    fontWeight: 600, 
                                                    textTransform: "uppercase", 
                                                    backgroundColor: T.goldMuted, 
                                                    color: T.gold, 
                                                    border: `1px solid ${T.goldBorder}`, 
                                                    whiteSpace: "nowrap"
                                                }}>
                                                    {s.sector}
                                                </span>
                                            </div>

                                            {/* Schedule Date Details */}
                                            <div style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "9px", color: T.textDim, fontFamily: T.mono, textTransform: "uppercase", marginBottom: "8px" }}>
                                                <Calendar size={10} style={{ color: T.gold }} />
                                                <span>{formatSessionTime(s.scheduled_at)}</span>
                                            </div>

                                            <p style={{ 
                                                fontSize: "12px", 
                                                color: T.textMuted, 
                                                lineHeight: 1.5,
                                                margin: 0,
                                                height: "54px",
                                                overflow: "hidden",
                                                textOverflow: "ellipsis",
                                                display: "-webkit-box",
                                                WebkitLineClamp: 3,
                                                WebkitBoxOrient: "vertical"
                                            }}>
                                                {s.company_description}
                                            </p>
                                        </div>

                                        {/* Metrics and Raising Progression */}
                                        <div style={{ paddingTop: "12px", borderTop: borderLine, display: "flex", flexDirection: "column", gap: "8px" }}>
                                            
                                            {/* Capital commitments progress */}
                                            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "9px", fontFamily: T.mono, color: T.textDim }}>
                                                    <span>RAISED: ₹{totalPledging.toLocaleString()}</span>
                                                    <span>{progressPct}%</span>
                                                </div>
                                                
                                                <div style={{ width: "100%", height: "4px", backgroundColor: T.surface, borderRadius: "2px", overflow: "hidden", position: "relative" }}>
                                                    <div 
                                                        style={{ 
                                                            height: "100%", 
                                                            backgroundColor: T.gold,
                                                            width: `${progressPct}%`,
                                                            transition: "width 0.3s ease"
                                                        }}
                                                    />
                                                </div>
                                            </div>

                                            {/* Backers / Watchers Count & Speakers row */}
                                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                                                <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "9px", fontFamily: T.mono, color: T.textDim }}>
                                                    <span style={{ display: "flex", alignItems: "center", gap: "3px" }}>
                                                        <Coins size={10} style={{ color: T.up }} />
                                                        {s.investor_count || 0} Backers
                                                    </span>
                                                    <span style={{ display: "flex", alignItems: "center", gap: "3px" }}>
                                                        <Users size={10} style={{ color: T.gold }} />
                                                        {s.watcher_count || 0} Watching
                                                    </span>
                                                </div>

                                                {/* Founding speakers list */}
                                                {s.founding_team && s.founding_team.length > 0 && (
                                                    <div style={{ display: "flex", marginLeft: "auto", marginRight: 0 }}>
                                                        {s.founding_team.slice(0, 3).map((f, fIdx) => (
                                                            <div 
                                                                key={fIdx}
                                                                title={`${f.name} - ${f.role}`}
                                                                style={{
                                                                    width: "18px",
                                                                    height: "18px",
                                                                    borderRadius: "50%",
                                                                    border: `1px solid ${T.card}`,
                                                                    backgroundColor: T.surface,
                                                                    display: "flex",
                                                                    alignItems: "center",
                                                                    justifyContent: "center",
                                                                    fontSize: "7px",
                                                                    fontFamily: T.mono,
                                                                    fontWeight: 700,
                                                                    color: T.gold,
                                                                    marginLeft: fIdx > 0 ? "-6px" : "0",
                                                                    zIndex: 3 - fIdx
                                                                }}
                                                            >
                                                                {f.name.split(" ").map(n => n[0]).join("").substring(0, 2)}
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        {/* Interactive Action CTA */}
                                        <div style={{ display: "flex", flexDirection: "column", gap: "8px", paddingTop: "4px" }}>
                                            {isLive ? (
                                                <button 
                                                    style={{
                                                        width: "100%",
                                                        padding: "8px 12px",
                                                        fontSize: "11px",
                                                        fontFamily: T.mono,
                                                        fontWeight: 700,
                                                        textTransform: "uppercase",
                                                        backgroundColor: "#EF4444",
                                                        color: "#FFFFFF",
                                                        border: "none",
                                                        borderRadius: "4px",
                                                        cursor: "pointer",
                                                        display: "flex",
                                                        alignItems: "center",
                                                        justifyContent: "center",
                                                        gap: "6px"
                                                    }}
                                                >
                                                    <Play size={10} fill="currentColor" /> Enter Pitch Room
                                                </button>
                                            ) : isUpcoming ? (
                                                <button 
                                                    style={{
                                                        width: "100%",
                                                        padding: "8px 12px",
                                                        fontSize: "11px",
                                                        fontFamily: T.mono,
                                                        fontWeight: 700,
                                                        textTransform: "uppercase",
                                                        backgroundColor: "transparent",
                                                        color: T.gold,
                                                        border: `1px solid ${T.goldBorder}`,
                                                        borderRadius: "4px",
                                                        cursor: "pointer"
                                                    }}
                                                >
                                                    Register / View Slide Deck
                                                </button>
                                            ) : (
                                                <button 
                                                    style={{
                                                        width: "100%",
                                                        padding: "8px 12px",
                                                        fontSize: "11px",
                                                        fontFamily: T.mono,
                                                        fontWeight: 700,
                                                        textTransform: "uppercase",
                                                        backgroundColor: "transparent",
                                                        color: T.textMuted,
                                                        border: borderLine,
                                                        borderRadius: "4px",
                                                        cursor: "pointer"
                                                    }}
                                                >
                                                    View Pitch Summary
                                                </button>
                                            )}

                                            <Link href={`/funding/${s.id || s._id}/deal-room`} onClick={(e) => e.stopPropagation()} style={{ width: "100%" }}>
                                                <button 
                                                    style={{
                                                        width: "100%",
                                                        padding: "8px 12px",
                                                        fontSize: "11px",
                                                        fontFamily: T.mono,
                                                        fontWeight: 700,
                                                        textTransform: "uppercase",
                                                        backgroundColor: "transparent",
                                                        color: T.gold,
                                                        border: `1px solid ${T.goldBorder}`,
                                                        borderRadius: "4px",
                                                        cursor: "pointer",
                                                        display: "flex",
                                                        alignItems: "center",
                                                        justifyContent: "center",
                                                        gap: "6px"
                                                    }}
                                                >
                                                    <ShieldCheck size={11} /> Gated Deal Room
                                                </button>
                                            </Link>
                                        </div>
                                    </div>

                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </DashboardLayout>
    );
}