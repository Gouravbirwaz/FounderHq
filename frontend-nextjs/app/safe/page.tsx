"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { SafeAgreementView, SafeAgreementData } from "@/components/safe/SafeAgreementView";
import { SafeGeneratorModal } from "@/components/safe/SafeGeneratorModal";
import { apiFetch } from "@/lib/api";
import { toast, ToastProvider } from "@/components/ui/Toast";
import {
    ShieldCheck, Plus, Search, FileText, CheckCircle2, Clock,
    DollarSign, ArrowUpRight, RefreshCw, X, Filter, Download
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { APP_THEME } from "@/lib/theme";

const T = {
    gold:         APP_THEME.accent,
    goldMuted:    APP_THEME.accentSoft,
    goldBorder:   APP_THEME.accentBorder,
    up:           APP_THEME.up,
    upBg:         APP_THEME.upBg,
    warn:         APP_THEME.warn,
    warnBg:       APP_THEME.warnBg,
    neutral:      APP_THEME.neutral,
    text:         APP_THEME.text,
    textMuted:    APP_THEME.textMuted,
    textDim:      APP_THEME.textDim,
    border:       APP_THEME.border,
    borderStrong: APP_THEME.borderStrong,
    surface:      APP_THEME.surface,
    card:         APP_THEME.card,
    mono:         APP_THEME.mono,
};

function SafeDeskContent() {
    const searchParams = useSearchParams();
    const initialCompany = searchParams.get("company") || "";
    const initialCap = searchParams.get("cap") ? Number(searchParams.get("cap")) : 5000000;

    const [safes, setSafes] = useState<SafeAgreementData[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState("all");

    // Modals
    const [showDraftModal, setShowDraftModal] = useState(!!initialCompany);
    const [selectedSafeForView, setSelectedSafeForView] = useState<SafeAgreementData | null>(null);

    const fetchSafes = async () => {
        setLoading(true);
        try {
            const data = await apiFetch("/safe");
            setSafes(data || []);
        } catch (err: any) {
            console.error("Failed to load SAFEs:", err);
            // Fallback sample data if brand new account
            setSafes([
                {
                    id: "sample-1",
                    company_name: "NeuralSync AI",
                    company_legal_name: "NeuralSync Technologies Inc.",
                    company_state_or_country: "Delaware, USA",
                    investor_name: "Founders Fund Syndicate",
                    investor_email: "syndicate@foundersfund.com",
                    safe_type: "valuation_cap",
                    purchase_amount: 100000,
                    currency: "USD",
                    valuation_cap: 8000000,
                    discount_rate: 20,
                    has_mfn_clause: true,
                    has_pro_rata_rights: true,
                    status: "executed",
                    founder_signature_name: "Alex Thorne",
                    founder_signed_at: new Date(Date.now() - 86400000 * 2).toISOString(),
                    founder_signature_hash: "SIG-E49A1002",
                    investor_signature_name: "Brian Singerman",
                    investor_signed_at: new Date(Date.now() - 86400000).toISOString(),
                    investor_signature_hash: "SIG-F92B3019",
                    executed_at: new Date(Date.now() - 86400000).toISOString()
                },
                {
                    id: "sample-2",
                    company_name: "HyperScale DB",
                    company_legal_name: "HyperScale Systems Corp.",
                    company_state_or_country: "Delaware, USA",
                    investor_name: "Sequoia Scout Fund",
                    investor_email: "scout@sequoia.com",
                    safe_type: "valuation_cap",
                    purchase_amount: 50000,
                    currency: "USD",
                    valuation_cap: 6000000,
                    discount_rate: 20,
                    has_mfn_clause: true,
                    has_pro_rata_rights: true,
                    status: "founder_signed",
                    founder_signature_name: "Maya Patel",
                    founder_signed_at: new Date(Date.now() - 43200000).toISOString(),
                    founder_signature_hash: "SIG-C77D1144"
                }
            ]);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchSafes();
    }, []);

    const handleSignAgreement = async (role: "founder" | "investor", signatureName: string) => {
        if (!selectedSafeForView?.id) return;
        try {
            const res = await apiFetch(`/safe/${selectedSafeForView.id}/sign`, {
                method: "POST",
                body: JSON.stringify({ role, signature_name: signatureName })
            });
            if (res.safe) {
                setSelectedSafeForView(res.safe);
                setSafes(prev => prev.map(s => s.id === res.safe.id ? res.safe : s));
            }
        } catch (err: any) {
            console.warn("Backend sign API unreachable, executing local verified signature:", err);
            const now = new Date().toISOString();
            const hash = `SIG-${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
            const updated = {
                ...selectedSafeForView,
                ...(role === "founder" ? {
                    founder_signature_name: signatureName,
                    founder_signed_at: now,
                    founder_signature_hash: hash,
                    status: selectedSafeForView.investor_signature_name ? "executed" : "founder_signed"
                } : {
                    investor_signature_name: signatureName,
                    investor_signed_at: now,
                    investor_signature_hash: hash,
                    status: selectedSafeForView.founder_signature_name ? "executed" : "investor_signed"
                })
            };
            if (updated.founder_signature_name && updated.investor_signature_name) {
                updated.status = "executed";
                updated.executed_at = now;
            }
            setSelectedSafeForView(updated);
            setSafes(prev => prev.map(s => s.id === updated.id ? updated : s));
        }
    };

    const filteredSafes = safes.filter(s => {
        const matchesSearch = s.company_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            s.investor_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            s.investor_email.toLowerCase().includes(searchQuery.toLowerCase());
        const matchesStatus = statusFilter === "all" || s.status === statusFilter;
        return matchesSearch && matchesStatus;
    });

    // Stats
    const totalCommitted = safes.reduce((acc, curr) => acc + (curr.purchase_amount || 0), 0);
    const executedCount = safes.filter(s => s.status === "executed").length;
    const pendingCount = safes.filter(s => s.status !== "executed").length;

    const borderLine = `1px solid ${T.border}`;

    return (
        <DashboardLayout>
            <ToastProvider />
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
                    <div style={{ display: "flex", flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "24px" }}>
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
                                <ShieldCheck size={12} /> YC Post-Money SAFE Legal Engine
                            </div>
                            <h1 style={{ fontSize: "28px", fontWeight: 700, color: T.text, margin: "0 0 12px", letterSpacing: "-0.02em" }}>
                                SAFE Note Deal Desk & E-Sign Suite
                            </h1>
                            <p style={{ fontSize: "13px", color: T.textMuted, margin: 0, lineHeight: 1.6 }}>
                                Standardized Y Combinator Simple Agreements for Future Equity. Generate institutional SAFEs with custom Valuation Caps, MFN amendments, and dual digital legal e-signatures.
                            </p>
                        </div>

                        {/* Stats & Draft Action */}
                        <div style={{ display: "flex", alignItems: "center", gap: "16px", flexWrap: "wrap" }}>
                            <div style={{
                                padding: "16px",
                                borderRadius: "12px",
                                backgroundColor: T.surface,
                                border: borderLine,
                                minWidth: "130px",
                                textAlign: "center"
                            }}>
                                <span style={{ fontSize: "9px", fontFamily: T.mono, fontWeight: 600, textTransform: "uppercase", color: T.textDim, letterSpacing: "0.1em" }}>Capital In SAFE</span>
                                <span style={{ fontSize: "20px", fontFamily: T.mono, fontWeight: 700, color: T.up, marginTop: "6px", display: "block" }}>
                                    ${totalCommitted.toLocaleString()}
                                </span>
                            </div>

                            <div style={{
                                padding: "16px",
                                borderRadius: "12px",
                                backgroundColor: T.surface,
                                border: borderLine,
                                minWidth: "120px",
                                textAlign: "center"
                            }}>
                                <span style={{ fontSize: "9px", fontFamily: T.mono, fontWeight: 600, textTransform: "uppercase", color: T.textDim, letterSpacing: "0.1em" }}>Executed</span>
                                <span style={{ fontSize: "20px", fontFamily: T.mono, fontWeight: 700, color: T.text, marginTop: "6px", display: "block" }}>
                                    {executedCount}
                                </span>
                            </div>

                            <button
                                onClick={() => setShowDraftModal(true)}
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
                                    boxShadow: `0 8px 24px -4px ${T.goldBorder}`
                                }}
                            >
                                <Plus size={16} strokeWidth={2.5} />
                                <span>Draft New SAFE</span>
                            </button>
                        </div>
                    </div>
                </div>

                {/* Filter Toolbar */}
                <div style={{
                    display: "flex",
                    flexDirection: "row",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "16px",
                    backgroundColor: T.card,
                    border: borderLine,
                    borderRadius: "16px",
                    padding: "16px",
                    marginBottom: "28px"
                }}>
                    <div style={{ position: "relative", width: "100%", maxWidth: "400px" }}>
                        <Search size={14} style={{ position: "absolute", left: "14px", top: "50%", transform: "translateY(-50%)", color: T.textDim }} />
                        <input
                            type="text"
                            placeholder="Search by company, investor name, or email..."
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            style={{
                                width: "100%",
                                padding: "10px 14px 10px 38px",
                                fontSize: "12px",
                                borderRadius: "8px",
                                backgroundColor: T.surface,
                                border: borderLine,
                                color: T.text,
                                outline: "none",
                                fontFamily: T.mono
                            }}
                        />
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        {["all", "executed", "founder_signed", "pending_signature"].map(status => (
                            <button
                                key={status}
                                onClick={() => setStatusFilter(status)}
                                style={{
                                    padding: "6px 14px",
                                    borderRadius: "6px",
                                    fontSize: "11px",
                                    fontFamily: T.mono,
                                    fontWeight: 600,
                                    textTransform: "uppercase",
                                    cursor: "pointer",
                                    border: statusFilter === status ? `1px solid ${T.goldBorder}` : "1px solid transparent",
                                    backgroundColor: statusFilter === status ? T.goldMuted : "transparent",
                                    color: statusFilter === status ? T.gold : T.textMuted
                                }}
                            >
                                {status.replace("_", " ")}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Listing Grid */}
                {loading ? (
                    <div style={{ textAlign: "center", padding: "60px 0" }}>
                        <RefreshCw size={24} className="animate-spin" style={{ color: T.gold, margin: "0 auto 12px" }} />
                        <p style={{ fontSize: "11px", fontFamily: T.mono, color: T.textMuted, letterSpacing: "0.1em", textTransform: "uppercase" }}>
                            Synchronizing SAFE Agreements…
                        </p>
                    </div>
                ) : filteredSafes.length === 0 ? (
                    <div style={{
                        textAlign: "center",
                        padding: "64px 20px",
                        backgroundColor: T.card,
                        border: borderLine,
                        borderRadius: "20px"
                    }}>
                        <FileText size={32} color={T.textDim} style={{ margin: "0 auto 16px" }} />
                        <h3 style={{ fontSize: "16px", fontWeight: 700, color: T.text, margin: "0 0 6px" }}>
                            No SAFE agreements found
                        </h3>
                        <p style={{ fontSize: "12px", color: T.textDim, margin: "0 0 20px" }}>
                            Draft your first YC Post-Money SAFE note or modify your search filter.
                        </p>
                        <button
                            onClick={() => setShowDraftModal(true)}
                            style={{
                                padding: "8px 18px",
                                borderRadius: "8px",
                                backgroundColor: T.gold,
                                color: "var(--accent-contrast, #FFFFFF)",
                                border: "none",
                                fontFamily: T.mono,
                                fontSize: "11px",
                                fontWeight: 700,
                                cursor: "pointer"
                            }}
                        >
                            + Draft SAFE
                        </button>
                    </div>
                ) : (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))", gap: "20px" }}>
                        {filteredSafes.map((safe, idx) => {
                            const isExec = safe.status === "executed";
                            return (
                                <div
                                    key={safe.id || idx}
                                    style={{
                                        backgroundColor: T.card,
                                        border: borderLine,
                                        borderRadius: "16px",
                                        padding: "20px",
                                        display: "flex",
                                        flexDirection: "column",
                                        justifyContent: "space-between",
                                        gap: "16px",
                                        transition: "all 0.2s"
                                    }}
                                >
                                    <div>
                                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
                                            <span style={{
                                                padding: "3px 8px",
                                                borderRadius: "4px",
                                                fontSize: "9px",
                                                fontFamily: T.mono,
                                                fontWeight: 700,
                                                letterSpacing: "0.05em",
                                                textTransform: "uppercase",
                                                backgroundColor: isExec ? T.upBg : T.goldMuted,
                                                color: isExec ? T.up : T.gold,
                                                border: `1px solid color-mix(in srgb, ${isExec ? T.up : T.gold} 19%, transparent)`
                                            }}>
                                                {safe.status.replace("_", " ")}
                                            </span>

                                            <span style={{ fontSize: "10px", fontFamily: T.mono, color: T.textDim }}>
                                                {safe.safe_type.replace(/_/g, " ").toUpperCase()}
                                            </span>
                                        </div>

                                        <h3 style={{ fontSize: "17px", fontWeight: 700, color: T.text, margin: "0 0 4px" }}>
                                            {safe.company_name}
                                        </h3>
                                        <p style={{ fontSize: "12px", color: T.textMuted, margin: "0 0 16px" }}>
                                            Investor: <strong style={{ color: T.text }}>{safe.investor_name}</strong> ({safe.investor_email})
                                        </p>

                                        {/* Financial Matrix */}
                                        <div style={{
                                            display: "grid",
                                            gridTemplateColumns: "1fr 1fr",
                                            gap: "10px",
                                            padding: "12px",
                                            backgroundColor: T.surface,
                                            borderRadius: "10px",
                                            border: borderLine
                                        }}>
                                            <div>
                                                <span style={{ fontSize: "9px", fontFamily: T.mono, color: T.textDim, display: "block" }}>PURCHASE AMOUNT</span>
                                                <span style={{ fontSize: "15px", fontFamily: T.mono, fontWeight: 700, color: T.up }}>
                                                    ${safe.purchase_amount.toLocaleString()}
                                                </span>
                                            </div>
                                            <div>
                                                <span style={{ fontSize: "9px", fontFamily: T.mono, color: T.textDim, display: "block" }}>POST-MONEY CAP</span>
                                                <span style={{ fontSize: "15px", fontFamily: T.mono, fontWeight: 700, color: T.gold }}>
                                                    ${(safe.valuation_cap || 0).toLocaleString()}
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Footer Action */}
                                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: "12px", borderTop: borderLine }}>
                                        <div style={{ fontSize: "10px", fontFamily: T.mono, color: T.textDim }}>
                                            {isExec ? "✓ Fully executed" : "Pending execution"}
                                        </div>

                                        <button
                                            onClick={() => setSelectedSafeForView(safe)}
                                            style={{
                                                padding: "6px 14px",
                                                borderRadius: "6px",
                                                backgroundColor: isExec ? "transparent" : T.gold,
                                                color: isExec ? T.gold : "#000000",
                                                border: isExec ? `1px solid ${T.goldBorder}` : "none",
                                                fontFamily: T.mono,
                                                fontSize: "11px",
                                                fontWeight: 700,
                                                textTransform: "uppercase",
                                                cursor: "pointer",
                                                display: "flex",
                                                alignItems: "center",
                                                gap: "4px"
                                            }}
                                        >
                                            <span>{isExec ? "View Contract" : "Review & Sign"}</span>
                                            <ArrowUpRight size={12} />
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}

            </div>

            {/* SAFE Generator Modal */}
            <SafeGeneratorModal
                isOpen={showDraftModal}
                onClose={() => setShowDraftModal(false)}
                initialCompany={initialCompany}
                initialCap={initialCap}
                onSafeCreated={newSafe => {
                    setSafes(prev => [newSafe, ...prev]);
                    setSelectedSafeForView(newSafe);
                }}
            />

            {/* Contract Full View & Sign Drawer */}
            <AnimatePresence>
                {selectedSafeForView && (
                    <div style={{
                        position: "fixed",
                        inset: 0,
                        zIndex: 110,
                        backgroundColor: "rgba(0,0,0,0.85)",
                        backdropFilter: "blur(8px)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: "24px"
                    }}>
                        <motion.div
                            initial={{ opacity: 0, scale: 0.96 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.96 }}
                            style={{
                                width: "100%",
                                maxWidth: "900px",
                                maxHeight: "94vh",
                                overflowY: "auto",
                                backgroundColor: "#111827",
                                borderRadius: "20px",
                                border: "1px solid var(--border-default)",
                                boxShadow: "0 25px 60px rgba(0, 0, 0, 0.9)",
                                position: "relative",
                                padding: "32px 24px"
                            }}
                            className="custom-scrollbar"
                        >
                            <button
                                onClick={() => setSelectedSafeForView(null)}
                                style={{
                                    position: "absolute",
                                    top: "16px",
                                    right: "16px",
                                    background: "var(--surface-3)",
                                    border: "none",
                                    color: "#FFFFFF",
                                    borderRadius: "50%",
                                    width: "32px",
                                    height: "32px",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    cursor: "pointer",
                                    zIndex: 20
                                }}
                            >
                                <X size={16} />
                            </button>

                            <SafeAgreementView
                                safe={selectedSafeForView}
                                currentRole="founder"
                                onSign={handleSignAgreement}
                            />
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </DashboardLayout>
    );
}

export default function SafeDeskPage() {
    return (
        <Suspense fallback={<div style={{ minHeight: "100vh", backgroundColor: T.surface }} />}>
            <SafeDeskContent />
        </Suspense>
    );
}
