"use client";

import React, { useState, useEffect, useRef } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { apiFetch, apiDownloadFile, apiFetchBlob } from "@/lib/api";
import {
    Shield,
    ShieldCheck,
    Lock,
    Unlock,
    FileText,
    Download,
    Eye,
    Trash2,
    Plus,
    Search,
    UploadCloud,
    CheckCircle2,
    AlertTriangle,
    Copy,
    FileSpreadsheet,
    FileImage,
    FileCode,
    File as FileGeneric,
    Key,
    RefreshCw,
    X,
    HardDrive,
    History,
    Check,
    FileCheck,
    LayoutGrid,
    List,
    Loader2,
    Sparkles,
    BarChart3
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { DocSendDrawer } from "@/components/vault/DocSendDrawer";
import { APP_THEME } from "@/lib/theme";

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

interface VaultDocument {
    id: string;
    user_id: string;
    title: string;
    filename: string;
    file_type: string;
    mime_type: string;
    file_size: number;
    category: string;
    tags: string[];
    description?: string;
    sha256_hash?: string;
    is_secret_note: boolean;
    decrypted_content?: string;
    created_at: string;
    updated_at: string;
    last_accessed_at?: string;
}

interface VaultStats {
    total_documents: number;
    files_count: number;
    notes_count: number;
    total_bytes_used: number;
    total_size_formatted: string;
    quota_limit_bytes: number;
    quota_limit_formatted: string;
    percent_used: number;
    is_pro: boolean;
    category_counts: Record<string, number>;
    category_bytes: Record<string, number>;
}

interface VaultAuditLog {
    id: string;
    doc_id?: string;
    doc_title?: string;
    action: string;
    ip_address?: string;
    details?: string;
    timestamp: string;
}

const CATEGORIES = [
    { id: "all", label: "All Items" },
    { id: "pitch_deck", label: "Pitch Decks" },
    { id: "legal", label: "Legal & Contracts" },
    { id: "financial", label: "Financials & Models" },
    { id: "compliance", label: "KYC & Compliance" },
    { id: "ip", label: "Intellectual Property" },
    { id: "note", label: "Confidential Notes" },
];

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

export default function VaultPage() {
    const [documents, setDocuments] = useState<VaultDocument[]>([]);
    const [stats, setStats] = useState<VaultStats | null>(null);
    const [auditLogs, setAuditLogs] = useState<VaultAuditLog[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);

    // Filters and controls
    const [activeCategory, setActiveCategory] = useState("all");
    const [searchQuery, setSearchQuery] = useState("");
    const [sortBy, setSortBy] = useState("date_desc");
    const [viewMode, setViewMode] = useState<"table" | "grid">("table");

    // Modals
    const [showUploadModal, setShowUploadModal] = useState(false);
    const [showNoteModal, setShowNoteModal] = useState(false);
    const [showAuditModal, setShowAuditModal] = useState(false);
    const [previewDoc, setPreviewDoc] = useState<VaultDocument | null>(null);
    const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
    const [previewLoading, setPreviewLoading] = useState(false);
    const [deleteConfirmDoc, setDeleteConfirmDoc] = useState<VaultDocument | null>(null);
    const [selectedDocForDocSend, setSelectedDocForDocSend] = useState<VaultDocument | null>(null);

    // Upload state
    const [uploadFile, setUploadFile] = useState<File | null>(null);
    const [uploadTitle, setUploadTitle] = useState("");
    const [uploadCategory, setUploadCategory] = useState("pitch_deck");
    const [uploadTags, setUploadTags] = useState("");
    const [uploadDesc, setUploadDesc] = useState("");
    const [isUploading, setIsUploading] = useState(false);
    const [uploadStatusMsg, setUploadStatusMsg] = useState("");

    // Note form state
    const [noteTitle, setNoteTitle] = useState("");
    const [noteContent, setNoteContent] = useState("");
    const [noteCategory, setNoteCategory] = useState("note");
    const [noteTags, setNoteTags] = useState("");
    const [noteDesc, setNoteDesc] = useState("");
    const [isSavingNote, setIsSavingNote] = useState(false);
    const [showSecretInForm, setShowSecretInForm] = useState(false);

    // Feedback
    const [toastMessage, setToastMessage] = useState<{ text: string; type: "success" | "error" | "info" } | null>(null);
    const [copiedHash, setCopiedHash] = useState<string | null>(null);

    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const borderLine = `1px solid ${T.border}`;

    const showToast = (text: string, type: "success" | "error" | "info" = "success") => {
        setToastMessage({ text, type });
        setTimeout(() => setToastMessage(null), 3500);
    };

    const loadData = async (silent = false) => {
        if (!silent) setLoading(true);
        try {
            const [docsData, statsData] = await Promise.all([
                apiFetch(`/vault/documents?category=${activeCategory}&search=${encodeURIComponent(searchQuery)}&sort_by=${sortBy}`),
                apiFetch("/vault/stats"),
            ]);
            setDocuments(docsData || []);
            setStats(statsData || null);
        } catch (err: any) {
            showToast(err.message || "Failed to load vault data", "error");
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    useEffect(() => {
        loadData();
    }, [activeCategory, sortBy]);

    useEffect(() => {
        const timer = setTimeout(() => {
            loadData(true);
        }, 300);
        return () => clearTimeout(timer);
    }, [searchQuery]);

    const loadAuditLogs = async () => {
        try {
            const logs = await apiFetch("/vault/audit-logs?limit=50");
            setAuditLogs(logs || []);
            setShowAuditModal(true);
        } catch (err: any) {
            showToast(err.message || "Failed to fetch audit trail", "error");
        }
    };

    const handleFileUpload = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!uploadFile) {
            showToast("Please choose a file to upload", "error");
            return;
        }

        setIsUploading(true);
        setUploadStatusMsg("Computing cryptographic SHA-256 hash...");

        try {
            const formData = new FormData();
            formData.append("file", uploadFile);
            if (uploadTitle.trim()) formData.append("title", uploadTitle.trim());
            formData.append("category", uploadCategory);
            if (uploadTags.trim()) formData.append("tags", uploadTags.trim());
            if (uploadDesc.trim()) formData.append("description", uploadDesc.trim());

            setUploadStatusMsg("Encrypting bytes with AES-256...");
            await apiFetch("/vault/documents/upload", {
                method: "POST",
                body: formData,
            });

            showToast("Document encrypted & stored in vault", "success");
            setShowUploadModal(false);
            setUploadFile(null);
            setUploadTitle("");
            setUploadTags("");
            setUploadDesc("");
            loadData(true);
        } catch (err: any) {
            showToast(err.message || "Upload failed", "error");
        } finally {
            setIsUploading(false);
            setUploadStatusMsg("");
        }
    };

    const handleCreateNote = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!noteTitle.trim() || !noteContent.trim()) {
            showToast("Title and confidential content are required", "error");
            return;
        }

        setIsSavingNote(true);
        try {
            const tags = noteTags.split(",").map(t => t.trim()).filter(Boolean);
            await apiFetch("/vault/notes", {
                method: "POST",
                body: JSON.stringify({
                    title: noteTitle.trim(),
                    content: noteContent.trim(),
                    category: noteCategory,
                    tags,
                    description: noteDesc.trim() || undefined,
                }),
            });

            showToast("Confidential record encrypted & locked", "success");
            setShowNoteModal(false);
            setNoteTitle("");
            setNoteContent("");
            setNoteTags("");
            setNoteDesc("");
            loadData(true);
        } catch (err: any) {
            showToast(err.message || "Failed to save secret note", "error");
        } finally {
            setIsSavingNote(false);
        }
    };

    const handleDownload = async (doc: VaultDocument) => {
        try {
            showToast(`Decrypting and streaming "${doc.title}"...`, "info");
            await apiDownloadFile(`/vault/documents/${doc.id}/download`, doc.filename);
            showToast(`Downloaded "${doc.filename}" successfully`, "success");
            loadData(true);
        } catch (err: any) {
            showToast(err.message || "Download failed", "error");
        }
    };

    const handlePreview = async (doc: VaultDocument) => {
        setPreviewDoc(doc);
        setPreviewLoading(true);

        try {
            if (doc.is_secret_note) {
                const fullDoc = await apiFetch(`/vault/documents/${doc.id}`);
                setPreviewDoc(fullDoc);
            } else {
                const { url } = await apiFetchBlob(`/vault/documents/${doc.id}/preview`);
                setPreviewBlobUrl(url);
            }
        } catch (err: any) {
            showToast(err.message || "Failed to preview document", "error");
            setPreviewDoc(null);
        } finally {
            setPreviewLoading(false);
        }
    };

    const closePreview = () => {
        if (previewBlobUrl) {
            window.URL.revokeObjectURL(previewBlobUrl);
            setPreviewBlobUrl(null);
        }
        setPreviewDoc(null);
    };

    const handleDelete = async () => {
        if (!deleteConfirmDoc) return;
        try {
            await apiFetch(`/vault/documents/${deleteConfirmDoc.id}`, { method: "DELETE" });
            showToast(`Wiped "${deleteConfirmDoc.title}" from vault`, "success");
            setDeleteConfirmDoc(null);
            loadData(true);
        } catch (err: any) {
            showToast(err.message || "Delete failed", "error");
        }
    };

    const copyToClipboard = (text: string, label: string) => {
        navigator.clipboard.writeText(text);
        setCopiedHash(text);
        showToast(`Copied ${label} to clipboard`, "info");
        setTimeout(() => setCopiedHash(null), 2500);
    };

    const formatBytes = (bytes: number) => {
        if (bytes === 0) return "0 B";
        const k = 1024;
        const sizes = ["B", "KB", "MB", "GB", "TB"];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
    };

    const getFileIcon = (doc: VaultDocument) => {
        if (doc.is_secret_note) return <Lock size={14} style={{ color: T.gold }} />;
        const type = doc.file_type.toLowerCase();
        if (type === "pdf") return <FileText size={14} style={{ color: "#E06C75" }} />;
        if (["xlsx", "xls", "csv"].includes(type)) return <FileSpreadsheet size={14} style={{ color: T.up }} />;
        if (["png", "jpg", "jpeg", "svg", "webp"].includes(type)) return <FileImage size={14} style={{ color: "#9B7FE8" }} />;
        if (["js", "ts", "json", "py", "sh", "html"].includes(type)) return <FileCode size={14} style={{ color: "#56B6C2" }} />;
        return <FileGeneric size={14} style={{ color: T.textMuted }} />;
    };

    return (
        <DashboardLayout>
            {/* DM Mono font styling */}
            <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&display=swap');`}</style>

            <div style={{ maxWidth: 1600, margin: "0 auto", padding: "28px 24px 80px", display: "flex", flexDirection: "column", gap: 20 }}>
                
                {/* ── Page Header: Title, Security Badges & Actions ──────────────── */}
                <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 12, borderBottom: borderLine, paddingBottom: 16 }}>
                    <div>
                        <p style={{ fontFamily: T.mono, fontSize: 9, color: T.gold, letterSpacing: "0.18em", textTransform: "uppercase", marginBottom: 6 }}>
                            FOUNDERHQ · ZERO-KNOWLEDGE REPOSITORY
                        </p>
                        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <h1 style={{ fontSize: 22, fontWeight: 600, color: T.text, margin: 0, letterSpacing: "-0.02em" }}>
                                Confidential Document Vault
                            </h1>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                <span style={{
                                    fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.1em",
                                    textTransform: "uppercase", padding: "3px 8px", border: `1px solid color-mix(in srgb, ${T.up} 25%, transparent)`, borderRadius: 8,
                                    background: T.upBg, color: T.up
                                }}>
                                    AES-256 ENCRYPTED
                                </span>
                                <span style={{
                                    fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.1em",
                                    textTransform: "uppercase", padding: "3px 8px", border: `1px solid ${T.goldBorder}`, borderRadius: 8,
                                    background: T.goldMuted, color: T.gold
                                }}>
                                    SHA-256 VERIFIED
                                </span>
                            </div>
                        </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <button
                            onClick={loadAuditLogs}
                            style={{
                                display: "flex", alignItems: "center", gap: 7,
                                padding: "7px 16px", background: "transparent",
                                border: borderLine, borderRadius: 12, color: T.textMuted,
                                fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                letterSpacing: "0.12em", textTransform: "uppercase",
                                cursor: "pointer", transition: "all 0.15s",
                            }}
                            onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.gold; (e.currentTarget as HTMLButtonElement).style.color = T.gold; }}
                            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.border; (e.currentTarget as HTMLButtonElement).style.color = T.textMuted; }}
                        >
                            <History size={11} />
                            Audit Trail
                        </button>
                        <button
                            onClick={() => setShowNoteModal(true)}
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
                            <Key size={11} />
                            Add Secret Note
                        </button>
                        <button
                            onClick={() => setShowUploadModal(true)}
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
                            Upload Document
                        </button>
                    </div>
                </div>

                {/* ── Storage Allocation & Metrics Summary Bar ─────────────────────── */}
                {stats && (
                    <div style={{
                        display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                        gap: 16, border: borderLine, borderRadius: 12, background: T.card, padding: "16px 20px"
                    }}>
                        {/* Storage usage meter */}
                        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                    Storage Quota Allocation
                                </span>
                                <span style={{ fontFamily: T.mono, fontSize: 10, color: T.text, fontWeight: 500 }}>
                                    {stats.total_size_formatted} / {stats.quota_limit_formatted}
                                </span>
                            </div>
                            <div style={{ width: "100%", height: 4, background: T.surface, position: "relative" }}>
                                <div style={{
                                    position: "absolute", inset: 0,
                                    width: `${Math.max(stats.percent_used, 1)}%`,
                                    background: stats.percent_used > 85 ? "#EF4444" : T.gold,
                                    transition: "width 0.4s ease"
                                }} />
                            </div>
                            <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, letterSpacing: "0.08em" }}>
                                {stats.percent_used}% utilized · Isolated AES-256 volume
                            </span>
                        </div>

                        {/* Files count */}
                        <div style={{ display: "flex", flexDirection: "column", gap: 4, borderLeft: borderLine, paddingLeft: 16 }}>
                            <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                Encrypted Documents
                            </span>
                            <span style={{ fontFamily: T.mono, fontSize: 16, fontWeight: 500, color: T.text }}>
                                {stats.files_count}
                            </span>
                            <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>
                                Pitch decks, contracts, cap tables
                            </span>
                        </div>

                        {/* Secret Notes count */}
                        <div style={{ display: "flex", flexDirection: "column", gap: 4, borderLeft: borderLine, paddingLeft: 16 }}>
                            <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                Confidential Records
                            </span>
                            <span style={{ fontFamily: T.mono, fontSize: 16, fontWeight: 500, color: T.gold }}>
                                {stats.notes_count}
                            </span>
                            <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>
                                Encrypted keys, passwords & wire memos
                            </span>
                        </div>

                        {/* Security Protocol */}
                        <div style={{ display: "flex", flexDirection: "column", gap: 4, borderLeft: borderLine, paddingLeft: 16 }}>
                            <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                Access Integrity
                            </span>
                            <span style={{ fontFamily: T.mono, fontSize: 11, fontWeight: 600, color: T.up, display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
                                <CheckCircle2 size={12} /> ZERO LEAKAGE
                            </span>
                            <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>
                                Non-static, streaming decrypt only
                            </span>
                        </div>
                    </div>
                )}

                {/* ── Category Horizontal Tabs ────────────────────────────────────── */}
                <div style={{
                    display: "flex", alignItems: "center", borderBottom: borderLine,
                    gap: 4, overflowX: "auto"
                }}>
                    {CATEGORIES.map(cat => {
                        const active = activeCategory === cat.id;
                        const count = cat.id === "all"
                            ? (stats?.total_documents || documents.length)
                            : (stats?.category_counts[cat.id] || 0);

                        return (
                            <button
                                key={cat.id}
                                onClick={() => setActiveCategory(cat.id)}
                                style={{
                                    display: "flex", alignItems: "center", gap: 8,
                                    padding: "10px 16px", background: "transparent", border: "none",
                                    borderBottom: active ? `2px solid ${T.gold}` : "2px solid transparent",
                                    color: active ? T.gold : T.textMuted,
                                    fontFamily: T.mono, fontSize: 9, fontWeight: active ? 600 : 500,
                                    letterSpacing: "0.1em", textTransform: "uppercase",
                                    cursor: "pointer", transition: "all 0.15s", whiteSpace: "nowrap"
                                }}
                            >
                                <span>{cat.label}</span>
                                {count > 0 && (
                                    <span style={{
                                        fontFamily: T.mono, fontSize: 8,
                                        padding: "1px 5px",
                                        background: active ? T.goldMuted : "var(--surface-2)",
                                        border: `1px solid ${active ? T.goldBorder : T.border}`, borderRadius: 8,
                                        color: active ? T.gold : T.textDim
                                    }}>
                                        {count}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>

                {/* ── Controls: Search, Sort & View Mode ─────────────────────────── */}
                <div style={{
                    display: "flex", alignItems: "center", justifyContent: "space-between",
                    flexWrap: "wrap", gap: 12, border: borderLine, borderRadius: 12, background: T.card, padding: "12px 16px"
                }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 260 }}>
                        <Search size={13} style={{ color: T.textDim }} />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            placeholder="Filter documents by title, tags, or filename..."
                            style={{
                                width: "100%", background: "transparent", border: "none",
                                color: T.text, fontFamily: T.mono, fontSize: 10,
                                outline: "none"
                            }}
                        />
                        {searchQuery && (
                            <button onClick={() => setSearchQuery("")} style={{ background: "transparent", border: "none", color: T.textDim, cursor: "pointer" }}>
                                <X size={12} />
                            </button>
                        )}
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        {/* Sort select */}
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>Sort:</span>
                            <select
                                value={sortBy}
                                onChange={e => setSortBy(e.target.value)}
                                style={{
                                    background: "transparent", border: borderLine, borderRadius: 8,
                                    color: T.textMuted, fontFamily: T.mono, fontSize: 9,
                                    padding: "4px 8px", outline: "none", cursor: "pointer"
                                }}
                            >
                                <option value="date_desc" style={{ background: "var(--card-bg)" }}>Newest First</option>
                                <option value="date_asc" style={{ background: "var(--card-bg)" }}>Oldest First</option>
                                <option value="size_desc" style={{ background: "var(--card-bg)" }}>Largest Size</option>
                                <option value="size_asc" style={{ background: "var(--card-bg)" }}>Smallest Size</option>
                                <option value="title_asc" style={{ background: "var(--card-bg)" }}>Title (A-Z)</option>
                            </select>
                        </div>

                        {/* View toggle */}
                        <div style={{ display: "flex", border: borderLine, borderRadius: 12 }}>
                            <button
                                onClick={() => setViewMode("table")}
                                style={{
                                    padding: "5px 8px", background: viewMode === "table" ? T.goldMuted : "transparent",
                                    border: "none", color: viewMode === "table" ? T.gold : T.textDim, cursor: "pointer"
                                }}
                                title="Table View"
                            >
                                <List size={13} />
                            </button>
                            <button
                                onClick={() => setViewMode("grid")}
                                style={{
                                    padding: "5px 8px", background: viewMode === "grid" ? T.goldMuted : "transparent",
                                    border: "none", color: viewMode === "grid" ? T.gold : T.textDim, cursor: "pointer"
                                }}
                                title="Grid View"
                            >
                                <LayoutGrid size={13} />
                            </button>
                        </div>

                        <button
                            onClick={() => { setRefreshing(true); loadData(); }}
                            style={{
                                padding: "6px 8px", background: "transparent", border: borderLine, borderRadius: 12,
                                color: T.textMuted, cursor: "pointer"
                            }}
                            title="Refresh Repository"
                        >
                            <RefreshCw size={11} className={refreshing ? "animate-spin" : ""} style={{ color: refreshing ? T.gold : T.textMuted }} />
                        </button>
                    </div>
                </div>

                {/* ── Content: Table or Grid ───────────────────────────────────────── */}
                {loading ? (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "80px 0", gap: 10 }}>
                        <Loader2 size={24} className="animate-spin" style={{ color: T.gold }} />
                        <span style={{ fontFamily: T.mono, fontSize: 9, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                            Authenticating Zero-Knowledge Key...
                        </span>
                    </div>
                ) : documents.length === 0 ? (
                    <div style={{
                        border: borderLine, borderRadius: 12, background: T.card, padding: "60px 24px",
                        display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 12
                    }}>
                        <Shield size={32} style={{ color: T.gold }} />
                        <h3 style={{ fontSize: 14, fontWeight: 600, color: T.text, margin: 0 }}>
                            {searchQuery ? "No Matching Vault Documents" : "Vault Repository Is Empty"}
                        </h3>
                        <p style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, maxWidth: 460, margin: 0, lineHeight: 1.6 }}>
                            {searchQuery
                                ? `No encrypted documents match query "${searchQuery}". Reset filters or search parameters.`
                                : "No confidential files or secret records are stored in your zero-knowledge locker. Upload documents to begin."}
                        </p>
                        <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
                            <button
                                onClick={() => setShowUploadModal(true)}
                                style={{
                                    display: "flex", alignItems: "center", gap: 6,
                                    padding: "7px 16px", background: T.gold, border: `1px solid ${T.gold}`, borderRadius: 12,
                                    color: "#000", fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                    letterSpacing: "0.1em", textTransform: "uppercase", cursor: "pointer"
                                }}
                            >
                                <Plus size={11} /> Upload First File
                            </button>
                            <button
                                onClick={() => setShowNoteModal(true)}
                                style={{
                                    display: "flex", alignItems: "center", gap: 6,
                                    padding: "7px 16px", background: "transparent", border: borderLine, borderRadius: 12,
                                    color: T.textMuted, fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                    letterSpacing: "0.1em", textTransform: "uppercase", cursor: "pointer"
                                }}
                            >
                                <Key size={11} /> Add Secret Record
                            </button>
                        </div>
                    </div>
                ) : viewMode === "table" ? (
                    /* ── Formal Table View ── */
                    <div style={{ border: borderLine, borderRadius: 12, background: T.card, overflowX: "auto" }}>
                        <table style={{ width: "100%", borderCollapse: "collapse" }}>
                            <thead>
                                <tr style={{ background: "var(--surface-1)" }}>
                                    <ColHeader>Document Title & Reference</ColHeader>
                                    <ColHeader>Category</ColHeader>
                                    <ColHeader>Size</ColHeader>
                                    <ColHeader>SHA-256 Checksum</ColHeader>
                                    <ColHeader>Upload Date</ColHeader>
                                    <ColHeader align="right">Actions</ColHeader>
                                </tr>
                            </thead>
                            <tbody>
                                {documents.map(doc => (
                                    <tr key={doc.id} style={{ borderBottom: borderLine }} className="hover:bg-white/[0.02] transition-colors">
                                        <td style={{ padding: "12px 16px" }}>
                                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                                <div style={{
                                                    width: 28, height: 28, border: borderLine, borderRadius: 12,
                                                    display: "flex", alignItems: "center", justifyContent: "center",
                                                    background: T.surface, flexShrink: 0
                                                }}>
                                                    {getFileIcon(doc)}
                                                </div>
                                                <div>
                                                    <div
                                                        onClick={() => handlePreview(doc)}
                                                        style={{
                                                            fontSize: 12, fontWeight: 600, color: T.text,
                                                            cursor: "pointer"
                                                        }}
                                                        className="hover:text-[var(--accent-violet, #FFFFFF)]"
                                                    >
                                                        {doc.title}
                                                    </div>
                                                    <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, marginTop: 2 }}>
                                                        {doc.filename}
                                                    </div>
                                                </div>
                                            </div>
                                        </td>
                                        <td style={{ padding: "12px 16px" }}>
                                            <span style={{
                                                fontFamily: T.mono, fontSize: 8, letterSpacing: "0.08em",
                                                textTransform: "uppercase", padding: "2px 6px",
                                                border: borderLine, borderRadius: 8, color: T.textMuted
                                            }}>
                                                {doc.category.replace("_", " ")}
                                            </span>
                                        </td>
                                        <td style={{ padding: "12px 16px", fontFamily: T.mono, fontSize: 10, color: T.textMuted }}>
                                            {formatBytes(doc.file_size)}
                                        </td>
                                        <td style={{ padding: "12px 16px" }}>
                                            {doc.sha256_hash ? (
                                                <button
                                                    onClick={() => copyToClipboard(doc.sha256_hash!, "SHA-256 Checksum")}
                                                    style={{
                                                        background: "transparent", border: "none",
                                                        fontFamily: T.mono, fontSize: 9, color: T.up,
                                                        cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4
                                                    }}
                                                    title={`Checksum: ${doc.sha256_hash}\nClick to copy`}
                                                >
                                                    <CheckCircle2 size={10} />
                                                    <span>{copiedHash === doc.sha256_hash ? "COPIED" : doc.sha256_hash.slice(0, 10) + "..."}</span>
                                                </button>
                                            ) : (
                                                <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>—</span>
                                            )}
                                        </td>
                                        <td style={{ padding: "12px 16px", fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                            {new Date(doc.created_at).toLocaleDateString()}
                                        </td>
                                        <td style={{ padding: "12px 16px", textAlign: "right" }}>
                                            <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                                <button
                                                    onClick={() => handlePreview(doc)}
                                                    style={{
                                                        padding: "4px 8px", background: "transparent", border: borderLine, borderRadius: 8,
                                                        color: T.textMuted, fontFamily: T.mono, fontSize: 8, cursor: "pointer",
                                                        display: "inline-flex", alignItems: "center", gap: 4
                                                    }}
                                                    onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.gold; (e.currentTarget as HTMLButtonElement).style.color = T.gold; }}
                                                    onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = T.border; (e.currentTarget as HTMLButtonElement).style.color = T.textMuted; }}
                                                    title="Preview / Decrypt"
                                                >
                                                    <Eye size={10} /> View
                                                </button>
                                                <button
                                                    onClick={() => setSelectedDocForDocSend(doc)}
                                                    style={{
                                                        padding: "4px 8px", background: "var(--border-subtle)", border: `1px solid ${T.goldBorder}`, borderRadius: 8,
                                                        color: T.gold, fontFamily: T.mono, fontSize: 8, cursor: "pointer",
                                                        display: "inline-flex", alignItems: "center", gap: 4
                                                    }}
                                                    title="DocSend 2.0 Slide Analytics & Watermarking"
                                                >
                                                    <BarChart3 size={10} /> Analytics
                                                </button>
                                                <button
                                                    onClick={() => handleDownload(doc)}
                                                    style={{
                                                        padding: "4px 8px", background: "transparent", border: borderLine, borderRadius: 8,
                                                        color: T.up, fontFamily: T.mono, fontSize: 8, cursor: "pointer",
                                                        display: "inline-flex", alignItems: "center", gap: 4
                                                    }}
                                                    onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = T.upBg; }}
                                                    onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                                                    title="Download Decrypted File"
                                                >
                                                    <Download size={10} /> Download
                                                </button>
                                                <button
                                                    onClick={() => setDeleteConfirmDoc(doc)}
                                                    style={{
                                                        padding: "4px 6px", background: "transparent", border: borderLine, borderRadius: 8,
                                                        color: "#EF4444", cursor: "pointer"
                                                    }}
                                                    title="Permanently Wipe"
                                                >
                                                    <Trash2 size={10} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    /* ── Formal Grid View ── */
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 16 }}>
                        {documents.map(doc => (
                            <div
                                key={doc.id}
                                style={{
                                    border: borderLine, borderRadius: 12, background: T.card, padding: 16,
                                    display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 14
                                }}
                            >
                                <div>
                                    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                            <div style={{
                                                width: 28, height: 28, border: borderLine, borderRadius: 12,
                                                display: "flex", alignItems: "center", justifyContent: "center",
                                                background: T.surface
                                            }}>
                                                {getFileIcon(doc)}
                                            </div>
                                            <span style={{
                                                fontFamily: T.mono, fontSize: 8, letterSpacing: "0.08em",
                                                textTransform: "uppercase", padding: "2px 6px",
                                                border: borderLine, borderRadius: 8, color: T.textMuted
                                            }}>
                                                {doc.category.replace("_", " ")}
                                            </span>
                                        </div>
                                        {doc.sha256_hash && (
                                            <button
                                                onClick={() => copyToClipboard(doc.sha256_hash!, "SHA-256 Checksum")}
                                                style={{
                                                    background: "transparent", border: `1px solid color-mix(in srgb, ${T.up} 25%, transparent)`, borderRadius: 8,
                                                    color: T.up, fontFamily: T.mono, fontSize: 8, padding: "2px 6px",
                                                    cursor: "pointer", display: "flex", alignItems: "center", gap: 3
                                                }}
                                                title={`Checksum: ${doc.sha256_hash}\nClick to copy`}
                                            >
                                                <CheckCircle2 size={8} />
                                                <span>VERIFIED</span>
                                            </button>
                                        )}
                                    </div>

                                    <div style={{ marginTop: 12 }}>
                                        <div
                                            onClick={() => handlePreview(doc)}
                                            style={{
                                                fontSize: 13, fontWeight: 600, color: T.text,
                                                cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap"
                                            }}
                                            className="hover:text-[var(--accent-violet, #FFFFFF)]"
                                            title={doc.title}
                                        >
                                            {doc.title}
                                        </div>
                                        <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                            {doc.filename}
                                        </div>
                                    </div>

                                    {doc.description && (
                                        <p style={{ fontSize: 11, color: T.textMuted, lineHeight: 1.5, margin: "8px 0 0" }}>
                                            {doc.description}
                                        </p>
                                    )}

                                    {doc.tags && doc.tags.length > 0 && (
                                        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 8 }}>
                                            {doc.tags.map((t, i) => (
                                                <span key={i} style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, padding: "1px 5px", border: borderLine, borderRadius: 8 }}>
                                                    #{t}
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                <div style={{
                                    display: "flex", alignItems: "center", justifyContent: "space-between",
                                    borderTop: borderLine, paddingTop: 10, marginTop: 4
                                }}>
                                    <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textMuted }}>
                                        {formatBytes(doc.file_size)}
                                    </span>

                                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                        <button
                                            onClick={() => handlePreview(doc)}
                                            style={{
                                                padding: "4px 8px", background: "transparent", border: borderLine, borderRadius: 8,
                                                color: T.textMuted, fontFamily: T.mono, fontSize: 8, cursor: "pointer",
                                                display: "flex", alignItems: "center", gap: 4
                                            }}
                                            title="View"
                                        >
                                            <Eye size={10} /> View
                                        </button>
                                        <button
                                            onClick={() => setSelectedDocForDocSend(doc)}
                                            style={{
                                                padding: "4px 8px", background: "var(--border-subtle)", border: `1px solid ${T.goldBorder}`, borderRadius: 8,
                                                color: T.gold, fontFamily: T.mono, fontSize: 8, cursor: "pointer",
                                                display: "flex", alignItems: "center", gap: 4
                                            }}
                                            title="DocSend Slide Analytics"
                                        >
                                            <BarChart3 size={10} />
                                        </button>
                                        <button
                                            onClick={() => handleDownload(doc)}
                                            style={{
                                                padding: "4px 8px", background: "transparent", border: borderLine, borderRadius: 8,
                                                color: T.up, fontFamily: T.mono, fontSize: 8, cursor: "pointer",
                                                display: "flex", alignItems: "center", gap: 4
                                            }}
                                            title="Download Decrypted"
                                        >
                                            <Download size={10} />
                                        </button>
                                        <button
                                            onClick={() => setDeleteConfirmDoc(doc)}
                                            style={{
                                                padding: "4px 6px", background: "transparent", border: borderLine, borderRadius: 8,
                                                color: "#EF4444", cursor: "pointer"
                                            }}
                                            title="Wipe"
                                        >
                                            <Trash2 size={10} />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {/* ── Modal: Upload Document ─────────────────────────────────────── */}
                <AnimatePresence>
                    {showUploadModal && (
                        <>
                            <motion.div
                                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                                onClick={() => !isUploading && setShowUploadModal(false)}
                                style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", backdropFilter: "blur(6px)", zIndex: 100 }}
                            />
                            <div style={{ position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 101, pointerEvents: "none" }}>
                                <motion.div
                                    initial={{ opacity: 0, scale: 0.96, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, y: 12 }}
                                    style={{
                                        pointerEvents: "auto", width: "100%", maxWidth: 580,
                                        background: "var(--card-bg)", border: `1px solid ${T.goldBorder}`, borderRadius: 12,
                                        boxShadow: "0 20px 50px rgba(0,0,0,0.8)", display: "flex", flexDirection: "column"
                                    }}
                                >
                                    <div style={{ padding: "18px 24px", borderBottom: borderLine, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                        <div>
                                            <p style={{ fontFamily: T.mono, fontSize: 8, color: T.gold, letterSpacing: "0.18em", textTransform: "uppercase", margin: "0 0 4px" }}>
                                                ZERO-KNOWLEDGE ENCRYPTION PIPELINE
                                            </p>
                                            <h2 style={{ fontSize: 16, fontWeight: 600, color: T.text, margin: 0 }}>
                                                Upload Encrypted Document
                                            </h2>
                                        </div>
                                        <button onClick={() => !isUploading && setShowUploadModal(false)} style={{ background: "transparent", border: "none", color: T.textDim, cursor: "pointer" }}>
                                            <X size={16} />
                                        </button>
                                    </div>

                                    <form onSubmit={handleFileUpload} style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16 }}>
                                        {/* Dropzone */}
                                        <div
                                            onClick={() => fileInputRef.current?.click()}
                                            style={{
                                                border: `1px dashed ${uploadFile ? T.up : T.border}`, borderRadius: 14,
                                                background: uploadFile ? T.upBg : "var(--surface-1)",
                                                padding: "24px 16px", textAlign: "center", cursor: "pointer", transition: "all 0.2s"
                                            }}
                                        >
                                            <input
                                                ref={fileInputRef}
                                                type="file"
                                                className="hidden"
                                                onChange={e => {
                                                    const f = e.target.files?.[0];
                                                    if (f) {
                                                        setUploadFile(f);
                                                        if (!uploadTitle) setUploadTitle(f.name.replace(/\.[^/.]+$/, ""));
                                                    }
                                                }}
                                            />
                                            {uploadFile ? (
                                                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}>
                                                    <FileCheck size={20} style={{ color: T.up }} />
                                                    <div style={{ textAlign: "left" }}>
                                                        <div style={{ fontSize: 11, fontWeight: 600, color: T.text }}>{uploadFile.name}</div>
                                                        <div style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>{formatBytes(uploadFile.size)}</div>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                                                    <UploadCloud size={24} style={{ color: T.gold }} />
                                                    <span style={{ fontFamily: T.mono, fontSize: 10, color: T.text, fontWeight: 500 }}>
                                                        Click or drop file to encrypt and store
                                                    </span>
                                                    <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>
                                                        PDF, DOCX, XLSX, CSV, PPTX, PNG, JPG, JSON (Max 50MB)
                                                    </span>
                                                </div>
                                            )}
                                        </div>

                                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                            <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                                Document Title
                                            </span>
                                            <input
                                                type="text"
                                                value={uploadTitle}
                                                onChange={e => setUploadTitle(e.target.value)}
                                                placeholder="e.g. Q4 2026 Pitch Deck Final"
                                                required
                                                style={{
                                                    width: "100%", padding: "8px 10px", background: "transparent",
                                                    border: borderLine, borderRadius: 12, color: T.text, fontFamily: T.mono, fontSize: 10, outline: "none"
                                                }}
                                            />
                                        </div>

                                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                                <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                                    Category
                                                </span>
                                                <select
                                                    value={uploadCategory}
                                                    onChange={e => setUploadCategory(e.target.value)}
                                                    style={{
                                                        width: "100%", padding: "7px 10px", background: "var(--card-bg)",
                                                        border: borderLine, borderRadius: 12, color: T.text, fontFamily: T.mono, fontSize: 10, outline: "none", cursor: "pointer"
                                                    }}
                                                >
                                                    <option value="pitch_deck">Pitch Deck</option>
                                                    <option value="legal">Legal & Contracts</option>
                                                    <option value="financial">Financials & Models</option>
                                                    <option value="compliance">KYC & Compliance</option>
                                                    <option value="ip">Intellectual Property</option>
                                                    <option value="other">General Asset</option>
                                                </select>
                                            </div>
                                            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                                <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                                    Tags (Comma Separated)
                                                </span>
                                                <input
                                                    type="text"
                                                    value={uploadTags}
                                                    onChange={e => setUploadTags(e.target.value)}
                                                    placeholder="series-a, legal, term-sheet"
                                                    style={{
                                                        width: "100%", padding: "8px 10px", background: "transparent",
                                                        border: borderLine, borderRadius: 12, color: T.text, fontFamily: T.mono, fontSize: 10, outline: "none"
                                                    }}
                                                />
                                            </div>
                                        </div>

                                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                            <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                                Confidential Context / Description (Optional)
                                            </span>
                                            <textarea
                                                value={uploadDesc}
                                                onChange={e => setUploadDesc(e.target.value)}
                                                placeholder="Internal notes regarding this record..."
                                                rows={2}
                                                style={{
                                                    width: "100%", padding: "8px 10px", background: "transparent",
                                                    border: borderLine, borderRadius: 12, color: T.text, fontFamily: T.mono, fontSize: 10, outline: "none", resize: "none"
                                                }}
                                            />
                                        </div>

                                        {isUploading && (
                                            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", border: borderLine, borderRadius: 12, background: T.surface }}>
                                                <Loader2 size={12} className="animate-spin" style={{ color: T.gold }} />
                                                <span style={{ fontFamily: T.mono, fontSize: 9, color: T.gold }}>{uploadStatusMsg}</span>
                                            </div>
                                        )}

                                        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
                                            <button
                                                type="button"
                                                disabled={isUploading}
                                                onClick={() => setShowUploadModal(false)}
                                                style={{
                                                    padding: "7px 16px", background: "transparent", border: borderLine, borderRadius: 12,
                                                    color: T.textMuted, fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                                    letterSpacing: "0.1em", textTransform: "uppercase", cursor: isUploading ? "not-allowed" : "pointer"
                                                }}
                                            >
                                                Cancel
                                            </button>
                                            <button
                                                type="submit"
                                                disabled={isUploading || !uploadFile}
                                                style={{
                                                    display: "flex", alignItems: "center", gap: 6,
                                                    padding: "7px 20px", background: T.gold, border: `1px solid ${T.gold}`, borderRadius: 12,
                                                    color: "#000", fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                                    letterSpacing: "0.12em", textTransform: "uppercase",
                                                    cursor: isUploading || !uploadFile ? "not-allowed" : "pointer",
                                                    opacity: isUploading || !uploadFile ? 0.6 : 1
                                                }}
                                            >
                                                {isUploading ? <Loader2 size={11} className="animate-spin" /> : <Lock size={11} />}
                                                {isUploading ? "Encrypting..." : "Lock into Vault"}
                                            </button>
                                        </div>
                                    </form>
                                </motion.div>
                            </div>
                        </>
                    )}
                </AnimatePresence>

                {/* ── Modal: Add Confidential Secret Note ────────────────────────── */}
                <AnimatePresence>
                    {showNoteModal && (
                        <>
                            <motion.div
                                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                                onClick={() => !isSavingNote && setShowNoteModal(false)}
                                style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", backdropFilter: "blur(6px)", zIndex: 100 }}
                            />
                            <div style={{ position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 101, pointerEvents: "none" }}>
                                <motion.div
                                    initial={{ opacity: 0, scale: 0.96, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, y: 12 }}
                                    style={{
                                        pointerEvents: "auto", width: "100%", maxWidth: 580,
                                        background: "var(--card-bg)", border: `1px solid ${T.goldBorder}`, borderRadius: 12,
                                        boxShadow: "0 20px 50px rgba(0,0,0,0.8)", display: "flex", flexDirection: "column"
                                    }}
                                >
                                    <div style={{ padding: "18px 24px", borderBottom: borderLine, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                        <div>
                                            <p style={{ fontFamily: T.mono, fontSize: 8, color: T.gold, letterSpacing: "0.18em", textTransform: "uppercase", margin: "0 0 4px" }}>
                                                ZERO-KNOWLEDGE ENCRYPTED TEXT
                                            </p>
                                            <h2 style={{ fontSize: 16, fontWeight: 600, color: T.text, margin: 0 }}>
                                                Store Secret Record / Memo
                                            </h2>
                                        </div>
                                        <button onClick={() => !isSavingNote && setShowNoteModal(false)} style={{ background: "transparent", border: "none", color: T.textDim, cursor: "pointer" }}>
                                            <X size={16} />
                                        </button>
                                    </div>

                                    <form onSubmit={handleCreateNote} style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16 }}>
                                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                            <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                                Record Title
                                            </span>
                                            <input
                                                type="text"
                                                value={noteTitle}
                                                onChange={e => setNoteTitle(e.target.value)}
                                                placeholder="e.g. Escrow Banking Routing, Cap Table Formulas, API Secrets"
                                                required
                                                style={{
                                                    width: "100%", padding: "8px 10px", background: "transparent",
                                                    border: borderLine, borderRadius: 12, color: T.text, fontFamily: T.mono, fontSize: 10, outline: "none"
                                                }}
                                            />
                                        </div>

                                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                                <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                                    Confidential Data Payload
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => setShowSecretInForm(!showSecretInForm)}
                                                    style={{
                                                        background: "transparent", border: "none", fontFamily: T.mono,
                                                        fontSize: 8, color: T.gold, cursor: "pointer", display: "flex", alignItems: "center", gap: 4
                                                    }}
                                                >
                                                    {showSecretInForm ? <Lock size={10} /> : <Unlock size={10} />}
                                                    {showSecretInForm ? "Mask" : "Reveal"}
                                                </button>
                                            </div>
                                            <textarea
                                                value={noteContent}
                                                onChange={e => setNoteContent(e.target.value)}
                                                placeholder="Paste sensitive tokens, account numbers, or confidential memos..."
                                                rows={5}
                                                required
                                                style={{
                                                    width: "100%", padding: "10px", background: "transparent",
                                                    border: borderLine, borderRadius: 12, color: T.gold, fontFamily: T.mono, fontSize: 10,
                                                    outline: "none", resize: "none",
                                                    filter: !showSecretInForm ? "blur(3px)" : "none", transition: "filter 0.2s"
                                                }}
                                            />
                                        </div>

                                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                                <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                                    Category
                                                </span>
                                                <select
                                                    value={noteCategory}
                                                    onChange={e => setNoteCategory(e.target.value)}
                                                    style={{
                                                        width: "100%", padding: "7px 10px", background: "var(--card-bg)",
                                                        border: borderLine, borderRadius: 12, color: T.text, fontFamily: T.mono, fontSize: 10, outline: "none", cursor: "pointer"
                                                    }}
                                                >
                                                    <option value="note">Confidential Note</option>
                                                    <option value="financial">Financial Credentials</option>
                                                    <option value="ip">Intellectual Property</option>
                                                    <option value="legal">Legal Memo</option>
                                                </select>
                                            </div>
                                            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                                <span style={{ fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.14em", color: T.textDim, textTransform: "uppercase" }}>
                                                    Tags
                                                </span>
                                                <input
                                                    type="text"
                                                    value={noteTags}
                                                    onChange={e => setNoteTags(e.target.value)}
                                                    placeholder="banking, credentials, internal"
                                                    style={{
                                                        width: "100%", padding: "8px 10px", background: "transparent",
                                                        border: borderLine, borderRadius: 12, color: T.text, fontFamily: T.mono, fontSize: 10, outline: "none"
                                                    }}
                                                />
                                            </div>
                                        </div>

                                        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
                                            <button
                                                type="button"
                                                disabled={isSavingNote}
                                                onClick={() => setShowNoteModal(false)}
                                                style={{
                                                    padding: "7px 16px", background: "transparent", border: borderLine, borderRadius: 12,
                                                    color: T.textMuted, fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                                    letterSpacing: "0.1em", textTransform: "uppercase", cursor: "pointer"
                                                }}
                                            >
                                                Cancel
                                            </button>
                                            <button
                                                type="submit"
                                                disabled={isSavingNote || !noteTitle || !noteContent}
                                                style={{
                                                    display: "flex", alignItems: "center", gap: 6,
                                                    padding: "7px 20px", background: T.gold, border: `1px solid ${T.gold}`, borderRadius: 12,
                                                    color: "#000", fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                                    letterSpacing: "0.12em", textTransform: "uppercase",
                                                    cursor: isSavingNote ? "not-allowed" : "pointer"
                                                }}
                                            >
                                                {isSavingNote ? <Loader2 size={11} className="animate-spin" /> : <Lock size={11} />}
                                                {isSavingNote ? "Encrypting..." : "Save Encrypted Note"}
                                            </button>
                                        </div>
                                    </form>
                                </motion.div>
                            </div>
                        </>
                    )}
                </AnimatePresence>

                {/* ── Modal: Preview Document / Memo ─────────────────────────────── */}
                <AnimatePresence>
                    {previewDoc && (
                        <>
                            <motion.div
                                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                                onClick={closePreview}
                                style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", backdropFilter: "blur(6px)", zIndex: 100 }}
                            />
                            <div style={{ position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 101, pointerEvents: "none" }}>
                                <motion.div
                                    initial={{ opacity: 0, scale: 0.96, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, y: 12 }}
                                    style={{
                                        pointerEvents: "auto", width: "100%", maxWidth: 840, maxHeight: "90vh",
                                        background: "var(--card-bg)", border: `1px solid ${T.goldBorder}`, borderRadius: 12,
                                        boxShadow: "0 20px 50px rgba(0,0,0,0.8)", display: "flex", flexDirection: "column"
                                    }}
                                >
                                    <div style={{ padding: "16px 20px", borderBottom: borderLine, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                                            <div style={{
                                                width: 26, height: 26, border: borderLine, borderRadius: 12, background: T.surface,
                                                display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0
                                            }}>
                                                {getFileIcon(previewDoc)}
                                            </div>
                                            <div style={{ minWidth: 0 }}>
                                                <h3 style={{ fontSize: 13, fontWeight: 600, color: T.text, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                                    {previewDoc.title}
                                                </h3>
                                                <p style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, margin: "2px 0 0" }}>
                                                    {previewDoc.filename} · {formatBytes(previewDoc.file_size)}
                                                </p>
                                            </div>
                                        </div>
                                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                            <button
                                                onClick={() => handleDownload(previewDoc)}
                                                style={{
                                                    display: "flex", alignItems: "center", gap: 6,
                                                    padding: "5px 12px", background: "transparent", border: `1px solid color-mix(in srgb, ${T.up} 31%, transparent)`, borderRadius: 8,
                                                    color: T.up, fontFamily: T.mono, fontSize: 8, fontWeight: 600,
                                                    letterSpacing: "0.1em", textTransform: "uppercase", cursor: "pointer"
                                                }}
                                            >
                                                <Download size={10} /> Download Decrypted
                                            </button>
                                            <button onClick={closePreview} style={{ background: "transparent", border: "none", color: T.textDim, cursor: "pointer" }}>
                                                <X size={16} />
                                            </button>
                                        </div>
                                    </div>

                                    {/* Viewer Body */}
                                    <div style={{ flex: 1, overflowY: "auto", padding: 20, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 320 }}>
                                        {previewLoading ? (
                                            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
                                                <Loader2 size={20} className="animate-spin" style={{ color: T.gold }} />
                                                <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>Decrypting stream on-the-fly...</span>
                                            </div>
                                        ) : previewDoc.is_secret_note ? (
                                            <div style={{ width: "100%", maxWidth: 640, display: "flex", flexDirection: "column", gap: 10 }}>
                                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                                    <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, textTransform: "uppercase" }}>DECRYPTED PAYLOAD</span>
                                                    <button
                                                        onClick={() => copyToClipboard(previewDoc.decrypted_content || "", "Secret text")}
                                                        style={{ background: "transparent", border: "none", color: T.gold, fontFamily: T.mono, fontSize: 9, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}
                                                    >
                                                        <Copy size={10} /> Copy Content
                                                    </button>
                                                </div>
                                                <pre style={{
                                                    fontFamily: T.mono, fontSize: 11, color: T.gold,
                                                    background: T.surface, border: borderLine, borderRadius: 12, padding: 14,
                                                    whiteSpace: "pre-wrap", wordBreak: "break-all", margin: 0, userSelect: "all"
                                                }}>
                                                    {previewDoc.decrypted_content || "No content"}
                                                </pre>
                                            </div>
                                        ) : previewBlobUrl && previewDoc.mime_type.startsWith("image/") ? (
                                            <img src={previewBlobUrl} alt={previewDoc.title} style={{ maxHeight: "60vh", maxWidth: "100%", border: borderLine, borderRadius: 12 }} />
                                        ) : previewBlobUrl && previewDoc.mime_type === "application/pdf" ? (
                                            <iframe src={previewBlobUrl} title={previewDoc.title} style={{ width: "100%", height: "65vh", border: borderLine, borderRadius: 12 }} />
                                        ) : (
                                            <div style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
                                                <FileGeneric size={32} style={{ color: T.textDim }} />
                                                <span style={{ fontSize: 13, fontWeight: 600, color: T.text }}>Direct Stream Format</span>
                                                <p style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, maxWidth: 360, margin: 0 }}>
                                                    This format is encrypted on isolated disk storage. Download the decrypted copy directly.
                                                </p>
                                                <button
                                                    onClick={() => handleDownload(previewDoc)}
                                                    style={{
                                                        display: "flex", alignItems: "center", gap: 6,
                                                        padding: "7px 16px", background: T.gold, border: `1px solid ${T.gold}`, borderRadius: 12,
                                                        color: "#000", fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                                        letterSpacing: "0.1em", textTransform: "uppercase", cursor: "pointer", marginTop: 4
                                                    }}
                                                >
                                                    <Download size={11} /> Download File
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    {/* Modal Footer Drawer */}
                                    <div style={{
                                        padding: "10px 20px", borderTop: borderLine, background: T.surface,
                                        display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8,
                                        fontFamily: T.mono, fontSize: 8
                                    }}>
                                        <div>
                                            <span style={{ color: T.textDim, display: "block" }}>CATEGORY</span>
                                            <span style={{ color: T.textMuted }}>{previewDoc.category.toUpperCase()}</span>
                                        </div>
                                        <div>
                                            <span style={{ color: T.textDim, display: "block" }}>CHECKSUM</span>
                                            <span style={{ color: T.up }}>{previewDoc.sha256_hash ? previewDoc.sha256_hash.slice(0, 16) + "..." : "N/A"}</span>
                                        </div>
                                        <div>
                                            <span style={{ color: T.textDim, display: "block" }}>CIPHER</span>
                                            <span style={{ color: T.gold }}>AES-256 (FERNET)</span>
                                        </div>
                                        <div>
                                            <span style={{ color: T.textDim, display: "block" }}>VERIFICATION</span>
                                            <span style={{ color: T.up }}>ON-THE-FLY AUTH</span>
                                        </div>
                                    </div>
                                </motion.div>
                            </div>
                        </>
                    )}
                </AnimatePresence>

                {/* ── Modal: Security Audit Trail ─────────────────────────────────── */}
                <AnimatePresence>
                    {showAuditModal && (
                        <>
                            <motion.div
                                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                                onClick={() => setShowAuditModal(false)}
                                style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", backdropFilter: "blur(6px)", zIndex: 100 }}
                            />
                            <div style={{ position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 101, pointerEvents: "none" }}>
                                <motion.div
                                    initial={{ opacity: 0, scale: 0.96, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, y: 12 }}
                                    style={{
                                        pointerEvents: "auto", width: "100%", maxWidth: 680, maxHeight: "85vh",
                                        background: "var(--card-bg)", border: `1px solid ${T.goldBorder}`, borderRadius: 12,
                                        boxShadow: "0 20px 50px rgba(0,0,0,0.8)", display: "flex", flexDirection: "column"
                                    }}
                                >
                                    <div style={{ padding: "18px 24px", borderBottom: borderLine, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                        <div>
                                            <p style={{ fontFamily: T.mono, fontSize: 8, color: T.gold, letterSpacing: "0.18em", textTransform: "uppercase", margin: "0 0 4px" }}>
                                                ZERO-TRUST AUDIT TRAIL
                                            </p>
                                            <h2 style={{ fontSize: 16, fontWeight: 600, color: T.text, margin: 0 }}>
                                                Immutable Access & Decryption Log
                                            </h2>
                                        </div>
                                        <button onClick={() => setShowAuditModal(false)} style={{ background: "transparent", border: "none", color: T.textDim, cursor: "pointer" }}>
                                            <X size={16} />
                                        </button>
                                    </div>

                                    <div style={{ padding: 24, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
                                        {auditLogs.length === 0 ? (
                                            <div style={{ textAlign: "center", padding: "40px 0", fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                                No security events logged in registry yet.
                                            </div>
                                        ) : (
                                            auditLogs.map(log => (
                                                <div
                                                    key={log.id}
                                                    style={{
                                                        padding: "10px 14px", border: borderLine, borderRadius: 12, background: T.surface,
                                                        display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10
                                                    }}
                                                >
                                                    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                                            <span style={{
                                                                fontFamily: T.mono, fontSize: 7, fontWeight: 700,
                                                                textTransform: "uppercase", letterSpacing: "0.1em",
                                                                padding: "2px 5px",
                                                                border: log.action === "upload" ? `1px solid color-mix(in srgb, ${T.up} 31%, transparent)` : log.action === "download" ? `1px solid ${T.goldBorder}` : log.action === "delete" ? "1px solid #EF4444" : borderLine, borderRadius: 8,
                                                                color: log.action === "upload" ? T.up : log.action === "download" ? T.gold : log.action === "delete" ? "#EF4444" : T.textMuted
                                                            }}>
                                                                {log.action}
                                                            </span>
                                                            <span style={{ fontSize: 11, fontWeight: 600, color: T.text }}>
                                                                {log.doc_title || "Vault Item"}
                                                            </span>
                                                        </div>
                                                        {log.details && (
                                                            <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim }}>
                                                                {log.details}
                                                            </span>
                                                        )}
                                                        {log.ip_address && (
                                                            <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>
                                                                IP: {log.ip_address}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, whiteSpace: "nowrap" }}>
                                                        {new Date(log.timestamp).toLocaleString()}
                                                    </span>
                                                </div>
                                            ))
                                        )}
                                    </div>
                                </motion.div>
                            </div>
                        </>
                    )}
                </AnimatePresence>

                {/* ── Modal: Delete Confirmation ──────────────────────────────────── */}
                <AnimatePresence>
                    {deleteConfirmDoc && (
                        <>
                            <motion.div
                                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                                onClick={() => setDeleteConfirmDoc(null)}
                                style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", backdropFilter: "blur(6px)", zIndex: 100 }}
                            />
                            <div style={{ position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 101, pointerEvents: "none" }}>
                                <motion.div
                                    initial={{ opacity: 0, scale: 0.96, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, y: 12 }}
                                    style={{
                                        pointerEvents: "auto", width: "100%", maxWidth: 440,
                                        background: "var(--card-bg)", border: "1px solid #C46A6A50", borderRadius: 14,
                                        boxShadow: "0 20px 50px rgba(0,0,0,0.8)", padding: 24, display: "flex", flexDirection: "column", gap: 14
                                    }}
                                >
                                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                        <AlertTriangle size={18} style={{ color: "#EF4444" }} />
                                        <h3 style={{ fontSize: 14, fontWeight: 600, color: T.text, margin: 0 }}>
                                            Permanently Wipe Document?
                                        </h3>
                                    </div>
                                    <p style={{ fontFamily: T.mono, fontSize: 10, color: T.textMuted, lineHeight: 1.6, margin: 0 }}>
                                        Are you sure you want to delete <span style={{ color: T.text, fontWeight: 600 }}>"{deleteConfirmDoc.title}"</span>? The file on storage will be forensically overwritten and deleted. This action cannot be reversed.
                                    </p>
                                    <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
                                        <button
                                            onClick={() => setDeleteConfirmDoc(null)}
                                            style={{
                                                padding: "7px 16px", background: "transparent", border: borderLine, borderRadius: 12,
                                                color: T.textMuted, fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                                letterSpacing: "0.1em", textTransform: "uppercase", cursor: "pointer"
                                            }}
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            onClick={handleDelete}
                                            style={{
                                                padding: "7px 16px", background: "#EF4444", border: "1px solid #EF4444", borderRadius: 12,
                                                color: "#000", fontFamily: T.mono, fontSize: 9, fontWeight: 700,
                                                letterSpacing: "0.1em", textTransform: "uppercase", cursor: "pointer"
                                            }}
                                        >
                                            Wipe File
                                        </button>
                                    </div>
                                </motion.div>
                            </div>
                        </>
                    )}
                </AnimatePresence>

                {/* ── Toast Feedback Notification ─────────────────────────────────── */}
                {toastMessage && (
                    <div style={{
                        position: "fixed", bottom: 24, right: 24, zIndex: 120,
                        display: "flex", alignItems: "center", gap: 8,
                        padding: "10px 16px",
                        background: "var(--card-bg)",
                        border: toastMessage.type === "error" ? "1px solid #EF4444" : toastMessage.type === "info" ? `1px solid ${T.goldBorder}` : `1px solid color-mix(in srgb, ${T.up} 38%, transparent)`, borderRadius: 12,
                        boxShadow: "0 10px 30px rgba(0,0,0,0.6)",
                        fontFamily: T.mono, fontSize: 10,
                        color: toastMessage.type === "error" ? "#EF4444" : toastMessage.type === "info" ? T.gold : T.up
                    }}>
                        {toastMessage.type === "error" ? <AlertTriangle size={13} /> : <CheckCircle2 size={13} />}
                        <span>{toastMessage.text}</span>
                    </div>
                )}
            </div>

            {/* ── DocSend 2.0 Slide Analytics Drawer ── */}
            <DocSendDrawer
                isOpen={!!selectedDocForDocSend}
                onClose={() => setSelectedDocForDocSend(null)}
                documentId={selectedDocForDocSend?.id || ""}
                documentTitle={selectedDocForDocSend?.title || "Pitch Document"}
            />
        </DashboardLayout>
    );
}
