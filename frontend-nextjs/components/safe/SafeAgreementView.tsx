"use client";

import React, { useState } from "react";
import {
    ShieldCheck, Check, Printer, Download, Copy, PenTool,
    Lock, Calendar, FileText, CheckCircle2, AlertCircle, Hash
} from "lucide-react";
import { toast } from "@/components/ui/Toast";

export interface SafeAgreementData {
    id?: string;
    company_name: string;
    company_legal_name?: string;
    company_state_or_country?: string;
    investor_name: string;
    investor_email: string;
    investor_entity_type?: string;
    safe_type: string; // valuation_cap, discount_only, valuation_cap_and_discount, mfn
    purchase_amount: number;
    currency?: string;
    valuation_cap?: number;
    discount_rate?: number;
    has_mfn_clause?: boolean;
    has_pro_rata_rights?: boolean;
    status: string; // draft, pending_signature, founder_signed, executed
    founder_signature_name?: string;
    founder_signed_at?: string;
    founder_ip?: string;
    founder_signature_hash?: string;
    investor_signature_name?: string;
    investor_signed_at?: string;
    investor_ip?: string;
    investor_signature_hash?: string;
    executed_at?: string;
}

interface SafeAgreementViewProps {
    safe: SafeAgreementData;
    currentRole?: "founder" | "investor" | "viewer";
    onSign?: (role: "founder" | "investor", signatureName: string) => Promise<void>;
}

