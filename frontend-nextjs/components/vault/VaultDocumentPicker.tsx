"use client";

import React, { useId, useRef, useState } from "react";
import { CheckCircle2, FolderOpen, Loader2, Search, ShieldCheck, Upload } from "lucide-react";
import { API_URL, apiFetch } from "@/lib/api";

export interface VaultDocSummary {
    id: string;
    title: string;
    filename: string;
    file_type?: string;
    mime_type?: string;
    file_size?: number;
    category?: string;
    sha256_hash?: string | null;
    is_secret_note?: boolean;
}

interface VaultDocumentPickerProps {
    label: string;
    category?: string;
    selectedDoc?: VaultDocSummary | null;
    selectedDocId?: string | null;
    selectedFilename?: string | null;
    onSelect: (doc: VaultDocSummary) => void;
    accept?: string;
    hint?: string;
    required?: boolean;
    disabled?: boolean;
}

function formatSize(bytes?: number): string {
    if (!bytes) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function VaultDocumentPicker({
    label,
    category = "legal",
    selectedDoc,
    selectedDocId,
    selectedFilename,
    onSelect,
    accept = ".pdf,.png,.jpg,.jpeg,.docx,.xlsx,.pptx",
    hint,
    required = false,
    disabled = false,
}: VaultDocumentPickerProps) {
    const inputId = useId();
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const [uploading, setUploading] = useState(false);
    const [pickerOpen, setPickerOpen] = useState(false);
    const [loadingVault, setLoadingVault] = useState(false);
    const [vaultDocs, setVaultDocs] = useState<VaultDocSummary[]>([]);
    const [searchQuery, setSearchQuery] = useState("");
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const activeName = selectedDoc?.filename || selectedDoc?.title || selectedFilename;
    const activeId = selectedDoc?.id || selectedDocId;

    const loadVaultDocs = async () => {
        setLoadingVault(true);
        setErrorMsg(null);
        try {
            const list = await apiFetch("/vault/documents?sort_by=date_desc", { bypassCache: true });
            const filesOnly = Array.isArray(list)
                ? list.filter((d: VaultDocSummary) => !d.is_secret_note)
                : [];
            setVaultDocs(filesOnly);
        } catch (err: any) {
            setErrorMsg(err?.message || "Failed to load Secure Vault files.");
        } finally {
            setLoadingVault(false);
        }
    };

    const handleTogglePicker = async () => {
        if (disabled) return;
        const nextOpen = !pickerOpen;
        setPickerOpen(nextOpen);
        if (nextOpen) {
            await loadVaultDocs();
        }
    };

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setUploading(true);
        setErrorMsg(null);
        try {
            const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") : null;
            const formData = new FormData();
            formData.append("file", file);
            formData.append("title", `${label} - ${file.name}`);
            formData.append("category", category);
            formData.append("tags", `vault-first,${category}`);

            const res = await fetch(`${API_URL}/vault/documents/upload`, {
                method: "POST",
                headers: token ? { Authorization: `Bearer ${token}` } : {},
                body: formData,
            });
            if (!res.ok) {
                const payload = await res.json().catch(() => ({ detail: "Secure Vault upload failed." }));
                throw new Error(payload.detail || res.statusText);
            }
            const uploaded: VaultDocSummary = await res.json();
            onSelect(uploaded);
            setPickerOpen(false);
        } catch (err: any) {
            setErrorMsg(err?.message || "Failed to store file in Secure Vault.");
        } finally {
            setUploading(false);
            if (fileInputRef.current) {
                fileInputRef.current.value = "";
            }
        }
    };

    const filteredDocs = vaultDocs.filter((doc) => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return true;
        return (
            (doc.title || "").toLowerCase().includes(q) ||
            (doc.filename || "").toLowerCase().includes(q) ||
            (doc.category || "").toLowerCase().includes(q)
        );
    });

    return (
        <div
            style={{
                border: `1px solid ${activeId ? "rgba(16, 185, 129, 0.35)" : "var(--border-default, rgba(255,255,255,0.12))"}`, borderRadius: 12,
                backgroundColor: "var(--surface-1, #0C0C0E)",
                padding: 14,
            }}
        >
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
                <div style={{ minWidth: 0, flex: "1 1 200px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span
                            style={{
                                fontFamily: "'Outfit', sans-serif",
                                fontSize: 13,
                                fontWeight: 600,
                                color: "var(--text-primary, #FFFFFF)",
                            }}
                        >
                            {label}
                        </span>
                        {required && (
                            <span
                                style={{
                                    fontFamily: "'DM Mono', monospace",
                                    fontSize: 9,
                                    fontWeight: 700,
                                    letterSpacing: "0.1em",
                                    textTransform: "uppercase",
                                    padding: "2px 6px",
                                    backgroundColor: "var(--accent-soft)",
                                    border: "1px solid var(--accent-border)", borderRadius: 8,
                                    color: "var(--text-secondary, #A1A1AA)",
                                }}
                            >
                                Required
                            </span>
                        )}
                    </div>
                    {hint && (
                        <p
                            style={{
                                margin: "4px 0 0",
                                fontSize: 11,
                                color: "var(--text-tertiary, #71717a)",
                                lineHeight: 1.45,
                            }}
                        >
                            {hint}
                        </p>
                    )}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <input
                        id={inputId}
                        ref={fileInputRef}
                        type="file"
                        accept={accept}
                        style={{ display: "none" }}
                        disabled={disabled || uploading}
                        onChange={handleFileUpload}
                    />
                    <button
                        type="button"
                        disabled={disabled || uploading}
                        onClick={() => fileInputRef.current?.click()}
                        style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "6px 10px",
                            backgroundColor: "var(--accent-violet, #FFFFFF)",
                            border: "1px solid var(--accent-violet, #FFFFFF)", borderRadius: 12,
                            color: "var(--accent-contrast, #FFFFFF)",
                            fontFamily: "'DM Mono', monospace",
                            fontSize: 10,
                            fontWeight: 700,
                            letterSpacing: "0.06em",
                            textTransform: "uppercase",
                            cursor: disabled || uploading ? "not-allowed" : "pointer",
                            opacity: disabled || uploading ? 0.5 : 1,
                        }}
                    >
                        {uploading ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
                        {uploading ? "Encrypting..." : "Upload"}
                    </button>

                    <button
                        type="button"
                        disabled={disabled || uploading}
                        onClick={handleTogglePicker}
                        style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "6px 10px",
                            backgroundColor: "var(--card-bg, #0C0C0E)",
                            border: "1px solid var(--border-default, rgba(255,255,255,0.14))", borderRadius: 12,
                            color: "var(--text-primary, #FFFFFF)",
                            fontFamily: "'DM Mono', monospace",
                            fontSize: 10,
                            fontWeight: 600,
                            letterSpacing: "0.06em",
                            textTransform: "uppercase",
                            cursor: disabled || uploading ? "not-allowed" : "pointer",
                            opacity: disabled || uploading ? 0.5 : 1,
                        }}
                    >
                        <FolderOpen size={12} />
                        {pickerOpen ? "Close" : "From Vault"}
                    </button>
                </div>
            </div>

            {(activeName || activeId) && (
                <div
                    style={{
                        marginTop: 10,
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        padding: "7px 10px",
                        backgroundColor: "rgba(16, 185, 129, 0.1)",
                        border: "1px solid rgba(16, 185, 129, 0.3)", borderRadius: 12,
                        fontSize: 11,
                    }}
                >
                    <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, color: "#4CAF82" }}>
                        <CheckCircle2 size={13} style={{ flexShrink: 0 }} />
                        <span style={{ color: "var(--text-primary, #FFFFFF)", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {activeName || "Linked Vault File"}
                        </span>
                    </div>
                    <span
                        style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            fontFamily: "'DM Mono', monospace",
                            fontSize: 9,
                            textTransform: "uppercase",
                            letterSpacing: "0.08em",
                            color: "#4CAF82",
                        }}
                    >
                        <ShieldCheck size={11} />
                        Vault {activeId ? `#${String(activeId).slice(-6)}` : "Verified"}
                    </span>
                </div>
            )}

            {errorMsg && (
                <div
                    style={{
                        marginTop: 8,
                        padding: "6px 10px",
                        backgroundColor: "rgba(244, 63, 94, 0.1)",
                        border: "1px solid rgba(244, 63, 94, 0.35)", borderRadius: 12,
                        color: "#F43F5E",
                        fontSize: 11,
                    }}
                >
                    {errorMsg}
                </div>
            )}

            {pickerOpen && (
                <div
                    style={{
                        marginTop: 10,
                        padding: 10,
                        backgroundColor: "var(--card-bg, #0C0C0E)",
                        border: "1px solid var(--border-default, rgba(255,255,255,0.12))", borderRadius: 12,
                    }}
                >
                    <div
                        style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            padding: "6px 10px",
                            marginBottom: 8,
                            backgroundColor: "var(--surface-1, #0C0C0E)",
                            border: "1px solid var(--border-default, rgba(255,255,255,0.1))", borderRadius: 12,
                        }}
                    >
                        <Search size={13} style={{ color: "var(--text-tertiary, #71717a)" }} />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Filter encrypted Vault files..."
                            style={{
                                width: "100%",
                                background: "transparent",
                                border: "none",
                                outline: "none",
                                fontSize: 12,
                                color: "var(--text-primary, #FFFFFF)",
                            }}
                        />
                    </div>

                    {loadingVault ? (
                        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 4px", fontSize: 12, color: "var(--text-secondary, #A1A1AA)" }}>
                            <Loader2 size={14} className="animate-spin" />
                            Loading Secure Vault directory...
                        </div>
                    ) : filteredDocs.length === 0 ? (
                        <p style={{ margin: "6px 2px", fontSize: 12, color: "var(--text-tertiary, #71717a)" }}>
                            No encrypted files found in your Secure Vault yet. Use &quot;Upload&quot; above.
                        </p>
                    ) : (
                        <div style={{ maxHeight: 180, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
                            {filteredDocs.map((doc) => {
                                const isSelected = activeId === doc.id;
                                return (
                                    <button
                                        key={doc.id}
                                        type="button"
                                        onClick={() => {
                                            onSelect(doc);
                                            setPickerOpen(false);
                                        }}
                                        style={{
                                            display: "flex",
                                            width: "100%",
                                            alignItems: "center",
                                            justifyContent: "space-between",
                                            gap: 10,
                                            padding: "7px 10px",
                                            textAlign: "left",
                                            cursor: "pointer",
                                            backgroundColor: isSelected ? "var(--accent-soft)" : "var(--surface-1, #0C0C0E)",
                                            border: `1px solid ${isSelected ? "var(--accent-violet, #FFFFFF)" : "var(--border-subtle, rgba(255,255,255,0.08))"}`, borderRadius: 12,
                                        }}
                                    >
                                        <div style={{ minWidth: 0 }}>
                                            <div style={{ fontSize: 12, fontWeight: 500, color: "var(--text-primary, #FFFFFF)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                                {doc.title || doc.filename}
                                            </div>
                                            <div style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: "var(--text-tertiary, #71717a)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                                {doc.filename}
                                            </div>
                                        </div>
                                        <div style={{ flexShrink: 0, textAlign: "right", fontFamily: "'DM Mono', monospace", fontSize: 10, textTransform: "uppercase", color: "var(--text-secondary, #A1A1AA)" }}>
                                            <div>{doc.category || "doc"}</div>
                                            <div style={{ color: "var(--text-tertiary, #71717a)" }}>{formatSize(doc.file_size)}</div>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
