"use client";

import React, { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
    Sparkles, Rocket, Star, Share2, Plus, X, Github, ExternalLink,
    RefreshCw, Info, ArrowRight, ChevronDown, ChevronLeft, ChevronRight,
    Search, LayoutGrid, List, Play, Eye, Trash2, ArrowUpRight,
    ShieldCheck, Building2, Layers, Compass, TrendingUp, Users,
    Target, Clock, Terminal, Globe, Award, CheckCircle2,
    Calendar, SlidersHorizontal, Coins, Lightbulb, Code
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { apiFetch } from "@/lib/api";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { toast, ToastProvider } from "@/components/ui/Toast";
import { DealMemoModal } from "@/components/memo/DealMemoModal";

// ─── Design Tokens (Matches app/funding/page.tsx & prospects/page.tsx) ─────────
const T = {
    gold:         "var(--accent-violet, #FFFFFF)",
    goldMuted:    "var(--accent-soft, rgba(255,255,255,0.09))",
    goldBorder:   "var(--accent-border, rgba(255,255,255,0.28))",
    up:           "#10B981",
    upBg:         "rgba(16, 185, 129,0.08)",
    warn:         "var(--text-secondary, #A1A1AA)",
    warnBg:       "rgba(196,160,58,0.08)",
    neutral:      "#6B7280",
    neutralBg:    "rgba(107,114,128,0.08)",
    text:         "var(--text-primary, #FFFFFF)",
    textMuted:    "var(--text-secondary, #A1A1AA)",
    textDim:      "var(--text-tertiary, #71717A)",
    border:       "var(--border-subtle, rgba(255,255,255,0.07))",
    borderStrong: "var(--border-default, rgba(255,255,255,0.13))",
    surface:      "var(--surface-1, #0C0C0E)",
    card:         "var(--card-bg, #0C0C0E)",
    mono:         "'DM Mono', monospace",
};

// ─── Types ─────────────────────────────────────────────────────────────────────
interface POCItem {
    id: string;
    title: string;
    description: string;
    tags: string[];
    author_id: string;
    author_name: string;
    upvotes: number;
    demo_url?: string;
    github_url?: string;
    stage: string;
    seeking: string;
    created_at: string;
}

// ─── Procedural Gradient Generator (Matches app/funding/page.tsx) ──────────────
const getProceduralGradient = (str: string = "") => {
    let hash = 0;
    for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
    const colorPairs = [
        ["#10b981", "#06b6d4"], // Emerald -> Cyan
        ["#14b8a6", "#6366f1"], // Teal -> Indigo
        ["#3b82f6", "#ec4899"], // Blue -> Pink
        ["#f43f5e", "#f59e0b"], // Rose -> Amber
        ["#8b5cf6", "#ec4899"], // Violet -> Pink
        ["#d97706", "#dc2626"], // Amber -> Red
    ];
    const index = Math.abs(hash) % colorPairs.length;
    const colors = colorPairs[index];
    return `linear-gradient(135deg, ${colors[0]} 0%, ${colors[1]} 100%)`;
};

// ─── Video & Media Parsing Helpers ─────────────────────────────────────────────
const getYoutubeId = (url: string) => {
    const m = url.match(/^.*(youtu\.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=|shorts\/)([^#&?]*).*/);
    return m && m[2].length === 11 ? m[2] : null;
};
const getVimeoId = (url: string) => {
    const m = url.match(/vimeo\.com\/(?:channels\/(?:\w+\/)?|groups\/[^/]*\/videos\/|video\/|)(\d+)/);
    return m ? m[1] : null;
};
const getLoomId = (url: string) => {
    const m = url.match(/loom\.com\/(?:share|embed)\/([a-zA-Z0-9]+)/);
    return m ? m[1] : null;
};
const isDirectVideo = (url: string) => {
    const c = url.split("?")[0].split("#")[0].toLowerCase();
    return [".mp4", ".webm", ".ogg"].some(e => c.endsWith(e));
};
const isImage = (url: string) => {
    const c = url.split("?")[0].split("#")[0].toLowerCase();
    return [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"].some(e => c.endsWith(e));
};

// ─── Stage Styling System ──────────────────────────────────────────────────────
const STAGES: Record<string, { label: string; color: string }> = {
    idea:       { label: "Idea / Thesis", color: "#60A5FA" },
    prototype:  { label: "Prototype",     color: T.gold },
    mvp:        { label: "Live MVP",      color: T.up },
    funded:     { label: "Seed Backed",   color: "#C084FC" },
};

const SEEKING_CONFIG: Record<string, { label: string; color: string }> = {
    investment:   { label: "Seeking Capital",     color: T.gold },
    "co-founder": { label: "Seeking Co-Founder",  color: "#22D3EE" },
    mentorship:   { label: "Seeking Advisory",    color: T.up },
    partnerships: { label: "Seeking Partners",    color: "#A78BFA" },
};

// ─── Main Component ────────────────────────────────────────────────────────────
export default function IncubatorPage() {
    const router = useRouter();
    const { user } = useAuth();
    const [mounted, setMounted] = useState(false);
    const [pocs, setPocs] = useState<POCItem[]>([]);
    const [campaigns, setCampaigns] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [starredIds, setStarredIds] = useState<Set<string>>(new Set());

    // Search, Filters & View Modes
    const [searchQuery, setSearchQuery] = useState("");
    const [selectedStage, setSelectedStage] = useState("All");
    const [selectedSeeking, setSelectedSeeking] = useState("All");
    const [activeTab, setActiveTab] = useState<"all" | "prototype" | "mvp" | "seeking">("all");
    const [viewMode, setViewMode] = useState<"grid" | "table">("grid");

    // Modals
    const [selectedPocForDossier, setSelectedPocForDossier] = useState<POCItem | null>(null);
    const [selectedPocForMemo, setSelectedPocForMemo] = useState<POCItem | null>(null);
    const [showSubmitModal, setShowSubmitModal] = useState(false);

    // Form State
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [tags, setTags] = useState("");
    const [stage, setStage] = useState("prototype");
    const [seeking, setSeeking] = useState("investment");
    const [demoUrl, setDemoUrl] = useState("");
    const [githubUrl, setGithubUrl] = useState("");
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [submitting, setSubmitting] = useState(false);

    const borderLine = `1px solid ${T.border}`;

    // ── Fetch Data ─────────────────────────────────────────────────────────────
    const fetchPOCs = async () => {
        setLoading(true);
        try {
            const data = await apiFetch("/pocs/");
            setPocs(Array.isArray(data) ? data : []);
        } catch (err: any) {
            toast("error", "Failed to load incubator portfolio", err.message || "Please refresh.");
        } finally {
            setLoading(false);
        }
    };

    const fetchCampaigns = async () => {
        try {
            const data = await apiFetch("/funding/campaigns");
            setCampaigns(Array.isArray(data) ? data : []);
        } catch {
            /* non-critical */
        }
    };

    useEffect(() => {
        setMounted(true);
        fetchPOCs();
        fetchCampaigns();

        if (typeof window !== "undefined") {
            const params = new URLSearchParams(window.location.search);
            const targetId = params.get("id");
            if (targetId) {
                apiFetch(`/pocs/${targetId}`)
                    .then(pocData => {
                        if (pocData?.id) setSelectedPocForDossier(pocData);
                    })
                    .catch(() => {});
            }
        }
    }, []);

    // ── Upvote Handler ─────────────────────────────────────────────────────────
    const handleUpvote = async (pocId: string, e?: React.MouseEvent) => {
        if (e) e.stopPropagation();
        try {
            const res = await apiFetch(`/pocs/${pocId}/upvote`, { method: "POST" });
            const added = res.action === "added";
            setStarredIds(prev => {
                const next = new Set(prev);
                added ? next.add(pocId) : next.delete(pocId);
                return next;
            });
            setPocs(prev =>
                prev.map(p =>
                    p.id === pocId ? { ...p, upvotes: added ? p.upvotes + 1 : Math.max(0, p.upvotes - 1) } : p
                )
            );
            if (selectedPocForDossier && selectedPocForDossier.id === pocId) {
                setSelectedPocForDossier(prev =>
                    prev ? { ...prev, upvotes: added ? prev.upvotes + 1 : Math.max(0, prev.upvotes - 1) } : null
                );
            }
            toast("success", added ? "Conviction vote registered" : "Vote withdrawn", "");
        } catch (err: any) {
            toast("error", "Action failed", err.message || "Could not register endorsement.");
        }
    };

    // ── Share Permlink ─────────────────────────────────────────────────────────
    const handleShare = (poc: POCItem, e?: React.MouseEvent) => {
        if (e) e.stopPropagation();
        if (typeof window !== "undefined" && navigator?.clipboard) {
            const url = `${window.location.origin}/incubator?id=${poc.id}`;
            navigator.clipboard.writeText(url);
            toast("success", "Dossier Link Copied", "Share this venture with syndicate investors.");
        }
    };

    // ── Delete POC ─────────────────────────────────────────────────────────────
    const handleDeletePoc = async (pocId: string) => {
        if (!confirm("Are you sure you want to withdraw this venture proposal from the incubator?")) return;
        try {
            await apiFetch(`/pocs/${pocId}`, { method: "DELETE" });
            toast("success", "Venture Withdrawn", "The project proposal has been removed.");
            setPocs(prev => prev.filter(p => p.id !== pocId));
            if (selectedPocForDossier?.id === pocId) setSelectedPocForDossier(null);
        } catch (err: any) {
            toast("error", "Delete Failed", err.message || "Unauthorized action.");
        }
    };

    // ── Upload to S3 ───────────────────────────────────────────────────────────
    const uploadToS3 = async (file: File): Promise<string> => {
        const postData = await apiFetch("/community/upload-url", {
            method: "POST",
            body: JSON.stringify({
                file_name: file.name,
                content_type: file.type || "application/octet-stream",
                file_type: file.type.startsWith("video/") ? "file" : "image",
            }),
        });

        const formData = new FormData();
        Object.entries(postData.fields as Record<string, string>).forEach(([key, value]) => {
            formData.append(key, value);
        });
        formData.append("file", file);

        const s3Response = await fetch(postData.url, {
            method: "POST",
            body: formData,
        });

        if (!s3Response.ok && s3Response.status !== 204) {
            throw new Error("Asset storage transmission failed.");
        }

        return postData.public_url;
    };

    // ── Submit Venture ─────────────────────────────────────────────────────────
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim() || !description.trim()) {
            toast("error", "Required inputs missing", "Venture title and executive description are required.");
            return;
        }

        setSubmitting(true);
        try {
            let finalDemoUrl = demoUrl.trim();
            if (selectedFile) {
                toast("info", "Uploading asset…", "Transmitting media to cloud storage.");
                finalDemoUrl = await uploadToS3(selectedFile);
            }

            const payload = {
                title: title.trim(),
                description: description.trim(),
                tags: tags.split(",").map(t => t.trim().replace(/^#/, "")).filter(Boolean),
                demo_url: finalDemoUrl || undefined,
                github_url: githubUrl.trim() || undefined,
                stage,
                seeking,
            };

            await apiFetch("/pocs/", {
                method: "POST",
                body: JSON.stringify(payload),
            });

            toast("success", "Venture Published", "Your project is now indexed in the Incubator.");
            setShowSubmitModal(false);

            // Reset
            setTitle("");
            setDescription("");
            setTags("");
            setDemoUrl("");
            setGithubUrl("");
            setSelectedFile(null);
            setStage("prototype");
            setSeeking("investment");

            await fetchPOCs();
        } catch (err: any) {
            toast("error", "Submission failed", err.message || "Could not publish venture.");
        } finally {
            setSubmitting(false);
        }
    };

    // ── Filtered & Sorted Projects ─────────────────────────────────────────────
    const filteredPocs = useMemo(() => {
        return pocs.filter(item => {
            const matchesSearch =
                !searchQuery ||
                item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                item.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
                item.author_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                (item.tags && item.tags.some(t => t.toLowerCase().includes(searchQuery.toLowerCase())));

            const matchesStage = selectedStage === "All" || item.stage === selectedStage;
            const matchesSeeking = selectedSeeking === "All" || item.seeking === selectedSeeking;

            let matchesTab = true;
            if (activeTab === "prototype") matchesTab = item.stage === "prototype";
            else if (activeTab === "mvp") matchesTab = item.stage === "mvp" || item.stage === "funded";
            else if (activeTab === "seeking") matchesTab = item.seeking === "investment";

            return matchesSearch && matchesStage && matchesSeeking && matchesTab;
        });
    }, [pocs, searchQuery, selectedStage, selectedSeeking, activeTab]);

    // Statistics (Formal Overview)
    const mvpCount = pocs.filter(p => p.stage === "mvp" || p.stage === "funded").length;
    const prototypeCount = pocs.filter(p => p.stage === "prototype").length;
    const seekingCount = pocs.filter(p => p.seeking === "investment").length;
    const totalVotes = pocs.reduce((sum, p) => sum + (p.upvotes || 0), 0);

    if (!mounted) return null;

    return (
        <DashboardLayout>
            <ToastProvider />

            <style>{`
                @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600&family=Outfit:wght@300;400;500;600;700;800;900&display=swap');
                .incubator-select-dropdown {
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
                
                {/* ── Hero Showcase Banner (Matches app/funding/page.tsx) ── */}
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
                            {/* Floating Pill Badge */}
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
                                <Sparkles size={11} /> Incubator & Studio Showcase
                            </div>

                            <h1 style={{ fontSize: "28px", fontWeight: 700, color: T.text, margin: "0 0 12px", letterSpacing: "-0.02em" }}>
                                Early-Stage Venture Portfolio
                            </h1>

                            <p style={{ fontSize: "13px", color: T.textMuted, margin: 0, lineHeight: 1.6 }}>
                                Discover early-stage proofs-of-concept, experimental prototypes, and breakthrough venture architectures. Review verified codebases, evaluate execution milestones, and syndicate pre-seed capital.
                            </p>
                        </div>

                        {/* Top-Level Quick Statistics & CTA */}
                        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "16px" }}>
                            <div style={{
                                padding: "16px",
                                borderRadius: "12px",
                                backgroundColor: T.surface,
                                border: borderLine,
                                minWidth: "125px",
                                textAlign: "center"
                            }}>
                                <span style={{ fontSize: "9px", fontFamily: T.mono, fontWeight: 600, textTransform: "uppercase", color: T.textDim, letterSpacing: "0.1em" }}>
                                    Live MVPs
                                </span>
                                <span style={{ fontSize: "22px", fontFamily: T.mono, fontWeight: 700, color: T.up, marginTop: "6px", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}>
                                    <span style={{ width: "8px", height: "8px", borderRadius: "50%", backgroundColor: T.up, display: "inline-block" }} />
                                    {mvpCount}
                                </span>
                            </div>

                            <div style={{
                                padding: "16px",
                                borderRadius: "12px",
                                backgroundColor: T.surface,
                                border: borderLine,
                                minWidth: "125px",
                                textAlign: "center"
                            }}>
                                <span style={{ fontSize: "9px", fontFamily: T.mono, fontWeight: 600, textTransform: "uppercase", color: T.textDim, letterSpacing: "0.1em" }}>
                                    Prototypes
                                </span>
                                <span style={{ fontSize: "22px", fontFamily: T.mono, fontWeight: 700, color: T.gold, marginTop: "6px", display: "block" }}>
                                    {prototypeCount}
                                </span>
                            </div>

                            <div style={{
                                padding: "16px",
                                borderRadius: "12px",
                                backgroundColor: T.surface,
                                border: borderLine,
                                minWidth: "125px",
                                textAlign: "center"
                            }}>
                                <span style={{ fontSize: "9px", fontFamily: T.mono, fontWeight: 600, textTransform: "uppercase", color: T.textDim, letterSpacing: "0.1em" }}>
                                    Endorsements
                                </span>
                                <span style={{ fontSize: "22px", fontFamily: T.mono, fontWeight: 700, color: T.text, marginTop: "6px", display: "block" }}>
                                    {totalVotes}
                                </span>
                            </div>

                            {/* Submit Button */}
                            <button
                                onClick={() => setShowSubmitModal(true)}
                                style={{
                                    height: "54px",
                                    padding: "0 22px",
                                    backgroundColor: T.gold,
                                    color: "var(--accent-contrast, #FFFFFF)",
                                    border: "none",
                                    borderRadius: "12px",
                                    fontSize: "12px",
                                    fontFamily: T.mono,
                                    fontWeight: 700,
                                    letterSpacing: "0.05em",
                                    textTransform: "uppercase",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "8px",
                                    cursor: "pointer",
                                    boxShadow: `0 8px 24px -4px ${T.goldBorder}`,
                                    transition: "all 0.2s"
                                }}
                                onMouseEnter={e => e.currentTarget.style.filter = "brightness(1.1)"}
                                onMouseLeave={e => e.currentTarget.style.filter = "none"}
                            >
                                <Plus size={16} strokeWidth={2.5} />
                                <span>Submit Venture</span>
                            </button>
                        </div>
                    </div>
                </div>

                {/* ── Filter and Search Controls Toolbar (Matches app/funding/page.tsx) ── */}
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
                        {/* Search Input */}
                        <div style={{ position: "relative", width: "100%", maxWidth: "420px" }}>
                            <Search size={14} style={{ position: "absolute", left: "14px", top: "50%", transform: "translateY(-50%)", color: T.textDim }} />
                            <input
                                type="text"
                                placeholder="Search ventures, technologies, founders..."
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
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

                        {/* Filter Selects & View Switcher */}
                        <div style={{ display: "flex", alignItems: "center", gap: "12px", width: "100%", maxWidth: "520px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "6px", whiteSpace: "nowrap" }}>
                                <SlidersHorizontal size={12} style={{ color: T.textDim }} />
                                <span style={{ fontSize: "11px", fontWeight: 600, color: T.textMuted, fontFamily: T.mono }}>FILTERS:</span>
                            </div>

                            {/* Stage Select */}
                            <select
                                value={selectedStage}
                                onChange={e => setSelectedStage(e.target.value)}
                                className="incubator-select-dropdown"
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
                                <option value="All">All Stages</option>
                                <option value="idea">Idea / Thesis</option>
                                <option value="prototype">Prototype</option>
                                <option value="mvp">Live MVP</option>
                                <option value="funded">Seed Backed</option>
                            </select>

                            {/* Objective Select */}
                            <select
                                value={selectedSeeking}
                                onChange={e => setSelectedSeeking(e.target.value)}
                                className="incubator-select-dropdown"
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
                                <option value="All">All Objectives</option>
                                <option value="investment">Seeking Capital</option>
                                <option value="co-founder">Seeking Co-Founder</option>
                                <option value="mentorship">Seeking Advisory</option>
                                <option value="partnerships">Seeking Partners</option>
                            </select>

                            {/* View Switcher Button */}
                            <div style={{ display: "flex", alignItems: "center", backgroundColor: T.surface, border: borderLine, borderRadius: "8px", padding: "2px" }}>
                                <button
                                    onClick={() => setViewMode("grid")}
                                    style={{
                                        padding: "6px 10px",
                                        borderRadius: "6px",
                                        border: "none",
                                        backgroundColor: viewMode === "grid" ? T.goldMuted : "transparent",
                                        color: viewMode === "grid" ? T.gold : T.textDim,
                                        cursor: "pointer",
                                        display: "flex",
                                        alignItems: "center"
                                    }}
                                    title="Grid View"
                                >
                                    <LayoutGrid size={13} />
                                </button>
                                <button
                                    onClick={() => setViewMode("table")}
                                    style={{
                                        padding: "6px 10px",
                                        borderRadius: "6px",
                                        border: "none",
                                        backgroundColor: viewMode === "table" ? T.goldMuted : "transparent",
                                        color: viewMode === "table" ? T.gold : T.textDim,
                                        cursor: "pointer",
                                        display: "flex",
                                        alignItems: "center"
                                    }}
                                    title="Table View"
                                >
                                    <List size={13} />
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Filter Tabs row */}
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", overflowX: "auto", borderBottom: borderLine, paddingBottom: "12px" }}>
                        {[
                            { id: "all", label: `All Ventures (${pocs.length})` },
                            { id: "prototype", label: `Prototypes (${prototypeCount})` },
                            { id: "mvp", label: `Live MVPs (${mvpCount})` },
                            { id: "seeking", label: `Seeking Capital (${seekingCount})` },
                        ].map(tab => (
                            <button
                                key={tab.id}
                                onClick={() => setActiveTab(tab.id as any)}
                                style={{
                                    padding: "6px 14px",
                                    borderRadius: "6px",
                                    fontSize: "11px",
                                    fontFamily: T.mono,
                                    fontWeight: 600,
                                    cursor: "pointer",
                                    border: activeTab === tab.id ? `1px solid ${T.goldBorder}` : "1px solid transparent",
                                    backgroundColor: activeTab === tab.id ? T.goldMuted : "transparent",
                                    color: activeTab === tab.id ? T.gold : T.textMuted,
                                    transition: "all 0.15s"
                                }}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* ── Main Showcase Body ── */}
                {loading ? (
                    <div style={{ textAlign: "center", padding: "60px 0" }}>
                        <RefreshCw size={24} className="animate-spin" style={{ color: T.gold, margin: "0 auto 12px" }} />
                        <p style={{ fontSize: "11px", fontFamily: T.mono, color: T.textMuted, letterSpacing: "0.1em", textTransform: "uppercase" }}>
                            Loading Incubator Portfolio…
                        </p>
                    </div>
                ) : filteredPocs.length === 0 ? (
                    <div style={{
                        textAlign: "center",
                        padding: "64px 20px",
                        backgroundColor: T.card,
                        border: borderLine,
                        borderRadius: "20px"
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
                        <h3 style={{ fontSize: "15px", fontWeight: 600, color: T.text, margin: "0 0 6px" }}>
                            No ventures found
                        </h3>
                        <p style={{ fontSize: "12px", color: T.textDim, margin: "0 0 20px" }}>
                            Try modifying your search query or stage filters.
                        </p>
                        <button
                            onClick={() => {
                                setSearchQuery("");
                                setSelectedStage("All");
                                setSelectedSeeking("All");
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
                ) : viewMode === "grid" ? (
                    <div style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))",
                        gap: "24px"
                    }}>
                        {filteredPocs.map(poc => {
                            const isStarred = starredIds.has(poc.id);
                            const st = STAGES[poc.stage] ?? STAGES.idea;
                            const sk = SEEKING_CONFIG[poc.seeking] ?? SEEKING_CONFIG.investment;
                            const matchingCampaign = campaigns.find(
                                c => c.owner_id === String(poc.author_id) || c.owner_name === poc.author_name
                            );

                            // Company initials for virtual logo
                            const initials = (poc.title || "POC")
                                .split(" ")
                                .map(w => w[0])
                                .join("")
                                .substring(0, 2)
                                .toUpperCase();

                            const hasImage = poc.demo_url && isImage(poc.demo_url);
                            const hasVideo = poc.demo_url && (isDirectVideo(poc.demo_url) || getYoutubeId(poc.demo_url) || getLoomId(poc.demo_url) || getVimeoId(poc.demo_url));

                            return (
                                <div
                                    key={poc.id}
                                    onClick={() => setSelectedPocForDossier(poc)}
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
                                        e.currentTarget.style.boxShadow = `0 12px 40px rgba(0, 0, 0, 0.08)`;
                                    }}
                                    onMouseLeave={e => {
                                        e.currentTarget.style.borderColor = T.border;
                                        e.currentTarget.style.boxShadow = "none";
                                    }}
                                >
                                    {/* ── Card Banner (Matches app/funding/page.tsx) ── */}
                                    <div style={{
                                        height: "135px",
                                        width: "100%",
                                        position: "relative",
                                        overflow: "hidden",
                                        padding: "16px",
                                        display: "flex",
                                        alignItems: "flex-start",
                                        justifyContent: "space-between",
                                        background: getProceduralGradient(poc.title)
                                    }}>
                                        {/* Real media preview if available */}
                                        {hasImage ? (
                                            <img
                                                src={poc.demo_url}
                                                alt={poc.title}
                                                style={{
                                                    position: "absolute",
                                                    inset: 0,
                                                    width: "100%",
                                                    height: "100%",
                                                    objectFit: "cover"
                                                }}
                                            />
                                        ) : hasVideo ? (
                                            <div style={{
                                                position: "absolute",
                                                inset: 0,
                                                backgroundColor: "#000000",
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "center"
                                            }}>
                                                <Play size={24} style={{ color: T.gold, opacity: 0.8 }} />
                                            </div>
                                        ) : null}

                                        {/* Dark scrim gradient */}
                                        <div style={{
                                            position: "absolute",
                                            inset: 0,
                                            background: "linear-gradient(to bottom, rgba(0,0,0,0.4) 0%, rgba(0,0,0,0.15) 50%, rgba(0,0,0,0.6) 100%)"
                                        }} />

                                        {/* Status Badge (Top-Left) */}
                                        <div style={{ zIndex: 10 }}>
                                            <span style={{
                                                padding: "4px 8px",
                                                borderRadius: "4px",
                                                fontSize: "8px",
                                                fontFamily: T.mono,
                                                fontWeight: 700,
                                                letterSpacing: "0.1em",
                                                textTransform: "uppercase",
                                                backgroundColor: "rgba(0,0,0,0.6)",
                                                color: st.color,
                                                border: `1px solid color-mix(in srgb, ${st.color} 25%, transparent)`,
                                                display: "flex",
                                                alignItems: "center",
                                                gap: "4px",
                                                backdropFilter: "blur(6px)"
                                            }}>
                                                <span style={{ width: "6px", height: "6px", borderRadius: "50%", backgroundColor: st.color, display: "inline-block" }} />
                                                {st.label}
                                            </span>
                                        </div>

                                        {/* Objective Pill (Top-Right) */}
                                        <span style={{
                                            zIndex: 10,
                                            padding: "3px 8px",
                                            borderRadius: "4px",
                                            fontSize: "8px",
                                            fontFamily: T.mono,
                                            fontWeight: 700,
                                            letterSpacing: "0.05em",
                                            textTransform: "uppercase",
                                            backgroundColor: "rgba(0,0,0,0.6)",
                                            color: sk.color,
                                            border: `1px solid color-mix(in srgb, ${sk.color} 25%, transparent)`,
                                            backdropFilter: "blur(6px)"
                                        }}>
                                            {sk.label}
                                        </span>
                                    </div>

                                    {/* ── Card Content ── */}
                                    <div style={{ padding: "20px", display: "flex", flexDirection: "column", gap: "14px", position: "relative" }}>
                                        
                                        {/* Virtual Logo Avatar (Overlaps Banner) */}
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
                                            boxShadow: "0 4px 10px rgba(0,0,0,0.25)"
                                        }}>
                                            {initials}
                                        </div>

                                        <div>
                                            {/* Title & Tag Row */}
                                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "4px" }}>
                                                <h3 style={{
                                                    fontWeight: 700,
                                                    fontSize: "16px",
                                                    color: T.text,
                                                    margin: 0,
                                                    whiteSpace: "nowrap",
                                                    overflow: "hidden",
                                                    textOverflow: "ellipsis"
                                                }}>
                                                    {poc.title}
                                                </h3>

                                                {poc.tags?.[0] && (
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
                                                        {poc.tags[0]}
                                                    </span>
                                                )}
                                            </div>

                                            {/* Founder Details */}
                                            <div style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "9px", color: T.textDim, fontFamily: T.mono, textTransform: "uppercase", marginBottom: "8px" }}>
                                                <Users size={10} style={{ color: T.gold }} />
                                                <span>@{poc.author_name}</span>
                                                <span>·</span>
                                                <Calendar size={10} style={{ color: T.textDim }} />
                                                <span>{new Date(poc.created_at || Date.now()).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>
                                            </div>

                                            {/* Description */}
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
                                                WebkitBoxOrient: "vertical" as any
                                            }}>
                                                {poc.description}
                                            </p>
                                        </div>

                                        {/* Tags Row */}
                                        {poc.tags && poc.tags.length > 0 && (
                                            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                                                {poc.tags.slice(0, 3).map((tag, i) => (
                                                    <span
                                                        key={i}
                                                        style={{
                                                            fontSize: "8px",
                                                            fontFamily: T.mono,
                                                            padding: "2px 6px",
                                                            borderRadius: "4px",
                                                            backgroundColor: T.surface,
                                                            border: borderLine,
                                                            color: T.textDim,
                                                            textTransform: "uppercase"
                                                        }}
                                                    >
                                                        #{tag}
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    {/* ── Card Action Footer ── */}
                                    <div style={{
                                        padding: "12px 20px",
                                        borderTop: borderLine,
                                        backgroundColor: T.surface,
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "space-between",
                                        gap: "8px"
                                    }}>
                                        {/* Upvote Button */}
                                        <button
                                            onClick={e => handleUpvote(poc.id, e)}
                                            style={{
                                                display: "inline-flex",
                                                alignItems: "center",
                                                gap: "6px",
                                                padding: "6px 12px",
                                                borderRadius: "4px",
                                                fontSize: "10px",
                                                fontFamily: T.mono,
                                                fontWeight: 700,
                                                cursor: "pointer",
                                                border: `1px solid ${isStarred ? T.goldBorder : T.border}`,
                                                backgroundColor: isStarred ? T.goldMuted : "transparent",
                                                color: isStarred ? T.gold : T.textMuted,
                                                transition: "all 0.15s"
                                            }}
                                            title="Endorse proposal"
                                        >
                                            <Star size={11} fill={isStarred ? "currentColor" : "none"} />
                                            <span>{poc.upvotes || 0}</span>
                                        </button>

                                        {/* Actions */}
                                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                            {poc.demo_url && (
                                                <a
                                                    href={poc.demo_url}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    onClick={e => e.stopPropagation()}
                                                    style={{ color: T.textDim, padding: "4px" }}
                                                    title="Live Demo"
                                                >
                                                    <ExternalLink size={13} />
                                                </a>
                                            )}

                                            {poc.github_url && (
                                                <a
                                                    href={poc.github_url}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    onClick={e => e.stopPropagation()}
                                                    style={{ color: T.textDim, padding: "4px" }}
                                                    title="Source Code"
                                                >
                                                    <Github size={13} />
                                                </a>
                                            )}

                                            {matchingCampaign && (
                                                <Link
                                                    href={`/funding/${matchingCampaign.id ?? matchingCampaign._id}`}
                                                    onClick={e => e.stopPropagation()}
                                                    style={{
                                                        padding: "4px 8px",
                                                        borderRadius: "4px",
                                                        fontSize: "9px",
                                                        fontFamily: T.mono,
                                                        fontWeight: 700,
                                                        color: T.gold,
                                                        backgroundColor: T.goldMuted,
                                                        border: `1px solid ${T.goldBorder}`,
                                                        textDecoration: "none",
                                                        display: "flex",
                                                        alignItems: "center",
                                                        gap: "4px"
                                                    }}
                                                >
                                                    <span>Pitch</span>
                                                    <ArrowRight size={9} />
                                                </Link>
                                            )}

                                            <button
                                                onClick={e => {
                                                    e.stopPropagation();
                                                    setSelectedPocForMemo(poc);
                                                }}
                                                style={{
                                                    padding: "6px 10px",
                                                    fontSize: "10px",
                                                    fontFamily: T.mono,
                                                    fontWeight: 700,
                                                    textTransform: "uppercase",
                                                    backgroundColor: "var(--surface-3)",
                                                    color: T.gold,
                                                    border: `1px solid ${T.goldBorder}`,
                                                    borderRadius: "4px",
                                                    cursor: "pointer",
                                                    display: "flex",
                                                    alignItems: "center",
                                                    gap: "4px"
                                                }}
                                                title="Institutional AI 1-Page Deal Memo"
                                            >
                                                <Sparkles size={11} />
                                                <span>Memo</span>
                                            </button>

                                            <button
                                                onClick={() => setSelectedPocForDossier(poc)}
                                                style={{
                                                    padding: "6px 12px",
                                                    fontSize: "10px",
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
                                                Dossier →
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    /* ── Table View ── */
                    <div style={{
                        backgroundColor: T.card,
                        border: borderLine,
                        borderRadius: "20px",
                        overflow: "hidden"
                    }}>
                        <div style={{ overflowX: "auto" }}>
                            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "12px" }}>
                                <thead>
                                    <tr style={{ backgroundColor: T.surface, borderBottom: borderLine }}>
                                        <th style={{ padding: "14px 20px", fontFamily: T.mono, fontSize: "9px", fontWeight: 700, textTransform: "uppercase", color: T.textDim }}>Venture</th>
                                        <th style={{ padding: "14px 16px", fontFamily: T.mono, fontSize: "9px", fontWeight: 700, textTransform: "uppercase", color: T.textDim }}>Stage</th>
                                        <th style={{ padding: "14px 16px", fontFamily: T.mono, fontSize: "9px", fontWeight: 700, textTransform: "uppercase", color: T.textDim }}>Objective</th>
                                        <th style={{ padding: "14px 16px", fontFamily: T.mono, fontSize: "9px", fontWeight: 700, textTransform: "uppercase", color: T.textDim }}>Founder</th>
                                        <th style={{ padding: "14px 16px", fontFamily: T.mono, fontSize: "9px", fontWeight: 700, textTransform: "uppercase", color: T.textDim, textAlign: "center" }}>Endorsements</th>
                                        <th style={{ padding: "14px 20px", fontFamily: T.mono, fontSize: "9px", fontWeight: 700, textTransform: "uppercase", color: T.textDim, textAlign: "right" }}>Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredPocs.map(poc => {
                                        const st = STAGES[poc.stage] ?? STAGES.idea;
                                        const sk = SEEKING_CONFIG[poc.seeking] ?? SEEKING_CONFIG.investment;
                                        const isStarred = starredIds.has(poc.id);

                                        return (
                                            <tr
                                                key={poc.id}
                                                onClick={() => setSelectedPocForDossier(poc)}
                                                style={{ borderBottom: borderLine, cursor: "pointer", transition: "background 0.15s" }}
                                                onMouseEnter={e => e.currentTarget.style.backgroundColor = T.surface}
                                                onMouseLeave={e => e.currentTarget.style.backgroundColor = "transparent"}
                                            >
                                                <td style={{ padding: "16px 20px" }}>
                                                    <div style={{ fontWeight: 700, color: T.text, fontSize: "14px" }}>
                                                        {poc.title}
                                                    </div>
                                                    <div style={{ fontSize: "11px", color: T.textMuted, maxWidth: "340px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                                        {poc.description}
                                                    </div>
                                                </td>
                                                <td style={{ padding: "16px 16px" }}>
                                                    <span style={{
                                                        padding: "3px 8px",
                                                        borderRadius: "4px",
                                                        fontSize: "9px",
                                                        fontFamily: T.mono,
                                                        fontWeight: 700,
                                                        textTransform: "uppercase",
                                                        backgroundColor: T.surface,
                                                        border: borderLine,
                                                        color: st.color
                                                    }}>
                                                        {st.label}
                                                    </span>
                                                </td>
                                                <td style={{ padding: "16px 16px" }}>
                                                    <span style={{
                                                        padding: "3px 8px",
                                                        borderRadius: "4px",
                                                        fontSize: "9px",
                                                        fontFamily: T.mono,
                                                        fontWeight: 700,
                                                        textTransform: "uppercase",
                                                        backgroundColor: T.surface,
                                                        border: borderLine,
                                                        color: sk.color
                                                    }}>
                                                        {sk.label}
                                                    </span>
                                                </td>
                                                <td style={{ padding: "16px 16px", fontFamily: T.mono, fontSize: "11px", color: T.text }}>
                                                    @{poc.author_name}
                                                </td>
                                                <td style={{ padding: "16px 16px", textAlign: "center" }}>
                                                    <button
                                                        onClick={e => handleUpvote(poc.id, e)}
                                                        style={{
                                                            display: "inline-flex",
                                                            alignItems: "center",
                                                            gap: "4px",
                                                            padding: "4px 8px",
                                                            borderRadius: "4px",
                                                            fontSize: "10px",
                                                            fontFamily: T.mono,
                                                            fontWeight: 700,
                                                            cursor: "pointer",
                                                            border: `1px solid ${isStarred ? T.goldBorder : T.border}`,
                                                            backgroundColor: isStarred ? T.goldMuted : "transparent",
                                                            color: isStarred ? T.gold : T.textMuted
                                                        }}
                                                    >
                                                        <Star size={10} fill={isStarred ? "currentColor" : "none"} />
                                                        <span>{poc.upvotes || 0}</span>
                                                    </button>
                                                </td>
                                                <td style={{ padding: "16px 20px", textAlign: "right" }}>
                                                    <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "8px" }}>
                                                        <button
                                                            onClick={e => {
                                                                e.stopPropagation();
                                                                setSelectedPocForMemo(poc);
                                                            }}
                                                            style={{
                                                                padding: "6px 10px",
                                                                fontSize: "10px",
                                                                fontFamily: T.mono,
                                                                fontWeight: 700,
                                                                textTransform: "uppercase",
                                                                backgroundColor: "var(--surface-3)",
                                                                color: T.gold,
                                                                border: `1px solid ${T.goldBorder}`,
                                                                borderRadius: "4px",
                                                                cursor: "pointer",
                                                                display: "flex",
                                                                alignItems: "center",
                                                                gap: "4px"
                                                            }}
                                                        >
                                                            <Sparkles size={11} />
                                                            <span>Memo</span>
                                                        </button>
                                                        <button
                                                            onClick={e => {
                                                                e.stopPropagation();
                                                                setSelectedPocForDossier(poc);
                                                            }}
                                                            style={{
                                                                padding: "6px 12px",
                                                                fontSize: "10px",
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
                                                            Dossier
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}
            </div>

            {/* ── Venture Dossier Modal ── */}
            <AnimatePresence>
                {selectedPocForDossier && (
                    <div style={{
                        position: "fixed",
                        inset: 0,
                        zIndex: 50,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: "24px",
                        backgroundColor: "rgba(0,0,0,0.85)",
                        backdropFilter: "blur(6px)"
                    }}>
                        <motion.div
                            initial={{ opacity: 0, scale: 0.96 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.96 }}
                            style={{
                                width: "100%",
                                maxWidth: "780px",
                                maxHeight: "90vh",
                                overflowY: "auto",
                                backgroundColor: T.card,
                                border: `1px solid ${T.borderStrong}`,
                                borderRadius: "20px",
                                display: "flex",
                                flexDirection: "column"
                            }}
                        >
                            {/* Modal Header */}
                            <div style={{
                                padding: "20px 24px",
                                borderBottom: borderLine,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between"
                            }}>
                                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                    <Sparkles size={14} style={{ color: T.gold }} />
                                    <span style={{ fontSize: "11px", fontFamily: T.mono, fontWeight: 700, color: T.gold, textTransform: "uppercase", letterSpacing: "0.1em" }}>
                                        Venture Dossier // #{selectedPocForDossier.id.slice(0, 8)}
                                    </span>
                                </div>

                                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                    <button
                                        onClick={() => handleShare(selectedPocForDossier)}
                                        style={{
                                            padding: "6px 12px",
                                            borderRadius: "6px",
                                            border: borderLine,
                                            backgroundColor: T.surface,
                                            color: T.textMuted,
                                            fontSize: "11px",
                                            fontFamily: T.mono,
                                            fontWeight: 600,
                                            cursor: "pointer",
                                            display: "flex",
                                            alignItems: "center",
                                            gap: "4px"
                                        }}
                                    >
                                        <Share2 size={12} /> Share
                                    </button>

                                    {(user?.id === selectedPocForDossier.author_id || user?.role === "admin") && (
                                        <button
                                            onClick={() => handleDeletePoc(selectedPocForDossier.id)}
                                            style={{
                                                padding: "6px 12px",
                                                borderRadius: "6px",
                                                border: "1px solid rgba(239,68,68,0.3)",
                                                backgroundColor: "rgba(239,68,68,0.1)",
                                                color: "#EF4444",
                                                fontSize: "11px",
                                                fontFamily: T.mono,
                                                fontWeight: 600,
                                                cursor: "pointer"
                                            }}
                                        >
                                            Withdraw
                                        </button>
                                    )}

                                    <button
                                        onClick={() => setSelectedPocForDossier(null)}
                                        style={{
                                            width: "32px",
                                            height: "32px",
                                            borderRadius: "6px",
                                            border: borderLine,
                                            backgroundColor: T.surface,
                                            color: T.textMuted,
                                            cursor: "pointer",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center"
                                        }}
                                    >
                                        <X size={14} />
                                    </button>
                                </div>
                            </div>

                            {/* Modal Body */}
                            <div style={{ padding: "28px", display: "flex", flexDirection: "column", gap: "24px" }}>
                                {/* Media / Video Stage */}
                                <div style={{
                                    width: "100%",
                                    aspectRatio: "16/9",
                                    borderRadius: "16px",
                                    overflow: "hidden",
                                    border: borderLine,
                                    backgroundColor: "#000000",
                                    position: "relative"
                                }}>
                                    {selectedPocForDossier.demo_url && isImage(selectedPocForDossier.demo_url) ? (
                                        <img
                                            src={selectedPocForDossier.demo_url}
                                            alt={selectedPocForDossier.title}
                                            style={{ width: "100%", height: "100%", objectFit: "cover" }}
                                        />
                                    ) : selectedPocForDossier.demo_url && getYoutubeId(selectedPocForDossier.demo_url) ? (
                                        <iframe
                                            src={`https://www.youtube-nocookie.com/embed/${getYoutubeId(selectedPocForDossier.demo_url)}?autoplay=1&mute=1`}
                                            style={{ width: "100%", height: "100%", border: "none" }}
                                            allowFullScreen
                                            title="Demo"
                                        />
                                    ) : selectedPocForDossier.demo_url && getLoomId(selectedPocForDossier.demo_url) ? (
                                        <iframe
                                            src={`https://www.loom.com/embed/${getLoomId(selectedPocForDossier.demo_url)}`}
                                            style={{ width: "100%", height: "100%", border: "none" }}
                                            allowFullScreen
                                            title="Demo"
                                        />
                                    ) : (
                                        <div style={{
                                            width: "100%",
                                            height: "100%",
                                            background: getProceduralGradient(selectedPocForDossier.title),
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center"
                                        }}>
                                            <div style={{
                                                padding: "16px 24px",
                                                borderRadius: "12px",
                                                backgroundColor: "rgba(0,0,0,0.6)",
                                                border: `1px solid ${T.goldBorder}`,
                                                color: T.gold,
                                                fontFamily: T.mono,
                                                fontSize: "14px",
                                                fontWeight: 700
                                            }}>
                                                SPECIFICATION // {selectedPocForDossier.title.toUpperCase()}
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* Title & Status Row */}
                                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "16px" }}>
                                    <div>
                                        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
                                            <span style={{
                                                padding: "3px 8px",
                                                borderRadius: "4px",
                                                fontSize: "9px",
                                                fontFamily: T.mono,
                                                fontWeight: 700,
                                                textTransform: "uppercase",
                                                backgroundColor: T.surface,
                                                border: borderLine,
                                                color: STAGES[selectedPocForDossier.stage]?.color ?? T.gold
                                            }}>
                                                {STAGES[selectedPocForDossier.stage]?.label ?? "PROTOTYPE"}
                                            </span>
                                            <span style={{
                                                padding: "3px 8px",
                                                borderRadius: "4px",
                                                fontSize: "9px",
                                                fontFamily: T.mono,
                                                fontWeight: 700,
                                                textTransform: "uppercase",
                                                backgroundColor: T.surface,
                                                border: borderLine,
                                                color: SEEKING_CONFIG[selectedPocForDossier.seeking]?.color ?? T.up
                                            }}>
                                                {SEEKING_CONFIG[selectedPocForDossier.seeking]?.label ?? "SEEKING CAPITAL"}
                                            </span>
                                        </div>
                                        <h2 style={{ fontSize: "22px", fontWeight: 700, color: T.text, margin: 0 }}>
                                            {selectedPocForDossier.title}
                                        </h2>
                                    </div>

                                    {/* Action Buttons in modal */}
                                    <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                                        <button
                                            onClick={() => setSelectedPocForMemo(selectedPocForDossier)}
                                            style={{
                                                padding: "10px 18px",
                                                borderRadius: "8px",
                                                border: `1px solid ${T.goldBorder}`,
                                                backgroundColor: T.goldMuted,
                                                color: T.gold,
                                                fontSize: "11px",
                                                fontFamily: T.mono,
                                                fontWeight: 700,
                                                cursor: "pointer",
                                                display: "flex",
                                                alignItems: "center",
                                                gap: "6px"
                                            }}
                                            title="Generate Institutional 1-Page Investment Memo"
                                        >
                                            <Sparkles size={13} />
                                            <span>Generate AI Deal Memo</span>
                                        </button>

                                        <button
                                            onClick={() => handleUpvote(selectedPocForDossier.id)}
                                            style={{
                                                padding: "10px 18px",
                                                borderRadius: "8px",
                                                border: `1px solid ${starredIds.has(selectedPocForDossier.id) ? T.goldBorder : T.border}`,
                                                backgroundColor: starredIds.has(selectedPocForDossier.id) ? T.goldMuted : T.surface,
                                                color: starredIds.has(selectedPocForDossier.id) ? T.gold : T.textMuted,
                                                fontSize: "11px",
                                                fontFamily: T.mono,
                                                fontWeight: 700,
                                                cursor: "pointer",
                                                display: "flex",
                                                alignItems: "center",
                                                gap: "6px"
                                            }}
                                        >
                                            <Star size={13} fill={starredIds.has(selectedPocForDossier.id) ? "currentColor" : "none"} />
                                            <span>Endorse ({selectedPocForDossier.upvotes || 0})</span>
                                        </button>
                                    </div>
                                </div>

                                {/* Founder Row */}
                                <div style={{
                                    padding: "14px 18px",
                                    borderRadius: "12px",
                                    backgroundColor: T.surface,
                                    border: borderLine,
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between"
                                }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                                        <Users size={16} style={{ color: T.gold }} />
                                        <div>
                                            <div style={{ fontSize: "13px", fontWeight: 700, color: T.text }}>
                                                @{selectedPocForDossier.author_name}
                                            </div>
                                            <div style={{ fontSize: "10px", color: T.textDim, fontFamily: T.mono }}>
                                                Registered Founder · Member Since {new Date(selectedPocForDossier.created_at || Date.now()).getFullYear()}
                                            </div>
                                        </div>
                                    </div>

                                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                        {selectedPocForDossier.demo_url && (
                                            <a
                                                href={selectedPocForDossier.demo_url}
                                                target="_blank"
                                                rel="noreferrer"
                                                style={{
                                                    padding: "6px 12px",
                                                    borderRadius: "6px",
                                                    border: borderLine,
                                                    color: T.text,
                                                    fontSize: "11px",
                                                    fontFamily: T.mono,
                                                    textDecoration: "none",
                                                    display: "flex",
                                                    alignItems: "center",
                                                    gap: "4px"
                                                }}
                                            >
                                                <ExternalLink size={12} /> Live Demo
                                            </a>
                                        )}
                                        {selectedPocForDossier.github_url && (
                                            <a
                                                href={selectedPocForDossier.github_url}
                                                target="_blank"
                                                rel="noreferrer"
                                                style={{
                                                    padding: "6px 12px",
                                                    borderRadius: "6px",
                                                    border: borderLine,
                                                    color: T.text,
                                                    fontSize: "11px",
                                                    fontFamily: T.mono,
                                                    textDecoration: "none",
                                                    display: "flex",
                                                    alignItems: "center",
                                                    gap: "4px"
                                                }}
                                            >
                                                <Github size={12} /> Codebase
                                            </a>
                                        )}
                                    </div>
                                </div>

                                {/* Problem & Solution Statement */}
                                <div>
                                    <span style={{ fontSize: "10px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textDim, letterSpacing: "0.1em", display: "block", marginBottom: "8px" }}>
                                        Executive Thesis & Specification
                                    </span>
                                    <p style={{
                                        fontSize: "13px",
                                        color: T.textMuted,
                                        lineHeight: 1.6,
                                        margin: 0,
                                        padding: "16px",
                                        borderRadius: "12px",
                                        backgroundColor: T.surface,
                                        border: borderLine,
                                        whiteSpace: "pre-line"
                                    }}>
                                        {selectedPocForDossier.description}
                                    </p>
                                </div>

                                {/* Connected Funding Campaign */}
                                {(() => {
                                    const matchingCampaign = campaigns.find(
                                        c => c.owner_id === String(selectedPocForDossier.author_id) || c.owner_name === selectedPocForDossier.author_name
                                    );
                                    if (!matchingCampaign) return null;

                                    return (
                                        <div style={{
                                            padding: "20px",
                                            borderRadius: "14px",
                                            backgroundColor: T.goldMuted,
                                            border: `1px solid ${T.goldBorder}`,
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "space-between",
                                            gap: "16px"
                                        }}>
                                            <div>
                                                <div style={{ fontSize: "13px", fontWeight: 700, color: T.gold, marginBottom: "4px" }}>
                                                    Linked Venture Pitch Round Available
                                                </div>
                                                <div style={{ fontSize: "11px", color: T.textMuted }}>
                                                    This founder has an active institutional campaign listed in the FounderHq Funding portal.
                                                </div>
                                            </div>

                                            <Link
                                                href={`/funding/${matchingCampaign.id ?? matchingCampaign._id}`}
                                                style={{
                                                    padding: "8px 16px",
                                                    borderRadius: "6px",
                                                    backgroundColor: T.gold,
                                                    color: "var(--accent-contrast, #FFFFFF)",
                                                    fontFamily: T.mono,
                                                    fontSize: "11px",
                                                    fontWeight: 700,
                                                    textDecoration: "none",
                                                    textTransform: "uppercase",
                                                    display: "flex",
                                                    alignItems: "center",
                                                    gap: "4px"
                                                }}
                                            >
                                                <span>Review Pitch</span>
                                                <ArrowRight size={12} />
                                            </Link>
                                        </div>
                                    );
                                })()}
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* ── Submit Venture Proposal Modal ── */}
            <AnimatePresence>
                {showSubmitModal && (
                    <div style={{
                        position: "fixed",
                        inset: 0,
                        zIndex: 50,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: "24px",
                        backgroundColor: "rgba(0,0,0,0.85)",
                        backdropFilter: "blur(6px)"
                    }}>
                        <motion.div
                            initial={{ opacity: 0, scale: 0.96 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.96 }}
                            style={{
                                width: "100%",
                                maxWidth: "600px",
                                maxHeight: "90vh",
                                overflowY: "auto",
                                backgroundColor: T.card,
                                border: `1px solid ${T.borderStrong}`,
                                borderRadius: "20px",
                                display: "flex",
                                flexDirection: "column"
                            }}
                        >
                            {/* Header */}
                            <div style={{
                                padding: "20px 24px",
                                borderBottom: borderLine,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between"
                            }}>
                                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                    <Rocket size={16} style={{ color: T.gold }} />
                                    <span style={{ fontSize: "12px", fontFamily: T.mono, fontWeight: 700, color: T.text, textTransform: "uppercase" }}>
                                        Submit Venture to Incubator
                                    </span>
                                </div>

                                <button
                                    onClick={() => setShowSubmitModal(false)}
                                    style={{
                                        width: "32px",
                                        height: "32px",
                                        borderRadius: "6px",
                                        border: borderLine,
                                        backgroundColor: T.surface,
                                        color: T.textMuted,
                                        cursor: "pointer",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center"
                                    }}
                                >
                                    <X size={14} />
                                </button>
                            </div>

                            {/* Form */}
                            <form onSubmit={handleSubmit} style={{ padding: "24px", display: "flex", flexDirection: "column", gap: "18px" }}>
                                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                    <label style={{ fontSize: "10px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textDim }}>
                                        Venture Title *
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="e.g. Argus: Autonomous Smart Contract Auditor"
                                        value={title}
                                        onChange={e => setTitle(e.target.value)}
                                        style={{
                                            width: "100%",
                                            padding: "10px 14px",
                                            borderRadius: "8px",
                                            backgroundColor: T.surface,
                                            border: borderLine,
                                            color: T.text,
                                            fontSize: "12px",
                                            fontFamily: T.mono,
                                            outline: "none"
                                        }}
                                        required
                                    />
                                </div>

                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
                                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                        <label style={{ fontSize: "10px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textDim }}>
                                            Development Stage
                                        </label>
                                        <select
                                            value={stage}
                                            onChange={e => setStage(e.target.value)}
                                            className="incubator-select-dropdown"
                                            style={{
                                                width: "100%",
                                                padding: "10px 28px 10px 12px",
                                                borderRadius: "8px",
                                                backgroundColor: T.surface,
                                                border: borderLine,
                                                color: T.text,
                                                fontSize: "11px",
                                                fontFamily: T.mono,
                                                outline: "none",
                                                cursor: "pointer"
                                            }}
                                        >
                                            <option value="idea">Idea / Conceptual Thesis</option>
                                            <option value="prototype">Functional Prototype</option>
                                            <option value="mvp">Live MVP / Traction</option>
                                            <option value="funded">Seed Backed</option>
                                        </select>
                                    </div>

                                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                        <label style={{ fontSize: "10px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textDim }}>
                                            Primary Objective
                                        </label>
                                        <select
                                            value={seeking}
                                            onChange={e => setSeeking(e.target.value)}
                                            className="incubator-select-dropdown"
                                            style={{
                                                width: "100%",
                                                padding: "10px 28px 10px 12px",
                                                borderRadius: "8px",
                                                backgroundColor: T.surface,
                                                border: borderLine,
                                                color: T.text,
                                                fontSize: "11px",
                                                fontFamily: T.mono,
                                                outline: "none",
                                                cursor: "pointer"
                                            }}
                                        >
                                            <option value="investment">Pre-Seed / Seed Capital</option>
                                            <option value="co-founder">Technical Co-Founder</option>
                                            <option value="mentorship">Institutional Advisory</option>
                                            <option value="partnerships">Strategic Partnerships</option>
                                        </select>
                                    </div>
                                </div>

                                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                    <label style={{ fontSize: "10px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textDim }}>
                                        Executive Thesis & Problem Statement *
                                    </label>
                                    <textarea
                                        placeholder="Articulate the core problem space, proprietary technical edge, and execution traction."
                                        value={description}
                                        onChange={e => setDescription(e.target.value)}
                                        rows={4}
                                        style={{
                                            width: "100%",
                                            padding: "12px 14px",
                                            borderRadius: "8px",
                                            backgroundColor: T.surface,
                                            border: borderLine,
                                            color: T.text,
                                            fontSize: "12px",
                                            fontFamily: T.mono,
                                            outline: "none",
                                            resize: "none",
                                            lineHeight: 1.5
                                        }}
                                        required
                                    />
                                </div>

                                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                    <label style={{ fontSize: "10px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textDim }}>
                                        Sectors & Domain Tags (comma-separated)
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="AI, DeFi, Enterprise SaaS, Security"
                                        value={tags}
                                        onChange={e => setTags(e.target.value)}
                                        style={{
                                            width: "100%",
                                            padding: "10px 14px",
                                            borderRadius: "8px",
                                            backgroundColor: T.surface,
                                            border: borderLine,
                                            color: T.text,
                                            fontSize: "12px",
                                            fontFamily: T.mono,
                                            outline: "none"
                                        }}
                                    />
                                </div>

                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
                                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                        <label style={{ fontSize: "10px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textDim }}>
                                            Demo URL / Video
                                        </label>
                                        <input
                                            type="url"
                                            placeholder="https://loom.com/share/… or https://demo.app"
                                            value={demoUrl}
                                            onChange={e => setDemoUrl(e.target.value)}
                                            style={{
                                                width: "100%",
                                                padding: "10px 14px",
                                                borderRadius: "8px",
                                                backgroundColor: T.surface,
                                                border: borderLine,
                                                color: T.text,
                                                fontSize: "12px",
                                                fontFamily: T.mono,
                                                outline: "none"
                                            }}
                                        />
                                    </div>

                                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                        <label style={{ fontSize: "10px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textDim }}>
                                            GitHub Repository
                                        </label>
                                        <input
                                            type="url"
                                            placeholder="https://github.com/organization/repo"
                                            value={githubUrl}
                                            onChange={e => setGithubUrl(e.target.value)}
                                            style={{
                                                width: "100%",
                                                padding: "10px 14px",
                                                borderRadius: "8px",
                                                backgroundColor: T.surface,
                                                border: borderLine,
                                                color: T.text,
                                                fontSize: "12px",
                                                fontFamily: T.mono,
                                                outline: "none"
                                            }}
                                        />
                                    </div>
                                </div>

                                {/* Media File Select */}
                                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                    <label style={{ fontSize: "10px", fontFamily: T.mono, fontWeight: 700, textTransform: "uppercase", color: T.textDim }}>
                                        Upload Media Asset (Screenshot / MP4)
                                    </label>
                                    <div style={{ position: "relative" }}>
                                        <input
                                            type="file"
                                            accept="image/*,video/*"
                                            id="venture-upload-input"
                                            onChange={e => {
                                                const f = e.target.files?.[0];
                                                if (f) setSelectedFile(f);
                                            }}
                                            style={{ display: "none" }}
                                        />
                                        <label
                                            htmlFor="venture-upload-input"
                                            style={{
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "space-between",
                                                padding: "10px 14px",
                                                borderRadius: "8px",
                                                backgroundColor: T.surface,
                                                border: `1px dashed ${selectedFile ? T.goldBorder : T.borderStrong}`,
                                                color: selectedFile ? T.gold : T.textMuted,
                                                fontSize: "11px",
                                                fontFamily: T.mono,
                                                cursor: "pointer"
                                            }}
                                        >
                                            <span>{selectedFile ? selectedFile.name : "Select Screenshot or Demo Recording"}</span>
                                            <span style={{ color: T.gold, fontWeight: 700 }}>Browse</span>
                                        </label>
                                    </div>
                                </div>

                                {/* Actions */}
                                <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "10px", paddingTop: "8px" }}>
                                    <button
                                        type="button"
                                        onClick={() => setShowSubmitModal(false)}
                                        style={{
                                            padding: "8px 16px",
                                            borderRadius: "6px",
                                            border: borderLine,
                                            backgroundColor: T.surface,
                                            color: T.textMuted,
                                            fontSize: "11px",
                                            fontFamily: T.mono,
                                            fontWeight: 600,
                                            cursor: "pointer"
                                        }}
                                    >
                                        Cancel
                                    </button>

                                    <button
                                        type="submit"
                                        disabled={submitting}
                                        style={{
                                            padding: "8px 20px",
                                            borderRadius: "6px",
                                            border: "none",
                                            backgroundColor: T.gold,
                                            color: "var(--accent-contrast, #FFFFFF)",
                                            fontSize: "11px",
                                            fontFamily: T.mono,
                                            fontWeight: 700,
                                            textTransform: "uppercase",
                                            letterSpacing: "0.05em",
                                            cursor: "pointer",
                                            display: "flex",
                                            alignItems: "center",
                                            gap: "6px",
                                            opacity: submitting ? 0.6 : 1
                                        }}
                                    >
                                        {submitting ? (
                                            <>
                                                <RefreshCw size={12} className="animate-spin" /> Publishing…
                                            </>
                                        ) : (
                                            <>
                                                <Plus size={13} strokeWidth={2.5} /> Publish to Incubator
                                            </>
                                        )}
                                    </button>
                                </div>
                            </form>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* ── Institutional Deal Memo Modal ── */}
            <DealMemoModal
                isOpen={!!selectedPocForMemo}
                onClose={() => setSelectedPocForMemo(null)}
                pocId={selectedPocForMemo?.id}
                ventureData={selectedPocForMemo ? {
                    title: selectedPocForMemo.title,
                    description: selectedPocForMemo.description,
                    author_name: selectedPocForMemo.author_name,
                    stage: selectedPocForMemo.stage,
                    seeking: selectedPocForMemo.seeking,
                    tags: selectedPocForMemo.tags,
                    upvotes: selectedPocForMemo.upvotes
                } : undefined}
                onOpenSafe={(companyName, cap) => {
                    router.push(`/safe?company=${encodeURIComponent(companyName)}&cap=${cap || 5000000}`);
                }}
            />
        </DashboardLayout>
    );
}
