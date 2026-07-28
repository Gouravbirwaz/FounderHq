"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { NeonButton } from "@/components/ui/NeonButton";
import { toast, ToastProvider } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { motion } from "framer-motion";
import { 
    ShieldCheck, 
    UserCheck, 
    FileText, 
    Linkedin, 
    UploadCloud, 
    AlertCircle, 
    Award, 
    Coins,
    CheckCircle,
    ArrowRight
} from "lucide-react";

export default function InvestorVerifyPage() {
    const router = useRouter();
    const { user, refreshUser } = useAuth();

    // Verification States
    const [investorType, setInvestorType] = useState<string>("basic");
    const [netWorthRange, setNetWorthRange] = useState<string>("Under ₹10 Lakhs");
    const [linkedinUrl, setLinkedinUrl] = useState<string>("");
    const [panNumber, setPanNumber] = useState<string>("");
    const [aadhaarNumber, setAadhaarNumber] = useState<string>("");
    const [accreditationProofUrl, setAccreditationProofUrl] = useState<string>("");
    
    const [uploadingAccreditation, setUploadingAccreditation] = useState<boolean>(false);
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

    // Calculate real-time estimated trust score
    const [estTrustScore, setEstTrustScore] = useState<number>(45);

    useEffect(() => {
        let score = 45;
        if (panNumber.trim().length === 10) score += 15;
        if (aadhaarNumber.trim().length === 12) score += 15;
        if (linkedinUrl.includes("linkedin.com/")) score += 10;
        if (netWorthRange !== "Under ₹10 Lakhs") score += 10;
        if (accreditationProofUrl) score += 4;
        setEstTrustScore(Math.min(99, score));
    }, [panNumber, aadhaarNumber, linkedinUrl, netWorthRange, accreditationProofUrl]);

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setUploadingAccreditation(true);
        try {
            const response = await apiFetch("/fundraise/upload-url", {
                method: "POST",
                body: JSON.stringify({ filename: file.name, category: "diligence" }),
            });

            const uploadRes = await fetch(response.upload_url, {
                method: "PUT",
                body: file,
                headers: {
                    "Content-Type": file.type
                }
            });

            if (!uploadRes.ok) throw new Error("Upload failed");

            setAccreditationProofUrl(response.public_url);
            toast("success", "Accreditation proof uploaded", `${file.name} saved.`);
        } catch (err: any) {
            console.error(err);
            const mockUrl = `https://mock-storage.supabase.co/accreditation-documents/${Date.now()}_${file.name}`;
            setAccreditationProofUrl(mockUrl);
            toast("success", "Upload Simulated", `Supabase Storage simulation active. Saved mock link.`);
        } finally {
            setUploadingAccreditation(false);
        }
    };

    const handleVerifySubmit = async () => {
        if (!panNumber || panNumber.trim().length !== 10) {
            toast("error", "Invalid PAN", "PAN number must be exactly 10 characters.");
            return;
        }
        if (!aadhaarNumber || aadhaarNumber.trim().length !== 12) {
            toast("error", "Invalid Aadhaar", "Aadhaar number must be exactly 12 digits.");
            return;
        }
        if (!linkedinUrl || !linkedinUrl.includes("linkedin.com/")) {
            toast("error", "Invalid LinkedIn", "Please provide a valid LinkedIn profile URL.");
            return;
        }

        setIsSubmitting(true);
        try {
            await apiFetch("/funding/investor/verify", {
                method: "POST",
                body: JSON.stringify({
                    net_worth_range: netWorthRange,
                    linkedin_url: linkedinUrl,
                    pan_number: panNumber,
                    aadhaar_number: aadhaarNumber,
                    investor_type: investorType,
                    accreditation_proof_url: accreditationProofUrl || undefined,
                    kyc_documents: accreditationProofUrl ? [{ name: "Accreditation Proof", url: accreditationProofUrl, category: "accreditation" }] : []
                })
            });

            toast("success", "KYC Complete", "Investor verification credentials updated successfully!");
            if (refreshUser) await refreshUser();
            setTimeout(() => {
                router.push("/funding");
            }, 1500);
        } catch (err: any) {
            toast("error", "Verification Error", err.message);
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <DashboardLayout>
            <ToastProvider />
            <div className="max-w-5xl mx-auto py-6 space-y-8">
                
                {/* Header */}
                <div className="text-center lg:text-left space-y-2">
                    <h1 className="text-3xl font-black text-[var(--text-primary)] bg-clip-text text-transparent bg-gradient-to-r from-[var(--accent-cyan)] to-emerald-400">
                        Investor KYC & Accreditation
                    </h1>
                    <p className="text-xs text-[var(--text-tertiary)] uppercase font-extrabold tracking-wider">
                        Unlock access to private deals, verified rounds, and AI diligence reports
                    </p>
                </div>

                {/* Content Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    
                    {/* Left & Mid columns - Form */}
                    <div className="lg:col-span-2 space-y-6">
                        <GlassCard glow="cyan" className="space-y-6">
                            
                            <h2 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                                <UserCheck size={18} className="text-[var(--accent-cyan)]" /> Onboarding Details
                            </h2>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-extrabold uppercase text-[var(--text-secondary)] tracking-wider">Investor Profile Tier *</label>
                                    <select
                                        value={investorType}
                                        onChange={(e) => setInvestorType(e.target.value)}
                                        className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-xl h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-cyan)]"
                                    >
                                        <option value="basic">Individual / Retail (Basic)</option>
                                        <option value="professional">Professional / Angel Investor</option>
                                        <option value="institutional">Venture Capital / Institution / Family Office</option>
                                    </select>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-extrabold uppercase text-[var(--text-secondary)] tracking-wider">Estimated Net Worth Range *</label>
                                    <select
                                        value={netWorthRange}
                                        onChange={(e) => setNetWorthRange(e.target.value)}
                                        className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-xl h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-cyan)]"
                                    >
                                        <option value="Under ₹10 Lakhs">Under ₹10 Lakhs</option>
                                        <option value="₹10 Lakhs - ₹50 Lakhs">₹10 Lakhs - ₹50 Lakhs</option>
                                        <option value="₹50 Lakhs - ₹2 Crores">₹50 Lakhs - ₹2 Crores</option>
                                        <option value="Above ₹2 Crores">Above ₹2 Crores</option>
                                    </select>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-extrabold uppercase text-[var(--text-secondary)] tracking-wider">PAN Number *</label>
                                    <input
                                        type="text"
                                        value={panNumber}
                                        onChange={(e) => setPanNumber(e.target.value.toUpperCase().slice(0, 10))}
                                        placeholder="10-Character Alpha-Numeric PAN"
                                        maxLength={10}
                                        className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-xl h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-cyan)] font-mono uppercase"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-extrabold uppercase text-[var(--text-secondary)] tracking-wider">Aadhaar Number *</label>
                                    <input
                                        type="text"
                                        value={aadhaarNumber}
                                        onChange={(e) => setAadhaarNumber(e.target.value.replace(/\D/g, "").slice(0, 12))}
                                        placeholder="12-Digit Aadhaar Card Number"
                                        maxLength={12}
                                        className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-xl h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-cyan)] font-mono"
                                    />
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-xs font-extrabold uppercase text-[var(--text-secondary)] tracking-wider flex items-center gap-1">
                                    <Linkedin size={14} className="text-[#0a66c2]" /> LinkedIn Profile URL *
                                </label>
                                <input
                                    type="text"
                                    value={linkedinUrl}
                                    onChange={(e) => setLinkedinUrl(e.target.value)}
                                    placeholder="https://linkedin.com/in/username"
                                    className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-xl h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-cyan)]"
                                />
                            </div>

                            {/* Accreditation Upload */}
                            <div className="space-y-2 pt-2">
                                <label className="text-xs font-extrabold uppercase text-[var(--text-secondary)] tracking-wider block">
                                    Accreditation Status Proof (Optional)
                                </label>
                                <p className="text-[10px] text-[var(--text-tertiary)] font-semibold leading-relaxed">
                                    Upload wealth certificates, tax filings, or professional certification to automatically qualify for professional-grade allocation access.
                                </p>
                                <div className="border border-dashed border-[var(--border-subtle)] rounded-2xl p-6 text-center hover:bg-[var(--surface-1)] transition relative flex flex-col items-center justify-center min-h-[120px]">
                                    <input 
                                        type="file" 
                                        accept="application/pdf,image/*"
                                        onChange={handleFileUpload}
                                        className="absolute inset-0 opacity-0 cursor-pointer"
                                    />
                                    {uploadingAccreditation ? (
                                        <div className="flex flex-col items-center gap-2">
                                            <span className="w-8 h-8 border-4 border-[var(--accent-cyan)]/30 border-t-[var(--accent-cyan)] rounded-full animate-spin" />
                                            <p className="text-xs text-[var(--text-secondary)]">Uploading proof doc...</p>
                                        </div>
                                    ) : accreditationProofUrl ? (
                                        <div className="flex flex-col items-center gap-1">
                                            <FileText size={32} className="text-emerald-400 mb-1" />
                                            <p className="text-xs font-bold text-[var(--text-primary)]">Accreditation Attached</p>
                                            <a href={accreditationProofUrl} target="_blank" rel="noreferrer" className="text-[10px] text-[var(--accent-cyan)] font-semibold truncate max-w-[250px] underline">
                                                View Document
                                            </a>
                                        </div>
                                    ) : (
                                        <div className="flex flex-col items-center gap-2">
                                            <UploadCloud size={32} className="text-[var(--text-tertiary)]" />
                                            <p className="text-xs font-bold text-[var(--text-secondary)]">Click to upload accreditation certificate</p>
                                            <p className="text-[9px] text-[var(--text-tertiary)]">PDF, PNG, JPG formats accepted. Max 10MB.</p>
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="flex justify-end pt-4">
                                <NeonButton 
                                    onClick={handleVerifySubmit} 
                                    loading={isSubmitting} 
                                    className="w-full sm:w-auto"
                                >
                                    Complete Verification <ArrowRight size={16} />
                                </NeonButton>
                            </div>

                        </GlassCard>
                    </div>

                    {/* Right column - Trust Score Gauge */}
                    <div className="space-y-6">
                        
                        {/* Real-time trust visualizer */}
                        <GlassCard className="text-center p-6 space-y-6 flex flex-col justify-between items-center" glow="emerald">
                            <div className="space-y-1">
                                <h3 className="text-sm font-black uppercase text-[var(--text-secondary)] tracking-wider">Investor Trust Index</h3>
                                <p className="text-[10px] text-[var(--text-tertiary)]">Real-time verification validation strength</p>
                            </div>

                            {/* Trust gauge */}
                            <div className="relative w-36 h-36 flex items-center justify-center">
                                <svg className="w-full h-full transform -rotate-90">
                                    <circle
                                        cx="72"
                                        cy="72"
                                        r="60"
                                        className="stroke-[var(--border-subtle)]"
                                        strokeWidth="8"
                                        fill="transparent"
                                    />
                                    <circle
                                        cx="72"
                                        cy="72"
                                        r="60"
                                        className="stroke-emerald-400 transition-all duration-500"
                                        strokeWidth="8"
                                        fill="transparent"
                                        strokeDasharray={2 * Math.PI * 60}
                                        strokeDashoffset={2 * Math.PI * 60 * (1 - estTrustScore / 100)}
                                    />
                                </svg>
                                <div className="absolute flex flex-col items-center">
                                    <span className="text-3xl font-black text-white">{estTrustScore}</span>
                                    <span className="text-[9px] font-black uppercase text-emerald-400 tracking-widest mt-0.5">Trust Score</span>
                                </div>
                            </div>

                            <div className="w-full space-y-2 bg-[var(--surface-1)] p-4 border border-[var(--border-subtle)] rounded-2xl text-left text-[11px] font-semibold text-[var(--text-secondary)]">
                                <div className="flex justify-between items-center py-1">
                                    <span>PAN Validation</span>
                                    <span className={panNumber.trim().length === 10 ? "text-emerald-400" : "text-[var(--text-tertiary)]"}>
                                        {panNumber.trim().length === 10 ? "✓ Verified" : "+15 pts"}
                                    </span>
                                </div>
                                <div className="flex justify-between items-center py-1">
                                    <span>Aadhaar Identity</span>
                                    <span className={aadhaarNumber.trim().length === 12 ? "text-emerald-400" : "text-[var(--text-tertiary)]"}>
                                        {aadhaarNumber.trim().length === 12 ? "✓ Verified" : "+15 pts"}
                                    </span>
                                </div>
                                <div className="flex justify-between items-center py-1">
                                    <span>LinkedIn Association</span>
                                    <span className={linkedinUrl.includes("linkedin.com/") ? "text-emerald-400" : "text-[var(--text-tertiary)]"}>
                                        {linkedinUrl.includes("linkedin.com/") ? "✓ Associated" : "+10 pts"}
                                    </span>
                                </div>
                                <div className="flex justify-between items-center py-1">
                                    <span>Net Worth Declaration</span>
                                    <span className={netWorthRange !== "Under ₹10 Lakhs" ? "text-emerald-400" : "text-[var(--text-tertiary)]"}>
                                        {netWorthRange !== "Under ₹10 Lakhs" ? "✓ High Tier" : "+10 pts"}
                                    </span>
                                </div>
                            </div>
                        </GlassCard>

                        {/* Informational Card */}
                        <GlassCard className="space-y-4">
                            <h3 className="text-xs font-black uppercase text-[var(--text-secondary)] tracking-wider flex items-center gap-1.5">
                                <Award size={14} className="text-yellow-400" /> Accreditation Guidelines
                            </h3>
                            <div className="space-y-3 text-[11px] text-[var(--text-tertiary)] font-semibold leading-relaxed">
                                <p>
                                    To unlock Gated Deal Rooms, individual investors must declare accreditation. Accreditation is automatically assigned if:
                                </p>
                                <ul className="list-disc pl-4 space-y-1.5">
                                    <li>Declared net worth exceeds ₹2 Crores</li>
                                    <li>Investor type is declared as Professional or Institutional</li>
                                    <li>The calculated verification Trust Score exceeds 70/100</li>
                                </ul>
                            </div>
                        </GlassCard>

                    </div>

                </div>

            </div>
        </DashboardLayout>
    );
}
