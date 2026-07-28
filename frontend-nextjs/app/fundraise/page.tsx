"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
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

interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
    children?: React.ReactNode;
    glow?: "violet" | "cyan" | "emerald" | "amber" | "none";
    className?: string;
    index?: number;
    style?: React.CSSProperties;
    noPadding?: boolean;
}

function GlassCard({ children, glow = "none", className, style, noPadding, ...props }: GlassCardProps) {
    const borderLine = `1px solid ${T.border}`;
    const color = glow === "violet" ? "#9B7FE8" : glow === "cyan" ? T.gold : glow === "emerald" ? T.up : glow === "amber" ? T.warn : T.border;
    const border = glow !== "none" ? `1px solid ${color}35` : borderLine;
    return (
        <div
            className={className}
            style={{
                background: T.card,
                border,
                borderRadius: "0px",
                padding: noPadding ? 0 : "24px",
                position: "relative",
                display: "flex",
                flexDirection: "column",
                minHeight: 0,
                ...style,
            }}
            {...props}
        >
            <div style={{ display: "flex", flexDirection: "column", flex: 1, width: "100%" }}>
                {children}
            </div>
        </div>
    );
}

interface NeonButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    children: React.ReactNode;
    variant?: "primary" | "secondary" | "ghost" | "danger";
    size?: "sm" | "md" | "lg";
    loading?: boolean;
}

function NeonButton({
    children,
    variant = "primary",
    size = "md",
    loading,
    className,
    disabled,
    style,
    ...props
}: NeonButtonProps) {
    const padding = size === "sm" ? "7px 16px" : size === "lg" ? "12px 28px" : "10px 24px";
    const fontSize = size === "sm" ? 9 : size === "lg" ? 12 : 10;
    
    let bg = T.gold;
    let color = "#000000";
    let border = "1px solid transparent";
    
    if (variant === "secondary") {
        bg = "transparent";
        color = T.text;
        border = `1px solid ${T.borderStrong}`;
    } else if (variant === "ghost") {
        bg = "transparent";
        color = T.textMuted;
        border = "1px solid transparent";
    } else if (variant === "danger") {
        bg = "rgba(244, 63, 94, 0.1)";
        color = "rgb(244, 63, 94)";
        border = "1px solid rgba(244, 63, 94, 0.2)";
    }
    
    return (
        <button
            className={className}
            disabled={disabled || loading}
            style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                padding,
                background: bg,
                color,
                border,
                borderRadius: "0px",
                fontFamily: T.mono,
                fontSize,
                fontWeight: 600,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                cursor: (disabled || loading) ? "not-allowed" : "pointer",
                opacity: (disabled || loading) ? 0.6 : 1,
                transition: "all 0.15s",
                ...style
            }}
            {...props}
        >
            {loading && (
                <span className="w-3.5 h-3.5 border-2 border-black/30 border-t-black rounded-full animate-spin" />
            )}
            {children}
        </button>
    );
}

import { motion, AnimatePresence } from "framer-motion";
import {
    Briefcase,
    Building2,
    UploadCloud,
    Target,
    CheckCircle,
    Plus,
    Trash2,
    Globe,
    FileText,
    ArrowRight,
    ArrowLeft,
    Clock,
    ShieldCheck,
    XCircle,
    Info,
    Calendar,
    CreditCard,
    Tv,
    Users,
    TrendingUp,
    Lock,
    Coins,
    Rocket
} from "lucide-react";
import { toast, ToastProvider } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useFundraiseSocket } from "@/hooks/useFundraiseSocket";

const loadRazorpayScript = () => {
    return new Promise((resolve) => {
        if (typeof window !== "undefined" && (window as any).Razorpay) {
            resolve(true);
            return;
        }
        const script = document.createElement("script");
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);
        document.body.appendChild(script);
    });
};

const SECTORS = [
    "fintech", "healthtech", "edtech", "saas",
    "ecommerce", "deeptech", "climate", "other"
];

const ROUND_TYPES = [
    { value: "equity", label: "Equity Round" },
    { value: "safe", label: "SAFE (Simple Agreement for Future Equity)" },
    { value: "revenue_share", label: "Revenue Share" }
];

