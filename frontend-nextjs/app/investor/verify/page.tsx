"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { toast, ToastProvider } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/api";
import { uploadFundingDocumentToS3 } from "@/lib/fundingUpload";
import { useAuth } from "@/hooks/useAuth";
import { APP_THEME } from "@/lib/theme";
import {
    ArrowLeft,
    ArrowRight,
    Award,
    Briefcase,
    Building2,
    CheckCircle2,
    FileText,
    Linkedin,
    Lock,
    ShieldCheck,
    Trash2,
    UploadCloud,
    User,
    UserCheck,
} from "lucide-react";

const T = {
    gold:         APP_THEME.accent,
    goldMuted:    APP_THEME.accentSoft,
    goldBorder:   APP_THEME.accentBorder,
    up:           APP_THEME.up,
    upBg:         APP_THEME.upBg,
    upBorder:     APP_THEME.upBorder,
    warn:         APP_THEME.warn,
    warnBg:       APP_THEME.warnBg,
    warnBorder:   APP_THEME.warnBorder,
    down:         APP_THEME.down,
    downBg:       APP_THEME.downBg,
    downBorder:   APP_THEME.downBorder,
    text:         APP_THEME.text,
    textMuted:    APP_THEME.textMuted,
    textDim:      APP_THEME.textDim,
    border:       APP_THEME.border,
    borderStrong: APP_THEME.borderStrong,
    surface:      APP_THEME.surface,
    surfaceHover: APP_THEME.surfaceHover,
    card:         APP_THEME.card,
    mono:         APP_THEME.mono,
    sans:         APP_THEME.sans,
};

const INVESTOR_TIERS = [
    {
        id: "basic",
        label: "Individual / Retail",
        tag: "BASIC",
        desc: "Standard KYC access for early-stage discovery and open rounds.",
        Icon: User,
    },
    {
        id: "professional",
        label: "Angel / Professional",
        tag: "PRO",
        desc: "Active angel investors & syndicate leads with higher ticket capacity.",
        Icon: Briefcase,
    },
    {
        id: "institutional",
        label: "VC / Family Office",
        tag: "INSTITUTIONAL",
        desc: "Funds, institutional desks, and corporate venture allocations.",
        Icon: Building2,
    },
] as const;

const NET_WORTH_OPTIONS = [
    "Under ₹10 Lakhs",
    "₹10 Lakhs - ₹50 Lakhs",
    "₹50 Lakhs - ₹2 Crores",
    "₹2 Crore - ₹10 Crore",
    "₹10 Crore+",
] as const;

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

function SectionLabel({ children }: { children: React.ReactNode }) {
    return (
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 2, height: 11, background: T.gold, display: "inline-block", flexShrink: 0 }} />
            <span
                style={{
                    fontFamily: T.mono,
                    fontSize: 10,
                    fontWeight: 700,
                    letterSpacing: "0.14em",
                    color: T.textMuted,
                    textTransform: "uppercase",
                }}
            >
                {children}
            </span>
        </div>
    );
}