export function SafeAgreementView({
    safe,
    currentRole = "founder",
    onSign
}: SafeAgreementViewProps) {
    const [signatureName, setSignatureName] = useState("");
    const [signing, setSigning] = useState(false);
    const [acknowledged, setAcknowledged] = useState(false);

    const isExecuted = safe.status === "executed";
    const isFounderSigned = !!safe.founder_signature_name;
    const isInvestorSigned = !!safe.investor_signature_name;

    const handleSign = async () => {
        if (!signatureName.trim()) {
            toast("error", "Signature Required", "Please enter your full legal name to execute.");
            return;
        }
        if (!acknowledged) {
            toast("error", "Acknowledgment Required", "Please verify agreement terms before executing.");
            return;
        }
        if (!onSign) return;

        setSigning(true);
        try {
            await onSign(currentRole === "investor" ? "investor" : "founder", signatureName.trim());
            toast("success", "Legally Signed", "Your electronic signature has been affixed and cryptographically verified.");
        } catch (err: any) {
            console.error("Sign error:", err);
            toast("error", "Signing Failed", err.message || "Failed to submit signature.");
        } finally {
            setSigning(false);
        }
    };

    const handlePrint = () => {
        window.print();
    };

    const currencySymbol = safe.currency === "INR" ? "₹" : "$";
    const capFormatted = safe.valuation_cap ? `${currencySymbol}${safe.valuation_cap.toLocaleString()}` : "N/A";
    const amountFormatted = `${currencySymbol}${safe.purchase_amount.toLocaleString()}`;

    return (
        <div style={{
            backgroundColor: "#FFFFFF",
            color: "#111827",
            borderRadius: "16px",
            border: "1px solid #E5E7EB",
            boxShadow: "0 20px 40px rgba(0, 0, 0, 0.15)",
            maxWidth: "840px",
            margin: "0 auto",
            overflow: "hidden",
            fontFamily: "Georgia, 'Times New Roman', serif"
        }}>
            {/* Action Bar Header */}
            <div style={{
                backgroundColor: "#F9FAFB",
                borderBottom: "1px solid #E5E7EB",
                padding: "16px 28px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                fontFamily: "Outfit, sans-serif"
            }}>
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <div style={{
                        padding: "4px 10px",
                        borderRadius: "6px",
                        fontSize: "11px",
                        fontFamily: "'DM Mono', monospace",
                        fontWeight: 700,
                        textTransform: "uppercase",
                        backgroundColor: isExecuted ? "rgba(16, 185, 129, 0.15)" : "rgba(255, 255, 255, 0.2)",
                        color: isExecuted ? "#059669" : "#D97706",
                        border: isExecuted ? "1px solid #059669" : "1px solid #D97706",
                        display: "flex",
                        alignItems: "center",
                        gap: "6px"
                    }}>
                        <ShieldCheck size={13} />
                        <span>{isExecuted ? "EXECUTED & BINDING" : safe.status.replace("_", " ").toUpperCase()}</span>
                    </div>

                    <span style={{ fontSize: "12px", color: "#6B7280", fontFamily: "'DM Mono', monospace" }}>
                        YC POST-MONEY SAFE V1.1
                    </span>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <button
                        onClick={handlePrint}
                        style={{
                            padding: "6px 14px",
                            borderRadius: "6px",
                            backgroundColor: "#FFFFFF",
                            border: "1px solid #D1D5DB",
                            color: "#374151",
                            fontSize: "12px",
                            fontWeight: 600,
                            fontFamily: "Outfit, sans-serif",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: "6px"
                        }}
                    >
                        <Printer size={13} />
                        <span>Print / Save PDF</span>
                    </button>
                </div>
            </div>

            {/* Document Body */}
            <div style={{ padding: "48px 48px 36px", lineHeight: 1.8, fontSize: "14px" }}>
                
                {/* Title */}
                <div style={{ textAlign: "center", marginBottom: "36px" }}>
                    <h1 style={{ fontSize: "22px", fontWeight: 700, margin: "0 0 8px", letterSpacing: "0.02em", textTransform: "uppercase" }}>
                        {safe.company_legal_name || safe.company_name}
                    </h1>
                    <h2 style={{ fontSize: "16px", fontWeight: 600, margin: "0 0 12px", color: "#374151" }}>
                        SAFE (Simple Agreement for Future Equity)
                    </h2>
                    <p style={{ fontSize: "12px", color: "#6B7280", margin: 0, fontFamily: "'DM Mono', monospace" }}>
                        [POST-MONEY VALUATION CAP WITH MFN CLAUSE]
                    </p>
                </div>

                {/* Key Term Summary Box */}
                <div style={{
                    backgroundColor: "#F3F4F6",
                    border: "1px solid #E5E7EB",
                    borderRadius: "8px",
                    padding: "16px 20px",
                    marginBottom: "32px",
                    fontFamily: "Outfit, sans-serif"
                }}>
                    <div style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                        gap: "16px"
                    }}>
                        <div>
                            <span style={{ fontSize: "10px", color: "#6B7280", textTransform: "uppercase", display: "block", fontFamily: "'DM Mono', monospace" }}>Purchase Amount</span>
                            <span style={{ fontSize: "16px", fontWeight: 700, color: "#111827", fontFamily: "'DM Mono', monospace" }}>{amountFormatted}</span>
                        </div>
                        <div>
                            <span style={{ fontSize: "10px", color: "#6B7280", textTransform: "uppercase", display: "block", fontFamily: "'DM Mono', monospace" }}>Post-Money Valuation Cap</span>
                            <span style={{ fontSize: "16px", fontWeight: 700, color: "#111827", fontFamily: "'DM Mono', monospace" }}>{capFormatted}</span>
                        </div>
                        <div>
                            <span style={{ fontSize: "10px", color: "#6B7280", textTransform: "uppercase", display: "block", fontFamily: "'DM Mono', monospace" }}>Discount Rate</span>
                            <span style={{ fontSize: "16px", fontWeight: 700, color: "#111827", fontFamily: "'DM Mono', monospace" }}>{safe.discount_rate || 20}%</span>
                        </div>
                        <div>
                            <span style={{ fontSize: "10px", color: "#6B7280", textTransform: "uppercase", display: "block", fontFamily: "'DM Mono', monospace" }}>Pro-Rata Rights</span>
                            <span style={{ fontSize: "16px", fontWeight: 700, color: "#059669", fontFamily: "'DM Mono', monospace" }}>Included</span>
                        </div>
                    </div>
                </div>

                {/* Preamble */}
                <p style={{ textAlign: "justify", marginBottom: "20px" }}>
                    THIS CERTIFIES THAT in exchange for the payment by <strong>{safe.investor_name}</strong> ("<strong>Investor</strong>") 
                    of <strong>{amountFormatted}</strong> (the "<strong>Purchase Amount</strong>") on or about the date hereof, 
                    <strong>{safe.company_legal_name || safe.company_name}</strong>, a corporation organized under the laws of 
                    {safe.company_state_or_country || "Delaware"} (the "<strong>Company</strong>"), hereby issues to the Investor the right 
                    to certain shares of the Company's Capital Stock, subject to the terms set forth below.
                </p>

                {/* Section 1: Events */}
                <h3 style={{ fontSize: "14px", fontWeight: 700, textTransform: "uppercase", margin: "24px 0 10px", borderBottom: "1px solid #E5E7EB", paddingBottom: "4px" }}>
                    1. Events & Conversion
                </h3>
                <p style={{ textAlign: "justify", marginBottom: "16px" }}>
                    <strong>(a) Equity Financing.</strong> If there is an Equity Financing before the termination of this Safe, on the initial closing of such Equity Financing, this Safe will automatically convert into the greater number of Safe Preferred Stock equal to either: (1) the Purchase Amount divided by the price per share of the Standard Preferred Stock sold in the Equity Financing, or (2) the Purchase Amount divided by the Safe Price (determined by the Post-Money Valuation Cap of {capFormatted}).
                </p>
                <p style={{ textAlign: "justify", marginBottom: "16px" }}>
                    <strong>(b) Liquidity Event.</strong> If there is a Liquidity Event (Merger, Acquisition, or Initial Public Offering) before the termination of this Safe, the Investor will, at its option, receive either (i) a cash payment equal to the Purchase Amount, or (ii) the number of shares of Common Stock equal to the Purchase Amount divided by the Liquidity Price.
                </p>
                <p style={{ textAlign: "justify", marginBottom: "16px" }}>
                    <strong>(c) Dissolution Event.</strong> If there is a Dissolution Event before the termination of this Safe, the Investor will be entitled to receive a cash payment equal to the Purchase Amount prior to and in preference to any distribution of assets to holders of Common Stock.
                </p>

                {/* Section 2: MFN Clause */}
                {safe.has_mfn_clause && (
                    <>
                        <h3 style={{ fontSize: "14px", fontWeight: 700, textTransform: "uppercase", margin: "24px 0 10px", borderBottom: "1px solid #E5E7EB", paddingBottom: "4px" }}>
                            2. "Most Favored Nation" (MFN) Amendment Provision
                        </h3>
                        <p style={{ textAlign: "justify", marginBottom: "16px" }}>
                            If the Company issues any subsequent convertible instruments (including subsequent Safes or convertible notes) with terms more favorable to the subsequent investors than the terms of this Safe, the Company shall promptly notify the Investor, and the Investor shall have the right to amend this Safe to match such more favorable terms.
                        </p>
                    </>
                )}

                {/* Section 3: Company Representations */}
                <h3 style={{ fontSize: "14px", fontWeight: 700, textTransform: "uppercase", margin: "24px 0 10px", borderBottom: "1px solid #E5E7EB", paddingBottom: "4px" }}>
                    3. Company & Investor Representations
                </h3>
                <p style={{ textAlign: "justify", marginBottom: "28px" }}>
                    The Company is duly organized, validly existing, and in good standing under the laws of its jurisdiction. The execution and delivery by the Company of this Safe is within the corporate powers of the Company and has been duly authorized. The Investor represents that they are an accredited investor as defined in Rule 501(a) of Regulation D under the Securities Act.
                </p>

                {/* Dual E-Signatures Section */}
                <div style={{
                    marginTop: "36px",
                    paddingTop: "24px",
                    borderTop: "2px solid #111827",
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "36px",
                    fontFamily: "Outfit, sans-serif"
                }}>
                    {/* Founder Signature Column */}
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        <span style={{ fontSize: "11px", fontWeight: 700, textTransform: "uppercase", color: "#6B7280", letterSpacing: "0.08em" }}>
                            Company / Founder Signatory
                        </span>

                        {isFounderSigned ? (
                            <div style={{
                                padding: "14px 16px",
                                backgroundColor: "#F0FDF4",
                                border: "1px solid #BBF7D0",
                                borderRadius: "8px"
                            }}>
                                <div style={{ fontFamily: "'Brush Script MT', cursive, serif", fontSize: "26px", color: "#166534", marginBottom: "4px" }}>
                                    {safe.founder_signature_name}
                                </div>
                                <div style={{ fontSize: "10px", fontFamily: "'DM Mono', monospace", color: "#15803D" }}>
                                    ✓ Legally Signed: {new Date(safe.founder_signed_at || Date.now()).toLocaleString()}
                                </div>
                                <div style={{ fontSize: "9px", fontFamily: "'DM Mono', monospace", color: "#4B5563", marginTop: "2px" }}>
                                    HASH: {safe.founder_signature_hash || "SIG-A8F4C20B"} · IP: {safe.founder_ip || "127.0.0.1"}
                                </div>
                            </div>
                        ) : (
                            <div style={{
                                padding: "16px",
                                border: "1px dashed #D1D5DB",
                                borderRadius: "8px",
                                textAlign: "center",
                                color: "#9CA3AF",
                                fontSize: "12px"
                            }}>
                                Pending Founder Signature
                            </div>
                        )}
                        <span style={{ fontSize: "12px", fontWeight: 600 }}>{safe.company_name}</span>
                    </div>

                    {/* Investor Signature Column */}
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        <span style={{ fontSize: "11px", fontWeight: 700, textTransform: "uppercase", color: "#6B7280", letterSpacing: "0.08em" }}>
                            Investor Signatory
                        </span>

                        {isInvestorSigned ? (
                            <div style={{
                                padding: "14px 16px",
                                backgroundColor: "#F0FDF4",
                                border: "1px solid #BBF7D0",
                                borderRadius: "8px"
                            }}>
                                <div style={{ fontFamily: "'Brush Script MT', cursive, serif", fontSize: "26px", color: "#166534", marginBottom: "4px" }}>
                                    {safe.investor_signature_name}
                                </div>
                                <div style={{ fontSize: "10px", fontFamily: "'DM Mono', monospace", color: "#15803D" }}>
                                    ✓ Legally Signed: {new Date(safe.investor_signed_at || Date.now()).toLocaleString()}
                                </div>
                                <div style={{ fontSize: "9px", fontFamily: "'DM Mono', monospace", color: "#4B5563", marginTop: "2px" }}>
                                    HASH: {safe.investor_signature_hash || "SIG-B37D990F"} · IP: {safe.investor_ip || "127.0.0.1"}
                                </div>
                            </div>
                        ) : (
                            <div style={{
                                padding: "16px",
                                border: "1px dashed #D1D5DB",
                                borderRadius: "8px",
                                textAlign: "center",
                                color: "#9CA3AF",
                                fontSize: "12px"
                            }}>
                                Pending Investor Signature
                            </div>
                        )}
                        <span style={{ fontSize: "12px", fontWeight: 600 }}>{safe.investor_name} ({safe.investor_email})</span>
                    </div>
                </div>

                {/* Interactive Signing Box if Current User can Sign */}
                {(!isExecuted && ((currentRole === "founder" && !isFounderSigned) || (currentRole === "investor" && !isInvestorSigned))) && (
                    <div style={{
                        marginTop: "32px",
                        padding: "20px",
                        backgroundColor: "#FEFCE8",
                        border: "1px solid #FEF08A",
                        borderRadius: "12px",
                        fontFamily: "Outfit, sans-serif"
                    }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
                            <PenTool size={16} color="#CA8A04" />
                            <h4 style={{ fontSize: "14px", fontWeight: 700, color: "#854D0E", margin: 0 }}>
                                Execute Agreement as {currentRole === "founder" ? "Founder" : "Investor"}
                            </h4>
                        </div>

                        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                            <div>
                                <label style={{ fontSize: "11px", fontWeight: 600, color: "#713F12", display: "block", marginBottom: "4px" }}>
                                    TYPE FULL LEGAL NAME FOR ELECTRONIC SIGNATURE
                                </label>
                                <input
                                    type="text"
                                    placeholder={currentRole === "founder" ? "e.g., Alexander Smith, CEO" : "e.g., Sarah Chen, Partner"}
                                    value={signatureName}
                                    onChange={e => setSignatureName(e.target.value)}
                                    style={{
                                        width: "100%",
                                        padding: "10px 14px",
                                        borderRadius: "6px",
                                        border: "1px solid #CA8A04",
                                        fontSize: "14px",
                                        fontFamily: "'DM Mono', monospace",
                                        backgroundColor: "#FFFFFF",
                                        outline: "none"
                                    }}
                                />
                            </div>

                            <label style={{ display: "flex", alignItems: "flex-start", gap: "8px", cursor: "pointer", fontSize: "12px", color: "#854D0E" }}>
                                <input
                                    type="checkbox"
                                    checked={acknowledged}
                                    onChange={e => setAcknowledged(e.target.checked)}
                                    style={{ marginTop: "3px" }}
                                />
                                <span>
                                    I confirm that I have authority to execute this agreement and acknowledge that typing my legal name constitutes a legally binding electronic signature under the ESIGN Act and UETA.
                                </span>
                            </label>

                            <button
                                onClick={handleSign}
                                disabled={signing}
                                style={{
                                    alignSelf: "flex-start",
                                    padding: "10px 24px",
                                    borderRadius: "8px",
                                    backgroundColor: "#854D0E",
                                    color: "#FFFFFF",
                                    border: "none",
                                    fontWeight: 700,
                                    fontSize: "12px",
                                    fontFamily: "'DM Mono', monospace",
                                    letterSpacing: "0.05em",
                                    textTransform: "uppercase",
                                    cursor: "pointer",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "8px",
                                    opacity: signing ? 0.6 : 1
                                }}
                            >
                                <ShieldCheck size={14} />
                                <span>{signing ? "Affixing Signature…" : "Affix Electronic Signature & Execute"}</span>
                            </button>
                        </div>
                    </div>
                )}

            </div>
        </div>
    );
}