export default function FundraisePage() {
    const router = useRouter();
    const { user } = useAuth();
    
    // Core state
    const [latestApp, setLatestApp] = useState<any>(null);
    const [latestCampaign, setLatestCampaign] = useState<any>(null);
    const [loadingApp, setLoadingApp] = useState(true);
    const [step, setStep] = useState(1);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [actionLoading, setActionLoading] = useState<string | null>(null);

    // Campaign Listing Form State
    const [showCampaignForm, setShowCampaignForm] = useState(false);
    const [campaignTitle, setCampaignTitle] = useState("");
    const [campaignDesc, setCampaignDesc] = useState("");
    const [campaignGoal, setCampaignGoal] = useState("");
    const [campaignValuation, setCampaignValuation] = useState("50000000");
    const [campaignMinTicket, setCampaignMinTicket] = useState("100000");
    const [campaignMaxTicket, setCampaignMaxTicket] = useState("1000000");
    const [campaignEquity, setCampaignEquity] = useState("");
    const [campaignPremiumLevel, setCampaignPremiumLevel] = useState("free");

    // Use of Funds percentages
    const [fundsProduct, setFundsProduct] = useState(40);
    const [fundsHiring, setFundsHiring] = useState(20);
    const [fundsGtm, setFundsGtm] = useState(20);
    const [fundsOperations, setFundsOperations] = useState(10);
    const [fundsReserve, setFundsReserve] = useState(10);

    // Milestones / Tranches names
    const [milestone1Name, setMilestone1Name] = useState("MVP & Initial Customers");
    const [milestone2Name, setMilestone2Name] = useState("Scale Marketing & Sales");
    const [milestone3Name, setMilestone3Name] = useState("Global Expansion & Ops");

    const [isCreatingCampaign, setIsCreatingCampaign] = useState(false);

    // Form State - 5-Step Onboarding Wizard
    const [companyName, setCompanyName] = useState("");
    const [companyDescription, setCompanyDescription] = useState("");
    const [sector, setSector] = useState("saas");
    const [websiteUrl, setWebsiteUrl] = useState("");
    const [foundingTeam, setFoundingTeam] = useState<Array<{ name: string; role: string; linkedin_url: string; bio: string }>>([
        { name: "", role: "", linkedin_url: "", bio: "" }
    ]);
    const [pitchDeckUrl, setPitchDeckUrl] = useState("");
    const [financialsUrl, setFinancialsUrl] = useState("");
    const [fundingGoalSoftCap, setFundingGoalSoftCap] = useState("");
    const [fundingGoalHardCap, setFundingGoalHardCap] = useState("");
    const [roundType, setRoundType] = useState("equity");
    const [equityOffered, setEquityOffered] = useState("");
    const [revenueSharePercentage, setRevenueSharePercentage] = useState("");
    const [safeValuationCap, setSafeValuationCap] = useState("");
    const [requestedDurationMinutes, setRequestedDurationMinutes] = useState(60);

    // Step 1: Company Info
    const [legalEntityName, setLegalEntityName] = useState("");
    const [cinNumber, setCinNumber] = useState("");
    const [registrationDate, setRegistrationDate] = useState("");
    const [industry, setIndustry] = useState("");
    const [country, setCountry] = useState("India");
    const [state, setState] = useState("");
    const [registeredAddress, setRegisteredAddress] = useState("");
    const [linkedinUrl, setLinkedinUrl] = useState("");
    const [productDemoUrl, setProductDemoUrl] = useState("");
    const [certIncorporationUrl, setCertIncorporationUrl] = useState("");
    const [companyPanUrl, setCompanyPanUrl] = useState("");
    const [gstCertificateUrl, setGstCertificateUrl] = useState("");
    const [companyAddressProofUrl, setCompanyAddressProofUrl] = useState("");

    // Step 2: Founder Info
    const [founderName, setFounderName] = useState("");
    const [founderEmail, setFounderEmail] = useState("");
    const [founderPhone, setFounderPhone] = useState("");
    const [designation, setDesignation] = useState("");
    const [founderLinkedin, setFounderLinkedin] = useState("");
    const [founderPanUrl, setFounderPanUrl] = useState("");
    const [founderAadhaarUrl, setFounderAadhaarUrl] = useState("");
    const [founderSelfieUrl, setFounderSelfieUrl] = useState("");
    const [founderAddressProofUrl, setFounderAddressProofUrl] = useState("");

    // Step 3: Business Info
    const [problemStatement, setProblemStatement] = useState("");
    const [solutionDescription, setSolutionDescription] = useState("");
    const [targetMarket, setTargetMarket] = useState("");
    const [revenueModel, setRevenueModel] = useState("");
    const [competitorAnalysis, setCompetitorAnalysis] = useState("");
    const [currentCustomers, setCurrentCustomers] = useState("");
    const [monthlyRevenue, setMonthlyRevenue] = useState("0");
    const [teamSize, setTeamSize] = useState("1");
    const [productScreenshotsUrls, setProductScreenshotsUrls] = useState<string[]>([]);
    const [productDemoVideoUrl, setProductDemoVideoUrl] = useState("");

    // Step 4: Financial Info
    const [annualRevenue, setAnnualRevenue] = useState("0");
    const [mrr, setMrr] = useState("0");
    const [burnRate, setBurnRate] = useState("0");
    const [runway, setRunway] = useState("12");
    const [previousFunding, setPreviousFunding] = useState("0");
    const [currentValuation, setCurrentValuation] = useState("0");
    const [bankStatementsUrls, setBankStatementsUrls] = useState<string[]>([]);
    const [profitLossUrl, setProfitLossUrl] = useState("");
    const [balanceSheetUrl, setBalanceSheetUrl] = useState("");
    const [cashFlowUrl, setCashFlowUrl] = useState("");
    const [capTableUrl, setCapTableUrl] = useState("");

    // Step 5: Legal Info
    const [foundersAgreementUrl, setFoundersAgreementUrl] = useState("");
    const [shareholdersAgreementUrl, setShareholdersAgreementUrl] = useState("");
    const [esopDetailsUrl, setEsopDetailsUrl] = useState("");
    const [patentDocsUrls, setPatentDocsUrls] = useState<string[]>([]);
    const [trademarkDocsUrls, setTrademarkDocsUrls] = useState<string[]>([]);
    const [ipOwnershipUrls, setIpOwnershipUrls] = useState<string[]>([]);

    const [uploadingFiles, setUploadingFiles] = useState<Record<string, boolean>>({});

    // Fetch latest application
    const fetchLatestApplication = async () => {
        setLoadingApp(true);
        try {
            const data = await apiFetch("/fundraise/my-applications");
            if (data && data.length > 0) {
                // The API sorts applications descending by created_at, so index 0 is the latest
                setLatestApp(data[0]);
            } else {
                setLatestApp(null);
            }
        } catch (err: any) {
            toast("error", "Initialization Error", err.message);
        } finally {
            setLoadingApp(false);
        }
    };

    const resetForm = () => {
        setStep(1);
        setCompanyName("");
        setCompanyDescription("");
        setSector("saas");
        setWebsiteUrl("");
        setLegalEntityName("");
        setCinNumber("");
        setRegistrationDate("");
        setIndustry("");
        setCountry("India");
        setState("");
        setRegisteredAddress("");
        setLinkedinUrl("");
        setProductDemoUrl("");
        setCertIncorporationUrl("");
        setCompanyPanUrl("");
        setGstCertificateUrl("");
        setCompanyAddressProofUrl("");
        
        setFounderName("");
        setFounderEmail("");
        setFounderPhone("");
        setDesignation("");
        setFounderLinkedin("");
        setFounderPanUrl("");
        setFounderAadhaarUrl("");
        setFounderSelfieUrl("");
        setFounderAddressProofUrl("");
        
        setProblemStatement("");
        setSolutionDescription("");
        setTargetMarket("");
        setRevenueModel("");
        setCompetitorAnalysis("");
        setCurrentCustomers("");
        setMonthlyRevenue("0");
        setTeamSize("1");
        setProductScreenshotsUrls([]);
        setProductDemoVideoUrl("");
        
        setAnnualRevenue("0");
        setMrr("0");
        setBurnRate("0");
        setRunway("12");
        setPreviousFunding("0");
        setCurrentValuation("0");
        setBankStatementsUrls([]);
        setProfitLossUrl("");
        setBalanceSheetUrl("");
        setCashFlowUrl("");
        setCapTableUrl("");
        
        setFoundersAgreementUrl("");
        setShareholdersAgreementUrl("");
        setEsopDetailsUrl("");
        setPatentDocsUrls([]);
        setTrademarkDocsUrls([]);
        setIpOwnershipUrls([]);
        setFoundingTeam([{ name: "", role: "", linkedin_url: "", bio: "" }]);
        setFinancialsUrl("");
        
        setFundingGoalSoftCap("");
        setFundingGoalHardCap("");
        setRoundType("equity");
        setEquityOffered("");
        setRevenueSharePercentage("");
        setSafeValuationCap("");
        setRequestedDurationMinutes(60);
        
        setLatestApp(null);
    };

    useEffect(() => {
        fetchLatestApplication();
    }, []);

    useEffect(() => {
        if (user && user.vetting_badge) {
            const fetchCampaign = async () => {
                try {
                    const campaigns = await apiFetch("/funding/campaigns");
                    if (campaigns && Array.isArray(campaigns)) {
                        const myCampaign = campaigns.find((c: any) => c.owner_id === user.id || c.owner_id === user.user_id);
                        setLatestCampaign(myCampaign || null);
                    }
                } catch (err) {
                    console.error("Failed to load campaigns:", err);
                }
            };
            fetchCampaign();
        }
    }, [user, latestApp]);

    // Form logic helpers
    const addTeamMember = () => {
        setFoundingTeam([...foundingTeam, { name: "", role: "", linkedin_url: "", bio: "" }]);
    };

    const removeTeamMember = (index: number) => {
        if (foundingTeam.length === 1) return;
        setFoundingTeam(foundingTeam.filter((_, i) => i !== index));
    };

    const updateTeamMember = (index: number, key: string, value: string) => {
        const updated = [...foundingTeam];
        updated[index] = { ...updated[index], [key]: value };
        setFoundingTeam(updated);
    };

    // Generic file upload handler
    const uploadFileGeneric = async (e: React.ChangeEvent<HTMLInputElement>, fieldKey: string, category: string, isMulti: boolean = false) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setUploadingFiles(prev => ({ ...prev, [fieldKey]: true }));
        try {
            const response = await apiFetch("/fundraise/upload-url", {
                method: "POST",
                body: JSON.stringify({ filename: file.name, category }),
            });

            const uploadRes = await fetch(response.upload_url, {
                method: "PUT",
                body: file,
                headers: {
                    "Content-Type": file.type
                }
            });

            if (!uploadRes.ok) throw new Error("Upload failed");

            const url = response.public_url;
            if (isMulti) {
                if (fieldKey === "productScreenshotsUrls") {
                    setProductScreenshotsUrls(prev => [...prev, url]);
                } else if (fieldKey === "bankStatementsUrls") {
                    setBankStatementsUrls(prev => [...prev, url]);
                } else if (fieldKey === "patentDocsUrls") {
                    setPatentDocsUrls(prev => [...prev, url]);
                } else if (fieldKey === "trademarkDocsUrls") {
                    setTrademarkDocsUrls(prev => [...prev, url]);
                } else if (fieldKey === "ipOwnershipUrls") {
                    setIpOwnershipUrls(prev => [...prev, url]);
                }
            } else {
                const setters: Record<string, Function> = {
                    certIncorporationUrl: setCertIncorporationUrl,
                    companyPanUrl: setCompanyPanUrl,
                    gstCertificateUrl: setGstCertificateUrl,
                    companyAddressProofUrl: setCompanyAddressProofUrl,
                    founderPanUrl: setFounderPanUrl,
                    founderAadhaarUrl: setFounderAadhaarUrl,
                    founderSelfieUrl: setFounderSelfieUrl,
                    founderAddressProofUrl: setFounderAddressProofUrl,
                    pitchDeckUrl: setPitchDeckUrl,
                    profitLossUrl: setProfitLossUrl,
                    balanceSheetUrl: setBalanceSheetUrl,
                    cashFlowUrl: setCashFlowUrl,
                    capTableUrl: setCapTableUrl,
                    foundersAgreementUrl: setFoundersAgreementUrl,
                    shareholdersAgreementUrl: setShareholdersAgreementUrl,
                    esopDetailsUrl: setEsopDetailsUrl,
                };
                if (setters[fieldKey]) {
                    setters[fieldKey](url);
                }
            }
            toast("success", "Upload Complete", `${file.name} uploaded successfully!`);
        } catch (err: any) {
            console.error(err);
            const mockUrl = `https://mock-storage.supabase.co/fundraise-documents/${Date.now()}_${file.name}`;
            if (isMulti) {
                if (fieldKey === "productScreenshotsUrls") setProductScreenshotsUrls(prev => [...prev, mockUrl]);
                else if (fieldKey === "bankStatementsUrls") setBankStatementsUrls(prev => [...prev, mockUrl]);
                else if (fieldKey === "patentDocsUrls") setPatentDocsUrls(prev => [...prev, mockUrl]);
                else if (fieldKey === "trademarkDocsUrls") setTrademarkDocsUrls(prev => [...prev, mockUrl]);
                else if (fieldKey === "ipOwnershipUrls") setIpOwnershipUrls(prev => [...prev, mockUrl]);
            } else {
                const setters: Record<string, Function> = {
                    certIncorporationUrl: setCertIncorporationUrl,
                    companyPanUrl: setCompanyPanUrl,
                    gstCertificateUrl: setGstCertificateUrl,
                    companyAddressProofUrl: setCompanyAddressProofUrl,
                    founderPanUrl: setFounderPanUrl,
                    founderAadhaarUrl: setFounderAadhaarUrl,
                    founderSelfieUrl: setFounderSelfieUrl,
                    founderAddressProofUrl: setFounderAddressProofUrl,
                    pitchDeckUrl: setPitchDeckUrl,
                    profitLossUrl: setProfitLossUrl,
                    balanceSheetUrl: setBalanceSheetUrl,
                    cashFlowUrl: setCashFlowUrl,
                    capTableUrl: setCapTableUrl,
                    foundersAgreementUrl: setFoundersAgreementUrl,
                    shareholdersAgreementUrl: setShareholdersAgreementUrl,
                    esopDetailsUrl: setEsopDetailsUrl,
                };
                if (setters[fieldKey]) setters[fieldKey](mockUrl);
            }
            toast("success", "Upload Simulated", `Supabase Storage simulation active. Saved mock link.`);
        } finally {
            setUploadingFiles(prev => ({ ...prev, [fieldKey]: false }));
        }
    };

    const handleSubmit = async () => {
        // Validate required fields
        if (
            !companyName || !companyDescription || !sector ||
            !legalEntityName || !cinNumber || !registrationDate || !certIncorporationUrl || !companyPanUrl || !companyAddressProofUrl ||
            !founderName || !founderEmail || !founderPhone || !designation || !founderPanUrl || !founderAadhaarUrl || !founderSelfieUrl || !founderAddressProofUrl ||
            !problemStatement || !solutionDescription || !targetMarket || !revenueModel || !pitchDeckUrl ||
            !fundingGoalSoftCap || !fundingGoalHardCap
        ) {
            toast("error", "Validation Error", "Please fill in all required fields and upload all mandatory company & founder documents.");
            return;
        }

        setIsSubmitting(true);
        try {
            const body = {
                company_name: companyName,
                company_description: companyDescription,
                sector,
                website_url: websiteUrl || undefined,
                legal_entity_name: legalEntityName,
                cin_number: cinNumber,
                registration_date: registrationDate,
                industry: industry || sector,
                country,
                state: state || undefined,
                registered_address: registeredAddress,
                linkedin_url: linkedinUrl || undefined,
                product_demo_url: productDemoUrl || undefined,
                cert_incorporation_url: certIncorporationUrl,
                company_pan_url: companyPanUrl,
                gst_certificate_url: gstCertificateUrl || undefined,
                company_address_proof_url: companyAddressProofUrl,
                founder_name: founderName,
                founder_email: founderEmail,
                founder_phone: founderPhone,
                designation: designation,
                founder_linkedin: founderLinkedin || undefined,
                founder_pan_url: founderPanUrl,
                founder_aadhaar_url: founderAadhaarUrl,
                founder_selfie_url: founderSelfieUrl,
                founder_address_proof_url: founderAddressProofUrl,
                problem_statement: problemStatement,
                solution_description: solutionDescription,
                target_market: targetMarket,
                revenue_model: revenueModel,
                competitor_analysis: competitorAnalysis || undefined,
                current_customers: currentCustomers || undefined,
                monthly_revenue: parseFloat(monthlyRevenue) || 0.0,
                team_size: parseInt(teamSize) || 1,
                pitch_deck_url: pitchDeckUrl,
                product_screenshots_urls: productScreenshotsUrls,
                product_demo_video_url: productDemoVideoUrl || undefined,
                annual_revenue: parseFloat(annualRevenue) || 0.0,
                mrr: parseFloat(mrr) || parseFloat(monthlyRevenue) || 0.0,
                burn_rate: parseFloat(burnRate) || 0.0,
                runway: parseFloat(runway) || 12.0,
                previous_funding: parseFloat(previousFunding) || 0.0,
                current_valuation: parseFloat(currentValuation) || 0.0,
                bank_statements_urls: bankStatementsUrls,
                profit_loss_url: profitLossUrl || undefined,
                balance_sheet_url: balanceSheetUrl || undefined,
                cash_flow_url: cashFlowUrl || undefined,
                cap_table_url: capTableUrl || undefined,
                founders_agreement_url: foundersAgreementUrl || undefined,
                shareholders_agreement_url: shareholdersAgreementUrl || undefined,
                esop_details_url: esopDetailsUrl || undefined,
                patent_docs_urls: patentDocsUrls,
                trademark_docs_urls: trademarkDocsUrls,
                ip_ownership_urls: ipOwnershipUrls,
                founding_team: foundingTeam.filter(t => t.name && t.role),
                financials_url: financialsUrl || undefined,
                additional_documents: [],
                funding_goal_soft_cap: parseFloat(fundingGoalSoftCap),
                funding_goal_hard_cap: parseFloat(fundingGoalHardCap),
                round_type: roundType,
                equity_offered: roundType === "equity" ? parseFloat(equityOffered) : undefined,
                revenue_share_percentage: roundType === "revenue_share" ? parseFloat(revenueSharePercentage) : undefined,
                safe_valuation_cap: roundType === "safe" ? parseFloat(safeValuationCap) : undefined,
                requested_duration_minutes: requestedDurationMinutes,
            };

            await apiFetch("/fundraise/apply", {
                method: "POST",
                body: JSON.stringify(body)
            });

            toast("success", "Application Submitted", "Your detailed venture fundraising application has been received.");
            fetchLatestApplication();
        } catch (err: any) {
            toast("error", "Submission Failed", err.message);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleCreateCampaignSubmit = async () => {
        const goal = parseFloat(campaignGoal);
        const valuation = parseFloat(campaignValuation);
        const minTicket = parseFloat(campaignMinTicket);
        const maxTicket = parseFloat(campaignMaxTicket);
        const equity = parseFloat(campaignEquity);

        if (!campaignTitle || !campaignDesc || isNaN(goal) || isNaN(valuation) || isNaN(equity)) {
            toast("error", "Validation Error", "Please fill in all listing details (Title, Description, Goal, Valuation, and Equity).");
            return;
        }

        const sumFunds = fundsProduct + fundsHiring + fundsGtm + fundsOperations + fundsReserve;
        if (sumFunds !== 100) {
            toast("error", "Funds Balance Error", `Use of Funds must sum to exactly 100%. Currently it is ${sumFunds}%.`);
            return;
        }

        setIsCreatingCampaign(true);
        try {
            const docs = [
                { name: "Certificate of Incorporation", file_url: certIncorporationUrl || "https://mock-storage.supabase.co/incorporation.pdf", category: "incorporation" },
                { name: "P&L Statement", file_url: profitLossUrl || "https://mock-storage.supabase.co/pl.pdf", category: "financials" },
                { name: "Share Cap Table", file_url: capTableUrl || "https://mock-storage.supabase.co/captable.pdf", category: "cap_table" }
            ];

            const useOfFundsList = [
                { label: "product", pct: fundsProduct },
                { label: "hiring", pct: fundsHiring },
                { label: "gtm", pct: fundsGtm },
                { label: "operations", pct: fundsOperations },
                { label: "reserve", pct: fundsReserve }
            ];

            const tranchesList = [
                { name: milestone1Name, target_amount: goal * 0.4 },
                { name: milestone2Name, target_amount: goal * 0.3 },
                { name: milestone3Name, target_amount: goal * 0.3 }
            ];

            await apiFetch("/funding/campaigns", {
                method: "POST",
                body: JSON.stringify({
                    title: campaignTitle,
                    description: campaignDesc,
                    funding_goal: goal,
                    min_threshold_percentage: 70.0,
                    equity_offered: equity,
                    deadline_days: 30,
                    use_of_funds: useOfFundsList,
                    tranches: tranchesList,
                    documents: docs,
                    valuation: valuation,
                    min_investment: minTicket,
                    max_investment: maxTicket,
                    premium_level: campaignPremiumLevel
                })
            });

            toast("success", "Listing Created", "Your fundraising round has been listed successfully!");
            setShowCampaignForm(false);
            fetchLatestApplication();
        } catch (err: any) {
            toast("error", "Creation Failed", err.message);
        } finally {
            setIsCreatingCampaign(false);
        }
    };

    // Actions on Status Dashboard
    const handleTriggerKYB = async (appId: string) => {
        setActionLoading("kyb");
        try {
            await apiFetch(`/fundraise/applications/${appId}/kyb-trigger`, {
                method: "POST"
            });
            toast("success", "KYB Verified", "Know-Your-Business check completed successfully.");
            fetchLatestApplication();
        } catch (err: any) {
            toast("error", "KYB Error", err.message);
        } finally {
            setActionLoading(null);
        }
    };


    const handlePaySlotFeeWithRazorpay = async (appId: string) => {
        setActionLoading("pay-razorpay");
        try {
            const res = await apiFetch(`/fundraise/applications/${appId}/create-checkout?gateway=razorpay`, {
                method: "POST"
            });

            const scriptLoaded = await loadRazorpayScript();
            if (!scriptLoaded) {
                toast("error", "SDK Load Failed", "Failed to load Razorpay SDK. Please check your internet connection.");
                setActionLoading(null);
                return;
            }

            const options = {
                key: res.key_id,
                amount: res.amount,
                currency: "INR",
                name: "FounderHQ",
                description: `Slot Fee for ${res.company_name}`,
                order_id: res.order_id,
                handler: async function (response: any) {
                    setActionLoading("pay-razorpay");
                    try {
                        await apiFetch(`/fundraise/applications/${appId}/verify-razorpay-payment`, {
                            method: "POST",
                            body: JSON.stringify({
                                razorpay_order_id: response.razorpay_order_id,
                                razorpay_payment_id: response.razorpay_payment_id,
                                razorpay_signature: response.razorpay_signature
                            })
                        });
                        toast("success", "Payment Successful", "Slot fee has been successfully paid!");
                        window.location.reload();
                    } catch (err: any) {
                        toast("error", "Verification Failed", err.message);
                    } finally {
                        setActionLoading(null);
                    }
                },
                prefill: {
                    name: user?.name || "",
                    email: user?.email || "",
                },
                theme: {
                    color: "#C9A84C"
                },
                modal: {
                    ondismiss: function() {
                        setActionLoading(null);
                    }
                }
            };
            const rzp = new (window as any).Razorpay(options);
            rzp.open();
        } catch (err: any) {
            toast("error", "Payment Failed", err.message);
            setActionLoading(null);
        }
    };

    const nextStep = () => {
        if (step === 1) {
            if (!companyName || !companyDescription || !legalEntityName || !cinNumber || !registrationDate || !certIncorporationUrl || !companyPanUrl || !companyAddressProofUrl) {
                toast("error", "Missing Information", "Please fill in all company information fields and upload the required legal documents (Incorporation, PAN, Address Proof).");
                return;
            }
        }
        if (step === 2) {
            if (!founderName || !founderEmail || !founderPhone || !designation || !founderPanUrl || !founderAadhaarUrl || !founderSelfieUrl || !founderAddressProofUrl) {
                toast("error", "Missing KYC Info", "Please complete all founder details and upload your Aadhaar, PAN card, Selfie, and Address proof.");
                return;
            }
        }
        if (step === 3) {
            if (!problemStatement || !solutionDescription || !targetMarket || !revenueModel || !pitchDeckUrl) {
                toast("error", "Missing Pitch Deck/Details", "Please describe your business model, target market, and upload your Pitch Deck PDF.");
                return;
            }
        }
        if (step === 4) {
            if (!profitLossUrl || !balanceSheetUrl || !cashFlowUrl || !capTableUrl) {
                toast("error", "Financial Sheets Required", "Please upload your P&L, Balance Sheet, Cash Flow statement, and Cap Table.");
                return;
            }
        }
        if (step === 5) {
            if (!foundersAgreementUrl || !shareholdersAgreementUrl) {
                toast("error", "Legal Documents Required", "Please upload the Founders Agreement and Shareholders Agreement.");
                return;
            }
        }
        setStep(prev => prev + 1);
    };

    const prevStep = () => setStep(prev => prev - 1);

    const currentFee = (duration: number) => {
        const tiers = [
            { min: 30, fee: 2500 },
            { min: 60, fee: 5000 },
            { min: 120, fee: 8000 },
            { min: 240, fee: 12000 },
            { min: 480, fee: 20000 },
            { min: 1440, fee: 50000 },
        ];
        const dur = Math.max(30, Math.min(1440, duration));
        for (let i = 0; i < tiers.length - 1; i++) {
            const low = tiers[i];
            const high = tiers[i + 1];
            if (dur >= low.min && dur <= high.min) {
                const ratio = (dur - low.min) / (high.min - low.min);
                return Math.round(low.fee + ratio * (high.fee - low.fee));
            }
        }
        return 50000;
    };

    // Sub-view: Form submission view
    const renderFormView = () => {
        const renderUploadField = (label: string, fieldKey: string, category: string, isRequired: boolean = false, isMulti: boolean = false, accept: string = "*") => {
            const isUploading = uploadingFiles[fieldKey];
            const getVal = () => {
                if (fieldKey === "productScreenshotsUrls") return productScreenshotsUrls;
                if (fieldKey === "bankStatementsUrls") return bankStatementsUrls;
                if (fieldKey === "patentDocsUrls") return patentDocsUrls;
                if (fieldKey === "trademarkDocsUrls") return trademarkDocsUrls;
                if (fieldKey === "ipOwnershipUrls") return ipOwnershipUrls;
                
                const singleVals: Record<string, string> = {
                    certIncorporationUrl, companyPanUrl, gstCertificateUrl, companyAddressProofUrl,
                    founderPanUrl, founderAadhaarUrl, founderSelfieUrl, founderAddressProofUrl,
                    pitchDeckUrl, profitLossUrl, balanceSheetUrl, cashFlowUrl, capTableUrl,
                    foundersAgreementUrl, shareholdersAgreementUrl, esopDetailsUrl
                };
                return singleVals[fieldKey] || "";
            };
            const val = getVal();

            return (
                <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">
                        {label} {isRequired && "*"}
                    </label>
                    <div className="border border-dashed border-[var(--border-subtle)] rounded-none p-4 text-center hover:bg-[var(--surface-1)] transition relative flex flex-col items-center justify-center min-h-[110px]">
                        <input 
                            type="file" 
                            accept={accept}
                            multiple={isMulti}
                            onChange={(e) => uploadFileGeneric(e, fieldKey, category, isMulti)}
                            className="absolute inset-0 opacity-0 cursor-pointer"
                        />
                        {isUploading ? (
                            <div className="flex flex-col items-center gap-2">
                                <span className="w-6 h-6 border-2 border-[var(--accent-violet)]/30 border-t-[var(--accent-violet)] rounded-full animate-spin" />
                                <p className="text-[10px] text-[var(--text-tertiary)]">Uploading attachment...</p>
                            </div>
                        ) : val && (isMulti ? val.length > 0 : val) ? (
                            <div className="flex flex-col items-center gap-1.5">
                                <FileText size={24} className="text-emerald-400" />
                                <p className="text-[10px] font-bold text-[var(--text-primary)]">
                                    {isMulti ? `${(val as string[]).length} Documents Uploaded` : "Document Loaded"}
                                </p>
                                {!isMulti && (
                                    <a href={val as string} target="_blank" rel="noreferrer" className="text-[9px] text-[var(--accent-cyan)] font-semibold truncate max-w-[200px] underline">
                                        View Attachment
                                    </a>
                                )}
                            </div>
                        ) : (
                            <div className="flex flex-col items-center gap-1">
                                <UploadCloud size={24} className="text-[var(--text-tertiary)]" />
                                <p className="text-[10px] font-bold text-[var(--text-secondary)]">Click to attach file</p>
                                <p className="text-[8px] text-[var(--text-tertiary)]">PDF, Word, Excel or Images</p>
                            </div>
                        )}
                    </div>
                </div>
            );
        };

        return (
            <div className="max-w-4xl mx-auto w-full py-4 space-y-6">
                <div className="text-center md:text-left">
                    <h1 className="text-3xl font-extrabold tracking-tight text-[var(--text-primary)] bg-clip-text text-transparent bg-gradient-to-r from-[var(--accent-violet)] to-[var(--accent-cyan)]">Venture Fundraising Onboarding</h1>
                    <p className="text-xs text-[var(--text-tertiary)] mt-1.5 font-bold uppercase tracking-wider">
                        Complete our 5-step institutional verification to launch your raise round
                    </p>
                </div>

                {/* Step Indicators */}
                <div className="flex justify-between items-center bg-[var(--surface-0)] border border-[var(--border-subtle)] rounded-none p-4 overflow-x-auto gap-3">
                    {[1, 2, 3, 4, 5, 6].map((num) => (
                        <div key={num} className="flex items-center gap-2 shrink-0">
                            <div className={`w-7 h-7 rounded-none flex items-center justify-center font-bold text-[11px] transition-all ${
                                step === num 
                                    ? "bg-gradient-to-r from-[var(--accent-violet)] to-[var(--accent-cyan)] text-[var(--surface-0)] shadow-lg" 
                                    : step > num 
                                        ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                        : "bg-[var(--surface-1)] text-[var(--text-tertiary)] border border-[var(--border-subtle)]"
                            }`}>
                                {step > num ? <CheckCircle size={12} /> : num}
                            </div>
                            <span className={`text-[10px] font-black uppercase tracking-wider ${step === num ? "text-[var(--text-primary)]" : "text-[var(--text-tertiary)]"} hidden lg:inline`}>
                                {num === 1 && "Company"}
                                {num === 2 && "Founder"}
                                {num === 3 && "Business"}
                                {num === 4 && "Financials"}
                                {num === 5 && "Legal"}
                                {num === 6 && "Round Setup"}
                            </span>
                        </div>
                    ))}
                </div>

                <AnimatePresence mode="wait">
                    {step === 1 && (
                        <motion.div key="step-1" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
                            <GlassCard glow="violet" className="space-y-5">
                                <h2 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                                    <Building2 size={18} className="text-[var(--accent-violet)]" /> 1. Company Information & Incorporation
                                </h2>
                                
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Company Name *</label>
                                        <input 
                                            type="text" 
                                            value={companyName}
                                            onChange={(e) => setCompanyName(e.target.value)}
                                            placeholder="e.g. Acme Technologies Private Limited" 
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Legal Entity Name *</label>
                                        <input 
                                            type="text" 
                                            value={legalEntityName}
                                            onChange={(e) => setLegalEntityName(e.target.value)}
                                            placeholder="As registered in MCA records" 
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Company Description *</label>
                                    <textarea 
                                        value={companyDescription}
                                        onChange={(e) => setCompanyDescription(e.target.value)}
                                        placeholder="Describe what your company does (one or two sentences)" 
                                        rows={2}
                                        className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none p-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)] resize-none"
                                    />
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">CIN Number *</label>
                                        <input 
                                            type="text" 
                                            value={cinNumber}
                                            onChange={(e) => setCinNumber(e.target.value)}
                                            placeholder="e.g. U72900KA2023PTC123456" 
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)] font-mono"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Registration Date *</label>
                                        <input 
                                            type="date" 
                                            value={registrationDate}
                                            onChange={(e) => setRegistrationDate(e.target.value)}
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Industry / Sector *</label>
                                        <select 
                                            value={sector}
                                            onChange={(e) => {
                                                setSector(e.target.value);
                                                setIndustry(e.target.value);
                                            }}
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)] capitalize"
                                        >
                                            {SECTORS.map((s) => (
                                                <option key={s} value={s}>{s}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Country *</label>
                                        <input 
                                            type="text" 
                                            value={country}
                                            onChange={(e) => setCountry(e.target.value)}
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">State / Region *</label>
                                        <input 
                                            type="text" 
                                            value={state}
                                            onChange={(e) => setState(e.target.value)}
                                            placeholder="e.g. Karnataka" 
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Website URL</label>
                                        <input 
                                            type="text" 
                                            value={websiteUrl}
                                            onChange={(e) => setWebsiteUrl(e.target.value)}
                                            placeholder="e.g. https://acme.com" 
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Registered Address *</label>
                                    <textarea 
                                        value={registeredAddress}
                                        onChange={(e) => setRegisteredAddress(e.target.value)}
                                        placeholder="Full address matching certificate of incorporation" 
                                        rows={2}
                                        className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none p-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)] resize-none"
                                    />
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Company LinkedIn</label>
                                        <input 
                                            type="text" 
                                            value={linkedinUrl}
                                            onChange={(e) => setLinkedinUrl(e.target.value)}
                                            placeholder="e.g. https://linkedin.com/company/acme" 
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Product Demo URL</label>
                                        <input 
                                            type="text" 
                                            value={productDemoUrl}
                                            onChange={(e) => setProductDemoUrl(e.target.value)}
                                            placeholder="e.g. Loom video or test flight link" 
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                                        />
                                    </div>
                                </div>

                                {/* Step 1 Uploads */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
                                    {renderUploadField("Certificate of Incorporation", "certIncorporationUrl", "company", true, false, "application/pdf")}
                                    {renderUploadField("Company PAN Card", "companyPanUrl", "company", true, false, "application/pdf,image/*")}
                                    {renderUploadField("GST Certificate (Optional)", "gstCertificateUrl", "company", false, false, "application/pdf")}
                                    {renderUploadField("Company Address Proof", "companyAddressProofUrl", "company", true, false, "application/pdf,image/*")}
                                </div>

                                <div className="flex justify-end pt-2">
                                    <NeonButton onClick={nextStep} className="w-full md:w-auto">
                                        Next: Founder KYC <ArrowRight size={16} />
                                    </NeonButton>
                                </div>
                            </GlassCard>
                        </motion.div>
                    )}

                    {step === 2 && (
                        <motion.div key="step-2" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
                            <GlassCard glow="cyan" className="space-y-5">
                                <h2 className="text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
                                    <Briefcase size={18} className="text-[var(--accent-cyan)]" /> 2. Founder Identity Verification (KYC)
                                </h2>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Founder / Representative Full Name *</label>
                                        <input 
                                            type="text" 
                                            value={founderName}
                                            onChange={(e) => setFounderName(e.target.value)}
                                            placeholder="As shown in PAN / Aadhaar" 
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-cyan)]"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Designation *</label>
                                        <input 
                                            type="text" 
                                            value={designation}
                                            onChange={(e) => setDesignation(e.target.value)}
                                            placeholder="e.g. Founder & CEO / Managing Director" 
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-cyan)]"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Founder Email *</label>
                                        <input 
                                            type="email" 
                                            value={founderEmail}
                                            onChange={(e) => setFounderEmail(e.target.value)}
                                            placeholder="contact@acme.com" 
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-cyan)]"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Founder Phone *</label>
                                        <input 
                                            type="tel" 
                                            value={founderPhone}
                                            onChange={(e) => setFounderPhone(e.target.value)}
                                            placeholder="+91 XXXXX XXXXX" 
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-cyan)]"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Founder LinkedIn URL</label>
                                        <input 
                                            type="text" 
                                            value={founderLinkedin}
                                            onChange={(e) => setFounderLinkedin(e.target.value)}
                                            placeholder="https://linkedin.com/in/username" 
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-cyan)]"
                                        />
                                    </div>
                                </div>

                                {/* Step 2 Uploads */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
                                    {renderUploadField("Founder PAN Card", "founderPanUrl", "founder", true, false, "application/pdf,image/*")}
                                    {renderUploadField("Founder Aadhaar Card", "founderAadhaarUrl", "founder", true, false, "application/pdf,image/*")}
                                    {renderUploadField("Live Selfie Verification", "founderSelfieUrl", "founder", true, false, "image/*")}
                                    {renderUploadField("Founder Address Proof", "founderAddressProofUrl", "founder", true, false, "application/pdf,image/*")}
                                </div>

                                <div className="flex justify-between pt-2">
                                    <NeonButton variant="secondary" onClick={prevStep} className="flex items-center gap-1">
                                        <ArrowLeft size={16} /> Back
                                    </NeonButton>
                                    <NeonButton onClick={nextStep} className="flex items-center gap-1">
                                        Next: Business Model <ArrowRight size={16} />
                                    </NeonButton>
                                </div>
                            </GlassCard>
                        </motion.div>
                    )}

                    {step === 3 && (
                        <motion.div key="step-3" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
                            <GlassCard glow="emerald" className="space-y-5">
                                <h2 className="text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
                                    <TrendingUp size={18} className="text-[var(--accent-emerald)]" /> 3. Business Model, Team & Pitch Deck
                                </h2>

                                <div className="space-y-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Problem Statement *</label>
                                        <textarea 
                                            value={problemStatement}
                                            onChange={(e) => setProblemStatement(e.target.value)}
                                            placeholder="Explain the critical industry pain point you are addressing" 
                                            rows={3}
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none p-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-emerald)] resize-none"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Solution Description *</label>
                                        <textarea 
                                            value={solutionDescription}
                                            onChange={(e) => setSolutionDescription(e.target.value)}
                                            placeholder="What is your product/service and how does it solve this pain point uniquely?" 
                                            rows={3}
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none p-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-emerald)] resize-none"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Target Market Size (TAM/SAM/SOM) *</label>
                                        <input 
                                            type="text" 
                                            value={targetMarket}
                                            onChange={(e) => setTargetMarket(e.target.value)}
                                            placeholder="e.g. $10B global addressable market" 
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-emerald)]"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Revenue Model *</label>
                                        <input 
                                            type="text" 
                                            value={revenueModel}
                                            onChange={(e) => setRevenueModel(e.target.value)}
                                            placeholder="e.g. SaaS subscription, B2B enterprise sales" 
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-emerald)]"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Competitor Analysis</label>
                                        <input 
                                            type="text" 
                                            value={competitorAnalysis}
                                            onChange={(e) => setCompetitorAnalysis(e.target.value)}
                                            placeholder="e.g. 10x faster than Competitor A, cheaper than Competitor B" 
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-emerald)]"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Current Customers / Traction</label>
                                        <input 
                                            type="text" 
                                            value={currentCustomers}
                                            onChange={(e) => setCurrentCustomers(e.target.value)}
                                            placeholder="e.g. 50+ enterprise contracts signed, 10,000 MAUs" 
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-emerald)]"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Monthly Revenue (₹) *</label>
                                        <input 
                                            type="number" 
                                            value={monthlyRevenue}
                                            onChange={(e) => {
                                                setMonthlyRevenue(e.target.value);
                                                setMrr(e.target.value);
                                            }}
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-emerald)]"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Team Size *</label>
                                        <input 
                                            type="number" 
                                            value={teamSize}
                                            onChange={(e) => setTeamSize(e.target.value)}
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-emerald)]"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Product Demo Video URL</label>
                                        <input 
                                            type="text" 
                                            value={productDemoVideoUrl}
                                            onChange={(e) => setProductDemoVideoUrl(e.target.value)}
                                            placeholder="Loom / YouTube Link" 
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-emerald)]"
                                        />
                                    </div>
                                </div>

                                {/* Step 3 Uploads */}
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                                    {renderUploadField("Pitch Deck PDF *", "pitchDeckUrl", "pitch_deck", true, false, "application/pdf")}
                                    {renderUploadField("Product Screenshots (Multiple)", "productScreenshotsUrls", "business", false, true, "image/*")}
                                </div>

                                <div className="flex justify-between pt-2">
                                    <NeonButton variant="secondary" onClick={prevStep} className="flex items-center gap-1">
                                        <ArrowLeft size={16} /> Back
                                    </NeonButton>
                                    <NeonButton onClick={nextStep} className="flex items-center gap-1">
                                        Next: Financials <ArrowRight size={16} />
                                    </NeonButton>
                                </div>
                            </GlassCard>
                        </motion.div>
                    )}

                    {step === 4 && (
                        <motion.div key="step-4" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
                            <GlassCard glow="amber" className="space-y-5">
                                <h2 className="text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
                                    <Coins size={18} className="text-[var(--accent-amber)]" /> 4. Financial Statements & Traction metrics
                                </h2>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Annual Revenue (₹)</label>
                                        <input 
                                            type="number" 
                                            value={annualRevenue}
                                            onChange={(e) => setAnnualRevenue(e.target.value)}
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-amber)]"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">MRR (₹) *</label>
                                        <input 
                                            type="number" 
                                            value={mrr}
                                            onChange={(e) => setMrr(e.target.value)}
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-amber)]"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Burn Rate (₹/mo)</label>
                                        <input 
                                            type="number" 
                                            value={burnRate}
                                            onChange={(e) => setBurnRate(e.target.value)}
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-amber)]"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Runway (Months)</label>
                                        <input 
                                            type="number" 
                                            value={runway}
                                            onChange={(e) => setRunway(e.target.value)}
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-amber)]"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Prev Funding Raised (₹)</label>
                                        <input 
                                            type="number" 
                                            value={previousFunding}
                                            onChange={(e) => setPreviousFunding(e.target.value)}
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-amber)]"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Target Valuation (₹)</label>
                                        <input 
                                            type="number" 
                                            value={currentValuation}
                                            onChange={(e) => setCurrentValuation(e.target.value)}
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-amber)]"
                                        />
                                    </div>
                                </div>

                                {/* Step 4 Uploads */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
                                    {renderUploadField("12m Bank Statements *", "bankStatementsUrls", "financials", true, true, "application/pdf")}
                                    {renderUploadField("Profit & Loss (P&L) Statement *", "profitLossUrl", "financials", true, false, "application/pdf")}
                                    {renderUploadField("Balance Sheet *", "balanceSheetUrl", "financials", true, false, "application/pdf")}
                                    {renderUploadField("Cash Flow Statement *", "cashFlowUrl", "financials", true, false, "application/pdf")}
                                    {renderUploadField("Share Cap Table *", "capTableUrl", "financials", true, false, "application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")}
                                </div>

                                <div className="flex justify-between pt-2">
                                    <NeonButton variant="secondary" onClick={prevStep} className="flex items-center gap-1">
                                        <ArrowLeft size={16} /> Back
                                    </NeonButton>
                                    <NeonButton onClick={nextStep} className="flex items-center gap-1">
                                        Next: Legal Audit <ArrowRight size={16} />
                                    </NeonButton>
                                </div>
                            </GlassCard>
                        </motion.div>
                    )}

                    {step === 5 && (
                        <motion.div key="step-5" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
                            <GlassCard glow="violet" className="space-y-5">
                                <h2 className="text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
                                    <Lock size={18} className="text-[var(--accent-violet)]" /> 5. Legal Compliance & Governance documents
                                </h2>

                                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                                    All shared document agreements will remain encrypted in the Deal Room. Only verified investors who sign your non-disclosure agreement (NDA) can view these documents.
                                </p>

                                {/* Step 5 Uploads */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
                                    {renderUploadField("Founders Agreement *", "foundersAgreementUrl", "legal", true, false, "application/pdf")}
                                    {renderUploadField("Shareholders Agreement *", "shareholdersAgreementUrl", "legal", true, false, "application/pdf")}
                                    {renderUploadField("ESOP Details (Optional)", "esopDetailsUrl", "legal", false, false, "application/pdf")}
                                    {renderUploadField("Patent Documents", "patentDocsUrls", "legal", false, true, "application/pdf")}
                                    {renderUploadField("Trademark Documents", "trademarkDocsUrls", "legal", false, true, "application/pdf")}
                                    {renderUploadField("IP Ownership Proofs", "ipOwnershipUrls", "legal", false, true, "application/pdf")}
                                </div>

                                <div className="flex justify-between pt-2">
                                    <NeonButton variant="secondary" onClick={prevStep} className="flex items-center gap-1">
                                        <ArrowLeft size={16} /> Back
                                    </NeonButton>
                                    <NeonButton onClick={nextStep} className="flex items-center gap-1">
                                        Next: Round Details <ArrowRight size={16} />
                                    </NeonButton>
                                </div>
                            </GlassCard>
                        </motion.div>
                    )}

                    {step === 6 && (
                        <motion.div key="step-6" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
                            <GlassCard glow="cyan" className="space-y-5">
                                <h2 className="text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
                                    <Target size={18} className="text-[var(--accent-cyan)]" /> 6. Raise settings & Duration Slot
                                </h2>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Soft Cap Goal (₹) *</label>
                                        <input 
                                            type="number" 
                                            value={fundingGoalSoftCap}
                                            onChange={(e) => setFundingGoalSoftCap(e.target.value)}
                                            placeholder="Minimum threshold e.g. 1000000" 
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-cyan)]"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Hard Cap Goal (₹) *</label>
                                        <input 
                                            type="number" 
                                            value={fundingGoalHardCap}
                                            onChange={(e) => setFundingGoalHardCap(e.target.value)}
                                            placeholder="Maximum raise cap e.g. 5000000" 
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-cyan)]"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Round Type *</label>
                                        <select 
                                            value={roundType}
                                            onChange={(e) => setRoundType(e.target.value)}
                                            className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-cyan)]"
                                        >
                                            {ROUND_TYPES.map((r) => (
                                                <option key={r.value} value={r.value}>{r.label}</option>
                                            ))}
                                        </select>
                                    </div>

                                    {roundType === "equity" && (
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Equity Offered (%) *</label>
                                            <input 
                                                type="number" 
                                                value={equityOffered}
                                                onChange={(e) => setEquityOffered(e.target.value)}
                                                placeholder="e.g. 5" 
                                                className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-cyan)]"
                                            />
                                        </div>
                                    )}

                                    {roundType === "revenue_share" && (
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Revenue Share (%) *</label>
                                            <input 
                                                type="number" 
                                                value={revenueSharePercentage}
                                                onChange={(e) => setRevenueSharePercentage(e.target.value)}
                                                placeholder="e.g. 2" 
                                                className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-cyan)]"
                                            />
                                        </div>
                                    )}

                                    {roundType === "safe" && (
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Valuation Cap (₹) *</label>
                                            <input 
                                                type="number" 
                                                value={safeValuationCap}
                                                onChange={(e) => setSafeValuationCap(e.target.value)}
                                                placeholder="e.g. 100000000" 
                                                className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-cyan)]"
                                            />
                                        </div>
                                    )}
                                </div>

                                <div className="space-y-1.5 pt-2">
                                    <div className="flex justify-between items-center">
                                        <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider flex items-center gap-1.5">
                                            <Clock size={14} /> Pitch Session Duration *
                                        </label>
                                        <span className="text-xs font-bold text-[var(--accent-cyan)]">{requestedDurationMinutes} minutes</span>
                                    </div>
                                    <input 
                                        type="range" 
                                        min={30} 
                                        max={1440} 
                                        step={30}
                                        value={requestedDurationMinutes}
                                        onChange={(e) => setRequestedDurationMinutes(parseInt(e.target.value))}
                                        className="w-full accent-[var(--accent-cyan)]"
                                    />
                                    <div className="flex justify-between text-[9px] text-[var(--text-tertiary)] font-bold uppercase tracking-wider">
                                        <span>30 Mins</span>
                                        <span>2 Hours</span>
                                        <span>4 Hours</span>
                                        <span>8 Hours</span>
                                        <span>24 Hours</span>
                                    </div>
                                    <div className="mt-3 p-4 bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none flex justify-between items-center">
                                        <div className="text-xs">
                                            <p className="font-bold text-[var(--text-primary)]">Calculated Slot Fee</p>
                                            <p className="text-[10px] text-[var(--text-tertiary)]">Deducted from Vault balance upon approval</p>
                                        </div>
                                        <span className="text-base font-black text-emerald-400">
                                            ₹{currentFee(requestedDurationMinutes).toLocaleString()}
                                        </span>
                                    </div>
                                </div>

                                <div className="p-4 bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none text-[10px] text-[var(--text-tertiary)] flex gap-2">
                                    <ShieldCheck size={16} className="text-emerald-400 shrink-0 mt-0.5" />
                                    <p>
                                        By submitting, you agree to allow FounderHQ to run automatic compliance, MCA and selfie verification checks. Once approved, you can verify your raise slot and launch the Deal Room.
                                    </p>
                                </div>

                                <div className="flex justify-between pt-2">
                                    <NeonButton variant="secondary" onClick={prevStep} className="flex items-center gap-1" disabled={isSubmitting}>
                                        <ArrowLeft size={16} /> Back
                                    </NeonButton>
                                    <NeonButton onClick={handleSubmit} loading={isSubmitting} className="flex items-center gap-1.5">
                                        Submit Application <CheckCircle size={16} />
                                    </NeonButton>
                                </div>
                            </GlassCard>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        );
    };

    const renderCreateCampaignForm = () => {
        const sumFunds = fundsProduct + fundsHiring + fundsGtm + fundsOperations + fundsReserve;
        const isSumValid = sumFunds === 100;

        return (
            <div className="max-w-4xl mx-auto w-full py-4 space-y-6">
                <div className="flex justify-between items-center">
                    <div>
                        <h1 className="text-3xl font-extrabold tracking-tight text-[var(--text-primary)] bg-clip-text text-transparent bg-gradient-to-r from-[var(--accent-violet)] to-[var(--accent-cyan)]">
                            Launch Fundraising Round
                        </h1>
                        <p className="text-xs text-[var(--text-tertiary)] mt-1.5 font-bold uppercase tracking-wider">
                            List your verified campaign and initialize your Gated Deal Room
                        </p>
                    </div>
                    <NeonButton 
                        variant="secondary" 
                        size="sm"
                        onClick={() => setShowCampaignForm(false)}
                        className="text-xs font-bold"
                    >
                        Back to Dashboard
                    </NeonButton>
                </div>

                <GlassCard glow="cyan" className="space-y-6">
                    <h2 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                        <Briefcase size={18} className="text-[var(--accent-cyan)]" /> Campaign Listing Details
                    </h2>

                    <div className="grid grid-cols-1 gap-4">
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Campaign Title *</label>
                            <input 
                                type="text" 
                                value={campaignTitle}
                                onChange={(e) => setCampaignTitle(e.target.value)}
                                placeholder="e.g. Series A Raise for Acme Corp" 
                                className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Campaign Description *</label>
                            <textarea 
                                value={campaignDesc}
                                onChange={(e) => setCampaignDesc(e.target.value)}
                                placeholder="Detail the core value proposition of this fundraising round, traction, and what you aim to achieve with this capital..." 
                                className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none p-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)] min-h-[100px]"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Funding Goal (₹) *</label>
                            <input 
                                type="number" 
                                value={campaignGoal}
                                onChange={(e) => setCampaignGoal(e.target.value)}
                                placeholder="e.g. 5000000" 
                                className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Pre-Money Valuation (₹) *</label>
                            <input 
                                type="number" 
                                value={campaignValuation}
                                onChange={(e) => setCampaignValuation(e.target.value)}
                                placeholder="e.g. 50000000" 
                                className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Equity Offered (%) *</label>
                            <input 
                                type="number" 
                                value={campaignEquity}
                                onChange={(e) => setCampaignEquity(e.target.value)}
                                placeholder="e.g. 10" 
                                className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Min Ticket (₹) *</label>
                            <input 
                                type="number" 
                                value={campaignMinTicket}
                                onChange={(e) => setCampaignMinTicket(e.target.value)}
                                placeholder="e.g. 100000" 
                                className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Max Ticket (₹) *</label>
                            <input 
                                type="number" 
                                value={campaignMaxTicket}
                                onChange={(e) => setCampaignMaxTicket(e.target.value)}
                                placeholder="e.g. 1000000" 
                                className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider">Premium Listing Tier</label>
                            <select
                                value={campaignPremiumLevel}
                                onChange={(e) => setCampaignPremiumLevel(e.target.value)}
                                className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)] outline-none"
                            >
                                <option value="free">Standard (Free)</option>
                                <option value="gold">Gold Premium Listing (₹2,999/mo)</option>
                                <option value="platinum">Platinum VIP Listing (₹9,999/mo)</option>
                            </select>
                        </div>
                    </div>
                </GlassCard>

                {/* Structured Use of Funds */}
                <GlassCard glow="none" className="space-y-5">
                    <h2 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                        <Coins size={18} className="text-emerald-400" /> Structured Use of Funds
                    </h2>
                    <p className="text-xs text-[var(--text-tertiary)] leading-relaxed">
                        Specify how the raised capital will be allocated. The sum of all categories must be exactly <b>100%</b>.
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider block">Product Dev (%)</label>
                            <input 
                                type="number" 
                                min="0" 
                                max="60"
                                value={fundsProduct}
                                onChange={(e) => setFundsProduct(parseInt(e.target.value) || 0)}
                                className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                            />
                            <span className="text-[10px] text-[var(--text-tertiary)] block">Max 60%</span>
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider block">Hiring (%)</label>
                            <input 
                                type="number" 
                                min="0" 
                                max="50"
                                value={fundsHiring}
                                onChange={(e) => setFundsHiring(parseInt(e.target.value) || 0)}
                                className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                            />
                            <span className="text-[10px] text-[var(--text-tertiary)] block">Max 50%</span>
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider block">GTM / Sales (%)</label>
                            <input 
                                type="number" 
                                min="0" 
                                max="50"
                                value={fundsGtm}
                                onChange={(e) => setFundsGtm(parseInt(e.target.value) || 0)}
                                className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                            />
                            <span className="text-[10px] text-[var(--text-tertiary)] block">Max 50%</span>
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider block">Operations (%)</label>
                            <input 
                                type="number" 
                                min="0" 
                                max="40"
                                value={fundsOperations}
                                onChange={(e) => setFundsOperations(parseInt(e.target.value) || 0)}
                                className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                            />
                            <span className="text-[10px] text-[var(--text-tertiary)] block">Max 40%</span>
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase text-[var(--text-secondary)] tracking-wider block">Reserve (%)</label>
                            <input 
                                type="number" 
                                min="0" 
                                max="20"
                                value={fundsReserve}
                                onChange={(e) => setFundsReserve(parseInt(e.target.value) || 0)}
                                className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-11 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                            />
                            <span className="text-[10px] text-[var(--text-tertiary)] block">Max 20%</span>
                        </div>
                    </div>

                    <div className="p-3 bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none flex items-center justify-between text-xs font-semibold">
                        <span>Total Sum:</span>
                        <span className={isSumValid ? "text-emerald-400 font-bold" : "text-red-400 font-bold"}>
                            {sumFunds}% / 100% {isSumValid ? "✓" : "✗"}
                        </span>
                    </div>
                </GlassCard>

                {/* Tranches and Milestones */}
                <GlassCard glow="none" className="space-y-5">
                    <h2 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                        <Target size={18} className="text-[var(--accent-violet)]" /> Capital Release Tranche Milestones
                    </h2>
                    <p className="text-xs text-[var(--text-tertiary)] leading-relaxed">
                        Capital is released in tranches based on key operational milestones. Review and define targets:
                    </p>

                    <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-[var(--text-secondary)]">Milestone 1 Description</label>
                                <input 
                                    type="text" 
                                    value={milestone1Name} 
                                    onChange={(e) => setMilestone1Name(e.target.value)}
                                    className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-10 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                                />
                            </div>
                            <div className="p-3 bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none text-xs">
                                <p className="text-[var(--text-tertiary)] uppercase text-[9px] tracking-wider mb-0.5">Tranche 1 release (40%)</p>
                                <p className="font-bold text-[var(--text-primary)]">₹{(parseFloat(campaignGoal) * 0.4 || 0).toLocaleString()}</p>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-[var(--text-secondary)]">Milestone 2 Description</label>
                                <input 
                                    type="text" 
                                    value={milestone2Name} 
                                    onChange={(e) => setMilestone2Name(e.target.value)}
                                    className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-10 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                                />
                            </div>
                            <div className="p-3 bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none text-xs">
                                <p className="text-[var(--text-tertiary)] uppercase text-[9px] tracking-wider mb-0.5">Tranche 2 release (30%)</p>
                                <p className="font-bold text-[var(--text-primary)]">₹{(parseFloat(campaignGoal) * 0.3 || 0).toLocaleString()}</p>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-[var(--text-secondary)]">Milestone 3 Description</label>
                                <input 
                                    type="text" 
                                    value={milestone3Name} 
                                    onChange={(e) => setMilestone3Name(e.target.value)}
                                    className="w-full bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none h-10 px-4 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-violet)]"
                                />
                            </div>
                            <div className="p-3 bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none text-xs">
                                <p className="text-[var(--text-tertiary)] uppercase text-[9px] tracking-wider mb-0.5">Tranche 3 release (30%)</p>
                                <p className="font-bold text-[var(--text-primary)]">₹{(parseFloat(campaignGoal) * 0.3 || 0).toLocaleString()}</p>
                            </div>
                        </div>
                    </div>
                </GlassCard>

                <div className="flex justify-end gap-3">
                    <NeonButton 
                        variant="secondary" 
                        onClick={() => setShowCampaignForm(false)}
                        disabled={isCreatingCampaign}
                    >
                        Cancel
                    </NeonButton>
                    <NeonButton 
                        onClick={handleCreateCampaignSubmit}
                        loading={isCreatingCampaign}
                    >
                        Submit Listing for Approval
                    </NeonButton>
                </div>
            </div>
        );
    };

    // Sub-view: Status Dashboard view
    const renderStatusDashboardView = (app: any) => {
        const getStatusBadge = (status: string) => {
            switch (status) {
                case "pending_review":
                    return <span className="px-2.5 py-1 text-xs font-bold rounded-none bg-yellow-500/10 text-yellow-500 border border-yellow-500/20">Pending Review</span>;
                case "kyb_in_progress":
                    return <span className="px-2.5 py-1 text-xs font-bold rounded-none bg-blue-500/10 text-blue-400 border border-blue-500/20">KYB In Progress</span>;
                case "pending_manual_review":
                    return <span className="px-2.5 py-1 text-xs font-bold rounded-none bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">Under Final Review</span>;
                case "approved":
                case "slot_payment_pending":
                    return <span className="px-2.5 py-1 text-xs font-bold rounded-none bg-teal-500/10 text-teal-400 border border-teal-500/20">Payment Due</span>;
                case "slot_paid":
                    return <span className="px-2.5 py-1 text-xs font-bold rounded-none bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">Slot Paid</span>;
                case "scheduled":
                    return <span className="px-2.5 py-1 text-xs font-bold rounded-none bg-purple-500/10 text-purple-400 border border-purple-500/20">Scheduled</span>;
                case "rejected":
                    return <span className="px-2.5 py-1 text-xs font-bold rounded-none bg-red-500/10 text-red-400 border border-red-500/20">Declined</span>;
                case "info_requested":
                    return <span className="px-2.5 py-1 text-xs font-bold rounded-none bg-orange-500/10 text-orange-400 border border-orange-500/20">Info Needed</span>;
                default:
                    return <span className="px-2.5 py-1 text-xs font-bold rounded-none bg-gray-500/10 text-gray-400 border border-gray-500/20 capitalize">{status}</span>;
            }
        };

        return (
            <div className="max-w-4xl mx-auto w-full py-4 space-y-6">
                {/* Header */}
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <div>
                        <h1 className="text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">Venture Fundraising Dashboard</h1>
                        <p className="text-xs text-[var(--text-tertiary)] mt-1.5 font-semibold uppercase tracking-wider">
                            Monitor compliance checks, KYB verifications, and slot allocations
                        </p>
                    </div>
                </div>

                <GlassCard className="space-y-5" glow={app.status === "scheduled" ? "emerald" : "none"}>
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
                        <div>
                            <h2 className="text-lg font-bold text-[var(--text-primary)]">{app.company_name}</h2>
                            <p className="text-xs text-[var(--text-tertiary)] mt-0.5 capitalize">{app.sector} · {app.round_type?.replace("_", " ")} Round</p>
                        </div>
                        <div className="flex items-center gap-2">
                            {getStatusBadge(app.status)}
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-semibold">
                        <div className="p-3 bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none">
                            <p className="text-[var(--text-tertiary)] uppercase text-[10px] tracking-wider mb-1">Target Funding</p>
                            <p className="text-sm font-bold text-[var(--text-primary)]">₹{app.funding_goal_hard_cap?.toLocaleString()} Max</p>
                            <p className="text-[10px] text-[var(--text-tertiary)] mt-0.5">₹{app.funding_goal_soft_cap?.toLocaleString()} Soft Cap</p>
                        </div>
                        <div className="p-3 bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none">
                            <p className="text-[var(--text-tertiary)] uppercase text-[10px] tracking-wider mb-1">Session Length</p>
                            <p className="text-sm font-bold text-[var(--text-primary)]">{app.requested_duration_minutes} minutes</p>
                            <p className="text-[10px] text-[var(--text-tertiary)] mt-0.5">Slot fee: ₹{app.slot_fee_amount?.toLocaleString()}</p>
                        </div>
                        <div className="p-3 bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none">
                            <p className="text-[var(--text-tertiary)] uppercase text-[10px] tracking-wider mb-1">Business Verification</p>
                            <p className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-1.5 capitalize">
                                {app.kyb_status === "passed" ? (
                                    <>
                                        <ShieldCheck size={16} className="text-emerald-400" /> KYB Verified
                                    </>
                                ) : app.kyb_status === "failed" ? (
                                    <>
                                        <XCircle size={16} className="text-red-400" /> KYB Failed
                                    </>
                                ) : (
                                    <>
                                        <Clock size={16} className="text-yellow-500 animate-pulse" /> Pending KYB
                                    </>
                                )}
                            </p>
                            <p className="text-[10px] text-[var(--text-tertiary)] mt-0.5">Compliance validation status</p>
                        </div>
                    </div>

                    {/* Alert boxes for custom states */}
                    {app.status === "info_requested" && (
                        <div className="p-4 bg-orange-500/10 border border-orange-500/20 text-orange-400 rounded-none text-xs flex gap-2.5 items-start">
                            <Info size={16} className="shrink-0 mt-0.5" />
                            <div>
                                <p className="font-bold">Additional Info Requested by Admins:</p>
                                <p className="mt-1 font-medium text-[var(--text-secondary)]">{app.info_request_message}</p>
                            </div>
                        </div>
                    )}

                    {app.status === "rejected" && (
                        <div className="p-4 bg-red-500/10 border border-red-500/20 text-red-400 rounded-none text-xs flex gap-2.5 items-start">
                            <XCircle size={16} className="shrink-0 mt-0.5" />
                            <div>
                                <p className="font-bold">Application Declined:</p>
                                <p className="mt-1 font-medium text-[var(--text-secondary)]">{app.rejection_reason}</p>
                            </div>
                        </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-3 pt-1 border-t border-[var(--border-subtle)]/30 mt-2">
                        {/* Run KYB trigger */}
                        {app.status === "pending_review" && !app.kyb_status && (
                            <NeonButton 
                                size="sm" 
                                variant="secondary"
                                loading={actionLoading === "kyb"}
                                onClick={() => handleTriggerKYB(app.id)}
                                className="flex items-center gap-1 text-xs"
                            >
                                <ShieldCheck size={14} /> Run Business Verification (KYB)
                            </NeonButton>
                        )}

                        {/* Pay Slot Fee via Razorpay */}
                        {(app.status === "approved" || app.status === "slot_payment_pending") && (
                            <NeonButton 
                                size="sm" 
                                loading={actionLoading === "pay-razorpay"}
                                onClick={() => handlePaySlotFeeWithRazorpay(app.id)}
                                className="flex items-center gap-1.5 text-xs bg-amber-500 hover:bg-amber-600 text-[var(--surface-0)] font-bold shadow-[0_4px_15px_rgba(245,197,99,0.2)]"
                            >
                                <CreditCard size={14} /> Pay with Card / UPI (Razorpay)
                            </NeonButton>
                        )}

                        {app.status === "slot_paid" && (
                            <p className="text-xs text-[var(--text-tertiary)] font-bold uppercase tracking-wider flex items-center gap-1 py-1">
                                <Calendar size={14} /> Waiting for admin to assign session slot
                            </p>
                        )}

                        {app.status === "scheduled" && (
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between w-full gap-3 py-1">
                                <span className="text-xs text-[var(--text-secondary)] font-bold flex items-center gap-1.5">
                                    <Calendar size={15} className="text-[var(--accent-cyan)]" /> 
                                    Scheduled Start: {app.session?.scheduled_at ? new Date(app.session.scheduled_at).toLocaleString() : "TBD"}
                                </span>
                                <span className="text-[10px] text-[var(--text-tertiary)] font-bold uppercase tracking-wider">
                                    Session status: {app.session?.status}
                                </span>
                            </div>
                        )}

                        {(app.status === "rejected" || app.status === "failed" || app.session?.status === "completed" || app.session?.status === "failed") && (
                            <NeonButton 
                                size="sm" 
                                onClick={resetForm}
                                className="flex items-center gap-1.5 text-xs bg-[var(--accent-violet)] hover:opacity-90 text-white font-bold"
                            >
                                <Plus size={14} /> Submit New Application
                            </NeonButton>
                        )}
                    </div>
                </GlassCard>

                {latestCampaign ? (
                    <GlassCard className="space-y-4" glow="violet">
                        <div className="flex justify-between items-start border-b border-[var(--border-subtle)] pb-3">
                            <div>
                                <h3 className="text-base font-bold text-[var(--text-primary)]">🚀 Active Fundraising Listing</h3>
                                <p className="text-xs text-[var(--text-tertiary)] mt-0.5">Your campaign round is live in the catalog</p>
                            </div>
                            <span className={`px-2.5 py-1 text-xs font-bold rounded-none ${
                                latestCampaign.status === "active" 
                                    ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                                    : "bg-yellow-500/10 text-yellow-500 border border-yellow-500/20"
                            }`}>
                                {latestCampaign.status === "active" ? "Active / Public" : "Pending Approval"}
                            </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
                            <div className="p-3 bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none">
                                <p className="text-[var(--text-tertiary)] uppercase text-[9px] tracking-wider mb-0.5">Round Title</p>
                                <p className="font-bold text-[var(--text-primary)] truncate">{latestCampaign.title}</p>
                            </div>
                            <div className="p-3 bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none">
                                <p className="text-[var(--text-tertiary)] uppercase text-[9px] tracking-wider mb-0.5">Goal Amount</p>
                                <p className="font-bold text-[var(--text-primary)]">₹{latestCampaign.funding_goal?.toLocaleString()}</p>
                            </div>
                            <div className="p-3 bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none">
                                <p className="text-[var(--text-tertiary)] uppercase text-[9px] tracking-wider mb-0.5">Valuation</p>
                                <p className="font-bold text-[var(--text-primary)]">₹{latestCampaign.valuation?.toLocaleString()}</p>
                            </div>
                            <div className="p-3 bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none">
                                <p className="text-[var(--text-tertiary)] uppercase text-[9px] tracking-wider mb-0.5">Equity Offered</p>
                                <p className="font-bold text-[var(--text-primary)]">{latestCampaign.equity_offered}%</p>
                            </div>
                        </div>

                        {/* Allocation commitments progress bar */}
                        <div className="space-y-1.5 p-3 bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none">
                            <div className="flex justify-between text-[10px] text-[var(--text-tertiary)] font-bold uppercase tracking-wider">
                                <span>Pledged Commitments: ₹{(latestCampaign.total_pledged || 0).toLocaleString()}</span>
                                <span>{Math.min(100, Math.round(((latestCampaign.total_pledged || 0) / (latestCampaign.funding_goal || 1)) * 100))}%</span>
                            </div>
                            <div className="w-full h-2 bg-[var(--surface-2)] rounded-none overflow-hidden">
                                <div 
                                    className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-none transition-all duration-300"
                                    style={{ width: `${Math.min(100, Math.round(((latestCampaign.total_pledged || 0) / (latestCampaign.funding_goal || 1)) * 100))}%` }}
                                />
                            </div>
                        </div>

                        <div className="flex justify-end gap-3 pt-2">
                            <Link href={`/funding/${latestCampaign.id || latestCampaign._id}/deal-room`}>
                                <NeonButton className="flex items-center gap-1 text-xs">
                                    Go to Gated Deal Room <ArrowRight size={14} />
                                </NeonButton>
                            </Link>
                        </div>
                    </GlassCard>
                ) : (
                    (app.status === "approved" || app.status === "slot_paid" || app.status === "scheduled") && (
                        <GlassCard className="space-y-4 p-6" glow="violet">
                            <div className="flex items-start gap-4">
                                <div className="p-3 rounded-none bg-violet-500/10 border border-violet-500/20 text-violet-400">
                                    <Rocket size={24} />
                                </div>
                                <div className="space-y-1">
                                    <h3 className="text-base font-bold text-[var(--text-primary)]">Launch Your Fundraising Round</h3>
                                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                                        Your company profile and legal documentation are verified! You are now eligible to launch your public raise campaign. This will list your venture on our funding portal and initialize a secure Deal Room for accredited investors.
                                    </p>
                                </div>
                            </div>
                            <div className="flex justify-end pt-2 border-t border-[var(--border-subtle)]/30">
                                <NeonButton 
                                    onClick={() => setShowCampaignForm(true)}
                                    className="flex items-center gap-1 text-xs"
                                >
                                    <Plus size={14} /> Setup Fundraising Campaign
                                </NeonButton>
                            </div>
                        </GlassCard>
                    )
                )}
            </div>
        );
    };

    // Sub-view: Founder Live visualizer stream (WebSocket room status)
    const renderLiveFeedView = (app: any) => {
        const sessionId = app.session?.id || app.session?._id;
        return <LiveFounderPanel sessionId={sessionId} companyName={app.company_name} description={app.company_description} fetchLatestApp={fetchLatestApplication} />;
    };

    if (loadingApp) {
        return (
            <DashboardLayout>
                <div className="text-center py-20 text-[var(--text-tertiary)] text-sm">Loading venture dashboards…</div>
            </DashboardLayout>
        );
    }

    // Determine layout dynamically
    const hasApplication = latestApp !== null;
    const isLive = latestApp && (latestApp.status === "live" || latestApp.session?.status === "live");

    return (
        <DashboardLayout>
            <ToastProvider />
            {isLive 
                ? renderLiveFeedView(latestApp)
                : showCampaignForm
                    ? renderCreateCampaignForm()
                    : hasApplication 
                        ? renderStatusDashboardView(latestApp)
                        : renderFormView()
            }
        </DashboardLayout>
    );
}

// Separate component for live presenter controls to hook up websockets correctly
function LiveFounderPanel({ sessionId, companyName, description, fetchLatestApp }: { sessionId: string; companyName: string; description: string; fetchLatestApp: () => void }) {
    const [isClosingRound, setIsClosingRound] = useState(false);

    // Live Socket hook
    const {
        connected,
        investorCount,
        pledges,
        totalPledged,
        sessionStatus,
        setTotalPledged,
        setSessionStatus,
        setPledges
    } = useFundraiseSocket(sessionId);

    // Load initial pledges
    const loadPledges = async () => {
        try {
            const data = await apiFetch(`/fundraise/sessions/${sessionId}`);
            setTotalPledged(data.total_pledged || 0);
            setSessionStatus(data.status);

            const initialPledges = await apiFetch(`/fundraise/sessions/${sessionId}/pledges`);
            setPledges(initialPledges);
        } catch (e: any) {
            console.error("Failed to load pledges:", e);
        }
    };

    useEffect(() => {
        if (sessionId) {
            loadPledges();
        }
    }, [sessionId]);

    const handleCloseRound = async () => {
        if (!confirm("Are you sure you want to close this fundraising round now? Pledges will be captured if the soft cap is met, otherwise they will be refunded.")) return;

        setIsClosingRound(true);
        try {
            const res = await apiFetch(`/fundraise/sessions/${sessionId}/close`, {
                method: "POST"
            });
            setSessionStatus(res.status);
            toast("success", "Round Closed", `Session status updated: ${res.status.toUpperCase()}`);
            fetchLatestApp();
        } catch (err: any) {
            toast("error", "Close Failed", err.message);
        } finally {
            setIsClosingRound(false);
        }
    };

    const progressPct = 0; // Simple percentage calculation if caps are resolved

    return (
        <div className="max-w-6xl mx-auto w-full py-2 space-y-6">
            
            {/* Back / Navigation Bar */}
            <div className="flex justify-between items-center">
                <h2 className="text-sm font-black uppercase text-[var(--text-secondary)] tracking-wider">Founder Presenter Board</h2>
                <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${connected ? "bg-emerald-500" : "bg-red-500 animate-pulse"}`} />
                    <span className="text-[10px] font-black uppercase text-[var(--text-tertiary)] tracking-wider">
                        {connected ? "Presenter Stream Synced" : "Reconnecting..."}
                    </span>
                </div>
            </div>

            {/* Live Room Dashboard Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* Left Column: Video Mock (Accompanying Information) */}
                <div className="lg:col-span-2 space-y-6">
                    
                    {/* Video Player Box */}
                    <div className="relative border border-[var(--border-subtle)] rounded-3xl overflow-hidden aspect-[16/9] bg-[#000] flex flex-col items-center justify-center shadow-2xl">
                        <div className="absolute inset-0 bg-gradient-to-t from-black via-zinc-900/50 to-transparent z-0" />
                        
                        {sessionStatus === "live" && (
                            <div className="absolute top-4 left-4 z-10 bg-red-600/90 text-white font-extrabold text-[10px] tracking-widest px-3 py-1 rounded-none flex items-center gap-1.5 shadow-lg border border-red-500/20 uppercase">
                                <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                                Live Stream Active
                            </div>
                        )}

                        {/* Soundwave/Waveform Simulation */}
                        <div className="flex items-center gap-1.5 z-10 mb-4 h-16">
                            {[...Array(12)].map((_, i) => (
                                <motion.div
                                    key={i}
                                    className="w-1.5 bg-gradient-to-t from-[var(--accent-cyan)] to-[var(--accent-violet)] rounded-full"
                                    animate={{ height: sessionStatus === "live" ? [12, 54, 20, 48, 12][i % 5] : 4 }}
                                    transition={{
                                        duration: 0.8 + (i % 3) * 0.1,
                                        repeat: Infinity,
                                        repeatType: "reverse",
                                        ease: "easeInOut"
                                    }}
                                />
                            ))}
                        </div>

                        <div className="text-center z-10 px-4 space-y-2">
                            <h2 className="text-lg font-black text-white">{companyName} Pitch Deck</h2>
                            <p className="text-xs text-[var(--text-secondary)] font-medium max-w-sm mx-auto">
                                You are currently presenting live to investors. Commitments are being captured on Stripe/Vault and broadcast in real-time.
                            </p>
                        </div>
                    </div>

                    {/* Details and Description */}
                    <GlassCard className="space-y-4">
                        <h2 className="text-base font-bold text-[var(--text-primary)]">Venture summary</h2>
                        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{description}</p>
                    </GlassCard>
                </div>

                {/* Right Column: Real-Time Backing panel & Pledges Feed */}
                <div className="space-y-6 flex flex-col">
                    
                    {/* Real-time Backing / Progress Stats */}
                    <GlassCard glow={sessionStatus === "live" ? "emerald" : "none"} className="space-y-4">
                        <div className="flex justify-between items-center border-b border-[var(--border-subtle)] pb-3">
                            <h2 className="text-sm font-black uppercase text-[var(--text-secondary)] tracking-wider">Presenter Panel</h2>
                            <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] font-bold">
                                <Users size={14} className="text-[var(--accent-cyan)]" />
                                <span>{investorCount} live watchers</span>
                            </div>
                        </div>

                        <div className="space-y-1">
                            <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider font-bold">Capital Pledged</p>
                            <p className="text-3xl font-black text-emerald-400">₹{totalPledged.toLocaleString()}</p>
                        </div>

                        {/* CTAs */}
                        <div className="space-y-3 pt-2">
                            {sessionStatus === "live" ? (
                                <NeonButton 
                                    variant="danger" 
                                    loading={isClosingRound} 
                                    onClick={handleCloseRound} 
                                    className="w-full text-xs font-bold bg-red-600 hover:bg-red-700 text-white"
                                >
                                    Close Round & Capture Pledges
                                </NeonButton>
                            ) : (
                                <div className="p-3 bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none text-center text-xs font-bold text-[var(--text-tertiary)] flex justify-center items-center gap-1.5 uppercase">
                                    <Lock size={14} /> Round Closed ({sessionStatus})
                                </div>
                            )}
                        </div>
                    </GlassCard>

                    {/* Real-time commitments feed */}
                    <GlassCard className="flex-1 min-h-[300px] flex flex-col space-y-3">
                        <h3 className="text-xs font-black uppercase text-[var(--text-secondary)] tracking-wider border-b border-[var(--border-subtle)] pb-2 flex items-center gap-1.5">
                            <TrendingUp size={14} className="text-[var(--accent-violet)]" /> Pledge Stream
                        </h3>

                        <div className="flex-1 overflow-y-auto max-h-[320px] pr-1 custom-scrollbar space-y-2.5">
                            <AnimatePresence initial={false}>
                                {pledges.length === 0 ? (
                                    <div className="text-center py-20 text-[var(--text-tertiary)] text-xs font-medium">
                                        Waiting for backing pledges…
                                    </div>
                                ) : (
                                    pledges.map((p) => (
                                        <motion.div 
                                            key={p.id}
                                            initial={{ opacity: 0, x: -20, height: 0 }}
                                            animate={{ opacity: 1, x: 0, height: "auto" }}
                                            exit={{ opacity: 0, scale: 0.9 }}
                                            className="p-3 bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-none flex justify-between items-center"
                                        >
                                            <div className="space-y-0.5">
                                                <p className="text-xs font-bold text-[var(--text-primary)]">{p.user_name}</p>
                                                <p className="text-[9px] text-[var(--text-tertiary)]">
                                                    {new Date(p.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                                                </p>
                                            </div>
                                            <span className="text-xs font-black text-emerald-400">
                                                +₹{p.amount.toLocaleString()}
                                            </span>
                                        </motion.div>
                                    ))
                                )}
                            </AnimatePresence>
                        </div>
                    </GlassCard>

                </div>
            </div>
        </div>
    );
}