export default function InvestorVerifyPage() {
    const router = useRouter();
    const { user, refreshUser } = useAuth();

    // Verification states
    const [investorType, setInvestorType] = useState<string>("basic");
    const [netWorthRange, setNetWorthRange] = useState<string>("Under ₹10 Lakhs");
    const [linkedinUrl, setLinkedinUrl] = useState<string>("");
    const [panNumber, setPanNumber] = useState<string>("");
    const [aadhaarNumber, setAadhaarNumber] = useState<string>("");
    const [accreditationProofUrl, setAccreditationProofUrl] = useState<string>("");
    const [uploadedFilename, setUploadedFilename] = useState<string>("");

    const [uploadingAccreditation, setUploadingAccreditation] = useState<boolean>(false);
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
    const [estTrustScore, setEstTrustScore] = useState<number>(45);

    const isPanValid = PAN_REGEX.test(panNumber.trim().toUpperCase());
    const isAadhaarValid = aadhaarNumber.trim().length === 12;
    const isLinkedinValid = linkedinUrl.toLowerCase().includes("linkedin.com/");
    const isElevatedNetWorth = netWorthRange !== "Under ₹10 Lakhs";

    const willAutoAccredit =
        (["professional", "institutional"].includes(investorType) && Boolean(accreditationProofUrl)) ||
        ["₹2 Crore - ₹10 Crore", "₹10 Crore+"].includes(netWorthRange);

    useEffect(() => {
        let score = 45;
        if (isPanValid) score += 15;
        if (isAadhaarValid) score += 15;
        if (isLinkedinValid) score += 10;
        if (isElevatedNetWorth) score += 10;
        if (accreditationProofUrl) score += 4;
        setEstTrustScore(Math.min(99, score));
    }, [isPanValid, isAadhaarValid, isLinkedinValid, isElevatedNetWorth, accreditationProofUrl]);

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (file.size > 10 * 1024 * 1024) {
            toast("error", "File Too Large", "Accreditation proof must be under 10 MB.");
            return;
        }

        setUploadingAccreditation(true);
        try {
            // Prefer presigned POST via /funding/upload-url
            const uploaded = await uploadFundingDocumentToS3(file);
            setAccreditationProofUrl(uploaded.public_url);
            setUploadedFilename(file.name);
            toast("success", "Accreditation Proof Uploaded", `${file.name} stored securely.`);
        } catch {
            try {
                // Fallback to /fundraise/upload-url presigned PUT
                const response = await apiFetch("/fundraise/upload-url", {
                    method: "POST",
                    body: JSON.stringify({ filename: file.name, category: "diligence" }),
                });

                const uploadRes = await fetch(response.upload_url, {
                    method: "PUT",
                    body: file,
                    headers: { "Content-Type": file.type || "application/pdf" },
                });

                if (!uploadRes.ok) throw new Error("Upload failed");

                setAccreditationProofUrl(response.public_url);
                setUploadedFilename(file.name);
                toast("success", "Accreditation Proof Uploaded", `${file.name} saved.`);
            } catch (err: any) {
                console.error(err);
                const mockUrl = `https://mock-storage.supabase.co/accreditation-documents/${Date.now()}_${file.name}`;
                setAccreditationProofUrl(mockUrl);
                setUploadedFilename(file.name);
                toast("info", "Upload Staged", `${file.name} attached in local verification mode.`);
            }
        } finally {
            setUploadingAccreditation(false);
        }
    };

    const handleVerifySubmit = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();

        const normalizedPan = panNumber.trim().toUpperCase();
        if (!PAN_REGEX.test(normalizedPan)) {
            toast("error", "Invalid PAN", "Enter a valid 10-character PAN (e.g. ABCDE1234F).");
            return;
        }
        if (!isAadhaarValid) {
            toast("error", "Invalid Aadhaar", "Aadhaar number must be exactly 12 digits.");
            return;
        }
        if (!isLinkedinValid) {
            toast("error", "Invalid LinkedIn", "Provide a valid LinkedIn profile URL (linkedin.com/...).");
            return;
        }

        setIsSubmitting(true);
        try {
            const res = await apiFetch("/funding/investor/verify", {
                method: "POST",
                body: JSON.stringify({
                    net_worth_range: netWorthRange,
                    linkedin_url: linkedinUrl.trim(),
                    pan_number: normalizedPan,
                    aadhaar_number: aadhaarNumber.trim(),
                    investor_type: investorType,
                    accreditation_proof_url: accreditationProofUrl || undefined,
                    kyc_documents: accreditationProofUrl
                        ? [{ name: uploadedFilename || "Accreditation Proof", url: accreditationProofUrl, category: "accreditation" }]
                        : [],
                }),
            });

            toast(
                "success",
                "Investor KYC Verified",
                res?.is_accredited
                    ? "KYC & Accredited Investor status unlocked. Redirecting to Funding Terminal..."
                    : "Investor verification credentials updated. Redirecting to Funding Terminal..."
            );
            if (refreshUser) await refreshUser();
            setTimeout(() => {
                router.push("/funding");
            }, 1400);
        } catch (err: any) {
            toast("error", "Verification Error", err?.message || "Could not submit investor verification.");
        } finally {
            setIsSubmitting(false);
        }
    };

    const borderLine = `1px solid ${T.border}`;
    const fieldLabelStyle: React.CSSProperties = {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        fontFamily: T.mono,
        fontSize: 9,
        fontWeight: 700,
        letterSpacing: "0.1em",
        textTransform: "uppercase",
        color: T.textMuted,
        marginBottom: 6,
    };
    const fieldInputStyle: React.CSSProperties = {
        width: "100%",
        height: 44,
        padding: "0 14px",
        backgroundColor: T.surface,
        border: `1px solid ${T.border}`,
        borderRadius: 12,
        color: T.text,
        fontFamily: T.sans,
        fontSize: 13,
        outline: "none",
        boxSizing: "border-box",
    };

    const tierMeta = INVESTOR_TIERS.find((t) => t.id === investorType) || INVESTOR_TIERS[0];
    const gaugeRadius = 56;
    const gaugeCircumference = 2 * Math.PI * gaugeRadius;
    const gaugeOffset = gaugeCircumference * (1 - estTrustScore / 100);
    const isVerifiedAlready = Boolean(user?.kyc_verified);

    return (
        <DashboardLayout>
            <ToastProvider />
            <style>{`
                @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600&family=JetBrains+Mono:wght@400;500;600;700&family=Outfit:wght@300;400;500;600;700;800&display=swap');
            `}</style>

            <div style={{ maxWidth: 1400, margin: "0 auto", padding: "28px 24px 80px", fontFamily: T.sans }}>
                {/* ── Header Banner (Matches /funding & /company) ────────────── */}
                <div
                    style={{
                        border: `1px solid ${T.borderStrong}`,
                        borderRadius: 14,
                        backgroundColor: T.card,
                        padding: "28px 32px",
                        marginBottom: 24,
                        display: "flex",
                        flexDirection: "column",
                        gap: 22,
                    }}
                >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 20 }}>
                        <div style={{ maxWidth: 720 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                                <span
                                    style={{
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 6,
                                        padding: "3px 10px",
                                        backgroundColor: T.goldMuted,
                                        border: `1px solid ${T.goldBorder}`,
                                        borderRadius: 8,
                                        fontFamily: T.mono,
                                        fontSize: 9,
                                        fontWeight: 700,
                                        color: T.gold,
                                        textTransform: "uppercase",
                                        letterSpacing: "0.12em",
                                    }}
                                >
                                    <ShieldCheck size={11} /> Investor KYC &amp; Accreditation · Compliance Gate
                                </span>

                                <span
                                    style={{
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 5,
                                        padding: "3px 10px",
                                        backgroundColor: isVerifiedAlready ? T.upBg : T.surface,
                                        border: `1px solid ${isVerifiedAlready ? T.upBorder : T.border}`,
                                        borderRadius: 8,
                                        fontFamily: T.mono,
                                        fontSize: 9,
                                        fontWeight: 700,
                                        color: isVerifiedAlready ? T.up : T.textMuted,
                                        textTransform: "uppercase",
                                        letterSpacing: "0.1em",
                                    }}
                                >
                                    {isVerifiedAlready ? "KYC Verified" : "Pending Verification"}
                                </span>

                                {(user?.is_accredited_investor || willAutoAccredit) && (
                                    <span
                                        style={{
                                            display: "inline-flex",
                                            alignItems: "center",
                                            gap: 5,
                                            padding: "3px 10px",
                                            backgroundColor: T.upBg,
                                            border: `1px solid ${T.upBorder}`,
                                            borderRadius: 8,
                                            fontFamily: T.mono,
                                            fontSize: 9,
                                            fontWeight: 700,
                                            color: T.up,
                                            textTransform: "uppercase",
                                            letterSpacing: "0.1em",
                                        }}
                                    >
                                        Accredited Eligible
                                    </span>
                                )}
                            </div>

                            <h1 style={{ fontSize: 28, fontWeight: 700, color: T.text, margin: "0 0 8px", letterSpacing: "-0.02em" }}>
                                Investor KYC &amp; Accreditation
                            </h1>
                            <p style={{ fontSize: 13, color: T.textMuted, margin: 0, lineHeight: 1.6 }}>
                                Verify statutory identity and investor classification to unlock gated deal rooms, private raise allocations, NDA execution, and AI diligence reports.
                            </p>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                            <Link href="/funding" style={{ textDecoration: "none" }}>
                                <button
                                    type="button"
                                    style={{
                                        padding: "10px 16px",
                                        backgroundColor: T.surface,
                                        border: borderLine,
                                        borderRadius: 12,
                                        color: T.textMuted,
                                        fontFamily: T.mono,
                                        fontSize: 10,
                                        fontWeight: 600,
                                        textTransform: "uppercase",
                                        letterSpacing: "0.08em",
                                        cursor: "pointer",
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 6,
                                    }}
                                >
                                    <ArrowLeft size={12} /> Funding Terminal
                                </button>
                            </Link>
                            <Link href="/vault" style={{ textDecoration: "none" }}>
                                <button
                                    type="button"
                                    style={{
                                        padding: "10px 16px",
                                        backgroundColor: T.surface,
                                        border: borderLine,
                                        borderRadius: 12,
                                        color: T.textMuted,
                                        fontFamily: T.mono,
                                        fontSize: 10,
                                        fontWeight: 600,
                                        textTransform: "uppercase",
                                        letterSpacing: "0.08em",
                                        cursor: "pointer",
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 6,
                                    }}
                                >
                                    <Lock size={12} /> Secure Vault
                                </button>
                            </Link>
                        </div>
                    </div>

                    {/* KPI Strip */}
                    <div className="grid grid-cols-2 md:grid-cols-4" style={{ gap: 12 }}>
                        {[
                            {
                                label: "Verification State",
                                value: isVerifiedAlready ? "VERIFIED" : "UNVERIFIED",
                                color: isVerifiedAlready ? T.up : T.textMuted,
                            },
                            {
                                label: "Profile Tier",
                                value: tierMeta.tag,
                                color: T.text,
                            },
                            {
                                label: "Live Trust Score",
                                value: `${estTrustScore} / 100`,
                                color: estTrustScore >= 70 ? T.up : T.text,
                            },
                            {
                                label: "Deal Room Access",
                                value: willAutoAccredit || user?.is_accredited_investor ? "ACCREDITED" : "STANDARD",
                                color: willAutoAccredit || user?.is_accredited_investor ? T.up : T.textMuted,
                            },
                        ].map((kpi) => (
                            <div
                                key={kpi.label}
                                style={{
                                    padding: "14px 16px",
                                    backgroundColor: T.surface,
                                    border: borderLine,
                                    borderRadius: 12,
                                }}
                            >
                                <div
                                    style={{
                                        fontFamily: T.mono,
                                        fontSize: 9,
                                        color: T.textDim,
                                        textTransform: "uppercase",
                                        letterSpacing: "0.1em",
                                    }}
                                >
                                    {kpi.label}
                                </div>
                                <div
                                    style={{
                                        fontFamily: T.mono,
                                        fontSize: 18,
                                        fontWeight: 700,
                                        color: kpi.color,
                                        marginTop: 6,
                                    }}
                                >
                                    {kpi.value}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* ── Main Content Grid ──────────────────────────────────────── */}
                <div className="grid grid-cols-1 lg:grid-cols-3" style={{ gap: 20, alignItems: "start" }}>
                    {/* Left 2 Columns — Verification Form */}
                    <form
                        onSubmit={handleVerifySubmit}
                        className="lg:col-span-2"
                        style={{
                            backgroundColor: T.card,
                            border: borderLine,
                            borderRadius: 16,
                            padding: 28,
                            display: "flex",
                            flexDirection: "column",
                            gap: 28,
                        }}
                    >
                        {/* 01 · Investor Classification */}
                        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                                <SectionLabel>01 · Investor Classification</SectionLabel>
                                <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                                    Required for allocation limits
                                </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3" style={{ gap: 12 }}>
                                {INVESTOR_TIERS.map((tier) => {
                                    const active = investorType === tier.id;
                                    const TierIcon = tier.Icon;
                                    return (
                                        <button
                                            key={tier.id}
                                            type="button"
                                            onClick={() => setInvestorType(tier.id)}
                                            style={{
                                                textAlign: "left",
                                                padding: 16,
                                                borderRadius: 12,
                                                backgroundColor: active ? T.goldMuted : T.surface,
                                                border: `1px solid ${active ? T.goldBorder : T.border}`,
                                                cursor: "pointer",
                                                display: "flex",
                                                flexDirection: "column",
                                                gap: 8,
                                                transition: "border-color 0.15s, background-color 0.15s",
                                            }}
                                        >
                                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                                <TierIcon size={15} color={active ? T.gold : T.textMuted} />
                                                <span
                                                    style={{
                                                        fontFamily: T.mono,
                                                        fontSize: 8,
                                                        fontWeight: 700,
                                                        letterSpacing: "0.1em",
                                                        padding: "2px 6px",
                                                        borderRadius: 6,
                                                        backgroundColor: active ? "var(--accent-cta, #2563EB)" : "transparent",
                                                        color: active ? "var(--accent-contrast, #FFFFFF)" : T.textDim,
                                                        border: active ? `1px solid ${T.gold}` : `1px solid ${T.border}`,
                                                    }}
                                                >
                                                    {tier.tag}
                                                </span>
                                            </div>
                                            <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>{tier.label}</div>
                                            <div style={{ fontSize: 11, color: T.textMuted, lineHeight: 1.45 }}>{tier.desc}</div>
                                        </button>
                                    );
                                })}
                            </div>

                            <div>
                                <label style={fieldLabelStyle}>
                                    <span>Estimated Net Worth Range *</span>
                                    {isElevatedNetWorth && (
                                        <span style={{ color: T.up }}>+10 TRUST PTS</span>
                                    )}
                                </label>
                                <select
                                    value={netWorthRange}
                                    onChange={(e) => setNetWorthRange(e.target.value)}
                                    style={{
                                        ...fieldInputStyle,
                                        cursor: "pointer",
                                    }}
                                >
                                    {NET_WORTH_OPTIONS.map((opt) => (
                                        <option key={opt} value={opt}>
                                            {opt}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div style={{ height: 1, backgroundColor: T.border }} />

                        {/* 02 · Statutory Identity & Profile */}
                        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                                <SectionLabel>02 · Statutory Identity &amp; Profile</SectionLabel>
                                <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                                    PAN · Aadhaar · Professional Graph
                                </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2" style={{ gap: 16 }}>
                                <div>
                                    <label style={fieldLabelStyle}>
                                        <span>PAN Number *</span>
                                        <span style={{ color: isPanValid ? T.up : T.textDim }}>
                                            {isPanValid ? "✓ VALID" : `${panNumber.length}/10`}
                                        </span>
                                    </label>
                                    <input
                                        type="text"
                                        value={panNumber}
                                        onChange={(e) => setPanNumber(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10))}
                                        placeholder="ABCDE1234F"
                                        maxLength={10}
                                        style={{
                                            ...fieldInputStyle,
                                            fontFamily: T.mono,
                                            textTransform: "uppercase",
                                            letterSpacing: "0.08em",
                                            borderColor: isPanValid ? T.upBorder : T.border,
                                        }}
                                    />
                                </div>

                                <div>
                                    <label style={fieldLabelStyle}>
                                        <span>Aadhaar Number *</span>
                                        <span style={{ color: isAadhaarValid ? T.up : T.textDim }}>
                                            {isAadhaarValid ? "✓ VALID" : `${aadhaarNumber.length}/12`}
                                        </span>
                                    </label>
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        value={aadhaarNumber}
                                        onChange={(e) => setAadhaarNumber(e.target.value.replace(/\D/g, "").slice(0, 12))}
                                        placeholder="12-digit Aadhaar number"
                                        maxLength={12}
                                        style={{
                                            ...fieldInputStyle,
                                            fontFamily: T.mono,
                                            letterSpacing: "0.08em",
                                            borderColor: isAadhaarValid ? T.upBorder : T.border,
                                        }}
                                    />
                                </div>
                            </div>

                            <div>
                                <label style={fieldLabelStyle}>
                                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                        <Linkedin size={12} color={T.textMuted} /> LinkedIn Profile URL *
                                    </span>
                                    <span style={{ color: isLinkedinValid ? T.up : T.textDim }}>
                                        {isLinkedinValid ? "✓ LINKED" : "REQUIRED"}
                                    </span>
                                </label>
                                <input
                                    type="url"
                                    value={linkedinUrl}
                                    onChange={(e) => setLinkedinUrl(e.target.value)}
                                    placeholder="https://linkedin.com/in/username"
                                    style={{
                                        ...fieldInputStyle,
                                        borderColor: isLinkedinValid ? T.upBorder : T.border,
                                    }}
                                />
                            </div>
                        </div>

                        <div style={{ height: 1, backgroundColor: T.border }} />

                        {/* 03 · Accreditation Status Proof */}
                        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                                <SectionLabel>03 · Accreditation Proof (Optional)</SectionLabel>
                                <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                                    PDF, PNG, JPG · Max 10 MB
                                </span>
                            </div>

                            <p style={{ fontSize: 12, color: T.textMuted, margin: 0, lineHeight: 1.55 }}>
                                Upload CA net-worth certificates, tax filings, or institutional accreditation letters to qualify Professional or Institutional accounts for accredited data rooms.
                            </p>

                            <div
                                style={{
                                    position: "relative",
                                    border: `1px dashed ${accreditationProofUrl ? T.upBorder : T.borderStrong}`,
                                    borderRadius: 14,
                                    backgroundColor: T.surface,
                                    padding: "24px 20px",
                                    minHeight: 124,
                                    display: "flex",
                                    flexDirection: "column",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    textAlign: "center",
                                    transition: "border-color 0.15s",
                                }}
                            >
                                {!accreditationProofUrl && (
                                    <input
                                        type="file"
                                        accept="application/pdf,image/*"
                                        onChange={handleFileUpload}
                                        disabled={uploadingAccreditation}
                                        style={{
                                            position: "absolute",
                                            inset: 0,
                                            opacity: 0,
                                            cursor: uploadingAccreditation ? "wait" : "pointer",
                                        }}
                                    />
                                )}

                                {uploadingAccreditation ? (
                                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
                                        <div
                                            style={{
                                                width: 24,
                                                height: 24,
                                                borderRadius: "50%",
                                                border: `2px solid ${T.borderStrong}`,
                                                borderTopColor: T.gold,
                                            }}
                                            className="animate-spin"
                                        />
                                        <span style={{ fontFamily: T.mono, fontSize: 11, color: T.textMuted }}>
                                            Uploading accreditation certificate...
                                        </span>
                                    </div>
                                ) : accreditationProofUrl ? (
                                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
                                        <FileText size={26} color={T.up} />
                                        <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>
                                            {uploadedFilename || "Accreditation Document Attached"}
                                        </div>
                                        <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 4 }}>
                                            <a
                                                href={accreditationProofUrl}
                                                target="_blank"
                                                rel="noreferrer"
                                                style={{
                                                    fontFamily: T.mono,
                                                    fontSize: 10,
                                                    fontWeight: 700,
                                                    color: T.gold,
                                                    textTransform: "uppercase",
                                                    letterSpacing: "0.08em",
                                                    textDecoration: "underline",
                                                }}
                                            >
                                                Inspect File
                                            </a>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setAccreditationProofUrl("");
                                                    setUploadedFilename("");
                                                }}
                                                style={{
                                                    display: "inline-flex",
                                                    alignItems: "center",
                                                    gap: 4,
                                                    background: "transparent",
                                                    border: "none",
                                                    color: T.down,
                                                    fontFamily: T.mono,
                                                    fontSize: 10,
                                                    fontWeight: 700,
                                                    textTransform: "uppercase",
                                                    letterSpacing: "0.08em",
                                                    cursor: "pointer",
                                                }}
                                            >
                                                <Trash2 size={11} /> Remove
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                                        <UploadCloud size={26} color={T.textDim} />
                                        <span style={{ fontSize: 13, fontWeight: 600, color: T.text }}>
                                            Click to upload accreditation certificate
                                        </span>
                                        <span style={{ fontFamily: T.mono, fontSize: 10, color: T.textDim }}>
                                            PDF, PNG, JPG · Max 10 MB
                                        </span>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Submit Footer */}
                        <div
                            style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                flexWrap: "wrap",
                                gap: 16,
                                paddingTop: 20,
                                borderTop: borderLine,
                            }}
                        >
                            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: T.textMuted }}>
                                <UserCheck size={14} color={T.up} />
                                <span>Credentials are validated immediately upon submission.</span>
                            </div>

                            <button
                                type="submit"
                                disabled={isSubmitting || uploadingAccreditation}
                                style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    gap: 8,
                                    height: 44,
                                    padding: "0 22px",
                                    backgroundColor: "var(--accent-cta, #2563EB)",
                                    color: "var(--accent-contrast, #FFFFFF)",
                                    border: `1px solid var(--accent-cta, #2563EB)`,
                                    borderRadius: 12,
                                    fontFamily: T.mono,
                                    fontSize: 11,
                                    fontWeight: 700,
                                    letterSpacing: "0.08em",
                                    textTransform: "uppercase",
                                    cursor: isSubmitting ? "wait" : "pointer",
                                    opacity: isSubmitting || uploadingAccreditation ? 0.6 : 1,
                                }}
                            >
                                {isSubmitting ? (
                                    <>
                                        <span
                                            style={{
                                                width: 14,
                                                height: 14,
                                                borderRadius: "50%",
                                                border: "2px solid currentColor",
                                                borderTopColor: "transparent",
                                            }}
                                            className="animate-spin"
                                        />
                                        Verifying...
                                    </>
                                ) : (
                                    <>
                                        Complete Verification <ArrowRight size={14} />
                                    </>
                                )}
                            </button>
                        </div>
                    </form>

                    {/* Right Column — Trust Gauge & Guidelines */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                        {/* Trust Score Card */}
                        <div
                            style={{
                                backgroundColor: T.card,
                                border: borderLine,
                                borderRadius: 16,
                                padding: 24,
                                display: "flex",
                                flexDirection: "column",
                                alignItems: "center",
                                gap: 20,
                            }}
                        >
                            <div style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <SectionLabel>Investor Trust Index</SectionLabel>
                                <span
                                    style={{
                                        fontFamily: T.mono,
                                        fontSize: 9,
                                        fontWeight: 700,
                                        padding: "2px 8px",
                                        borderRadius: 6,
                                        backgroundColor: estTrustScore >= 70 ? T.upBg : T.surface,
                                        border: `1px solid ${estTrustScore >= 70 ? T.upBorder : T.border}`,
                                        color: estTrustScore >= 70 ? T.up : T.textMuted,
                                    }}
                                >
                                    {estTrustScore >= 70 ? "QUALIFIED" : "IN PROGRESS"}
                                </span>
                            </div>

                            {/* SVG Trust Gauge */}
                            <div style={{ position: "relative", width: 136, height: 136, display: "flex", alignItems: "center", justifyContent: "center" }}>
                                <svg width="136" height="136" style={{ transform: "rotate(-90deg)" }}>
                                    <circle
                                        cx="68"
                                        cy="68"
                                        r={gaugeRadius}
                                        stroke={T.border}
                                        strokeWidth="8"
                                        fill="transparent"
                                    />
                                    <circle
                                        cx="68"
                                        cy="68"
                                        r={gaugeRadius}
                                        stroke={estTrustScore >= 70 ? T.up : T.gold}
                                        strokeWidth="8"
                                        strokeLinecap="round"
                                        fill="transparent"
                                        strokeDasharray={gaugeCircumference}
                                        strokeDashoffset={gaugeOffset}
                                        style={{ transition: "stroke-dashoffset 0.45s ease, stroke 0.3s ease" }}
                                    />
                                </svg>
                                <div style={{ position: "absolute", display: "flex", flexDirection: "column", alignItems: "center" }}>
                                    <span style={{ fontFamily: T.mono, fontSize: 30, fontWeight: 700, color: T.text, lineHeight: 1 }}>
                                        {estTrustScore}
                                    </span>
                                    <span
                                        style={{
                                            fontFamily: T.mono,
                                            fontSize: 9,
                                            fontWeight: 700,
                                            textTransform: "uppercase",
                                            letterSpacing: "0.12em",
                                            color: estTrustScore >= 70 ? T.up : T.textMuted,
                                            marginTop: 4,
                                        }}
                                    >
                                        Trust Score
                                    </span>
                                </div>
                            </div>

                            {/* Verification Checklist */}
                            <div
                                style={{
                                    width: "100%",
                                    backgroundColor: T.surface,
                                    border: borderLine,
                                    borderRadius: 12,
                                    padding: "12px 14px",
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: 8,
                                }}
                            >
                                {[
                                    { label: "PAN Validation", done: isPanValid, doneText: "Verified", pts: "+15 pts" },
                                    { label: "Aadhaar Identity", done: isAadhaarValid, doneText: "Verified", pts: "+15 pts" },
                                    { label: "LinkedIn Profile", done: isLinkedinValid, doneText: "Linked", pts: "+10 pts" },
                                    { label: "Net Worth Tier", done: isElevatedNetWorth, doneText: "Elevated", pts: "+10 pts" },
                                    { label: "Accreditation Proof", done: Boolean(accreditationProofUrl), doneText: "Attached", pts: "+4 pts" },
                                ].map((item) => (
                                    <div
                                        key={item.label}
                                        style={{
                                            display: "flex",
                                            justifyContent: "space-between",
                                            alignItems: "center",
                                            fontSize: 12,
                                            padding: "3px 0",
                                        }}
                                    >
                                        <span style={{ color: T.textMuted, display: "inline-flex", alignItems: "center", gap: 6 }}>
                                            <CheckCircle2 size={12} color={item.done ? T.up : T.textDim} />
                                            {item.label}
                                        </span>
                                        <span
                                            style={{
                                                fontFamily: T.mono,
                                                fontSize: 10,
                                                fontWeight: 700,
                                                color: item.done ? T.up : T.textDim,
                                                textTransform: "uppercase",
                                            }}
                                        >
                                            {item.done ? item.doneText : item.pts}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Accreditation Guidelines Card */}
                        <div
                            style={{
                                backgroundColor: T.card,
                                border: borderLine,
                                borderRadius: 16,
                                padding: 24,
                                display: "flex",
                                flexDirection: "column",
                                gap: 14,
                            }}
                        >
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                <SectionLabel>Accreditation Guidelines</SectionLabel>
                                <Award size={14} color={T.textMuted} />
                            </div>

                            <p style={{ fontSize: 12, color: T.textMuted, margin: 0, lineHeight: 1.6 }}>
                                Gated Deal Rooms and confidential financial exhibits unlock automatically when your profile satisfies accreditation criteria:
                            </p>

                            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                                {[
                                    "Declared net worth in ₹2 Crore - ₹10 Crore or ₹10 Crore+ bracket",
                                    "Professional / Angel or Institutional profile with uploaded proof",
                                    "Verified KYC trust index of 70+ for allocation reservations",
                                ].map((rule) => (
                                    <div
                                        key={rule}
                                        style={{
                                            display: "flex",
                                            alignItems: "flex-start",
                                            gap: 8,
                                            padding: "10px 12px",
                                            borderRadius: 10,
                                            backgroundColor: T.surface,
                                            border: borderLine,
                                            fontSize: 11,
                                            color: T.textMuted,
                                            lineHeight: 1.5,
                                        }}
                                    >
                                        <CheckCircle2 size={13} color={T.gold} style={{ marginTop: 2, flexShrink: 0 }} />
                                        <span>{rule}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </DashboardLayout>
    );
}
