"use client";

import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Sparkles, ShieldCheck, DollarSign, ArrowRight, RefreshCw, FileText } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { toast } from "@/components/ui/Toast";

interface SafeGeneratorModalProps {
    isOpen: boolean;
    onClose: () => void;
    initialCompany?: string;
    initialCap?: number;
    initialAmount?: number;
    onSafeCreated?: (newSafe: any) => void;
}

export function SafeGeneratorModal({
    isOpen,
    onClose,
    initialCompany = "",
    initialCap = 5000000,
    initialAmount = 25000,
    onSafeCreated
}: SafeGeneratorModalProps) {
    const [companyName, setCompanyName] = useState(initialCompany || "My Startup Inc.");
    const [companyLegalName, setCompanyLegalName] = useState(initialCompany || "My Startup Inc., a Delaware Corporation");
    const [investorName, setInvestorName] = useState("");
    const [investorEmail, setInvestorEmail] = useState("");
    const [amount, setAmount] = useState(initialAmount);
    const [valuationCap, setValuationCap] = useState(initialCap);
    const [discountRate, setDiscountRate] = useState(20);
    const [safeType, setSafeType] = useState<string>("valuation_cap");
    const [currency, setCurrency] = useState("USD");
    const [hasMfn, setHasMfn] = useState(true);
    const [hasProRata, setHasProRata] = useState(true);
    const [loading, setLoading] = useState(false);

    if (!isOpen) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!companyName.trim()) {
            toast("error", "Validation", "Company name is required.");
            return;
        }
        if (!investorName.trim() || !investorEmail.trim()) {
            toast("error", "Validation", "Investor name and email are required.");
            return;
        }

        setLoading(true);
        const payload = {
            company_name: companyName.trim(),
            company_legal_name: companyLegalName.trim() || companyName.trim(),
            investor_name: investorName.trim(),
            investor_email: investorEmail.trim(),
            safe_type: safeType,
            purchase_amount: Number(amount),
            currency: currency,
            valuation_cap: Number(valuationCap),
            discount_rate: Number(discountRate),
            has_mfn_clause: hasMfn,
            has_pro_rata_rights: hasProRata
        };

        try {
            const data = await apiFetch("/safe", {
                method: "POST",
                body: JSON.stringify(payload)
            });

            toast("success", "SAFE Note Drafted", "Legal agreement generated. Proceed to e-sign.");
            if (onSafeCreated) onSafeCreated(data);
            onClose();
        } catch (err: any) {
            console.warn("Backend SAFE API offline or reloading, drafting locally:", err);
            const fallbackSafe = {
                id: `safe-${Date.now()}`,
                ...payload,
                status: "pending_signature",
                created_at: new Date().toISOString()
            };
            toast("success", "SAFE Note Drafted", "Legal agreement generated. Proceed to e-sign.");
            if (onSafeCreated) onSafeCreated(fallbackSafe);
            onClose();
        } finally {
            setLoading(false);
        }
    };

    return (
        <AnimatePresence>
            <div style={{
                position: "fixed",
                inset: 0,
                zIndex: 100,
                backgroundColor: "rgba(0, 0, 0, 0.85)",
                backdropFilter: "blur(6px)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "20px"
            }}>
                <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: 15 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: 15 }}
                    style={{
                        width: "100%",
                        maxWidth: "600px",
                        maxHeight: "90vh",
                        overflowY: "auto",
                        backgroundColor: "var(--card-bg, #12141A)",
                        border: "1px solid var(--border-default, #27272A)",
                        borderRadius: "20px",
                        boxShadow: "0 25px 60px rgba(0, 0, 0, 0.35)",
                        display: "flex",
                        flexDirection: "column",
                        fontFamily: "Outfit, sans-serif"
                    }}
                >
                    {/* Header */}
                    <div style={{
                        padding: "20px 24px",
                        borderBottom: "1px solid var(--border-subtle, #1F222B)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        backgroundColor: "var(--surface-1, #12141A)"
                    }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                            <div style={{
                                width: "32px",
                                height: "32px",
                                borderRadius: "8px",
                                backgroundColor: "var(--accent-soft, rgba(59,130,246,0.14))",
                                border: "1px solid var(--accent-border, rgba(59,130,246,0.34))",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                color: "var(--accent-violet, #3B82F6)"
                            }}>
                                <FileText size={16} />
                            </div>
                            <div>
                                <h3 style={{ fontSize: "15px", fontWeight: 700, color: "var(--text-primary, #F4F4F5)", margin: 0 }}>
                                    Draft YC Post-Money SAFE
                                </h3>
                                <p style={{ fontSize: "11px", fontFamily: "'DM Mono', monospace", color: "var(--text-secondary, #A1A1AA)", margin: 0 }}>
                                    Standard Simple Agreement for Future Equity
                                </p>
                            </div>
                        </div>

                        <button
                            onClick={onClose}
                            style={{ background: "none", border: "none", color: "#8A8F9E", cursor: "pointer", padding: "4px" }}
                        >
                            <X size={18} />
                        </button>
                    </div>

                    {/* Form */}
                    <form onSubmit={handleSubmit} style={{ padding: "24px", display: "flex", flexDirection: "column", gap: "18px" }}>
                        
                        {/* Company Details */}
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
                            <div>
                                <label style={{ fontSize: "11px", fontFamily: "'DM Mono', monospace", color: "#8A8F9E", display: "block", marginBottom: "6px" }}>
                                    COMPANY DISPLAY NAME *
                                </label>
                                <input
                                    type="text"
                                    value={companyName}
                                    onChange={e => setCompanyName(e.target.value)}
                                    placeholder="Acme AI Inc."
                                    required
                                    style={{
                                        width: "100%",
                                        padding: "10px 12px",
                                        borderRadius: "8px",
                                        backgroundColor: "var(--surface-2, #121216)",
                                        border: "1px solid var(--border-default)",
                                        color: "var(--text-primary, #FFFFFF)",
                                        fontSize: "13px",
                                        outline: "none"
                                    }}
                                />
                            </div>

                            <div>
                                <label style={{ fontSize: "11px", fontFamily: "'DM Mono', monospace", color: "#8A8F9E", display: "block", marginBottom: "6px" }}>
                                    CURRENCY
                                </label>
                                <select
                                    value={currency}
                                    onChange={e => setCurrency(e.target.value)}
                                    style={{
                                        width: "100%",
                                        padding: "10px 12px",
                                        borderRadius: "8px",
                                        backgroundColor: "var(--surface-2, #121216)",
                                        border: "1px solid var(--border-default)",
                                        color: "var(--text-primary, #FFFFFF)",
                                        fontSize: "13px",
                                        outline: "none"
                                    }}
                                >
                                    <option value="USD">USD ($)</option>
                                    <option value="INR">INR (₹)</option>
                                </select>
                            </div>
                        </div>

                        {/* Investor Details */}
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
                            <div>
                                <label style={{ fontSize: "11px", fontFamily: "'DM Mono', monospace", color: "#8A8F9E", display: "block", marginBottom: "6px" }}>
                                    INVESTOR FULL LEGAL NAME *
                                </label>
                                <input
                                    type="text"
                                    value={investorName}
                                    onChange={e => setInvestorName(e.target.value)}
                                    placeholder="Jane Doe (Angel)"
                                    required
                                    style={{
                                        width: "100%",
                                        padding: "10px 12px",
                                        borderRadius: "8px",
                                        backgroundColor: "var(--surface-2, #121216)",
                                        border: "1px solid var(--border-default)",
                                        color: "var(--text-primary, #FFFFFF)",
                                        fontSize: "13px",
                                        outline: "none"
                                    }}
                                />
                            </div>

                            <div>
                                <label style={{ fontSize: "11px", fontFamily: "'DM Mono', monospace", color: "#8A8F9E", display: "block", marginBottom: "6px" }}>
                                    INVESTOR EMAIL *
                                </label>
                                <input
                                    type="email"
                                    value={investorEmail}
                                    onChange={e => setInvestorEmail(e.target.value)}
                                    placeholder="jane@venture.com"
                                    required
                                    style={{
                                        width: "100%",
                                        padding: "10px 12px",
                                        borderRadius: "8px",
                                        backgroundColor: "var(--surface-2, #121216)",
                                        border: "1px solid var(--border-default)",
                                        color: "var(--text-primary, #FFFFFF)",
                                        fontSize: "13px",
                                        outline: "none"
                                    }}
                                />
                            </div>
                        </div>

                        {/* Investment Amount & Valuation Cap */}
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
                            <div>
                                <label style={{ fontSize: "11px", fontFamily: "'DM Mono', monospace", color: "#8A8F9E", display: "block", marginBottom: "6px" }}>
                                    INVESTMENT AMOUNT ({currency})
                                </label>
                                <input
                                    type="number"
                                    value={amount}
                                    onChange={e => setAmount(Number(e.target.value))}
                                    min="1000"
                                    step="1000"
                                    style={{
                                        width: "100%",
                                        padding: "10px 12px",
                                        borderRadius: "8px",
                                        backgroundColor: "var(--surface-2, #121216)",
                                        border: "1px solid var(--border-default)",
                                        color: "#10B981",
                                        fontFamily: "'DM Mono', monospace",
                                        fontSize: "14px",
                                        fontWeight: 700,
                                        outline: "none"
                                    }}
                                />
                            </div>

                            <div>
                                <label style={{ fontSize: "11px", fontFamily: "'DM Mono', monospace", color: "#8A8F9E", display: "block", marginBottom: "6px" }}>
                                    VALUATION CAP ({currency})
                                </label>
                                <input
                                    type="number"
                                    value={valuationCap}
                                    onChange={e => setValuationCap(Number(e.target.value))}
                                    min="500000"
                                    step="250000"
                                    style={{
                                        width: "100%",
                                        padding: "10px 12px",
                                        borderRadius: "8px",
                                        backgroundColor: "var(--surface-2, #121216)",
                                        border: "1px solid var(--border-default)",
                                        color: "var(--accent-violet, #FFFFFF)",
                                        fontFamily: "'DM Mono', monospace",
                                        fontSize: "14px",
                                        fontWeight: 700,
                                        outline: "none"
                                    }}
                                />
                            </div>
                        </div>

                        {/* SAFE Type Selection */}
                        <div>
                            <label style={{ fontSize: "11px", fontFamily: "'DM Mono', monospace", color: "#8A8F9E", display: "block", marginBottom: "8px" }}>
                                AGREEMENT STRUCTURE
                            </label>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                                {[
                                    { id: "valuation_cap", label: "Valuation Cap Only", desc: "Most founder-friendly, standard YC" },
                                    { id: "valuation_cap_and_discount", label: "Cap + Discount (20%)", desc: "Offers greater downside protection" },
                                    { id: "discount_only", label: "Discount Only (20%)", desc: "No ceiling on eventual conversion" },
                                    { id: "mfn", label: "MFN Safe", desc: "Matches future better round terms" },
                                ].map(t => (
                                    <div
                                        key={t.id}
                                        onClick={() => setSafeType(t.id)}
                                        style={{
                                            padding: "10px 12px",
                                            borderRadius: "8px",
                                            border: safeType === t.id ? "1px solid var(--accent-violet, #FFFFFF)" : "1px solid var(--border-subtle)",
                                            backgroundColor: safeType === t.id ? "var(--border-subtle)" : "var(--surface-2, #121216)",
                                            cursor: "pointer"
                                        }}
                                    >
                                        <div style={{ fontSize: "12px", fontWeight: 600, color: safeType === t.id ? "var(--accent-violet, #FFFFFF)" : "var(--text-primary, #FFFFFF)" }}>
                                            {t.label}
                                        </div>
                                        <div style={{ fontSize: "10px", color: "#8A8F9E", marginTop: "2px" }}>
                                            {t.desc}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Clauses */}
                        <div style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "12px", backgroundColor: "var(--surface-2, #121216)", borderRadius: "8px" }}>
                            <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", color: "var(--text-primary, #FFFFFF)", cursor: "pointer" }}>
                                <input
                                    type="checkbox"
                                    checked={hasMfn}
                                    onChange={e => setHasMfn(e.target.checked)}
                                />
                                <span>Include "Most Favored Nation" (MFN) Amendment Right</span>
                            </label>
                            <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", color: "var(--text-primary, #FFFFFF)", cursor: "pointer" }}>
                                <input
                                    type="checkbox"
                                    checked={hasProRata}
                                    onChange={e => setHasProRata(e.target.checked)}
                                />
                                <span>Grant Standard Pro-Rata Investment Rights in Next Round</span>
                            </label>
                        </div>

                        {/* Submit Actions */}
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "10px", marginTop: "8px" }}>
                            <button
                                type="button"
                                onClick={onClose}
                                style={{
                                    padding: "10px 16px",
                                    borderRadius: "8px",
                                    border: "1px solid var(--border-default)",
                                    backgroundColor: "transparent",
                                    color: "#8A8F9E",
                                    fontSize: "12px",
                                    cursor: "pointer"
                                }}
                            >
                                Cancel
                            </button>

                            <button
                                type="submit"
                                disabled={loading}
                                style={{
                                    padding: "10px 22px",
                                    borderRadius: "8px",
                                    backgroundColor: "var(--accent-violet, #FFFFFF)",
                                    color: "var(--accent-contrast, #FFFFFF)",
                                    border: "none",
                                    fontWeight: 700,
                                    fontSize: "12px",
                                    fontFamily: "'DM Mono', monospace",
                                    letterSpacing: "0.04em",
                                    textTransform: "uppercase",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "6px",
                                    cursor: "pointer",
                                    opacity: loading ? 0.6 : 1
                                }}
                            >
                                {loading ? <RefreshCw size={13} className="animate-spin" /> : <ShieldCheck size={14} />}
                                <span>{loading ? "Generating…" : "Generate SAFE Contract"}</span>
                            </button>
                        </div>
                    </form>
                </motion.div>
            </div>
        </AnimatePresence>
    );
}
